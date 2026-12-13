/**
 * Task workflow helpers. Lane/status changes are unrestricted — the founder may
 * move a task from any status to any other status. Integrity rules (checklist,
 * dependencies, review) belong in validation/UI warnings, not hard move blocks.
 */
export type TaskStatus =
  | 'inbox'
  | 'backlog'
  | 'planned'
  | 'in_progress'
  | 'blocked'
  | 'founder_review'
  | 'approved'
  | 'scheduled'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'archived';

export const TASK_STATUSES: TaskStatus[] = [
  'inbox',
  'backlog',
  'planned',
  'in_progress',
  'blocked',
  'founder_review',
  'approved',
  'scheduled',
  'completed',
  'rejected',
  'cancelled',
  'archived',
];

/** Canonical human-readable display labels shared by Desktop and Phone. */
export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  inbox: 'Inbox',
  backlog: 'Backlog',
  planned: 'Planned',
  in_progress: 'In progress',
  blocked: 'Blocked',
  founder_review: 'Founder review',
  approved: 'Approved',
  scheduled: 'Scheduled',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  archived: 'Archived',
};

/**
 * Normalize a raw or legacy task status to its canonical value when known
 * (e.g. legacy `'done'` → `'completed'`, `'canceled'` → `'cancelled'`).
 * Empty/missing values default to `'inbox'`.
 */
export function normalizeTaskStatus(status: string | null | undefined): string {
  const raw = (status ?? '').trim().toLowerCase();
  if (!raw) return 'inbox';
  if (raw === 'done') return 'completed';
  if (raw === 'canceled') return 'cancelled';
  return raw;
}

/**
 * Single shared display-label formatter for task statuses across Desktop and
 * Phone. Legacy aliases such as `'done'` format as `'Completed'`.
 */
export function formatTaskStatusLabel(status: string | null | undefined): string {
  if (status == null || status.trim() === '') return '—';
  const normalized = normalizeTaskStatus(status);
  if (normalized in TASK_STATUS_LABELS) {
    return TASK_STATUS_LABELS[normalized as TaskStatus];
  }
  const spaced = normalized.replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export interface TaskLike {
  status: TaskStatus | string;
  checklist?: Array<{ done?: boolean }>;
  dependsOn?: string[];
  reviewState?: string;
  scheduledStart?: string;
}

export interface TransitionContext {
  /** Resolve the status of a dependency task by id (kept for callers / analytics). */
  dependencyStatus?: (id: string) => string | undefined;
}

export interface TransitionResult {
  ok: boolean;
  reason?: string;
}

/** Every status except the current one — free movement across the board. */
export function allowedTransitions(from: string): TaskStatus[] {
  return TASK_STATUSES.filter((status) => status !== from);
}

export function evaluateTransition(
  task: TaskLike,
  to: TaskStatus,
  _ctx: TransitionContext = {},
): TransitionResult {
  const from = String(task.status);
  if (from === to) return { ok: true };
  if (!TASK_STATUSES.includes(to)) {
    return { ok: false, reason: `Unknown status "${to}".` };
  }
  return { ok: true };
}
