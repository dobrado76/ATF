import { randomUUID } from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import {
  extractEmailAddress,
  normaliseMessageId,
  parseAddressList,
  parseReferencesHeader,
  type ImapSmtpConnectionConfig,
  type IncomingSyncedEmail,
} from '@mmg/domain/emailIntelligence';
import type { EmailCredentials } from './emailCredentials.js';

const DEFAULT_TIMEOUT_MS = 15_000;

function isLoopbackHost(host: string): boolean {
  const lower = host.trim().toLowerCase();
  return lower === '127.0.0.1' || lower === 'localhost' || lower === '::1';
}

function sanitiseError(err: unknown, secrets: string[]): string {
  let msg = err instanceof Error ? err.message : String(err);
  for (const s of secrets) {
    if (s && s.length >= 3) {
      msg = msg.split(s).join('***');
    }
  }
  return msg;
}

function quoteImap(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** Decode RFC 2047 encoded words (`=?UTF-8?B?...?=` and `=?UTF-8?Q?...?=`). */
function decodeMimeWords(raw: string): string {
  return raw.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_match, _charset, encoding, payload) => {
    try {
      if (String(encoding).toUpperCase() === 'B') {
        return Buffer.from(String(payload), 'base64').toString('utf8');
      }
      const q = String(payload)
        .replace(/_/g, ' ')
        .replace(/=([0-9A-Fa-f]{2})/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
      return Buffer.from(q, 'latin1').toString('utf8');
    } catch {
      return _match;
    }
  });
}

function decodeQuotedPrintable(input: string): string {
  const unfolded = input.replace(/=\r?\n/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    if (unfolded[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(unfolded.charCodeAt(i) & 0xff);
    }
  }
  return Buffer.from(bytes).toString('utf8');
}

function decodeTransferBody(body: string, transferEncoding?: string): string {
  const enc = (transferEncoding ?? '').trim().toLowerCase();
  if (enc === 'base64') {
    try {
      return Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf8');
    } catch {
      return body;
    }
  }
  if (enc === 'quoted-printable') {
    return decodeQuotedPrintable(body);
  }
  return body;
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseHeaderBlock(rawHeaders: string): Map<string, string[]> {
  const headers = new Map<string, string[]>();
  const lines = rawHeaders.replace(/\r\n/g, '\n').split('\n');
  let currentKey = '';
  let currentVal = '';
  const flush = () => {
    if (!currentKey) return;
    const key = currentKey.toLowerCase();
    const list = headers.get(key) ?? [];
    list.push(decodeMimeWords(currentVal.trim()));
    headers.set(key, list);
  };
  for (const line of lines) {
    if (/^[ \t]/.test(line) && currentKey) {
      currentVal += ` ${line.trim()}`;
    } else {
      flush();
      const idx = line.indexOf(':');
      if (idx > 0) {
        currentKey = line.slice(0, idx).trim();
        currentVal = line.slice(idx + 1).trim();
      } else {
        currentKey = '';
        currentVal = '';
      }
    }
  }
  flush();
  return headers;
}

function extractBodyFromEntity(raw: string): string {
  const sep = raw.indexOf('\r\n\r\n') >= 0 ? '\r\n\r\n' : '\n\n';
  const idx = raw.indexOf(sep);
  if (idx < 0) return raw.trim();
  const headers = parseHeaderBlock(raw.slice(0, idx));
  const body = raw.slice(idx + sep.length);
  const contentType = headers.get('content-type')?.[0] ?? 'text/plain';
  const transferEnc = headers.get('content-transfer-encoding')?.[0];

  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^\s;]+))/i);
  if (/^multipart\//i.test(contentType) && boundaryMatch) {
    const boundary = boundaryMatch[1] ?? boundaryMatch[2]!;
    const parts = body.split(`--${boundary}`).slice(1);
    let plainCandidate = '';
    let htmlCandidate = '';
    for (const part of parts) {
      if (part.startsWith('--')) break;
      const trimmed = part.replace(/^\r?\n/, '');
      const partSep = trimmed.indexOf('\r\n\r\n') >= 0 ? '\r\n\r\n' : '\n\n';
      const pIdx = trimmed.indexOf(partSep);
      if (pIdx < 0) continue;
      const pHeaders = parseHeaderBlock(trimmed.slice(0, pIdx));
      const pCt = pHeaders.get('content-type')?.[0] ?? 'text/plain';
      if (/^multipart\//i.test(pCt)) {
        const nested = extractBodyFromEntity(trimmed);
        if (nested && !plainCandidate) plainCandidate = nested;
      } else if (/^text\/plain/i.test(pCt) && !plainCandidate) {
        plainCandidate = decodeTransferBody(trimmed.slice(pIdx + partSep.length), pHeaders.get('content-transfer-encoding')?.[0]).trim();
      } else if (/^text\/html/i.test(pCt) && !htmlCandidate) {
        htmlCandidate = stripHtmlTags(decodeTransferBody(trimmed.slice(pIdx + partSep.length), pHeaders.get('content-transfer-encoding')?.[0]));
      }
    }
    return plainCandidate || htmlCandidate || '';
  }

  const decoded = decodeTransferBody(body, transferEnc);
  return /^text\/html/i.test(contentType) ? stripHtmlTags(decoded) : decoded.trim();
}

