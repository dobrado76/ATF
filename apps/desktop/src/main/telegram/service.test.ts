import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { telegramApi } from './client.js';
import { createTelegramController, type TelegramCtoPort } from './service.js';
import { emptyTelegramState, fileTelegramStore, memoryTelegramStore, type TelegramStore } from './store.js';

const NOW = Date.parse('2026-11-09T04:00:00.000Z');
const TOKEN = '123456789:AAAabcdefghijklmnopqrstuvwxyz0123456789';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

type Sent = { text: string; markup?: unknown };

function harness(store: TelegramStore = memoryTelegramStore()) {
  const says: Array<{ libraryId: string; conversationId: string; text: string }> = [];
  const approved: string[] = [];
  const pushes: Array<{ includeUncommitted?: boolean; commitMessage?: string }> = [];
  let reboots = 0;
  const sent: Sent[] = [];
  const sleeps: number[] = [];
  let now = NOW;
  let updates: unknown[] = [];
  let updateResponse: { ok: boolean; body: unknown } = { ok: true, body: [] };
  let sayImpl: TelegramCtoPort['say'] = async (input) => {
    says.push(input);
    return { ok: true, message: 'CTO reply **done**' };
  };
  const cto: TelegramCtoPort = {
    libraries: () => [
      { id: 'lib-1', name: 'Field', root: 'D:/Field' },
      { id: 'lib-2', name: 'Other', root: 'D:/Other' },
    ],
    conversations: (libraryId) => (libraryId === 'lib-1'
      ? [{ id: 'conv-1', title: 'Desk', updatedAt: '' }]
      : [{ id: 'conv-2', title: 'Other desk', updatedAt: '' }]),
    createConversation: () => ({ ok: true, id: 'conv-new', title: 'Telegram' }),
    say: (input) => sayImpl(input),
    cancel: () => ({ ok: true, message: 'Nothing is running in this conversation.' }),
    status: ({ libraryId, conversationId }) => ({
      libraryName: libraryId === 'lib-1' ? 'Field' : libraryId === 'lib-2' ? 'Other' : null,
      conversationTitle: conversationId === 'conv-1' ? 'Desk' : conversationId === 'conv-new' ? 'Telegram' : null,
      active: false,
    }),
    approve: async ({ taskId }) => {
      approved.push(`approve:${taskId}`);
      return { ok: true, message: 'Approved.' };
    },
    discard: async ({ taskId }) => {
      approved.push(`discard:${taskId}`);
      return { ok: true, message: 'Discarded.' };
    },
    rebootBcc: async () => {
      reboots += 1;
      return { ok: true, message: 'Rebooting home Business Control Centre now.' };
    },
    pushMain: async (input) => {
      pushes.push(input ?? {});
      return { ok: true, message: input?.commitMessage ? `Committed and pushed: ${input.commitMessage}` : 'Pushed main.' };
    },
    pendingReviews: () => [{ taskId: 'task-9', title: 'Fix phone boot', branch: 'wf/fix-phone-boot' }],
  };
  const controller = createTelegramController({
    store,
    cto,
    now: () => now,
    encrypt: (value) => Buffer.from(value, 'utf8').toString('base64'),
    decrypt: (value) => Buffer.from(value, 'base64').toString('utf8'),
    sleep: (ms) => new Promise((resolve) => {
      sleeps.push(ms);
      setTimeout(resolve, 0);
    }),
    fetchImpl: async (url, init) => {
      const href = String(url);
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (href.includes('/getMe')) return json({ ok: true, result: { id: 42, username: 'mmg_bot', is_bot: true } });
      if (href.includes('/deleteWebhook')) {
        expect(body.drop_pending_updates).toBe(false);
        return json({ ok: true, result: true });
      }
      if (href.includes('/sendMessage')) {
        sent.push({ text: String(body.text), markup: body.reply_markup });
        return json({ ok: true, result: { message_id: sent.length } });
      }
      if (href.includes('/answerCallbackQuery')) return json({ ok: true, result: true });
      if (href.includes('/getUpdates')) {
        if (!updateResponse.ok) {
          const code = (updateResponse.body as { error_code?: number }).error_code ?? 500;
          return json(updateResponse.body, code);
        }
        const batch = updates;
        updates = [];
        return json({ ok: true, result: batch });
      }
      return json({ ok: false, description: 'unexpected method' });
    },
  });
  return {
    get reboots() { return reboots; },
    pushes,
    controller,
    says,
    approved,
    sent,
    sleeps,
    store,
    setNow: (value: number) => {
      now = value;
    },
    setSay: (impl: TelegramCtoPort['say']) => {
      sayImpl = impl;
    },
    setUpdates: (batch: unknown[]) => {
      updates = batch;
    },
    setUpdateResponse: (next: { ok: boolean; body: unknown }) => {
      updateResponse = next;
    },
  };
}

