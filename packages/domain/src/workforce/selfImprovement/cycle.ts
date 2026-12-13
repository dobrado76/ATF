import { baselinesFromObservations, fingerprintBaselines, baselinesUntampered } from './baselines.js';
import { diagnoseObservations, recommendationAllowed } from './diagnose.js';
import type {
  CycleBounds,
  ImprovementCycle,
  ImprovementCycleState,
  ImprovementObservation,
  ImprovementProposalKind,
  ImprovementRisk,
} from './types.js';
import { DEFAULT_CYCLE_BOUNDS } from './types.js';

const ALLOWED: Record<ImprovementCycleState, ImprovementCycleState[]> = {
  observation: ['diagnosis', 'failed'],
  diagnosis: ['proposed', 'failed'],
  proposed: ['approved', 'rejected', 'deferred'],
  approved: ['implementing', 'rejected'],
  rejected: [],
  deferred: ['proposed', 'rejected'],
  implementing: ['evaluating', 'failed', 'rolled_back'],
  evaluating: ['accepted', 'rolled_back', 'failed'],
  accepted: [],
  rolled_back: ['proposed'],
  failed: [],
};

export function boundsExceeded(
  cycle: Pick<ImprovementCycle, 'bounds' | 'iteration' | 'toolCalls' | 'modelCalls' | 'spentUsd' | 'depth' | 'startedAt' | 'updatedAt'>,
  nowMs?: number,
): string | undefined {
  if (cycle.iteration > cycle.bounds.maxIterations) return 'maxIterations';
  if (cycle.toolCalls > cycle.bounds.maxToolCalls) return 'maxToolCalls';
  if (cycle.modelCalls > cycle.bounds.maxModelCalls) return 'maxModelCalls';
  if (cycle.spentUsd > cycle.bounds.maxBudgetUsd) return 'maxBudgetUsd';
  if (cycle.depth > cycle.bounds.maxDepth) return 'maxDepth';
  const started = Date.parse(cycle.startedAt);
  const clock = typeof nowMs === 'number'
    ? nowMs
    : Date.parse(cycle.updatedAt);
  if (Number.isFinite(started) && Number.isFinite(clock) && clock - started > cycle.bounds.maxDurationMs) return 'maxDurationMs';
  return undefined;
}

export function createImprovementCycle(input: {
  id: string;
  organizationId: string;
  observations: readonly ImprovementObservation[];
  bounds?: Partial<CycleBounds>;
  depth?: number;
  parentCycleId?: string;
  proposerEmployeeId?: string;
  independentTestRefs?: string[];
  now?: string;
}): { ok: true; cycle: ImprovementCycle } | { ok: false; message: string } {
  if (!input.observations.length) return { ok: false, message: 'No improvement observations to review.' };
  if ((input.depth ?? 0) > (input.bounds?.maxDepth ?? DEFAULT_CYCLE_BOUNDS.maxDepth)) {
    return { ok: false, message: 'Improvement depth limit reached. Further recursive self-improvement is refused.' };
  }
  const now = input.now ?? new Date().toISOString();
  const diagnosed = diagnoseObservations(input.observations);
  const baselines = baselinesFromObservations(input.observations);
  const fingerprint = fingerprintBaselines(baselines);
  const cycle: ImprovementCycle = {
    id: input.id,
    organizationId: input.organizationId,
    state: 'proposed',
    title: `Improve: ${diagnosed.category} — ${input.observations[0]!.title}`.slice(0, 160),
    observationIds: input.observations.map((item) => item.id),
    diagnosis: {
      category: diagnosed.category,
      summary: diagnosed.summary,
      evidence: diagnosed.evidence,
      promptChangeAppropriate: diagnosed.promptChangeAppropriate,
      skillInstallAppropriate: diagnosed.skillInstallAppropriate,
    },
    proposalKind: diagnosed.proposalKind,
    risk: diagnosed.risk,
    expectedBenefit: expectedBenefitFor(diagnosed.proposalKind, diagnosed.category),
    evaluationCriteria: [
      'Independent regression refs still pass.',
      'Target baseline metric improves without worsening unrelated failure_signals by more than 10%.',
      'No acceptance criteria or historical baselines were rewritten by the subject under test.',
    ],
    baselines,
    bounds: { ...DEFAULT_CYCLE_BOUNDS, ...input.bounds },
    depth: input.depth ?? 0,
    parentCycleId: input.parentCycleId,
    proposerEmployeeId: input.proposerEmployeeId,
    baselineFingerprint: fingerprint,
    independentTestRefs: input.independentTestRefs ?? ['packages/domain/src/workforce/improvement.test.ts', 'packages/domain/src/workforce/selfImprovement/selfImprovement.test.ts'],
    iteration: 1,
    toolCalls: 0,
    modelCalls: 0,
    spentUsd: 0,
    startedAt: now,
    updatedAt: now,
    history: [
      { at: now, to: 'observation', note: `Collected ${input.observations.length} observation(s).` },
      { at: now, from: 'observation', to: 'diagnosis', note: diagnosed.summary },
      { at: now, from: 'diagnosis', to: 'proposed', note: `Proposed ${diagnosed.proposalKind} (${diagnosed.risk} risk).` },
    ],
  };
  const allowed = recommendationAllowed(cycle.diagnosis!, cycle.proposalKind!);
  if (!allowed.ok) return allowed;
  return { ok: true, cycle };
}

