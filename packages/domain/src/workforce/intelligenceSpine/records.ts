import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { emptySpineStore } from './trails.js';
import type { SpineStore } from './types.js';
import { INTELLIGENCE_SPINE_SCHEMA, INTELLIGENCE_SPINE_SCHEMA_VERSION } from './types.js';

export function intelligenceSpineRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'intelligence-spine');
}

function storePath(libraryRoot: string): string {
  return path.join(intelligenceSpineRoot(libraryRoot), 'trails.json');
}

function isStore(value: unknown): value is SpineStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as SpineStore;
  return row.schema === INTELLIGENCE_SPINE_SCHEMA && Array.isArray(row.trails);
}

export function readSpineStore(libraryRoot: string, now = new Date().toISOString()): SpineStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptySpineStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptySpineStore(now);
    return {
      schema: INTELLIGENCE_SPINE_SCHEMA,
      schemaVersion: INTELLIGENCE_SPINE_SCHEMA_VERSION,
      trails: parsed.trails,
      updatedAt: parsed.updatedAt ?? now,
    };
  } catch {
    return emptySpineStore(now);
  }
}

export function writeSpineStore(libraryRoot: string, store: SpineStore): void {
  fs.mkdirSync(intelligenceSpineRoot(libraryRoot), { recursive: true });
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(store, null, 2)}\n`, 'utf8'));
}
