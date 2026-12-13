import { formatLabel } from '../../lib/formatLabel';
import {
  assignmentQueueBand,
  type AssignmentQueueBand,
} from '@mmg/domain/workforce/assignmentQueueBands';

export type WorkAssignment = { lifecycle?: string; assigneeEmployeeId?: string; queueOrder?: number };

export type WorkItem = {
  status?: string;
  assignee?: string;
  assignment?: WorkAssignment;
};

export type LibraryTaskRow = { id: string; record: WorkItem & { title?: string } };
export type DeskTaskRow = WorkItem & { id: string; title: string };
export type OpenAssignment = { id: string; title: string; state: string; queueOrder?: number };

const FINISHED_STATUS = new Set(['completed', 'cancelled', 'archived', 'rejected']);
const FINISHED_LIFECYCLE = new Set(['completed', 'canceled']);
const QUIET_LIFECYCLE = new Set(['accepted', 'proposed', 'planned', 'delegated']);
const MISSING_QUEUE_ORDER = Number.MAX_SAFE_INTEGER;

/** Lifecycle wins once it says something the status does not (running, blocked, awaiting review). */
export function workState(status: string | undefined, lifecycle: string | undefined): string {
  if (lifecycle && !QUIET_LIFECYCLE.has(lifecycle)) return formatLabel(lifecycle);
  return formatLabel(status || 'inbox');
}

/** Unfinished work owned by this employee, by task assignee or by assignment assignee. */
export function isOpenWork(input: WorkItem, employeeId: string): boolean {
  if (!employeeId) return false;
  const status = input.status ?? '';
  const life = input.assignment?.lifecycle ?? '';
  if (FINISHED_STATUS.has(status) || FINISHED_LIFECYCLE.has(life)) return false;
  return input.assignee === employeeId || input.assignment?.assigneeEmployeeId === employeeId;
}

/** Live engineering run or assignment lifecycle currently executing. */
export function isExecutingAssignment(
  task: { id: string; assignment?: { lifecycle?: string } },
  engineering: { running: readonly string[] },
): boolean {
  return engineering.running.includes(task.id) || task.assignment?.lifecycle === 'executing';
}

/** Failed band: lifecycle or status `failed` (skipped to bottom; Resume returns to active). */
export function isFailedAssignment(task: {
  status?: string;
  assignment?: { lifecycle?: string };
}): boolean {
  return task.assignment?.lifecycle === 'failed' || task.status === 'failed';
}

/**
 * Status band for list order: 0 Executing (top), 1 Active, 2 Failed (bottom).
 * Prefer this over {@link workRank} when sorting the Assignments queue.
 */
export function statusBandForAssignment(
  task: { id: string; status?: string; assignment?: { lifecycle?: string } },
  engineering: { running: readonly string[] },
): AssignmentQueueBand {
  return assignmentQueueBand({
    id: task.id,
    status: task.status,
    lifecycle: task.assignment?.lifecycle,
    runningTaskIds: engineering.running,
  });
}

/**
 * Focus helper (also matches status bands for executing vs rest).
 * Prefer {@link statusBandForAssignment} for full three-band queue order.
 */
export function workRank(
  task: { id: string; status?: string; assignment?: { lifecycle?: string } },
  engineering: { running: readonly string[]; queued?: readonly string[] },
): number {
  return statusBandForAssignment(task, engineering);
}

function queueOrderValue(queueOrder: number | undefined): number {
  return typeof queueOrder === 'number' && Number.isFinite(queueOrder) ? queueOrder : MISSING_QUEUE_ORDER;
}

/**
 * The selected person's open assignments. Library task files win over the
 * workforce snapshot when both carry the same id.
 * Order: status bands (Executing → Active → Failed), then persisted queueOrder
 * ascending within each band (FIFO); title only as last tiebreak.
 */
export function openAssignmentsFor(input: {
  employeeId: string;
  libraryTasks: readonly LibraryTaskRow[];
  deskTasks: readonly DeskTaskRow[];
  engineering: { running: readonly string[]; queued: readonly string[] };
}): OpenAssignment[] {
  const libraryIds = new Set(input.libraryTasks.map((task) => task.id));
  const rows = [
    ...input.libraryTasks
      .filter((task) => isOpenWork(task.record, input.employeeId))
      .map((task) => ({
        id: task.id,
        title: task.record.title || 'Untitled task',
        state: workState(task.record.status, task.record.assignment?.lifecycle),
        queueOrder: task.record.assignment?.queueOrder,
        status: task.record.status,
        lifecycle: task.record.assignment?.lifecycle,
      })),
    ...input.deskTasks
      .filter((task) => !libraryIds.has(task.id) && isOpenWork(task, input.employeeId))
      .map((task) => ({
        id: task.id,
        title: task.title || 'Untitled task',
        state: workState(task.status, task.assignment?.lifecycle),
        queueOrder: task.assignment?.queueOrder,
        status: task.status,
        lifecycle: task.assignment?.lifecycle,
      })),
  ];
  return rows
    .sort((a, b) => {
      const bandA = assignmentQueueBand({
        id: a.id,
        status: a.status,
        lifecycle: a.lifecycle,
        runningTaskIds: input.engineering.running,
      });
      const bandB = assignmentQueueBand({
        id: b.id,
        status: b.status,
        lifecycle: b.lifecycle,
        runningTaskIds: input.engineering.running,
      });
      return (
        bandA - bandB
        || queueOrderValue(a.queueOrder) - queueOrderValue(b.queueOrder)
        || a.title.localeCompare(b.title)
      );
    })
    .map(({ id, title, state, queueOrder }) => ({
      id,
      title,
      state,
      ...(typeof queueOrder === 'number' ? { queueOrder } : {}),
    }));
}
