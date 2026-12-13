/**
 * Phone Verify-sheet helpers: keep the open review stable across desk polls,
 * and recognise Approve merge refusals that should fall back to Mark done.
 */

import type { PhoneReviewTask } from './PhoneEngineeringReview';

/** Lifecycles that still belong on the phone Verify sheet (To Approve / failed). */
const OPEN_PHONE_REVIEW_LIFECYCLES = new Set(['awaiting_review', 'failed']);

export function phoneReviewStillOpen(lifecycle?: string | null): boolean {
  return OPEN_PHONE_REVIEW_LIFECYCLES.has(lifecycle ?? '');
}

export function phoneApproveLooksLikeConflict(message: string): boolean {
  return /same lines|not completed|nothing was merged|Mark completed|Mark done|conflict|CONFLICT|uncommitted/i.test(message);
}

/**
 * Approve refused because the assignment is no longer awaiting_review
 * (already merged / completed / canceled). Treat as settled — dismiss, do not show red error.
 */
export function phoneApproveLooksLikeAlreadySettled(message: string): boolean {
  return /Only work whose checks pass can be approved/i.test(message);
}

/**
 * Prefer the live pending row; if a poll briefly drops the branch map, keep the
 * pinned task so the Verify sheet does not vanish under the owner's finger.
 * Never keep a completed / canceled / merged task pinned.
 */
export function resolveOpenPhoneReview(input: {
  reviewTaskId: string;
  pendingReviews: PhoneReviewTask[];
  pinned: PhoneReviewTask | null;
  /**
   * Live desk assignment lifecycle for this task id.
   * Pass `null` when the task is absent from the desk (settled / gone).
   * Omit only when there is no desk snapshot yet.
   */
  deskLifecycle?: string | null;
}): PhoneReviewTask | null {
  const id = input.reviewTaskId.trim();
  if (!id) return null;
  const live = input.pendingReviews.find((item) => item.id === id);
  if (live) return live;

  // Desk knows the truth: only pin across transient gaps while still To Approve / failed.
  if (input.deskLifecycle !== undefined) {
    if (!phoneReviewStillOpen(input.deskLifecycle)) return null;
    if (input.pinned?.id === id) return input.pinned;
    return null;
  }

  // No desk hint yet — never revive a pin that already carries a settled lifecycle.
  if (input.pinned?.id === id) {
    if (!phoneReviewStillOpen(input.pinned.lifecycle)) return null;
    return input.pinned;
  }
  return null;
}
