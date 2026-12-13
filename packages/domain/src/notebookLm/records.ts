import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  NOTEBOOKLM_SCHEMA,
  NOTEBOOKLM_SCHEMA_VERSION,
  type NotebookLmLinkedNotebook,
  type NotebookLmPreset,
  type NotebookLmProductionPackage,
  type NotebookLmStore,
} from './types.js';

export function notebookLmRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'notebooklm');
}

function storePath(libraryRoot: string): string {
  return path.join(notebookLmRoot(libraryRoot), 'registry.json');
}

export function emptyNotebookLmStore(now = new Date().toISOString()): NotebookLmStore {
  return {
    schema: NOTEBOOKLM_SCHEMA,
    schemaVersion: NOTEBOOKLM_SCHEMA_VERSION,
    packages: [],
    notebooks: [],
    customPresets: [],
    enterpriseApiConfigured: false,
    updatedAt: now,
  };
}

function isStore(value: unknown): value is NotebookLmStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as NotebookLmStore;
  return row.schema === NOTEBOOKLM_SCHEMA && Array.isArray(row.packages);
}

export function readNotebookLmStore(libraryRoot: string, now = new Date().toISOString()): NotebookLmStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyNotebookLmStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyNotebookLmStore(now);
    return {
      ...parsed,
      schemaVersion: NOTEBOOKLM_SCHEMA_VERSION,
      packages: Array.isArray(parsed.packages) ? parsed.packages.filter((p) => p && typeof p.id === 'string') : [],
      notebooks: Array.isArray(parsed.notebooks) ? parsed.notebooks.filter((n) => n && typeof n.id === 'string') : [],
      customPresets: Array.isArray(parsed.customPresets) ? parsed.customPresets : [],
      enterpriseApiConfigured: Boolean(parsed.enterpriseApiConfigured),
    };
  } catch {
    return emptyNotebookLmStore(now);
  }
}

export function writeNotebookLmStore(libraryRoot: string, store: NotebookLmStore): void {
  fs.mkdirSync(notebookLmRoot(libraryRoot), { recursive: true });
  const next: NotebookLmStore = {
    ...store,
    schema: NOTEBOOKLM_SCHEMA,
    schemaVersion: NOTEBOOKLM_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertPackage(
  store: NotebookLmStore,
  pkg: NotebookLmProductionPackage,
  now: string,
): NotebookLmStore {
  const others = store.packages.filter((item) => item.id !== pkg.id);
  return {
    ...store,
    packages: [pkg, ...others].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    updatedAt: now,
  };
}

export function getPackage(store: NotebookLmStore, id: string): NotebookLmProductionPackage | undefined {
  return store.packages.find((item) => item.id === id);
}

export function upsertNotebook(
  store: NotebookLmStore,
  notebook: NotebookLmLinkedNotebook,
  now: string,
): NotebookLmStore {
  const others = store.notebooks.filter((item) => item.id !== notebook.id);
  return {
    ...store,
    notebooks: [notebook, ...others],
    updatedAt: now,
  };
}

export function upsertCustomPreset(
  store: NotebookLmStore,
  preset: NotebookLmPreset,
  now: string,
): NotebookLmStore {
  const others = store.customPresets.filter((item) => item.id !== preset.id);
  return {
    ...store,
    customPresets: [preset, ...others],
    updatedAt: now,
  };
}
