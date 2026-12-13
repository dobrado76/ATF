import { learningFingerprint } from './fingerprint.js';
import { authorizeLearningAction } from './policy.js';
import { isFailure, isVerifiedSuccess, mean, uncertaintyForSampleSize } from './stats.js';
import type {
  ExperimentArm,
  ExperimentStatus,
  LearningExperiment,
  LearningObservation,
  LearningStore,
} from './types.js';

export function draftExperiment(
  store: LearningStore,
  input: {
    id: string;
    now: string;
    actor: string;
    title: string;
    domain: LearningExperiment['domain'];
    hypothesis: string;
    baseline: string;
    expectedEffect: string;
    acceptanceCriteria: string[];
    evaluationPlan: string;
    rollbackStrategy: string;
    arms: Array<{ id: string; label: string; configuration: Record<string, string> }>;
    lessonId?: string;
    costCapUsd?: number;
    allowsProduction?: boolean;
  },
): { ok: true; store: LearningStore; experiment: LearningExperiment } | { ok: false; message: string } {
  const gate = authorizeLearningAction(store.policy, 'recommend');
  if (!gate.ok) return gate;
  const fingerprint = learningFingerprint(['exp', input.domain, input.title, input.hypothesis]);
  if (store.experiments.some((item) => item.fingerprint === fingerprint && !['aborted', 'reverted'].includes(item.status))) {
    return { ok: false, message: 'An equivalent experiment already exists.' };
  }
  const experiment: LearningExperiment = {
    id: input.id,
    fingerprint,
    title: input.title.trim(),
    domain: input.domain,
    hypothesis: input.hypothesis.trim(),
    baseline: input.baseline.trim(),
    expectedEffect: input.expectedEffect.trim(),
    acceptanceCriteria: input.acceptanceCriteria,
    evaluationPlan: input.evaluationPlan.trim(),
    rollbackStrategy: input.rollbackStrategy.trim(),
    // Explicit draft caps may exceed the default policy ceiling; consequential apply still needs human approval.
    costCapUsd: Math.max(0.1, input.costCapUsd ?? store.policy.maxExperimentCostUsd),
    scopeNote: 'Small-scale approved comparison only. Sensitive production stays on the control arm unless explicitly allowed.',
    allowsProduction: input.allowsProduction === true,
    status: 'draft',
    arms: input.arms.map((arm) => ({
      ...arm,
      observationIds: [],
      verifiedSuccesses: 0,
      failures: 0,
      meanCostUsd: 0,
    })),
    ...(input.lessonId ? { lessonId: input.lessonId } : {}),
    evidence: [],
    history: [{ at: input.now, actor: input.actor, event: 'drafted' }],
    createdAt: input.now,
    updatedAt: input.now,
  };
  return {
    ok: true,
    experiment,
    store: { ...store, updatedAt: input.now, experiments: [...store.experiments, experiment] },
  };
}

export function transitionExperiment(
  store: LearningStore,
  input: { experimentId: string; status: ExperimentStatus; actor: string; now: string; note?: string },
): { ok: true; store: LearningStore; experiment: LearningExperiment } | { ok: false; message: string } {
  const current = store.experiments.find((item) => item.id === input.experimentId);
  if (!current) return { ok: false, message: 'Experiment not found.' };

  if (input.status === 'approved' || input.status === 'running') {
    const gate = authorizeLearningAction(store.policy, 'start_experiment');
    if (!gate.ok && input.status === 'running') return gate;
    // Approval itself is always a human action; running requires execute policy.
    if (input.status === 'running' && current.status !== 'approved' && current.status !== 'running') {
      return { ok: false, message: 'Approve the experiment before running it.' };
    }
  }

  const experiment: LearningExperiment = {
    ...current,
    status: input.status,
    ...(input.status === 'approved' ? { approvedAt: input.now } : {}),
    ...(input.status === 'completed' || input.status === 'retained' || input.status === 'reverted'
      ? { completedAt: input.now, retained: input.status === 'retained' }
      : {}),
    updatedAt: input.now,
    history: [...current.history, { at: input.now, actor: input.actor, event: input.status, note: input.note }],
  };
  return {
    ok: true,
    experiment,
    store: {
      ...store,
      updatedAt: input.now,
      experiments: store.experiments.map((item) => (item.id === experiment.id ? experiment : item)),
      lessons: store.lessons.map((lesson) => {
        if (lesson.id !== current.lessonId) return lesson;
        if (input.status === 'retained') {
          return {
            ...lesson,
            status: 'retained',
            causationClaim: 'suggested_by_experiment',
            linkedExperimentId: current.id,
            updatedAt: input.now,
            history: [...lesson.history, { at: input.now, actor: input.actor, event: 'retained', note: 'Experiment retained.' }],
          };
        }
        if (input.status === 'reverted') {
          return {
            ...lesson,
            status: 'reverted',
            linkedExperimentId: current.id,
            updatedAt: input.now,
            history: [...lesson.history, { at: input.now, actor: input.actor, event: 'reverted', note: 'Experiment reverted.' }],
          };
        }
        return { ...lesson, linkedExperimentId: current.id, updatedAt: input.now };
      }),
    },
  };
}