/** Parse a raw RFC 5322 email into IncomingSyncedEmail (preserving read state, marking links). */
export function parseRawEmailMessage(input: {
  raw: string;
  uid: number;
  flags: string[];
  internalDate?: string;
}): IncomingSyncedEmail {
  const sep = input.raw.indexOf('\r\n\r\n') >= 0 ? '\r\n\r\n' : '\n\n';
  const idx = input.raw.indexOf(sep);
  const headerPart = idx >= 0 ? input.raw.slice(0, idx) : input.raw;
  const headers = parseHeaderBlock(headerPart);

  const rawFrom = headers.get('from')?.[0] ?? 'unknown@example.invalid';
  const fromParsed = extractEmailAddress(rawFrom);
  const to = parseAddressList(headers.get('to') ?? []);
  const cc = parseAddressList(headers.get('cc') ?? []);
  const replyToRaw = headers.get('reply-to')?.[0];
  const subject = headers.get('subject')?.[0] ?? '(no subject)';
  const messageIdHeader = normaliseMessageId(headers.get('message-id')?.[0]);
  const inReplyTo = normaliseMessageId(headers.get('in-reply-to')?.[0]);
  const references = parseReferencesHeader(headers.get('references') ?? []);

  const dateRaw = headers.get('date')?.[0] ?? input.internalDate;
  const parsedMs = dateRaw ? Date.parse(dateRaw) : NaN;
  const receivedAt = Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : new Date().toISOString();

  const bodyText = extractBodyFromEntity(input.raw);
  const urlMatches = [...new Set(bodyText.match(/https?:\/\/[^\s<>)"']+/gi) ?? [])];
  const read = input.flags.some((f) => f.toLowerCase() === '\\seen');

  return {
    externalId: `uid:${input.uid}`,
    imapUid: input.uid,
    ...(messageIdHeader ? { messageIdHeader } : {}),
    ...(inReplyTo ? { inReplyTo } : {}),
    ...(references.length ? { references } : {}),
    from: fromParsed.address,
    ...(fromParsed.name ? { fromName: fromParsed.name } : {}),
    to,
    ...(cc.length ? { cc } : {}),
    ...(replyToRaw ? { replyTo: extractEmailAddress(replyToRaw).address } : {}),
    subject,
    receivedAt,
    bodyText,
    read,
    links: urlMatches.slice(0, 20).map((href) => ({ href })),
  };
}

class SocketReader {
  private buf = Buffer.alloc(0);
  private waiters: Array<() => void> = [];
  private closed = false;
  private err: Error | null = null;
  public socket: net.Socket | tls.TLSSocket;

  constructor(socket: net.Socket | tls.TLSSocket) {
    this.socket = socket;
    this.attach(socket);
  }

  private onData?: (chunk: Buffer) => void;
  private onError?: (e: unknown) => void;
  private onClose?: () => void;

  private attach(sock: net.Socket | tls.TLSSocket): void {
    this.onData = (chunk: Buffer) => {
      this.buf = Buffer.concat([this.buf, chunk]);
      this.wake();
    };
    this.onError = (e: unknown) => {
      this.err = e instanceof Error ? e : new Error(String(e));
      this.wake();
    };
    this.onClose = () => {
      this.closed = true;
      this.wake();
    };
    sock.on('data', this.onData);
    sock.on('error', this.onError);
    sock.on('close', this.onClose);
  }

  /**
   * Detach our stream listeners and clear buffered pre-TLS bytes BEFORE passing
   * the underlying TCP socket to `tls.connect({ socket })` for STARTTLS.
   */
  detachForUpgrade(): net.Socket | tls.TLSSocket {
    if (this.onData) this.socket.removeListener('data', this.onData);
    if (this.onError) this.socket.removeListener('error', this.onError);
    if (this.onClose) this.socket.removeListener('close', this.onClose);
    this.onData = undefined;
    this.onError = undefined;
    this.onClose = undefined;
    this.buf = Buffer.alloc(0);
    this.err = null;
    this.closed = false;
    return this.socket;
  }

  replaceSocket(next: tls.TLSSocket): void {
    this.detachForUpgrade();
    this.socket = next;
    this.buf = Buffer.alloc(0);
    this.closed = false;
    this.err = null;
    this.attach(next);
  }

  private wake(): void {
    const list = this.waiters.splice(0);
    for (const fn of list) fn();
  }

  private waitForData(timeoutMs: number): Promise<void> {
    if (this.err) return Promise.reject(this.err);
    if (this.closed) return Promise.reject(new Error('Connection closed unexpectedly by server.'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Timed out waiting for mail server response.'));
      }, timeoutMs);
      this.waiters.push(() => {
        clearTimeout(timer);
        if (this.err) reject(this.err);
        else resolve();
      });
    });
  }

  async readLine(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<string> {
    while (true) {
      const nl = this.buf.indexOf(0x0a);
      if (nl >= 0) {
        const line = this.buf.subarray(0, nl).toString('utf8').replace(/\r$/, '');
        this.buf = this.buf.subarray(nl + 1);
        return line;
      }
      await this.waitForData(timeoutMs);
    }
  }

  async readBytes(count: number, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Buffer> {
    while (this.buf.length < count) {
      await this.waitForData(timeoutMs);
    }
    const out = this.buf.subarray(0, count);
    this.buf = this.buf.subarray(count);
    return out;
  }

  write(data: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket.write(data, 'utf8', (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  close(): void {
    try {
      this.socket.end();
      this.socket.destroy();
    } catch {
      // ignore
    }
  }
}

async function openSocket(options: {
  host: string;
  port: number;
  useTls: boolean;
  allowInsecureLocalhost?: boolean;
  timeoutMs?: number;
}): Promise<SocketReader> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!options.useTls && !isLoopbackHost(options.host) && !options.allowInsecureLocalhost) {
    // STARTTLS callers open plain TCP first, then upgrade immediately.
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Connection timed out (${options.host}:${options.port})`));
    }, timeoutMs);
    const sock: net.Socket | tls.TLSSocket = options.useTls
      ? tls.connect({
          host: options.host,
          port: options.port,
          servername: net.isIP(options.host) ? undefined : options.host,
          rejectUnauthorized: !(isLoopbackHost(options.host) && options.allowInsecureLocalhost),
        })
      : net.createConnection({ host: options.host, port: options.port });

    const onReady = () => {
      clearTimeout(timer);
      sock.removeListener('error', onErr);
      resolve(new SocketReader(sock));
    };
    const onErr = (err: Error) => {
      clearTimeout(timer);
      reject(err);
    };
    sock.once('error', onErr);
    sock.once(options.useTls ? 'secureConnect' : 'connect', onReady);
  });
}

async function upgradeStartTls(
  reader: SocketReader,
  host: string,
  allowInsecureLocalhost?: boolean,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<void> {
  // Detach SocketReader listeners & clear pre-TLS buffer BEFORE starting the TLS handshake
  // so raw TLS handshake records are consumed exclusively by tls.TLSSocket.
  const plain = reader.detachForUpgrade() as net.Socket;
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const secure = tls.connect({
      socket: plain,
      servername: net.isIP(host) ? undefined : host,
      rejectUnauthorized: !(isLoopbackHost(host) && allowInsecureLocalhost),
    });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      secure.destroy();
      reject(new Error(`STARTTLS handshake timed out (${host})`));
    }, timeoutMs);
    const onErr = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };
    const onSecure = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      secure.removeListener('error', onErr);
      reader.replaceSocket(secure);
      resolve();
    };
    secure.once('error', onErr);
    secure.once('secureConnect', onSecure);
  });
}

type ImapResponseLine = { line: string; literals: string[] };

class ImapSession {
  private tagCounter = 0;

  constructor(private reader: SocketReader, private timeoutMs = DEFAULT_TIMEOUT_MS) {}

  async readGreeting(): Promise<string> {
    const line = await this.reader.readLine(this.timeoutMs);
    if (!/^\*\s+(?:OK|PREAUTH)/i.test(line)) {
      throw new Error(`Unexpected IMAP greeting: ${line}`);
    }
    return line;
  }

  async command(cmd: string): Promise<{ status: string; untagged: ImapResponseLine[] }> {
    const tag = `A${String(++this.tagCounter).padStart(4, '0')}`;
    await this.reader.write(`${tag} ${cmd}\r\n`);
    const untagged: ImapResponseLine[] = [];

    while (true) {
      let line = await this.reader.readLine(this.timeoutMs);
      const literals: string[] = [];

      // Read any IMAP literals `{NNN}` at end of line along with their continuation line
      while (true) {
        const litMatch = line.match(/\{(\d+)\}$/);
        if (!litMatch) break;
        const byteCount = parseInt(litMatch[1]!, 10);
        const litBuf = await this.reader.readBytes(byteCount, this.timeoutMs);
        literals.push(litBuf.toString('utf8'));
        const tail = await this.reader.readLine(this.timeoutMs);
        line = `${line} ${tail}`;
      }

      if (line.startsWith(`${tag} `)) {
        const rest = line.slice(tag.length + 1);
        if (!/^OK\b/i.test(rest)) {
          throw new Error(`IMAP command failed (${cmd.split(' ')[0]}): ${rest}`);
        }
        return { status: rest, untagged };
      }
      untagged.push({ line, literals });
    }
  }

  async close(): Promise<void> {
    try {
      await this.command('LOGOUT');
    } catch {
      // ignore logout errors
    }
    this.reader.close();
  }
}

async function openImapSession(
  config: ImapSmtpConnectionConfig,
  creds: EmailCredentials,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<ImapSession> {
  if (!config.imapTls && !config.imapStartTls && !isLoopbackHost(config.imapHost)) {
    throw new Error('Refusing unencrypted IMAP connection to a non-localhost server. Enable TLS or STARTTLS.');
  }
  const reader = await openSocket({
    host: config.imapHost,
    port: config.imapPort,
    useTls: config.imapTls,
    allowInsecureLocalhost: config.allowInsecureLocalhost,
    timeoutMs,
  });
  const imap = new ImapSession(reader, timeoutMs);
  try {
    await imap.readGreeting();
    if (!config.imapTls && config.imapStartTls) {
      await imap.command('STARTTLS');
      await upgradeStartTls(reader, config.imapHost, config.allowInsecureLocalhost);
    }
    await imap.command(`LOGIN ${quoteImap(creds.username || config.username)} ${quoteImap(creds.password)}`);
    return imap;
  } catch (err) {
    reader.close();
    throw err;
  }
}

/**
 * Strictly read-only IMAP sync: uses EXAMINE (RFC 3501 read-only) and BODY.PEEK[]
 * so mailbox `\Seen` / read flags are NEVER modified.
 */
export async function syncImapMailboxReadOnly(input: {
  config: ImapSmtpConnectionConfig;
  credentials: EmailCredentials;
  sinceUid?: number;
  limit?: number;
  timeoutMs?: number;
}): Promise<{ ok: true; messages: IncomingSyncedEmail[]; examinedReadOnly: true } | { ok: false; message: string }> {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const folder = input.config.mailboxFolder?.trim() || 'INBOX';
  let imap: ImapSession | null = null;
  try {
    imap = await openImapSession(input.config, input.credentials, timeoutMs);
    // EXAMINE opens mailbox in strictly READ-ONLY mode.
    await imap.command(`EXAMINE ${quoteImap(folder)}`);

    const searchCmd = input.sinceUid && input.sinceUid > 0
      ? `UID SEARCH UID ${input.sinceUid + 1}:*`
      : 'UID SEARCH ALL';
    const searched = await imap.command(searchCmd);
    const uids: number[] = [];
    for (const row of searched.untagged) {
      const m = row.line.match(/^\*\s+SEARCH\s*(.*)$/i);
      if (!m) continue;
      for (const token of m[1]!.trim().split(/\s+/)) {
        const n = Number(token);
        if (Number.isInteger(n) && n > 0 && (!input.sinceUid || n > input.sinceUid)) {
          uids.push(n);
        }
      }
    }

    if (uids.length === 0) {
      await imap.close();
      return { ok: true, messages: [], examinedReadOnly: true };
    }

    const limit = Math.max(1, Math.min(input.limit ?? 50, 200));
    const targetUids = uids.slice(-limit);
    const messages: IncomingSyncedEmail[] = [];

    // Fetch each message using BODY.PEEK[] so \Seen is guaranteed untouched.
    const fetched = await imap.command(`UID FETCH ${targetUids.join(',')} (UID FLAGS INTERNALDATE BODY.PEEK[])`);
    for (const row of fetched.untagged) {
      if (!/^\*\s+\d+\s+FETCH\b/i.test(row.line)) continue;
      const uidMatch = row.line.match(/\bUID\s+(\d+)/i);
      const flagsMatch = row.line.match(/\bFLAGS\s+\(([^)]*)\)/i);
      const dateMatch = row.line.match(/\bINTERNALDATE\s+"([^"]+)"/i);
      const uid = uidMatch ? Number(uidMatch[1]) : targetUids[messages.length] ?? messages.length + 1;
      const flags = flagsMatch ? flagsMatch[1]!.trim().split(/\s+/).filter(Boolean) : [];
      const raw = row.literals[0] ?? '';
      if (!raw) continue;
      messages.push(parseRawEmailMessage({ raw, uid, flags, internalDate: dateMatch?.[1] }));
    }

    await imap.close();
    return { ok: true, messages, examinedReadOnly: true };
  } catch (err) {
    if (imap) await imap.close();
    return {
      ok: false,
      message: sanitiseError(err, [input.credentials.password, input.credentials.smtpPassword ?? '']),
    };
  }
}

class SmtpSession {
  constructor(private reader: SocketReader, private timeoutMs = DEFAULT_TIMEOUT_MS) {}

  async readReply(): Promise<{ code: number; lines: string[] }> {
    const lines: string[] = [];
    while (true) {
      const line = await this.reader.readLine(this.timeoutMs);
      lines.push(line);
      const m = line.match(/^(\d{3})([ -])(.*)$/);
      if (!m) throw new Error(`Malformed SMTP response: ${line}`);
      if (m[2] === ' ') {
        return { code: Number(m[1]), lines };
      }
    }
  }

  async command(cmd: string, expectedCodes: number[]): Promise<{ code: number; lines: string[] }> {
    await this.reader.write(`${cmd}\r\n`);
    const reply = await this.readReply();
    if (!expectedCodes.includes(reply.code)) {
      throw new Error(`SMTP error ${reply.code}: ${reply.lines.join(' ')}`);
    }
    return reply;
  }

  async close(): Promise<void> {
    try {
      await this.command('QUIT', [221, 250]);
    } catch {
      // ignore
    }
    this.reader.close();
  }
}

async function openAuthenticatedSmtp(
  config: ImapSmtpConnectionConfig,
  creds: EmailCredentials,
  clientDomain: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<SmtpSession> {
  if (!config.smtpTls && !config.smtpStartTls && !isLoopbackHost(config.smtpHost)) {
    throw new Error('Refusing unencrypted SMTP connection to a non-localhost server. Enable TLS or STARTTLS.');
  }
  const reader = await openSocket({
    host: config.smtpHost,
    port: config.smtpPort,
    useTls: config.smtpTls,
    allowInsecureLocalhost: config.allowInsecureLocalhost,
    timeoutMs,
  });
  const smtp = new SmtpSession(reader, timeoutMs);
  try {
    const greeting = await smtp.readReply();
    if (greeting.code !== 220) {
      throw new Error(`Unexpected SMTP greeting (${greeting.code}): ${greeting.lines.join(' ')}`);
    }
    let ehlo = await smtp.command(`EHLO ${clientDomain}`, [250]);
    const advertisesStartTls = ehlo.lines.some((l) => /STARTTLS/i.test(l));
    if (!config.smtpTls && (config.smtpStartTls || (advertisesStartTls && !isLoopbackHost(config.smtpHost)))) {
      await smtp.command('STARTTLS', [220]);
      await upgradeStartTls(reader, config.smtpHost, config.allowInsecureLocalhost);
      ehlo = await smtp.command(`EHLO ${clientDomain}`, [250]);
    }

    const authUser = creds.username || config.username;
    const authPass = creds.smtpPassword || creds.password;
    const authLine = ehlo.lines.find((l) => /\bAUTH\b/i.test(l)) ?? '';
    if (/\bPLAIN\b/i.test(authLine) || !/\bLOGIN\b/i.test(authLine)) {
      const token = Buffer.from(`\u0000${authUser}\u0000${authPass}`, 'utf8').toString('base64');
      await smtp.command(`AUTH PLAIN ${token}`, [235]);
    } else {
      await smtp.command('AUTH LOGIN', [334]);
      await smtp.command(Buffer.from(authUser, 'utf8').toString('base64'), [334]);
      await smtp.command(Buffer.from(authPass, 'utf8').toString('base64'), [235]);
    }
    return smtp;
  } catch (err) {
    reader.close();
    throw err;
  }
}

function buildRfc5322Message(input: {
  fromAddress: string;
  fromDisplayName?: string;
  to: string[];
  cc?: string[];
  subject: string;
  bodyText: string;
  messageIdHeader: string;
  inReplyTo?: string;
  references?: string[];
  dateIso?: string;
}): string {
  const fromHeader = input.fromDisplayName?.trim()
    ? `"${input.fromDisplayName.replace(/"/g, '\\"')}" <${input.fromAddress}>`
    : input.fromAddress;
  const dateHeader = new Date(input.dateIso ?? Date.now()).toUTCString();
  const headers: string[] = [
    `From: ${fromHeader}`,
    `To: ${input.to.join(', ')}`,
    ...(input.cc?.length ? [`Cc: ${input.cc.join(', ')}`] : []),
    `Subject: ${input.subject.replace(/\r?\n/g, ' ')}`,
    `Date: ${dateHeader}`,
    `Message-ID: ${input.messageIdHeader}`,
    ...(input.inReplyTo ? [`In-Reply-To: ${input.inReplyTo}`] : []),
    ...(input.references?.length ? [`References: ${input.references.join(' ')}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: 8bit',
  ];
  const bodyNormalized = input.bodyText.replace(/\r?\n/g, '\r\n');
  // RFC 5321 dot-stuffing
  const stuffed = bodyNormalized.replace(/(^|\r\n)\./g, '$1..');
  return `${headers.join('\r\n')}\r\n\r\n${stuffed}\r\n`;
}

/**
 * Send one human-approved email via SMTP with RFC 5322 threading headers (`In-Reply-To`, `References`).
 * Must ONLY be called after HITL gate verification (`origin: 'human'`).
 */
export async function sendSmtpEmail(input: {
  config: ImapSmtpConnectionConfig;
  credentials: EmailCredentials;
  fromAddress: string;
  fromDisplayName?: string;
  to: string[];
  cc?: string[];
  subject: string;
  bodyText: string;
  inReplyTo?: string;
  references?: string[];
  timeoutMs?: number;
}): Promise<{ ok: true; messageIdHeader: string; serverResponse: string } | { ok: false; message: string }> {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const domain = input.fromAddress.split('@')[1] || 'localhost';
  const messageIdHeader = `<${randomUUID()}@${domain}>`;
  let smtp: SmtpSession | null = null;
  try {
    smtp = await openAuthenticatedSmtp(input.config, input.credentials, domain, timeoutMs);
    await smtp.command(`MAIL FROM:<${input.fromAddress}>`, [250]);
    const recipients = [...new Set([...input.to, ...(input.cc ?? [])])];
    for (const rcpt of recipients) {
      await smtp.command(`RCPT TO:<${rcpt}>`, [250, 251]);
    }
    await smtp.command('DATA', [354]);
    const payload = buildRfc5322Message({
      fromAddress: input.fromAddress,
      fromDisplayName: input.fromDisplayName,
      to: input.to,
      cc: input.cc,
      subject: input.subject,
      bodyText: input.bodyText,
      messageIdHeader,
      inReplyTo: input.inReplyTo,
      references: input.references,
    });
    const dataReply = await smtp.command(`${payload}.`, [250]);
    await smtp.close();
    return { ok: true, messageIdHeader, serverResponse: dataReply.lines.join(' ') };
  } catch (err) {
    if (smtp) await smtp.close();
    return {
      ok: false,
      message: sanitiseError(err, [input.credentials.password, input.credentials.smtpPassword ?? '']),
    };
  }
}

/** Test IMAP (read-only EXAMINE) and SMTP (EHLO + AUTH, no mail sent) connectivity. */
export async function testImapSmtpConnection(input: {
  config: ImapSmtpConnectionConfig;
  credentials: EmailCredentials;
  fromAddress: string;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  imapOk: boolean;
  smtpOk: boolean;
  imapDetail: string;
  smtpDetail: string;
  message: string;
}> {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const secrets = [input.credentials.password, input.credentials.smtpPassword ?? ''];
  let imapOk = false;
  let imapDetail = '';
  let smtpOk = false;
  let smtpDetail = '';

  let imap: ImapSession | null = null;
  try {
    imap = await openImapSession(input.config, input.credentials, timeoutMs);
    const folder = input.config.mailboxFolder?.trim() || 'INBOX';
    const ex = await imap.command(`EXAMINE ${quoteImap(folder)}`);
    imapOk = true;
    imapDetail = `IMAP OK (${folder}, read-only EXAMINE: ${ex.status})`;
    await imap.close();
  } catch (err) {
    if (imap) await imap.close();
    imapDetail = `IMAP failed: ${sanitiseError(err, secrets)}`;
  }

  let smtp: SmtpSession | null = null;
  try {
    const domain = input.fromAddress.split('@')[1] || 'localhost';
    smtp = await openAuthenticatedSmtp(input.config, input.credentials, domain, timeoutMs);
    smtpOk = true;
    smtpDetail = 'SMTP OK (authenticated, no email sent)';
    await smtp.close();
  } catch (err) {
    if (smtp) await smtp.close();
    smtpDetail = `SMTP failed: ${sanitiseError(err, secrets)}`;
  }

  const ok = imapOk && smtpOk;
  return {
    ok,
    imapOk,
    smtpOk,
    imapDetail,
    smtpDetail,
    message: ok ? `${imapDetail}; ${smtpDetail}` : `${imapDetail}; ${smtpDetail}`,
  };
}
