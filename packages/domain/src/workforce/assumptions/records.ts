import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { emptyAssumptionStore } from './lifecycle.js';
import { ASSUMPTION_SCHEMA, ASSUMPTION_SCHEMA_VERSION, type AssumptionStore } from './types.js';

export function assumptionsRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'assumptions');
}

function storePath(libraryRoot: string): string {
  return path.join(assumptionsRoot(libraryRoot), 'registry.json');
}

function isStore(value: unknown): value is AssumptionStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as AssumptionStore;
  return row.schema === ASSUMPTION_SCHEMA && Array.isArray(row.assumptions);
}

export function readAssumptionStore(libraryRoot: string, now = new Date().toISOString()): AssumptionStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyAssumptionStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyAssumptionStore(now);
    return {
      ...parsed,
      schemaVersion: ASSUMPTION_SCHEMA_VERSION,
      assumptions: parsed.assumptions.filter((item) => item && typeof item.id === 'string' && typeof item.statement === 'string'),
    };
  } catch {
    return emptyAssumptionStore(now);
  }
}

export function writeAssumptionStore(libraryRoot: string, store: AssumptionStore): void {
  fs.mkdirSync(assumptionsRoot(libraryRoot), { recursive: true });
  const next: AssumptionStore = {
    ...store,
    schema: ASSUMPTION_SCHEMA,
    schemaVersion: ASSUMPTION_SCHEMA_VERSION,
    updatedAt: store.updatedAt,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}
