import { create } from 'zustand';

export type NotificationTone = 'info' | 'success' | 'warning' | 'error';

/** Optional deep-link / producer metadata on an Owner toast. */
export type NotificationMeta = {
  kind?: string;
  href?: string;
  taskId?: string;
  /** Stable dedupe key; defaults to `kind:taskId` when both present. */
  dedupeKey?: string;
};

export interface AppNotification {
  id: string;
  tone: NotificationTone;
  message: string;
  createdAt: number;
  read: boolean;
  kind?: string;
  href?: string;
  taskId?: string;
  dedupeKey?: string;
}

export const OWNER_NOTIFICATIONS_STORAGE_KEY = 'mmg.owner.notifications.v1';

const MAX_ITEMS = 100;

type PersistedShape = {
  items?: AppNotification[];
};

function readStorage(): PersistedShape {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(OWNER_NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistedShape;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeStorage(items: AppNotification[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const payload: PersistedShape = { items: items.slice(0, MAX_ITEMS) };
    localStorage.setItem(OWNER_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Best-effort prefs.
  }
}

function loadItems(): AppNotification[] {
  const stored = readStorage().items;
  if (!Array.isArray(stored)) return [];
  return stored
    .filter((row): row is AppNotification => Boolean(row && typeof row.id === 'string' && typeof row.message === 'string'))
    .map((row): AppNotification => {
      const tone: NotificationTone =
        row.tone === 'success' || row.tone === 'warning' || row.tone === 'error' ? row.tone : 'info';
      return {
        id: row.id,
        tone,
        message: row.message,
        createdAt: typeof row.createdAt === 'number' ? row.createdAt : Date.now(),
        read: Boolean(row.read),
        kind: typeof row.kind === 'string' ? row.kind : undefined,
        href: typeof row.href === 'string' ? row.href : undefined,
        taskId: typeof row.taskId === 'string' ? row.taskId : undefined,
        dedupeKey: typeof row.dedupeKey === 'string' ? row.dedupeKey : undefined,
      };
    })
    .slice(0, MAX_ITEMS);
}

function resolveDedupeKey(meta?: NotificationMeta): string | undefined {
  if (!meta) return undefined;
  if (meta.dedupeKey?.trim()) return meta.dedupeKey.trim();
  if (meta.kind && meta.taskId) return `${meta.kind}:${meta.taskId}`;
  if (meta.taskId) return `task:${meta.taskId}`;
  return undefined;
}

export function buildNotificationId(now = Date.now()): string {
  return `${now}-${Math.random().toString(36).slice(2, 8)}`;
}

interface NotificationState {
  items: AppNotification[];
  push: (tone: NotificationTone, message: string, meta?: NotificationMeta) => AppNotification | null;
  markRead: (id: string) => void;
  markReadMany: (ids: string[]) => void;
  markAllRead: () => void;
  dismiss: (id: string) => void;
  clear: () => void;
  clearRead: () => void;
}

export const useNotifications = create<NotificationState>((set, get) => ({
  items: loadItems(),
  push: (tone, message, meta) => {
    const clean = message.trim();
    if (!clean) return null;
    const dedupeKey = resolveDedupeKey(meta);
    const current = get().items;
    if (dedupeKey && current.some((item) => item.dedupeKey === dedupeKey || (item.taskId && meta?.taskId && item.taskId === meta.taskId && item.kind === meta.kind))) {
      return null;
    }
    const next: AppNotification = {
      id: buildNotificationId(),
      tone,
      message: clean,
      createdAt: Date.now(),
      read: false,
      kind: meta?.kind,
      href: meta?.href,
      taskId: meta?.taskId,
      dedupeKey,
    };
    set((state) => {
      const items = [next, ...state.items].slice(0, MAX_ITEMS);
      writeStorage(items);
      return { items };
    });
    return next;
  },
  markRead: (id) =>
    set((state) => {
      const items = state.items.map((i) => (i.id === id ? { ...i, read: true } : i));
      writeStorage(items);
      return { items };
    }),
  markReadMany: (ids) => {
    const setIds = new Set(ids);
    if (setIds.size === 0) return;
    set((state) => {
      const items = state.items.map((i) => (setIds.has(i.id) ? { ...i, read: true } : i));
      writeStorage(items);
      return { items };
    });
  },
  markAllRead: () =>
    set((state) => {
      const items = state.items.map((i) => ({ ...i, read: true }));
      writeStorage(items);
      return { items };
    }),
  dismiss: (id) =>
    set((state) => {
      const items = state.items.filter((i) => i.id !== id);
      writeStorage(items);
      return { items };
    }),
  clear: () =>
    set(() => {
      writeStorage([]);
      return { items: [] };
    }),
  clearRead: () =>
    set((state) => {
      const items = state.items.filter((i) => !i.read);
      writeStorage(items);
      return { items };
    }),
}));

/** Convenience for non-component callers. Returns the created notification, or null when deduped/empty. */
export function notify(tone: NotificationTone, message: string, meta?: NotificationMeta): AppNotification | null {
  return useNotifications.getState().push(tone, message, meta);
}

export function markNotificationRead(id: string): void {
  useNotifications.getState().markRead(id);
}

export function markNotificationsRead(ids: string[]): void {
  useNotifications.getState().markReadMany(ids);
}

export function markAllNotificationsRead(): void {
  useNotifications.getState().markAllRead();
}

export function clearNotifications(): void {
  useNotifications.getState().clear();
}

export function clearReadNotifications(): void {
  useNotifications.getState().clearRead();
}
