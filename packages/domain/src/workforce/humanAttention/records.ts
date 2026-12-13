import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { defaultInterruptionPolicy, normaliseInterruptionPolicy } from './policy.js';
import {
  HUMAN_ATTENTION_SCHEMA,
  HUMAN_ATTENTION_SCHEMA_VERSION,
  type ApprovalBundle,
  type AttentionFeedback,
  type DigestEntry,
  type ExecutiveCard,
  type HumanAttentionStore,
  type InterruptionPolicy,
} from './types.js';

export function humanAttentionRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'human-attention');
}

function storePath(libraryRoot: string): string {
  return path.join(humanAttentionRoot(libraryRoot), 'registry.json');
}

export function emptyHumanAttentionStore(now: string): HumanAttentionStore {
  return {
    schema: HUMAN_ATTENTION_SCHEMA,
    schemaVersion: HUMAN_ATTENTION_SCHEMA_VERSION,
    policy: defaultInterruptionPolicy(),
    bundles: [],
    cards: [],
    feedback: [],
    digests: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is HumanAttentionStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as HumanAttentionStore;
  return row.schema === HUMAN_ATTENTION_SCHEMA && !!row.policy && Array.isArray(row.cards);
}

export function readHumanAttentionStore(libraryRoot: string, now = new Date().toISOString()): HumanAttentionStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyHumanAttentionStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyHumanAttentionStore(now);
    return {
      ...parsed,
      schemaVersion: HUMAN_ATTENTION_SCHEMA_VERSION,
      policy: normaliseInterruptionPolicy(parsed.policy),
      bundles: parsed.bundles ?? [],
      cards: parsed.cards ?? [],
      feedback: parsed.feedback ?? [],
      digests: parsed.digests ?? [],
    };
  } catch {
    return emptyHumanAttentionStore(now);
  }
}

export function writeHumanAttentionStore(libraryRoot: string, store: HumanAttentionStore): void {
  fs.mkdirSync(humanAttentionRoot(libraryRoot), { recursive: true });
  const next: HumanAttentionStore = {
    ...store,
    schema: HUMAN_ATTENTION_SCHEMA,
    schemaVersion: HUMAN_ATTENTION_SCHEMA_VERSION,
    policy: {
      ...normaliseInterruptionPolicy(store.policy),
      silenceIsNotApproval: true,
      mandatoryApprovalsImmutable: true,
    },
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function setPolicy(store: HumanAttentionStore, policy: Partial<InterruptionPolicy>, now: string): HumanAttentionStore {
  return {
    ...store,
    policy: normaliseInterruptionPolicy({ ...store.policy, ...policy }),
    updatedAt: now,
  };
}

export function upsertBundle(store: HumanAttentionStore, bundle: ApprovalBundle, now: string): HumanAttentionStore {
  const bundles = [bundle, ...store.bundles.filter((item) => item.id !== bundle.id)].slice(0, 50);
  return { ...store, bundles, updatedAt: now };
}

export function replaceCards(store: HumanAttentionStore, cards: ExecutiveCard[], now: string): HumanAttentionStore {
  return { ...store, cards: cards.slice(0, 200), updatedAt: now };
}

export function appendFeedback(store: HumanAttentionStore, feedback: AttentionFeedback, now: string): HumanAttentionStore {
  return { ...store, feedback: [feedback, ...store.feedback].slice(0, 500), updatedAt: now };
}

export function appendDigest(store: HumanAttentionStore, digest: DigestEntry, now: string): HumanAttentionStore {
  return { ...store, digests: [digest, ...store.digests].slice(0, 60), updatedAt: now };
}
