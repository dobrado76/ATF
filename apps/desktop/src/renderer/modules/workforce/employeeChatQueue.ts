/**
 * Durable, per-employee FIFO chat send queue and sequential drain controller.
 *
 * Shared by Desktop (`WorkforcePage`) and Phone (`PhoneConversation` + `phoneChatOutbox`)
 * so owners can fire off multiple prompts back-to-back without waiting for the
 * active turn to settle. Each queued message carries a stable `id` used as
 * `clientRequestId` so restarts/reconnects resume without duplicate sends.
 */

export type QueuedChatMessage = {
  /** Stable clientRequestId for idempotent say / converse delivery. */
  id: string;
  employeeId: string;
  conversationId?: string;
  text: string;
  attachmentIds: string[];
  mode?: 'agent' | 'plan' | 'ask';
  createdAt: string;
};

export type QueueDispatchOutcome = 'delivered' | 'drop' | 'pause';

const DESKTOP_QUEUE_KEY = 'mmg.desktop.workforceChatQueue';
export const DESKTOP_CHAT_QUEUE_CHANGED_EVENT = 'mmg:desktop-chat-queue-changed';

export function newChatQueueRequestId(prefix = 'chatq'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function reorderQueuedMessages<T extends QueuedChatMessage>(
  items: readonly T[],
  id: string,
  direction: 'up' | 'down',
  inFlightIds?: ReadonlySet<string>,
): T[] {
  if (inFlightIds?.has(id)) return [...items];
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return [...items];
  const target = items[index];
  const sameEmployeeIndices: number[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const row = items[i];
    if (row.employeeId === target.employeeId && !inFlightIds?.has(row.id)) {
      sameEmployeeIndices.push(i);
    }
  }
  const pos = sameEmployeeIndices.indexOf(index);
  if (pos === -1) return [...items];
  const swapPos = direction === 'up' ? pos - 1 : pos + 1;
  if (swapPos < 0 || swapPos >= sameEmployeeIndices.length) return [...items];
  const next = [...items];
  const otherIndex = sameEmployeeIndices[swapPos];
  const temp = next[index];
  next[index] = next[otherIndex];
  next[otherIndex] = temp;
  return next;
}

export function updateQueuedMessageText<T extends QueuedChatMessage>(
  items: readonly T[],
  id: string,
  nextText: string,
  inFlightIds?: ReadonlySet<string>,
): T[] {
  const trimmed = nextText.trim();
  if (!trimmed || inFlightIds?.has(id)) return [...items];
  let changed = false;
  const next = items.map((item) => {
    if (item.id !== id) return item;
    if (item.text === trimmed) return item;
    changed = true;
    return { ...item, text: trimmed };
  });
  return changed ? next : [...items];
}

export function waitingQueuedMessagesForEmployee<T extends QueuedChatMessage>(
  items: readonly T[],
  employeeId: string,
  inFlightId?: string | null,
): T[] {
  return items.filter((item) => item.employeeId === employeeId && item.id !== inFlightId);
}

function readDesktopAll(): QueuedChatMessage[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(DESKTOP_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (row): row is QueuedChatMessage =>
        Boolean(row)
        && typeof row === 'object'
        && typeof (row as QueuedChatMessage).id === 'string'
        && typeof (row as QueuedChatMessage).employeeId === 'string'
        && typeof (row as QueuedChatMessage).text === 'string',
    );
  } catch {
    return [];
  }
}

function notifyDesktopQueueChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(DESKTOP_CHAT_QUEUE_CHANGED_EVENT));
  }
}

function writeDesktopAll(items: QueuedChatMessage[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DESKTOP_QUEUE_KEY, JSON.stringify(items));
    }
  } catch {
    /* storage quota */
  }
  notifyDesktopQueueChanged();
}

export function listDesktopChatQueue(employeeId?: string): QueuedChatMessage[] {
  const all = readDesktopAll();
  return employeeId ? all.filter((item) => item.employeeId === employeeId) : all;
}

