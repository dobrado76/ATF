import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** Executable requests older than this are held for review instead of being sent to the CTO. */
export const STALE_REQUEST_MS = 30 * 60 * 1000;
export const PAIRING_TTL_MS = 10 * 60 * 1000;
export const APPROVAL_TTL_MS = 12 * 60 * 60 * 1000;
export const TELEGRAM_TEXT_LIMIT = 4000;

export type TelegramIdentity = { userId: number; chatId: number };

export type PairingRecord = {
  secretHash: string;
  expiresAt: string;
  used: boolean;
  pending: { userId: number; chatId: number; label: string; at: string } | null;
};

export function redactTelegramSecret(text: string, token?: string): string {
  let next = text;
  if (token) next = next.split(token).join('[redacted]');
  return next.replace(/bot[0-9]{6,}:[A-Za-z0-9_-]{20,}/g, 'bot[redacted]');
}

export function createPairingSecret(now: number): { secret: string; record: PairingRecord } {
  const secret = randomBytes(9).toString('base64url');
  return {
    secret,
    record: {
      secretHash: hashSecret(secret),
      expiresAt: new Date(now + PAIRING_TTL_MS).toISOString(),
      used: false,
      pending: null,
    },
  };
}

export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}

export function pairingLink(username: string, secret: string): string {
  return `https://t.me/${username.replace(/^@/, '')}?start=${encodeURIComponent(secret)}`;
}

/** Consume a /start secret. A match is single-use even before the computer confirms it. */
export function consumePairingSecret(
  pairing: PairingRecord | null,
  secret: string,
  requester: { userId: number; chatId: number; label: string },
  now: number,
): { ok: true; pairing: PairingRecord } | { ok: false; message: string } {
  if (!pairing) return { ok: false, message: 'There is no pairing request. Start pairing from Business Control Centre.' };
  if (pairing.used || pairing.pending) return { ok: false, message: 'That pairing link was already used. Start a new one from Business Control Centre.' };
  const expires = Date.parse(pairing.expiresAt);
  if (!Number.isFinite(expires) || expires <= now) return { ok: false, message: 'That pairing link has expired. Start a new one from Business Control Centre.' };
  const expected = Buffer.from(pairing.secretHash);
  const actual = Buffer.from(hashSecret(secret));
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return { ok: false, message: 'That pairing link is not valid. Start a new one from Business Control Centre.' };
  }
  return {
    ok: true,
    pairing: {
      ...pairing,
      used: true,
      pending: { ...requester, at: new Date(now).toISOString() },
    },
  };
}

export function senderAllowed(
  owner: TelegramIdentity | null,
  sender: { userId?: number; chatId?: number; chatType?: string },
): 'unpaired' | 'group' | 'stranger' | 'ok' {
  if (sender.chatType && sender.chatType !== 'private') return 'group';
  if (!owner) return 'unpaired';
  if (sender.userId !== owner.userId || sender.chatId !== owner.chatId) return 'stranger';
  return 'ok';
}

export function isStaleTelegramDate(unixSeconds: number, now: number): boolean {
  if (!Number.isFinite(unixSeconds) || unixSeconds <= 0) return true;
  return now - unixSeconds * 1000 > STALE_REQUEST_MS;
}

export type ApprovalToken = {
  code: string;
  taskId: string;
  libraryId: string;
  conversationId?: string;
  userId: number;
  chatId: number;
  action: 'approve' | 'discard';
  expiresAt: string;
  used: boolean;
};

export function checkApprovalToken(
  token: ApprovalToken | undefined,
  sender: TelegramIdentity,
  now: number,
): { ok: true; token: ApprovalToken } | { ok: false; message: string } {
  if (!token) return { ok: false, message: 'That review button is not valid.' };
  if (token.used) return { ok: false, message: 'That review was already used.' };
  if (token.userId !== sender.userId || token.chatId !== sender.chatId) return { ok: false, message: 'That review belongs to a different account.' };
  if (Date.parse(token.expiresAt) <= now) return { ok: false, message: 'That review button has expired. Review it in Business Control Centre.' };
  return { ok: true, token: { ...token, used: true } };
}

