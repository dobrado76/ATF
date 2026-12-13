import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { emptyPreferenceStore } from './lifecycle.js';
import { PREFERENCE_SCHEMA, PREFERENCE_SCHEMA_VERSION, type PreferenceStore } from './types.js';

export function preferencesRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'preferences');
}

function storePath(libraryRoot: string): string {
  return path.join(preferencesRoot(libraryRoot), 'registry.json');
}

function isStore(value: unknown): value is PreferenceStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as PreferenceStore;
  return row.schema === PREFERENCE_SCHEMA && Array.isArray(row.preferences) && Array.isArray(row.latentNeeds);
}

export function readPreferenceStore(libraryRoot: string, now = new Date().toISOString()): PreferenceStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyPreferenceStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyPreferenceStore(now);
    return {
      ...parsed,
      schemaVersion: PREFERENCE_SCHEMA_VERSION,
      preferences: parsed.preferences.filter((item) => item && typeof item.id === 'string' && typeof item.statement === 'string'),
      latentNeeds: parsed.latentNeeds.filter((item) => item && typeof item.id === 'string' && typeof item.statement === 'string'),
    };
  } catch {
    return emptyPreferenceStore(now);
  }
}

export function writePreferenceStore(libraryRoot: string, store: PreferenceStore): void {
  fs.mkdirSync(preferencesRoot(libraryRoot), { recursive: true });
  const next: PreferenceStore = {
    ...store,
    schema: PREFERENCE_SCHEMA,
    schemaVersion: PREFERENCE_SCHEMA_VERSION,
    updatedAt: store.updatedAt,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}