function privateMessage(updateId: number, text: string, date = Math.floor(NOW / 1000), userId = 9) {
  return {
    update_id: updateId,
    message: {
      text,
      date,
      chat: { id: 7, type: 'private' },
      from: { id: userId, first_name: 'Ada', username: 'ada' },
    },
  };
}

async function pair(h: ReturnType<typeof harness>, startId = 50) {
  const saved = await h.controller.setToken(TOKEN);
  expect(saved.ok).toBe(true);
  const tested = await h.controller.test();
  expect(tested.message).toContain('@mmg_bot');
  const begun = h.controller.beginPairing();
  const secret = new URL(begun.link ?? 'https://t.me/mmg_bot').searchParams.get('start');
  expect(secret).toBeTruthy();
  expect(JSON.stringify(h.store.load())).not.toContain(secret);
  await h.controller.handleUpdate(privateMessage(startId, `/start ${secret}`));
  expect(h.says).toEqual([]);
  expect(h.sent.at(-1)?.text).toMatch(/confirm this account/);
  expect(h.controller.status().pairing?.pending?.userId).toBe(9);
  const confirmed = h.controller.confirmPairing();
  expect(confirmed.ok).toBe(true);
  h.controller.setDefaults({ libraryId: 'lib-1', conversationId: 'conv-1' });
}

