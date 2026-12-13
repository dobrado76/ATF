import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { emptyAttentionStore, normaliseAttentionPreferences } from './pipeline.js';
import { ATTENTION_SCHEMA, type AttentionLogEntry, type AttentionPreferences, type AttentionStore } from './types.js';

const LOG_ROTATE_LINES = 4000;

export function attentionRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'attention');
}

const file = (libraryRoot: string, name: string) => path.join(attentionRoot(libraryRoot), name);

function writeJson(target: string, value: unknown): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  writeAtomic(target, Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8'));
}

export function isAttentionStore(value: unknown): value is AttentionStore {
  const store = value as AttentionStore;
  return Boolean(store) && store.schema === ATTENTION_SCHEMA && Array.isArray(store.items) && Array.isArray(store.analyses)
    && typeof store.memory === 'object' && store.items.every((item) => typeof item.id === 'string' && typeof item.correlationKey === 'string' && Array.isArray(item.history));
}

export function readAttentionStore(libraryRoot: string, now = new Date().toISOString()): AttentionStore {
  try {
    const parsed = JSON.parse(fs.readFileSync(file(libraryRoot, 'items.json'), 'utf8')) as unknown;
    return isAttentionStore(parsed) ? parsed : emptyAttentionStore(now);
  } catch {
    return emptyAttentionStore(now);
  }
}

export function writeAttentionStore(libraryRoot: string, store: AttentionStore): AttentionStore {
  if (!isAttentionStore(store)) throw new Error('Refusing to write an invalid attention store.');
  writeJson(file(libraryRoot, 'items.json'), store);
  return store;
}

export function readAttentionPreferences(libraryRoot: string): AttentionPreferences {
  try {
    return normaliseAttentionPreferences(JSON.parse(fs.readFileSync(file(libraryRoot, 'preferences.json'), 'utf8')) as Partial<AttentionPreferences>);
  } catch {
    return normaliseAttentionPreferences(undefined);
  }
}

export function writeAttentionPreferences(libraryRoot: string, prefs: Partial<AttentionPreferences>): AttentionPreferences {
  const next = normaliseAttentionPreferences({ ...readAttentionPreferences(libraryRoot), ...prefs });
  writeJson(file(libraryRoot, 'preferences.json'), next);
  return next;
}

/** Append raw observations and actions. On rotation the current items become the replay baseline. */
export function appendAttentionLog(libraryRoot: string, entries: readonly AttentionLogEntry[], current?: AttentionStore): void {
  if (!entries.length) return;
  const target = file(libraryRoot, 'observations.jsonl');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  let lines = 0;
  try {
    lines = fs.readFileSync(target, 'utf8').split('\n').filter(Boolean).length;
  } catch {
    lines = 0;
  }
  if (lines + entries.length > LOG_ROTATE_LINES && current) {
    fs.renameSync(target, file(libraryRoot, 'observations.previous.jsonl'));
    writeJson(file(libraryRoot, 'baseline.json'), current);
  }
  fs.appendFileSync(target, `${entries.map((entry) => JSON.stringify(entry)).join('\n')}\n`, 'utf8');
}

export function readAttentionLog(libraryRoot: string): { baseline?: AttentionStore; entries: AttentionLogEntry[] } {
  let baseline: AttentionStore | undefined;
  try {
    const parsed = JSON.parse(fs.readFileSync(file(libraryRoot, 'baseline.json'), 'utf8')) as unknown;
    if (isAttentionStore(parsed)) baseline = parsed;
  } catch {
    baseline = undefined;
  }
  let entries: AttentionLogEntry[] = [];
  try {
    entries = fs.readFileSync(file(libraryRoot, 'observations.jsonl'), 'utf8').split('\n').filter(Boolean).flatMap((line) => {
      try {
        return [JSON.parse(line) as AttentionLogEntry];
      } catch {
        return [];
      }
    });
  } catch {
    entries = [];
  }
  return { ...(baseline ? { baseline } : {}), entries };
}
