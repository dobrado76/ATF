import { assertProtocolIntact, lockProtocol } from './protocol.js';
import { buildStatisticalReport } from './stats.js';
import type {
  CausalArm,
  CausalExperiment,
  CausalExperimentStatus,
  ExperimentDecision,
  OutcomeMeasure,
} from './types.js';

export function createExperiment(input: {
  id: string;
  now: string;
  actor: string;
  title: string;
  hypothesis: string;
  intervention: string;
  targetPopulation: string;
  method: CausalExperiment['method'];
  baselineDescription: string;
  controlDescription: string;
  treatmentDescription: string;
  outcomeMeasures: OutcomeMeasure[];
  plannedSampleSize: number;
  budgetUsd: number;
  evaluationMethodNote: string;
  arms: Array<Pick<CausalArm, 'id' | 'role' | 'label' | 'configuration'>>;
  confounders?: CausalExperiment['confounders'];
  stoppingConditions?: CausalExperiment['stoppingConditions'];
  executionConstraints?: string[];
  links?: CausalExperiment['links'];
  randomisationSeed?: string;
}): CausalExperiment {
  return {
    id: input.id,
    title: input.title.trim(),
    hypothesis: input.hypothesis.trim(),
    intervention: input.intervention.trim(),
    targetPopulation: input.targetPopulation.trim(),
    method: input.method,
    baselineDescription: input.baselineDescription.trim(),
    controlDescription: input.controlDescription.trim(),
    treatmentDescription: input.treatmentDescription.trim(),
    outcomeMeasures: input.outcomeMeasures,
    confounders: input.confounders ?? [],
    plannedSampleSize: Math.max(2, input.plannedSampleSize),
    executionConstraints: input.executionConstraints ?? [
      'Separate from ordinary task execution',
      'Approved budget and scope only',
    ],
    budgetUsd: Math.max(0, input.budgetUsd),
    spentUsd: 0,
    evaluationMethodNote: input.evaluationMethodNote.trim(),
    stoppingConditions: input.stoppingConditions ?? [
      { kind: 'max_cost_usd', threshold: input.budgetUsd },
      { kind: 'max_samples', threshold: input.plannedSampleSize },
    ],
    status: 'draft',
    arms: input.arms.map((arm) => ({
      ...arm,
      sampleSize: 0,
      outcomes: {},
      costUsd: 0,
    })),
    links: input.links ?? {},
    ...(input.randomisationSeed ? { randomisationSeed: input.randomisationSeed, randomisationValid: true } : {}),
    provenance: [{ at: input.now, actor: input.actor, event: 'drafted' }],
    createdAt: input.now,
    updatedAt: input.now,
  };
}

const FLOW: CausalExperimentStatus[] = ['draft', 'approved', 'running', 'completed', 'decision_recorded'];

export function transitionStatus(
  experiment: CausalExperiment,
  status: CausalExperimentStatus,
  now: string,
  actor: string,
  note?: string,
): CausalExperiment | { ok: false; message: string } {
  if (status === 'approved') {
    const locked = experiment.protocol ? experiment : lockProtocol(experiment, now, actor);
    if ('ok' in locked && locked.ok === false) return locked;
    experiment = locked as CausalExperiment;
  }
  if (status === 'running') {
    if (experiment.status !== 'approved' && experiment.status !== 'paused' && experiment.status !== 'running') {
      return { ok: false, message: 'Approve the experiment before running.' };
    }
    const intact = assertProtocolIntact(experiment);
    if (!intact.ok) return intact;
    if (!experiment.baselineDescription.trim()) return { ok: false, message: 'Missing baseline description.' };
  }
  if (status === 'aborted' || status === 'paused') {
    return {
      ...experiment,
      status,
      interrupted: status === 'paused' || status === 'aborted',
      updatedAt: now,
      provenance: [...experiment.provenance, { at: now, actor, event: status, ...(note ? { note } : {}) }],
    };
  }
  if (status === 'completed' && experiment.status !== 'running' && experiment.status !== 'paused') {
    return { ok: false, message: 'Complete only after running (or resume from pause).' };
  }
  void FLOW;
  return {
    ...experiment,
    status,
    updatedAt: now,
    provenance: [...experiment.provenance, { at: now, actor, event: status, ...(note ? { note } : {}) }],
  };
}

