import { mergeCapabilityCatalog } from '../capabilityGraph/catalog.js';
import { resolveCapability } from '../capabilityGraph/resolve.js';
import type {
  CapEmployeeView,
  CapabilityGraphInput,
  CapabilityId,
  CapResolutionStatus,
} from '../capabilityGraph/types.js';
import type { BenchmarkRun } from '../benchmarkSuite/types.js';
import { employeeConfigFingerprint, skillIdsForEmployee } from './fingerprint.js';
import type {
  CompetencyAttestation,
  CompetencyEntry,
  CompetencyEvidenceRef,
  CompetencyState,
  EmployeeCompetencyPassport,
} from './types.js';

export type PassportBuildInput = {
  employeeId: string;
  graphInput: CapabilityGraphInput;
  /** Prior passport fingerprints / evidence retained for reassessment. */
  priorEntries?: CompetencyEntry[];
  attestations?: CompetencyAttestation[];
  benchmarkRuns?: BenchmarkRun[];
  now?: string;
};

function mapGraphStatus(status: CapResolutionStatus): {
  operationallyAvailable: boolean;
  authorised: boolean;
  unavailable: boolean;
} {
  return {
    operationallyAvailable:
      status === 'available_verified' ||
      status === 'available_unverified' ||
      status === 'partially_compatible',
    authorised: status !== 'permission_denied',
    unavailable:
      status === 'temporarily_unavailable' ||
      status === 'unsupported' ||
      status === 'missing',
  };
}

function deriveState(input: {
  declared: boolean;
  demonstrated: boolean;
  authorised: boolean;
  operationallyAvailable: boolean;
  needsReevaluation: boolean;
  failed: boolean;
}): CompetencyState {
  if (!input.authorised) return 'not_authorised';
  if (input.needsReevaluation) return 'needs_reevaluation';
  if (input.failed) return 'evaluation_failed';
  if (input.demonstrated) {
    return input.operationallyAvailable ? 'demonstrated' : 'demonstrated_with_limitations';
  }
  // Declared without demonstration stays declared_only even if tools/deps are currently missing.
  if (input.declared) return 'declared_only';
  if (!input.operationallyAvailable) return 'capability_unavailable';
  return 'not_evaluated';
}

function evidenceFromBenchmarks(
  capabilityId: string,
  runs: BenchmarkRun[] | undefined,
): CompetencyEvidenceRef[] {
  if (!runs?.length) return [];
  // Map family keywords loosely onto capability ids for organisational missions.
  const familyHints: Record<string, string[]> = {
    code_editing: ['software'],
    testing: ['software'],
    web_research: ['research', 'knowledge'],
    scientific_citation: ['research', 'knowledge'],
    writing: ['writing'],
    document_generation: ['writing'],
    image_generation: ['multimedia'],
    review: ['audience_review'],
    planning: ['planning'],
    delegation: ['planning', 'adaptation'],
    operations: ['recovery', 'governance'],
  };
  const hints = familyHints[capabilityId] ?? [];
  return runs
    .filter((run) => hints.includes(run.family) && run.status === 'completed')
    .slice(0, 5)
    .map((run) => ({
      kind:
        run.mode === 'deterministic'
          ? ('deterministic_benchmark' as const)
          : ('benchmark_assessment' as const),
      ref: run.id,
      at: run.finishedAt,
      note: `${run.title} (${run.mode})`,
      // Deterministic organisational fixtures do not certify live competence.
      verified: run.mode !== 'deterministic' && run.status === 'completed',
    }));
}

function employeeClaimsCapability(employee: CapEmployeeView, capabilityId: CapabilityId, chips: string[]): boolean {
  const allowed = new Set((employee.allowedCapabilities ?? []).map((c) => c.toLowerCase()));
  if (allowed.has(capabilityId.toLowerCase())) return true;
  return chips.some((chip) => allowed.has(chip.toLowerCase()));
}

/**
 * Build a Competency Passport for one employee from authoritative graph + optional evidence.
 * Does not create a second employee entity.
 */
