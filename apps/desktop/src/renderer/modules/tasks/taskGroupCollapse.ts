/**
 * Library Tasks Grouped view — collapse state for status bands.
 * Not Workforce Desk Assignments FIFO bands.
 */

/** Terminal / history statuses that bloat scroll; collapsed on first visit. */
export const DEFAULT_COLLAPSED_TASK_STATUS_IDS: readonly string[] = [
  'completed',
  'rejected',
  'cancelled',
  'archived',
];

export function toggleCollapsedStatus(
  collapsedIds: readonly string[],
  statusId: string,
): string[] {
  const set = new Set(collapsedIds);
  if (set.has(statusId)) set.delete(statusId);
  else set.add(statusId);
  return [...set];
}

/**
 * Whether a status group's rows should be hidden.
 * When the status filter is locked to this status, show rows so the filter stays useful
 * without requiring a separate expand click (persisted collapse is unchanged).
 */
export function isTaskStatusGroupCollapsed(
  collapsedIds: readonly string[],
  statusId: string,
  statusFilter = '',
): boolean {
  if (statusFilter && statusFilter === statusId) return false;
  return collapsedIds.includes(statusId);
}
