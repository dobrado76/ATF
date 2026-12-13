import { loadLibrary } from './loadLibrary.js';
import { loadSnapshotCached } from './snapshotCache.js';
import { buildIndex, writeIndexFile, type GeneratedIndex } from './indexBuilder.js';

/**
 * Incremental index update. Only re-reads/validates the changed files (via the
 * snapshot cache) and reassembles the index from the warm cache. Logically
 * equivalent to a full rebuild (see incremental.test.ts).
 */
export function incrementalRebuild(
  root: string,
  changedPaths?: string[],
  opts?: { sweepMissing?: boolean },
): GeneratedIndex {
  // Empty array means "no useful paths" — do a full reconcile, not a no-op rewrite
  // of a possibly stale cache (that previously resurrected deleted entities).
  const paths =
    changedPaths === undefined ? undefined : changedPaths.length > 0 ? changedPaths : undefined;
  const snapshot = loadSnapshotCached(root, paths, opts);
  return writeIndexFile(root, buildIndex(snapshot));
}

/** Build an index purely in memory from a fresh (uncached) load — used in tests. */
export function indexFromMemory(root: string): GeneratedIndex {
  return buildIndex(loadLibrary(root));
}
