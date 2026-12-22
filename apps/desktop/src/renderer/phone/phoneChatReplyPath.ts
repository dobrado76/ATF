/**
 * Phone Chat bubble + reply path contracts.
 *
 * Phone has no desktop broadcast stream. Optimistic pending UI must appear on
 * send; polling keeps the thread fresh while a say waits on serial Cosner turns.
 */

import { PHONE_PRESENCE_BUSY_POLL_MS } from './phoneChatPresence';

export {
  shouldShowOptimisticYouBubble,
  shouldShowThinkingStatus,
} from '../modules/workforce/chatPendingUi';

/** How often PhoneConversation reloads the desk while a say is in flight. */
export const PHONE_CHAT_POLL_MS = PHONE_PRESENCE_BUSY_POLL_MS;

/** Live GitHub Copilot turns can outlast the default invoke timeout (queue + model). */
export const PHONE_SAY_TIMEOUT_MS = 15 * 60 * 1000;

export const PHONE_DEFAULT_INVOKE_TIMEOUT_MS = 45_000;

/** Merge + worktree cleanup can outlast a short invoke on a large dirty tree. */
export const PHONE_REVIEW_TIMEOUT_MS = 120_000;

const PHONE_REVIEW_ACTIONS = new Set([
  'approveRun',
  'resolveConflict',
  'discardRun',
  'requestChanges',
  'previewBranch',
  'stopPreview',
]);

export function phoneCommandTimeoutMs(action?: string): number {
  if (action === 'say') return PHONE_SAY_TIMEOUT_MS;
  if (action && PHONE_REVIEW_ACTIONS.has(action)) return PHONE_REVIEW_TIMEOUT_MS;
  return PHONE_DEFAULT_INVOKE_TIMEOUT_MS;
}

/** Status-bar copy when home refuses or the phone gives up waiting. */
export function phoneChatSendFailureMessage(error: unknown): string {
  if (error instanceof Error) {
    const aborted = error.name === 'AbortError' || /aborted|abort/i.test(error.message);
    if (aborted) {
      return 'The home library did not finish in time. If your message is already above, leave the box empty and tap Refresh; otherwise send again.';
    }
    if (error.message.trim()) return error.message;
  }
  return 'The home library did not accept that message.';
}

export type PhoneDraftProbe = { ok: boolean; prompt?: string };

/**
 * After a say times out as "unreachable", an empty draft on home means converse
 * already persisted the instruction and cleared the draft — drop the local durable
 * outbox row (do not flush a duplicate). A non-empty / unknown probe keeps the
 * durable row for reconnect auto-flush.
 *
 * IMPORTANT: An empty draft alone must NOT imply Softeng work exists. Home must
 * finish Cosner (recordCtoReply) before Phone treats the send as fully delivered.
 * PhoneConversation therefore keeps the durable row on transport failure and only
 * removes it when home returns ok after a settled turn.
 */
export function shouldQueuePhoneChatAfterSendFailure(probe: PhoneDraftProbe | null): boolean {
  if (!probe || !probe.ok) return true;
  return Boolean(probe.prompt?.trim());
}

/**
 * Only drop the durable outbox after home ACK’d a settled Cosner turn, or after
 * a definitive rejection (so the owner can edit and resend).
 * Incomplete “recorded but Cosner not finished” / transport failure must keep
 * the row so reopen flushes again and Softeng assignment fences can still land.
 */
export function shouldRemovePhoneChatOutboxAfterSay(result: {
  ok?: boolean;
  message?: string;
}): boolean {
  const message = String(result.message ?? '');
  if (/has not finished yet/i.test(message)) return false;
  if (/will retry/i.test(message) && /cosner|softeng|assignment/i.test(message)) return false;
  if (/Saved locally|will deliver|will retry delivery/i.test(message)) return false;
  if (!result.ok) {
    // Definitive home rejection (validation, etc.) — drop the row and restore draft.
    // Transport / unreachable keep the row (caller uses handleUnreachable).
    return Boolean(message.trim()) && !/abort|timeout|network|fetch|offline|reach|did not finish/i.test(message);
  }
  return true;
}

/**
 * While a say is in flight, a failed snapshot must not tear down the thread
 * (that would wipe the optimistic You / Thinking bubbles).
 */
export function shouldPreservePhoneThreadOnSnapshotFailure(inFlight: boolean): boolean {
  return inFlight;
}

/**
 * Home already logged the instruction (Desktop / poll sees it) — drop pending
 * Thinking so Chat is not stranded disconnected+thinking on a live commute path.
 * Queued outbox copy keeps its short “Queued:” flash until the timer clears it.
 */
export function shouldClearPendingAfterHomeAccepted(
  pendingMessage: string | undefined,
  messages: ReadonlyArray<{ category: string; title: string }>,
): boolean {
  if (!pendingMessage?.trim()) return false;
  if (pendingMessage.startsWith('Queued:')) return false;
  return messages.some((event) => event.category === 'instruction' && event.title === pendingMessage);
}
