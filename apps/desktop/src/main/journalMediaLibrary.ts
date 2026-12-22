import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { validateImageBytes } from '@mmg/domain';
import { renameSyncWithRetry } from '@mmg/domain';

const INDEX_NAME = '.media-index.json';
const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif']);

export type MediaSyncState = 'synced' | 'modified' | 'local_only';

export type MediaIndexEntry = {
  sha256: string;
  size: number;
  mtimeMs: number;
  remoteKey?: string;
  remoteSha256?: string;
};

export type MediaIndex = {
  files: Record<string, MediaIndexEntry>;
};

export type LocalMediaFile = {
  localName: string;
  absolutePath: string;
  sha256: string;
  size: number;
  mtimeMs: number;
  contentType: string;
  remoteKey: string | null;
  syncState: MediaSyncState;
};

export function blogMediaDir(root: string, blogSlug: string): string {
  return path.join(root, 'blogs', blogSlug, 'media');
}

export function digestFromMediaKey(key: string): string | null {
  const base = key.split('/').pop() ?? '';
  const match = /^([a-f0-9]{64})\.[a-z0-9]+$/i.exec(base);
  return match ? match[1].toLowerCase() : null;
}

export function mediaPreviewUrl(blogId: string, localName: string, sha256: string): string {
  return `mmg-media://image/${encodeURIComponent(blogId)}/${encodeURIComponent(localName)}?v=${sha256.slice(0, 12)}`;
}

export function listIconUrl(blogId: string, sha256: string): string {
  return `mmg-media://list-icon/${encodeURIComponent(blogId)}/${sha256}.webp`;
}

export function parseListIconUrl(requestUrl: string): { blogId: string; sha256: string } | null {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'mmg-media:' || url.hostname !== 'list-icon') return null;
  const [blogId, fileName] = url.pathname.split('/').filter(Boolean).map((part) => decodeURIComponent(part));
  const sha256 = fileName?.replace(/\.webp$/i, '') ?? '';
  if (!blogId || blogId.includes('..') || !/^[a-f0-9]{64}$/.test(sha256)) return null;
  return { blogId, sha256 };
}

export function parseMediaPreviewUrl(requestUrl: string): { blogId: string; localName: string } | null {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'mmg-media:' || url.hostname !== 'image') return null;
  const [blogId, localName] = url.pathname.split('/').filter(Boolean).map((part) => decodeURIComponent(part));
  if (!blogId || !localName || localName.includes('..')) return null;
  return { blogId, localName };
}

