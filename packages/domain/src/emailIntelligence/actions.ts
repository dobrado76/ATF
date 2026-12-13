import { createHash } from 'node:crypto';
import path from 'node:path';
import { classifyEmailMessage } from './classify.js';
import { buildDemoEmailIntelStore } from './fixtures.js';
import {
  buildFollowBackProposal,
  buildResearchEngagement,
  proposeChannelOpportunityFromEmail,
} from './opportunities.js';
import { buildRelationshipRadar } from './radar.js';
import {
  appendAudit,
  readEmailIntelStore,
  removeAccount,
  upsertAccount,
  upsertEmailDraft,
  upsertEngagement,
  upsertMessage,
  upsertSocialEvent,
  writeEmailIntelStore,
} from './records.js';
import { extractSocialEvents, normaliseEmailLinks } from './social.js';
import {
  buildReplyHeaders,
  extractEmailAddress,
  normaliseMessageId,
  parseAddressList,
  parseReferencesHeader,
  resolveThreadId,
} from './threading.js';
import type {
  EmailAccount,
  EmailDraft,
  EmailDraftStatus,
  EmailMessage,
  ImapSmtpConnectionConfig,
  MailboxLabel,
} from './types.js';

function libraryIdFrom(root: string, explicit?: string): string {
  return explicit?.trim() || path.basename(root);
}

function stableId(prefix: string, seed: string): string {
  return `${prefix}-${createHash('sha256').update(seed).digest('hex').slice(0, 12)}`;
}

export function listEmailIntelligence(libraryRoot: string) {
  const store = readEmailIntelStore(libraryRoot);
  const imapCount = store.accounts.filter((a) => a.provider === 'imap_smtp' || a.provider === 'imap').length;
  return {
    ok: true as const,
    accounts: store.accounts,
    messages: store.messages,
    drafts: store.drafts ?? [],
    socialEvents: store.socialEvents,
    engagements: store.engagements,
    prefs: store.prefs,
    radar: buildRelationshipRadar(store),
    honesty: imapCount > 0
      ? `Email Intelligence: ${imapCount} IMAP/SMTP mailbox(es) configured alongside fixture accounts. IMAP sync is strictly read-only (never marks messages read). Outbound email requires explicit Human-in-the-Loop approval. Gmail/Outlook OAuth and live social follow APIs remain deferred.`
      : 'Email Intelligence: connect one or more IMAP/SMTP business mailboxes or inspect fixture accounts. IMAP sync is read-only and never marks messages read. Outbound email requires HITL approval. Gmail/Outlook OAuth and live social follow APIs remain deferred.',
  };
}

export function getEmailMessage(libraryRoot: string, messageId: string) {
  const store = readEmailIntelStore(libraryRoot);
  const message = store.messages.find((m) => m.id === messageId);
  if (!message) return { ok: false as const, message: `Message not found: ${messageId}` };
  const socialEvents = store.socialEvents.filter((e) => e.messageId === messageId);
  const engagements = store.engagements.filter((e) => e.messageId === messageId);
  const threadMessages = message.threadId
    ? store.messages
      .filter((m) => m.threadId === message.threadId)
      .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
    : [message];
  const drafts = (store.drafts ?? []).filter(
    (d) => d.replyToMessageId === messageId || (message.threadId && d.threadId === message.threadId),
  );
  return { ok: true as const, message, threadMessages, drafts, socialEvents, engagements };
}

export function getEmailThread(libraryRoot: string, threadId: string) {
  const store = readEmailIntelStore(libraryRoot);
  const messages = store.messages
    .filter((m) => m.threadId === threadId)
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  const drafts = (store.drafts ?? []).filter((d) => d.threadId === threadId);
  return { ok: true as const, threadId, messages, drafts };
}

