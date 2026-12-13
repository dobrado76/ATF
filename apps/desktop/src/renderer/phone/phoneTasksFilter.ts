/** Phone Tasks list filtering — keep closed history out of the default scroll. */

import {
  TASK_STATUSES,
  formatTaskStatusLabel,
  normalizeTaskStatus,
  type TaskStatus,
} from '@mmg/domain/tasks/workflow';

export type PhoneTasksStatusFilter = 'active' | 'all' | TaskStatus;

export interface PhoneTasksStatusFilterOption {
  id: PhoneTasksStatusFilter;
  label: string;
}

export const DEFAULT_PHONE_TASKS_TAB: PhoneTasksStatusFilter = 'active';

export const PHONE_TASKS_STATUS_FILTER_OPTIONS: readonly PhoneTasksStatusFilterOption[] = [
  { id: 'active', label: 'Active' },
  { id: 'all', label: 'All' },
  ...TASK_STATUSES.map((status) => ({
    id: status,
    label: formatTaskStatusLabel(status),
  })),
];

export function normalizePhoneTasksFilter(value: unknown): PhoneTasksStatusFilter {
  if (typeof value !== 'string') return DEFAULT_PHONE_TASKS_TAB;
  const trimmed = value.trim().toLowerCase();
  if (trimmed === 'active' || trimmed === 'all') return trimmed;
  const normalized = normalizeTaskStatus(trimmed);
  if ((TASK_STATUSES as readonly string[]).includes(normalized)) {
    return normalized as TaskStatus;
  }
  return DEFAULT_PHONE_TASKS_TAB;
}

export function isClosedTaskStatus(status?: string): boolean {
  const st = normalizeTaskStatus(status);
  return st === 'completed' || st === 'rejected' || st === 'cancelled' || st === 'archived';
}

export function phoneTaskMatchesTab(
  status: string | undefined,
  tab: string,
): boolean {
  const st = normalizeTaskStatus(status);
  const filter = normalizePhoneTasksFilter(tab);
  if (filter === 'active') return !isClosedTaskStatus(st);
  if (filter === 'all') return true;
  return st === filter;
}

export interface PhoneTaskSelectionState {
  deepTaskId: string;
  consumedDeepTaskId: string | null;
  memorySelectedId: string | null;
}

/**
 * Resolve the effective selected task id without letting an already-consumed
 * `?taskId=` query param re-open detail while React Router is flushing its removal.
 */
export function resolvePhoneTaskSelectedId(state: PhoneTaskSelectionState): string | null {
  const pendingDeepTaskId =
    state.consumedDeepTaskId !== state.deepTaskId ? state.deepTaskId : '';
  return pendingDeepTaskId || state.memorySelectedId || null;
}

/**
 * Compute the next consumed deep-link marker and memory selection when opening
 * or closing detail (single-click `closeDetail` passes `next = null`).
 */
export function nextPhoneTaskSelection(
  currentDeepTaskId: string,
  next: string | null,
): { consumedDeepTaskId: string; memorySelectedId: string | null } {
  return {
    consumedDeepTaskId: next ?? currentDeepTaskId,
    memorySelectedId: next,
  };
}
