import fs from 'node:fs';
import path from 'node:path';
import type { Personality, PersonalityStore } from './types.js';
import { PERSONALITY_SCHEMA_VERSION } from './types.js';
import { loadBundledCatalogue } from './load.js';
import { normalisePersonality, validatePersonality } from './validate.js';
import { renameSyncWithRetry } from '../atomicWriteText.js';

export function personalityDir(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'personalities');
}

export function personalityStorePath(libraryRoot: string): string {
  return path.join(personalityDir(libraryRoot), 'registry.json');
}

export function emptyPersonalityStore(now: string): PersonalityStore {
  return {
    schema: 'mcc.personality-registry',
    schemaVersion: PERSONALITY_SCHEMA_VERSION,
    personalities: [],
    disabledCollections: [],
    updatedAt: now,
  };
}

export function readPersonalityStore(libraryRoot: string, now = new Date().toISOString()): PersonalityStore {
  const file = personalityStorePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyPersonalityStore(now);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<PersonalityStore>;
    return {
      schema: 'mcc.personality-registry',
      schemaVersion: PERSONALITY_SCHEMA_VERSION,
      personalities: Array.isArray(raw.personalities) ? raw.personalities : [],
      disabledCollections: Array.isArray(raw.disabledCollections) ? raw.disabledCollections : [],
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    };
  } catch {
    return emptyPersonalityStore(now);
  }
}

function writeAtomic(file: string, body: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, body, 'utf8');
  renameSyncWithRetry(temp, file);
}

export function writePersonalityStore(libraryRoot: string, store: PersonalityStore): void {
  writeAtomic(personalityStorePath(libraryRoot), `${JSON.stringify({ ...store, schema: 'mcc.personality-registry', schemaVersion: PERSONALITY_SCHEMA_VERSION }, null, 2)}\n`);
}

/**
 * Catalogue personalities with library overrides, plus organisation/temporary ones.
 * Disabled bundled collections are omitted.
 */
export function resolvePersonalityRegistry(libraryRoot: string | null, options: { includeInactive?: boolean } = {}): Personality[] {
  const bundled = loadBundledCatalogue();
  const store = libraryRoot ? readPersonalityStore(libraryRoot) : emptyPersonalityStore(new Date().toISOString());
  const disabled = new Set(store.disabledCollections);
  const edits = new Map(store.personalities.map((item) => [item.id, item]));
  const merged = [
    ...bundled.personalities
      .filter((item) => !item.collectionId || !disabled.has(item.collectionId))
      .map((item) => edits.get(item.id) ?? item),
    ...store.personalities.filter((item) => !bundled.personalities.some((b) => b.id === item.id)),
  ];
  return options.includeInactive ? merged : merged.filter((item) => item.status === 'active');
}

export function lookupPersonality(libraryRoot: string | null, id: string): Personality | undefined {
  return resolvePersonalityRegistry(libraryRoot, { includeInactive: true }).find((item) => item.id === id);
}

export function upsertPersonality(libraryRoot: string, personality: Personality, now: string): { ok: true; personality: Personality } | { ok: false; message: string } {
  const issues = validatePersonality(personality);
  if (issues.length) return { ok: false, message: issues.map((item) => `${item.path}: ${item.message}`).join(' ') };
  const next = normalisePersonality({ ...personality, updatedAt: now, createdAt: personality.createdAt ?? now });
  const store = readPersonalityStore(libraryRoot, now);
  writePersonalityStore(libraryRoot, {
    ...store,
    updatedAt: now,
    personalities: [...store.personalities.filter((item) => item.id !== next.id), next],
  });
  return { ok: true, personality: next };
}

/**
 * Delete a custom personality from the library store, or persist an archived tombstone
 * override for a bundled catalogue personality so it is hidden without mutating the catalogue.
 */
export function deletePersonality(
  libraryRoot: string,
  personalityId: string,
  now = new Date().toISOString(),
): { ok: true; deletedId: string; archivedBuiltIn: boolean } | { ok: false; message: string } {
  const id = personalityId.trim();
  if (!id) return { ok: false, message: 'Personality id is required.' };
  const bundled = loadBundledCatalogue();
  const store = readPersonalityStore(libraryRoot, now);
  const builtIn = bundled.personalities.find((item) => item.id === id);
  if (builtIn) {
    const current = store.personalities.find((item) => item.id === id) ?? builtIn;
    const tombstone = normalisePersonality({
      ...current,
      status: 'archived',
      updatedAt: now,
      createdAt: current.createdAt ?? now,
    });
    writePersonalityStore(libraryRoot, {
      ...store,
      updatedAt: now,
      personalities: [...store.personalities.filter((item) => item.id !== id), tombstone],
    });
    return { ok: true, deletedId: id, archivedBuiltIn: true };
  }
  const exists = store.personalities.some((item) => item.id === id);
  if (!exists) return { ok: false, message: 'Personality not found.' };
  writePersonalityStore(libraryRoot, {
    ...store,
    updatedAt: now,
    personalities: store.personalities.filter((item) => item.id !== id),
  });
  return { ok: true, deletedId: id, archivedBuiltIn: false };
}

/** Import personalities from a collection folder or a JSON array. Duplicates of existing ids are skipped unless replace=true. */
export function importPersonalities(
  libraryRoot: string,
  personalities: Personality[],
  options: { replace?: boolean; now?: string } = {},
): { imported: number; skipped: number; errors: string[] } {
  const now = options.now ?? new Date().toISOString();
  const store = readPersonalityStore(libraryRoot, now);
  const existing = new Set(resolvePersonalityRegistry(libraryRoot, { includeInactive: true }).map((item) => item.id));
  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];
  const next = [...store.personalities];
  for (const raw of personalities) {
    const issues = validatePersonality(raw);
    if (issues.length) {
      errors.push(`${raw.id ?? '?'}: ${issues.map((i) => i.message).join('; ')}`);
      continue;
    }
    if (existing.has(raw.id) && !options.replace) {
      skipped += 1;
      continue;
    }
    const normalised = normalisePersonality({ ...raw, updatedAt: now, createdAt: raw.createdAt ?? now });
    const index = next.findIndex((item) => item.id === normalised.id);
    if (index >= 0) next[index] = normalised;
    else next.push(normalised);
    existing.add(normalised.id);
    imported += 1;
  }
  writePersonalityStore(libraryRoot, { ...store, personalities: next, updatedAt: now });
  return { imported, skipped, errors };
}