describe('telegram service', () => {
  const temps: string[] = [];
  afterEach(() => {
    for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('never calls the CTO for an unpaired sender, a group, or a stranger', async () => {
    const h = harness();
    await h.controller.setToken(TOKEN);
    await h.controller.test();
    await h.controller.handleUpdate(privateMessage(1, 'show the library'));
    await h.controller.handleUpdate({
      update_id: 2,
      message: { text: 'hello', date: Math.floor(NOW / 1000), chat: { id: 8, type: 'group' }, from: { id: 9, first_name: 'Ada' } },
    });
    expect(h.says).toEqual([]);
    expect(h.sent.map((item) => item.text).join('\n')).toMatch(/not paired/);
    expect(h.sent.map((item) => item.text).join('\n')).toMatch(/private chat/);
    expect(h.sent.map((item) => item.text).join('\n')).not.toMatch(/Field/);

    await pair(h);
    await h.controller.handleUpdate(privateMessage(3, 'hello from someone else', Math.floor(NOW / 1000), 99));
    expect(h.says).toEqual([]);
    expect(h.sent.at(-1)?.text).toMatch(/different account/);
  });

  it('rejects an expired, reused, or revoked pairing before any CTO call', async () => {
    const h = harness();
    await h.controller.setToken(TOKEN);
    await h.controller.test();
    const begun = h.controller.beginPairing();
    const secret = new URL(begun.link ?? '').searchParams.get('start') ?? '';
    h.setNow(NOW + 11 * 60 * 1000);
    await h.controller.handleUpdate(privateMessage(1, `/start ${secret}`, Math.floor((NOW + 11 * 60 * 1000) / 1000)));
    expect(h.controller.status().owner).toBeNull();
    expect(h.sent.at(-1)?.text).toMatch(/expired/);

    h.setNow(NOW);
    const fresh = h.controller.beginPairing();
    const next = new URL(fresh.link ?? '').searchParams.get('start') ?? '';
    await h.controller.handleUpdate(privateMessage(2, `/start ${next}`));
    await h.controller.handleUpdate(privateMessage(3, `/start ${next}`));
    expect(h.sent.at(-1)?.text).toMatch(/already used/);
    expect(h.controller.confirmPairing().ok).toBe(true);
    h.controller.revoke();
    await h.controller.handleUpdate(privateMessage(4, 'continue the work'));
    expect(h.says).toEqual([]);
    expect(h.sent.at(-1)?.text).toMatch(/not paired/);
  });

  it('pins a message to the library chosen at submission and ignores a later switch', async () => {
    const h = harness();
    await pair(h);
    let release: (value: { ok: true; message: string }) => void = () => undefined;
    h.setSay((input) => new Promise((resolve) => {
      h.says.push(input);
      release = resolve;
    }));
    const pending = h.controller.handleUpdate(privateMessage(2, 'write the notes'));
    await viWait(() => h.says.length === 1);
    h.controller.setDefaults({ libraryId: 'lib-2', conversationId: 'conv-2' });
    release({ ok: true, message: 'CTO reply' });
    await pending;
    expect(h.says[0]).toMatchObject({ libraryId: 'lib-1', conversationId: 'conv-1', text: 'write the notes' });
    expect(h.controller.status().defaultLibraryId).toBe('lib-2');
  });

  it('holds a stale instruction and runs it only after a local release', async () => {
    const h = harness();
    await pair(h);
    const old = Math.floor((NOW - 31 * 60 * 1000) / 1000);
    await h.controller.handleUpdate(privateMessage(2, 'change the schema', old));
    expect(h.says).toEqual([]);
    expect(h.controller.status().held).toHaveLength(1);
    expect(h.store.load().updates[1]?.telegramDate).toBe(new Date(old * 1000).toISOString());
    const released = await h.controller.releaseHeld(2);
    expect(released.ok).toBe(true);
    expect(h.says.map((item) => item.text)).toEqual(['change the schema']);
  });

  it('executes one update once and leaves a crashed turn uncertain', async () => {
    const h = harness();
    await pair(h);
    h.setSay(async (input) => {
      h.says.push(input);
      throw new Error('agent stopped');
    });
    await h.controller.handleUpdate(privateMessage(2, 'do the risky thing'));
    expect(h.store.load().offset).toBe(3);
    expect(h.store.load().updates.find((item) => item.updateId === 2)?.execution).toBe('uncertain');
    await h.controller.handleUpdate(privateMessage(2, 'do the risky thing'));
    expect(h.says).toHaveLength(1);
    expect(h.sent.at(-1)?.text).toMatch(/not run again/);
  });

  it('does not rerun a turn that was in progress when polling resumes', async () => {
    const store = memoryTelegramStore({
      enabled: true,
      tokenEnc: Buffer.from(TOKEN, 'utf8').toString('base64'),
      bot: { id: 42, username: 'mmg_bot' },
      owner: { userId: 9, chatId: 7, label: 'Ada @ada (9)' },
      defaultLibraryId: 'lib-1',
      defaultConversationId: 'conv-1',
      updates: [{
        updateId: 5,
        receivedAt: new Date(NOW).toISOString(),
        telegramDate: new Date(NOW).toISOString(),
        summary: 'do the thing',
        text: 'do the thing',
        libraryId: 'lib-1',
        conversationId: 'conv-1',
        execution: 'running',
        delivery: 'none',
        chatId: 7,
      }],
    });
    const h = harness(store);
    h.controller.start();
    await viWait(() => store.load().statusMessage.includes('was not run again'));
    expect(h.says).toEqual([]);
    expect(store.load().updates[0]?.execution).toBe('uncertain');
    expect(h.controller.status().uncertain).toHaveLength(1);
    h.controller.stop();
  });

  it('backs off when Telegram reports another poller and honours retry_after', async () => {
    const store = memoryTelegramStore({ enabled: true, tokenEnc: Buffer.from(TOKEN, 'utf8').toString('base64'), bot: { id: 42, username: 'mmg_bot' } });
    const h = harness(store);
    h.setUpdateResponse({
      ok: false,
      body: { ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 3 } },
    });
    h.controller.start();
    await viWait(() => h.sleeps.length > 0);
    h.controller.stop();
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(h.sleeps[0]).toBe(3000);
    expect(h.says).toEqual([]);
    h.setUpdateResponse({
      ok: false,
      body: { ok: false, error_code: 409, description: 'Conflict: terminated by other getUpdates request' },
    });
    h.controller.start();
    await viWait(() => h.store.load().statusMessage.includes('Another connection'));
    expect(h.store.load().polling).toBe('conflict');
    h.controller.stop();
  });

  it('binds an approval button to one task and refuses a second press', async () => {
    const h = harness();
    await pair(h);
    h.controller.setNotifications({ approvals: true });
    await h.controller.notify({
      kind: 'approval',
      libraryRoot: 'D:/Field',
      taskId: 'task-1',
      conversationId: 'conv-1',
      title: 'Review',
      summary: 'Checks pass.',
    });
    const markup = h.sent.at(-1)?.markup as { inline_keyboard: Array<Array<{ callback_data: string }>> };
    const approve = markup.inline_keyboard[0]?.[0]?.callback_data ?? '';
    const discard = markup.inline_keyboard[0]?.[1]?.callback_data ?? '';
    const callback = (updateId: number, data: string, userId = 9, date = Math.floor(NOW / 1000)) => ({
      update_id: updateId,
      callback_query: {
        id: `cb-${updateId}`,
        data,
        date,
        chat: { id: 7, type: 'private' },
        from: { id: userId, first_name: 'Ada' },
        message: { chat: { id: 7, type: 'private' }, date },
      },
    });
    await h.controller.handleUpdate(callback(10, approve));
    await h.controller.handleUpdate(callback(11, approve));
    expect(h.approved).toEqual(['approve:task-1']);
    expect(h.sent.at(-1)?.text).toMatch(/already used/);

    h.setNow(NOW + 13 * 60 * 60 * 1000);
    await h.controller.handleUpdate(callback(12, discard, 9, Math.floor((NOW + 13 * 60 * 60 * 1000) / 1000)));
    expect(h.approved).toEqual(['approve:task-1']);
    expect(h.sent.at(-1)?.text).toMatch(/expired|too old|old update/);
  });

  it('answers /help, /status and /cancel without sending the transcript', async () => {
    const h = harness();
    await pair(h);
    await h.controller.handleUpdate(privateMessage(2, '/help'));
    await h.controller.handleUpdate(privateMessage(3, '/status'));
    await h.controller.handleUpdate(privateMessage(4, '/cancel'));
    const texts = h.sent.map((item) => item.text).join('\n');
    expect(texts).toMatch(/\/libraries/);
    expect(texts).toMatch(/Library: Field/);
    expect(texts).toMatch(/Nothing is running/);
    expect(texts).not.toMatch(/The owner says/);
    expect(h.says).toEqual([]);
  });

  it('delivers the full CTO reply text, not only a short status line', async () => {
    const h = harness();
    await pair(h);
    const body = 'Two open assignments, both on Knorator · Wiki Manager, both accepted and idle.';
    h.setSay(async (input) => {
      h.says.push(input);
      return { ok: true, message: body };
    });
    await h.controller.handleUpdate(privateMessage(2, 'List opened tasks'));
    expect(h.says).toHaveLength(1);
    expect(h.sent.map((item) => item.text).join('\n')).toContain('Working on that');
    expect(h.sent.map((item) => item.text).join('\n')).toContain(body);
    expect(h.sent.map((item) => item.text).join('\n')).not.toMatch(/CTO replied\.?$/m);
  });

  it('splits a long CTO reply and tells the sender about an unsupported attachment', async () => {
    const h = harness();
    await pair(h);
    h.setSay(async (input) => {
      h.says.push(input);
      return { ok: true, message: 'a'.repeat(9000) };
    });
    await h.controller.handleUpdate(privateMessage(2, 'write a long note'));
    const replies = h.sent.filter((item) => item.text.length > 100);
    expect(replies.length).toBeGreaterThan(1);
    expect(replies.every((item) => item.text.length <= 4000)).toBe(true);
    await h.controller.handleUpdate({
      update_id: 3,
      message: { date: Math.floor(NOW / 1000), chat: { id: 7, type: 'private' }, from: { id: 9, first_name: 'Ada' }, attachment: true },
    });
    expect(h.sent.at(-1)?.text).toMatch(/Photos, files, and voice notes/);
    expect(h.says).toHaveLength(1);
  });

  it('keeps the bot token out of the saved file and out of status', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-telegram-'));
    temps.push(dir);
    const file = path.join(dir, 'telegram.json');
    const store = fileTelegramStore(file);
    const h = harness(store);
    await h.controller.setToken(TOKEN);
    const raw = fs.readFileSync(file, 'utf8');
    expect(raw).not.toContain(TOKEN);
    expect(raw).toContain(Buffer.from(TOKEN, 'utf8').toString('base64'));
    expect(JSON.stringify(h.controller.status())).not.toContain(TOKEN);
    store.save({ ...emptyTelegramState(), tokenEnc: 'kept', token: TOKEN } as never);
    expect(fs.readFileSync(file, 'utf8')).not.toContain(TOKEN);
  });

  it('redacts a network error that includes the request URL', async () => {
    const result = await telegramApi(TOKEN, 'getMe', {}, async () => {
      throw new Error(`connect ECONNRESET https://api.telegram.org/bot${TOKEN}/getMe`);
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).not.toContain(TOKEN);
      expect(result.error).toContain('[redacted]');
    }
  });

  it('coalesces multi-chunk Telegram prompts into a single CTO turn before processing', async () => {
    const h = harness();
    await pair(h);
    h.controller.setEnabled(true);
    const ts = Math.floor(NOW / 1000);
    h.setUpdates([
      privateMessage(101, 'Part 1: Architecture requirements.', ts),
      privateMessage(102, 'Part 2: Security & privacy clauses.', ts),
      privateMessage(103, 'Part 3: Acceptance tests.', ts + 1),
    ]);
    h.controller.start();
    await viWait(() => h.says.length === 1);
    h.controller.stop();
    expect(h.says).toHaveLength(1);
    expect(h.says[0]!.text).toBe(
      'Part 1: Architecture requirements.\nPart 2: Security & privacy clauses.\nPart 3: Acceptance tests.',
    );
    expect(h.controller.status().held).toHaveLength(0);
    expect(h.store.load().offset).toBe(104);
  });

  it('dismisses individual held messages and clears all held messages without running them', async () => {
    const h = harness();
    await pair(h);
    const old = Math.floor((NOW - 45 * 60 * 1000) / 1000);
    await h.controller.handleUpdate(privateMessage(201, 'old chunk 1', old));
    await h.controller.handleUpdate(privateMessage(202, 'old chunk 2', old));
    await h.controller.handleUpdate(privateMessage(203, 'old chunk 3', old));
    expect(h.controller.status().held).toHaveLength(3);

    const dismissed = h.controller.dismissHeld(202);
    expect(dismissed.ok).toBe(true);
    expect(dismissed.status.held.map((item) => item.updateId)).toEqual([201, 203]);

    const cleared = h.controller.clearHeld();
    expect(cleared.ok).toBe(true);
    expect(cleared.cleared).toBe(2);
    expect(cleared.status.held).toHaveLength(0);
    expect(h.says).toHaveLength(0);
  });

  it('handles owner emergency commands /reboot, /push, and /reviews over Telegram', async () => {
    const h = harness();
    await pair(h);
    const ts = Math.floor(NOW / 1000);

    await h.controller.handleUpdate(privateMessage(301, '/reboot', ts));
    expect(h.reboots).toBe(1);
    expect(h.sent.at(-1)?.text).toMatch(/Rebooting home Business Control Centre/);

    await h.controller.handleUpdate(privateMessage(302, '/push', ts));
    expect(h.pushes[0]).toEqual({});
    expect(h.sent.at(-1)?.text).toMatch(/Pushed main/);

    await h.controller.handleUpdate(privateMessage(303, '/push Emergency phone fix', ts));
    expect(h.pushes[1]).toEqual({ includeUncommitted: true, commitMessage: 'Emergency phone fix' });
    expect(h.sent.at(-1)?.text).toMatch(/Committed and pushed: Emergency phone fix/);

    await h.controller.handleUpdate(privateMessage(304, '/reviews', ts));
    const markup = h.sent.at(-1)?.markup as { inline_keyboard: Array<Array<{ callback_data: string }>> };
    const approveCode = markup.inline_keyboard[0]?.[0]?.callback_data ?? '';
    expect(approveCode.startsWith('A')).toBe(true);
    await h.controller.handleUpdate({
      update_id: 305,
      callback_query: {
        id: 'cb-305',
        data: approveCode,
        date: ts,
        chat: { id: 7, type: 'private' },
        from: { id: 9, first_name: 'Ada' },
        message: { chat: { id: 7, type: 'private' }, date: ts },
      },
    });
    expect(h.approved).toEqual(['approve:task-9']);
  });
});

async function viWait(ready: () => boolean): Promise<void> {
  const started = Date.now();
  while (!ready()) {
    if (Date.now() - started > 2000) throw new Error('timed out waiting for telegram test');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