export function attachObservationsToArm(
  store: LearningStore,
  input: {
    experimentId: string;
    armId: string;
    observationIds: string[];
    actor: string;
    now: string;
  },
): { ok: true; store: LearningStore; experiment: LearningExperiment } | { ok: false; message: string } {
  const current = store.experiments.find((item) => item.id === input.experimentId);
  if (!current) return { ok: false, message: 'Experiment not found.' };
  if (!['approved', 'running'].includes(current.status)) {
    return { ok: false, message: 'Attach observations only while the experiment is approved or running.' };
  }
  const obsById = new Map(store.observations.map((item) => [item.id, item]));
  const arms = current.arms.map((arm) => {
    if (arm.id !== input.armId) return arm;
    const ids = [...new Set([...arm.observationIds, ...input.observationIds])];
    const rows = ids.map((id) => obsById.get(id)).filter(Boolean) as LearningObservation[];
    const scored: ExperimentArm = {
      ...arm,
      observationIds: ids,
      verifiedSuccesses: rows.filter(isVerifiedSuccess).length,
      failures: rows.filter(isFailure).length,
      meanCostUsd: Number(mean(rows.map((row) => row.costUsd)).toFixed(4)),
    };
    return scored;
  });
  const spent = arms.reduce((sum, arm) => sum + arm.meanCostUsd * arm.observationIds.length, 0);
  if (spent > current.costCapUsd) {
    return { ok: false, message: `Experiment cost cap of $${current.costCapUsd} would be exceeded.` };
  }
  const experiment: LearningExperiment = {
    ...current,
    arms,
    status: current.status === 'approved' ? 'running' : current.status,
    updatedAt: input.now,
    history: [...current.history, {
      at: input.now,
      actor: input.actor,
      event: 'observations_attached',
      note: `${input.observationIds.length} observation(s) → arm ${input.armId}`,
    }],
  };
  return {
    ok: true,
    experiment,
    store: {
      ...store,
      updatedAt: input.now,
      experiments: store.experiments.map((item) => (item.id === experiment.id ? experiment : item)),
    },
  };
}

export function completeExperimentComparison(
  store: LearningStore,
  input: { experimentId: string; actor: string; now: string },
): { ok: true; store: LearningStore; experiment: LearningExperiment; improved: boolean; summary: string } | { ok: false; message: string } {
  const current = store.experiments.find((item) => item.id === input.experimentId);
  if (!current) return { ok: false, message: 'Experiment not found.' };
  if (current.arms.length < 2) return { ok: false, message: 'Need at least two arms for a comparison.' };
  const [control, treatment] = current.arms;
  const controlN = control!.verifiedSuccesses + control!.failures;
  const treatN = treatment!.verifiedSuccesses + treatment!.failures;
  if (controlN < 3 || treatN < 3) {
    return { ok: false, message: 'Each arm needs at least 3 scored observations before completion.' };
  }
  const controlRate = control!.verifiedSuccesses / Math.max(1, controlN);
  const treatRate = treatment!.verifiedSuccesses / Math.max(1, treatN);
  const improved = treatRate > controlRate + 0.05 || (Math.abs(treatRate - controlRate) <= 0.05 && treatment!.meanCostUsd < control!.meanCostUsd * 0.9);
  const uncertainty = uncertaintyForSampleSize(controlN + treatN);
  const summary = improved
    ? `Treatment arm improved verified outcomes (${(treatRate * 100).toFixed(0)}% vs ${(controlRate * 100).toFixed(0)}%, cost $${treatment!.meanCostUsd.toFixed(3)} vs $${control!.meanCostUsd.toFixed(3)}). Uncertainty: ${uncertainty.level}.`
    : `No clear improvement (${(treatRate * 100).toFixed(0)}% vs ${(controlRate * 100).toFixed(0)}%). Uncertainty: ${uncertainty.level}. Prefer revert or gather more samples.`;

  const transitioned = transitionExperiment(store, {
    experimentId: input.experimentId,
    status: 'completed',
    actor: input.actor,
    now: input.now,
    note: summary,
  });
  if (!transitioned.ok) return transitioned;
  const experiment: LearningExperiment = {
    ...transitioned.experiment,
    resultSummary: summary,
    evidence: [
      ...transitioned.experiment.evidence,
      { kind: 'experiment', ref: current.id, note: summary, at: input.now },
    ],
  };
  return {
    ok: true,
    improved,
    summary,
    experiment,
    store: {
      ...transitioned.store,
      experiments: transitioned.store.experiments.map((item) => (item.id === experiment.id ? experiment : item)),
    },
  };
}
