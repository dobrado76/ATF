import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { computeRevisionToken, validateDocumentsCatalogue, detachLibraryRoot, resolvePortablePath, isDropboxAliasPath, localiseDropboxPath, renameSyncWithRetry } from '@mmg/domain';
import { serializeCanonicalJson } from '@mmg/schemas';
import { libraryService } from './libraryService.js';
import { configuredDocumentsDropboxRoot } from './libraryAccess/documentsRoot.js';

export type DocumentFingerprint = {
  size: number;
  mtimeMs: number;
  quickHash: string;
};

export type DocumentOverlayEntry = {
  id: string;
  kind: 'file' | 'folder';
  relativePath: string;
  title?: string;
  hidden?: boolean;
  fingerprint?: DocumentFingerprint;
  osFileId?: string;
  orphanAbsolutePath?: string;
  missing?: boolean;
};

export type DocumentCategory = {
  id: string;
  title: string;
  rootFolder?: string;
  entries: DocumentOverlayEntry[];
};

export type DocumentsCatalogue = {
  $schema: string;
  schemaVersion: '2.0.0';
  categories: DocumentCategory[];
};

export type DocumentsTreeNode = {
  name: string;
  relativePath: string;
  kind: 'file' | 'folder';
  absolutePath: string;
  entryId?: string;
  title?: string;
  hidden?: boolean;
  missing?: boolean;
  children?: DocumentsTreeNode[];
};

const EMPTY: DocumentsCatalogue = {
  $schema: 'mmg://schemas/documents-catalogue/2.0.0',
  schemaVersion: '2.0.0',
  categories: [],
};

const QUICK_HASH_BYTES = 64 * 1024;

function resolveStoredFolder(libraryRoot: string, stored: string): string {
  if (isDropboxAliasPath(stored)) {
    const dropbox = configuredDocumentsDropboxRoot();
    return (dropbox && localiseDropboxPath(stored, dropbox)) || stored;
  }
  return resolvePortablePath(libraryRoot, stored);
}

function presentCatalogue(libraryRoot: string, catalogue: DocumentsCatalogue): DocumentsCatalogue {
  return {
    ...catalogue,
    categories: catalogue.categories.map((category) => ({
      ...category,
      ...(category.rootFolder
        ? { rootFolder: resolveStoredFolder(libraryRoot, category.rootFolder) }
        : {}),
      entries: category.entries.map((entry) => ({
        ...entry,
        ...(entry.orphanAbsolutePath
          ? { orphanAbsolutePath: resolveStoredFolder(libraryRoot, entry.orphanAbsolutePath) }
          : {}),
      })),
    })),
  };
}

function storeCatalogue(libraryRoot: string, catalogue: DocumentsCatalogue): DocumentsCatalogue {
  return detachLibraryRoot(libraryRoot, catalogue);
}

