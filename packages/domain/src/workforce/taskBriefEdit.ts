import {
  AMENDABLE_ASSIGNMENT_LIFECYCLES,
  TERMINAL_ASSIGNMENT_LIFECYCLES,
  isAssignmentAmendable,
} from './amendAssignment.js';

export type TaskBriefEditErrorCode = 'task_running' | 'task_terminal' | 'not_amendable';

export type TaskBriefAuditPayload = {
  taskId: string;
  eventTitle: string;
  eventDetail: string;
  actorEmployeeId?: string;
};

export type PrepareTaskBriefSaveInput = {
  existing: Record<string, unknown>;
  next: Record<string, unknown>;
  isRunning?: boolean;
  isQueued?: boolean;
  now?: string;
};

export type PrepareTaskBriefSaveResult =
  | { ok: true; record: Record<string, unknown>; audit: TaskBriefAuditPayload | null }
  | {
      ok: false;
      code: TaskBriefEditErrorCode;
      message: string;
      offerStopAndAmend?: boolean;
      taskId?: string;
    };

function normText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function assignmentOf(record: Record<string, unknown>): Record<string, unknown> | undefined {
  const raw = record.assignment;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  return raw as Record<string, unknown>;
}

function criteriaOf(assignment: Record<string, unknown> | undefined): string {
  return assignment ? normText(assignment.acceptanceCriteria) : '';
}

/**
 * Shape a task save so Edit task / Phone can revise the working brief
 * (`description`, `assignment.acceptanceCriteria`) without rewriting the
 * originating owner prompt, and with Desk Amend lifecycle semantics.
 */
export function prepareTaskBriefSave(input: PrepareTaskBriefSaveInput): PrepareTaskBriefSaveResult {
  const existing = input.existing;
  const next: Record<string, unknown> = { ...input.next };
  const taskId = String(existing.id ?? next.id ?? '').trim();
  const title = String(existing.title ?? next.title ?? 'Assignment');

  // Original prompt is immutable audit history — never accept client rewrites.
  if (Object.prototype.hasOwnProperty.call(existing, 'originatingPrompt')) {
    next.originatingPrompt = existing.originatingPrompt;
  } else {
    delete next.originatingPrompt;
  }

  const existingAssignment = assignmentOf(existing);
  if (!existingAssignment) {
    // Ordinary task: description is freely editable; no workforce amend gate.
    return { ok: true, record: next, audit: null };
  }

  const nextAssignmentRaw = assignmentOf(next);
  const nextAssignment: Record<string, unknown> = {
    ...existingAssignment,
    ...(nextAssignmentRaw ?? {}),
  };

  const beforeDescription = normText(existing.description);
  const afterDescription = normText(next.description);
  const beforeCriteria = criteriaOf(existingAssignment);
  const afterCriteria = criteriaOf(nextAssignment);

  if (afterCriteria) nextAssignment.acceptanceCriteria = afterCriteria;
  else delete nextAssignment.acceptanceCriteria;

  if (afterDescription) next.description = afterDescription;
  else next.description = null;

  const materialBriefChanged =
    beforeDescription !== afterDescription || beforeCriteria !== afterCriteria;

  if (!materialBriefChanged) {
    next.assignment = nextAssignment;
    return { ok: true, record: next, audit: null };
  }

  const lifecycle =
    typeof existingAssignment.lifecycle === 'string' ? existingAssignment.lifecycle : undefined;

  if (input.isRunning || lifecycle === 'executing') {
    return {
      ok: false,
      code: 'task_running',
      taskId: taskId || undefined,
      offerStopAndAmend: true,
      message: `Assignment “${title}” is currently running and cannot be rewritten in place. Use "Stop and amend" to stop the run and queue the amended instruction as a follow-up.`,
    };
  }

  if (lifecycle && TERMINAL_ASSIGNMENT_LIFECYCLES.has(lifecycle)) {
    const stateWord = lifecycle === 'canceled' ? 'discarded' : 'completed';
    return {
      ok: false,
      code: 'task_terminal',
      taskId: taskId || undefined,
      message: `Assignment “${title}” is already ${stateWord} and cannot be amended. Create a new assignment instead.`,
    };
  }

  if (!isAssignmentAmendable(lifecycle, { isRunning: false, isQueued: input.isQueued })) {
    return {
      ok: false,
      code: 'not_amendable',
      taskId: taskId || undefined,
      message: `Assignment “${title}” (${lifecycle ?? 'unknown'}) can only be amended while accepted, planned, delegated, or queued. Create a new assignment instead.`,
    };
  }

  const now = input.now ?? new Date().toISOString();
  nextAssignment.instructionRevision = now;
  next.assignment = nextAssignment;

  const eventTitle = `Amended assignment “${title}”`;
  const actor =
    typeof existingAssignment.requesterEmployeeId === 'string'
      ? existingAssignment.requesterEmployeeId
      : typeof existingAssignment.supervisorEmployeeId === 'string'
        ? existingAssignment.supervisorEmployeeId
        : undefined;

  const eventDetail = JSON.stringify({
    kind: 'assignment_amended',
    source: 'task_editor',
    taskId,
    beforeTitle: title,
    afterTitle: title,
    ...(beforeDescription ? { beforeDescription } : {}),
    ...(afterDescription ? { afterDescription } : {}),
    ...(beforeCriteria ? { beforeCriteria } : {}),
    ...(afterCriteria ? { afterCriteria } : {}),
    amendedAt: now,
  });

  return {
    ok: true,
    record: next,
    audit: {
      taskId,
      eventTitle,
      eventDetail,
      ...(actor ? { actorEmployeeId: actor } : {}),
    },
  };
}

export { AMENDABLE_ASSIGNMENT_LIFECYCLES };