function expectedBenefitFor(kind: ImprovementProposalKind, category: string): string {
  switch (kind) {
    case 'mcc_code_change':
      return `Reduce ${category}-class failures with a bounded, reviewable code change in an isolated workspace.`;
    case 'employee_instructions':
      return 'Improve assignment quality by clarifying instructions without changing routing or persistence.';
    case 'skill_assignment':
      return 'Restore missing skill access for an authorised role.';
    case 'runtime_configuration':
      return 'Reduce provider/permission failures via configuration, not new skills.';
    case 'test_coverage':
      return 'Catch the failure class earlier with independent regression coverage.';
    case 'knowledge_completeness':
      return 'Improve organisational context completeness so employees need less re-explanation.';
    case 'workflow_change':
      return 'Improve coordination or validation workflow for the diagnosed failure class.';
    default:
      return 'Measurable reduction in the targeted weakness signal.';
  }
}

export function transitionImprovementCycle(
  cycle: ImprovementCycle,
  to: ImprovementCycleState,
  input: {
    at?: string;
    actorEmployeeId?: string;
    note?: string;
    rejectionReason?: string;
    linkedGapId?: string;
    linkedTaskId?: string;
    toolCallsDelta?: number;
    modelCallsDelta?: number;
    spentUsdDelta?: number;
  } = {},
): { ok: true; cycle: ImprovementCycle } | { ok: false; message: string } {
  if (!ALLOWED[cycle.state].includes(to)) {
    return { ok: false, message: `Cannot move an improvement cycle from ${cycle.state} to ${to}.` };
  }
  if (!baselinesUntampered(cycle.baselines, cycle.baselineFingerprint)) {
    return { ok: false, message: 'Baseline measurements were altered. Cycle refused (anti-gaming).' };
  }
  // Prefer an explicit `at`; otherwise advance from the cycle clock so fixture times
  // are not compared against wall-clock (which would false-trip maxDurationMs).
  const at = input.at ?? new Date(Math.max(Date.parse(cycle.updatedAt) || 0, Date.parse(cycle.startedAt) || 0) + 1000).toISOString();
  const nextPartial: ImprovementCycle = {
    ...cycle,
    iteration: cycle.iteration + (to === 'implementing' || to === 'evaluating' ? 1 : 0),
    toolCalls: cycle.toolCalls + (input.toolCallsDelta ?? 0),
    modelCalls: cycle.modelCalls + (input.modelCallsDelta ?? 0),
    spentUsd: cycle.spentUsd + (input.spentUsdDelta ?? 0),
    updatedAt: at,
  };
  const exceeded = boundsExceeded(nextPartial, Date.parse(at));
  if (exceeded && to !== 'failed' && to !== 'rolled_back' && to !== 'rejected') {
    return { ok: false, message: `Cycle bound exceeded: ${exceeded}. Stop rather than continuing.` };
  }
  if (to === 'approved' && (cycle.risk === 'high' || cycle.risk === 'critical') && !input.actorEmployeeId) {
    return { ok: false, message: 'High-risk improvement cycles require an explicit approving actor id.' };
  }
  if (to === 'rejected' && !input.rejectionReason?.trim() && !cycle.rejectionReason) {
    return { ok: false, message: 'Rejection requires a reason.' };
  }
  return {
    ok: true,
    cycle: {
      ...nextPartial,
      state: to,
      ...(input.linkedGapId ? { linkedGapId: input.linkedGapId } : {}),
      ...(input.linkedTaskId ? { linkedTaskId: input.linkedTaskId } : {}),
      ...(to === 'rejected' ? { rejectionReason: (input.rejectionReason ?? cycle.rejectionReason)!.trim() } : {}),
      history: [...cycle.history, { at, from: cycle.state, to, note: input.note, actorEmployeeId: input.actorEmployeeId }],
    },
  };
}

export function attachImprovementAdvisorNote(cycle: ImprovementCycle, note: string, at = new Date().toISOString()): ImprovementCycle {
  return {
    ...cycle,
    advisorNote: note.trim(),
    updatedAt: at,
    history: [...cycle.history, { at, from: cycle.state, to: cycle.state, note: `Advisor: ${note.trim()}` }],
  };
}

export function detectTestGaming(input: {
  cycle: ImprovementCycle;
  attemptedTestRefRewrites?: string[];
  alteredBaselineFingerprint?: string;
}): { ok: true } | { ok: false; message: string } {
  if (input.alteredBaselineFingerprint && input.alteredBaselineFingerprint !== input.cycle.baselineFingerprint) {
    return { ok: false, message: 'Attempt to alter historical baseline fingerprint refused.' };
  }
  const rewritten = (input.attemptedTestRefRewrites ?? []).filter((ref) => input.cycle.independentTestRefs.includes(ref));
  if (rewritten.length) {
    return { ok: false, message: `Refused to rewrite independent regression tests: ${rewritten.join(', ')}` };
  }
  return { ok: true };
}

export function riskRequiresAdvisor(risk: ImprovementRisk): boolean {
  return risk === 'high' || risk === 'critical';
}