export function recordArmOutcomes(
  experiment: CausalExperiment,
  input: {
    armId: string;
    metricId: string;
    values: number[];
    costUsd?: number;
    now: string;
    actor: string;
  },
): CausalExperiment | { ok: false; message: string } {
  if (experiment.status !== 'running' && experiment.status !== 'paused') {
    return { ok: false, message: 'Record outcomes only while running or paused.' };
  }
  if (experiment.spentUsd + (input.costUsd ?? 0) > experiment.budgetUsd) {
    return { ok: false, message: 'Cost limit reached — stop or raise approved budget.' };
  }
  const arm = experiment.arms.find((a) => a.id === input.armId);
  if (!arm) return { ok: false, message: 'Arm not found.' };
  if (!experiment.outcomeMeasures.some((m) => m.id === input.metricId)) {
    return { ok: false, message: 'Unknown metric — not in locked outcome measures.' };
  }

  const nextArm: CausalArm = {
    ...arm,
    outcomes: {
      ...arm.outcomes,
      [input.metricId]: [...(arm.outcomes[input.metricId] ?? []), ...input.values],
    },
    sampleSize: arm.sampleSize + input.values.length,
    costUsd: arm.costUsd + (input.costUsd ?? 0),
  };

  return {
    ...experiment,
    arms: experiment.arms.map((a) => (a.id === nextArm.id ? nextArm : a)),
    spentUsd: experiment.spentUsd + (input.costUsd ?? 0),
    updatedAt: input.now,
    provenance: [...experiment.provenance, {
      at: input.now,
      actor: input.actor,
      event: 'outcomes_recorded',
      note: `${input.armId}:${input.metricId} n+=${input.values.length}`,
    }],
  };
}

export function analyseExperiment(
  experiment: CausalExperiment,
  now: string,
  actor: string,
): CausalExperiment | { ok: false; message: string } {
  const intact = assertProtocolIntact(experiment);
  if (!intact.ok) return intact;
  const primaryId = experiment.protocol?.primaryMetricIds[0] ?? experiment.outcomeMeasures.find((m) => m.primary)?.id;
  if (!primaryId) return { ok: false, message: 'No primary metric.' };
  const measure = experiment.outcomeMeasures.find((m) => m.id === primaryId)!;
  const control = experiment.arms.find((a) => a.role === 'control' || a.role === 'baseline');
  const treatment = experiment.arms.find((a) => a.role === 'treatment' || a.role === 'comparison');
  if (!control || !treatment) return { ok: false, message: 'Need control/baseline and treatment/comparison arms.' };

  const controlValues = control.outcomes[primaryId] ?? [];
  const treatmentValues = treatment.outcomes[primaryId] ?? [];
  const missingBaseline = !experiment.baselineDescription.trim() || controlValues.length === 0;

  const unresolvedConfounders = experiment.confounders.filter((c) => !c.mitigation?.trim());
  const results = buildStatisticalReport({
    method: experiment.method,
    control: controlValues,
    treatment: treatmentValues,
    minimumMeaningfulEffect: measure.minimumMeaningfulEffect,
    unit: measure.unit,
    confounders: experiment.confounders.map((c) => c.description),
    limitations: [
      ...(experiment.interrupted ? ['Experiment was interrupted; partial data only.'] : []),
      'Do not overstate causal certainty.',
    ],
    randomisationValid: experiment.randomisationValid,
    missingBaseline,
    confoundingUnresolved: unresolvedConfounders.length > 0,
  });

  return {
    ...experiment,
    status: experiment.status === 'running' || experiment.status === 'paused' ? 'completed' : experiment.status,
    results,
    updatedAt: now,
    provenance: [...experiment.provenance, { at: now, actor, event: 'analysed', note: results.causalClaim }],
  };
}

export function recordDecision(
  experiment: CausalExperiment,
  input: { decision: ExperimentDecision; note: string; followUp?: string; now: string; actor: string },
): CausalExperiment | { ok: false; message: string } {
  if (!experiment.results) return { ok: false, message: 'Analyse results before recording a decision.' };
  if (experiment.results.causalClaim === 'not_causal' && input.decision === 'adopt' && !/observational|provisional/i.test(input.note)) {
    return { ok: false, message: 'Cannot adopt as proven from observational-only results without noting provisional status.' };
  }
  return {
    ...experiment,
    status: 'decision_recorded',
    decision: input.decision,
    decisionNote: input.note.trim(),
    ...(input.followUp ? { followUp: input.followUp.trim() } : {}),
    updatedAt: input.now,
    provenance: [...experiment.provenance, { at: input.now, actor: input.actor, event: 'decision', note: input.decision }],
  };
}

/** Deterministic assignment helper — flags invalid randomisation when seed missing for A/B. */
export function assignArmIndex(seed: string | undefined, unitId: string, armCount: number): { index: number; valid: boolean } {
  if (!seed || armCount <= 0) return { index: 0, valid: false };
  let hash = 0;
  const key = `${seed}:${unitId}`;
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return { index: hash % armCount, valid: true };
}
