import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  DEFAULT_EMAIL_INTEL_PREFS,
  EMAIL_INTEL_SCHEMA,
  EMAIL_INTEL_SCHEMA_VERSION,
  type EmailAccount,
  type EmailDraft,
  type EmailIntelligenceStore,
  type EmailMessage,
  type EngagementCandidate,
  type SocialEvent,
} from './types.js';

export function emailIntelRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'email-intelligence');
}

function storePath(libraryRoot: string): string {
  return path.join(emailIntelRoot(libraryRoot), 'registry.json');
}

/** Defence-in-depth: strip any accidental secret fields before canonical JSON persistence. */
function sanitiseAccount(account: EmailAccount): EmailAccount {
  const clone = { ...account } as Record<string, unknown>;
  for (const key of ['password', 'appPassword', 'secret', 'pass', 'smtpPassword', 'imapPassword', 'token']) {
    delete clone[key];
  }
  if (clone.connection && typeof clone.connection === 'object') {
    const conn = { ...(clone.connection as Record<string, unknown>) };
    for (const key of ['password', 'appPassword', 'secret', 'pass', 'smtpPassword', 'imapPassword', 'token']) {
      delete conn[key];
    }
    clone.connection = conn;
  }
  return clone as EmailAccount;
}

export function emptyEmailIntelStore(now = new Date().toISOString()): EmailIntelligenceStore {
  return {
    schema: EMAIL_INTEL_SCHEMA,
    schemaVersion: EMAIL_INTEL_SCHEMA_VERSION,
    updatedAt: now,
    prefs: { ...DEFAULT_EMAIL_INTEL_PREFS },
    accounts: [],
    messages: [],
    drafts: [],
    socialEvents: [],
    engagements: [],
    audit: [],
  };
}

function isStore(value: unknown): value is EmailIntelligenceStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as EmailIntelligenceStore;
  return row.schema === EMAIL_INTEL_SCHEMA && Array.isArray(row.messages);
}

export function readEmailIntelStore(
  libraryRoot: string,
  now = new Date().toISOString(),
): EmailIntelligenceStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyEmailIntelStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyEmailIntelStore(now);
    return {
      ...parsed,
      schemaVersion: EMAIL_INTEL_SCHEMA_VERSION,
      prefs: { ...DEFAULT_EMAIL_INTEL_PREFS, ...parsed.prefs, allowIndiscriminateFollow: false },
      accounts: (parsed.accounts ?? []).map(sanitiseAccount),
      messages: parsed.messages ?? [],
      drafts: parsed.drafts ?? [],
      socialEvents: parsed.socialEvents ?? [],
      engagements: parsed.engagements ?? [],
      audit: parsed.audit ?? [],
    };
  } catch {
    return emptyEmailIntelStore(now);
  }
}

export function writeEmailIntelStore(libraryRoot: string, store: EmailIntelligenceStore): void {
  fs.mkdirSync(emailIntelRoot(libraryRoot), { recursive: true });
  const next: EmailIntelligenceStore = {
    ...store,
    schema: EMAIL_INTEL_SCHEMA,
    schemaVersion: EMAIL_INTEL_SCHEMA_VERSION,
    accounts: store.accounts.map(sanitiseAccount),
    drafts: store.drafts ?? [],
    prefs: { ...store.prefs, allowIndiscriminateFollow: false },
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertAccount(
  store: EmailIntelligenceStore,
  account: EmailAccount,
  now: string,
): EmailIntelligenceStore {
  const clean = sanitiseAccount(account);
  return {
    ...store,
    accounts: [clean, ...store.accounts.filter((a) => a.id !== clean.id)],
    updatedAt: now,
  };
}

export function removeAccount(
  store: EmailIntelligenceStore,
  accountId: string,
  now: string,
): EmailIntelligenceStore {
  return {
    ...store,
    accounts: store.accounts.filter((a) => a.id !== accountId),
    updatedAt: now,
  };
}

export function upsertMessage(store: EmailIntelligenceStore, message: EmailMessage, now: string): EmailIntelligenceStore {
  return {
    ...store,
    messages: [message, ...store.messages.filter((m) => m.id !== message.id)],
    updatedAt: now,
  };
}

export function upsertEmailDraft(store: EmailIntelligenceStore, draft: EmailDraft, now: string): EmailIntelligenceStore {
  return {
    ...store,
    drafts: [draft, ...(store.drafts ?? []).filter((d) => d.id !== draft.id)],
    updatedAt: now,
  };
}

export function upsertSocialEvent(store: EmailIntelligenceStore, event: SocialEvent, now: string): EmailIntelligenceStore {
  const exists = store.socialEvents.some((e) => e.fingerprint === event.fingerprint);
  if (exists) return store;
  return {
    ...store,
    socialEvents: [event, ...store.socialEvents],
    updatedAt: now,
  };
}

export function upsertEngagement(
  store: EmailIntelligenceStore,
  engagement: EngagementCandidate,
  now: string,
): EmailIntelligenceStore {
  const prior = store.engagements.find((e) => e.fingerprint === engagement.fingerprint);
  if (prior) {
    return {
      ...store,
      engagements: store.engagements.map((e) => (e.fingerprint === engagement.fingerprint
        ? { ...e, ...engagement, id: e.id, createdAt: e.createdAt, executedExternally: false }
        : e)),
      updatedAt: now,
    };
  }
  return {
    ...store,
    engagements: [engagement, ...store.engagements],
    updatedAt: now,
  };
}

export function appendAudit(
  store: EmailIntelligenceStore,
  entry: { at: string; actor: string; event: string; detail?: string },
): EmailIntelligenceStore {
  return {
    ...store,
    audit: [entry, ...store.audit].slice(0, 200),
    updatedAt: entry.at,
  };
}
