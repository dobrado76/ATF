import fs from 'node:fs';
import path from 'node:path';
import { isCanonicalJsonFile, walkCanonicalJsonFiles } from './validateLibrary.js';
import { validateRecord } from './validateRecord.js';
import type { ValidationFinding } from './findings.js';
import type { LibrarySnapshot, LoadedEntity } from './loadLibrary.js';

function dropCacheEntry(cache: Map<string, FileEntry>, file: string, resolved: string): void {
  cache.delete(resolved);
  cache.delete(file);
  for (const key of [...cache.keys()]) {
    if (path.resolve(key) === resolved) cache.delete(key);
  }
}

/**
 * Per-file parsed cache keyed by absolute path. Enables genuine incremental
 * index rebuilds: only files whose mtime changed are re-read/parsed/validated;
 * everything else is reused. Assembling the snapshot from the cache is pure
 * in-memory work, so an incremental rebuild is logically equivalent to a full
 * rebuild (verified by test).
 */
interface FileEntry {
  id?: string;
  entityType: string;
  record?: Record<string, unknown>;
  findings: ValidationFinding[];
  malformed: boolean;
  unreadable: boolean;
  mtimeMs: number;
}

const rootCaches = new Map<string, Map<string, FileEntry>>();

function getRootCache(root: string): Map<string, FileEntry> {
  let cache = rootCaches.get(root);
  if (!cache) {
    cache = new Map();
    rootCaches.set(root, cache);
  }
  return cache;
}

export function invalidateSnapshotCache(root?: string): void {
  if (root) rootCaches.delete(root);
  else rootCaches.clear();
}

/**
 * Keep a warm cache in step with a file this process just wrote.
 * Returns false when the cache has not seen the file yet — callers then rebuild.
 */
export function noteCachedRecord(
  root: string,
  file: string,
  record: Record<string, unknown>,
): boolean {
  const cache = rootCaches.get(root);
  if (!cache || cache.size === 0) return false;
  const resolved = path.resolve(file);
  const current = cache.get(resolved) ?? cache.get(file);
  if (!current) return false;
  let mtimeMs = 0;
  try {
    mtimeMs = fs.statSync(resolved).mtimeMs;
  } catch {
    return false;
  }
  const id = typeof record.id === 'string' ? record.id : current.id;
  const entityType = typeof record.entityType === 'string' ? record.entityType : current.entityType;
  cache.set(resolved, {
    ...current,
    id,
    entityType,
    record,
    mtimeMs,
    malformed: false,
    unreadable: false,
  });
  if (file !== resolved) cache.delete(file);
  return true;
}

function readFileEntry(file: string): FileEntry {
  let mtimeMs = 0;
  try {
    mtimeMs = fs.statSync(file).mtimeMs;
  } catch {
    return { entityType: 'unknown', findings: [], malformed: false, unreadable: true, mtimeMs: 0 };
  }

  let raw: string;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (err) {
    return {
      entityType: 'unknown',
      findings: [{ severity: 'error', code: 'unreadable', message: String(err), path: file }],
      malformed: false,
      unreadable: true,
      mtimeMs,
    };
  }

  let record: Record<string, unknown>;
  try {
    record = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {
      entityType: 'unknown',
      findings: [
        { severity: 'critical', code: 'malformed_json', message: 'Malformed JSON — preserved', path: file },
      ],
      malformed: true,
      unreadable: false,
      mtimeMs,
    };
  }

  const schemaResult = validateRecord(record, file);
  const id = typeof record.id === 'string' ? record.id : undefined;
  const entityType = typeof record.entityType === 'string' ? record.entityType : 'unknown';
  return { id, entityType, record, findings: schemaResult.findings, malformed: false, unreadable: false, mtimeMs };
}

/**
 * Load a snapshot, reusing cached parses for unchanged files.
 * @param changedPaths when provided, only these paths are re-checked (plus deletions
 *   are handled); otherwise a full walk reconciles the cache with the filesystem.
 *   An empty array is treated as a full reconcile — callers sometimes flush with no
 *   paths after filtered FS events, and must not rewrite the index from a stale cache.
 */
