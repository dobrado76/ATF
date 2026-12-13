import fs from 'node:fs';
import path from 'node:path';

export interface DeleteEntityResult {
  ok: boolean;
  movedTo?: string;
  message?: string;
}

/**
 * Compound manifests live in a folder that must travel with them
 * (children, markdown, backups).
 */
const COMPOUND_MANIFESTS = new Set(['asset.json', 'campaign.json', 'ip.json']);

function targetBase(root: string, absolutePath: string, folder: 'archive' | '.trash'): string {
  const rel = path.relative(root, absolutePath);
  return path.join(root, folder, rel);
}

/**
 * Move an entity out of the active tree. For compound entities the whole
 * containing folder is moved so children travel with it.
 */
function relocate(
  root: string,
  absolutePath: string,
  folder: 'archive' | '.trash',
): DeleteEntityResult {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(absolutePath);
  if (!resolved.startsWith(resolvedRoot)) {
    return { ok: false, message: 'Path escapes authorised library root' };
  }
  if (!fs.existsSync(resolved)) {
    return { ok: false, message: `Not found: ${resolved}` };
  }

  const base = path.basename(resolved);
  const isCompound = COMPOUND_MANIFESTS.has(base);
  const moveSource = isCompound ? path.dirname(resolved) : resolved;
  const destination = isCompound
    ? targetBase(root, path.dirname(resolved), folder)
    : targetBase(root, resolved, folder);

  fs.mkdirSync(path.dirname(destination), { recursive: true });
  let finalDest = destination;
  if (fs.existsSync(finalDest)) {
    finalDest = `${destination}.${Date.now()}`;
  }
  fs.renameSync(moveSource, finalDest);
  return { ok: true, movedTo: finalDest };
}

/** Soft-archive: keep the record on disk under `archive/`, out of the active index. */
export function archiveEntity(root: string, absolutePath: string): DeleteEntityResult {
  return relocate(root, absolutePath, 'archive');
}

/** Soft-delete: move to `.trash/` (recoverable). Not a permanent destructive delete. */
export function deleteEntity(root: string, absolutePath: string): DeleteEntityResult {
  return relocate(root, absolutePath, '.trash');
}

export type RelocateFolderResult =
  | { ok: true; newAbsolutePath: string }
  | { ok: false; message: string };

function assertSafeSlug(slug: string, label: string): string | null {
  const value = slug.trim();
  if (!value || value.includes('..') || path.isAbsolute(value) || /[\\/]/.test(value)) {
    return `Invalid ${label}`;
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
    return `Invalid ${label}: use lowercase letters, numbers, and hyphens`;
  }
  return null;
}

/** Remove empty directories up toward `stopDir` (inclusive stop is not removed). */
export function pruneEmptyDirs(startDir: string, stopDir: string): void {
  let current = path.resolve(startDir);
  const stop = path.resolve(stopDir);
  while (current.startsWith(stop) && current !== stop) {
    if (!fs.existsSync(current)) {
      current = path.dirname(current);
      continue;
    }
    const entries = fs.readdirSync(current);
    if (entries.length > 0) break;
    fs.rmdirSync(current);
    current = path.dirname(current);
  }
}

/**
 * Move a compound asset folder to another IP class directory.
 * Does not rewrite asset.json — caller writes after a successful move.
 */
export function moveAssetToIp(
  root: string,
  absolutePath: string,
  targetIpSlug: string,
): RelocateFolderResult {
  const slugError = assertSafeSlug(targetIpSlug, 'target IP slug');
  if (slugError) return { ok: false, message: slugError };

  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(absolutePath);
  if (!resolved.startsWith(resolvedRoot)) {
    return { ok: false, message: 'Path escapes authorised library root' };
  }
  if (!fs.existsSync(resolved) || path.basename(resolved) !== 'asset.json') {
    return { ok: false, message: `Asset manifest not found: ${resolved}` };
  }

  const sourceDir = path.dirname(resolved);
  const assetFolderName = path.basename(sourceDir);
  const targetIpDir = path.join(resolvedRoot, 'ip', targetIpSlug.trim());
  if (!fs.existsSync(path.join(targetIpDir, 'ip.json'))) {
    return { ok: false, message: `Target IP class not found: ${targetIpSlug}` };
  }

  const destDir = path.join(targetIpDir, 'assets', assetFolderName);
  if (path.resolve(sourceDir) === path.resolve(destDir)) {
    return { ok: true, newAbsolutePath: resolved };
  }
  if (fs.existsSync(destDir)) {
    return { ok: false, message: `Target already has an asset folder named "${assetFolderName}"` };
  }

  const parentBefore = path.dirname(sourceDir);
  fs.mkdirSync(path.dirname(destDir), { recursive: true });
  try {
    fs.renameSync(sourceDir, destDir);
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : `Failed to move asset folder: ${String(err)}`,
    };
  }
  pruneEmptyDirs(parentBefore, path.join(resolvedRoot, 'ip'));
  return { ok: true, newAbsolutePath: path.join(destDir, 'asset.json') };
}

/**
 * Rename the folder that holds a compound manifest so it matches a new slug.
 * `absolutePath` is the manifest file (asset.json / ip.json / campaign.json).
 */
export function renameCompoundFolder(
  root: string,
  absolutePath: string,
  newFolderName: string,
): RelocateFolderResult {
  const slugError = assertSafeSlug(newFolderName, 'slug');
  if (slugError) return { ok: false, message: slugError };

  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(absolutePath);
  if (!resolved.startsWith(resolvedRoot)) {
    return { ok: false, message: 'Path escapes authorised library root' };
  }
  if (!fs.existsSync(resolved)) {
    return { ok: false, message: `Not found: ${resolved}` };
  }

  const base = path.basename(resolved);
  if (!COMPOUND_MANIFESTS.has(base)) {
    return { ok: false, message: `Not a compound entity: ${base}` };
  }

  const sourceDir = path.dirname(resolved);
  const destDir = path.join(path.dirname(sourceDir), newFolderName.trim());
  if (path.resolve(sourceDir) === path.resolve(destDir)) {
    return { ok: true, newAbsolutePath: resolved };
  }
  if (fs.existsSync(destDir)) {
    return { ok: false, message: `Folder already exists: ${newFolderName}` };
  }

  try {
    fs.renameSync(sourceDir, destDir);
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : `Failed to rename folder: ${String(err)}`,
    };
  }
  return { ok: true, newAbsolutePath: path.join(destDir, base) };
}
