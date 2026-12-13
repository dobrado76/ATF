export type JarvisThreadRef = {
  id: string;
  updatedAt: string;
};

const STORAGE_KEY_PREFIX = 'mmg.jarvis.activeThreadId::';

export function jarvisThreadStorageKey(libraryRoot: string | null | undefined): string {
  const normalized = (libraryRoot ?? '').trim().replaceAll('\\', '/').toLowerCase();
  return `${STORAGE_KEY_PREFIX}${normalized || 'default'}`;
}

function getDefaultStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export function loadPersistedJarvisThreadId(
  libraryRoot: string | null | undefined,
  storage: Storage | null = getDefaultStorage(),
): string | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(jarvisThreadStorageKey(libraryRoot));
    const trimmed = raw?.trim() ?? '';
    return trimmed || null;
  } catch {
    return null;
  }
}

export function savePersistedJarvisThreadId(
  libraryRoot: string | null | undefined,
  threadId: string,
  storage: Storage | null = getDefaultStorage(),
): void {
  if (!storage) return;
  const trimmed = threadId.trim();
  if (!trimmed) return;
  try {
    storage.setItem(jarvisThreadStorageKey(libraryRoot), trimmed);
  } catch {
    // Ignore quota or storage access errors.
  }
}

export function resolveJarvisThreadId(params: {
  threads: readonly JarvisThreadRef[];
  activeThreadId?: string | null;
  preferredThreadId?: string | null;
  persistedThreadId?: string | null;
}): string | null {
  const { threads, activeThreadId, preferredThreadId, persistedThreadId } = params;
  if (threads.length === 0) return null;

  const hasThread = (id: string | null | undefined): id is string =>
    Boolean(id && threads.some((t) => t.id === id));

  if (hasThread(preferredThreadId)) return preferredThreadId;
  if (hasThread(activeThreadId)) return activeThreadId;
  if (hasThread(persistedThreadId)) return persistedThreadId;

  const mostRecent = [...threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  return mostRecent?.id ?? null;
}

/** True when jarvisStorage/ensureThread rejected a threadId missing from this library index. */
export function isMissingJarvisThreadError(message: string | null | undefined): boolean {
  return /jarvis thread is not in this library/i.test((message ?? '').trim());
}

export type JarvisEnsureThreadResult<TThread extends JarvisThreadRef = JarvisThreadRef> = {
  ok?: boolean;
  message?: string;
  thread?: TThread;
  messages?: unknown[];
};

/**
 * Desktop + Phone shared open path: list → resolve (only ids that exist) → ensure.
 * Empty library / all stale ids → ensureThread({}) so Desk is opened or created.
 */
export async function openResolvedJarvisThread<TThread extends JarvisThreadRef>(params: {
  listThreads: () => Promise<{ ok?: boolean; threads?: TThread[] } | undefined>;
  ensureThread: (input?: {
    threadId?: string;
  }) => Promise<JarvisEnsureThreadResult<TThread> | undefined>;
  preferredThreadId?: string | null;
  activeThreadId?: string | null;
  persistedThreadId?: string | null;
}): Promise<
  | {
      ok: true;
      thread: TThread;
      messages: unknown[];
      threads: TThread[];
    }
  | { ok: false; message: string }
> {
  const listed = await params.listThreads();
  const availableThreads =
    listed?.ok && Array.isArray(listed.threads) ? listed.threads : [];
  const targetId = resolveJarvisThreadId({
    threads: availableThreads,
    activeThreadId: params.activeThreadId,
    preferredThreadId: params.preferredThreadId,
    persistedThreadId: params.persistedThreadId,
  });
  const ensured = await params.ensureThread(targetId ? { threadId: targetId } : {});
  if (!ensured?.ok || !ensured.thread) {
    return {
      ok: false,
      message: ensured?.message ?? 'Could not open Jarvis.',
    };
  }
  let finalThreads = availableThreads;
  if (!finalThreads.some((t) => t.id === ensured.thread!.id)) {
    const relisted = await params.listThreads();
    finalThreads =
      relisted?.ok && Array.isArray(relisted.threads) && relisted.threads.length > 0
        ? relisted.threads
        : [ensured.thread];
  }
  return {
    ok: true,
    thread: ensured.thread,
    messages: Array.isArray(ensured.messages) ? ensured.messages : [],
    threads: finalThreads,
  };
}
