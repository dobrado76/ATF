/**
 * Durable Phone Chat in-flight / unreachable sends.
 *
 * Enqueued before the composer clears so screen-off / WebView kill mid-say cannot
 * void the owner prompt. Flush reuses `id` as `clientRequestId` (home idempotent).
 */
import { chatComposerScope, clearPhoneComposerDraftIfUnchanged } from './phoneComposerDraft';
import {
  reorderQueuedMessages,
  updateQueuedMessageText,
} from '../modules/workforce/employeeChatQueue';

const KEY = 'mmg.phone.chatOutbox';

const inFlightOutboxIds = new Set<string>();

export function markPhoneChatOutboxInFlight(id: string): void {
  if (id) inFlightOutboxIds.add(id);
}

export function clearPhoneChatOutboxInFlight(id: string): void {
  if (id) inFlightOutboxIds.delete(id);
}

export function isPhoneChatOutboxInFlight(id: string): boolean {
  return inFlightOutboxIds.has(id);
}

export function isPhoneChatOutboxEmployeeInFlight(employeeId: string): boolean {
  if (!employeeId || inFlightOutboxIds.size === 0) return false;
  return readAll().some((row) => row.employeeId === employeeId && inFlightOutboxIds.has(row.id));
}

export type PhoneChatOutboxItem = {
  /** Stable clientRequestId for say / converse idempotency. */
  id: string;
  employeeId: string;
  conversationId?: string;
  text: string;
  attachmentIds: string[];
  mode?: 'agent' | 'plan' | 'ask';
  createdAt: string;
};

function readAll(): PhoneChatOutboxItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((row) => row && typeof row === 'object' && typeof (row as PhoneChatOutboxItem).id === 'string') as PhoneChatOutboxItem[];
  } catch {
    return [];
  }
}

export const PHONE_OUTBOX_CHANGED_EVENT = 'mmg:phone-outbox-changed';

function notifyChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(PHONE_OUTBOX_CHANGED_EVENT));
  }
}

function writeAll(items: PhoneChatOutboxItem[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* quota */
  }
  notifyChanged();
}

export function listPhoneChatOutbox(employeeId?: string): PhoneChatOutboxItem[] {
  const all = readAll();
  return employeeId ? all.filter((item) => item.employeeId === employeeId) : all;
}

export function newPhoneChatOutboxId(): string {
  return `outbox_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Enqueue a send for later. Same id is upserted (not duplicated).
 * Recent identical text for the same conversation is coalesced so a timeout
 * after a successful server persist does not create a second outbox row.
 */
export function enqueuePhoneChatOutbox(input: Omit<PhoneChatOutboxItem, 'id' | 'createdAt'> & { id?: string }): PhoneChatOutboxItem {
  const id = input.id || newPhoneChatOutboxId();
  const item: PhoneChatOutboxItem = {
    id,
    employeeId: input.employeeId,
    conversationId: input.conversationId,
    text: input.text,
    attachmentIds: Array.isArray(input.attachmentIds) ? input.attachmentIds.map(String) : [],
    mode: input.mode,
    createdAt: new Date().toISOString(),
  };
  const existing = readAll();
  const withoutSameId = existing.filter((row) => row.id !== id);
  const sameAttachmentIds = (a: string[], b: string[]) =>
    a.length === b.length && a.every((entry, idx) => entry === b[idx]);
  const isAttachmentOnlyPlaceholder = item.text === '(See attached files.)';
  const recentDuplicate = withoutSameId.find((row) =>
    row.employeeId === item.employeeId
    && (row.conversationId || '') === (item.conversationId || '')
    && row.text === item.text
    && (!isAttachmentOnlyPlaceholder || sameAttachmentIds(row.attachmentIds, item.attachmentIds))
    && (!(row.attachmentIds.length > 0 && item.attachmentIds.length > 0) || sameAttachmentIds(row.attachmentIds, item.attachmentIds))
    && Date.now() - Date.parse(row.createdAt) < 15 * 60_000,
  );
  if (recentDuplicate) {
    return recentDuplicate;
  }
  writeAll([...withoutSameId, item]);
  return item;
}

export function removePhoneChatOutbox(id: string): void {
  writeAll(readAll().filter((item) => item.id !== id));
}

export function updatePhoneChatOutboxText(
  id: string,
  nextText: string,
  inFlightIds?: ReadonlySet<string>,
): PhoneChatOutboxItem[] {
  const locked = inFlightIds ? new Set([...inFlightOutboxIds, ...inFlightIds]) : inFlightOutboxIds;
  const next = updateQueuedMessageText(readAll(), id, nextText, locked);
  writeAll(next);
  return next;
}

export function reorderPhoneChatOutbox(
  id: string,
  direction: 'up' | 'down',
  inFlightIds?: ReadonlySet<string>,
): PhoneChatOutboxItem[] {
  const locked = inFlightIds ? new Set([...inFlightOutboxIds, ...inFlightIds]) : inFlightOutboxIds;
  const next = reorderQueuedMessages(readAll(), id, direction, locked);
  writeAll(next);
  return next;
}

export function clearPhoneChatOutbox(): void {
  writeAll([]);
}

let flushChain: Promise<{ sent: number; remaining: number }> | null = null;

/**
 * Flush queued sends when home is back. Stops on first failure so order is preserved.
 * Concurrent callers share one in-flight flush (reopen was double-sending).
 * Skips any employee that currently has an active in-flight turn in PhoneConversation.
 */
export async function flushPhoneChatOutbox(
  send: (item: PhoneChatOutboxItem) => Promise<boolean>,
): Promise<{ sent: number; remaining: number }> {
  if (flushChain) return flushChain;
  let run!: Promise<{ sent: number; remaining: number }>;
  run = (async () => {
    await Promise.resolve();
    try {
      const queue = readAll();
      const busyEmployees = new Set(
        queue.filter((row) => inFlightOutboxIds.has(row.id)).map((row) => row.employeeId),
      );
      let sent = 0;
      for (const item of queue) {
        if (inFlightOutboxIds.has(item.id) || busyEmployees.has(item.employeeId)) continue;
        inFlightOutboxIds.add(item.id);
        let ok = false;
        try {
          ok = await send(item);
        } finally {
          inFlightOutboxIds.delete(item.id);
        }
        if (!ok) break;
        // The winning flush callback is the only one that runs. A joined caller
        // (Chat after the shell reload flush) never reaches its own clear.
        clearPhoneComposerDraftIfUnchanged(chatComposerScope(item.employeeId), item.text);
        removePhoneChatOutbox(item.id);
        sent += 1;
      }
      return { sent, remaining: readAll().length };
    } finally {
      if (flushChain === run) flushChain = null;
    }
  })();
  flushChain = run;
  return run;
}

/** Test helper — reset the in-process flush lock. */
export function resetPhoneChatOutboxFlushLock(): void {
  flushChain = null;
  inFlightOutboxIds.clear();
}
