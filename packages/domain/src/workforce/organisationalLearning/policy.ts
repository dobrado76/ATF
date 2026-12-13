import type { LearningPolicy, LearningPolicyMode, LearningStore } from './types.js';
import { LEARNING_SCHEMA, LEARNING_SCHEMA_VERSION } from './types.js';

export const DEFAULT_LEARNING_POLICY: LearningPolicy = {
  mode: 'recommend',
  minSamplesForSupport: 5,
  maxExperimentCostUsd: 2,
  cannotExpandPermissions: true,
  updatedAt: '1970-01-01T00:00:00.000Z',
  updatedBy: 'system',
};

export function emptyLearningStore(now: string): LearningStore {
  return {
    schema: LEARNING_SCHEMA,
    schemaVersion: LEARNING_SCHEMA_VERSION,
    updatedAt: now,
    policy: { ...DEFAULT_LEARNING_POLICY, updatedAt: now },
    observations: [],
    lessons: [],
    experiments: [],
    proposals: [],
  };
}

export function setLearningPolicy(
  store: LearningStore,
  input: { mode?: LearningPolicyMode; minSamplesForSupport?: number; maxExperimentCostUsd?: number; actor: string; now: string },
): LearningStore {
  return {
    ...store,
    updatedAt: input.now,
    policy: {
      ...store.policy,
      ...(input.mode ? { mode: input.mode } : {}),
      ...(input.minSamplesForSupport != null ? { minSamplesForSupport: Math.max(3, input.minSamplesForSupport) } : {}),
      ...(input.maxExperimentCostUsd != null ? { maxExperimentCostUsd: Math.max(0.1, input.maxExperimentCostUsd) } : {}),
      cannotExpandPermissions: true,
      updatedAt: input.now,
      updatedBy: input.actor,
    },
  };
}

export function authorizeLearningAction(
  policy: LearningPolicy,
  action: 'observe' | 'recommend' | 'start_experiment' | 'apply_low_risk' | 'consequential_change',
): { ok: true } | { ok: false; message: string } {
  if (action === 'observe') return { ok: true };
  if (policy.mode === 'observe_only') {
    return { ok: false, message: 'Learning policy is observe-only; recommendations and experiments stay paused.' };
  }
  if (action === 'recommend') {
    if (['recommend', 'execute_approved_experiments', 'apply_approved_low_risk', 'require_review'].includes(policy.mode)) {
      return { ok: true };
    }
    return { ok: false, message: 'Recommendations are disabled under the current learning policy.' };
  }
  if (action === 'start_experiment') {
    if (policy.mode === 'execute_approved_experiments' || policy.mode === 'apply_approved_low_risk') return { ok: true };
    if (policy.mode === 'require_review') {
      return { ok: false, message: 'Experiments require explicit human review under the current policy.' };
    }
    return { ok: false, message: 'Approved experiments are not enabled. Change learning policy first.' };
  }
  if (action === 'apply_low_risk') {
    if (policy.mode === 'apply_approved_low_risk') return { ok: true };
    return { ok: false, message: 'Low-risk policy application is not enabled.' };
  }
  return { ok: false, message: 'Consequential learning changes always require human review; the engine cannot expand its own permissions.' };
}
