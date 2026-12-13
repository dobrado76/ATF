import { mergeCapabilityCatalog } from '../capabilityGraph/catalog.js';
import { queryCapabilityPlan, readinessForRequirements } from '../capabilityGraph/queries.js';
import { resolveCapability } from '../capabilityGraph/resolve.js';
import type { CapRequirement, CapabilityGraphInput } from '../capabilityGraph/types.js';
import { buildEmployeePassport } from './passport.js';
import { inferRequirementsFromObjective } from './missionTemplates.js';
import type {
  ExecutionStrategyOption,
  GapKind,
  MissionReadinessAssessment,
  ReadinessClass,
  ReadinessGap,
} from './types.js';

export type AssessMissionInput = {
  id: string;
  objective: string;
  graphInput: CapabilityGraphInput;
  requirements?: CapRequirement[];
  /** Optional resource availability notes from Resource Economics (already computed). */
  resourceNotes?: string[];
  /** Optional media/tool probe notes (e.g. TTS missing). */
  toolAvailability?: Record<string, boolean>;
  now?: string;
};

function gapKindFromStatus(
  status: string,
  passportState?: string,
): { kind: GapKind; governanceBlocker: boolean } {
  if (status === 'permission_denied' || passportState === 'not_authorised') {
    return { kind: 'missing_permission', governanceBlocker: true };
  }
  if (status === 'temporarily_unavailable') {
    return { kind: 'temporarily_unavailable', governanceBlocker: false };
  }
  if (status === 'available_unverified' || passportState === 'declared_only') {
    return { kind: 'declared_but_unverified', governanceBlocker: false };
  }
  if (status === 'missing' || status === 'unsupported') {
    return { kind: 'missing_skill', governanceBlocker: false };
  }
  if (status === 'unknown') return { kind: 'unknown', governanceBlocker: false };
  return { kind: 'fully_satisfied', governanceBlocker: false };
}

function classify(input: {
  ready: boolean;
  gaps: ReadinessGap[];
  anyDeclaredOnly: boolean;
  anyGovernance: boolean;
  anyUnavailable: boolean;
  whoCan: number;
}): ReadinessClass {
  if (input.anyGovernance) return 'blocked';
  if (!input.whoCan && input.gaps.some((g) => g.kind !== 'fully_satisfied')) return 'blocked';
  if (input.anyUnavailable) return 'requires_preparation';
  if (input.anyDeclaredOnly) return 'conditionally_ready';
  if (input.ready && input.gaps.some((g) => g.kind === 'satisfied_with_limitations')) {
    return 'ready_with_constraints';
  }
  if (input.ready) return 'ready';
  if (input.gaps.every((g) => g.kind === 'unknown' || g.kind === 'declared_but_unverified')) {
    return 'insufficient_evidence';
  }
  return 'requires_preparation';
}

function strategiesFor(
  objective: string,
  gaps: ReadinessGap[],
  toolAvailability?: Record<string, boolean>,
): ExecutionStrategyOption[] {
  const out: ExecutionStrategyOption[] = [];
  const needsImage = /video|trailer|documentary|illustration|image/i.test(objective);
  if (needsImage || gaps.some((g) => g.capabilityId === 'image_generation')) {
    const openai = toolAvailability?.openai_images !== false;
    const comfy = toolAvailability?.comfyui === true;
    out.push({
      id: 'images-openai',
      title: 'Cloud image generation (OpenAI)',
      summary: openai
        ? 'Use configured OpenAI Images for visuals now.'
        : 'OpenAI Images not confirmed available — configure credentials first.',
      tradeoffs: ['Provider cost', 'External transmission of prompts'],
      requiresPreparation: !openai,
    });
    out.push({
      id: 'images-comfy',
      title: 'Local ComfyUI',
      summary: comfy
        ? 'Local ComfyUI appears available.'
        : 'ComfyUI unavailable or unverified — investigate via Research & Innovation / Product Evolution.',
      tradeoffs: ['Lower recurring cloud cost', 'Requires GPU and verified workflow'],
      requiresPreparation: !comfy,
    });
  }
  if (toolAvailability?.tts === false || /narrat|voice|tts/i.test(objective)) {
    out.push({
      id: 'narration-gap',
      title: 'Narration / TTS preparation',
      summary: 'Configure or verify a TTS engine before claiming video narration readiness.',
      tradeoffs: ['Blocks polished AV deliverables until available'],
      requiresPreparation: true,
    });
  }
  if (!out.length) {
    out.push({
      id: 'work-engine-default',
      title: 'Supervised Work Specification',
      summary: 'Proceed via Work Engine under supervised policy with HITL for restricted actions.',
      tradeoffs: ['Does not bypass missing permissions or tools'],
      requiresPreparation: false,
    });
  }
  return out;
}

/**
 * Mission Readiness Assessment — advisory only; does not authorise consequential actions.
 */