export function loadSnapshotCached(
  root: string,
  changedPaths?: string[],
  opts?: { sweepMissing?: boolean },
): LibrarySnapshot {
  const cache = getRootCache(root);

  if (changedPaths && changedPaths.length > 0 && cache.size > 0) {
    for (const file of changedPaths) {
      const resolved = path.resolve(file);
      // Watchers also fire for overlay files (e.g. documents/catalogue.json). Those are
      // not canonical entities — never validate them via validateRecord / entity index.
      if (!isCanonicalJsonFile(resolved)) {
        dropCacheEntry(cache, file, resolved);
        continue;
      }
      if (!fs.existsSync(resolved)) {
        // Watcher / IPC path spelling can differ from walk keys on Windows.
        dropCacheEntry(cache, file, resolved);
        continue;
      }
      cache.set(resolved, readFileEntry(resolved));
      if (file !== resolved) cache.delete(file);
    }
    // External watchers on Windows may miss delete events (only reporting `.trash` moves).
    // Internal save/create writes pass `sweepMissing: false` to avoid O(N) stat storms.
    if (opts?.sweepMissing !== false) {
      for (const file of [...cache.keys()]) {
        if (!fs.existsSync(file)) cache.delete(file);
      }
    }
  } else {
    const seen = new Set<string>();
    for (const file of walkCanonicalJsonFiles(root)) {
      const resolved = path.resolve(file);
      seen.add(resolved);
      const cached = cache.get(resolved) ?? cache.get(file);
      let mtimeMs = 0;
      try {
        mtimeMs = fs.statSync(resolved).mtimeMs;
      } catch {
        // fall through to re-read which records the unreadable finding
      }
      if (cached && cached.mtimeMs === mtimeMs && mtimeMs !== 0) {
        if (!cache.has(resolved)) {
          cache.set(resolved, cached);
          if (file !== resolved) cache.delete(file);
        }
        continue;
      }
      cache.set(resolved, readFileEntry(resolved));
      if (file !== resolved) cache.delete(file);
    }
    for (const file of [...cache.keys()]) {
      if (!seen.has(path.resolve(file))) cache.delete(file);
    }
  }

  return assembleSnapshot(root, cache);
}

function assembleSnapshot(root: string, cache: Map<string, FileEntry>): LibrarySnapshot {
  const entities = new Map<string, LoadedEntity>();
  const byType = new Map<string, LoadedEntity[]>();
  const findings: ValidationFinding[] = [];
  const malformedPaths: string[] = [];
  let libraryId: string | null = null;

  for (const [file, entry] of [...cache.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    findings.push(...entry.findings);
    if (entry.malformed) {
      malformedPaths.push(file);
      continue;
    }
    if (entry.unreadable || !entry.record || !entry.id) continue;

    if (entities.has(entry.id)) {
      findings.push({
        severity: 'critical',
        code: 'duplicate_id',
        message: `Duplicate ID also at ${entities.get(entry.id)!.path}`,
        path: file,
        entityId: entry.id,
      });
      continue;
    }

    const loaded: LoadedEntity = { id: entry.id, entityType: entry.entityType, path: file, record: entry.record };
    entities.set(entry.id, loaded);
    const list = byType.get(entry.entityType) ?? [];
    list.push(loaded);
    byType.set(entry.entityType, list);
    if (entry.entityType === 'library') libraryId = entry.id;
  }

  for (const entity of entities.values()) {
    for (const ref of collectReferenceIds(entity.record)) {
      if (!entities.has(ref)) {
        findings.push({
          severity: 'error',
          code: 'broken_reference',
          message: `Missing referenced entity ${ref}`,
          path: entity.path,
          entityId: entity.id,
        });
      }
    }
  }

  return { root, libraryId, entities, byType, findings, malformedPaths };
}

function collectReferenceIds(record: Record<string, unknown>): string[] {
  const keys = ['ipId', 'assetId', 'projectId', 'campaignId', 'organisationId'] as const;
  const ids: string[] = [];
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string') ids.push(value);
  }
  for (const arrayKey of ['assetIds', 'dependsOn'] as const) {
    const value = record[arrayKey];
    if (Array.isArray(value)) {
      for (const item of value) if (typeof item === 'string') ids.push(item);
    }
  }
  const from = record.from as { entityId?: string } | undefined;
  const to = record.to as { entityId?: string } | undefined;
  if (from?.entityId) ids.push(from.entityId);
  if (to?.entityId) ids.push(to.entityId);
  return ids;
}
