/**
 * Shared owner-facing review filter (Desktop Waiting for you + Phone Verify/Approvals).
 * Softeng Status may claim Owner review only for tasks in this list.
 * Delegates to domain `ownerReview` so Softeng ↔ board stay one source of truth.
 */

import {
  canClaimOwnerReviewPresence,
  isExcludedFromOwnerReview,
  listOwnerReviewTasks,
  ownerReviewPresenceNote,
  type OwnerReviewContext,
  type OwnerReviewExclusion,
  type OwnerReviewKind,
  type OwnerReviewTask,
} from '@mmg/domain/workforce/ownerReview';

export type EngineeringReviewExclusion = OwnerReviewExclusion;

/** True when the task must stay out of Waiting for you / Verify / Approvals. */
export function isExcludedFromOwnerEngineeringReview(
  taskId: string,
  engineering: EngineeringReviewExclusion | null | undefined,
): boolean {
  return isExcludedFromOwnerReview(taskId, engineering);
}

/** Softeng chat Status line while an open assignment is still in live QA. */
export function softengQaInProgressStatus(taskTitle: string, qaLabel?: string | null): string {
  if (qaLabel?.trim()) return `“${taskTitle}”: ${qaLabel.trim()}.`;
  return `QA is verifying “${taskTitle}”.`;
}

export type OwnerBoardReviewItem = {
  id: string;
  title: string;
  lifecycle?: string;
  kind: OwnerReviewKind;
  artifactLabel: string;
  artifactRefs: string[];
  workKind?: string;
  assigneeEmployeeId?: string;
  evidence: Array<{ kind: string; ref: string; note?: string; independent?: boolean }>;
  criteria?: string;
};

export function listOwnerBoardReviews(
  tasks: readonly OwnerReviewTask[],
  ctx: OwnerReviewContext | null | undefined,
): OwnerBoardReviewItem[] {
  return listOwnerReviewTasks(tasks, ctx).map((item) => ({
    id: item.task.id,
    title: item.task.title ?? item.task.id,
    lifecycle: item.task.assignment?.lifecycle,
    kind: item.kind,
    artifactLabel: item.artifactLabel,
    artifactRefs: item.artifactRefs,
    workKind: item.task.assignment?.workKind,
    assigneeEmployeeId: item.task.assignment?.assigneeEmployeeId,
    evidence: (item.task.assignment?.evidence ?? []).map((ev) => ({
      kind: ev.kind ?? 'note',
      ref: ev.ref ?? '',
      ...(ev.note ? { note: ev.note } : {}),
      ...(ev.independent ? { independent: true } : {}),
    })),
    ...(item.task.assignment?.acceptanceCriteria
      ? { criteria: item.task.assignment.acceptanceCriteria }
      : {}),
  }));
}

/**
 * Softeng / assignee Status claim for Owner review — null when the open task is not on the board
 * (empty board ⇒ must not claim in-review).
 */
export function softengOwnerReviewStatus(
  openTask: OwnerReviewTask | null | undefined,
  ctx: OwnerReviewContext | null | undefined,
): string | null {
  if (!openTask?.id) return null;
  if (openTask.assignment?.lifecycle !== 'awaiting_review') return null;
  const ids = listOwnerReviewTasks([openTask], ctx ?? {}).map((item) => item.task.id);
  if (!canClaimOwnerReviewPresence(openTask.id, ids)) return null;
  return ownerReviewPresenceNote(openTask.title ?? openTask.id);
}

export { canClaimOwnerReviewPresence, listOwnerReviewTasks, ownerReviewPresenceNote };
