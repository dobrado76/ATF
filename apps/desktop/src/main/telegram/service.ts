import { randomBytes } from 'node:crypto';
import { telegramApi, type TelegramCallResult } from './client.js';
import {
  APPROVAL_TTL_MS,
  checkApprovalToken,
  classifyInbound,
  consumePairingSecret,
  createPairingSecret,
  pairingLink,
  pollingAllowed,
  recoverRunningUpdates,
  rememberUpdate,
  STALE_REQUEST_MS,
  splitTelegramText,
  toTelegramHtml,
  type ApprovalToken,
  type InboundCallback,
  type InboundMessage,
} from './policy.js';
import {
  emptyTelegramState,
  type TelegramState,
  type TelegramStore,
  type TelegramUpdateRecord,
} from './store.js';

export type TelegramCtoPort = {
  libraries(): Array<{ id: string; name: string; root: string }>;
  conversations(libraryId: string): Array<{ id: string; title: string; updatedAt: string }> | { ok: false; message: string };
  createConversation(libraryId: string, title: string): { ok: true; id: string; title: string } | { ok: false; message: string };
  say(input: { libraryId: string; conversationId: string; text: string }): Promise<{ ok: true; message: string } | { ok: false; message: string }>;
  cancel(input: { libraryId: string; conversationId: string }): { ok: true; message: string } | { ok: false; message: string };
  status(input: { libraryId: string | null; conversationId: string | null }): { libraryName: string | null; conversationTitle: string | null; active: boolean };
  approve(input: { libraryId: string; taskId: string }): Promise<{ ok: boolean; message: string }>;
  discard(input: { libraryId: string; taskId: string }): Promise<{ ok: boolean; message: string }>;
  rebootBcc?(): Promise<{ ok: boolean; message: string }>;
  pushMain?(input?: { includeUncommitted?: boolean; commitMessage?: string }): Promise<{ ok: boolean; message: string }>;
  pendingReviews?(libraryId: string): Array<{ taskId: string; title: string; branch?: string }>;
};

export type TelegramStatus = {
  enabled: boolean;
  tokenConfigured: boolean;
  encryptionAvailable: boolean;
  polling: TelegramState['polling'];
  bot: { id: number; username: string } | null;
  owner: TelegramState['owner'];
  pairing: { expiresAt: string; link: string | null; pending: { userId: number; chatId: number; label: string } | null } | null;
  libraries: Array<{ id: string; name: string }>;
  conversations: Array<{ id: string; title: string }>;
  defaultLibraryId: string | null;
  defaultConversationId: string | null;
  notifications: TelegramState['notifications'];
  message: string;
  held: Array<{ updateId: number; summary: string; at: string; text?: string; kind: 'message' | 'button' }>;
  uncertain: Array<{ updateId: number; summary: string; at: string }>;
};

type RawUpdate = {
  update_id: number;
  message?: InboundMessage & { message_id?: number };
  callback_query?: InboundCallback & { message?: { chat: { id: number; type: string }; date?: number } };
};

const HELP = [
  'Message the Chief of Staff / CTO in the selected conversation.',
  '/status — connection, library, conversation, and active work',
  '/reboot — restart home Business Control Centre via supervisor',
  '/push [commit message] — push main to origin (with a message, commits uncommitted changes first)',
  '/reviews — list pending engineering reviews with Approve & Discard buttons',
  '/libraries — choose a library on this computer',
  '/conversations — choose a conversation',
  '/new — start a new conversation',
  '/cancel — stop the turn in the selected conversation',
  'Photos, files, and voice notes are not handled yet.',
].join('\n');

export type TelegramController = ReturnType<typeof createTelegramController>;

