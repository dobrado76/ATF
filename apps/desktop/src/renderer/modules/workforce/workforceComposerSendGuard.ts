import { awaitPendingPromises } from '../../lib/pendingPromiseSet';

export type WorkforceComposerMode = 'agent' | 'plan' | 'ask';

export async function sendWorkforceComposerMessageAfterPendingStaging(opts: {
  pendingStagingPromises: Set<Promise<unknown>>;
  attachmentsRef: { current: Array<{ id: string }> };
  draftRef: { current: string };
  modeRef: { current: WorkforceComposerMode };
  waitingToSendRef: { current: boolean };
  setWaitingToSend: (value: boolean) => void;
  sendingRef: { current: boolean };
  setSending: (value: boolean) => void;
  sendWithComposerClear: (attachmentIds: string[], mode: WorkforceComposerMode) => Promise<unknown>;
}): Promise<void> {
  if (opts.waitingToSendRef.current || opts.sendingRef.current) return;

  if (opts.pendingStagingPromises.size > 0) {
    opts.waitingToSendRef.current = true;
    opts.setWaitingToSend(true);
    try {
      await awaitPendingPromises(opts.pendingStagingPromises);
    } finally {
      opts.waitingToSendRef.current = false;
      opts.setWaitingToSend(false);
    }
  }

  const hasText = Boolean(opts.draftRef.current.trim());
  const ids = opts.attachmentsRef.current.map((item) => item.id);
  if (!hasText && ids.length === 0) return;

  opts.sendingRef.current = true;
  opts.setSending(true);
  try {
    await opts.sendWithComposerClear(ids, opts.modeRef.current);
  } finally {
    opts.sendingRef.current = false;
    opts.setSending(false);
  }
}

