import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from './paths.js';
import { normalizeWikiPagePath, wikiPageReadKey } from './readFilter.js';

/**
 * Personal owner read/unread state for Wiki pages.
 * Stored per library under `knowledge/state/owner-read.json` — strictly outside
 * canonical vault markdown frontmatter and completely independent of `agentRelevance`.
 * Desktop and Phone share this file via the home library's `wikiService`.
 */

export type WikiOwnerReadEntry = {
  readAt: string;
  /** Last known vault-relative path (informational / rename aid). */
  path?: string;
};

export type WikiOwnerReadState = {
  version: 1;
  /** Keyed by frontmatter `id` when present, otherwise normalized vault-relative path. */
  read: Record<string, WikiOwnerReadEntry>;
};

export function ownerReadStatePath(): string {
  return path.join('knowledge', 'state', 'owner-read.json');
}

function sanitizeReadEntries(raw: unknown): Record<string, WikiOwnerReadEntry> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, WikiOwnerReadEntry> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = key.trim().replaceAll('\\', '/').replace(/^\/+/, '');
    if (!cleanKey) continue;
    if (value === true) {
      out[cleanKey] = { readAt: '' };
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const record = value as { readAt?: unknown; path?: unknown };
      const readAt = typeof record.readAt === 'string' ? record.readAt : '';
      const pagePath = typeof record.path === 'string' && record.path.trim()
        ? normalizeWikiPagePath(record.path)
        : undefined;
      out[cleanKey] = pagePath ? { readAt, path: pagePath } : { readAt };
    }
  }
  return out;
}

export function readOwnerReadState(libraryRoot: string): WikiOwnerReadState {
  const absolute = path.join(libraryRoot, ownerReadStatePath());
  if (!fs.existsSync(absolute)) return { version: 1, read: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(absolute, 'utf8')) as { version?: unknown; read?: unknown };
    return {
      version: 1,
      read: sanitizeReadEntries(parsed?.read),
    };
  } catch {
    return { version: 1, read: {} };
  }
}

export function writeOwnerReadState(libraryRoot: string, state: WikiOwnerReadState): void {
  const payload: WikiOwnerReadState = {
    version: 1,
    read: state.read,
  };
  writeAtomic(
    path.join(libraryRoot, ownerReadStatePath()),
    Buffer.from(`${JSON.stringify(payload, null, 2)}\n`, 'utf8'),
  );
}

export function isWikiPageRead(
  page: { id?: string; path?: string; relativePath?: string },
  state: WikiOwnerReadState,
): boolean {
  const key = wikiPageReadKey(page);
  if (key && Object.prototype.hasOwnProperty.call(state.read, key)) return true;
  const rel = normalizeWikiPagePath(page.path ?? page.relativePath ?? '');
  if (rel && rel !== key && Object.prototype.hasOwnProperty.call(state.read, rel)) return true;
  return false;
}

export function setWikiPageRead(
  libraryRoot: string,
  page: { id?: string; path?: string; relativePath?: string },
  read: boolean,
  nowIso?: string,
): WikiOwnerReadState {
  const state = readOwnerReadState(libraryRoot);
  const nextRead = { ...state.read };
  const key = wikiPageReadKey(page);
  const rel = normalizeWikiPagePath(page.path ?? page.relativePath ?? '');
  if (!key && !rel) return state;

  if (read) {
    const targetKey = key || rel;
    nextRead[targetKey] = {
      readAt: nowIso ?? new Date().toISOString(),
      ...(rel ? { path: rel } : {}),
    };
    // If the page previously had a path-keyed entry before gaining a frontmatter `id`, collapse it.
    if (rel && rel !== targetKey && Object.prototype.hasOwnProperty.call(nextRead, rel)) {
      delete nextRead[rel];
    }
  } else {
    if (key) delete nextRead[key];
    if (rel) delete nextRead[rel];
  }

  const nextState: WikiOwnerReadState = { version: 1, read: nextRead };
  writeOwnerReadState(libraryRoot, nextState);
  return nextState;
}

/**
 * Migrates path-keyed entries when vault pages or folders are renamed/moved.
 * Pages with stable frontmatter `id` keep their key automatically (only their informational `path` updates).
 */
export function retargetOwnerReadState(
  libraryRoot: string,
  moves: ReadonlyArray<{ id?: string; fromPath: string; toPath: string }>,
): void {
  if (moves.length === 0) return;
  const absolute = path.join(libraryRoot, ownerReadStatePath());
  if (!fs.existsSync(absolute)) return;

  const state = readOwnerReadState(libraryRoot);
  const nextRead = { ...state.read };
  let changed = false;

  for (const move of moves) {
    const fromRel = normalizeWikiPagePath(move.fromPath);
    const toRel = normalizeWikiPagePath(move.toPath);
    if (!fromRel || !toRel || fromRel === toRel) continue;
    const stableId = typeof move.id === 'string' ? move.id.trim().replaceAll('\\', '/').replace(/^\/+/, '') : '';
    const hasDistinctId = Boolean(stableId && stableId !== fromRel);

    if (hasDistinctId && Object.prototype.hasOwnProperty.call(nextRead, stableId)) {
      const existing = nextRead[stableId]!;
      if (existing.path !== toRel) {
        nextRead[stableId] = { ...existing, path: toRel };
        changed = true;
      }
      if (Object.prototype.hasOwnProperty.call(nextRead, fromRel)) {
        delete nextRead[fromRel];
        changed = true;
      }
      continue;
    }

    if (Object.prototype.hasOwnProperty.call(nextRead, fromRel)) {
      const existing = nextRead[fromRel]!;
      delete nextRead[fromRel];
      const nextKey = hasDistinctId ? stableId : toRel;
      nextRead[nextKey] = { ...existing, path: toRel };
      changed = true;
    }
  }

  if (changed) {
    writeOwnerReadState(libraryRoot, { version: 1, read: nextRead });
  }
}

/** Removes orphaned read flags when vault pages or folders are deleted. */
export function pruneOwnerReadState(
  libraryRoot: string,
  removed: ReadonlyArray<{ id?: string; relativePath: string }>,
): void {
  if (removed.length === 0) return;
  const absolute = path.join(libraryRoot, ownerReadStatePath());
  if (!fs.existsSync(absolute)) return;

  const state = readOwnerReadState(libraryRoot);
  const nextRead = { ...state.read };
  let changed = false;

  for (const page of removed) {
    const key = wikiPageReadKey(page);
    const rel = normalizeWikiPagePath(page.relativePath);
    if (key && Object.prototype.hasOwnProperty.call(nextRead, key)) {
      delete nextRead[key];
      changed = true;
    }
    if (rel && Object.prototype.hasOwnProperty.call(nextRead, rel)) {
      delete nextRead[rel];
      changed = true;
    }
  }

  if (changed) {
    writeOwnerReadState(libraryRoot, { version: 1, read: nextRead });
  }
}