export function ensureDemoMailbox(
  libraryRoot: string,
  input: { libraryId?: string; flavour: 'emberforge' | 'meridian' | 'watershed' },
) {
  const now = new Date().toISOString();
  const existing = readEmailIntelStore(libraryRoot, now);
  if (existing.messages.length || existing.accounts.length) {
    return { ok: true as const, store: existing, seeded: false };
  }
  const store = buildDemoEmailIntelStore({
    libraryId: libraryIdFrom(libraryRoot, input.libraryId),
    now,
    flavour: input.flavour,
  });
  writeEmailIntelStore(libraryRoot, store);
  return { ok: true as const, store, seeded: true };
}

export function upsertImapSmtpAccount(
  libraryRoot: string,
  input: {
    id?: string;
    libraryId?: string;
    label: string;
    address: string;
    displayName?: string;
    imapHost: string;
    imapPort?: number;
    imapTls?: boolean;
    imapStartTls?: boolean;
    smtpHost: string;
    smtpPort?: number;
    smtpTls?: boolean;
    smtpStartTls?: boolean;
    username?: string;
    mailboxFolder?: string;
    credentialRef?: string;
    hasStoredCredentials?: boolean;
    allowInsecureLocalhost?: boolean;
    status?: EmailAccount['status'];
    now?: string;
  },
) {
  const now = input.now ?? new Date().toISOString();
  const address = extractEmailAddress(input.address).address;
  if (!address || !address.includes('@')) {
    return { ok: false as const, message: 'A valid email address is required.' };
  }
  if (!input.imapHost.trim() || !input.smtpHost.trim()) {
    return { ok: false as const, message: 'Both IMAP host and SMTP host are required.' };
  }
  let store = readEmailIntelStore(libraryRoot, now);
  const existing = input.id
    ? store.accounts.find((a) => a.id === input.id)
    : store.accounts.find((a) => a.address.toLowerCase() === address && a.provider === 'imap_smtp');
  const id = existing?.id ?? input.id?.trim() ?? stableId('acct-imap', `${address}|${input.imapHost.trim().toLowerCase()}`);
  const credentialRef = input.credentialRef?.trim() || existing?.connection?.credentialRef || id;

  const connection: ImapSmtpConnectionConfig = {
    imapHost: input.imapHost.trim(),
    imapPort: Number(input.imapPort ?? 993),
    imapTls: input.imapTls !== false,
    ...(input.imapStartTls ? { imapStartTls: true } : {}),
    smtpHost: input.smtpHost.trim(),
    smtpPort: Number(input.smtpPort ?? 465),
    smtpTls: input.smtpTls !== false,
    ...(input.smtpStartTls ? { smtpStartTls: true } : {}),
    username: input.username?.trim() || address,
    mailboxFolder: input.mailboxFolder?.trim() || 'INBOX',
    credentialRef,
    hasStoredCredentials: input.hasStoredCredentials ?? existing?.connection?.hasStoredCredentials ?? false,
    ...(input.allowInsecureLocalhost ? { allowInsecureLocalhost: true } : {}),
  };

  const account: EmailAccount = {
    id,
    label: input.label.trim() || address,
    address,
    ...(input.displayName?.trim() ? { displayName: input.displayName.trim() } : existing?.displayName ? { displayName: existing.displayName } : {}),
    provider: 'imap_smtp',
    libraryId: libraryIdFrom(libraryRoot, input.libraryId ?? existing?.libraryId),
    status: input.status ?? existing?.status ?? 'connected',
    oauthReady: false,
    imapSmtpReady: true,
    connection,
    syncMode: existing?.syncMode ?? 'manual',
    automationMode: existing?.automationMode ?? 'suggest',
    lastSyncAt: existing?.lastSyncAt,
    lastSyncUid: existing?.lastSyncUid,
    lastTestAt: existing?.lastTestAt,
    lastTestResult: existing?.lastTestResult ?? 'untested',
    lastTestMessage: existing?.lastTestMessage,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  store = upsertAccount(store, account, now);
  store = appendAudit(store, {
    at: now,
    actor: 'email-intelligence',
    event: existing ? 'account_updated' : 'account_added',
    detail: `${account.id} (${account.address})`,
  });
  writeEmailIntelStore(libraryRoot, store);
  return { ok: true as const, account };
}

export function setEmailAccountStatus(
  libraryRoot: string,
  input: { accountId: string; status: EmailAccount['status']; lastTestResult?: EmailAccount['lastTestResult']; lastTestMessage?: string; now?: string },
) {
  const now = input.now ?? new Date().toISOString();
  let store = readEmailIntelStore(libraryRoot, now);
  const existing = store.accounts.find((a) => a.id === input.accountId);
  if (!existing) return { ok: false as const, message: `Account not found: ${input.accountId}` };
  const next: EmailAccount = {
    ...existing,
    status: input.status,
    ...(input.lastTestResult ? { lastTestResult: input.lastTestResult, lastTestAt: now } : {}),
    ...(input.lastTestMessage !== undefined ? { lastTestMessage: input.lastTestMessage } : {}),
    updatedAt: now,
  };
  store = upsertAccount(store, next, now);
  store = appendAudit(store, {
    at: now,
    actor: 'email-intelligence',
    event: `account_status_${input.status}`,
    detail: existing.id,
  });
  writeEmailIntelStore(libraryRoot, store);
  return { ok: true as const, account: next };
}

export function deleteEmailAccount(libraryRoot: string, accountId: string, now = new Date().toISOString()) {
  let store = readEmailIntelStore(libraryRoot, now);
  const existing = store.accounts.find((a) => a.id === accountId);
  if (!existing) return { ok: false as const, message: `Account not found: ${accountId}` };
  store = removeAccount(store, accountId, now);
  store = appendAudit(store, {
    at: now,
    actor: 'email-intelligence',
    event: 'account_removed',
    detail: `${existing.id} (${existing.address})`,
  });
  writeEmailIntelStore(libraryRoot, store);
  return { ok: true as const, removedAccountId: accountId, credentialRef: existing.connection?.credentialRef };
}

export type IncomingSyncedEmail = {
  externalId: string;
  imapUid?: number;
  messageIdHeader?: string;
  inReplyTo?: string;
  references?: string[];
  from: string;
  fromName?: string;
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  receivedAt: string;
  bodyText: string;
  read: boolean;
  labels?: MailboxLabel[];
  links?: Array<{ href: string; text?: string }>;
};

/**
 * Persist read-only synced messages from an IMAP fetch.
 * Resolves RFC 5322 threads, marks body content untrusted, preserves server read state,
 * and classifies deterministically without modifying read flags.
 */
export function recordSyncedMessages(
  libraryRoot: string,
  input: {
    accountId: string;
    messages: IncomingSyncedEmail[];
    now?: string;
  },
) {
  const now = input.now ?? new Date().toISOString();
  let store = readEmailIntelStore(libraryRoot, now);
  const account = store.accounts.find((a) => a.id === input.accountId);
  if (!account) return { ok: false as const, message: `Account not found: ${input.accountId}` };

  const newMessages: EmailMessage[] = [];
  let maxUid = account.lastSyncUid ?? 0;

  for (const raw of input.messages) {
    if (raw.imapUid && raw.imapUid > maxUid) maxUid = raw.imapUid;
    const normMsgId = normaliseMessageId(raw.messageIdHeader);
    const duplicate = store.messages.find(
      (m) =>
        m.accountId === account.id &&
        (m.externalId === raw.externalId || (normMsgId && normaliseMessageId(m.messageIdHeader) === normMsgId)),
    );
    if (duplicate) continue;

    const fromParsed = extractEmailAddress(raw.from);
    const refs = parseReferencesHeader(raw.references);
    const inReplyTo = normaliseMessageId(raw.inReplyTo);
    const threadId = resolveThreadId(store, {
      messageIdHeader: normMsgId,
      inReplyTo,
      references: refs,
      subject: raw.subject,
    });
    const isOutbound = fromParsed.address === account.address.toLowerCase();
    const bodyText = raw.bodyText ?? '';
    const snippet = bodyText.replace(/\s+/g, ' ').trim().slice(0, 180) || raw.subject;
    const msgId = stableId('mail', `${account.id}|${raw.externalId}|${normMsgId ?? raw.receivedAt}`);
    const base: EmailMessage = {
      id: msgId,
      accountId: account.id,
      externalId: raw.externalId,
      ...(raw.imapUid !== undefined ? { imapUid: raw.imapUid } : {}),
      ...(normMsgId ? { messageIdHeader: normMsgId } : {}),
      ...(inReplyTo ? { inReplyTo } : {}),
      ...(refs.length ? { references: refs } : {}),
      threadId,
      direction: isOutbound ? 'outbound' : 'inbound',
      from: fromParsed.address,
      ...(raw.fromName || fromParsed.name ? { fromName: raw.fromName || fromParsed.name } : {}),
      to: parseAddressList(raw.to),
      ...(raw.cc?.length ? { cc: parseAddressList(raw.cc) } : {}),
      ...(raw.replyTo ? { replyTo: extractEmailAddress(raw.replyTo).address } : {}),
      subject: raw.subject || '(no subject)',
      receivedAt: raw.receivedAt || now,
      snippet,
      bodyText,
      contentUntrusted: true,
      labels: raw.labels ?? (isOutbound ? ['sent'] : ['inbox']),
      read: Boolean(raw.read),
      links: normaliseEmailLinks(raw.links ?? []),
      createdAt: now,
      updatedAt: now,
    };
    const classified: EmailMessage = {
      ...base,
      classification: classifyEmailMessage(base, now),
    };
    store = upsertMessage(store, classified, now);
    for (const event of extractSocialEvents(classified, now)) {
      store = upsertSocialEvent(store, event, now);
    }
    newMessages.push(classified);
  }

  const nextAccount: EmailAccount = {
    ...account,
    status: account.status === 'error' ? 'connected' : account.status,
    lastSyncAt: now,
    ...(maxUid > 0 ? { lastSyncUid: maxUid } : {}),
    updatedAt: now,
  };
  store = upsertAccount(store, nextAccount, now);
  store = appendAudit(store, {
    at: now,
    actor: 'email-intelligence',
    event: 'mailbox_synced_readonly',
    detail: `${account.id}: +${newMessages.length} message(s); read flags unmodified`,
  });
  writeEmailIntelStore(libraryRoot, store);
  return {
    ok: true as const,
    account: nextAccount,
    newMessages,
    syncedCount: newMessages.length,
    totalMessages: store.messages.filter((m) => m.accountId === account.id).length,
  };
}

export function prepareEmailReply(
  libraryRoot: string,
  input: {
    messageId: string;
    bodyText: string;
    subject?: string;
    to?: string[];
    cc?: string[];
    accountId?: string;
    leadId?: string;
    preparedBy?: string;
    hitlActionId?: string;
    now?: string;
  },
) {
  const now = input.now ?? new Date().toISOString();
  let store = readEmailIntelStore(libraryRoot, now);
  const parent = store.messages.find((m) => m.id === input.messageId);
  if (!parent) return { ok: false as const, message: `Message not found: ${input.messageId}` };
  const bodyText = input.bodyText.trim();
  if (!bodyText) return { ok: false as const, message: 'Reply bodyText cannot be empty.' };

  const accountId = input.accountId?.trim() || parent.accountId;
  const account = store.accounts.find((a) => a.id === accountId);
  if (!account) return { ok: false as const, message: `Account not found: ${accountId}` };

  const headers = buildReplyHeaders(parent, account.address);
  const to = input.to?.length ? parseAddressList(input.to) : headers.to;
  if (!to.length) return { ok: false as const, message: 'No valid recipient address for reply.' };

  const draft: EmailDraft = {
    id: stableId('edraft', `reply|${parent.id}|${now}|${bodyText.slice(0, 64)}`),
    accountId: account.id,
    kind: 'reply',
    to,
    cc: parseAddressList(input.cc ?? []),
    subject: input.subject?.trim() || headers.subject,
    bodyText,
    replyToMessageId: parent.id,
    ...(headers.inReplyTo ? { inReplyTo: headers.inReplyTo } : {}),
    references: headers.references,
    threadId: headers.threadId,
    ...(input.leadId?.trim() ? { leadId: input.leadId.trim() } : parent.linkedLeadId ? { leadId: parent.linkedLeadId } : {}),
    ...(input.hitlActionId ? { hitlActionId: input.hitlActionId } : {}),
    status: input.hitlActionId ? 'pending_approval' : 'draft',
    preparedBy: input.preparedBy?.trim() || 'email-intelligence',
    createdAt: now,
    updatedAt: now,
  };

  store = upsertEmailDraft(store, draft, now);
  store = appendAudit(store, {
    at: now,
    actor: draft.preparedBy,
    event: 'reply_draft_prepared',
    detail: `${draft.id} → ${draft.to.join(', ')} (HITL required before send)`,
  });
  writeEmailIntelStore(libraryRoot, store);
  return {
    ok: true as const,
    draft,
    requiresHitl: true as const,
    sent: false as const,
  };
}

export function prepareEmailCompose(
  libraryRoot: string,
  input: {
    accountId?: string;
    to: string[] | string;
    cc?: string[] | string;
    subject: string;
    bodyText: string;
    threadId?: string;
    inReplyTo?: string;
    references?: string[];
    leadId?: string;
    preparedBy?: string;
    hitlActionId?: string;
    now?: string;
  },
) {
  const now = input.now ?? new Date().toISOString();
  let store = readEmailIntelStore(libraryRoot, now);
  const account = input.accountId
    ? store.accounts.find((a) => a.id === input.accountId)
    : store.accounts.find((a) => a.provider === 'imap_smtp' && a.status === 'connected') ?? store.accounts[0];
  if (!account) return { ok: false as const, message: 'No email account configured. Add a mailbox first.' };

  const to = parseAddressList(input.to);
  if (!to.length) return { ok: false as const, message: 'At least one valid recipient address is required.' };
  const subject = input.subject.trim();
  const bodyText = input.bodyText.trim();
  if (!subject) return { ok: false as const, message: 'Subject is required.' };
  if (!bodyText) return { ok: false as const, message: 'Body text is required.' };

  const refs = parseReferencesHeader(input.references);
  const inReplyTo = normaliseMessageId(input.inReplyTo);
  const threadId = input.threadId?.trim() || resolveThreadId(store, {
    inReplyTo,
    references: refs,
    subject,
  });

  const draft: EmailDraft = {
    id: stableId('edraft', `compose|${account.id}|${to.join(',')}|${now}|${subject}`),
    accountId: account.id,
    kind: 'compose',
    to,
    cc: parseAddressList(input.cc),
    subject,
    bodyText,
    ...(inReplyTo ? { inReplyTo } : {}),
    references: refs,
    threadId,
    ...(input.leadId?.trim() ? { leadId: input.leadId.trim() } : {}),
    ...(input.hitlActionId ? { hitlActionId: input.hitlActionId } : {}),
    status: input.hitlActionId ? 'pending_approval' : 'draft',
    preparedBy: input.preparedBy?.trim() || 'email-intelligence',
    createdAt: now,
    updatedAt: now,
  };

  store = upsertEmailDraft(store, draft, now);
  store = appendAudit(store, {
    at: now,
    actor: draft.preparedBy,
    event: 'compose_draft_prepared',
    detail: `${draft.id} → ${draft.to.join(', ')} (HITL required before send)`,
  });
  writeEmailIntelStore(libraryRoot, store);
  return {
    ok: true as const,
    draft,
    requiresHitl: true as const,
    sent: false as const,
  };
}

export function updateEmailDraft(
  libraryRoot: string,
  input: {
    draftId: string;
    status?: EmailDraftStatus;
    hitlActionId?: string;
    sentAt?: string;
    sentMessageId?: string;
    sentMessageIdHeader?: string;
    lastError?: string;
    leadId?: string;
    now?: string;
  },
) {
  const now = input.now ?? new Date().toISOString();
  let store = readEmailIntelStore(libraryRoot, now);
  const existing = (store.drafts ?? []).find((d) => d.id === input.draftId);
  if (!existing) return { ok: false as const, message: `Draft not found: ${input.draftId}` };
  const next: EmailDraft = {
    ...existing,
    ...(input.status ? { status: input.status } : {}),
    ...(input.hitlActionId ? { hitlActionId: input.hitlActionId } : {}),
    ...(input.sentAt ? { sentAt: input.sentAt } : {}),
    ...(input.sentMessageId ? { sentMessageId: input.sentMessageId } : {}),
    ...(input.sentMessageIdHeader ? { sentMessageIdHeader: input.sentMessageIdHeader } : {}),
    ...(input.lastError !== undefined ? { lastError: input.lastError } : {}),
    ...(input.leadId ? { leadId: input.leadId } : {}),
    updatedAt: now,
  };
  store = upsertEmailDraft(store, next, now);
  writeEmailIntelStore(libraryRoot, store);
  return { ok: true as const, draft: next };
}

/** Record an outbound message after human-approved SMTP dispatch succeeded. */
export function recordOutboundSentMessage(
  libraryRoot: string,
  input: {
    draftId: string;
    messageIdHeader: string;
    sentAt?: string;
    actor?: string;
  },
) {
  const now = input.sentAt ?? new Date().toISOString();
  let store = readEmailIntelStore(libraryRoot, now);
  const draft = (store.drafts ?? []).find((d) => d.id === input.draftId);
  if (!draft) return { ok: false as const, message: `Draft not found: ${input.draftId}` };
  const account = store.accounts.find((a) => a.id === draft.accountId);
  if (!account) return { ok: false as const, message: `Account not found: ${draft.accountId}` };

  const normMsgId = normaliseMessageId(input.messageIdHeader) ?? `<${draft.id}@${account.address.split('@')[1] || 'local'}>`;
  const threadId = draft.threadId ?? resolveThreadId(store, {
    messageIdHeader: normMsgId,
    inReplyTo: draft.inReplyTo,
    references: draft.references,
    subject: draft.subject,
  });

  const sentMessage: EmailMessage = {
    id: stableId('mail-sent', `${draft.id}|${normMsgId}`),
    accountId: account.id,
    externalId: normMsgId,
    messageIdHeader: normMsgId,
    ...(draft.inReplyTo ? { inReplyTo: draft.inReplyTo } : {}),
    ...(draft.references.length ? { references: draft.references } : {}),
    threadId,
    direction: 'outbound',
    from: account.address,
    ...(account.displayName ? { fromName: account.displayName } : {}),
    to: draft.to,
    ...(draft.cc.length ? { cc: draft.cc } : {}),
    subject: draft.subject,
    receivedAt: now,
    snippet: draft.bodyText.replace(/\s+/g, ' ').trim().slice(0, 180),
    bodyText: draft.bodyText,
    contentUntrusted: true,
    labels: ['sent'],
    read: true,
    links: [],
    ...(draft.leadId ? { linkedLeadId: draft.leadId } : {}),
    createdAt: now,
    updatedAt: now,
  };

  const updatedDraft: EmailDraft = {
    ...draft,
    threadId,
    status: 'sent',
    sentAt: now,
    sentMessageId: sentMessage.id,
    sentMessageIdHeader: normMsgId,
    lastError: undefined,
    updatedAt: now,
  };

  store = upsertMessage(store, sentMessage, now);
  store = upsertEmailDraft(store, updatedDraft, now);
  store = appendAudit(store, {
    at: now,
    actor: input.actor ?? 'local-owner',
    event: 'email_sent_hitl_approved',
    detail: `${sentMessage.id} → ${draft.to.join(', ')} (thread ${threadId})`,
  });
  writeEmailIntelStore(libraryRoot, store);
  return { ok: true as const, message: sentMessage, draft: updatedDraft };
}

export function prepareEmailClassification(libraryRoot: string, messageId: string) {
  const now = new Date().toISOString();
  let store = readEmailIntelStore(libraryRoot, now);
  const current = store.messages.find((m) => m.id === messageId);
  if (!current) return { ok: false as const, message: `Message not found: ${messageId}` };
  const beforeRead = current.read;
  const classification = classifyEmailMessage(current, now);
  const next: EmailMessage = {
    ...current,
    classification,
    read: beforeRead,
    updatedAt: now,
  };
  store = upsertMessage(store, next, now);
  for (const event of extractSocialEvents(next, now)) {
    store = upsertSocialEvent(store, event, now);
  }
  store = appendAudit(store, {
    at: now,
    actor: 'email-intelligence',
    event: 'classified',
    detail: `${messageId} → ${classification.priority}; read unchanged=${!next.read || beforeRead === next.read}`,
  });
  writeEmailIntelStore(libraryRoot, store);
  return { ok: true as const, message: next, classification, readUnchanged: next.read === beforeRead };
}

export function prepareEmailMailboxAction(
  libraryRoot: string,
  input: { messageId: string; action: 'archive' | 'flag' | 'star' | 'mark_suspicious' | 'restore_inbox' },
) {
  const now = new Date().toISOString();
  let store = readEmailIntelStore(libraryRoot, now);
  const current = store.messages.find((m) => m.id === input.messageId);
  if (!current) return { ok: false as const, message: `Message not found: ${input.messageId}` };
  const labels = new Set(current.labels);
  if (input.action === 'archive') {
    labels.delete('inbox');
    labels.add('archived');
  } else if (input.action === 'restore_inbox') {
    labels.delete('archived');
    labels.add('inbox');
  } else if (input.action === 'flag') {
    labels.add('flagged');
    labels.add('follow_up');
  } else if (input.action === 'star') {
    labels.add('starred');
  } else if (input.action === 'mark_suspicious') {
    labels.add('suspicious');
  }
  const next: EmailMessage = {
    ...current,
    labels: [...labels] as MailboxLabel[],
    updatedAt: now,
  };
  store = upsertMessage(store, next, now);
  store = appendAudit(store, {
    at: now,
    actor: 'email-intelligence',
    event: `mailbox_${input.action}`,
    detail: input.messageId,
  });
  writeEmailIntelStore(libraryRoot, store);
  return { ok: true as const, message: next };
}

export function prepareSocialFollowProposal(
  libraryRoot: string,
  input: { messageId: string; relevanceNote?: string },
) {
  const now = new Date().toISOString();
  let store = readEmailIntelStore(libraryRoot, now);
  const message = store.messages.find((m) => m.id === input.messageId);
  if (!message) return { ok: false as const, message: `Message not found: ${input.messageId}` };
  let events = store.socialEvents.filter((e) => e.messageId === input.messageId && e.eventType === 'new_follower');
  if (!events.length) {
    for (const event of extractSocialEvents(message, now)) {
      store = upsertSocialEvent(store, event, now);
    }
    events = store.socialEvents.filter((e) => e.messageId === input.messageId && e.eventType === 'new_follower');
  }
  if (!events.length) return { ok: false as const, message: 'No new_follower social event on this message.' };
  const event = events[0]!;
  const proposal = buildFollowBackProposal({
    id: `eng-follow-${event.id}`,
    now,
    messageId: message.id,
    event,
    relevanceNote: input.relevanceNote?.trim()
      || 'Assess professional relevance before follow-back. Do not follow indiscriminately.',
  });
  store = upsertEngagement(store, proposal, now);
  store = appendAudit(store, {
    at: now,
    actor: 'email-intelligence',
    event: 'follow_back_proposed',
    detail: `${event.actorName} on ${event.platform}; executedExternally=false`,
  });
  writeEmailIntelStore(libraryRoot, store);
  return {
    ok: true as const,
    engagement: proposal,
    executedExternally: false as const,
    note: 'Proposal only. Live follow APIs not ready. HITL / manual completion required.',
  };
}

export function prepareEmailEngagementOpportunity(
  libraryRoot: string,
  input: { messageId: string; topic?: string },
) {
  const now = new Date().toISOString();
  let store = readEmailIntelStore(libraryRoot, now);
  const message = store.messages.find((m) => m.id === input.messageId);
  if (!message) return { ok: false as const, message: `Message not found: ${input.messageId}` };
  for (const event of extractSocialEvents(message, now)) {
    store = upsertSocialEvent(store, event, now);
  }
  const event = store.socialEvents.find((e) => e.messageId === message.id && (e.articleUrl || e.eventType === 'new_publication' || e.eventType === 'discussion'));
  const title = event?.articleTitle || message.subject;
  const articleUrl = event?.articleUrl || message.links.find((l) => l.kind === 'article')?.href;
  const engagement = buildResearchEngagement({
    id: `eng-research-${message.id}`,
    now,
    messageId: message.id,
    event,
    title: `Investigate: ${title}`,
    articleUrl,
    rationale: 'Source-grounded investigation candidate from email. Inspect actual source before campaign contribution. HITL required for public comments.',
    kind: event?.eventType === 'discussion' ? 'campaign_comment' : 'research_investigate',
  });
  const channel = proposeChannelOpportunityFromEmail({
    libraryRoot,
    id: `chop-email-${message.id}`,
    now,
    messageId: message.id,
    title,
    summary: message.snippet,
    topic: input.topic?.trim() || 'email-discovered engagement',
    articleUrl,
    engagementId: engagement.id,
  });
  engagement.channelOpportunityId = channel.opportunityId;
  store = upsertEngagement(store, engagement, now);
  store = appendAudit(store, {
    at: now,
    actor: 'email-intelligence',
    event: 'engagement_opportunity_proposed',
    detail: `${engagement.id} → channel:${channel.opportunityId}`,
  });
  writeEmailIntelStore(libraryRoot, store);
  return { ok: true as const, engagement, channel, executedExternally: false as const };
}

export function getRelationshipRadar(libraryRoot: string) {
  const store = readEmailIntelStore(libraryRoot);
  return { ok: true as const, radar: buildRelationshipRadar(store) };
}

export function searchEmailIntelligence(libraryRoot: string, query: string) {
  const store = readEmailIntelStore(libraryRoot);
  const q = query.trim().toLowerCase();
  const messages = store.messages.filter((m) => {
    if (!q) return m.labels.includes('inbox');
    const hay = `${m.subject} ${m.snippet} ${m.from} ${(m.classification?.categories ?? []).join(' ')}`.toLowerCase();
    if (/urgent|important|matter/.test(q)) {
      return m.classification?.priority === 'urgent' || m.classification?.priority === 'important';
    }
    if (/follow|social/.test(q)) {
      return (m.classification?.categories ?? []).includes('new_follower') || (m.classification?.categories ?? []).includes('social_notification');
    }
    if (/research|paper|article/.test(q)) {
      return (m.classification?.categories ?? []).includes('research_scientific');
    }
    if (/archive|low|promo|noise/.test(q)) {
      return m.classification?.priority === 'low' || (m.classification?.categories ?? []).includes('promotional');
    }
    if (/phish|suspicious|spam/.test(q)) {
      return m.classification?.priority === 'suspicious';
    }
    return hay.includes(q);
  });
  return {
    ok: true as const,
    answer: messages.length
      ? `Found ${messages.length} message(s) grounded in the Email Intelligence store:\n${messages.slice(0, 8).map((m) => `- ${m.id}: ${m.subject} [${m.classification?.priority ?? 'unclassified'}]`).join('\n')}`
      : 'No matching messages in the Email Intelligence store. Empty results are reported plainly.',
    messages: messages.slice(0, 20),
    drafts: (store.drafts ?? []).slice(0, 20),
    engagements: store.engagements.slice(0, 20),
    radar: buildRelationshipRadar(store).slice(0, 10),
  };
}
