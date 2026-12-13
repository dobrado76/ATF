import { describe, expect, it, vi } from 'vitest';
import {
  isMissingJarvisThreadError,
  jarvisThreadStorageKey,
  loadPersistedJarvisThreadId,
  openResolvedJarvisThread,
  resolveJarvisThreadId,
  savePersistedJarvisThreadId,
  type JarvisThreadRef,
} from './jarvisThreadPersistence';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('jarvisThreadPersistence', () => {
  const desk: JarvisThreadRef = { id: 'thread-desk', updatedAt: '2026-12-04T09:00:00.000Z' };
  const conversation: JarvisThreadRef = { id: 'thread-conv', updatedAt: '2026-12-04T10:00:00.000Z' };
  const older: JarvisThreadRef = { id: 'thread-older', updatedAt: '2026-12-04T08:00:00.000Z' };

  it('scopes storage keys by normalized library root', () => {
    expect(jarvisThreadStorageKey('C:\\Libraries\\Alpha')).toBe(
      jarvisThreadStorageKey('c:/libraries/alpha'),
    );
    expect(jarvisThreadStorageKey('C:\\Libraries\\Alpha')).not.toBe(
      jarvisThreadStorageKey('C:\\Libraries\\Beta'),
    );
    expect(jarvisThreadStorageKey(null)).toBe('mmg.jarvis.activeThreadId::default');
  });

  it('persists and restores a non-Desk thread across unmount and remount', () => {
    const storage = createMemoryStorage();
    const libraryRoot = 'C:\\Libraries\\Emberforge';
    const threads = [desk, conversation, older];

    // 1. Initial mount with no persisted state selects most recently updated thread.
    const firstMountTarget = resolveJarvisThreadId({
      threads,
      activeThreadId: '',
      persistedThreadId: loadPersistedJarvisThreadId(libraryRoot, storage),
    });
    expect(firstMountTarget).toBe('thread-conv');

    // 2. User explicitly selects a non-Desk thread ("thread-older") and persists it.
    const userSelected = resolveJarvisThreadId({
      threads,
      activeThreadId: firstMountTarget,
      preferredThreadId: 'thread-older',
      persistedThreadId: loadPersistedJarvisThreadId(libraryRoot, storage),
    });
    expect(userSelected).toBe('thread-older');
    savePersistedJarvisThreadId(libraryRoot, userSelected!, storage);

    // 3. Unmount (component state cleared: activeThreadId resets to '') and remount.
    const remountTarget = resolveJarvisThreadId({
      threads,
      activeThreadId: '',
      persistedThreadId: loadPersistedJarvisThreadId(libraryRoot, storage),
    });
    expect(remountTarget).toBe('thread-older');
  });

  it('falls back to most recently updated thread if persisted thread was deleted', () => {
    const storage = createMemoryStorage();
    const libraryRoot = '/srv/libs/meridian';
    savePersistedJarvisThreadId(libraryRoot, 'thread-deleted', storage);

    const target = resolveJarvisThreadId({
      threads: [desk, conversation, older],
      activeThreadId: '',
      persistedThreadId: loadPersistedJarvisThreadId(libraryRoot, storage),
    });
    expect(target).toBe('thread-conv');
  });

  it('returns null when no threads exist so caller can fall back to Desk', () => {
    const target = resolveJarvisThreadId({
      threads: [],
      activeThreadId: '',
      persistedThreadId: 'thread-conv',
    });
    expect(target).toBeNull();
  });

  it('never overwrites an active user thread selection during background refreshes', () => {
    const target = resolveJarvisThreadId({
      threads: [desk, conversation, older],
      activeThreadId: 'thread-older',
      persistedThreadId: 'thread-desk',
    });
    expect(target).toBe('thread-older');
  });

  it('isolates persisted thread IDs between different library roots', () => {
    const storage = createMemoryStorage();
    savePersistedJarvisThreadId('/libs/one', 'thread-one', storage);
    savePersistedJarvisThreadId('/libs/two', 'thread-two', storage);

    expect(loadPersistedJarvisThreadId('/libs/one', storage)).toBe('thread-one');
    expect(loadPersistedJarvisThreadId('/libs/two', storage)).toBe('thread-two');
  });

  it('detects the missing-thread library error used by ensureThread', () => {
    expect(isMissingJarvisThreadError('That Jarvis thread is not in this library.')).toBe(true);
    expect(isMissingJarvisThreadError('Whisper transcription failed.')).toBe(false);
  });

  it('openResolvedJarvisThread: stale preferredId + valid other threads opens a valid thread', async () => {
    const ensureThread = vi.fn(async (input?: { threadId?: string }) => {
      const id = input?.threadId;
      if (id === 'thread-dead') {
        return { ok: false, message: 'That Jarvis thread is not in this library.' };
      }
      const thread = [desk, conversation, older].find((t) => t.id === id) ?? desk;
      return { ok: true, thread, messages: [{ id: 'm1', role: 'assistant', content: 'hi', createdAt: thread.updatedAt }] };
    });
    const listThreads = vi.fn(async () => ({
      ok: true,
      threads: [desk, conversation, older],
    }));

    const opened = await openResolvedJarvisThread({
      listThreads,
      ensureThread,
      preferredThreadId: 'thread-dead',
      activeThreadId: 'thread-dead',
    });

    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.thread.id).toBe('thread-conv');
    expect(ensureThread).toHaveBeenCalledWith({ threadId: 'thread-conv' });
    expect(ensureThread).not.toHaveBeenCalledWith({ threadId: 'thread-dead' });
  });

  it('openResolvedJarvisThread: empty library calls ensureThread({}) so Desk can be created', async () => {
    const deskCreated = { id: 'thread-new-desk', updatedAt: '2026-12-05T12:00:00.000Z' };
    const ensureThread = vi.fn(async (input?: { threadId?: string }) => {
      expect(input).toEqual({});
      return { ok: true, thread: deskCreated, messages: [] };
    });
    const listThreads = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, threads: [] })
      .mockResolvedValueOnce({ ok: true, threads: [deskCreated] });

    const opened = await openResolvedJarvisThread({
      listThreads,
      ensureThread,
      preferredThreadId: 'thread-dead',
      activeThreadId: 'thread-dead',
    });

    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.thread.id).toBe('thread-new-desk');
    expect(ensureThread).toHaveBeenCalledTimes(1);
    expect(ensureThread).toHaveBeenCalledWith({});
    expect(opened.threads.some((t) => t.id === 'thread-new-desk')).toBe(true);
  });

  it('openResolvedJarvisThread: does not leave callers stuck on missing-thread when resolve finds a fallback', async () => {
    const ensureThread = vi.fn(async (input?: { threadId?: string }) => ({
      ok: true,
      thread: desk,
      messages: [],
      ...(input?.threadId ? {} : {}),
    }));
    const opened = await openResolvedJarvisThread({
      listThreads: async () => ({ ok: true, threads: [desk] }),
      ensureThread,
      preferredThreadId: 'gone',
    });
    expect(opened.ok).toBe(true);
    expect(ensureThread.mock.calls[0]?.[0]).toEqual({ threadId: 'thread-desk' });
  });
});