/** Read the blog media folder. Rehashes a file only when its size or mtime changed. */
export function scanMediaLibrary(blogDir: string): LocalMediaFile[] {
  const dir = path.join(blogDir, 'media');
  fs.mkdirSync(dir, { recursive: true });
  const index = readIndex(blogDir);
  let dirty = false;
  const seen = new Set<string>();
  const files: LocalMediaFile[] = [];
  for (const localName of fs.readdirSync(dir)) {
    if (!isImageName(localName)) continue;
    const absolutePath = path.join(dir, localName);
    const stat = fs.statSync(absolutePath);
    if (!stat.isFile()) continue;
    seen.add(localName);
    let entry = index.files[localName];
    if (!entry || entry.size !== stat.size || Math.abs(entry.mtimeMs - stat.mtimeMs) >= 1) {
      const bytes = fs.readFileSync(absolutePath);
      if (!imageKind(bytes, localName)) continue;
      entry = {
        sha256: createHash('sha256').update(bytes).digest('hex'),
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        remoteKey: entry?.remoteKey,
        remoteSha256: entry?.remoteSha256,
      };
      index.files[localName] = entry;
      dirty = true;
    }
    files.push(toLocalFile(localName, absolutePath, entry));
  }
  for (const name of Object.keys(index.files)) {
    if (!seen.has(name)) {
      delete index.files[name];
      dirty = true;
    }
  }
  if (dirty) writeIndex(blogDir, index);
  return files.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

export function reconcileMedia(
  local: Array<Pick<LocalMediaFile, 'localName' | 'sha256' | 'remoteKey'>>,
  remoteKeys: string[],
): { download: string[]; bind: Array<{ localName: string; remoteKey: string; remoteSha256: string }> } {
  const localBySha = new Map<string, string>();
  const localByKey = new Map<string, string>();
  for (const file of local) {
    if (!localBySha.has(file.sha256)) localBySha.set(file.sha256, file.localName);
    if (file.remoteKey) localByKey.set(file.remoteKey, file.localName);
  }
  const download: string[] = [];
  const bind: Array<{ localName: string; remoteKey: string; remoteSha256: string }> = [];
  for (const key of remoteKeys) {
    const sha = digestFromMediaKey(key);
    const boundName = localByKey.get(key);
    if (boundName) {
      const bound = local.find((file) => file.localName === boundName);
      if (bound && sha && bound.sha256 === sha) bind.push({ localName: bound.localName, remoteKey: key, remoteSha256: sha });
      continue;
    }
    if (sha && localBySha.has(sha)) {
      bind.push({ localName: localBySha.get(sha)!, remoteKey: key, remoteSha256: sha });
      continue;
    }
    download.push(key);
  }
  return { download, bind };
}

export function saveLocalMedia(blogDir: string, fileName: string, bytes: Uint8Array): { localName: string; sha256: string } {
  const sniffed = imageKind(bytes, fileName);
  if (!sniffed) throw new Error('Only PNG, JPEG, WebP, GIF, and AVIF images can be saved.');
  const dir = path.join(blogDir, 'media');
  fs.mkdirSync(dir, { recursive: true });
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const index = readIndex(blogDir);
  const existing = Object.entries(index.files).find(([, entry]) => entry.sha256 === sha256);
  if (existing && fs.existsSync(path.join(dir, existing[0]))) return { localName: existing[0], sha256 };
  const localName = uniqueName(dir, safeImageName(fileName, sniffed));
  const absolutePath = path.join(dir, localName);
  fs.writeFileSync(absolutePath, bytes);
  const stat = fs.statSync(absolutePath);
  index.files[localName] = { sha256, size: stat.size, mtimeMs: stat.mtimeMs };
  writeIndex(blogDir, index);
  return { localName, sha256 };
}

/** Replace an existing full-size image when the upload name matches; otherwise save as a new file. */
export function saveOrReplaceLocalMedia(
  blogDir: string,
  fileName: string,
  bytes: Uint8Array,
  options?: { replaceable?: (localName: string) => boolean },
): { localName: string; sha256: string; replaced: boolean } {
  const sniffed = imageKind(bytes, fileName);
  if (!sniffed) throw new Error('Only PNG, JPEG, WebP, GIF, and AVIF images can be saved.');
  const dir = path.join(blogDir, 'media');
  fs.mkdirSync(dir, { recursive: true });
  const digest = createHash('sha256').update(bytes).digest('hex');
  const index = readIndex(blogDir);
  const existing = Object.entries(index.files).find(([, entry]) => entry.sha256 === digest);
  if (existing && fs.existsSync(path.join(dir, existing[0]))) {
    return { localName: existing[0], sha256: digest, replaced: false };
  }
  const preferred = safeImageName(fileName, sniffed);
  const canReplace = fs.existsSync(path.join(dir, preferred))
    && (options?.replaceable?.(preferred) ?? true)
    && Boolean(index.files[preferred]);
  if (canReplace) {
    const replaced = replaceLocalMediaBytes(blogDir, preferred, bytes);
    return { ...replaced, replaced: true };
  }
  const saved = saveLocalMedia(blogDir, fileName, bytes);
  return { ...saved, replaced: false };
}

export function replaceLocalMediaBytes(blogDir: string, localName: string, bytes: Uint8Array): { localName: string; sha256: string } {
  const absolutePath = resolveMediaFile(path.join(blogDir, 'media'), localName);
  if (!absolutePath) throw new Error('That image is not in the local media folder.');
  if (!imageKind(bytes, localName)) throw new Error('The thumbnail format does not match its file name.');
  fs.writeFileSync(absolutePath, bytes);
  const stat = fs.statSync(absolutePath);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const index = readIndex(blogDir);
  const entry = index.files[localName];
  if (!entry) throw new Error('That image is not in the local media folder.');
  entry.sha256 = digest;
  entry.size = stat.size;
  entry.mtimeMs = stat.mtimeMs;
  writeIndex(blogDir, index);
  return { localName, sha256: digest };
}

export function rememberRemote(blogDir: string, localName: string, remoteKey: string, remoteSha256: string): void {
  const index = readIndex(blogDir);
  const entry = index.files[localName];
  if (!entry) return;
  entry.remoteKey = remoteKey;
  entry.remoteSha256 = remoteSha256;
  writeIndex(blogDir, index);
}

export function removeLocalMedia(blogDir: string, localName: string): void {
  const file = resolveMediaFile(path.join(blogDir, 'media'), localName);
  if (file) fs.rmSync(file, { force: true });
  const index = readIndex(blogDir);
  delete index.files[localName];
  writeIndex(blogDir, index);
}

export function resolveMediaFile(dir: string, localName: string): string | null {
  if (!localName || localName.includes('..') || localName.includes('/') || localName.includes('\\')) return null;
  const resolved = path.resolve(dir, localName);
  const root = path.resolve(dir);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) return null;
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
  return resolved;
}

