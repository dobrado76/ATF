import { describe, expect, it, vi } from 'vitest';
import { awaitPendingPromises, trackPendingPromise } from './pendingPromiseSet';

describe('pendingPromiseSet', () => {
  it('awaitPendingPromises waits for tracked promises to settle (without short-circuiting on rejection)', async () => {
    const pending = new Set<Promise<unknown>>();
    const calls: string[] = [];

    let resolveA!: () => void;
    const a = new Promise<void>((resolve) => {
      resolveA = () => {
        calls.push('a');
        resolve();
      };
    });
    const b = Promise.reject(new Error('boom'));

    trackPendingPromise(pending, a);
    trackPendingPromise(pending, b);

    const waiter = awaitPendingPromises(pending);
    await Promise.resolve();
    expect(calls).toEqual([]);
    expect(pending.size).toBeGreaterThan(0);

    resolveA();
    await waiter;

    expect(calls).toEqual(['a']);
    expect(pending.size).toBe(0);
  });

  it('can be used to guard a "send" that must include attachments staged asynchronously', async () => {
    const pending = new Set<Promise<unknown>>();
    const attachmentsRef = { current: [] as Array<{ id: string }> };
    const onSend = vi.fn<(ids: string[], mode?: 'agent' | 'plan' | 'ask') => void>();

    let resolveStage!: () => void;
    const stage = new Promise<void>((resolve) => {
      resolveStage = () => {
        attachmentsRef.current = [{ id: 'att_1' }];
        resolve();
      };
    });
    trackPendingPromise(pending, stage);

    const send = (async () => {
      await awaitPendingPromises(pending);
      const ids = attachmentsRef.current.map((a) => a.id);
      onSend(ids, 'agent');
      attachmentsRef.current = [];
    })();

    await Promise.resolve();
    expect(onSend).not.toHaveBeenCalled();

    resolveStage();
    await send;

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith(['att_1'], 'agent');
    expect(attachmentsRef.current).toEqual([]);
  });
});