export function createTelegramController(options: {
  store: TelegramStore;
  cto: TelegramCtoPort;
  now(): number;
  encrypt(value: string): string | undefined;
  decrypt(value: string): string | undefined;
  encryptionAvailable?(): boolean;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  let token = '';
  let pairingSecret = '';
  let stopped = true;
  let loop: Promise<void> | null = null;
  let abort: AbortController | null = null;
  const busy = new Set<string>();
  let calls = 0;

  function load(): TelegramState {
    return options.store.load();
  }

  function save(state: TelegramState): void {
    options.store.save(state);
  }

  function readToken(state: TelegramState): string {
    if (token) return token;
    if (!state.tokenEnc) return '';
    token = options.decrypt(state.tokenEnc) ?? '';
    return token;
  }

  function status(): TelegramStatus {
    const state = load();
    const libraryId = state.defaultLibraryId;
    const conversations = libraryId ? options.cto.conversations(libraryId) : [];
    const list = Array.isArray(conversations) ? conversations : [];
    const link = state.pairing && pairingSecret && state.bot ? pairingLink(state.bot.username, pairingSecret) : null;
    return {
      enabled: state.enabled,
      tokenConfigured: Boolean(state.tokenEnc),
      encryptionAvailable: options.encryptionAvailable?.() !== false,
      polling: state.polling,
      bot: state.bot,
      owner: state.owner,
      pairing: state.pairing
        ? { expiresAt: state.pairing.expiresAt, link, pending: state.pairing.pending }
        : null,
      libraries: options.cto.libraries().map((item) => ({ id: item.id, name: item.name })),
      conversations: list.map((item) => ({ id: item.id, title: item.title })),
      defaultLibraryId: state.defaultLibraryId,
      defaultConversationId: state.defaultConversationId,
      notifications: state.notifications,
      message: state.statusMessage,
      held: state.updates
        .filter((item) => item.execution === 'held')
        .map((item) => ({
          updateId: item.updateId,
          summary: item.summary,
          at: item.telegramDate,
          text: item.text,
          kind: item.text ? ('message' as const) : ('button' as const),
        })),
      uncertain: state.updates
        .filter((item) => item.execution === 'uncertain')
        .map((item) => ({ updateId: item.updateId, summary: item.summary, at: item.telegramDate })),
    };
  }

  function setEnabled(enabled: boolean): TelegramStatus {
    const state = load();
    state.enabled = enabled;
    state.statusMessage = enabled ? 'Telegram is on. It polls from this MMG process.' : 'Telegram is off.';
    state.polling = enabled && state.tokenEnc ? state.polling : 'stopped';
    save(state);
    if (enabled && pollingAllowed({ enabled: true, tokenConfigured: Boolean(state.tokenEnc) })) start();
    else stop();
    return status();
  }

  function setToken(next: string): { ok: boolean; message: string; status: TelegramStatus } {
    const trimmed = next.trim();
    if (!trimmed) return { ok: false, message: 'Enter the bot token from BotFather.', status: status() };
    const tokenEnc = options.encrypt(trimmed);
    if (!tokenEnc) return { ok: false, message: 'The Telegram bot token was not saved. OS encryption is unavailable.', status: status() };
    const state = load();
    const previous = readToken(state);
    state.tokenEnc = tokenEnc;
    token = trimmed;
    if (previous && previous !== trimmed) state.offset = 0;
    state.statusMessage = 'Token saved on this computer. Test the connection before pairing.';
    save(state);
    if (state.enabled) start();
    return { ok: true, message: state.statusMessage, status: status() };
  }

  function clearToken(): TelegramStatus {
    const state = load();
    token = '';
    state.tokenEnc = undefined;
    state.bot = null;
    state.polling = 'stopped';
    state.statusMessage = 'The bot token was removed from this computer.';
    save(state);
    stop();
    return status();
  }

  async function test(candidate?: string): Promise<{ ok: boolean; message: string; status: TelegramStatus }> {
    const state = load();
    const using = candidate?.trim() || readToken(state);
    if (!using) return { ok: false, message: 'Save a bot token first.', status: status() };
    const result = await telegramApi(using, 'getMe', {}, fetchImpl);
    if (!result.ok) return { ok: false, message: result.error, status: status() };
    const bot = result.result as { id?: number; username?: string; is_bot?: boolean };
    if (!bot.is_bot || !bot.username || typeof bot.id !== 'number') {
      return { ok: false, message: 'Telegram did not return a bot identity.', status: status() };
    }
    if (!candidate?.trim() || candidate.trim() === readToken(state)) {
      state.bot = { id: bot.id, username: bot.username };
      state.statusMessage = `Connected as @${bot.username} (${bot.id}).`;
      save(state);
    }
    return { ok: true, message: `Connected as @${bot.username} (${bot.id}).`, status: status() };
  }

  function beginPairing(): { ok: boolean; message: string; link?: string; status: TelegramStatus } {
    const state = load();
    if (!state.bot) return { ok: false, message: 'Test the connection so MMG knows the bot username.', status: status() };
    const created = createPairingSecret(options.now());
    pairingSecret = created.secret;
    state.pairing = created.record;
    state.statusMessage = 'Pairing link ready. It works once and expires in 10 minutes.';
    save(state);
    return { ok: true, message: state.statusMessage, link: pairingLink(state.bot.username, created.secret), status: status() };
  }

  function confirmPairing(): { ok: boolean; message: string; status: TelegramStatus } {
    const state = load();
    const pending = state.pairing?.pending;
    if (!pending) return { ok: false, message: 'Nobody has opened the pairing link yet.', status: status() };
    state.owner = { userId: pending.userId, chatId: pending.chatId, label: pending.label };
    state.pairing = null;
    pairingSecret = '';
    state.statusMessage = `Paired with ${pending.label}.`;
    save(state);
    return { ok: true, message: state.statusMessage, status: status() };
  }

  function rejectPairing(): TelegramStatus {
    const state = load();
    state.pairing = null;
    pairingSecret = '';
    state.statusMessage = 'The pairing request was rejected.';
    save(state);
    return status();
  }

  function revoke(): TelegramStatus {
    const state = load();
    state.owner = null;
    state.statusMessage = 'This Telegram account was disconnected. Pair again to resume.';
    save(state);
    return status();
  }

  function setDefaults(input: { libraryId?: string | null; conversationId?: string | null }): TelegramStatus {
    const state = load();
    if (input.libraryId !== undefined && input.libraryId !== state.defaultLibraryId) {
      state.defaultLibraryId = input.libraryId;
      state.defaultConversationId = null;
    } else if (input.libraryId !== undefined) {
      state.defaultLibraryId = input.libraryId;
    }
    if (input.conversationId !== undefined) state.defaultConversationId = input.conversationId;
    state.statusMessage = 'Telegram library and conversation saved. Work already queued keeps its own conversation.';
    save(state);
    return status();
  }

  function setNotifications(notifications: Partial<TelegramState['notifications']>): TelegramStatus {
    const state = load();
    state.notifications = { ...state.notifications, ...notifications };
    save(state);
    return status();
  }

  async function releaseHeld(updateId: number): Promise<{ ok: boolean; message: string; status: TelegramStatus }> {
    const state = load();
    const item = state.updates.find((row) => row.updateId === updateId);
    if (!item || item.execution !== 'held' || !item.text || !item.libraryId || !item.conversationId || item.chatId === undefined) {
      return { ok: false, message: 'That message is not waiting for review.', status: status() };
    }
    item.execution = 'queued';
    save(state);
    void drain(item.conversationId);
    return { ok: true, message: 'Sent to the CTO.', status: status() };
  }

  function dismissHeld(updateId: number): { ok: boolean; message: string; status: TelegramStatus } {
    const state = load();
    const item = state.updates.find((row) => row.updateId === updateId);
    if (!item || item.execution !== 'held') {
      return { ok: false, message: 'That message is not waiting for review.', status: status() };
    }
    item.execution = 'rejected';
    save(state);
    return { ok: true, message: 'Dismissed held message.', status: status() };
  }

  function clearHeld(): { ok: boolean; cleared: number; message: string; status: TelegramStatus } {
    const state = load();
    let cleared = 0;
    for (const item of state.updates) {
      if (item.execution === 'held') {
        item.execution = 'rejected';
        cleared += 1;
      }
    }
    save(state);
    return {
      ok: true,
      cleared,
      message: cleared > 0 ? `Cleared ${cleared} held message${cleared === 1 ? '' : 's'}.` : 'No held messages to clear.',
      status: status(),
    };
  }

  function patchUpdate(updateId: number, patch: Partial<TelegramUpdateRecord>): TelegramUpdateRecord | undefined {
    const state = load();
    const item = state.updates.find((row) => row.updateId === updateId);
    if (!item) return undefined;
    Object.assign(item, patch);
    save(state);
    return item;
  }

  async function send(chatId: number, text: string, markup?: { inline_keyboard: Array<Array<{ text: string; callback_data: string }>> }): Promise<{ ok: boolean; error?: string }> {
    const current = readToken(load());
    if (!current) return { ok: false, error: 'No bot token is saved.' };
    for (const part of splitTelegramText(text)) {
      const html = await telegramApi(current, 'sendMessage', {
        chat_id: chatId,
        text: toTelegramHtml(part),
        parse_mode: 'HTML',
        ...(markup ? { reply_markup: markup } : {}),
      }, fetchImpl);
      markup = undefined;
      if (html.ok) continue;
      const plain = await telegramApi(current, 'sendMessage', { chat_id: chatId, text: part }, fetchImpl);
      if (!plain.ok) return { ok: false, error: plain.error };
    }
    return { ok: true };
  }

  async function answerCallback(callbackId: string, text: string): Promise<void> {
    const current = readToken(load());
    if (!current) return;
    await telegramApi(current, 'answerCallbackQuery', { callback_query_id: callbackId, text: text.slice(0, 180) }, fetchImpl);
  }

  function rememberChoice(state: TelegramState, choice: TelegramState['choices'][number]): string {
    state.choices = [...state.choices.filter((item) => Date.parse(item.expiresAt) > options.now()), choice].slice(-40);
    return choice.code;
  }

  async function handleUpdate(update: RawUpdate, opts?: { backgroundDrain?: boolean }): Promise<void> {
    calls += 1;
    const state = load();
    const receivedAt = new Date(options.now()).toISOString();
    const message = update.message;
    const callback = update.callback_query
      ? {
          ...update.callback_query,
          chat: update.callback_query.message?.chat ?? update.callback_query.chat,
          date: update.callback_query.date || update.callback_query.message?.date || Math.floor(options.now() / 1000),
        }
      : undefined;
    const telegramDate = new Date(((callback?.date ?? message?.date) || Math.floor(options.now() / 1000)) * 1000).toISOString();
    const summary = (message?.text || callback?.data || 'Update').slice(0, 160);
    const remembered = rememberUpdate(state.updates, {
      updateId: update.update_id,
      receivedAt,
      telegramDate,
      summary,
      text: message?.text,
      execution: 'none' as const,
      delivery: 'none' as const,
      chatId: callback?.chat.id ?? message?.chat.id,
    });
    if (remembered.duplicate) return;
    state.updates = remembered.entries;
    state.offset = update.update_id + 1;
    save(state);

    const decision = classifyInbound({
      owner: state.owner,
      pairing: state.pairing,
      message,
      callback,
      now: options.now(),
    });
    if (decision.kind === 'ignore') {
      patchUpdate(update.update_id, { execution: 'rejected' });
      return;
    }
    if (decision.kind === 'reject' || decision.kind === 'pair-invalid' || decision.kind === 'unsupported') {
      patchUpdate(update.update_id, { execution: 'rejected', chatId: decision.chatId });
      const text = decision.kind === 'unsupported'
        ? 'Send a text message. Photos, files, and voice notes are not handled yet.'
        : decision.text;
      await send(decision.chatId, text);
      return;
    }
    if (decision.kind === 'pair') {
      const current = load();
      const consumed = consumePairingSecret(
        current.pairing,
        decision.secret,
        { userId: decision.userId, chatId: decision.chatId, label: decision.label },
        options.now(),
      );
      if (!consumed.ok) {
        patchUpdate(update.update_id, { execution: 'rejected' });
        await send(decision.chatId, consumed.message);
        return;
      }
      current.pairing = consumed.pairing;
      current.statusMessage = `${decision.label} asked to pair. Confirm it in Settings.`;
      save(current);
      patchUpdate(update.update_id, { execution: 'done' });
      await send(decision.chatId, 'Business Control Centre on your computer needs to confirm this account before any library or CTO access.');
      return;
    }
    if (decision.kind === 'callback') {
      await handleCallback(update.update_id, decision);
      return;
    }
    if (decision.stale) {
      const current = load();
      patchUpdate(update.update_id, {
        execution: 'held',
        text: decision.kind === 'text' ? decision.text : `/${decision.kind === 'command' ? decision.name : ''} ${decision.kind === 'command' ? decision.arg : ''}`.trim(),
        libraryId: current.defaultLibraryId ?? undefined,
        conversationId: current.defaultConversationId ?? undefined,
        chatId: decision.chatId,
        summary: `Held from ${telegramDate}: ${summary}`,
      });
      await send(decision.chatId, `This arrived from ${telegramDate} and was not sent to the CTO. Review or dismiss it in Workforce Chat, or send it again.`);
      return;
    }
    if (decision.kind === 'command') {
      await handleCommand(update.update_id, decision);
      return;
    }
    await queueText(update.update_id, decision.text, decision.chatId, telegramDate, opts?.backgroundDrain === true);
  }

  async function handleCommand(updateId: number, decision: { name: string; arg: string; chatId: number }): Promise<void> {
    const state = load();
    if (decision.name === 'help') {
      patchUpdate(updateId, { execution: 'done' });
      await send(decision.chatId, HELP);
      return;
    }
    if (decision.name === 'status') {
      const view = options.cto.status({ libraryId: state.defaultLibraryId, conversationId: state.defaultConversationId });
      patchUpdate(updateId, { execution: 'done' });
      await send(decision.chatId, [
        state.bot ? `Bot @${state.bot.username}.` : 'Bot identity has not been tested.',
        view.libraryName ? `Library: ${view.libraryName}.` : 'No library selected. Use /libraries.',
        view.conversationTitle ? `Conversation: ${view.conversationTitle}.` : 'No conversation selected. Use /conversations or /new.',
        view.active ? 'The CTO is working in that conversation.' : 'Nothing is running in that conversation.',
        `Delivery is separate from the CTO. A sent reply can still fail if Telegram is unreachable.`,
      ].join('\n'));
      return;
    }
    if (decision.name === 'cancel') {
      if (!state.defaultLibraryId || !state.defaultConversationId) {
        patchUpdate(updateId, { execution: 'done' });
        await send(decision.chatId, 'Choose a library and conversation before cancelling.');
        return;
      }
      const result = options.cto.cancel({ libraryId: state.defaultLibraryId, conversationId: state.defaultConversationId });
      patchUpdate(updateId, { execution: 'done', libraryId: state.defaultLibraryId, conversationId: state.defaultConversationId });
      await send(decision.chatId, result.message);
      return;
    }
    if (decision.name === 'libraries') {
      const libraries = options.cto.libraries();
      patchUpdate(updateId, { execution: 'done' });
      if (!libraries.length) {
        await send(decision.chatId, 'This computer has no local library.');
        return;
      }
      const current = load();
      const rows = libraries.slice(0, 8).map((item) => {
        const code = randomBytes(4).toString('hex');
        rememberChoice(current, { code, kind: 'library', libraryId: item.id, expiresAt: new Date(options.now() + APPROVAL_TTL_MS).toISOString() });
        return [{ text: item.name.slice(0, 40), callback_data: `L${code}` }];
      });
      save(current);
      await send(decision.chatId, 'Choose a library on this computer. The library open in the window is left as it is.', { inline_keyboard: rows });
      return;
    }
    if (decision.name === 'conversations') {
      if (!state.defaultLibraryId) {
        patchUpdate(updateId, { execution: 'done' });
        await send(decision.chatId, 'Choose a library with /libraries first.');
        return;
      }
      const conversations = options.cto.conversations(state.defaultLibraryId);
      patchUpdate(updateId, { execution: 'done' });
      if (!Array.isArray(conversations)) {
        await send(decision.chatId, conversations.message);
        return;
      }
      if (!conversations.length) {
        await send(decision.chatId, 'This library has no CTO conversation yet. Use /new.');
        return;
      }
      const current = load();
      const rows = conversations.slice(0, 8).map((item) => {
        const code = randomBytes(4).toString('hex');
        rememberChoice(current, {
          code,
          kind: 'conversation',
          libraryId: state.defaultLibraryId!,
          conversationId: item.id,
          expiresAt: new Date(options.now() + APPROVAL_TTL_MS).toISOString(),
        });
        return [{ text: item.title.slice(0, 40), callback_data: `C${code}` }];
      });
      save(current);
      await send(decision.chatId, 'Choose a conversation. The transcript stays in MMG.', { inline_keyboard: rows });
      return;
    }
    if (decision.name === 'new') {
      if (!state.defaultLibraryId) {
        patchUpdate(updateId, { execution: 'done' });
        await send(decision.chatId, 'Choose a library with /libraries first.');
        return;
      }
      const title = decision.arg || `Telegram ${new Date(options.now()).toISOString().slice(0, 16).replace('T', ' ')}`;
      const created = options.cto.createConversation(state.defaultLibraryId, title);
      if (!created.ok) {
        patchUpdate(updateId, { execution: 'done' });
        await send(decision.chatId, created.message);
        return;
      }
      const current = load();
      current.defaultConversationId = created.id;
      save(current);
      patchUpdate(updateId, { execution: 'done', libraryId: state.defaultLibraryId, conversationId: created.id });
      await send(decision.chatId, `New conversation “${created.title}”. Messages now go there.`);
      return;
    }
    if (decision.name === 'reboot' || decision.name === 'restart') {
      patchUpdate(updateId, { execution: 'done' });
      if (!options.cto.rebootBcc) {
        await send(decision.chatId, 'Home BCC reboot is not wired on this host.');
        return;
      }
      const result = await options.cto.rebootBcc();
      await send(decision.chatId, result.message);
      return;
    }
    if (decision.name === 'push') {
      patchUpdate(updateId, { execution: 'done' });
      if (!options.cto.pushMain) {
        await send(decision.chatId, 'Git push is not wired on this host.');
        return;
      }
      const commitMessage = decision.arg.trim();
      const result = await options.cto.pushMain(
        commitMessage ? { includeUncommitted: true, commitMessage } : {},
      );
      await send(decision.chatId, result.message);
      return;
    }
    if (decision.name === 'reviews') {
      patchUpdate(updateId, { execution: 'done' });
      if (!state.defaultLibraryId) {
        await send(decision.chatId, 'Choose a library with /libraries first.');
        return;
      }
      const items = options.cto.pendingReviews?.(state.defaultLibraryId) ?? [];
      if (!items.length) {
        await send(decision.chatId, 'No engineering reviews are waiting right now.');
        return;
      }
      const current = load();
      const rows = items.slice(0, 6).map((item) => {
        const approve = makeApproval(current, state.defaultLibraryId!, { taskId: item.taskId }, 'approve');
        const discard = makeApproval(current, state.defaultLibraryId!, { taskId: item.taskId }, 'discard');
        current.approvals.push(approve, discard);
        return [
          { text: `Approve: ${item.title.slice(0, 26)}`, callback_data: `A${approve.code}` },
          { text: 'Discard', callback_data: `A${discard.code}` },
        ];
      });
      current.approvals = current.approvals.slice(-60);
      save(current);
      const summary = items
        .slice(0, 6)
        .map((item, idx) => `${idx + 1}. ${item.title}${item.branch ? ` (${item.branch})` : ''} [${item.taskId}]`)
        .join('\n');
      await send(decision.chatId, `Pending engineering reviews:\n${summary}`, { inline_keyboard: rows });
      return;
    }
    patchUpdate(updateId, { execution: 'done' });
    await send(decision.chatId, `Unknown command. ${HELP}`);
  }

  async function handleCallback(updateId: number, decision: { data: string; callbackId: string; chatId: number; userId: number; stale: boolean }): Promise<void> {
    if (decision.stale) {
      patchUpdate(updateId, { execution: 'held', summary: 'Expired Telegram button tap (too old to apply — safe to dismiss)' });
      await answerCallback(decision.callbackId, 'That button is too old.');
      await send(decision.chatId, 'That button is from an old update and was not used. Review it in Business Control Centre.');
      return;
    }
    const state = load();
    const code = decision.data.slice(1);
    const kind = decision.data[0];
    if (kind === 'L' || kind === 'C') {
      const choice = state.choices.find((item) => item.code === code);
      if (!choice || Date.parse(choice.expiresAt) <= options.now()) {
        patchUpdate(updateId, { execution: 'rejected' });
        await answerCallback(decision.callbackId, 'That choice expired.');
        return;
      }
      state.choices = state.choices.filter((item) => item.code !== code);
      if (choice.kind === 'library') {
        state.defaultLibraryId = choice.libraryId;
        state.defaultConversationId = null;
        state.statusMessage = 'Telegram library changed. Queued work keeps the library it started with.';
      } else if (choice.conversationId) {
        state.defaultLibraryId = choice.libraryId;
        state.defaultConversationId = choice.conversationId;
      }
      save(state);
      patchUpdate(updateId, { execution: 'done' });
      await answerCallback(decision.callbackId, 'Selected.');
      const view = options.cto.status({ libraryId: state.defaultLibraryId, conversationId: state.defaultConversationId });
      await send(decision.chatId, choice.kind === 'library'
        ? `Library set to ${view.libraryName ?? 'the selected library'}. Choose a conversation with /conversations or /new.`
        : `Conversation set to ${view.conversationTitle ?? 'the selected conversation'}.`);
      return;
    }
    if (kind === 'A') {
      const found = state.approvals.find((item) => item.code === code);
      const checked = checkApprovalToken(found, { userId: decision.userId, chatId: decision.chatId }, options.now());
      if (!checked.ok || !found) {
        patchUpdate(updateId, { execution: 'rejected' });
        await answerCallback(decision.callbackId, 'Not used.');
        await send(decision.chatId, checked.ok ? 'That review button is not valid.' : checked.message);
        return;
      }
      found.used = true;
      save(state);
      patchUpdate(updateId, { execution: 'running', libraryId: found.libraryId });
      const result = found.action === 'approve'
        ? await options.cto.approve({ libraryId: found.libraryId, taskId: found.taskId })
        : await options.cto.discard({ libraryId: found.libraryId, taskId: found.taskId });
      patchUpdate(updateId, { execution: result.ok ? 'done' : 'uncertain', reply: result.message, delivery: 'pending' });
      await answerCallback(decision.callbackId, result.ok ? 'Recorded.' : 'Not completed.');
      const delivered = await send(decision.chatId, result.message);
      patchUpdate(updateId, { delivery: delivered.ok ? 'sent' : 'failed' });
      return;
    }
    patchUpdate(updateId, { execution: 'rejected' });
    await answerCallback(decision.callbackId, 'Unknown button.');
  }

  async function queueText(
    updateId: number,
    text: string,
    chatId: number,
    telegramDate: string,
    backgroundDrain = false,
  ): Promise<void> {
    const state = load();
    if (!state.defaultLibraryId || !state.defaultConversationId) {
      patchUpdate(updateId, { execution: 'done', text, chatId });
      await send(chatId, 'Choose a library with /libraries and a conversation with /conversations or /new. The library open on the computer is not used.');
      return;
    }
    const libraryId = state.defaultLibraryId;
    const conversationId = state.defaultConversationId;
    patchUpdate(updateId, { execution: 'queued', text, libraryId, conversationId, chatId, summary: text.slice(0, 160), telegramDate });
    await send(chatId, 'Working on that. /status and /cancel stay available.');
    if (backgroundDrain) {
      void drain(conversationId);
    } else {
      await drain(conversationId);
    }
  }

  async function drain(conversationId: string): Promise<void> {
    if (busy.has(conversationId)) return;
    const state = load();
    const next = state.updates.find((item) => item.conversationId === conversationId && item.execution === 'queued' && item.text && item.libraryId && item.chatId !== undefined);
    if (!next || !next.text || !next.libraryId || next.chatId === undefined) return;
    busy.add(conversationId);
    patchUpdate(next.updateId, { execution: 'running' });
    try {
      const result = await options.cto.say({ libraryId: next.libraryId, conversationId, text: next.text });
      const reply = result.ok ? result.message : result.message;
      patchUpdate(next.updateId, { execution: 'done', reply, delivery: 'pending' });
      const delivered = await send(next.chatId, reply);
      patchUpdate(next.updateId, { delivery: delivered.ok ? 'sent' : 'failed' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The CTO turn stopped in an unknown state.';
      patchUpdate(next.updateId, { execution: 'uncertain', reply: message, delivery: 'pending' });
      await send(next.chatId, `That request is uncertain and was not run again. Check the CTO thread in MMG. ${message}`);
      patchUpdate(next.updateId, { delivery: 'sent' });
    } finally {
      busy.delete(conversationId);
      await drain(conversationId);
    }
  }

  function recover(): void {
    const state = load();
    const recovered = recoverRunningUpdates(state.updates);
    state.updates = recovered.entries.map((item) => {
      const age = options.now() - Date.parse(item.telegramDate);
      if ((item.execution === 'queued' || item.execution === 'none') && item.text && age > STALE_REQUEST_MS) {
        return { ...item, execution: 'held' as const };
      }
      if (item.execution !== 'none') return item;
      return item.text ? { ...item, execution: 'held' as const } : { ...item, execution: 'uncertain' as const };
    });
    if (recovered.uncertainIds.length) {
      state.statusMessage = 'A Telegram request was in progress when MMG stopped. It was not run again.';
    }
    save(state);
  }

  async function retryDeliveries(): Promise<void> {
    const pending = load().updates.filter((item) => item.delivery === 'pending' && item.reply && item.chatId !== undefined && item.execution !== 'running');
    for (const item of pending) {
      const delivered = await send(item.chatId!, item.reply!);
      patchUpdate(item.updateId, { delivery: delivered.ok ? 'sent' : 'failed' });
    }
  }

  async function notify(input: { kind: 'approval' | 'completed' | 'failed'; libraryRoot: string; taskId: string; title: string; conversationId?: string; summary: string }): Promise<void> {
    const state = load();
    if (!state.owner || !readToken(state)) return;
    const library = options.cto.libraries().find((item) => item.root === input.libraryRoot);
    if (!library) return;
    if (input.kind === 'completed' && !state.notifications.completed) return;
    if (input.kind === 'failed' && !state.notifications.failed) return;
    if (input.kind === 'approval' && !state.notifications.approvals) return;
    if (input.kind !== 'approval') {
      await send(state.owner.chatId, `${input.title}\n${input.summary}\nReview it in Business Control Centre.`);
      return;
    }
    const approve = makeApproval(state, library.id, input, 'approve');
    const discard = makeApproval(state, library.id, input, 'discard');
    state.approvals = [...state.approvals, approve, discard].slice(-40);
    save(state);
    await send(state.owner.chatId, `${input.title}\n${input.summary}`, {
      inline_keyboard: [[
        { text: 'Approve', callback_data: `A${approve.code}` },
        { text: 'Discard', callback_data: `A${discard.code}` },
      ]],
    });
  }

  function makeApproval(state: TelegramState, libraryId: string, input: { taskId: string; conversationId?: string }, action: ApprovalToken['action']): ApprovalToken {
    return {
      code: randomBytes(4).toString('hex'),
      taskId: input.taskId,
      libraryId,
      conversationId: input.conversationId,
      userId: state.owner!.userId,
      chatId: state.owner!.chatId,
      action,
      expiresAt: new Date(options.now() + APPROVAL_TTL_MS).toISOString(),
      used: false,
    };
  }

  async function deleteWebhook(): Promise<string | null> {
    const current = readToken(load());
    if (!current) return null;
    const result = await telegramApi(current, 'deleteWebhook', { drop_pending_updates: false }, fetchImpl);
    if (!result.ok) return result.error;
    return null;
  }

  async function pollOnce(timeoutSeconds = 25): Promise<TelegramCallResult> {
    const state = load();
    const current = readToken(state);
    return telegramApi(current, 'getUpdates', { offset: state.offset, timeout: timeoutSeconds, allowed_updates: ['message', 'callback_query'] }, fetchImpl, abort?.signal);
  }

  function isCoalescableOwnerText(update: RawUpdate, state: TelegramState): boolean {
    if (!update.message || update.callback_query) return false;
    const decision = classifyInbound({
      owner: state.owner,
      pairing: state.pairing,
      message: update.message,
      now: options.now(),
    });
    return decision.kind === 'text' && !decision.stale;
  }

  function canJoinBurst(burst: RawUpdate[], update: RawUpdate): boolean {
    if (burst.length === 0) return true;
    if (burst.length >= 20) return false;
    const prev = burst[burst.length - 1]!.message;
    const next = update.message;
    if (!prev || !next) return false;
    if (prev.chat.id !== next.chat.id || prev.from?.id !== next.from?.id) return false;
    return Math.abs((next.date ?? 0) - (prev.date ?? 0)) <= 10;
  }

  async function flushBurst(burst: RawUpdate[]): Promise<void> {
    if (burst.length === 0) return;
    const items = burst.splice(0, burst.length);
    if (items.length === 1) {
      await handleUpdate(items[0]!, { backgroundDrain: true });
      return;
    }
    const primary = items[0]!;
    const combinedText = items.map((u) => (u.message?.text ?? '').trim()).filter(Boolean).join('\n');
    const state = load();
    const receivedAt = new Date(options.now()).toISOString();
    let maxUpdateId = primary.update_id;
    for (const sibling of items.slice(1)) {
      if (sibling.update_id > maxUpdateId) maxUpdateId = sibling.update_id;
      const telegramDate = new Date((sibling.message?.date || Math.floor(options.now() / 1000)) * 1000).toISOString();
      const remembered = rememberUpdate(state.updates, {
        updateId: sibling.update_id,
        receivedAt,
        telegramDate,
        summary: `Merged chunk into update #${primary.update_id}`,
        execution: 'done',
        delivery: 'none',
        chatId: sibling.message?.chat.id,
      });
      state.updates = remembered.entries;
    }
    state.offset = Math.max(state.offset, maxUpdateId + 1);
    save(state);

    const combinedUpdate: RawUpdate = {
      ...primary,
      message: primary.message ? { ...primary.message, text: combinedText } : undefined,
    };
    await handleUpdate(combinedUpdate, { backgroundDrain: true });
    // Ensure offset stays past the last merged chunk even after handleUpdate sets primary.update_id + 1.
    const after = load();
    if (after.offset <= maxUpdateId) {
      after.offset = maxUpdateId + 1;
      save(after);
    }
  }

  function start(): void {
    const state = load();
    if (!pollingAllowed({ enabled: state.enabled, tokenConfigured: Boolean(state.tokenEnc) })) return;
    if (loop) return;
    stopped = false;
    abort = new AbortController();
    recover();
    const resumed = load();
    const interrupted = resumed.statusMessage.includes('was not run again');
    resumed.polling = 'polling';
    resumed.statusMessage = interrupted
      ? 'Polling Telegram. A request was in progress when MMG stopped and was not run again.'
      : 'Polling Telegram from this computer.';
    save(resumed);
    loop = (async () => {
      const webhookError = await deleteWebhook();
      const current = load();
      const stillInterrupted = current.statusMessage.includes('was not run again');
      current.statusMessage = webhookError
        ? webhookError
        : stillInterrupted
          ? 'Polling Telegram. A request was in progress when MMG stopped and was not run again. Any previous webhook was removed.'
          : 'Polling Telegram. Any previous webhook was removed so this app can receive messages.';
      save(current);
      await retryDeliveries();
      const queued = new Set(load().updates.filter((item) => item.execution === 'queued' && item.conversationId).map((item) => item.conversationId!));
      for (const id of queued) void drain(id);
      let failures = 0;
      const pendingBurst: RawUpdate[] = [];
      while (!stopped) {
        const result = await pollOnce(pendingBurst.length > 0 ? 2 : 25);
        if (stopped) break;
        if (!result.ok) {
          if (pendingBurst.length > 0) await flushBurst(pendingBurst);
          failures += 1;
          const current = load();
          current.polling = result.conflict ? 'conflict' : 'backoff';
          current.statusMessage = result.conflict
            ? 'Another connection is already receiving this bot. This MMG will wait and try again.'
            : result.error;
          save(current);
          await sleep(result.retryAfter ? result.retryAfter * 1000 : Math.min(60_000, 1000 * 2 ** Math.min(failures, 6)));
          continue;
        }
        failures = 0;
        const current = load();
        if (current.polling !== 'polling') {
          current.polling = 'polling';
          current.statusMessage = 'Polling Telegram from this computer.';
          save(current);
        }
        const batch = Array.isArray(result.result) ? result.result as RawUpdate[] : [];
        if (batch.length === 0) {
          if (pendingBurst.length > 0) {
            await flushBurst(pendingBurst);
          } else if (!stopped) {
            await sleep(1000);
          }
          continue;
        }
        for (const update of batch) {
          if (stopped) break;
          const liveState = load();
          if (isCoalescableOwnerText(update, liveState)) {
            if (!canJoinBurst(pendingBurst, update)) {
              await flushBurst(pendingBurst);
            }
            pendingBurst.push(update);
            // Advance offset immediately so follow-up chunk poll won't re-fetch buffered chunks.
            const nextState = load();
            if (nextState.offset <= update.update_id) {
              nextState.offset = update.update_id + 1;
              save(nextState);
            }
            continue;
          }
          if (pendingBurst.length > 0) await flushBurst(pendingBurst);
          await handleUpdate(update, { backgroundDrain: true });
        }
      }
      if (pendingBurst.length > 0) await flushBurst(pendingBurst);
    })().finally(() => {
      loop = null;
    });
  }

  function stop(): void {
    stopped = true;
    abort?.abort();
    abort = null;
    const state = load();
    state.polling = 'stopped';
    if (state.enabled && state.tokenEnc) state.statusMessage = 'Telegram polling is stopped.';
    save(state);
  }

  return {
    status,
    setEnabled,
    setToken,
    clearToken,
    test,
    beginPairing,
    confirmPairing,
    rejectPairing,
    revoke,
    setDefaults,
    setNotifications,
    releaseHeld,
    dismissHeld,
    clearHeld,
    handleUpdate,
    notify,
    start,
    stop,
    calls: () => calls,
  };
}

export function publicMessage(result: { message: string }): string {
  return result.message;
}

export { emptyTelegramState };
