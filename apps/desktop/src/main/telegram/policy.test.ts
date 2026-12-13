import { describe, expect, it } from 'vitest';
import {
  checkApprovalToken,
  consumePairingSecret,
  createPairingSecret,
  pollingAllowed,
  recoverRunningUpdates,
  redactTelegramSecret,
  rememberUpdate,
  splitTelegramText,
  toTelegramHtml,
} from './policy.js';

const NOW = Date.parse('2026-11-09T04:00:00.000Z');

describe('telegram policy', () => {
  it('redacts a bot token and a Telegram API url', () => {
    const token = '123456789:AAAabcdefghijklmnopqrstuvwxyz0123456789';
    const text = `fetch failed https://api.telegram.org/bot${token}/getUpdates`;
    const redacted = redactTelegramSecret(text, token);
    expect(redacted).not.toContain(token);
    expect(redacted).not.toContain('AAAabcdefghijklmnopqrstuvwxyz');
    expect(redacted).toContain('[redacted]');
  });

  it('treats a pairing secret as single-use and expired after ten minutes', () => {
    const created = createPairingSecret(NOW);
    const requester = { userId: 9, chatId: 7, label: 'Ada (9)' };
    const first = consumePairingSecret(created.record, created.secret, requester, NOW);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const again = consumePairingSecret(first.pairing, created.secret, requester, NOW);
    expect(again.ok).toBe(false);
    const expired = consumePairingSecret(created.record, created.secret, requester, NOW + 11 * 60 * 1000);
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.message).toMatch(/expired/);
  });

  it('rejects an approval that was used, expired, or sent by someone else', () => {
    const token = {
      code: 'abcd',
      taskId: 'task-1',
      libraryId: 'lib-1',
      userId: 9,
      chatId: 7,
      action: 'approve' as const,
      expiresAt: new Date(NOW + 60_000).toISOString(),
      used: false,
    };
    const owner = { userId: 9, chatId: 7 };
    const used = checkApprovalToken({ ...token, used: true }, owner, NOW);
    const stranger = checkApprovalToken(token, { userId: 10, chatId: 7 }, NOW);
    const expired = checkApprovalToken(token, owner, NOW + 120_000);
    const ok = checkApprovalToken(token, owner, NOW);
    expect(used.ok).toBe(false);
    expect(stranger.ok).toBe(false);
    expect(expired.ok).toBe(false);
    expect(ok.ok).toBe(true);
  });

  it('does not run a duplicate update and marks an interrupted run uncertain', () => {
    const first = rememberUpdate([], { updateId: 4, execution: 'queued' as const });
    const second = rememberUpdate(first.entries, { updateId: 4, execution: 'queued' as const });
    expect(second.duplicate).toBe(true);
    const recovered = recoverRunningUpdates([{ updateId: 4, execution: 'running' as const }, { updateId: 5, execution: 'done' as const }]);
    expect(recovered.uncertainIds).toEqual([4]);
    expect(recovered.entries[0]?.execution).toBe('uncertain');
    expect(recovered.entries[1]?.execution).toBe('done');
  });

  it('splits long replies and escapes HTML', () => {
    const parts = splitTelegramText('word '.repeat(2000));
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((part) => part.length <= 4000)).toBe(true);
    expect(toTelegramHtml('**bold** <script>')).toBe('<b>bold</b> &lt;script&gt;');
    expect(toTelegramHtml('# Commands\n\nUse **help**.')).toBe('<b>Commands</b>\n\nUse <b>help</b>.');
    expect(toTelegramHtml('| Command | Meaning |\n| --- | --- |\n| /help | Short list |')).toBe(
      '<pre>Command  Meaning   \n-------  ----------\n/help    Short list</pre>',
    );
    expect(toTelegramHtml('```\nconst x = 1;\n```')).toBe('<pre>const x = 1;</pre>');
    expect(toTelegramHtml('`**not bold**` and **bold**')).toBe('<code>**not bold**</code> and <b>bold</b>');
    expect(toTelegramHtml('- one item')).toBe('• one item');
  });

  it('allows polling only when this process enabled Telegram and saved a token', () => {
    expect(pollingAllowed({ enabled: false, tokenConfigured: true })).toBe(false);
    expect(pollingAllowed({ enabled: true, tokenConfigured: false })).toBe(false);
    expect(pollingAllowed({ enabled: true, tokenConfigured: true })).toBe(true);
  });
});
