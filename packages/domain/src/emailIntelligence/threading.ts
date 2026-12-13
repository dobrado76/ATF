import { createHash } from 'node:crypto';
import type { EmailDraft, EmailIntelligenceStore, EmailMessage } from './types.js';

/** Normalise an RFC 5322 Message-ID into `<id@host>` form. */
export function normaliseMessageId(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const bracketed = trimmed.match(/<[^>]+>/);
  if (bracketed) return bracketed[0];
  return `<${trimmed.replace(/^<+|>+$/g, '')}>`;
}

/** Parse RFC 5322 References header into ordered unique `<id@host>` tokens. */
export function parseReferencesHeader(raw?: string | string[]): string[] {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const chunk of list) {
    const matches = chunk.match(/<[^>]+>/g);
    const tokens = matches ?? chunk.split(/\s+/).filter(Boolean);
    for (const token of tokens) {
      const norm = normaliseMessageId(token);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        out.push(norm);
      }
    }
  }
  return out;
}

/** Strip Re:/Fwd:/Fw: prefixes for fallback subject-based thread grouping. */
export function normaliseSubjectForThread(subject: string): string {
  return subject
    .replace(/^(?:\s*(?:re|fwd|fw)\s*(?:\[\d+\])?:\s*)+/i, '')
    .trim()
    .toLowerCase();
}

/** Extract clean email address and optional display name from a header value. */
export function extractEmailAddress(raw: string): { address: string; name?: string } {
  const trimmed = raw.trim();
  const angle = trimmed.match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/);
  if (angle) {
    const name = angle[1]!.replace(/^["']|["']$/g, '').trim();
    return { address: angle[2]!.trim().toLowerCase(), ...(name ? { name } : {}) };
  }
  const plain = trimmed.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (plain) return { address: plain[0].toLowerCase() };
  return { address: trimmed.toLowerCase() };
}

/** Parse a comma-separated recipient header into clean addresses. */
export function parseAddressList(raw?: string | string[]): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(',');
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const { address } = extractEmailAddress(item);
    if (address && address.includes('@') && !seen.has(address)) {
      seen.add(address);
      out.push(address);
    }
  }
  return out;
}

/** Resolve or mint a deterministic threadId using RFC 5322 headers first, then subject fallback. */
export function resolveThreadId(
  store: Pick<EmailIntelligenceStore, 'messages'>,
  incoming: {
    messageIdHeader?: string;
    inReplyTo?: string;
    references?: string[];
    subject: string;
    threadId?: string;
  },
): string {
  if (incoming.threadId?.trim()) return incoming.threadId.trim();
  const msgId = normaliseMessageId(incoming.messageIdHeader);
  const inReplyTo = normaliseMessageId(incoming.inReplyTo);
  const refs = parseReferencesHeader(incoming.references);
  const candidates = new Set<string>([
    ...(msgId ? [msgId] : []),
    ...(inReplyTo ? [inReplyTo] : []),
    ...refs,
  ]);

  if (candidates.size > 0) {
    for (const existing of store.messages) {
      if (!existing.threadId) continue;
      const existingIds = new Set<string>([
        ...(existing.messageIdHeader ? [normaliseMessageId(existing.messageIdHeader)!] : []),
        ...(existing.inReplyTo ? [normaliseMessageId(existing.inReplyTo)!] : []),
        ...parseReferencesHeader(existing.references),
      ]);
      for (const token of candidates) {
        if (existingIds.has(token)) return existing.threadId;
      }
    }
  }

  const normSubject = normaliseSubjectForThread(incoming.subject);
  if (normSubject && (inReplyTo || refs.length > 0 || /^\s*(re|fwd|fw):/i.test(incoming.subject))) {
    const bySubject = store.messages.find(
      (m) => m.threadId && normaliseSubjectForThread(m.subject) === normSubject,
    );
    if (bySubject?.threadId) return bySubject.threadId;
  }

  const rootSeed = refs[0] ?? inReplyTo ?? msgId ?? (normSubject || incoming.subject || 'thread');
  const hash = createHash('sha256').update(rootSeed).digest('hex').slice(0, 12);
  return `thr-${hash}`;
}

/** Build RFC 5322 reply headers & recipient defaults from a parent message. */
export function buildReplyHeaders(
  parent: EmailMessage,
  accountAddress?: string,
): {
  to: string[];
  subject: string;
  inReplyTo?: string;
  references: string[];
  threadId: string;
} {
  const parentMsgId = normaliseMessageId(parent.messageIdHeader);
  const refs = parseReferencesHeader([
    ...(parent.references ?? []),
    ...(parent.inReplyTo ? [parent.inReplyTo] : []),
    ...(parentMsgId ? [parentMsgId] : []),
  ]);
  const self = accountAddress?.trim().toLowerCase();
  const replyCandidate = parent.replyTo || parent.from;
  const replyToAddr = extractEmailAddress(replyCandidate).address;
  const to =
    replyToAddr && replyToAddr !== self
      ? [replyToAddr]
      : parent.to.map((addr) => extractEmailAddress(addr).address).filter((addr) => addr && addr !== self);
  const subject = /^\s*re:/i.test(parent.subject) ? parent.subject : `Re: ${parent.subject}`;
  const threadId = parent.threadId ?? resolveThreadId({ messages: [parent] }, {
    messageIdHeader: parent.messageIdHeader,
    inReplyTo: parent.inReplyTo,
    references: parent.references,
    subject: parent.subject,
  });
  return {
    to: to.length ? to : [replyToAddr].filter(Boolean),
    subject,
    ...(parentMsgId ? { inReplyTo: parentMsgId } : {}),
    references: refs,
    threadId,
  };
}

/**
 * Canonical HITL payload material for an outbound email draft.
 * Any edit to recipient, subject, body, thread headers, account, or linked lead
 * produces a different digest and invalidates prior approval.
 */
export function emailDraftHitlMaterial(draft: Pick<
  EmailDraft,
  'accountId' | 'to' | 'cc' | 'subject' | 'bodyText' | 'inReplyTo' | 'references' | 'threadId' | 'leadId'
>): Record<string, unknown> {
  return {
    accountId: draft.accountId,
    to: [...draft.to],
    cc: [...draft.cc],
    subject: draft.subject,
    bodyText: draft.bodyText,
    inReplyTo: draft.inReplyTo ?? null,
    references: [...draft.references],
    threadId: draft.threadId ?? null,
    leadId: draft.leadId ?? null,
  };
}
