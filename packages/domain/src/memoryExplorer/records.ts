import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  MEMORY_EXPLORER_SCHEMA,
  MEMORY_EXPLORER_SCHEMA_VERSION,
  type MemoryExplorerStore,
  type SavedMemoryView,
} from './types.js';

export function memoryExplorerRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'memory-explorer');
}

function storePath(libraryRoot: string): string {
  return path.join(memoryExplorerRoot(libraryRoot), 'registry.json');
}

export function emptyMemoryExplorerStore(now = new Date().toISOString()): MemoryExplorerStore {
  return {
    schema: MEMORY_EXPLORER_SCHEMA,
    schemaVersion: MEMORY_EXPLORER_SCHEMA_VERSION,
    views: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is MemoryExplorerStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as MemoryExplorerStore;
  return row.schema === MEMORY_EXPLORER_SCHEMA && Array.isArray(row.views);
}

export function readMemoryExplorerStore(
  libraryRoot: string,
  now = new Date().toISOString(),
): MemoryExplorerStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyMemoryExplorerStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyMemoryExplorerStore(now);
    return {
      ...parsed,
      schemaVersion: MEMORY_EXPLORER_SCHEMA_VERSION,
      views: parsed.views.filter((v) => v && typeof v.id === 'string'),
    };
  } catch {
    return emptyMemoryExplorerStore(now);
  }
}

export function writeMemoryExplorerStore(libraryRoot: string, store: MemoryExplorerStore): void {
  fs.mkdirSync(memoryExplorerRoot(libraryRoot), { recursive: true });
  const next: MemoryExplorerStore = {
    ...store,
    schema: MEMORY_EXPLORER_SCHEMA,
    schemaVersion: MEMORY_EXPLORER_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertSavedView(
  store: MemoryExplorerStore,
  view: SavedMemoryView,
  now: string,
): MemoryExplorerStore {
  return {
    ...store,
    views: [view, ...store.views.filter((item) => item.id !== view.id)],
    updatedAt: now,
  };
}

export function deleteSavedView(
  store: MemoryExplorerStore,
  viewId: string,
  now: string,
): MemoryExplorerStore {
  return {
    ...store,
    views: store.views.filter((item) => item.id !== viewId),
    updatedAt: now,
  };
}
