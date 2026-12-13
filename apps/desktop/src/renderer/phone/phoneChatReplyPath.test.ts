import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PHONE_CHAT_POLL_MS,
  PHONE_DEFAULT_INVOKE_TIMEOUT_MS,
  PHONE_REVIEW_TIMEOUT_MS,
  PHONE_SAY_TIMEOUT_MS,
  phoneChatSendFailureMessage,
  phoneCommandTimeoutMs,
  shouldClearPendingAfterHomeAccepted,
  shouldPreservePhoneThreadOnSnapshotFailure,
  shouldQueuePhoneChatAfterSendFailure,
  shouldRemovePhoneChatOutboxAfterSay,
  shouldShowOptimisticYouBubble,
  shouldShowThinkingStatus,
} from './phoneChatReplyPath';

describe('phone chat bubble + reply path', () => {
  it('keeps say invokes open long enough for a queued Cosner turn', () => {
    expect(phoneCommandTimeoutMs('say')).toBe(PHONE_SAY_TIMEOUT_MS);
    expect(PHONE_SAY_TIMEOUT_MS).toBeGreaterThanOrEqual(15 * 60 * 1000);
    expect(phoneCommandTimeoutMs('newConversation')).toBe(PHONE_DEFAULT_INVOKE_TIMEOUT_MS);
    expect(phoneCommandTimeoutMs(undefined)).toBe(PHONE_DEFAULT_INVOKE_TIMEOUT_MS);
  });

  it('keeps Approve / Discard / Suggest open long enough for merge and worktree cleanup', () => {
    expect(phoneCommandTimeoutMs('approveRun')).toBe(PHONE_REVIEW_TIMEOUT_MS);
    expect(phoneCommandTimeoutMs('discardRun')).toBe(PHONE_REVIEW_TIMEOUT_MS);
    expect(phoneCommandTimeoutMs('requestChanges')).toBe(PHONE_REVIEW_TIMEOUT_MS);
    expect(phoneCommandTimeoutMs('previewBranch')).toBe(PHONE_REVIEW_TIMEOUT_MS);
    expect(phoneCommandTimeoutMs('stopPreview')).toBe(PHONE_REVIEW_TIMEOUT_MS);
    expect(PHONE_REVIEW_TIMEOUT_MS).toBeGreaterThan(PHONE_DEFAULT_INVOKE_TIMEOUT_MS);
  });

  it('shows You + Thinking immediately, then drops the duplicate You once the instruction is logged', () => {
    const pending = 'Noted for tomorrow.';
    expect(shouldShowThinkingStatus(pending)).toBe(true);
    expect(shouldShowOptimisticYouBubble(pending, [])).toBe(true);
    expect(shouldShowOptimisticYouBubble(pending, [
      { category: 'instruction', title: pending },
    ])).toBe(false);
    expect(shouldShowThinkingStatus(pending)).toBe(true);
    expect(shouldShowThinkingStatus(undefined)).toBe(false);
    expect(shouldShowOptimisticYouBubble(undefined, [])).toBe(false);
  });

  it('send+accepted clears pending Thinking when poll / Desktop already has the instruction', () => {
    const pending = 'Noted for tomorrow.';
    expect(shouldClearPendingAfterHomeAccepted(pending, [])).toBe(false);
    expect(shouldClearPendingAfterHomeAccepted(pending, [
      { category: 'instruction', title: pending },
    ])).toBe(true);
    expect(shouldClearPendingAfterHomeAccepted(`Queued: ${pending}`, [
      { category: 'instruction', title: pending },
    ])).toBe(false);
    expect(shouldClearPendingAfterHomeAccepted(undefined, [
      { category: 'instruction', title: pending },
    ])).toBe(false);

    const conversationPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'PhoneConversation.tsx');
    const source = readFileSync(conversationPath, 'utf8');
    expect(source).toMatch(/shouldClearPendingAfterHomeAccepted/);
    expect(source).toMatch(/setPending\(''\)/);
  });

  it('polls often enough that a queued instruction is visible within about two seconds', () => {
    expect(PHONE_CHAT_POLL_MS).toBe(2000);
  });

  it('warns on abort without claiming the draft resurrected', () => {
    const aborted = new Error('The operation was aborted.');
    aborted.name = 'AbortError';
    const copy = phoneChatSendFailureMessage(aborted);
    expect(copy).toMatch(/did not finish in time/i);
    expect(copy).toMatch(/leave the box empty|send again/i);
    expect(copy).not.toMatch(/draft is back/i);
    expect(phoneChatSendFailureMessage(new Error('The home library refused this connection. Check the pairing token.')))
      .toBe('The home library refused this connection. Check the pairing token.');
    expect(phoneChatSendFailureMessage('nope')).toMatch(/did not accept/i);
  });

  it('forces phone chat bubbles to paint (Safari content-visibility override)', () => {
    const cssPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../styles/app.css');
    const css = readFileSync(cssPath, 'utf8');
    expect(css).toMatch(/\.phone-chat-body\s+\.workforce-bubble\s*\{[^}]*content-visibility:\s*visible/s);
  });

  it('persists the instruction, clears the draft, then waits on the serial Cosner turn', () => {
    const servicePath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../main/workforce/workforceService.ts',
    );
    const source = readFileSync(servicePath, 'utf8');
    const converse = source.slice(source.indexOf('async converse('), source.indexOf('async dispatch('));
    const persistAt = converse.indexOf('persist(before, loaded.snapshot');
    const broadcastAt = converse.indexOf('broadcast()');
    const clearAt = converse.indexOf('chatAttachmentService.clearDraft(');
    const serialAt = converse.indexOf('await serialCto(');
    expect(persistAt).toBeGreaterThan(-1);
    expect(broadcastAt).toBeGreaterThan(persistAt);
    expect(clearAt).toBeGreaterThan(broadcastAt);
    expect(serialAt).toBeGreaterThan(clearAt);
  });

  it('shows an optimistic bubble before awaiting say, and polls while the turn (or queue) runs', () => {
    const conversationPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'PhoneConversation.tsx');
    const source = readFileSync(conversationPath, 'utf8');
    const send = source.slice(source.indexOf('const send = async'), source.indexOf('const handleNewConversation'));
    expect(send.indexOf('setPending(messageText)')).toBeGreaterThan(-1);
    expect(send.indexOf('setPending(messageText)')).toBeLessThan(send.indexOf('workforce.command'));
    expect(send.indexOf("setDraft('')")).toBeGreaterThan(-1);
    expect(send.indexOf("setDraft('')")).toBeLessThan(send.indexOf('workforce.command'));
    // Durable outbox before composer clear — screen-off must not void the prompt.
    expect(send.indexOf('enqueuePhoneChatOutbox')).toBeGreaterThan(-1);
    expect(send.indexOf('enqueuePhoneChatOutbox')).toBeLessThan(send.indexOf("setDraft('')"));
    expect(send).toMatch(/refreshThread\(\)/);
    expect(send).toMatch(/setInterval\(refreshThread,\s*PHONE_CHAT_POLL_MS\)/);
    expect(send).toMatch(/phoneChatSendFailureMessage/);
    expect(send).toMatch(/load\(\{\s*preserveThread:\s*true\s*\}\)/);
    expect(send).toMatch(/shouldRemovePhoneChatOutboxAfterSay|restoreDraftFromServer/);
  });

  it('workbench skips stale draft hydration after Send and reloads chips on throw', () => {
    const workbenchPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../modules/workforce/AgentWorkbench.tsx',
    );
    const source = readFileSync(workbenchPath, 'utf8');
    expect(source).toMatch(/shouldApplyComposerHydration\(hydrationEpoch,\s*draftEpochRef\.current\)/);
    expect(source).toMatch(/sendWithComposerClear[\s\S]*?\.catch\(async/);
    expect(source).toMatch(/draftEpochRef\.current \+= 1/);
  });

  it('getDraft does not rewrite an existing draft store (no stale clearDraft clobber)', () => {
    const servicePath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../main/workforce/chatAttachmentService.ts',
    );
    const source = readFileSync(servicePath, 'utf8');
    const getDraft = source.slice(source.indexOf('getDraft(input:'), source.indexOf('updatePrompt(input:'));
    expect(getDraft).toMatch(/prepareDraftForGet/);
    expect(getDraft).toMatch(/if \(prepared\.created\) writeStore/);
    expect(getDraft).not.toMatch(/ensureDraft\(/);
  });

  it('does not tear down the chat thread when a mid-turn snapshot fails', () => {
    expect(shouldPreservePhoneThreadOnSnapshotFailure(true)).toBe(true);
    expect(shouldPreservePhoneThreadOnSnapshotFailure(false)).toBe(false);
  });

  it('does not outbox-queue when home already cleared the draft after a timeout', () => {
    expect(shouldQueuePhoneChatAfterSendFailure(null)).toBe(true);
    expect(shouldQueuePhoneChatAfterSendFailure({ ok: false })).toBe(true);
    expect(shouldQueuePhoneChatAfterSendFailure({ ok: true, prompt: 'still here' })).toBe(true);
    expect(shouldQueuePhoneChatAfterSendFailure({ ok: true, prompt: '' })).toBe(false);
    expect(shouldQueuePhoneChatAfterSendFailure({ ok: true })).toBe(false);
  });

  it('passes a stable clientRequestId on say and outbox flush', () => {
    const conversationPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'PhoneConversation.tsx');
    const source = readFileSync(conversationPath, 'utf8');
    expect(source).toMatch(/newPhoneChatOutboxId\(\)/);
    expect(source).toMatch(/enqueuePhoneChatOutbox/);
    expect(source).toMatch(/removePhoneChatOutbox/);
    expect(source).toMatch(/clientRequestId/);
    expect(source).not.toMatch(/shouldQueuePhoneChatAfterSendFailure/);
    expect(source).toMatch(/clientRequestId:\s*item\.id/);
    expect(source).toMatch(/clientRequestId:\s*queued\.id|const clientRequestId = queued\.id/);
    // Reopen / visibility / home-ok all flush pending durable sends.
    expect(source).toMatch(/visibilitychange/);
    expect(source).toMatch(/flushOutbox/);
  });

  it('resumes incomplete clientRequestId turns instead of dropping Softeng handoff', () => {
    const servicePath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../main/workforce/workforceService.ts',
    );
    const source = readFileSync(servicePath, 'utf8');
    const converse = source.slice(source.indexOf('async converse('), source.indexOf('async dispatch('));
    expect(converse).toMatch(/findInstructionByClientRequestId/);
    expect(converse).toMatch(/finishOrResumeIncompleteConverse/);
    expect(converse.indexOf('findInstructionByClientRequestId')).toBeLessThan(
      converse.indexOf('persist(before, loaded.snapshot'),
    );
    // converse must not wipe pending on throw (owed Softeng fences).
    expect(converse).not.toMatch(/finally\s*\{\s*clearPendingCtoTurn/);
    // say fallback must not ACK incomplete instructions (Phone would clear outbox).
    const sayAt = source.indexOf("action === 'say'");
    expect(sayAt).toBeGreaterThan(-1);
    const sayBlock = source.slice(sayAt, sayAt + 2200);
    expect(sayBlock).toMatch(/findInstructionByClientRequestId/);
    expect(sayBlock).toMatch(/ownerInstructionTurnSettled/);
    expect(sayBlock).toMatch(/has not finished yet/);
  });

  it('keeps the durable outbox until home settles Cosner (not merely records the instruction)', () => {
    expect(shouldRemovePhoneChatOutboxAfterSay({ ok: true, message: 'Already recorded.' })).toBe(true);
    expect(shouldRemovePhoneChatOutboxAfterSay({ ok: true, message: 'Cosner replied and handed 1 assignment(s) to Softeng.' })).toBe(true);
    expect(shouldRemovePhoneChatOutboxAfterSay({
      ok: false,
      message: 'Your message is recorded, but Cosner has not finished yet. Keep Chat open.',
    })).toBe(false);
    expect(shouldRemovePhoneChatOutboxAfterSay({ ok: false, message: 'network error' })).toBe(false);
    expect(shouldRemovePhoneChatOutboxAfterSay({ ok: false, message: 'Write a message or attach a file first.' })).toBe(true);

    const conversationPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'PhoneConversation.tsx');
    const source = readFileSync(conversationPath, 'utf8');
    expect(source).toMatch(/shouldRemovePhoneChatOutboxAfterSay/);
    expect(source).toMatch(/restoreDraftFromServer/);
  });

  it('does not wipe newly typed text when a phone reply completes or fails', () => {
    const conversationPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'PhoneConversation.tsx');
    const source = readFileSync(conversationPath, 'utf8');
    const send = source.slice(source.indexOf('const send = async'), source.indexOf('const handleNewConversation'));
    const commandAt = send.indexOf('workforce.command');
    expect(send.slice(0, commandAt)).toContain("setDraft('')");
    expect(send.slice(commandAt)).not.toContain("setDraft('')");
    const handleUnreachable = send.slice(send.indexOf('const handleUnreachable'), commandAt);
    expect(handleUnreachable).not.toContain("setDraft('')");

    const restore = source.slice(
      source.indexOf('const restoreDraftFromServer = async'),
      source.indexOf('const send = async'),
    );
    expect(restore).not.toMatch(/setDraft\((?!\(current\))/);
    // Persist happens at send start (before clear); unreachable MUST keep the durable row
    // and never delete it on a transport failure.
    expect(send.indexOf('enqueuePhoneChatOutbox')).toBeLessThan(send.indexOf('const handleUnreachable'));
    expect(handleUnreachable).not.toContain('removePhoneChatOutbox');
    expect(handleUnreachable).toMatch(/Saved locally/);
  });
});