export function mediaLibraryMessage(files: Array<{ syncState: MediaSyncState }>, downloaded = 0, includeClean = false): string {
  const fresh = files.filter((file) => file.syncState === 'local_only').length;
  const changed = files.filter((file) => file.syncState === 'modified').length;
  const parts: string[] = [];
  if (downloaded > 0) parts.push(`Copied ${downloaded} image${downloaded === 1 ? '' : 's'} from the server`);
  if (fresh > 0) parts.push(`${fresh} new image${fresh === 1 ? '' : 's'} ${fresh === 1 ? 'is' : 'are'} only on this computer`);
  if (changed > 0) parts.push(`${changed} image${changed === 1 ? '' : 's'} ${changed === 1 ? 'differs' : 'differ'} from the server copy`);
  if (parts.length === 0) return includeClean && files.length > 0 ? 'The media folder matches the server.' : '';
  if (fresh > 0 || changed > 0) parts.push('Push to send them to the server');
  return `${parts.join('. ')}.`;
}

function toLocalFile(localName: string, absolutePath: string, entry: MediaIndexEntry): LocalMediaFile {
  return {
    localName,
    absolutePath,
    sha256: entry.sha256,
    size: entry.size,
    mtimeMs: entry.mtimeMs,
    contentType: contentTypeForName(localName),
    remoteKey: entry.remoteKey ?? null,
    syncState: !entry.remoteKey || !entry.remoteSha256 ? 'local_only' : entry.sha256 === entry.remoteSha256 ? 'synced' : 'modified',
  };
}

function readIndex(blogDir: string): MediaIndex {
  const file = path.join(blogDir, INDEX_NAME);
  if (!fs.existsSync(file)) return { files: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as MediaIndex;
    if (!parsed || typeof parsed !== 'object' || !parsed.files || typeof parsed.files !== 'object') return { files: {} };
    return parsed;
  } catch {
    return { files: {} };
  }
}

function writeIndex(blogDir: string, index: MediaIndex): void {
  fs.mkdirSync(blogDir, { recursive: true });
  const file = path.join(blogDir, INDEX_NAME);
  const temp = path.join(blogDir, `.${INDEX_NAME}.${process.pid}.tmp`);
  fs.writeFileSync(temp, JSON.stringify(index));
  renameSyncWithRetry(temp, file);
}

function isImageName(name: string): boolean {
  if (name.startsWith('.')) return false;
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return IMAGE_EXT.has(ext);
}

function contentTypeForName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'avif') return 'image/avif';
  return 'image/jpeg';
}

function imageKind(bytes: Uint8Array, fileName: string): string | null {
  try {
    const checked = validateImageBytes(bytes, fileName);
    return checked.extension === 'jpeg' ? 'jpg' : checked.extension;
  } catch {
    return null;
  }
}

function safeImageName(fileName: string, sniffed: string): string {
  const base = path.basename(fileName).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^\.+/, '');
  const ext = sniffed === 'jpeg' ? 'jpg' : sniffed;
  const stem = base.replace(/\.[a-z0-9]+$/i, '') || 'image';
  return `${stem.slice(0, 80)}.${ext}`;
}

function uniqueName(dir: string, name: string): string {
  if (!fs.existsSync(path.join(dir, name))) return name;
  const ext = path.extname(name);
  const stem = path.basename(name, ext);
  let count = 2;
  let candidate = `${stem}-${count}${ext}`;
  while (fs.existsSync(path.join(dir, candidate))) {
    count += 1;
    candidate = `${stem}-${count}${ext}`;
  }
  return candidate;
}