export function buildEmployeePassport(input: PassportBuildInput): EmployeeCompetencyPassport | null {
  const employee = input.graphInput.employees.find((e) => e.id === input.employeeId);
  if (!employee) return null;
  const now = input.now ?? new Date().toISOString();
  const { skillIds, versions } = skillIdsForEmployee(employee.id, input.graphInput.skills);
  const fingerprint = employeeConfigFingerprint({
    employee,
    skillIds,
    skillVersions: versions,
  });
  const position = input.graphInput.positions.find((p) => p.id === employee.positionId);
  const catalog = mergeCapabilityCatalog(input.graphInput.customCapabilities ?? []);

  // Focus passport on capabilities the employee claims or can cover via skills/chips.
  const relevant = catalog.filter((def) => {
    const chips = def.employeeChips ?? [];
    if (employeeClaimsCapability(employee, def.id, chips)) return true;
    if (skillIds.some((id) => (def.skillHints ?? []).some((h) => id.includes(h) || h.includes(id)))) {
      return true;
    }
    return false;
  });

  const scopedInput: CapabilityGraphInput = {
    ...input.graphInput,
    employees: [employee],
  };

  const entries: CompetencyEntry[] = relevant.map((def) => {
    const resolved = resolveCapability(def.id, scopedInput);
    const avail = mapGraphStatus(resolved.status);
    const declared =
      employeeClaimsCapability(employee, def.id, def.employeeChips ?? []) ||
      skillIds.some((id) => (def.skillHints ?? []).some((h) => id.includes(h) || h.includes(id)));

    const benchEvidence = evidenceFromBenchmarks(def.id, input.benchmarkRuns);
    const attestationEvidence: CompetencyEvidenceRef[] = (input.attestations ?? [])
      .filter((a) => a.employeeId === employee.id && a.capabilityId === def.id)
      .map((a) => ({
        kind: 'human_reviewed' as const,
        ref: a.id,
        at: a.at,
        note: a.note,
        verified: true,
      }));

    const graphEvidence: CompetencyEvidenceRef[] = resolved.evidence.map((e) => ({
      kind: e.verified ? ('verified_execution' as const) : ('declared' as const),
      ref: e.ref,
      at: e.at,
      note: e.note ?? e.kind,
      verified: Boolean(e.verified),
    }));

    const evidence = [...benchEvidence, ...attestationEvidence, ...graphEvidence];
    const demonstrated = evidence.some((e) => e.verified === true);
    const failed = evidence.some((e) => e.kind === 'benchmark_assessment' && e.note?.includes('failed'));

    const prior = input.priorEntries?.find((p) => p.capabilityId === def.id);
    const needsReevaluation = Boolean(
      prior &&
        prior.demonstrated &&
        prior.configFingerprint &&
        prior.configFingerprint !== fingerprint,
    );

    const state = deriveState({
      declared,
      demonstrated,
      authorised: avail.authorised,
      operationallyAvailable: avail.operationallyAvailable,
      needsReevaluation,
      failed,
    });

    const limitations: string[] = [];
    if (!avail.authorised) limitations.push('Missing standing authority for this capability.');
    if (resolved.status === 'available_unverified') {
      limitations.push('Declared or skill-backed only — not Health Check / verified evidence.');
    }
    if (benchEvidence.some((e) => e.kind === 'deterministic_benchmark')) {
      limitations.push('Linked deterministic benchmark runs are not live-AI competence proof.');
    }
    if (needsReevaluation) {
      limitations.push('Configuration fingerprint changed since last demonstrated evidence.');
    }

    return {
      competencyId: `comp:${employee.id}:${def.id}`,
      capabilityId: def.id,
      title: def.title,
      state,
      declared,
      demonstrated,
      operationallyAvailable: avail.operationallyAvailable,
      authorised: avail.authorised,
      evidence,
      limitations,
      configFingerprint: fingerprint,
      lastAssessedAt: evidence.map((e) => e.at).filter(Boolean).sort().at(-1),
      uncertaintyNote:
        evidence.filter((e) => e.verified).length < 2
          ? 'Limited evidence — treat as indicative.'
          : undefined,
    };
  });

  const summary = {
    demonstrated: entries.filter((e) => e.state === 'demonstrated' || e.state === 'demonstrated_with_limitations')
      .length,
    declaredOnly: entries.filter((e) => e.state === 'declared_only').length,
    needsReevaluation: entries.filter((e) => e.state === 'needs_reevaluation').length,
    notAuthorised: entries.filter((e) => e.state === 'not_authorised').length,
    unavailable: entries.filter((e) => e.state === 'capability_unavailable').length,
  };

  return {
    employeeId: employee.id,
    title: employee.name ?? employee.title,
    positionId: employee.positionId,
    positionTitle: position?.title,
    preferredModelId: employee.preferredModelId,
    preferredProviderId: employee.preferredProviderId,
    skillIds,
    configFingerprint: fingerprint,
    entries,
    summary,
    generatedAt: now,
    note: 'Passport is a projection over Capability Graph, skills, authority and evidence — not a second employee registry. Certification does not grant permissions.',
  };
}

export function listPassports(
  graphInput: CapabilityGraphInput,
  extras?: Omit<PassportBuildInput, 'employeeId' | 'graphInput'>,
): EmployeeCompetencyPassport[] {
  return graphInput.employees
    .filter((e) => e.actorKind !== 'human' && e.status === 'active')
    .map((e) => buildEmployeePassport({ ...extras, employeeId: e.id, graphInput }))
    .filter(Boolean) as EmployeeCompetencyPassport[];
}
