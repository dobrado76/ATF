import type { WorkforceSnapshot, WorkforceTask } from './engine.js';
import { CLOSED_ASSIGNMENT_LIFECYCLES, objectiveHash } from './engine.js';

/** Softeng board “Planned” is usually lifecycle `delegated`; `planned` / `queued` are also rewriteable. */
export const AMENDABLE_ASSIGNMENT_LIFECYCLES = new Set<string>(['accepted', 'planned', 'delegated', 'queued']);
/** Same terminal set as the identical-work / open-desk guard. */
export const TERMINAL_ASSIGNMENT_LIFECYCLES = CLOSED_ASSIGNMENT_LIFECYCLES;

export type AmendAssignmentErrorCode =
  | 'not_found'
  | 'empty_amendment'
  | 'task_running'
  | 'task_terminal'
  | 'not_amendable';

export type AmendAssignmentInput = {
  snapshot: WorkforceSnapshot;
  taskId: string;
  title?: string;
  criteria?: string;
  feedback?: string;
  isRunning?: boolean;
  isQueued?: boolean;
  now?: string;
};

export type AmendAssignmentResult =
  | {
    ok: true;
    task: WorkforceTask;
    beforeTitle: string;
    afterTitle: string;
    beforeCriteria?: string;
    afterCriteria?: string;
    feedback?: string;
    eventTitle: string;
    eventDetail: string;
    message: string;
  }
  | {
    ok: false;
    code: AmendAssignmentErrorCode;
    message: string;
    offerStopAndAmend?: boolean;
    taskId?: string;
  };

export function isAssignmentRunning(
  snapshot: WorkforceSnapshot,
  task: WorkforceTask,
  isRunningFlag?: boolean,
): boolean {
  if (isRunningFlag) return true;
  if (task.assignment?.lifecycle === 'executing') return true;
  return snapshot.executions.some(
    (execution) =>
      execution.assignmentTaskId === task.id
      && execution.processState === 'working'
      && execution.cancelConfirmed !== true,
  );
}

export function isAssignmentAmendable(
  lifecycle: string | undefined,
  options?: { isRunning?: boolean; isQueued?: boolean },
): boolean {
  if (options?.isRunning) return false;
  if (lifecycle && TERMINAL_ASSIGNMENT_LIFECYCLES.has(lifecycle)) return false;
  if (options?.isQueued) return true;
  return Boolean(lifecycle && AMENDABLE_ASSIGNMENT_LIFECYCLES.has(lifecycle));
}

