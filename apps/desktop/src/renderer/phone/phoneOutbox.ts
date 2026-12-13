/**
 * Unified phone mutation outbox for non-chat writes (tasks, calendar notes).
 * Chat continues to use phoneChatOutbox — same recover event, separate queue.
 */

import { pruneTaskRecord, type TaskReminder } from '../lib/taskFields';

const KEY = 'mmg.phone.mutationOutbox';

export type PhoneOutboxTaskFieldsPatch = {
  description?: string | null;
  status?: string;
  priority?: string | null;
  urgency?: string | null;
  assignee?: string | null;
  projectId?: string | null;
  sprintId?: string | null;
  ipId?: string | null;
  assetId?: string | null;
  dependsOn?: string[] | null;
  dueAt?: string | null;
  scheduledStart?: string | null;
  scheduledEnd?: string | null;
  allDay?: boolean;
  isMilestone?: boolean;
  reminders?: TaskReminder[] | null;
  reviewState?: string | null;
  taskType?: string | null;
  tags?: string[] | null;
  color?: string | null;
  /** Workforce assignment acceptance criteria when the task has an assignment. */
  acceptanceCriteria?: string;
};

export type PhoneOutboxTaskCreatePayload = PhoneOutboxTaskFieldsPatch & {
  title: string;
  /** Optimistic local id while queued (also used to match UI rows). */
  localId: string;
};

export type PhoneOutboxTaskSavePayload = PhoneOutboxTaskFieldsPatch & {
  id: string;
  title: string;
  expectedRevision?: string;
};

export type PhoneOutboxTaskTransitionPayload = {
  id: string;
  to: string;
};

export type PhoneOutboxCalendarNotePayload = {
  title: string;
  notes?: string;
  dueAt: string;
  localId: string;
};

export type PhoneOutboxItem =
  | { id: string; kind: 'taskCreate'; createdAt: string; payload: PhoneOutboxTaskCreatePayload }
  | { id: string; kind: 'taskSave'; createdAt: string; payload: PhoneOutboxTaskSavePayload }
  | { id: string; kind: 'taskTransition'; createdAt: string; payload: PhoneOutboxTaskTransitionPayload }
  | { id: string; kind: 'calendarNote'; createdAt: string; payload: PhoneOutboxCalendarNotePayload };

function readAll(): PhoneOutboxItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((row) =>
      row
      && typeof row === 'object'
      && typeof (row as PhoneOutboxItem).id === 'string'
      && typeof (row as PhoneOutboxItem).kind === 'string',
    ) as PhoneOutboxItem[];
  } catch {
    return [];
  }
}

function writeAll(items: PhoneOutboxItem[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* quota */
  }
}

export function listPhoneOutbox(kind?: PhoneOutboxItem['kind']): PhoneOutboxItem[] {
  const all = readAll();
  return kind ? all.filter((item) => item.kind === kind) : all;
}

export function phoneOutboxQueuedCount(): number {
  return readAll().length;
}

