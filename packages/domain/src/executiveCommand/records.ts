import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  DEFAULT_EXECUTIVE_PREFS,
  EXECUTIVE_COMMAND_SCHEMA,
  EXECUTIVE_COMMAND_SCHEMA_VERSION,
  type BriefingItemAck,
  type ExecutiveBriefing,
  type ExecutiveCommandPrefs,
  type ExecutiveCommandStore,
} from './types.js';

export function executiveCommandRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'executive-command');
}

function storePath(libraryRoot: string): string {
  return path.join(executiveCommandRoot(libraryRoot), 'registry.json');
}

export function emptyExecutiveCommandStore(now = new Date().toISOString()): ExecutiveCommandStore {
  return {
    schema: EXECUTIVE_COMMAND_SCHEMA,
    schemaVersion: EXECUTIVE_COMMAND_SCHEMA_VERSION,
    updatedAt: now,
    prefs: { ...DEFAULT_EXECUTIVE_PREFS },
    briefings: [],
    acks: [],
  };
}

function isStore(value: unknown): value is ExecutiveCommandStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as ExecutiveCommandStore;
  return row.schema === EXECUTIVE_COMMAND_SCHEMA && Array.isArray(row.briefings) && Array.isArray(row.acks);
}

export function readExecutiveCommandStore(
  libraryRoot: string,
  now = new Date().toISOString(),
): ExecutiveCommandStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyExecutiveCommandStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyExecutiveCommandStore(now);
    return {
      ...parsed,
      schemaVersion: EXECUTIVE_COMMAND_SCHEMA_VERSION,
      prefs: { ...DEFAULT_EXECUTIVE_PREFS, ...(parsed.prefs ?? {}) },
      briefings: parsed.briefings.filter((b) => b && typeof b.id === 'string'),
      acks: parsed.acks.filter((a) => a && typeof a.fingerprint === 'string'),
    };
  } catch {
    return emptyExecutiveCommandStore(now);
  }
}

export function writeExecutiveCommandStore(libraryRoot: string, store: ExecutiveCommandStore): void {
  fs.mkdirSync(executiveCommandRoot(libraryRoot), { recursive: true });
  const next: ExecutiveCommandStore = {
    ...store,
    schema: EXECUTIVE_COMMAND_SCHEMA,
    schemaVersion: EXECUTIVE_COMMAND_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertBriefing(
  store: ExecutiveCommandStore,
  briefing: ExecutiveBriefing,
  now: string,
): ExecutiveCommandStore {
  return {
    ...store,
    briefings: [briefing, ...store.briefings.filter((b) => b.id !== briefing.id)].slice(0, 40),
    updatedAt: now,
    lastVisitAt: now,
  };
}

export function upsertAck(
  store: ExecutiveCommandStore,
  ack: BriefingItemAck,
  now: string,
): ExecutiveCommandStore {
  return {
    ...store,
    acks: [ack, ...store.acks.filter((a) => a.fingerprint !== ack.fingerprint)].slice(0, 200),
    updatedAt: now,
  };
}

export function updatePrefs(
  store: ExecutiveCommandStore,
  patch: Partial<ExecutiveCommandPrefs>,
  now: string,
): ExecutiveCommandStore {
  return {
    ...store,
    prefs: { ...store.prefs, ...patch },
    updatedAt: now,
  };
}
