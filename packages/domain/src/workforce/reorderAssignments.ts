import {
  assignmentQueueBand,
  clampOrderedTaskIdsToBands,
} from './assignmentQueueBands.js';
import { isOpenAssignmentForEmployee, type WorkforceTask } from './engine.js';

export type ReorderAssignmentsInput = {
  tasks: readonly WorkforceTask[];
  employeeId: string;
  /** Desired open-list order after the drag (may cross bands; result is clamped). */
  orderedTaskIds: readonly string[];
  /** Live engineering run ids — treated as Executing band together with lifecycle `executing`. */
  runningTaskIds?: readonly string[];
};

export type ReorderAssignmentsResult =
  | { ok: true; tasks: WorkforceTask[]; message: string }
  | { ok: false; message: string };

/** Live-run ids plus open tasks with lifecycle `executing` for this assignee. */
export function executingAssignmentIds(
  tasks: readonly WorkforceTask[],
  employeeId: string,
  runningTaskIds: readonly string[] = [],
): string[] {
  const live = new Set(runningTaskIds.map(String));
  const ids: string[] = [];
  for (const task of tasks) {
    if (!isOpenAssignmentForEmployee(task, employeeId)) continue;
    if (live.has(task.id) || task.assignment?.lifecycle === 'executing') {
      ids.push(task.id);
    }
  }
  return ids;
}

/**
 * Persist owner-controlled Assignments-queue order as dense `assignment.queueOrder`
 * on the employee’s open list. Drag may only rearrange within a status band;
 * Executing stays above Active, Failed stays below. Cross-band drops are clamped.
 */
export function reorderAssignments(input: ReorderAssignmentsInput): ReorderAssignmentsResult {
  const employeeId = String(input.employeeId ?? '').trim();
  if (!employeeId) return { ok: false, message: 'Select a person first.' };

  const ordered = input.orderedTaskIds.map((id) => String(id ?? '').trim()).filter(Boolean);
  if (!ordered.length) return { ok: false, message: 'Nothing to reorder.' };
  if (new Set(ordered).size !== ordered.length) {
    return { ok: false, message: 'Duplicate task ids in reorder list.' };
  }

  const byId = new Map(input.tasks.map((task) => [task.id, task]));
  const runningTaskIds = input.runningTaskIds ?? [];

  for (const id of ordered) {
    const task = byId.get(id);
    if (!task) return { ok: false, message: `Assignment ${id} was not found.` };
    if (!isOpenAssignmentForEmployee(task, employeeId)) {
      return { ok: false, message: 'That assignment is not open for this person.' };
    }
  }

  const bandById = new Map(
    ordered.map((id) => {
      const task = byId.get(id)!;
      return [
        id,
        assignmentQueueBand({
          id,
          status: task.status,
          lifecycle: task.assignment?.lifecycle,
          runningTaskIds,
        }),
      ] as const;
    }),
  );
  const clamped = clampOrderedTaskIdsToBands(ordered, bandById);
  const orderById = new Map(clamped.map((id, index) => [id, index]));
  let changed = false;
  const tasks = input.tasks.map((task) => {
    if (!task.assignment || !isOpenAssignmentForEmployee(task, employeeId)) return task;

    const nextOrder = orderById.get(task.id);
    if (nextOrder === undefined) return task;
    if (task.assignment.queueOrder === nextOrder) return task;
    changed = true;
    return {
      ...task,
      assignment: {
        ...task.assignment,
        queueOrder: nextOrder,
      },
    };
  });

  return {
    ok: true,
    tasks,
    message: changed ? 'Assignment order updated.' : 'Assignment order unchanged.',
  };
}

export type EngineerQueueSortableJob = {
  taskId: string;
  /**
   * Monotonic positive priority assigned by `enqueueEngineerFront` (e.g. owner revision
   * feedback or QA iteration). Jobs with `frontPriority` sort ahead of normal queued jobs;
   * higher `frontPriority` (most recently unshifted) sorts first.
   */
  frontPriority?: number;
};

/**
 * Pure helper that sorts queued engineering jobs strictly by persisted
 * `task.assignment.queueOrder` ascending, respecting `frontPriority` (revision-front)
 * ahead of regular queued items, with a stable FIFO tie-breaker on original queue index
 * and then `taskId`.
 */
export function sortEngineerQueueByOrder<T extends EngineerQueueSortableJob>(
  queue: readonly T[],
  tasks: readonly WorkforceTask[],
): T[] {
  if (queue.length <= 1) return [...queue];
  const orderByTaskId = new Map<string, number>();
  for (const task of tasks) {
    const order = task.assignment?.queueOrder;
    if (typeof order === 'number' && Number.isFinite(order)) {
      orderByTaskId.set(task.id, order);
    }
  }
  return queue
    .map((job, index) => ({
      job,
      index,
      frontPriority: typeof job.frontPriority === 'number' && Number.isFinite(job.frontPriority)
        ? job.frontPriority
        : undefined,
      queueOrder: orderByTaskId.get(job.taskId) ?? Number.MAX_SAFE_INTEGER,
    }))
    .sort((a, b) => {
      const aFront = a.frontPriority !== undefined;
      const bFront = b.frontPriority !== undefined;
      if (aFront !== bFront) return aFront ? -1 : 1;
      if (aFront && bFront && a.frontPriority !== b.frontPriority) {
        return b.frontPriority! - a.frontPriority!;
      }
      if (a.queueOrder !== b.queueOrder) {
        return a.queueOrder - b.queueOrder;
      }
      return a.index - b.index || a.job.taskId.localeCompare(b.job.taskId);
    })
    .map((entry) => entry.job);
}
