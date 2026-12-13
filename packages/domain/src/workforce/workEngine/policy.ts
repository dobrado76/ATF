import { checkConstitutionalActions, type ConstitutionDocument } from '../constitution/index.js';
import type {
  WorkAction,
  WorkActionClass,
  WorkApproval,
  WorkExecutionPolicy,
  WorkLimits,
  WorkSpecification,
  WorkStep,
} from './types.js';

export const WORK_ACTION_CLASS: Record<WorkAction, WorkActionClass> = {
  read: 'safe',
  research: 'safe',
  analyse: 'safe',
  plan: 'safe',
  draft: 'safe',
  advise: 'safe',
  delegate: 'moderate',
  run_tests: 'moderate',
  isolated_code_change: 'moderate',
  write_library_draft: 'moderate',
  modify_canonical_data: 'consequential',
  publish_internal: 'consequential',
  apply_to_working_copy: 'consequential',
  deploy: 'restricted',
  destructive_change: 'restricted',
  financial_commitment: 'restricted',
  privilege_change: 'restricted',
  external_send: 'restricted',
  exceed_budget: 'restricted',
};

export const WORK_POLICY_LABELS: Record<WorkExecutionPolicy, { title: string; description: string }> = {
  plan_only: {
    title: 'Plan only',
    description: 'Research, design and propose a solution. No implementation.',
  },
  supervised: {
    title: 'Supervised execution',
    description: 'Plan and perform authorised implementation work, including tests. Request approval before consequential changes.',
  },
  bounded_autonomous: {
    title: 'Bounded autonomous execution',
    description: 'Complete the work within predefined permissions and budgets, escalating only when necessary.',
  },
};

/** Consequential actions bounded autonomy may take without asking, unless the request narrows them. */
export const DEFAULT_BOUNDED_PERMITTED: WorkAction[] = ['modify_canonical_data', 'publish_internal'];

export function defaultWorkLimits(policy: WorkExecutionPolicy): WorkLimits {
  return {
    maxCostUsd: policy === 'bounded_autonomous' ? 2 : 1,
    maxModelCalls: 40,
    maxSteps: 12,
    maxAttemptsPerStep: 2,
    maxRepairRounds: 1,
    maxDelegationDepth: 3,
    permittedActions: policy === 'bounded_autonomous' ? [...DEFAULT_BOUNDED_PERMITTED] : [],
  };
}

export type StepAuthority =
  | { decision: 'allow'; consumes: string[] }
  | { decision: 'needs_approval'; action: WorkAction; reason: string }
  | { decision: 'deny'; action: WorkAction; reason: string };

function classRank(cls: WorkActionClass): number {
  return { safe: 0, moderate: 1, consequential: 2, restricted: 3 }[cls];
}

export function stepActionClass(step: WorkStep): WorkActionClass {
  let rank = 0;
  for (const action of step.actions) rank = Math.max(rank, classRank(WORK_ACTION_CLASS[action]));
  return (['safe', 'moderate', 'consequential', 'restricted'] as const)[rank]!;
}

function grantedFor(approvals: readonly WorkApproval[], action: WorkAction, stepId: string): WorkApproval | undefined {
  return approvals.find((item) => item.state === 'granted' && item.action === action && item.stepId === stepId);
}

/**
 * The Work Engine, not the employee, decides whether a step may run.
 * Advisors are advisory-only: anything beyond safe actions is denied for them.
 * When a Constitution is supplied, enforceable clauses outrank skills and retrieved documents.
 */
export function authorizeStep(
  spec: Pick<WorkSpecification, 'policy' | 'limits' | 'approvals' | 'usage'>,
  step: WorkStep,
  constitution?: ConstitutionDocument,
): StepAuthority {
  const consumes: string[] = [];
  for (const action of step.actions) {
    const cls = WORK_ACTION_CLASS[action];
    if (step.executor === 'advisor' && cls !== 'safe') {
      return { decision: 'deny', action, reason: 'The Advisor is advisory-only and cannot take execution actions.' };
    }
    if (cls === 'safe') continue;
    if (spec.policy === 'plan_only') {
      return { decision: 'deny', action, reason: 'Plan only: implementation is proposed, not performed.' };
    }
    if (cls === 'moderate') continue;
    const permitted = spec.policy === 'bounded_autonomous' && cls === 'consequential' && spec.limits.permittedActions.includes(action);
    if (permitted) continue;
    const grant = grantedFor(spec.approvals, action, step.id);
    if (grant) {
      consumes.push(grant.id);
      continue;
    }
    return {
      decision: 'needs_approval',
      action,
      reason: cls === 'restricted'
        ? `“${action.replaceAll('_', ' ')}” is restricted and always needs your approval.`
        : `“${action.replaceAll('_', ' ')}” is consequential and needs your approval under ${WORK_POLICY_LABELS[spec.policy].title.toLowerCase()}.`,
    };
  }

  if (constitution) {
    const grantedActions = spec.approvals
      .filter((item) => item.state === 'granted' && item.stepId === step.id)
      .map((item) => item.action);
    const constitutional = checkConstitutionalActions({
      document: constitution,
      actions: step.actions,
      costUsd: spec.usage?.costUsd,
      grantedActions,
      selfPrivilegeExpansion: step.actions.includes('privilege_change') && !grantedActions.includes('privilege_change'),
    });
    if (constitutional.decision === 'deny') {
      return {
        decision: 'deny',
        action: (step.actions[0] ?? 'privilege_change') as WorkAction,
        reason: `Constitution: ${constitutional.reason}`,
      };
    }
    if (constitutional.decision === 'needs_approval') {
      const action = (constitutional.rule.kind === 'require_human_approval'
        ? constitutional.rule.action
        : constitutional.rule.kind === 'max_spend_usd'
          ? 'exceed_budget'
          : step.actions.find((item) => WORK_ACTION_CLASS[item] !== 'safe') ?? step.actions[0] ?? 'exceed_budget') as WorkAction;
      const grant = grantedFor(spec.approvals, action, step.id);
      if (!grant) {
        return {
          decision: 'needs_approval',
          action,
          reason: `Constitution: ${constitutional.reason}`,
        };
      }
      consumes.push(grant.id);
    }
  }

  return { decision: 'allow', consumes };
}