export function splitTelegramText(text: string, limit = TELEGRAM_TEXT_LIMIT): string[] {
  const clean = text.trim() || 'The CTO returned an empty reply.';
  if (clean.length <= limit) return [clean];
  const parts: string[] = [];
  let rest = clean;
  while (rest.length > limit) {
    const window = rest.slice(0, limit);
    const breakAt = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('\n'), window.lastIndexOf(' '));
    const cut = breakAt > limit * 0.5 ? breakAt : limit;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

function escapeTelegram(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function stripMarkers(text: string): string {
  return text
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/__([^_\n]+)__/g, '$1')
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1');
}

/** Inline code is taken out first so bold markers inside it cannot nest tags Telegram rejects. */
function inlineTelegram(text: string): string {
  const slots: string[] = [];
  const marked = text.replace(/^(\s*)[-*]\s+/, '$1• ');
  const parked = marked.replace(/`([^`\n]+)`/g, (_match, body: string) => {
    const token = `\u0000${slots.length}\u0000`;
    slots.push(`<code>${escapeTelegram(body)}</code>`);
    return token;
  });
  let out = escapeTelegram(parked);
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_match, label: string, href: string) => {
    return `<a href="${href.replace(/"/g, '%22')}">${label}</a>`;
  });
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/__([^_\n]+)__/g, '<b>$1</b>');
  // eslint-disable-next-line no-control-regex -- control characters are matched deliberately
  return out.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => slots[Number(index)] ?? '');
}

function isTableLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  if (/^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(trimmed)) return true;
  return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.split('|').length >= 3;
}

/** Telegram has no table tag. A GFM table becomes a preformatted block. */
function tableToPre(lines: string[]): string {
  const rows = lines
    .map((line) =>
      line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((cell) => stripMarkers(cell.trim())),
    )
    .filter((cells) => cells.some((cell) => cell.length > 0) && !cells.every((cell) => /^:?-{3,}:?$/.test(cell)));
  if (rows.length === 0) return lines.map((line) => escapeTelegram(line)).join('\n');
  const width = Math.max(...rows.map((row) => row.length));
  const padded = rows.map((row) => Array.from({ length: width }, (_, index) => row[index] ?? ''));
  const widths = Array.from({ length: width }, (_, index) =>
    Math.min(36, Math.max(...padded.map((row) => row[index]?.length ?? 0), 1)),
  );
  const body = padded.map((row) => row.map((cell, index) => cell.slice(0, widths[index]).padEnd(widths[index] ?? 1)).join('  '));
  if (body.length > 1) body.splice(1, 0, widths.map((size) => '-'.repeat(size)).join('  '));
  return `<pre>${escapeTelegram(body.join('\n'))}</pre>`;
}

/**
 * Staff Markdown → Telegram HTML (`b`, `code`, `pre`, `a`).
 * Headings become bold lines. Tables become a monospace block.
 */
export function toTelegramHtml(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (line.trim().startsWith('```')) {
      const start = index;
      const buf: string[] = [];
      index += 1;
      let closed = false;
      while (index < lines.length) {
        if ((lines[index] ?? '').trim().startsWith('```')) {
          closed = true;
          index += 1;
          break;
        }
        buf.push(lines[index] ?? '');
        index += 1;
      }
      if (!closed) {
        out.push(inlineTelegram(lines[start] ?? ''));
        index = start + 1;
        continue;
      }
      out.push(buf.some((row) => row.length > 0) ? `<pre>${escapeTelegram(buf.join('\n'))}</pre>` : '');
      continue;
    }
    if (isTableLine(line)) {
      const block: string[] = [];
      while (index < lines.length && isTableLine(lines[index] ?? '')) {
        block.push(lines[index] ?? '');
        index += 1;
      }
      const hasRule = block.some((row) => /:?-{3,}:?/.test(row));
      out.push(hasRule && block.length >= 2 ? tableToPre(block) : block.map((row) => inlineTelegram(row)).join('\n'));
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      out.push(`<b>${escapeTelegram(stripMarkers(heading[2] ?? ''))}</b>`);
      index += 1;
      continue;
    }
    out.push(inlineTelegram(line));
    index += 1;
  }
  return out.join('\n');
}

