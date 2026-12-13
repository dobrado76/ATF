import { TASK_STATUSES, type TaskStatus } from '../tasks/workflow.js';
import { filterTasksByWorkScope, type GanttTaskSource, type WorkScopeFilter } from '../gantt/ganttModel.js';

/**
 * Board columns shown left → right on Desktop Boards and Phone Board.
 * Excludes closed archive lanes (rejected / cancelled / archived).
 */
export const BOARD_COLUMNS: readonly TaskStatus[] = TASK_STATUSES.filter(
  (status) => status !== 'rejected' && status !== 'cancelled' && status !== 'archived',
);

/**
 * Visible board columns for the current view options.
 * When `hideCompleted` is true, omits the `completed` column from the active board grid.
 */
export function visibleBoardColumns(
  options: { hideCompleted?: boolean } = {},
): readonly TaskStatus[] {
  if (!options.hideCompleted) return BOARD_COLUMNS;
  return BOARD_COLUMNS.filter((status) => status !== 'completed');
}

/** Advisory capacity hints only — never block status moves. */
export const BOARD_WIP_LIMITS: Readonly<Partial<Record<TaskStatus, number>>> = {
  in_progress: 3,
  founder_review: 5,
};

/** Default cap on visible cards in the Completed column (most recently completed first). */
export const DEFAULT_BOARD_COMPLETED_CAP = 15;

export type BoardColumnCapResult<T> = {
  visible: T[];
  hiddenCount: number;
  totalCount: number;
  isCapped: boolean;
};

export type BoardTaskSource = GanttTaskSource & {
  id: string;
  record: Record<string, unknown>;
};

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function completedSortKey(task: BoardTaskSource): string {
  return (
    stringValue(task.record.completedAt) ||
    stringValue(task.record.updatedAt) ||
    stringValue(task.record.dueAt) ||
    stringValue(task.record.scheduledEnd) ||
    ''
  );
}

/** Sort completed tasks most-recently-completed first, breaking ties deterministically by id. */
export function sortCompletedTasksMostRecentFirst<T extends BoardTaskSource>(
  tasks: readonly T[],
): T[] {
  return [...tasks].sort((a, b) => {
    const ka = completedSortKey(a);
    const kb = completedSortKey(b);
    if (ka !== kb) return kb.localeCompare(ka);
    return b.id.localeCompare(a.id);
  });
}

/**
 * Cap the Completed column to the N most recently completed tasks by default so
 * large libraries keep the Board scannable. Other columns pass through uncapped.
 */
export function capBoardColumnTasks<T extends BoardTaskSource>(
  tasks: readonly T[],
  status: string,
  options: { completedCap?: number; showAllCompleted?: boolean } = {},
): BoardColumnCapResult<T> {
  if (status !== 'completed') {
    return {
      visible: [...tasks],
      hiddenCount: 0,
      totalCount: tasks.length,
      isCapped: false,
    };
  }
  const ordered = sortCompletedTasksMostRecentFirst(tasks);
  if (options.showAllCompleted) {
    return {
      visible: ordered,
      hiddenCount: 0,
      totalCount: ordered.length,
      isCapped: false,
    };
  }
  const cap = Math.max(1, Math.floor(options.completedCap ?? DEFAULT_BOARD_COMPLETED_CAP));
  const visible = ordered.slice(0, cap);
  const hiddenCount = Math.max(0, ordered.length - visible.length);
  return {
    visible,
    hiddenCount,
    totalCount: ordered.length,
    isCapped: hiddenCount > 0,
  };
}

export function boardTaskStatus(task: BoardTaskSource): string {
  return stringValue(task.record.status) || 'inbox';
}

export function boardWipLimit(status: string): number | undefined {
  return BOARD_WIP_LIMITS[status as TaskStatus];
}

export function boardWipBadge(count: number, status: string): {
  label: string;
  overLimit: boolean;
  title: string;
} {
  const limit = boardWipLimit(status);
  if (limit === undefined) {
    return {
      label: String(count),
      overLimit: false,
      title: `${count} task${count === 1 ? '' : 's'}`,
    };
  }
  const overLimit = count > limit;
  return {
    label: `${count}/${limit} WIP`,
    overLimit,
    title: `${count} task${count === 1 ? '' : 's'} · advisory WIP limit ${limit}`,
  };
}

export function groupTasksByBoardColumn<T extends BoardTaskSource>(
  tasks: readonly T[],
  scope: WorkScopeFilter = {},
): Record<string, T[]> {
  const visible = filterTasksByWorkScope(tasks, scope);
  const groups: Record<string, T[]> = {};
  for (const column of BOARD_COLUMNS) {
    groups[column] = [];
  }
  for (const task of visible) {
    const status = boardTaskStatus(task);
    const key = BOARD_COLUMNS.includes(status as TaskStatus) ? status : 'inbox';
    (groups[key] ??= []).push(task);
  }
  return groups;
}

export function phoneBoardDeepLink(scope: WorkScopeFilter = {}): string {
  const params = new URLSearchParams();
  if (stringValue(scope.projectId)) params.set('projectId', stringValue(scope.projectId));
  if (stringValue(scope.sprintId)) params.set('sprintId', stringValue(scope.sprintId));
  const q = params.toString();
  return q ? `/phone/boards?${q}` : '/phone/boards';
}
