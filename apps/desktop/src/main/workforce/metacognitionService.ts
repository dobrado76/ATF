import { generateEntityId } from '@mmg/schemas';
import {
  readKnowledgeGapsStore,
  readKnowledgeIntegrityReport,
} from '@mmg/domain/contextSeeds';
import {
  appendAssessment,
  assessOrganisation,
  createProductProposal,
  formatMetacognitionBrief,
  listWorkSpecifications,
  readAssumptionStore,
  readAttentionStore,
  readLearningStore,
  readMetacognitionStore,
  readModelRegistryStore,
  writeMetacognitionStore,
  writeProductProposal,
  type MetacognitionAssessment,
  type MetacognitionInput,
  type ProductDiscoverySeed,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { capabilityService } from './capabilityService.js';
import { capabilityGraphService } from './capabilityGraphService.js';
import { workforceService } from './workforceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function organizationId(): string | undefined {
  return libraryService.query({ entityType: 'company' })[0]?.id;
}

function newId(prefix: 'META' | 'WFGAP'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function gatherInput(root: string, now: string): Result<MetacognitionInput> {
  const orgId = organizationId();
  if (!orgId) return { ok: false, message: 'Open a library with an organisation first.' };

  const snap = workforceService.snapshot();
  const employees = snap.ok
    ? (snap.desk as { snapshot: { employees: Array<{ id: string; title: string; status: string }> } }).snapshot.employees
    : [];

  const specs = listWorkSpecifications(root).map((spec) => {
    const employeeId = spec.steps.find((step) => step.employeeId)?.employeeId;
    return {
      id: spec.id,
      title: spec.title,
      state: spec.state,
      ...(spec.result?.outcome ? { outcome: spec.result.outcome } : {}),
      ...(spec.updatedAt ? { updatedAt: spec.updatedAt } : {}),
      ...(employeeId ? { employeeId } : {}),
    };
  });

  const runsResult = capabilityService.listRuns();
  const capabilityRuns = runsResult.ok
    ? runsResult.runs.map((run) => ({
      id: run.id,
      startedAt: run.startedAt,
      results: (run.results ?? []).map((result) => ({
        employeeId: result.employeeId,
        outcome: result.outcome,
        checkId: result.checkId,
      })),
    }))
    : [];

  const assumptions = readAssumptionStore(root).assumptions.map((item) => ({
    id: item.id,
    statement: item.statement,
    status: item.status,
    impact: item.impactIfIncorrect,
  }));

  const integrity = readKnowledgeIntegrityReport(root);
  const integrityFindings = (integrity?.findings ?? []).map((item) => ({
    id: item.id,
    severity: item.severity,
    title: item.summary,
  }));

  const knowledgeGaps = readKnowledgeGapsStore(root).gaps.map((item) => ({
    id: item.id,
    title: item.description,
    status: item.status,
  }));

  const learning = readLearningStore(root, now);
  const attention = readAttentionStore(root, now);
  const openAttention = attention.items.filter((item) => !['resolved', 'dismissed'].includes(item.state));

  let modelOutcomes: MetacognitionInput['modelOutcomes'] = [];
  try {
    const mir = readModelRegistryStore(root);
    modelOutcomes = (mir.outcomes ?? []).slice(-40).map((item) => ({
      modelId: item.modelEntryId,
      success: item.verificationOutcome === 'verified_success',
      note: item.verificationOutcome,
    }));
  } catch {
    modelOutcomes = [];
  }

  const singlePointFailures: string[] = [];
  try {
    const inventory = capabilityGraphService.inventory();
    if (inventory.ok) {
      for (const item of inventory.graph.inventory) {
        if (item.providers.length <= 1 && (item.status === 'available_verified' || item.status === 'available_unverified')) {
          // Only flag when a capability is available through a solitary provider.
          if (item.providers.length === 1) {
            singlePointFailures.push(`${item.title} depends on a single provider.`);
          }
        }
        if (item.status === 'missing' || item.status === 'permission_denied' || item.status === 'temporarily_unavailable') {
          singlePointFailures.push(`${item.title} is ${item.status.replaceAll('_', ' ')}.`);
        }
      }
    }
  } catch {
    // Cap Graph optional.
  }

  return {
    ok: true,
    organizationId: orgId,
    now,
    assessmentId: newId('META'),
    workSpecs: specs,
    capabilityRuns,
    employees: employees.map((item) => ({ id: item.id, title: item.title, status: item.status })),
    assumptions,
    integrityFindings,
    knowledgeGaps,
    learningObservations: learning.observations.length,
    learningLessons: learning.lessons.map((item) => ({
      id: item.id,
      statement: item.statement,
      status: item.status,
      sampleSize: item.sampleSize,
      ...(item.uncertainty?.level ? { uncertainty: item.uncertainty.level } : {}),
    })),
    attentionCritical: openAttention.filter((item) => item.priority === 'critical').length,
    attentionOpen: openAttention.length,
    modelOutcomes,
    singlePointFailures: [...new Set(singlePointFailures)].slice(0, 8),
    knownSoftwareLimitations: [
      'Running MCC process cannot silently modify its own executable.',
      'Long-running research session recovery depends on provider/runtime behaviour — verify before trusting multi-hour tasks.',
    ],
  };
}

export const metacognitionService = {
  latest(): Result<{ assessment: MetacognitionAssessment | null; brief: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readMetacognitionStore(root);
    const assessment = store.assessments[0] ?? null;
    return {
      ok: true,
      assessment,
      brief: assessment ? formatMetacognitionBrief(assessment) : 'No assessment yet. Run a Chief of Staff self-assessment.',
      message: assessment
        ? `Latest assessment ${assessment.generatedAt}: ${assessment.weaknesses.length} weakness(es), ${assessment.unknowns.length} unknown(s).`
        : 'No metacognition assessment stored yet.',
    };
  },

  /** Compact org-context brief for CoS / Advisor — no opaque score. */
  brief(): Result<{ context: string; message: string }> {
    const latest = this.latest();
    if (!latest.ok) return latest;
    return {
      ok: true,
      context: latest.brief,
      message: latest.message,
    };
  },

  assess(): Result<{ assessment: MetacognitionAssessment; brief: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const gathered = gatherInput(root, now);
    if (!gathered.ok) return gathered;
    const { ok: _ok, ...input } = gathered;
    const assessment = assessOrganisation(input);
    writeMetacognitionStore(root, appendAssessment(readMetacognitionStore(root, now), assessment, now));
    return {
      ok: true,
      assessment,
      brief: formatMetacognitionBrief(assessment),
      message: `Self-assessment complete: ${assessment.highestImpactLimitations.length} high-impact limitation(s), ${assessment.proposals.length} draft proposal(s). Not an intelligence score.`,
    };
  },

  promoteProposal(input: { assessmentId: string; proposalId: string }): Result<{ productProposalId?: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readMetacognitionStore(root);
    const assessment = store.assessments.find((item) => item.id === input.assessmentId) ?? store.assessments[0];
    if (!assessment) return { ok: false, message: 'Assessment not found.' };
    const draft = assessment.proposals.find((item) => item.id === input.proposalId);
    if (!draft) return { ok: false, message: 'Proposal draft not found.' };

    if (draft.target === 'product_evolution' && draft.productSeed) {
      const seed: ProductDiscoverySeed = {
        title: draft.productSeed.title,
        scope: 'workforce_coordination',
        discoverySource: 'workflow_friction',
        evidenceKind: 'evidence_backed',
        unmetOrAnticipatedNeed: draft.productSeed.unmetOrAnticipatedNeed,
        evidence: draft.productSeed.evidence,
        expectedBenefits: draft.productSeed.expectedBenefits,
        proposedUxAndFunctionality: draft.rationale,
        architecturalImplications: 'Metacognition-driven Product Evolution proposal; uses existing supervisor path.',
        estimatedEffort: 'bounded',
        risks: ['Misdiagnosed root cause', 'Premature optimisation'],
        alternatives: ['Operational workaround', 'Additional Health Checks before software change'],
        acceptanceCriteria: draft.productSeed.acceptanceCriteria,
        designGate: {
          whyExistInMcc: 'Addresses evidence-backed operational limitation from organisational self-assessment.',
          existingFeatureAlternative: 'Manual process change without software.',
          addedComplexity: 'Reuses Product Evolution; no parallel proposal system.',
          simplifiesOrConsolidates: true,
        },
        fingerprintSeed: `metacognition:${assessment.id}:${draft.id}`,
      };
      const created = createProductProposal({
        id: newId('WFGAP'),
        organizationId: assessment.organizationId,
        seed,
      });
      if (!created.ok) return created;
      writeProductProposal(root, created.proposal);
      return {
        ok: true,
        productProposalId: created.proposal.id,
        message: 'Promoted into Product Evolution for governed review. Constitution and Work Engine gates still apply.',
      };
    }

    return {
      ok: true,
      message: `Draft retained as ${draft.target} recommendation. Apply via Skills, MIR evaluation, Knowledge Integrity or planning — not auto-executed.`,
    };
  },
};