export function parseCommand(text: string): { name: string; arg: string } | null {
  const match = /^\/([a-z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!match) return null;
  return { name: (match[1] ?? '').toLowerCase(), arg: (match[2] ?? '').trim() };
}

export function startSecret(text: string): string | null {
  const command = parseCommand(text);
  if (!command || command.name !== 'start' || !command.arg) return null;
  return command.arg;
}

/** Live controls stay usable after an outage. Old instructions and review buttons do not run themselves. */
export function commandStaysLive(name: string): boolean {
  return name === 'help' || name === 'status' || name === 'cancel';
}

export type UpdateLedgerEntry = {
  updateId: number;
  execution: 'none' | 'queued' | 'running' | 'done' | 'held' | 'uncertain' | 'rejected';
};

/** Remember the update before its offset is acknowledged. A second copy must not run. */
export function rememberUpdate<T extends UpdateLedgerEntry>(entries: T[], entry: T, keep = 200): { entries: T[]; duplicate: boolean } {
  if (entries.some((item) => item.updateId === entry.updateId)) return { entries, duplicate: true };
  return { entries: [...entries, entry].slice(-keep), duplicate: false };
}

export function recoverRunningUpdates<T extends UpdateLedgerEntry>(entries: T[]): { entries: T[]; uncertainIds: number[] } {
  const uncertainIds = entries.filter((item) => item.execution === 'running').map((item) => item.updateId);
  return {
    uncertainIds,
    entries: entries.map((item) => (item.execution === 'running' ? { ...item, execution: 'uncertain' as const } : item)),
  };
}

export function pollingAllowed(input: { enabled: boolean; tokenConfigured: boolean }): boolean {
  return input.enabled && input.tokenConfigured;
}

export function labelForTelegramUser(user: { id: number; username?: string; first_name?: string }): string {
  const name = user.first_name?.trim() || 'Telegram user';
  const handle = user.username ? ` @${user.username}` : '';
  return `${name}${handle} (${user.id})`;
}

export type InboundMessage = {
  text?: string;
  date: number;
  chat: { id: number; type: string };
  from?: { id: number; username?: string; first_name?: string };
  attachment?: boolean;
};

export type InboundCallback = {
  id: string;
  data: string;
  date: number;
  chat: { id: number; type: string };
  from: { id: number; username?: string; first_name?: string };
};

export type InboundDecision =
  | { kind: 'ignore' }
  | { kind: 'reject'; chatId: number; text: string }
  | { kind: 'pair'; userId: number; chatId: number; label: string; secret: string }
  | { kind: 'pair-invalid'; chatId: number; text: string }
  | { kind: 'command'; name: string; arg: string; chatId: number; userId: number; date: number; stale: boolean }
  | { kind: 'text'; text: string; chatId: number; userId: number; date: number; stale: boolean }
  | { kind: 'unsupported'; chatId: number }
  | { kind: 'callback'; data: string; callbackId: string; chatId: number; userId: number; date: number; stale: boolean };

const UNPAIRED = 'This bot is not paired. Pair it from Business Control Centre on your computer.';
const GROUP = 'This bot only answers in a private chat.';
const STRANGER = 'This bot is paired to a different account.';

export function classifyInbound(input: {
  owner: TelegramIdentity | null;
  pairing: PairingRecord | null;
  message?: InboundMessage;
  callback?: InboundCallback;
  now: number;
}): InboundDecision {
  const callback = input.callback;
  const message = callback
    ? { text: undefined, date: callback.date, chat: callback.chat, from: callback.from, attachment: false }
    : input.message;
  if (!message && !callback) return { kind: 'ignore' };
  const chatId = callback?.chat.id ?? message?.chat.id;
  const chatType = callback?.chat.type ?? message?.chat.type;
  const userId = callback?.from.id ?? message?.from?.id;
  if (chatId === undefined) return { kind: 'ignore' };
  const access = senderAllowed(input.owner, { userId, chatId, chatType });
  if (access === 'group') return { kind: 'reject', chatId, text: GROUP };
  if (access === 'stranger') return { kind: 'reject', chatId, text: STRANGER };
  if (access === 'unpaired') {
    const secret = message?.text ? startSecret(message.text) : null;
    if (secret && userId !== undefined) {
      const label = message?.from ? labelForTelegramUser(message.from) : `Telegram user ${userId}`;
      const consumed = consumePairingSecret(input.pairing, secret, { userId, chatId, label }, input.now);
      if (!consumed.ok) return { kind: 'pair-invalid', chatId, text: consumed.message };
      return { kind: 'pair', userId, chatId, label, secret };
    }
    return { kind: 'reject', chatId, text: UNPAIRED };
  }
  if (callback) {
    return {
      kind: 'callback',
      data: callback.data,
      callbackId: callback.id,
      chatId,
      userId: userId ?? input.owner!.userId,
      date: callback.date,
      stale: isStaleTelegramDate(callback.date, input.now),
    };
  }
  if (!message) return { kind: 'ignore' };
  if (message.attachment && !message.text?.trim()) return { kind: 'unsupported', chatId };
  const text = message.text?.trim() ?? '';
  if (!text) return { kind: 'unsupported', chatId };
  const command = parseCommand(text);
  if (command && command.name !== 'start') {
    return {
      kind: 'command',
      name: command.name,
      arg: command.arg,
      chatId,
      userId: userId ?? input.owner!.userId,
      date: message.date,
      stale: commandStaysLive(command.name) ? false : isStaleTelegramDate(message.date, input.now),
    };
  }
  return {
    kind: 'text',
    text,
    chatId,
    userId: userId ?? input.owner!.userId,
    date: message.date,
    stale: isStaleTelegramDate(message.date, input.now),
  };
}
