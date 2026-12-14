import { describe, expect, it, vi } from 'vitest';
import { filterClaimedComposerAttachments } from './composerClaimedAttachments';
import { trackPendingPromise } from '../../lib/pendingPromiseSet';
import { sendWorkforceComposerMessageAfterPendingStaging } from './workforceComposerSendGuard';

describe('sendWorkforceComposerMessageAfterPendingStaging (AgentWorkbench)', () => {
  it('waits for in-flight staging, includes staged attachment ids in send, and leaves the tray empty', async () => {
    const pending = new Set<Promise<unknown>>();
    const attachmentsRef = { current: [] as Array<{ id: string }> };
    const draftRef = { current: 'Hello' };
    const modeRef = { current: 'agent' as const };
    const waitingToSendRef = { current: false };
    const sendingRef = { current: false };

    const waitingTransitions: boolean[] = [];
    const sendingTransitions: boolean[] = [];

    const setWaitingToSend = (value: boolean) => waitingTransitions.push(value);
    const setSending = (value: boolean) => sendingTransitions.push(value);

    const claimedIds = new Set<string>();
    const onSend = vi.fn<(ids: string[], mode: 'agent' | 'plan' | 'ask') => void>();
    const sendWithComposerClear = vi.fn(async (ids: string[], mode: 'agent' | 'plan' | 'ask') => {
      for (const id of ids) claimedIds.add(id);
      // Mirror AgentWorkbench: clear chips synchronously once ids are captured.
      attachmentsRef.current = [];
      onSend(ids, mode);
      return true;
    });

    let resolveStage!: () => void;
    const stage = new Promise<void>((resolve) => {
      resolveStage = () => {
        attachmentsRef.current = [{ id: 'att_1' }];
        resolve();
      };
    });
    trackPendingPromise(pending, stage);

    const inFlightSend = sendWorkforceComposerMessageAfterPendingStaging({
      pendingStagingPromises: pending,
      attachmentsRef,
      draftRef,
      modeRef,
      waitingToSendRef,
      setWaitingToSend,
      sendingRef,
      setSending,
      sendWithComposerClear: (ids, mode) => sendWithComposerClear(ids, mode),
    });

    // While staging is unresolved, send must not dispatch.
    await Promise.resolve();
    expect(sendWithComposerClear).not.toHaveBeenCalled();
    expect(waitingTransitions[0]).toBe(true);

    resolveStage();
    await inFlightSend;

    expect(sendWithComposerClear).toHaveBeenCalledTimes(1);
    expect(sendWithComposerClear).toHaveBeenCalledWith(['att_1'], 'agent');
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith(['att_1'], 'agent');
    expect(attachmentsRef.current).toEqual([]);
    expect(waitingTransitions).toEqual([true, false]);
    expect(sendingTransitions).toEqual([true, false]);

    // Late draft response includes the already-sent attachment id, but it must not resurrect.
    const lateDraft = [{ id: 'att_1', name: 'late.png', kind: 'image' }] as any[];
    const visible = filterClaimedComposerAttachments(lateDraft as any, claimedIds);
    expect(visible).toEqual([]);
  });
});

