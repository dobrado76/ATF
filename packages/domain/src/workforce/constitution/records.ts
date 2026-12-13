import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { defaultConstitutionDocument } from './defaults.js';
import type { ConstitutionDocument, ConstitutionStore } from './types.js';
import { CONSTITUTION_SCHEMA, CONSTITUTION_SCHEMA_VERSION } from './types.js';

export function constitutionRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'constitution');
}

function storePath(libraryRoot: string): string {
  return path.join(constitutionRoot(libraryRoot), 'registry.json');
}

export function emptyConstitutionStore(now: string): ConstitutionStore {
  return {
    schema: CONSTITUTION_SCHEMA,
    schemaVersion: CONSTITUTION_SCHEMA_VERSION,
    documents: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is ConstitutionStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as ConstitutionStore;
  return row.schema === CONSTITUTION_SCHEMA && Array.isArray(row.documents);
}

export function readConstitutionStore(libraryRoot: string, now = new Date().toISOString()): ConstitutionStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyConstitutionStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyConstitutionStore(now);
    return {
      schema: CONSTITUTION_SCHEMA,
      schemaVersion: CONSTITUTION_SCHEMA_VERSION,
      documents: parsed.documents,
      updatedAt: parsed.updatedAt ?? now,
    };
  } catch {
    return emptyConstitutionStore(now);
  }
}

export function writeConstitutionStore(libraryRoot: string, store: ConstitutionStore): void {
  fs.mkdirSync(constitutionRoot(libraryRoot), { recursive: true });
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(store, null, 2)}\n`, 'utf8'));
}

export function getConstitution(
  store: ConstitutionStore,
  organizationId: string,
): ConstitutionDocument | undefined {
  return store.documents.find((item) => item.organizationId === organizationId);
}

export function ensureConstitution(
  store: ConstitutionStore,
  input: { organizationId: string; documentId: string; now: string },
): { store: ConstitutionStore; document: ConstitutionDocument; created: boolean } {
  const existing = getConstitution(store, input.organizationId);
  if (existing) return { store, document: existing, created: false };
  const document = defaultConstitutionDocument({
    id: input.documentId,
    organizationId: input.organizationId,
    now: input.now,
  });
  return {
    created: true,
    document,
    store: {
      ...store,
      documents: [...store.documents, document],
      updatedAt: input.now,
    },
  };
}

export function upsertConstitution(
  store: ConstitutionStore,
  document: ConstitutionDocument,
  now: string,
): ConstitutionStore {
  const documents = store.documents.some((item) => item.id === document.id)
    ? store.documents.map((item) => (item.id === document.id ? document : item))
    : [...store.documents, document];
  return { ...store, documents, updatedAt: now };
}