export function enqueueDesktopChatQueue(
  input: Omit<QueuedChatMessage, 'id' | 'createdAt'> & { id?: string },
): QueuedChatMessage {
  const id = input.id || newChatQueueRequestId('desk');
  const item: QueuedChatMessage = {
    id,
    employeeId: input.employeeId,
    conversationId: input.conversationId,
    text: input.text,
    attachmentIds: Array.isArray(input.attachmentIds) ? input.attachmentIds.map(String) : [],
    mode: input.mode,
    createdAt: new Date().toISOString(),
  };
  const existing = readDesktopAll().filter((row) => row.id !== id);
  writeDesktopAll([...existing, item]);
  return item;
}

export function updateDesktopChatQueueText(
  id: string,
  nextText: string,
  inFlightIds?: ReadonlySet<string>,
): QueuedChatMessage[] {
  const next = updateQueuedMessageText(readDesktopAll(), id, nextText, inFlightIds);
  writeDesktopAll(next);
  return next;
}

export function reorderDesktopChatQueue(
  id: string,
  direction: 'up' | 'down',
  inFlightIds?: ReadonlySet<string>,
): QueuedChatMessage[] {
  const next = reorderQueuedMessages(readDesktopAll(), id, direction, inFlightIds);
  writeDesktopAll(next);
  return next;
}

export function removeDesktopChatQueue(id: string, inFlightIds?: ReadonlySet<string>): QueuedChatMessage[] {
  if (inFlightIds?.has(id)) return readDesktopAll();
  const next = readDesktopAll().filter((item) => item.id !== id);
  writeDesktopAll(next);
  return next;
}

export function clearDesktopChatQueue(employeeId?: string): void {
  if (!employeeId) {
    writeDesktopAll([]);
    return;
  }
  writeDesktopAll(readDesktopAll().filter((item) => item.employeeId !== employeeId));
}

export type PerEmployeeQueueDrainer<T extends QueuedChatMessage> = {
  /** Start draining queued items for `employeeId` in strict FIFO order (no-op if already draining). */
  drain: (employeeId: string) => Promise<void>;
  /** Currently executing item for `employeeId`, or null. */
  getInFlight: (employeeId: string) => T | null;
  /** Snapshot of all currently executing item IDs across employees. */
  getInFlightIds: () => Set<string>;
  /** Whether a specific item ID is currently executing. */
  isInFlight: (id: string) => boolean;
  /** Whether any employee has an active drain loop. */
  hasActiveDrain: () => boolean;
};

export function createPerEmployeeQueueDrainer<T extends QueuedChatMessage>(opts: {
  listForEmployee: (employeeId: string) => T[];
  remove: (id: string) => void;
  dispatch: (item: T) => Promise<QueueDispatchOutcome>;
  onInFlightChange?: (employeeId: string, item: T | null) => void;
}): PerEmployeeQueueDrainer<T> {
  const activeDrains = new Map<string, Promise<void>>();
  const inFlightByEmployee = new Map<string, T>();

  const drain = (employeeId: string): Promise<void> => {
    const existing = activeDrains.get(employeeId);
    if (existing) return existing;
    if (opts.listForEmployee(employeeId).length === 0) return Promise.resolve();

    let run!: Promise<void>;
    run = (async () => {
      try {
        while (true) {
          const queue = opts.listForEmployee(employeeId);
          const next = queue[0];
          if (!next) break;

          inFlightByEmployee.set(employeeId, next);
          opts.onInFlightChange?.(employeeId, next);

          let outcome: QueueDispatchOutcome = 'pause';
          try {
            outcome = await opts.dispatch(next);
          } catch {
            outcome = 'pause';
          }

          if (outcome === 'delivered' || outcome === 'drop') {
            opts.remove(next.id);
          }
          inFlightByEmployee.delete(employeeId);
          opts.onInFlightChange?.(employeeId, null);

          if (outcome === 'pause') break;
        }
      } finally {
        inFlightByEmployee.delete(employeeId);
        if (activeDrains.get(employeeId) === run) {
          activeDrains.delete(employeeId);
        }
        opts.onInFlightChange?.(employeeId, null);
      }
    })();

    activeDrains.set(employeeId, run);
    return run;
  };

  return {
    drain,
    getInFlight: (employeeId) => inFlightByEmployee.get(employeeId) ?? null,
    getInFlightIds: () => new Set(Array.from(inFlightByEmployee.values(), (item) => item.id)),
    isInFlight: (id) => {
      for (const item of inFlightByEmployee.values()) {
        if (item.id === id) return true;
      }
      return false;
    },
    hasActiveDrain: () => activeDrains.size > 0,
  };
}
