/**
 * Single source of truth for the phone Approvals topbar badge and Home KPI.
 * Count = HITL pending + extractPendingEngineeringReviews (same list as Approvals).
 */
import { extractPendingEngineeringReviews, type PhoneDeskForReviews } from './PhoneEngineeringReview';

/** Poll while the phone shell is open so the Shield clears without visiting Approvals. */
export const PHONE_APPROVALS_POLL_MS = 12_000;

/** Fired when Chat/Verify (or any phone surface) adopts a fresh workforce desk snapshot. */
export const PHONE_WORKFORCE_DESK_UPDATED_EVENT = 'mmg:phone-workforce-desk-updated';

export function emitPhoneWorkforceDeskUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PHONE_WORKFORCE_DESK_UPDATED_EVENT));
}

/** Normalise hitlListPending shapes used by phone bridge and desktop preload. */
export function hitlPendingList(hitlRes: unknown): unknown[] {
  if (Array.isArray(hitlRes)) return hitlRes;
  if (hitlRes && typeof hitlRes === 'object') {
    const row = hitlRes as { items?: unknown[]; pending?: unknown[] };
    if (Array.isArray(row.items)) return row.items;
    if (Array.isArray(row.pending)) return row.pending;
  }
  return [];
}

/**
 * Pending count matching More → Approvals: HITL rows + engineering Verify reviews.
 * When the desk snapshot is not ok, engineering reviews contribute 0 (HITL may still count).
 */
export function countPendingPhoneApprovals(input: {
  hitlRes?: unknown;
  desk?: PhoneDeskForReviews | null;
  deskOk?: boolean;
}): number {
  const hitl = hitlPendingList(input.hitlRes);
  const reviews = input.deskOk === false
    ? []
    : extractPendingEngineeringReviews(input.desk);
  return hitl.length + reviews.length;
}

export type PhoneApprovalsBadgeView = {
  count: number;
  isWarn: boolean;
  title: string;
  showMiniBadge: boolean;
};

/** Topbar Shield: amber+(n) only when pending > 0; otherwise gray, title “Approvals”. */
export function phoneApprovalsBadgeView(count: number): PhoneApprovalsBadgeView {
  const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (n > 0) {
    return {
      count: n,
      isWarn: true,
      title: `${n} pending approvals`,
      showMiniBadge: true,
    };
  }
  return {
    count: 0,
    isWarn: false,
    title: 'Approvals',
    showMiniBadge: false,
  };
}

/**
 * Home Approvals KPI value: prefer the live HITL+Verify count.
 * Never fall back to stale executive-command metrics (those caused false warn).
 */
export function phoneDashboardApprovalsKpi(liveApprovals: number | null | undefined): number {
  if (typeof liveApprovals === 'number' && Number.isFinite(liveApprovals)) {
    return Math.max(0, Math.floor(liveApprovals));
  }
  return 0;
}

/** Live fetch used by PhoneFrame (interval / reconnect / desk update) and callers. */
export async function fetchPendingPhoneApprovalCount(): Promise<number> {
  const [hitlRes, wfRes] = await Promise.all([
    window.mmg?.workforce?.hitlListPending?.().catch(() => null),
    window.mmg?.workforce?.snapshot?.().catch(() => null),
  ]);
  const typedWf = wfRes as { ok?: boolean; desk?: PhoneDeskForReviews } | null;
  return countPendingPhoneApprovals({
    hitlRes,
    desk: typedWf?.desk ?? null,
    deskOk: typedWf?.ok === true,
  });
}
