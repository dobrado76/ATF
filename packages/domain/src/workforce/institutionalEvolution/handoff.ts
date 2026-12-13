import type { HandoffPackage, HandoffRef, SuccessorReadiness } from './types.js';

export type HandoffSourceSnapshot = {
  assignments: Array<{ id: string; title: string }>;
  openDecisions: Array<{ id: string; title: string }>;
  blockers: Array<{ id: string; title: string }>;
  contextSeedRefs: Array<{ id: string; title?: string }>;
  operationalMemoryRefs: Array<{ id: string; title?: string }>;
  recentDeliverables: Array<{ id: string; title: string }>;
  requiredSkills: string[];
  tools: string[];
  permissions: string[];
  pendingApprovals: Array<{ id: string; title: string }>;
  workSpecId?: string;
  workStepId?: string;
};

/** Build a structured handoff — refs to sources, never conversation history dumps. */
export function buildHandoffPackage(input: {
  id: string;
  positionId: string;
  fromEmployeeId: string;
  toEmployeeId: string;
  now: string;
  source: HandoffSourceSnapshot;
  successionPlanId?: string;
}): HandoffPackage {
  const refs: HandoffRef[] = [];
  const push = (kind: HandoffRef['kind'], items: Array<{ id: string; title?: string }>, note?: string) => {
    for (const item of items) {
      refs.push({ kind, ref: item.id, ...(item.title ? { title: item.title } : {}), ...(note ? { note } : {}) });
    }
  };
  push('assignment', input.source.assignments);
  push('decision', input.source.openDecisions);
  push('blocker', input.source.blockers);
  push('context_seed', input.source.contextSeedRefs, 'Cite seed; do not paste full conversation.');
  push('operational_memory', input.source.operationalMemoryRefs);
  push('deliverable', input.source.recentDeliverables);
  for (const skill of input.source.requiredSkills) refs.push({ kind: 'skill', ref: skill });
  for (const tool of input.source.tools) refs.push({ kind: 'tool', ref: tool });
  for (const perm of input.source.permissions) refs.push({ kind: 'permission', ref: perm });
  push('approval', input.source.pendingApprovals);
  if (input.source.workSpecId) {
    refs.push({
      kind: 'work_spec',
      ref: input.source.workSpecId,
      ...(input.source.workStepId ? { note: `step:${input.source.workStepId}` } : {}),
    });
  }

  const summary = [
    `Handoff ${input.fromEmployeeId} → ${input.toEmployeeId} for position ${input.positionId}.`,
    `${input.source.assignments.length} assignment(s), ${input.source.openDecisions.length} decision(s), ${input.source.blockers.length} blocker(s).`,
    'Use referenced Work Spec / resume brief and institutional sources — not a chat dump.',
  ].join(' ');

  return {
    id: input.id,
    positionId: input.positionId,
    fromEmployeeId: input.fromEmployeeId,
    toEmployeeId: input.toEmployeeId,
    ...(input.successionPlanId ? { successionPlanId: input.successionPlanId } : {}),
    refs,
    summary,
    status: 'draft',
    ...(input.source.workSpecId ? { workSpecId: input.source.workSpecId } : {}),
    ...(input.source.workStepId ? { workStepId: input.source.workStepId } : {}),
    createdAt: input.now,
    updatedAt: input.now,
    history: [{ at: input.now, event: 'drafted' }],
  };
}

export function attachReadiness(pack: HandoffPackage, readiness: SuccessorReadiness, now: string): HandoffPackage {
  return {
    ...pack,
    readiness,
    status: readiness.ready ? 'ready' : 'draft',
    updatedAt: now,
    history: [...pack.history, { at: now, event: readiness.ready ? 'readiness_passed' : 'readiness_failed', note: readiness.note }],
  };
}

export function startHandoff(pack: HandoffPackage, now: string): HandoffPackage | { ok: false; message: string } {
  if (!pack.readiness?.ready) return { ok: false, message: 'Successor readiness not verified.' };
  if (pack.status === 'completed' || pack.status === 'cancelled') {
    return { ok: false, message: `Handoff is ${pack.status}.` };
  }
  return {
    ...pack,
    status: 'in_progress',
    updatedAt: now,
    history: [...pack.history, { at: now, event: 'started' }],
  };
}

export function interruptHandoff(pack: HandoffPackage, now: string, note?: string): HandoffPackage {
  return {
    ...pack,
    status: 'interrupted',
    interruptedAt: now,
    updatedAt: now,
    history: [...pack.history, { at: now, event: 'interrupted', ...(note ? { note } : {}) }],
  };
}

export function completeHandoff(pack: HandoffPackage, now: string): HandoffPackage | { ok: false; message: string } {
  if (pack.status !== 'in_progress' && pack.status !== 'interrupted' && pack.status !== 'ready') {
    return { ok: false, message: 'Handoff must be ready, in progress, or interrupted to complete.' };
  }
  if (!pack.readiness?.ready) return { ok: false, message: 'Cannot complete without readiness evidence.' };
  return {
    ...pack,
    status: 'completed',
    completedAt: now,
    updatedAt: now,
    history: [...pack.history, { at: now, event: 'completed' }],
  };
}

export function resumeInterruptedHandoff(pack: HandoffPackage, now: string): HandoffPackage | { ok: false; message: string } {
  if (pack.status !== 'interrupted') return { ok: false, message: 'Only interrupted handoffs can resume.' };
  if (!pack.readiness?.ready) return { ok: false, message: 'Re-verify readiness before resume.' };
  return {
    ...pack,
    status: 'in_progress',
    updatedAt: now,
    history: [...pack.history, { at: now, event: 'resumed_after_interrupt' }],
  };
}
