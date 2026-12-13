import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearPhoneJarvisOutbox,
  enqueuePhoneJarvisOutbox,
  flushPhoneJarvisOutbox,
  listPhoneJarvisOutbox,
  removePhoneJarvisOutbox,
  resetPhoneJarvisOutboxFlushLock,
} from './phoneJarvisOutbox';
import { flushAllPhonePromptOutboxes } from './phoneGlobalOutbox';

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

describe('phoneJarvisOutbox', () => {
  beforeAll(() => {
    installLocalStorage();
  });

  beforeEach(() => {
    clearPhoneJarvisOutbox();
    resetPhoneJarvisOutboxFlushLock();
    localStorage.clear();
  });

  afterEach(() => {
    clearPhoneJarvisOutbox();
    resetPhoneJarvisOutboxFlushLock();
  });

  it('enqueues and lists by thread', () => {
    const a = enqueuePhoneJarvisOutbox({ threadId: 't1', text: 'hello', mode: 'ask' });
    enqueuePhoneJarvisOutbox({ threadId: 't2', text: 'other', mode: 'agent' });
    expect(listPhoneJarvisOutbox('t1').map((row) => row.id)).toEqual([a.id]);
    expect(listPhoneJarvisOutbox()).toHaveLength(2);
  });

  it('coalesces recent duplicate text on the same thread', () => {
    const first = enqueuePhoneJarvisOutbox({ threadId: 't1', text: 'same', mode: 'ask' });
    const second = enqueuePhoneJarvisOutbox({ threadId: 't1', text: 'same', mode: 'ask' });
    expect(second.id).toBe(first.id);
    expect(listPhoneJarvisOutbox()).toHaveLength(1);
  });

  it('flushes in order and stops on first failure', async () => {
    enqueuePhoneJarvisOutbox({ id: 'a', threadId: 't1', text: 'one', mode: 'ask' });
    enqueuePhoneJarvisOutbox({ id: 'b', threadId: 't1', text: 'two', mode: 'agent' });
    const send = vi.fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const result = await flushPhoneJarvisOutbox(send);
    expect(result).toEqual({ sent: 1, remaining: 1 });
    expect(listPhoneJarvisOutbox().map((row) => row.id)).toEqual(['b']);
    removePhoneJarvisOutbox('b');
    expect(listPhoneJarvisOutbox()).toHaveLength(0);
  });

  it('defaults mode to ask', () => {
    const item = enqueuePhoneJarvisOutbox({ text: 'ping' });
    expect(item.mode).toBe('ask');
    expect(item.persisted).toBe(true);
  });

  it('forwards queued Jarvis attachments through flushAllPhonePromptOutboxes', async () => {
    const attachments = [
      {
        name: 'shot.png',
        mimeType: 'image/png',
        kind: 'image' as const,
        sizeBytes: 64,
        dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      },
      {
        name: 'notes.md',
        mimeType: 'text/markdown',
        kind: 'text' as const,
        sizeBytes: 12,
        textContent: '# Hello\n',
      },
    ];
    const queued = enqueuePhoneJarvisOutbox({
      id: 'jarvis_att_1',
      threadId: 't1',
      text: 'Inspect these',
      mode: 'agent',
      attachments,
    });
    expect(queued.persisted).toBe(true);

    const jarvisSend = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('window', {
      mmg: { jarvis: { send: jarvisSend } },
      location: { hash: '#/phone/jarvis' },
      dispatchEvent: vi.fn(),
    });
    try {
      const res = await flushAllPhonePromptOutboxes();
      expect(res).toEqual({ chatSent: 0, jarvisSent: 1, remaining: 0 });
      expect(jarvisSend).toHaveBeenCalledTimes(1);
      expect(jarvisSend).toHaveBeenCalledWith({
        threadId: 't1',
        text: 'Inspect these',
        mode: 'agent',
        clientRequestId: 'jarvis_att_1',
        attachments,
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reports persisted: false when localStorage throws QuotaExceededError', () => {
    const origSetItem = localStorage.setItem;
    localStorage.setItem = () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    };
    try {
      const item = enqueuePhoneJarvisOutbox({
        threadId: 't1',
        text: 'Large image',
        mode: 'agent',
        attachments: [
          {
            name: 'big.jpg',
            mimeType: 'image/jpeg',
            kind: 'image',
            sizeBytes: 2_000_000,
            dataUrl: 'data:image/jpeg;base64,AAAA',
          },
        ],
      });
      expect(item.persisted).toBe(false);
    } finally {
      localStorage.setItem = origSetItem;
    }
  });
});