function catalogueFile(root: string): string {
  return path.join(root, 'documents', 'catalogue.json');
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function toPosixRelative(rel: string): string {
  return rel.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
}

export function resolveUnderRoot(rootFolder: string, relativePath: string): string | null {
  const root = path.resolve(rootFolder.trim());
  const target = path.resolve(root, relativePath.replace(/\//g, path.sep));
  const rel = path.relative(root, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return target;
}

function osFileIdFromStat(stat: fs.Stats): string | undefined {
  try {
    const ino = String(stat.ino);
    if (!ino || ino === '0') return undefined;
    return `${String(stat.dev)}:${ino}`;
  } catch {
    return undefined;
  }
}

function quickHashFile(absolutePath: string, size: number): string {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(absolutePath, 'r');
  try {
    const headLen = Math.min(QUICK_HASH_BYTES, size);
    if (headLen > 0) {
      const head = Buffer.alloc(headLen);
      fs.readSync(fd, head, 0, headLen, 0);
      hash.update(head);
    }
    if (size > QUICK_HASH_BYTES) {
      const tailLen = Math.min(QUICK_HASH_BYTES, size - QUICK_HASH_BYTES);
      const tail = Buffer.alloc(tailLen);
      fs.readSync(fd, tail, 0, tailLen, size - tailLen);
      hash.update(tail);
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function fingerprintFile(absolutePath: string): DocumentFingerprint | undefined {
  try {
    const stat = fs.statSync(absolutePath);
    if (!stat.isFile()) return undefined;
    return {
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      quickHash: quickHashFile(absolutePath, stat.size),
    };
  } catch {
    return undefined;
  }
}

type ScannedNode = {
  name: string;
  relativePath: string;
  kind: 'file' | 'folder';
  absolutePath: string;
  fingerprint?: DocumentFingerprint;
  osFileId?: string;
  children?: ScannedNode[];
};

function scanDirectory(rootFolder: string, relativeDir: string): ScannedNode[] {
  const absDir = relativeDir
    ? path.join(rootFolder, relativeDir.replace(/\//g, path.sep))
    : rootFolder;
  if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) return [];

  const nodes: ScannedNode[] = [];
  for (const name of fs.readdirSync(absDir)) {
    if (name === '.' || name === '..') continue;
    const absolutePath = path.join(absDir, name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(absolutePath);
    } catch {
      continue;
    }
    const relativePath = toPosixRelative(
      relativeDir ? `${relativeDir}/${name}` : name,
    );
    if (stat.isDirectory()) {
      nodes.push({
        name,
        relativePath,
        kind: 'folder',
        absolutePath,
        osFileId: osFileIdFromStat(stat),
        children: scanDirectory(rootFolder, relativePath),
      });
    } else if (stat.isFile()) {
      nodes.push({
        name,
        relativePath,
        kind: 'file',
        absolutePath,
        fingerprint: fingerprintFile(absolutePath),
        osFileId: osFileIdFromStat(stat),
      });
    }
  }
  // Explorer-style: folders first, then files; ascending by name within each group.
  nodes.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
  return nodes;
}

function flattenScan(nodes: ScannedNode[], out: ScannedNode[] = []): ScannedNode[] {
  for (const n of nodes) {
    out.push(n);
    if (n.children) flattenScan(n.children, out);
  }
  return out;
}

function fpKey(fp: DocumentFingerprint): string {
  return `${fp.size}|${fp.quickHash}`;
}

function reconcileEntries(
  existing: DocumentOverlayEntry[],
  scanned: ScannedNode[],
): DocumentOverlayEntry[] {
  const flat = flattenScan(scanned);
  const byPath = new Map(flat.map((n) => [n.relativePath, n]));
  const usedScan = new Set<string>();
  const next: DocumentOverlayEntry[] = [];

  for (const e of existing) {
    if (e.orphanAbsolutePath) {
      next.push({ ...e, missing: !fs.existsSync(e.orphanAbsolutePath) });
    }
  }

  const remainingExisting = existing.filter((e) => !e.orphanAbsolutePath);
  const unmatchedExisting: DocumentOverlayEntry[] = [];

  for (const e of remainingExisting) {
    const hit = byPath.get(e.relativePath);
    if (hit && hit.kind === e.kind) {
      usedScan.add(hit.relativePath);
      next.push({
        ...e,
        fingerprint: hit.fingerprint ?? e.fingerprint,
        osFileId: hit.osFileId ?? e.osFileId,
        missing: false,
      });
    } else {
      unmatchedExisting.push(e);
    }
  }

  const unmatchedScan = flat.filter((n) => !usedScan.has(n.relativePath));

  for (const e of unmatchedExisting) {
    let match: ScannedNode | undefined;
    if (e.osFileId) {
      match = unmatchedScan.find((n) => n.osFileId && n.osFileId === e.osFileId && n.kind === e.kind);
    }
    if (!match && e.fingerprint) {
      const key = fpKey(e.fingerprint);
      match = unmatchedScan.find(
        (n) => n.kind === e.kind && n.fingerprint && fpKey(n.fingerprint) === key,
      );
    }
    if (match) {
      usedScan.add(match.relativePath);
      const idx = unmatchedScan.indexOf(match);
      if (idx >= 0) unmatchedScan.splice(idx, 1);
      next.push({
        ...e,
        relativePath: match.relativePath,
        fingerprint: match.fingerprint ?? e.fingerprint,
        osFileId: match.osFileId ?? e.osFileId,
        missing: false,
      });
    } else {
      next.push({ ...e, missing: true });
    }
  }

  for (const n of flat) {
    if (usedScan.has(n.relativePath)) continue;
    const initialTitle = defaultEntryTitle(n.name, n.kind);
    next.push({
      id: newId(n.kind === 'folder' ? 'dir' : 'doc'),
      kind: n.kind,
      relativePath: n.relativePath,
      fingerprint: n.fingerprint,
      osFileId: n.osFileId,
      missing: false,
      ...(initialTitle ? { title: initialTitle } : {}),
    });
  }

  return next;
}

/**
 * First-time cosmetic title for a newly registered path.
 * Files: basename without the final extension (e.g. `Report V3.docx` → `Report V3`).
 * Folders keep display fallback to the on-disk name (no synthetic title).
 */
function defaultEntryTitle(name: string, kind: 'file' | 'folder'): string | undefined {
  if (kind !== 'file') return undefined;
  const base = name.trim();
  if (!base) return undefined;
  const dot = base.lastIndexOf('.');
  // No extension, or leading-dot names like `.gitignore`
  if (dot <= 0) return base;
  const stem = base.slice(0, dot).trim();
  return stem || base;
}

function displayLabel(node: { name: string; title?: string }): string {
  return node.title?.trim() || node.name;
}

function sortTreeByTitle(nodes: DocumentsTreeNode[]): DocumentsTreeNode[] {
  const sorted = [...nodes].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    const byTitle = displayLabel(a).localeCompare(displayLabel(b), undefined, {
      sensitivity: 'base',
    });
    if (byTitle !== 0) return byTitle;
    return a.relativePath.localeCompare(b.relativePath, undefined, { sensitivity: 'base' });
  });
  return sorted.map((n) =>
    n.children?.length ? { ...n, children: sortTreeByTitle(n.children) } : n,
  );
}

function attachOverlayToTree(
  nodes: ScannedNode[],
  byPath: Map<string, DocumentOverlayEntry>,
): DocumentsTreeNode[] {
  const attached = nodes.map((n) => {
    const entry = byPath.get(n.relativePath);
    const children = n.children ? attachOverlayToTree(n.children, byPath) : undefined;
    return {
      name: n.name,
      relativePath: n.relativePath,
      kind: n.kind,
      absolutePath: n.absolutePath,
      entryId: entry?.id,
      title: entry?.title,
      hidden: entry?.hidden,
      missing: entry?.missing,
      ...(children ? { children } : {}),
    };
  });
  return sortTreeByTitle(attached);
}

function filterHiddenTree(nodes: DocumentsTreeNode[], showHidden: boolean): DocumentsTreeNode[] {
  if (showHidden) return nodes;
  const out: DocumentsTreeNode[] = [];
  for (const n of nodes) {
    if (n.hidden) continue;
    const children = n.children ? filterHiddenTree(n.children, false) : undefined;
    out.push({ ...n, ...(children ? { children } : {}) });
  }
  return out;
}

type StoredTreeNode = {
  name: string;
  relativePath: string;
  kind: 'file' | 'folder';
  entryId?: string;
  title?: string;
  hidden?: boolean;
  missing?: boolean;
  children?: StoredTreeNode[];
};

type DocumentsTreeCacheRecord = {
  version: 1;
  categoryId: string;
  rootFolder: string;
  scannedAt: string;
  tree: StoredTreeNode[];
};

type MemoryTreeCache = {
  libraryRoot: string;
  byCategory: Map<string, DocumentsTreeCacheRecord>;
};

let treeMemory: MemoryTreeCache | null = null;

type DocumentsMirrorBinding = {
  cacheRoot: string;
  catalogue: DocumentsCatalogue;
  stage: (catalogue: DocumentsCatalogue) => { ok: true } | { ok: false; message: string };
};

let mirror: DocumentsMirrorBinding | null = null;

export function bindDocumentsMirror(next: DocumentsMirrorBinding | null): void {
  mirror = next;
  invalidateTreeCache(next?.cacheRoot ?? null);
}

function catalogueRoot(): string | null {
  return mirror?.cacheRoot ?? libraryService.getRoot();
}

function treeCacheDir(libraryRoot: string): string {
  return path.join(libraryRoot, '.generated', 'documents-trees');
}

function treeCacheFile(libraryRoot: string, categoryId: string): string {
  const safe = categoryId.replace(/[^a-zA-Z0-9._-]+/g, '_');
  return path.join(treeCacheDir(libraryRoot), `${safe}.json`);
}

function ensureTreeMemory(libraryRoot: string): MemoryTreeCache {
  if (!treeMemory || treeMemory.libraryRoot !== libraryRoot) {
    treeMemory = { libraryRoot, byCategory: new Map() };
  }
  return treeMemory;
}

function stripAbsolutePaths(nodes: DocumentsTreeNode[]): StoredTreeNode[] {
  return nodes.map((node) => ({
    name: node.name,
    relativePath: node.relativePath,
    kind: node.kind,
    ...(node.entryId ? { entryId: node.entryId } : {}),
    ...(node.title ? { title: node.title } : {}),
    ...(node.hidden ? { hidden: true } : {}),
    ...(node.missing ? { missing: true } : {}),
    ...(node.children?.length ? { children: stripAbsolutePaths(node.children) } : {}),
  }));
}

function rehydrateTree(nodes: StoredTreeNode[], rootFolder: string): DocumentsTreeNode[] {
  return nodes.map((node) => {
    const absolutePath = path.join(rootFolder, node.relativePath.replace(/\//g, path.sep));
    return {
      name: node.name,
      relativePath: node.relativePath,
      kind: node.kind,
      absolutePath,
      ...(node.entryId ? { entryId: node.entryId } : {}),
      ...(node.title ? { title: node.title } : {}),
      ...(node.hidden ? { hidden: true } : {}),
      ...(node.missing ? { missing: true } : {}),
      ...(node.children?.length ? { children: rehydrateTree(node.children, rootFolder) } : {}),
    };
  });
}

function readTreeCache(libraryRoot: string, categoryId: string): DocumentsTreeCacheRecord | null {
  const memory = ensureTreeMemory(libraryRoot);
  const warm = memory.byCategory.get(categoryId);
  if (warm) return warm;
  const file = treeCacheFile(libraryRoot, categoryId);
  if (!fs.existsSync(file)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as DocumentsTreeCacheRecord;
    if (!raw || raw.version !== 1 || raw.categoryId !== categoryId || !Array.isArray(raw.tree)) return null;
    memory.byCategory.set(categoryId, raw);
    return raw;
  } catch {
    return null;
  }
}

function writeTreeCache(
  libraryRoot: string,
  categoryId: string,
  rootFolder: string,
  tree: DocumentsTreeNode[],
): void {
  const record: DocumentsTreeCacheRecord = {
    version: 1,
    categoryId,
    rootFolder,
    scannedAt: new Date().toISOString(),
    tree: stripAbsolutePaths(tree),
  };
  const memory = ensureTreeMemory(libraryRoot);
  memory.byCategory.set(categoryId, record);
  try {
    const dir = treeCacheDir(libraryRoot);
    fs.mkdirSync(dir, { recursive: true });
    const file = treeCacheFile(libraryRoot, categoryId);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, serializeCanonicalJson(record), 'utf8');
    renameSyncWithRetry(tmp, file);
  } catch {
    // Cache is disposable; scan still succeeded.
  }
}

function invalidateTreeCache(libraryRoot: string | null, categoryId?: string): void {
  if (!libraryRoot) {
    treeMemory = null;
    return;
  }
  const memory = ensureTreeMemory(libraryRoot);
  if (!categoryId) {
    memory.byCategory.clear();
    return;
  }
  memory.byCategory.delete(categoryId);
  try {
    const file = treeCacheFile(libraryRoot, categoryId);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  } catch {
    // ignore
  }
}

/** Migrate v1 link catalogue → v2 overlay. */
export function migrateCatalogueV1ToV2(raw: unknown): DocumentsCatalogue {
  if (!raw || typeof raw !== 'object') return { ...EMPTY, categories: [] };
  const r = raw as Record<string, unknown>;
  const categoriesIn = Array.isArray(r.categories) ? r.categories : [];
  const categories: DocumentCategory[] = [];

  for (const cat of categoriesIn) {
    if (!cat || typeof cat !== 'object') continue;
    const c = cat as Record<string, unknown>;
    const id = typeof c.id === 'string' ? c.id.trim() : '';
    const title = typeof c.title === 'string' ? c.title.trim() : '';
    if (!id || !title) continue;
    const rootFolder =
      typeof c.rootFolder === 'string' && c.rootFolder.trim() ? c.rootFolder.trim() : undefined;
    const entries: DocumentOverlayEntry[] = [];
    const rootResolved = rootFolder ? path.resolve(rootFolder) : null;

    const ingestLink = (link: Record<string, unknown>) => {
      const lid = typeof link.id === 'string' ? link.id.trim() : newId('doc');
      const value = typeof link.value === 'string' ? link.value.trim() : '';
      const label =
        typeof link.label === 'string' && link.label.trim() ? link.label.trim() : undefined;
      if (!value) return;
      if (rootResolved) {
        const abs = path.resolve(value);
        const rel = path.relative(rootResolved, abs);
        if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
          entries.push({
            id: lid,
            kind: 'file',
            relativePath: toPosixRelative(rel),
            ...(label ? { title: label } : {}),
          });
          return;
        }
      }
      entries.push({
        id: lid,
        kind: 'file',
        relativePath: `__orphan__/${lid}`,
        orphanAbsolutePath: value,
        ...(label ? { title: label } : {}),
      });
    };

    if (Array.isArray(c.documents)) {
      for (const d of c.documents) {
        if (d && typeof d === 'object') ingestLink(d as Record<string, unknown>);
      }
    }
    if (Array.isArray(c.subcategories)) {
      for (const sub of c.subcategories) {
        if (!sub || typeof sub !== 'object') continue;
        const s = sub as Record<string, unknown>;
        const docs = Array.isArray(s.documents) ? s.documents : [];
        for (const d of docs) {
          if (d && typeof d === 'object') ingestLink(d as Record<string, unknown>);
        }
      }
    }
    // Also accept already-v2 entries shape if mixed
    if (Array.isArray(c.entries)) {
      for (const e of c.entries) {
        if (!e || typeof e !== 'object') continue;
        const row = e as Record<string, unknown>;
        const eid = typeof row.id === 'string' ? row.id.trim() : '';
        const kind = row.kind === 'folder' ? 'folder' : 'file';
        const relativePath =
          typeof row.relativePath === 'string' ? toPosixRelative(row.relativePath) : '';
        if (!eid || !relativePath) continue;
        entries.push({
          id: eid,
          kind,
          relativePath,
          ...(typeof row.title === 'string' && row.title.trim() ? { title: row.title.trim() } : {}),
          ...(row.hidden === true ? { hidden: true } : {}),
          ...(typeof row.orphanAbsolutePath === 'string' && row.orphanAbsolutePath.trim()
            ? { orphanAbsolutePath: row.orphanAbsolutePath.trim() }
            : {}),
        });
      }
    }

    categories.push({
      id,
      title,
      ...(rootFolder ? { rootFolder } : {}),
      entries,
    });
  }

  return {
    $schema: 'mmg://schemas/documents-catalogue/2.0.0',
    schemaVersion: '2.0.0',
    categories,
  };
}

function normalizeCatalogue(raw: unknown): DocumentsCatalogue {
  if (!raw || typeof raw !== 'object') return { ...EMPTY, categories: [] };
  const r = raw as Record<string, unknown>;
  const ver = r.schemaVersion;
  if (ver !== '2.0.0') return migrateCatalogueV1ToV2(raw);

  const categoriesIn = Array.isArray(r.categories) ? r.categories : [];
  const categories: DocumentCategory[] = [];
  for (const cat of categoriesIn) {
    if (!cat || typeof cat !== 'object') continue;
    const c = cat as Record<string, unknown>;
    const id = typeof c.id === 'string' ? c.id.trim() : '';
    const title = typeof c.title === 'string' ? c.title.trim() : '';
    if (!id || !title) continue;
    const rootFolder =
      typeof c.rootFolder === 'string' && c.rootFolder.trim() ? c.rootFolder.trim() : undefined;
    const entries: DocumentOverlayEntry[] = [];
    if (Array.isArray(c.entries)) {
      for (const e of c.entries) {
        if (!e || typeof e !== 'object') continue;
        const row = e as Record<string, unknown>;
        const eid = typeof row.id === 'string' ? row.id.trim() : '';
        const kind = row.kind === 'folder' ? 'folder' : 'file';
        const relativePath =
          typeof row.relativePath === 'string' ? toPosixRelative(row.relativePath) : '';
        if (!eid || !relativePath) continue;
        const fpRaw = row.fingerprint;
        let fingerprint: DocumentFingerprint | undefined;
        if (fpRaw && typeof fpRaw === 'object') {
          const f = fpRaw as Record<string, unknown>;
          if (
            typeof f.size === 'number' &&
            typeof f.mtimeMs === 'number' &&
            typeof f.quickHash === 'string'
          ) {
            fingerprint = { size: f.size, mtimeMs: f.mtimeMs, quickHash: f.quickHash };
          }
        }
        entries.push({
          id: eid,
          kind,
          relativePath,
          ...(typeof row.title === 'string' && row.title.trim() ? { title: row.title.trim() } : {}),
          ...(row.hidden === true ? { hidden: true } : {}),
          ...(fingerprint ? { fingerprint } : {}),
          ...(typeof row.osFileId === 'string' && row.osFileId.trim()
            ? { osFileId: row.osFileId.trim() }
            : {}),
          ...(typeof row.orphanAbsolutePath === 'string' && row.orphanAbsolutePath.trim()
            ? { orphanAbsolutePath: row.orphanAbsolutePath.trim() }
            : {}),
          ...(row.missing === true ? { missing: true } : {}),
        });
      }
    }
    categories.push({ id, title, ...(rootFolder ? { rootFolder } : {}), entries });
  }
  return {
    $schema: 'mmg://schemas/documents-catalogue/2.0.0',
    schemaVersion: '2.0.0',
    categories,
  };
}

function writeCatalogue(file: string, catalogue: DocumentsCatalogue, writeBak: boolean): void {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  if (writeBak && fs.existsSync(file)) {
    try {
      fs.copyFileSync(file, `${file}.bak`);
    } catch {
      /* ignore bak failures */
    }
  }
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, serializeCanonicalJson(catalogue), 'utf8');
  renameSyncWithRetry(tmp, file);
}

const PREVIEW_MAX_BYTES = 25 * 1024 * 1024;
/** PSD composites are often larger than typical PDFs/images. */
const PREVIEW_MAX_BYTES_PSD = 80 * 1024 * 1024;

export type LocalFilePreview =
  | {
      ok: true;
      kind: 'pdf' | 'image' | 'docx' | 'psd' | 'text' | 'json' | 'html' | 'markdown' | 'css' | 'xml' | 'csv' | 'javascript';
      mime: string;
      dataUrl: string;
      fileName: string;
      sizeBytes: number;
      revision?: string;
    }
  | { ok: false; message: string; unsupported?: boolean; code?: string };

export function previewLocalFile(absolutePath: string): LocalFilePreview {
  const normalised = path.resolve(absolutePath.trim());
  if (!path.isAbsolute(normalised)) {
    return { ok: false, message: 'Path must be absolute' };
  }
  if (!fs.existsSync(normalised) || !fs.statSync(normalised).isFile()) {
    return { ok: false, message: 'File does not exist' };
  }
  const stat = fs.statSync(normalised);
  const ext = path.extname(normalised).toLowerCase();
  const maxBytes = ext === '.psd' ? PREVIEW_MAX_BYTES_PSD : PREVIEW_MAX_BYTES;
  if (stat.size > maxBytes) {
    return { ok: false, message: 'File is too large to preview in-app (use Reveal / Open).' };
  }
  const fileName = path.basename(normalised);
  const sizeBytes = stat.size;
  const buf = fs.readFileSync(normalised);
  if (ext === '.pdf') {
    return {
      ok: true,
      kind: 'pdf',
      mime: 'application/pdf',
      dataUrl: `data:application/pdf;base64,${buf.toString('base64')}`,
      fileName,
      sizeBytes,
    };
  }
  if (ext === '.docx') {
    return {
      ok: true,
      kind: 'docx',
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      dataUrl: `data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${buf.toString('base64')}`,
      fileName,
      sizeBytes,
    };
  }
  if (ext === '.psd') {
    return {
      ok: true,
      kind: 'psd',
      mime: 'image/vnd.adobe.photoshop',
      dataUrl: `data:image/vnd.adobe.photoshop;base64,${buf.toString('base64')}`,
      fileName,
      sizeBytes,
    };
  }
  const textKinds: Record<string, { kind: 'text' | 'json' | 'html' | 'markdown' | 'css' | 'xml' | 'csv' | 'javascript'; mime: string }> = {
    '.txt': { kind: 'text', mime: 'text/plain;charset=utf-8' },
    '.json': { kind: 'json', mime: 'application/json;charset=utf-8' },
    '.html': { kind: 'html', mime: 'text/html;charset=utf-8' },
    '.htm': { kind: 'html', mime: 'text/html;charset=utf-8' },
    '.md': { kind: 'markdown', mime: 'text/markdown;charset=utf-8' },
    '.markdown': { kind: 'markdown', mime: 'text/markdown;charset=utf-8' },
    '.css': { kind: 'css', mime: 'text/css;charset=utf-8' },
    '.xml': { kind: 'xml', mime: 'application/xml;charset=utf-8' },
    '.csv': { kind: 'csv', mime: 'text/csv;charset=utf-8' },
    '.js': { kind: 'javascript', mime: 'text/javascript;charset=utf-8' },
    '.mjs': { kind: 'javascript', mime: 'text/javascript;charset=utf-8' },
    '.cjs': { kind: 'javascript', mime: 'text/javascript;charset=utf-8' },
  };
  const textKind = textKinds[ext];
  if (textKind) {
    return {
      ok: true,
      kind: textKind.kind,
      mime: textKind.mime,
      dataUrl: `data:${textKind.mime};base64,${buf.toString('base64')}`,
      fileName,
      sizeBytes,
      revision: computeRevisionToken(normalised),
    };
  }
  const imageMime: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
  };
  const mime = imageMime[ext];
  if (mime) {
    return {
      ok: true,
      kind: 'image',
      mime,
      dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
      fileName,
      sizeBytes,
    };
  }
  return {
    ok: false,
    unsupported: true,
    message:
      'In-app preview supports PDF, Word (.docx), Photoshop (.psd), Markdown, JSON, HTML, CSS, XML, CSV, JavaScript, text, and images. Use Open or Reveal for this file type.',
  };
}

const EDITABLE_EXTENSIONS = new Set(['.txt', '.md', '.markdown', '.json', '.html', '.htm', '.css', '.xml', '.csv', '.js', '.mjs', '.cjs']);

function isInsideDirectory(parent: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate));
  return relative.length > 0 && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/** Overwrite one text file that already lives under a Documents category folder. */
export function writeTextFile(
  absolutePath: string,
  contents: string,
  expectedRevision?: string,
): { ok: true; revision: string } | { ok: false; message: string; code?: string } {
  const root = libraryService.getRoot();
  if (!root && !mirror) return { ok: false, message: 'Open a library first.' };
  const normalised = path.resolve(absolutePath.trim());
  const extension = path.extname(normalised).toLowerCase();
  if (!EDITABLE_EXTENSIONS.has(extension)) return { ok: false, message: 'This file type cannot be edited here.' };
  if (!fs.existsSync(normalised) || !fs.statSync(normalised).isFile()) {
    return { ok: false, message: 'File does not exist.' };
  }
  if (Buffer.byteLength(contents, 'utf8') > PREVIEW_MAX_BYTES) {
    return { ok: false, message: 'File is too large to save from the editor.' };
  }
  const folders = documentsService.get().categories
    .map((category) => category.rootFolder)
    .filter((folder): folder is string => typeof folder === 'string' && folder.trim().length > 0);
  if (!folders.some((folder) => isInsideDirectory(folder, normalised))) {
    return { ok: false, message: 'That file is outside the Documents folders for this library.' };
  }
  try {
    const realFile = fs.realpathSync(normalised);
    const staysInside = folders.some((folder) => {
      const realFolder = fs.realpathSync(folder);
      return isInsideDirectory(realFolder, realFile);
    });
    if (!staysInside) {
      return { ok: false, message: 'That file is outside the Documents folders for this library.' };
    }
  } catch {
    return { ok: false, message: 'That file is outside the Documents folders for this library.' };
  }
  if (expectedRevision) {
    const current = computeRevisionToken(normalised);
    if (current !== expectedRevision) {
      return {
        ok: false,
        code: 'stale_revision',
        message: 'This file changed on the library since you opened it. Your edits are still here and were not saved.',
      };
    }
  }
  const temporary = `${normalised}.${process.pid}.mcc-tmp`;
  fs.writeFileSync(temporary, contents, 'utf8');
  renameSyncWithRetry(temporary, normalised);
  return { ok: true, revision: computeRevisionToken(normalised) };
}

export function normalizeDocumentsCatalogue(raw: unknown): DocumentsCatalogue {
  return normalizeCatalogue(raw);
}

export const documentsService = {
  get(): DocumentsCatalogue {
    if (mirror) return mirror.catalogue;
    const root = libraryService.getRoot();
    if (!root) return { ...EMPTY, categories: [] };
    const file = catalogueFile(root);
    if (!fs.existsSync(file)) return { ...EMPTY, categories: [] };
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
      const wasV1 =
        !raw ||
        typeof raw !== 'object' ||
        (raw as { schemaVersion?: unknown }).schemaVersion !== '2.0.0';
      const catalogue = normalizeCatalogue(raw);
      if (wasV1) {
        const validation = validateDocumentsCatalogue(storeCatalogue(root, catalogue), file);
        if (validation.ok) writeCatalogue(file, storeCatalogue(root, catalogue), true);
      }
      return presentCatalogue(root, catalogue);
    } catch {
      return { ...EMPTY, categories: [] };
    }
  },

  save(
    input: DocumentsCatalogue,
  ): { ok: true; catalogue: DocumentsCatalogue } | { ok: false; message: string } {
    if (mirror) {
      const catalogue = normalizeCatalogue(input);
      const validation = validateDocumentsCatalogue(catalogue, path.join(mirror.cacheRoot, 'catalogue.json'));
      if (!validation.ok) {
        return {
          ok: false,
          message: validation.findings.map((finding) => finding.message).join('; ') || 'Invalid catalogue',
        };
      }
      const staged = mirror.stage(catalogue);
      if (!staged.ok) return staged;
      mirror = { ...mirror, catalogue };
      return { ok: true, catalogue };
    }
    const root = libraryService.getRoot();
    if (!root) return { ok: false, message: 'No library open' };
    const catalogue = normalizeCatalogue(input);
    const stored = storeCatalogue(root, catalogue);
    const absolutePath = catalogueFile(root);
    const validation = validateDocumentsCatalogue(stored, absolutePath);
    if (!validation.ok) {
      return {
        ok: false,
        message: validation.findings.map((f) => f.message).join('; ') || 'Invalid catalogue',
      };
    }
    try {
      writeCatalogue(absolutePath, stored, false);
      return { ok: true, catalogue: presentCatalogue(root, stored) };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Save failed' };
    }
  },

  getCategoryTree(
    categoryId: string,
    showHidden = false,
  ):
    | {
        ok: true;
        catalogue: DocumentsCatalogue;
        tree: DocumentsTreeNode[];
        fromCache: true;
        scannedAt: string;
      }
    | { ok: false; message: string } {
    const libraryRoot = catalogueRoot();
    if (!libraryRoot) return { ok: false, message: 'No library open' };
    const catalogue = this.get();
    const cat = catalogue.categories.find((c) => c.id === categoryId);
    if (!cat) return { ok: false, message: 'Category not found' };
    if (!cat.rootFolder?.trim()) {
      return { ok: false, message: 'Set a root folder for this category first.' };
    }
    const rootFolder = path.resolve(cat.rootFolder.trim());
    const cached = readTreeCache(libraryRoot, categoryId);
    if (!cached) return { ok: false, message: 'No cached tree yet.' };
    if (path.resolve(cached.rootFolder) !== rootFolder) {
      invalidateTreeCache(libraryRoot, categoryId);
      return { ok: false, message: 'Cached tree is for a different root folder.' };
    }
    const tree = filterHiddenTree(rehydrateTree(cached.tree, rootFolder), showHidden);
    return {
      ok: true,
      catalogue,
      tree,
      fromCache: true,
      scannedAt: cached.scannedAt,
    };
  },

  scanCategory(
    categoryId: string,
    showHidden = false,
  ):
    | { ok: true; catalogue: DocumentsCatalogue; tree: DocumentsTreeNode[]; fromCache?: false }
    | { ok: false; message: string } {
    const libraryRoot = catalogueRoot();
    if (!libraryRoot) return { ok: false, message: 'No library open' };
    const catalogue = this.get();
    const cat = catalogue.categories.find((c) => c.id === categoryId);
    if (!cat) return { ok: false, message: 'Category not found' };
    if (!cat.rootFolder?.trim()) {
      return { ok: false, message: 'Set a root folder for this category first.' };
    }
    const rootFolder = path.resolve(cat.rootFolder.trim());
    if (!fs.existsSync(rootFolder) || !fs.statSync(rootFolder).isDirectory()) {
      return { ok: false, message: 'Root folder does not exist.' };
    }
    const scanned = scanDirectory(rootFolder, '');
    const entries = reconcileEntries(cat.entries ?? [], scanned);
    const nextCat: DocumentCategory = { ...cat, rootFolder, entries };
    const nextCatalogue: DocumentsCatalogue = {
      ...catalogue,
      categories: catalogue.categories.map((c) => (c.id === categoryId ? nextCat : c)),
    };
    const saved = this.save(nextCatalogue);
    if (!saved.ok) return saved;

    const byPath = new Map(entries.map((e) => [e.relativePath, e]));
    const fullTree = attachOverlayToTree(scanned, byPath);
    writeTreeCache(libraryRoot, categoryId, rootFolder, fullTree);
    const tree = filterHiddenTree(fullTree, showHidden);
    // Append missing non-orphan overlays as flat stubs under a synthetic bucket if needed — skip for v1 UI (hidden from tree)
    return { ok: true, catalogue: saved.catalogue, tree };
  },

  setEntryMeta(
    categoryId: string,
    entryId: string,
    patch: { title?: string | null; hidden?: boolean },
  ): { ok: true; catalogue: DocumentsCatalogue } | { ok: false; message: string } {
    const catalogue = this.get();
    const cat = catalogue.categories.find((c) => c.id === categoryId);
    if (!cat) return { ok: false, message: 'Category not found' };
    const entries = (cat.entries ?? []).map((e) => {
      if (e.id !== entryId) return e;
      const next = { ...e };
      if ('title' in patch) {
        if (patch.title == null || !String(patch.title).trim()) delete next.title;
        else next.title = String(patch.title).trim();
      }
      if (typeof patch.hidden === 'boolean') {
        if (patch.hidden) next.hidden = true;
        else delete next.hidden;
      }
      return next;
    });
    return this.save({
      ...catalogue,
      categories: catalogue.categories.map((c) =>
        c.id === categoryId ? { ...c, entries } : c,
      ),
    });
  },

  mkdir(
    categoryId: string,
    parentRelativePath: string,
    folderName: string,
  ): { ok: true; catalogue: DocumentsCatalogue } | { ok: false; message: string } {
    const catalogue = this.get();
    const cat = catalogue.categories.find((c) => c.id === categoryId);
    if (!cat?.rootFolder) return { ok: false, message: 'Category root folder required' };
    const safeName = folderName.trim().replace(/[<>:"|?*]/g, '').replace(/[/\\]/g, '');
    if (!safeName) return { ok: false, message: 'Invalid folder name' };
    const parent = parentRelativePath.trim()
      ? resolveUnderRoot(cat.rootFolder, parentRelativePath)
      : path.resolve(cat.rootFolder);
    if (!parent) return { ok: false, message: 'Invalid parent path' };
    const target = path.join(parent, safeName);
    try {
      fs.mkdirSync(target, { recursive: false });
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'mkdir failed' };
    }
    return { ok: true, catalogue: this.get() };
  },

  move(
    categoryId: string,
    sourceRelativePath: string,
    destDirRelativePath: string,
  ): { ok: true; catalogue: DocumentsCatalogue } | { ok: false; message: string } {
    const catalogue = this.get();
    const cat = catalogue.categories.find((c) => c.id === categoryId);
    if (!cat?.rootFolder) return { ok: false, message: 'Category root folder required' };
    const src = resolveUnderRoot(cat.rootFolder, sourceRelativePath);
    const destDir = destDirRelativePath.trim()
      ? resolveUnderRoot(cat.rootFolder, destDirRelativePath)
      : path.resolve(cat.rootFolder);
    if (!src || !destDir) return { ok: false, message: 'Invalid path' };
    if (!fs.existsSync(src)) return { ok: false, message: 'Source does not exist' };
    if (!fs.existsSync(destDir) || !fs.statSync(destDir).isDirectory()) {
      return { ok: false, message: 'Destination folder does not exist' };
    }
    const base = path.basename(src);
    const dest = path.join(destDir, base);
    if (path.resolve(dest) === path.resolve(src)) {
      return { ok: true, catalogue };
    }
    if (fs.existsSync(dest)) return { ok: false, message: 'Destination already exists' };
    // Prevent moving a folder into itself
    const relInto = path.relative(src, dest);
    if (relInto && !relInto.startsWith('..') && !path.isAbsolute(relInto)) {
      return { ok: false, message: 'Cannot move a folder into itself' };
    }
    try {
      fs.renameSync(src, dest);
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Move failed' };
    }
    return { ok: true, catalogue: this.get() };
  },

  resolveEntryLink(value: string):
    | {
        ok: true;
        absolutePath: string;
        kind: 'file' | 'folder';
        categoryId: string;
        entryId: string;
        title?: string;
        relativePath: string;
      }
    | { ok: false; message: string } {
    const match = /^mmg:\/\/documents\/([^/]+)\/([^/]+)$/i.exec(String(value ?? '').trim());
    if (!match) {
      return { ok: false, message: 'Invalid Document link value' };
    }
    let categoryId: string;
    let entryId: string;
    try {
      categoryId = decodeURIComponent(match[1]!);
      entryId = decodeURIComponent(match[2]!);
    } catch {
      return { ok: false, message: 'Invalid Document link value' };
    }
    const catalogue = this.get();
    const cat = catalogue.categories.find((c) => c.id === categoryId);
    if (!cat) return { ok: false, message: 'Document category not found' };
    if (!cat.rootFolder?.trim()) {
      return { ok: false, message: 'Category has no root folder' };
    }
    const entry = (cat.entries ?? []).find((e) => e.id === entryId);
    if (!entry) return { ok: false, message: 'Document entry not found' };
    if (entry.missing) return { ok: false, message: 'Document is missing on disk' };
    const absolutePath = resolveUnderRoot(
      cat.rootFolder.trim(),
      entry.relativePath.replace(/\//g, path.sep),
    );
    if (!absolutePath) {
      return { ok: false, message: 'Document path escapes its configured category root' };
    }
    if (!fs.existsSync(absolutePath)) {
      return { ok: false, message: 'Document path does not exist' };
    }
    return {
      ok: true,
      absolutePath,
      kind: entry.kind,
      categoryId,
      entryId,
      relativePath: entry.relativePath,
      ...(entry.title?.trim() ? { title: entry.title.trim() } : {}),
    };
  },
};
