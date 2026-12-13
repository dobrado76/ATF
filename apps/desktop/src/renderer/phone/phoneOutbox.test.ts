import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  clearPhoneOutbox,
  enqueuePhoneOutbox,
  flushPhoneOutbox,
  isPhoneEntityQueued,
  listPhoneOutbox,
  phoneOutboxQueuedCount,
  resetPhoneOutboxFlushLock,
} from './phoneOutbox';

function installLocalStorage(): void {
  if (typeof globalThis.localStorage !== 'undefined') return;
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return [...store.keys()][index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
}

describe('phoneOutbox', () => {
  beforeAll(() => {
    installLocalStorage();
  });

  beforeEach(() => {
    clearPhoneOutbox();
    resetPhoneOutboxFlushLock();
  });

  afterEach(() => {
    clearPhoneOutbox();
    resetPhoneOutboxFlushLock();
  });

  it('enqueues, lists, and flushes in order', async () => {
    enqueuePhoneOutbox({
      kind: 'taskCreate',
      payload: { title: 'one', localId: 'local_1' },
    });
    enqueuePhoneOutbox({
      kind: 'taskTransition',
      payload: { id: 'task_2', to: 'completed' },
    });
    expect(listPhoneOutbox()).toHaveLength(2);
    expect(phoneOutboxQueuedCount()).toBe(2);
    expect(isPhoneEntityQueued('local_1')).toBe(true);
    expect(isPhoneEntityQueued('task_2')).toBe(true);

    const sent: string[] = [];
    const result = await flushPhoneOutbox(async (item) => {
      sent.push(item.kind);
      return true;
    });
    expect(sent).toEqual(['taskCreate', 'taskTransition']);
    expect(result.sent).toBe(2);
    expect(result.remaining).toBe(0);
    expect(listPhoneOutbox()).toHaveLength(0);
  });

  it('stops flush on first failure', async () => {
    enqueuePhoneOutbox({
      kind: 'taskCreate',
      payload: { title: 'one', localId: 'local_1' },
    });
    enqueuePhoneOutbox({
      kind: 'calendarNote',
      payload: { title: 'note', dueAt: '2026-12-01', localId: 'local_2' },
    });
    const result = await flushPhoneOutbox(async (item) => item.kind === 'taskCreate');
    expect(result.sent).toBe(1);
    expect(result.remaining).toBe(1);
    expect(listPhoneOutbox()[0]?.kind).toBe('calendarNote');
  });

  it('upserts the same outbox id instead of duplicating', () => {
    enqueuePhoneOutbox({
      id: 'mut_1',
      kind: 'taskSave',
      payload: { id: 't1', title: 'hello' },
    });
    enqueuePhoneOutbox({
      id: 'mut_1',
      kind: 'taskSave',
      payload: { id: 't1', title: 'hello again' },
    });
    const listed = listPhoneOutbox('taskSave');
    expect(listed).toHaveLength(1);
    expect(listed[0]?.kind === 'taskSave' && listed[0].payload.title).toBe('hello again');
  });

  it('shares one in-flight flush so recover does not double-apply', async () => {
    enqueuePhoneOutbox({
      kind: 'taskCreate',
      payload: { title: 'once', localId: 'local_once' },
    });
    let concurrent = 0;
    let maxConcurrent = 0;
    let applies = 0;
    const apply = async () => {
      concurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      applies += 1;
      await new Promise((r) => setTimeout(r, 30));
      concurrent -= 1;
      return true;
    };
    const [a, b] = await Promise.all([flushPhoneOutbox(apply), flushPhoneOutbox(apply)]);
    expect(maxConcurrent).toBe(1);
    expect(applies).toBe(1);
    expect(a.sent).toBe(1);
    expect(b.sent).toBe(1);
    expect(listPhoneOutbox()).toHaveLength(0);
  });
});