export function assessMissionReadiness(input: AssessMissionInput): MissionReadinessAssessment {
  const now = input.now ?? new Date().toISOString();
  const requirements =
    input.requirements?.length ? input.requirements : inferRequirementsFromObjective(input.objective);
  const { plan } = readinessForRequirements(input.graphInput, requirements);
  const catalog = mergeCapabilityCatalog(input.graphInput.customCapabilities ?? []);
  const titleOf = (id: string) => catalog.find((c) => c.id === id)?.title ?? id;

  const gaps: ReadinessGap[] = [];
  for (const req of requirements.filter((r) => r.role === 'mandatory')) {
    const resolved = resolveCapability(req.capabilityId, input.graphInput);
    const passports = input.graphInput.employees
      .filter((e) => e.actorKind !== 'human')
      .map((e) => buildEmployeePassport({ employeeId: e.id, graphInput: input.graphInput }))
      .filter(Boolean);
    const entry = passports
      .flatMap((p) => p!.entries)
      .find((e) => e.capabilityId === req.capabilityId);
    const mapped = gapKindFromStatus(resolved.status, entry?.state);
    if (mapped.kind === 'fully_satisfied' && entry?.state === 'demonstrated_with_limitations') {
      gaps.push({
        capabilityId: req.capabilityId,
        title: titleOf(req.capabilityId),
        kind: 'satisfied_with_limitations',
        detail: entry.limitations.join(' ') || resolved.reasons.join(' '),
        governanceBlocker: false,
      });
      continue;
    }
    if (mapped.kind === 'fully_satisfied') continue;
    gaps.push({
      capabilityId: req.capabilityId,
      title: titleOf(req.capabilityId),
      detail: resolved.reasons.join(' ') || req.note || mapped.kind,
      ...mapped,
    });
  }

  // Explicit tool probes (e.g. TTS) as gaps when mission text implies them.
  if (/narrat|tts|voice-over|voice over/i.test(input.objective) && input.toolAvailability?.tts === false) {
    gaps.push({
      capabilityId: 'tts',
      title: 'Narration / TTS',
      kind: 'missing_tool',
      detail: 'TTS capability not available or unverified.',
      governanceBlocker: false,
    });
  }
  if (/ffmpeg|video assembly|edit video|trailer|documentary/i.test(input.objective)) {
    if (input.toolAvailability?.ffmpeg === false) {
      gaps.push({
        capabilityId: 'ffmpeg',
        title: 'Video assembly (FFmpeg)',
        kind: 'missing_tool',
        detail: 'FFmpeg not available or unverified.',
        governanceBlocker: false,
      });
    }
  }

  const anyGovernance = gaps.some((g) => g.governanceBlocker);
  const anyDeclaredOnly = gaps.some((g) => g.kind === 'declared_but_unverified');
  const anyUnavailable = gaps.some(
    (g) =>
      g.kind === 'missing_tool' ||
      g.kind === 'temporarily_unavailable' ||
      g.kind === 'missing_resource',
  );

  const classification = classify({
    ready: plan.ready && gaps.filter((g) => g.kind !== 'satisfied_with_limitations').length === 0,
    gaps,
    anyDeclaredOnly,
    anyGovernance,
    anyUnavailable,
    whoCan: plan.whoCan.length,
  });

  const employeeMatches = plan.whoCan.map((who) => {
    const passport = buildEmployeePassport({
      employeeId: who.employeeId,
      graphInput: input.graphInput,
    });
    const relevant = passport?.entries.filter((e) =>
      requirements.some((r) => r.capabilityId === e.capabilityId),
    );
    return {
      employeeId: who.employeeId,
      title: who.title,
      competencyStates: (relevant ?? []).map((e) => e.state),
      openAssignments: who.openAssignments,
      notes: [
        `Graph cover status: ${who.status}`,
        ...(relevant?.some((e) => e.state === 'declared_only')
          ? ['Some required competencies are declared only.']
          : []),
      ],
    };
  });

  const governanceNotes: string[] = [];
  if (anyGovernance) {
    governanceNotes.push(
      'Permission / authority blockers present — agents must not bypass HITL or escalate privileges.',
    );
  }
  if (/publish|deploy|production/i.test(input.objective)) {
    governanceNotes.push('Publication/deployment requires explicit human approval under existing HITL rules.');
  }

  const recommendedPreparations = [
    ...gaps
      .filter((g) => !g.governanceBlocker)
      .map((g) => `Address ${g.title}: ${g.detail}`),
    ...plan.acquisition.slice(0, 5).map((a) => `${a.title}: ${a.summary}`),
  ].slice(0, 12);

  return {
    id: input.id,
    objective: input.objective.trim(),
    classification,
    requirements: requirements.map((r) => ({
      capabilityId: r.capabilityId,
      role: r.role,
      note: r.note,
    })),
    gaps,
    employeeMatches,
    strategies: strategiesFor(input.objective, gaps, input.toolAvailability),
    resourceNotes: input.resourceNotes ?? [],
    governanceNotes,
    assumptions: [
      'Requirement decomposition is heuristic unless CapRequirements were supplied explicitly.',
      'Assessment is advisory and does not authorise consequential actions.',
    ],
    recommendedPreparations,
    evidenceNote:
      'Derived from Capability Graph, Competency Passports, optional tool probes and resource notes. Narratable plans alone never imply Ready.',
    createdAt: now,
  };
}

/** Re-export for callers that already hold requirements. */
export function planForRequirements(graphInput: CapabilityGraphInput, requirements: CapRequirement[]) {
  return queryCapabilityPlan(graphInput, requirements);
}
