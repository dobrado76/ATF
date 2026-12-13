import { JARVIS_COMPOSER_SCOPE, clearPhoneComposerDraftIfUnchanged } from './phoneComposerDraft';
import type { JarvisAttachmentPayload } from '../modules/jarvis/jarvisAttachments';

const KEY = 'mmg.phone.jarvisOutbox';

export type PhoneJarvisOutboxItem = {
  id: string;
  threadId?: string;
  text: string;
  mode?: 'ask' | 'agent';
  attachments?: JarvisAttachmentPayload[];
  createdAt: string;
};

function readAll(): PhoneJarvisOutboxItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (row) => row && typeof row === 'object' && typeof (row as PhoneJarvisOutboxItem).id === 'string',
    ) as PhoneJarvisOutboxItem[];
  } catch {
    return [];
  }
}

import { PHONE_OUTBOX_CHANGED_EVENT } from './phoneChatOutbox';

function writeAll(items: PhoneJarvisOutboxItem[]): boolean {
  let persisted = false;
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
    persisted = true;
  } catch {
    /* quota exceeded or storage unavailable */
  }
  if (persisted && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(PHONE_OUTBOX_CHANGED_EVENT));
  }
  return persisted;
}

export function listPhoneJarvisOutbox(threadId?: string): PhoneJarvisOutboxItem[] {
  const all = readAll();
  return threadId ? all.filter((item) => (item.threadId || '') === threadId) : all;
}

export function newPhoneJarvisOutboxId(): string {
  return `jarvis_outbox_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export type EnqueuedPhoneJarvisOutboxItem = PhoneJarvisOutboxItem & {
  /** False when localStorage rejected the write (e.g. QuotaExceededError on large image attachments). */
  persisted: boolean;
};

/**
 * Enqueue a Jarvis send for later. Same id is upserted.
 * Recent identical text for the same thread is coalesced.
 */
export function enqueuePhoneJarvisOutbox(
  input: Omit<PhoneJarvisOutboxItem, 'id' | 'createdAt'> & { id?: string },
): EnqueuedPhoneJarvisOutboxItem {
  const id = input.id || newPhoneJarvisOutboxId();
  const item: PhoneJarvisOutboxItem = {
    id,
    threadId: input.threadId,
    text: input.text,
    mode: input.mode === 'agent' ? 'agent' : 'ask',
    ...(input.attachments && input.attachments.length > 0
      ? { attachments: input.attachments }
      : {}),
    createdAt: new Date().toISOString(),
  };
  const existing = readAll();
  const withoutSameId = existing.filter((row) => row.id !== id);
  const hasAttachments = Boolean(item.attachments && item.attachments.length > 0);
  const recentDuplicate = hasAttachments
    ? undefined
    : withoutSameId.find(
        (row) =>
          (row.threadId || '') === (item.threadId || '')
          && (!row.attachments || row.attachments.length === 0)
          && row.text === item.text
          && Date.now() - Date.parse(row.createdAt) < 15 * 60_000,
      );
  if (recentDuplicate) return { ...recentDuplicate, persisted: true };
  const persisted = writeAll([...withoutSameId, item]);
  return { ...item, persisted };
}

export function removePhoneJarvisOutbox(id: string): void {
  writeAll(readAll().filter((item) => item.id !== id));
}

export function clearPhoneJarvisOutbox(): void {
  writeAll([]);
}

let flushChain: Promise<{ sent: number; remaining: number }> | null = null;

export async function flushPhoneJarvisOutbox(
  send: (item: PhoneJarvisOutboxItem) => Promise<boolean>,
): Promise<{ sent: number; remaining: number }> {
  if (flushChain) return flushChain;
  flushChain = (async () => {
    try {
      const queue = readAll();
      let sent = 0;
      for (const item of queue) {
        const ok = await send(item);
        if (!ok) break;
        clearPhoneComposerDraftIfUnchanged(JARVIS_COMPOSER_SCOPE, item.text);
        removePhoneJarvisOutbox(item.id);
        sent += 1;
      }
      return { sent, remaining: readAll().length };
    } finally {
      flushChain = null;
    }
  })();
  return flushChain;
}

/** Test helper — reset the in-process flush lock. */
export function resetPhoneJarvisOutboxFlushLock(): void {
  flushChain = null;
}
