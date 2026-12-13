/**
 * Pure helpers for Owner notification toast stack lifecycle.
 * Toast ids are ephemeral UI state; only unread items may appear.
 */

import type { AppNotification } from './notifications';

export const TOAST_MS = 5200;
export const MAX_TOASTS = 3;

/** Resolve toast ids to unread notifications (drop missing / read). */
export function selectUnreadToastItems(
  toastIds: readonly string[],
  items: readonly AppNotification[],
): AppNotification[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const out: AppNotification[] = [];
  for (const id of toastIds) {
    const item = byId.get(id);
    if (item && !item.read) out.push(item);
  }
  return out;
}

/** Drop toast ids that are no longer unread (markRead / dismiss / clear). */
export function pruneToastIds(
  toastIds: readonly string[],
  items: readonly AppNotification[],
): string[] {
  const unreadIds = new Set(items.filter((item) => !item.read).map((item) => item.id));
  return toastIds.filter((id) => unreadIds.has(id));
}

export type PlanNewToastsInput = {
  items: readonly AppNotification[];
  /** Ids already considered for toasting (mutated when provided as a Set). */
  seenIds: Set<string>;
  /** When the history panel is open, new unread items are marked seen but not toasted. */
  panelOpen: boolean;
  maxToasts?: number;
};

export type PlanNewToastsResult = {
  /** Ids to prepend to the toast stack (newest first among this batch). */
  enqueueIds: string[];
};

/**
 * Decide which newly observed notifications should enter the toast stack.
 * - Already-seen ids are skipped.
 * - Read (or dismissed-from-store) items are marked seen and never enqueued.
 * - While the history panel is open, unread items are marked seen without enqueue
 *   so closing the panel cannot show a late toast after the Owner already handled them.
 */
export function planNewToastIds(input: PlanNewToastsInput): PlanNewToastsResult {
  const { items, seenIds, panelOpen } = input;
  const maxToasts = input.maxToasts ?? MAX_TOASTS;
  const enqueueIds: string[] = [];

  // items are newest-first in the store
  for (const item of items) {
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    if (item.read) continue;
    if (panelOpen) continue;
    enqueueIds.push(item.id);
    if (enqueueIds.length >= maxToasts) break;
  }

  return { enqueueIds };
}

/** Merge newly enqueued ids onto the front of the stack (cap at max). */
export function mergeToastIds(
  current: readonly string[],
  enqueueIds: readonly string[],
  maxToasts = MAX_TOASTS,
): string[] {
  if (enqueueIds.length === 0) return [...current];
  const skip = new Set(enqueueIds);
  return [...enqueueIds, ...current.filter((id) => !skip.has(id))].slice(0, maxToasts);
}