export function amendPendingAssignment(input: AmendAssignmentInput): AmendAssignmentResult {
  const taskId = input.taskId.trim();
  const task = input.snapshot.tasks.find((item) => item.id === taskId);
  if (!task) {
    return { ok: false, code: 'not_found', message: 'Assignment not found.' };
  }

  const lifecycle = task.assignment?.lifecycle;
  if (isAssignmentRunning(input.snapshot, task, input.isRunning)) {
    return {
      ok: false,
      code: 'task_running',
      taskId: task.id,
      offerStopAndAmend: true,
      message: `Assignment “${task.title}” is currently running and cannot be rewritten in place. Use "Stop and amend" to stop the run and queue the amended instruction as a follow-up.`,
    };
  }

  if (lifecycle && TERMINAL_ASSIGNMENT_LIFECYCLES.has(lifecycle)) {
    const stateWord = lifecycle === 'canceled' ? 'discarded' : 'completed';
    return {
      ok: false,
      code: 'task_terminal',
      taskId: task.id,
      message: `Assignment “${task.title}” is already ${stateWord} and cannot be amended. Create a new assignment instead.`,
    };
  }

  if (!isAssignmentAmendable(lifecycle, { isRunning: false, isQueued: input.isQueued })) {
    return {
      ok: false,
      code: 'not_amendable',
      taskId: task.id,
      message: `Assignment “${task.title}” (${lifecycle ?? 'unknown'}) can only be amended while accepted, planned, delegated, or queued. Create a new assignment instead.`,
    };
  }

  const hasTitle = typeof input.title === 'string' && input.title.trim().length > 0;
  const hasCriteria = typeof input.criteria === 'string';
  const hasFeedback = typeof input.feedback === 'string';
  if (!hasTitle && !hasCriteria && !hasFeedback) {
    return {
      ok: false,
      code: 'empty_amendment',
      taskId: task.id,
      message: 'Write the amended assignment text first.',
    };
  }

  const now = input.now ?? new Date().toISOString();
  const beforeTitle = task.title;
  const afterTitle = hasTitle ? input.title!.trim() : task.title;
  const beforeCriteria = task.assignment?.acceptanceCriteria;
  const afterCriteria = hasCriteria ? (input.criteria!.trim() || undefined) : beforeCriteria;
  const feedback = hasFeedback ? (input.feedback!.trim() || undefined) : undefined;

  const updatedTask: WorkforceTask = {
    ...task,
    title: afterTitle,
    ...(task.assignment
      ? {
        assignment: {
          ...task.assignment,
          instructionRevision: now,
          ...(hasCriteria ? { acceptanceCriteria: afterCriteria } : {}),
          ...(task.assignment.objectiveHash
            ? { objectiveHash: objectiveHash(task.parentTaskId ?? '', task.assignment.assigneeEmployeeId ?? '', afterTitle) }
            : {}),
        },
      }
      : {}),
  };

  const eventTitle = beforeTitle !== afterTitle
    ? `Amended assignment “${beforeTitle}” → “${afterTitle}”`
    : `Amended assignment “${afterTitle}”`;

  const eventDetail = JSON.stringify({
    kind: 'assignment_amended',
    taskId: task.id,
    beforeTitle,
    afterTitle,
    ...(beforeCriteria !== undefined ? { beforeCriteria } : {}),
    ...(afterCriteria !== undefined ? { afterCriteria } : {}),
    ...(feedback !== undefined ? { feedback } : {}),
    amendedAt: now,
  });

  return {
    ok: true,
    task: updatedTask,
    beforeTitle,
    afterTitle,
    beforeCriteria,
    afterCriteria,
    feedback,
    eventTitle,
    eventDetail,
    message: `Amended assignment “${afterTitle}” in place (${task.id}).`,
  };
}

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))
    || (trimmed.startsWith('“') && trimmed.endsWith('”'))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export type ParsedChatAmendCommand = {
  target: string;
  nextText: string;
};

export function parseChatAmendCommand(text: string): ParsedChatAmendCommand | null {
  const trimmed = text.trim();
  const match = /^amend\s+(?:assignment\s+)?(.+?)\s+to\s+(.+)$/i.exec(trimmed);
  if (!match) return null;
  const target = stripQuotes(match[1] ?? '');
  const nextText = stripQuotes(match[2] ?? '');
  if (!target || !nextText) return null;
  return { target, nextText };
}

export function findAmendTargetTask(
  snapshot: WorkforceSnapshot,
  employeeId: string,
  target: string,
): WorkforceTask | undefined {
  const needle = target.trim().toLowerCase();
  if (!needle) return undefined;

  const isForEmployee = (task: WorkforceTask) => task.assignment?.assigneeEmployeeId === employeeId;
  const isPending = (task: WorkforceTask) => isAssignmentAmendable(task.assignment?.lifecycle);

  const matchers: Array<(task: WorkforceTask) => boolean> = [
    (task) => task.id.toLowerCase() === needle,
    (task) => task.title.trim().toLowerCase() === needle,
    (task) => task.title.trim().toLowerCase().includes(needle),
  ];

  // Prefer pending tasks for this employee, then any task for this employee, then any task in snapshot.
  const pools = [
    snapshot.tasks.filter((task) => isForEmployee(task) && isPending(task)),
    snapshot.tasks.filter((task) => isForEmployee(task)),
    snapshot.tasks.filter((task) => isPending(task)),
    snapshot.tasks,
  ];

  for (const pool of pools) {
    for (const matcher of matchers) {
      const found = pool.find(matcher);
      if (found) return found;
    }
  }
  return undefined;
}
