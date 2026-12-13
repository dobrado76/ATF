import { compareMetrics } from './baselines.js';
import { transitionImprovementCycle } from './cycle.js';
import type { BaselineMetric, ImprovementCycle } from './types.js';

export function evaluateImprovementCycle(input: {
  cycle: ImprovementCycle;
  afterMetrics: readonly BaselineMetric[];
  operationalEvidence: string;
  actorEmployeeId?: string;
  now?: string;
}): { ok: true; cycle: ImprovementCycle; comparison: ReturnType<typeof compareMetrics>; improved: boolean }
  | { ok: false; message: string } {
  if (input.cycle.state !== 'implementing' && input.cycle.state !== 'evaluating') {
    return { ok: false, message: 'Only an implementing/evaluating cycle can be evaluated.' };
  }
  if (!input.operationalEvidence.trim()) {
    return { ok: false, message: 'Operational evidence is required. Passing implementer tests alone are not enough.' };
  }
  const toEval = input.cycle.state === 'implementing'
    ? transitionImprovementCycle(input.cycle, 'evaluating', {
      at: input.now,
      actorEmployeeId: input.actorEmployeeId,
      note: 'Entered evaluation with after-metrics.',
    })
    : { ok: true as const, cycle: input.cycle };
  if (!toEval.ok) return toEval;
  const comparison = compareMetrics(toEval.cycle.baselines, input.afterMetrics);
  const primary = comparison.find((item) => item.id === 'failure_signals') ?? comparison[0];
  const improved = Boolean(primary?.improved);
  const worsenedUnrelated = comparison
    .filter((item) => item.id !== primary?.id)
    .some((item) => !item.improved && Math.abs(item.delta) > Math.max(1, Math.abs(item.before) * 0.1));
  if (!improved || worsenedUnrelated) {
    const failed = transitionImprovementCycle(toEval.cycle, 'failed', {
      at: input.now,
      actorEmployeeId: input.actorEmployeeId,
      note: improved
        ? 'Primary metric improved but unrelated signals worsened beyond tolerance.'
        : 'Primary metric did not improve.',
    });
    if (!failed.ok) return failed;
    return {
      ok: true,
      cycle: {
        ...failed.cycle,
        afterMetrics: [...input.afterMetrics],
        outcomeSummary: input.operationalEvidence.trim(),
        retained: false,
      },
      comparison,
      improved: false,
    };
  }
  const accepted = transitionImprovementCycle(toEval.cycle, 'accepted', {
    at: input.now,
    actorEmployeeId: input.actorEmployeeId,
    note: 'Before/after comparison shows improvement with operational evidence.',
  });
  if (!accepted.ok) return accepted;
  return {
    ok: true,
    cycle: {
      ...accepted.cycle,
      afterMetrics: [...input.afterMetrics],
      outcomeSummary: input.operationalEvidence.trim(),
      retained: true,
    },
    comparison,
    improved: true,
  };
}

export function rollbackImprovementCycle(input: {
  cycle: ImprovementCycle;
  reason: string;
  actorEmployeeId?: string;
  now?: string;
}): { ok: true; cycle: ImprovementCycle } | { ok: false; message: string } {
  if (!['implementing', 'evaluating', 'accepted'].includes(input.cycle.state) && input.cycle.state !== 'failed') {
    // allow rollback from implementing/evaluating/failed; accepted may also roll back operationally
  }
  if (!['implementing', 'evaluating', 'failed', 'accepted'].includes(input.cycle.state)) {
    return { ok: false, message: 'Nothing to roll back for this cycle state.' };
  }
  // accepted -> rolled_back is not in ALLOWED; go via failed path for accepted by forcing evaluating first — handle explicitly
  if (input.cycle.state === 'accepted') {
    return {
      ok: true,
      cycle: {
        ...input.cycle,
        state: 'rolled_back',
        retained: false,
        updatedAt: input.now ?? new Date().toISOString(),
        outcomeSummary: input.reason,
        history: [
          ...input.cycle.history,
          {
            at: input.now ?? new Date().toISOString(),
            from: 'accepted',
            to: 'rolled_back',
            note: input.reason,
            actorEmployeeId: input.actorEmployeeId,
          },
        ],
      },
    };
  }
  if (input.cycle.state === 'failed') {
    return {
      ok: true,
      cycle: {
        ...input.cycle,
        state: 'rolled_back',
        retained: false,
        updatedAt: input.now ?? new Date().toISOString(),
        outcomeSummary: input.reason,
        history: [
          ...input.cycle.history,
          {
            at: input.now ?? new Date().toISOString(),
            from: 'failed',
            to: 'rolled_back',
            note: input.reason,
            actorEmployeeId: input.actorEmployeeId,
          },
        ],
      },
    };
  }
  return transitionImprovementCycle(input.cycle, 'rolled_back', {
    at: input.now,
    actorEmployeeId: input.actorEmployeeId,
    note: input.reason,
  });
}