/** Idempotent: one open request per (action, step). */
export function requestApproval(
  spec: WorkSpecification,
  input: { action: WorkAction; stepId?: string; reason: string; scope?: string; requestedLimitUsd?: number; id: string; now: string },
): { spec: WorkSpecification; approval: WorkApproval; created: boolean } {
  const existing = spec.approvals.find(
    (item) => item.action === input.action && item.stepId === input.stepId && (item.state === 'pending' || item.state === 'granted'),
  );
  if (existing) return { spec, approval: existing, created: false };
  const step = spec.steps.find((item) => item.id === input.stepId);
  const approval: WorkApproval = {
    id: input.id,
    action: input.action,
    ...(input.stepId ? { stepId: input.stepId } : {}),
    scope: input.scope ?? (step ? `${input.action.replaceAll('_', ' ')} for step “${step.title}” only` : input.action.replaceAll('_', ' ')),
    state: 'pending',
    reason: input.reason,
    requestedAt: input.now,
    ...(input.requestedLimitUsd != null ? { requestedLimitUsd: input.requestedLimitUsd } : {}),
  };
  return {
    spec: {
      ...spec,
      approvals: [...spec.approvals, approval],
      audit: [...spec.audit, { at: input.now, actor: 'work-engine', event: 'approval_requested', detail: `${approval.id}: ${approval.scope}` }],
    },
    approval,
    created: true,
  };
}

export function decideApproval(
  spec: WorkSpecification,
  input: { approvalId: string; grant: boolean; actor: string; now: string },
): { ok: true; spec: WorkSpecification; approval: WorkApproval } | { ok: false; message: string } {
  const approval = spec.approvals.find((item) => item.id === input.approvalId);
  if (!approval) return { ok: false, message: 'Approval request not found.' };
  if (approval.state !== 'pending') return { ok: false, message: `This request is already ${approval.state}.` };
  const decided: WorkApproval = { ...approval, state: input.grant ? 'granted' : 'denied', decidedAt: input.now, decidedBy: input.actor };
  let limits = spec.limits;
  if (input.grant && approval.action === 'exceed_budget') {
    limits = {
      ...limits,
      maxCostUsd: Math.max(limits.maxCostUsd, approval.requestedLimitUsd ?? limits.maxCostUsd),
      maxModelCalls: Math.max(limits.maxModelCalls, spec.usage.modelCalls + 20),
      maxSteps: Math.max(limits.maxSteps, spec.usage.stepsExecuted + 6),
    };
    decided.state = 'consumed';
    decided.consumedAt = input.now;
  }
  return {
    ok: true,
    approval: decided,
    spec: {
      ...spec,
      limits,
      approvals: spec.approvals.map((item) => (item.id === approval.id ? decided : item)),
      audit: [...spec.audit, { at: input.now, actor: input.actor, event: input.grant ? 'approval_granted' : 'approval_denied', detail: decided.scope }],
    },
  };
}

export function consumeApprovals(spec: WorkSpecification, ids: readonly string[], now: string): WorkSpecification {
  if (!ids.length) return spec;
  return {
    ...spec,
    approvals: spec.approvals.map((item) => (ids.includes(item.id) ? { ...item, state: 'consumed', consumedAt: now } : item)),
  };
}

export type BudgetCheck = { ok: true } | { ok: false; reason: string; requestedLimitUsd: number };

export function checkBudget(spec: WorkSpecification, step: WorkStep): BudgetCheck {
  const projected = spec.usage.costUsd + step.estimatedCostUsd;
  if (projected > spec.limits.maxCostUsd + 1e-9) {
    return {
      ok: false,
      reason: `Cost limit reached: $${spec.usage.costUsd.toFixed(2)} spent, this step is estimated at $${step.estimatedCostUsd.toFixed(2)}, limit $${spec.limits.maxCostUsd.toFixed(2)}.`,
      requestedLimitUsd: Math.ceil((projected + step.estimatedCostUsd) * 100) / 100,
    };
  }
  if (step.executor !== 'deterministic' && spec.usage.modelCalls >= spec.limits.maxModelCalls) {
    return { ok: false, reason: `Model call limit (${spec.limits.maxModelCalls}) reached.`, requestedLimitUsd: spec.limits.maxCostUsd };
  }
  if (spec.usage.stepsExecuted >= spec.limits.maxSteps) {
    return { ok: false, reason: `Step limit (${spec.limits.maxSteps}) reached.`, requestedLimitUsd: spec.limits.maxCostUsd };
  }
  return { ok: true };
}