export function newPhoneOutboxId(): string {
  return `mut_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function newPhoneLocalEntityId(prefix = 'local'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** True when an outbox row targets this entity id (local or canonical). */
export function isPhoneEntityQueued(entityId: string): boolean {
  const id = entityId.trim();
  if (!id) return false;
  return readAll().some((item) => {
    if (item.kind === 'taskCreate') return item.payload.localId === id;
    if (item.kind === 'calendarNote') return item.payload.localId === id;
    if (item.kind === 'taskSave' || item.kind === 'taskTransition') return item.payload.id === id;
    return false;
  });
}

export type PhoneOutboxEnqueueInput =
  | { id?: string; kind: 'taskCreate'; payload: PhoneOutboxTaskCreatePayload }
  | { id?: string; kind: 'taskSave'; payload: PhoneOutboxTaskSavePayload }
  | { id?: string; kind: 'taskTransition'; payload: PhoneOutboxTaskTransitionPayload }
  | { id?: string; kind: 'calendarNote'; payload: PhoneOutboxCalendarNotePayload };

/**
 * Enqueue a mutation. Same id is upserted (not duplicated) so recover/retry
 * reuses one idempotency key.
 */
export function enqueuePhoneOutbox(input: PhoneOutboxEnqueueInput): PhoneOutboxItem {
  const id = input.id || newPhoneOutboxId();
  const item = {
    ...input,
    id,
    createdAt: new Date().toISOString(),
  } as PhoneOutboxItem;
  const existing = readAll();
  writeAll([...existing.filter((row) => row.id !== id), item]);
  return item;
}

export function removePhoneOutbox(id: string): void {
  writeAll(readAll().filter((item) => item.id !== id));
}

export function clearPhoneOutbox(): void {
  writeAll([]);
}

let flushChain: Promise<{ sent: number; remaining: number }> | null = null;

/**
 * Flush queued mutations when home is back. Stops on first failure so order is preserved.
 * Concurrent callers share one in-flight flush (mount + recover must not double-apply).
 */
export async function flushPhoneOutbox(
  apply: (item: PhoneOutboxItem) => Promise<boolean>,
): Promise<{ sent: number; remaining: number }> {
  if (flushChain) return flushChain;
  flushChain = (async () => {
    try {
      const queue = readAll();
      let sent = 0;
      for (const item of queue) {
        const ok = await apply(item);
        if (!ok) break;
        removePhoneOutbox(item.id);
        sent += 1;
      }
      return { sent, remaining: readAll().length };
    } finally {
      flushChain = null;
    }
  })();
  return flushChain;
}

const TASK_PATCH_KEYS: ReadonlyArray<Exclude<keyof PhoneOutboxTaskFieldsPatch, 'acceptanceCriteria'>> = [
  'description',
  'status',
  'priority',
  'urgency',
  'assignee',
  'projectId',
  'sprintId',
  'ipId',
  'assetId',
  'dependsOn',
  'dueAt',
  'scheduledStart',
  'scheduledEnd',
  'allDay',
  'isMilestone',
  'reminders',
  'reviewState',
  'taskType',
  'tags',
  'color',
];

function applyTaskFieldsPatch(
  base: Record<string, unknown>,
  patch: PhoneOutboxTaskFieldsPatch,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...base };
  for (const key of TASK_PATCH_KEYS) {
    if (patch[key] !== undefined) {
      next[key] = patch[key];
    }
  }
  return next;
}

/** Apply one outbox item through the phone bridge / preload API. */
export async function applyPhoneOutboxItem(item: PhoneOutboxItem): Promise<boolean> {
  const mmg = typeof window !== 'undefined' ? window.mmg : undefined;
  if (!mmg?.entities?.create || !mmg?.entities?.save || !mmg?.tasks?.transition) return false;
  try {
    if (item.kind === 'taskCreate') {
      const baseCreate: Record<string, unknown> = {
        title: item.payload.title,
        status: item.payload.status || 'inbox',
        priority: item.payload.priority || 'medium',
        urgency: item.payload.urgency || 'normal',
      };
      const record = applyTaskFieldsPatch(baseCreate, item.payload);
      // Omit null/empty optional keys on create so schema validation succeeds.
      for (const k of Object.keys(record)) {
        if (record[k] == null || record[k] === '') delete record[k];
      }
      const res = await mmg.entities.create(
        {
          entityType: 'task',
          record,
        },
        { idempotencyKey: item.id },
      ) as { ok?: boolean };
      return Boolean(res?.ok);
    }
    if (item.kind === 'calendarNote') {
      const res = await mmg.entities.create(
        {
          entityType: 'task',
          record: {
            title: item.payload.title,
            ...(item.payload.notes ? { description: item.payload.notes } : {}),
            status: 'inbox',
            priority: 'medium',
            urgency: 'normal',
            dueAt: item.payload.dueAt,
            tags: ['calendar-note'],
          },
        },
        { idempotencyKey: item.id },
      ) as { ok?: boolean };
      return Boolean(res?.ok);
    }
    if (item.kind === 'taskSave') {
      const got = await mmg.entities.get?.(item.payload.id).catch(() => null);
      const record = (
        got && typeof got === 'object' && 'record' in got
          ? (got as { record: Record<string, unknown> }).record
          : { title: item.payload.title }
      ) as Record<string, unknown>;
      const expectedRevision =
        item.payload.expectedRevision
        || (got && typeof got === 'object' && 'revision' in got && typeof (got as { revision?: unknown }).revision === 'string'
          ? (got as { revision: string }).revision
          : '');
      const nextRecord = applyTaskFieldsPatch(
        {
          ...record,
          title: item.payload.title,
        },
        item.payload,
      );
      if (item.payload.acceptanceCriteria !== undefined) {
        const baseAssignment =
          record.assignment && typeof record.assignment === 'object' && !Array.isArray(record.assignment)
            ? { ...(record.assignment as Record<string, unknown>) }
            : {};
        nextRecord.assignment = {
          ...baseAssignment,
          acceptanceCriteria: item.payload.acceptanceCriteria,
        };
      }
      const res = await mmg.entities.save(
        {
          id: item.payload.id,
          expectedRevision,
          record: pruneTaskRecord(nextRecord),
        },
        { idempotencyKey: item.id },
      ) as { ok?: boolean };
      return Boolean(res?.ok);
    }
    if (item.kind === 'taskTransition') {
      const res = await mmg.tasks.transition(
        item.payload.id,
        item.payload.to,
        { idempotencyKey: item.id },
      ) as { ok?: boolean } | null | undefined;
      if (res && typeof res === 'object' && 'ok' in res) return Boolean(res.ok);
      // Some builds return void/undefined on success.
      return res == null || res === undefined ? true : Boolean(res);
    }
    return false;
  } catch {
    return false;
  }
}

export async function flushPhoneOutboxToHome(): Promise<{ sent: number; remaining: number }> {
  return flushPhoneOutbox(applyPhoneOutboxItem);
}

/** Test helper — reset the in-process flush lock. */
export function resetPhoneOutboxFlushLock(): void {
  flushChain = null;
}
