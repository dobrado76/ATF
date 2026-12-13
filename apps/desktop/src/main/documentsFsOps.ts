import fs from 'node:fs';
import path from 'node:path';
import { shell } from 'electron';
import { resolveUnderRoot } from './documentsService.js';
import { nextVersionFileName, parseFileVersion } from './documentsVersion.js';

export type DocumentsClipboardMode = 'copy' | 'cut';

export type DocumentsClipboard = {
  categoryId: string;
  mode: DocumentsClipboardMode;
  items: Array<{ relativePath: string; kind: 'file' | 'folder' }>;
};

let clipboard: DocumentsClipboard | null = null;

export function getDocumentsClipboard(): DocumentsClipboard | null {
  return clipboard;
}

export function setDocumentsClipboard(next: DocumentsClipboard | null): void {
  clipboard = next;
}

export function clearDocumentsClipboard(): void {
  clipboard = null;
}

function copyRecursive(src: string, dest: string): void {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const name of fs.readdirSync(src)) {
      copyRecursive(path.join(src, name), path.join(dest, name));
    }
    return;
  }
  fs.copyFileSync(src, dest);
}

function uniqueDestPath(destDir: string, baseName: string): string {
  let candidate = path.join(destDir, baseName);
  if (!fs.existsSync(candidate)) return candidate;
  const ext = path.extname(baseName);
  const stem = ext ? baseName.slice(0, -ext.length) : baseName;
  for (let i = 1; i < 10_000; i += 1) {
    candidate = path.join(destDir, `${stem} (${i})${ext}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Could not allocate a unique destination name');
}

export async function openDocumentPathAsync(
  absolutePath: string,
  kind: 'file' | 'folder',
): Promise<{ ok: boolean; message?: string }> {
  if (!fs.existsSync(absolutePath)) return { ok: false, message: 'Path does not exist' };
  if (kind === 'folder') {
    await shell.openPath(absolutePath);
    return { ok: true };
  }
  const err = await shell.openPath(absolutePath);
  if (err) return { ok: false, message: err };
  return { ok: true };
}

export function deleteDocumentPaths(
  rootFolder: string,
  relativePaths: string[],
): { ok: true } | { ok: false; message: string } {
  const absList: string[] = [];
  for (const rel of relativePaths) {
    const abs = resolveUnderRoot(rootFolder, rel);
    if (!abs) return { ok: false, message: 'Invalid path' };
    if (!fs.existsSync(abs)) return { ok: false, message: `Missing: ${rel}` };
    absList.push(abs);
  }
  absList.sort((a, b) => b.length - a.length);
  try {
    for (const abs of absList) {
      fs.rmSync(abs, { recursive: true, force: true });
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Delete failed' };
  }
}

export function renameDocumentOnDisk(
  rootFolder: string,
  sourceRelativePath: string,
  newBaseName: string,
): { ok: true; newRelativePath: string } | { ok: false; message: string } {
  const safe = newBaseName.trim().replace(/[<>:"|?*]/g, '').replace(/[/\\]/g, '');
  if (!safe || safe === '.' || safe === '..') {
    return { ok: false, message: 'Invalid name' };
  }
  const src = resolveUnderRoot(rootFolder, sourceRelativePath);
  if (!src || !fs.existsSync(src)) return { ok: false, message: 'Source does not exist' };
  const parent = path.dirname(src);
  const dest = path.join(parent, safe);
  if (path.resolve(dest) === path.resolve(src)) {
    return { ok: true, newRelativePath: sourceRelativePath.replace(/\\/g, '/') };
  }
  if (fs.existsSync(dest)) {
    return { ok: false, message: 'A file or folder with that name already exists' };
  }
  try {
    fs.renameSync(src, dest);
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Rename failed' };
  }
  const root = path.resolve(rootFolder);
  const rel = path.relative(root, dest).split(path.sep).join('/');
  return { ok: true, newRelativePath: rel };
}

/**
 * Copy file into sibling Archives/ (create if needed), then rename the original
 * in place to the next V## so OS identity stays on the live manuscript.
 */
export function increaseDocumentVersion(
  rootFolder: string,
  sourceRelativePath: string,
):
  | { ok: true; archivedRelativePath: string; newRelativePath: string; newFileName: string }
  | { ok: false; message: string } {
  const src = resolveUnderRoot(rootFolder, sourceRelativePath);
  if (!src || !fs.existsSync(src)) return { ok: false, message: 'Source does not exist' };
  if (!fs.statSync(src).isFile()) {
    return { ok: false, message: 'Increase Version only applies to files' };
  }
  const baseName = path.basename(src);
  const parsed = parseFileVersion(baseName);
  if (!parsed) {
    return { ok: false, message: 'Filename does not end with a V## version suffix' };
  }
  const nextName = nextVersionFileName(parsed);
  const parent = path.dirname(src);
  const archivesDir = path.join(parent, 'Archives');
  const nextPath = path.join(parent, nextName);
  if (fs.existsSync(nextPath)) {
    return { ok: false, message: `Next version already exists: ${nextName}` };
  }

  try {
    fs.mkdirSync(archivesDir, { recursive: true });
    const archiveDest = uniqueDestPath(archivesDir, baseName);
    fs.copyFileSync(src, archiveDest);
    fs.renameSync(src, nextPath);
    const root = path.resolve(rootFolder);
    return {
      ok: true,
      archivedRelativePath: path.relative(root, archiveDest).split(path.sep).join('/'),
      newRelativePath: path.relative(root, nextPath).split(path.sep).join('/'),
      newFileName: nextName,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Increase Version failed' };
  }
}

export function pasteDocumentsClipboard(
  rootFolder: string,
  categoryId: string,
  destDirRelativePath: string,
  clipOverride?: DocumentsClipboard,
): { ok: true; mode: DocumentsClipboardMode } | { ok: false; message: string } {
  const clip = clipOverride ?? clipboard;
  if (!clip || clip.items.length === 0) return { ok: false, message: 'Clipboard is empty' };
  if (clip.categoryId !== categoryId) {
    return { ok: false, message: 'Paste across document categories is not supported yet' };
  }
  const destDir = destDirRelativePath.trim()
    ? resolveUnderRoot(rootFolder, destDirRelativePath)
    : path.resolve(rootFolder);
  if (!destDir || !fs.existsSync(destDir) || !fs.statSync(destDir).isDirectory()) {
    return { ok: false, message: 'Destination folder does not exist' };
  }

  try {
    for (const item of clip.items) {
      const src = resolveUnderRoot(rootFolder, item.relativePath);
      if (!src || !fs.existsSync(src)) {
        return { ok: false, message: `Missing source: ${item.relativePath}` };
      }
      if (item.kind === 'folder') {
        const relInto = path.relative(src, destDir);
        if (relInto === '' || (!relInto.startsWith('..') && !path.isAbsolute(relInto))) {
          return { ok: false, message: 'Cannot paste a folder into itself' };
        }
      }
      const base = path.basename(src);
      if (clip.mode === 'copy') {
        const dest = uniqueDestPath(destDir, base);
        copyRecursive(src, dest);
      } else {
        const dest = path.join(destDir, base);
        if (path.resolve(dest) === path.resolve(src)) continue;
        if (fs.existsSync(dest)) {
          return { ok: false, message: `Destination already exists: ${base}` };
        }
        fs.renameSync(src, dest);
      }
    }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Paste failed' };
  }

  if (clip.mode === 'cut' && !clipOverride) clipboard = null;
  return { ok: true, mode: clip.mode };
}

export type DocumentItemProperties = {
  absolutePath: string;
  relativePath: string;
  kind: 'file' | 'folder';
  name: string;
  sizeBytes: number | null;
  createdAt: string | null;
  modifiedAt: string | null;
  accessedAt: string | null;
};

export function getDocumentItemProperties(
  rootFolder: string,
  relativePath: string,
  kind: 'file' | 'folder',
): { ok: true; properties: DocumentItemProperties } | { ok: false; message: string } {
  const abs = relativePath.trim()
    ? resolveUnderRoot(rootFolder, relativePath)
    : path.resolve(rootFolder);
  if (!abs || !fs.existsSync(abs)) return { ok: false, message: 'Path does not exist' };
  try {
    const stat = fs.statSync(abs);
    return {
      ok: true,
      properties: {
        absolutePath: abs,
        relativePath: relativePath.replace(/\\/g, '/') || '(root)',
        kind,
        name: path.basename(abs),
        sizeBytes: stat.isFile() ? stat.size : null,
        createdAt: Number.isFinite(stat.birthtimeMs)
          ? new Date(stat.birthtimeMs).toISOString()
          : null,
        modifiedAt: Number.isFinite(stat.mtimeMs) ? new Date(stat.mtimeMs).toISOString() : null,
        accessedAt: Number.isFinite(stat.atimeMs) ? new Date(stat.atimeMs).toISOString() : null,
      },
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Could not read properties' };
  }
}
