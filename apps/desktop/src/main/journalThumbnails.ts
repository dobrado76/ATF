import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { articleThumbnail, collectMediaReferences, type JournalArticle } from '@mmg/domain';
import {
  replaceLocalMediaBytes,
  resolveMediaFile,
  saveLocalMedia,
  scanMediaLibrary,
  type LocalMediaFile,
  type MediaSyncState,
} from './journalMediaLibrary.js';
import { renameSyncWithRetry } from '@mmg/domain';

export const THUMBNAIL_WIDTH = 480;
export const THUMBNAIL_HEIGHT = 320;
export const LIST_ICON_SIZE = 64;

type MediaRef = { localName: string; remoteKey?: string | null; syncState?: MediaSyncState };
type ThumbArticle = { featuredImage?: string; thumbnail?: unknown };

export function referenceNamesFile(reference: string, fileName: string): boolean {
  if (!reference || !fileName) return false;
  const bare = reference.split(/[?#]/)[0] ?? '';
  return bare === fileName || bare.endsWith(`/${fileName}`);
}

export function mediaReferenceMatches(reference: string, file: MediaRef): boolean {
  if (referenceNamesFile(reference, file.localName)) return true;
  const remoteName = file.remoteKey?.split('/').pop() ?? '';
  return referenceNamesFile(reference, remoteName);
}

export function thumbnailLocalNames(articles: ThumbArticle[], files: MediaRef[]): Set<string> {
  const hidden = new Set<string>();
  for (const article of articles) {
    const thumb = articleThumbnail(article);
    if (!thumb) continue;
    for (const file of files) {
      if (mediaReferenceMatches(thumb, file)) hidden.add(file.localName);
    }
  }
  return hidden;
}

export function pointAtMediaKey(reference: string, key: string): string {
  const name = key.split('/').pop() ?? key;
  if (/^[a-z][a-z0-9+.-]*:/i.test(reference)) {
    const url = new URL(reference);
    url.pathname = `/${key}`;
    url.search = '';
    url.hash = '';
    return url.toString();
  }
  const bare = reference.split(/[?#]/)[0] ?? reference;
  if (bare.startsWith('/') || bare.includes('/')) return bare.startsWith('/') ? `/${key}` : key;
  return name;
}

export type MediaRebind = {
  localName: string;
  previousKey: string | null;
  remoteKey: string;
};

export function retargetArticleMedia(article: JournalArticle, files: MediaRef[], rebinds: MediaRebind[] = []): JournalArticle {
  const rewrite = (reference: string): string => {
    if (!reference) return reference;
    for (const rebind of rebinds) {
      const matchedPrevious = rebind.previousKey
        ? mediaReferenceMatches(reference, { localName: rebind.localName, remoteKey: rebind.previousKey })
        : false;
      if (matchedPrevious || mediaReferenceMatches(reference, { localName: rebind.localName, remoteKey: null })) {
        return pointAtMediaKey(reference, rebind.remoteKey);
      }
    }
    const file = files.find((item) => item.remoteKey && mediaReferenceMatches(reference, item));
    if (!file?.remoteKey) return reference;
    const remoteName = file.remoteKey.split('/').pop() ?? '';
    if (referenceNamesFile(reference, remoteName)) return reference;
    return pointAtMediaKey(reference, file.remoteKey);
  };
  const next: JournalArticle = {
    ...article,
    featuredImage: rewrite(article.featuredImage),
    imageSources: article.imageSources.map(rewrite),
    markdown: article.markdown,
  };
  let markdown = article.markdown;
  for (const reference of [...collectMediaReferences(article)].sort((left, right) => right.length - left.length)) {
    const updated = rewrite(reference);
    if (updated !== reference) markdown = markdown.split(reference).join(updated);
  }
  next.markdown = markdown;
  const thumb = articleThumbnail(article);
  if (thumb) next.thumbnail = rewrite(thumb);
  return next;
}

export function articleMediaChanged(before: JournalArticle, after: JournalArticle): boolean {
  return before.featuredImage !== after.featuredImage
    || before.markdown !== after.markdown
    || articleThumbnail(before) !== articleThumbnail(after)
    || before.imageSources.join('\0') !== after.imageSources.join('\0');
}

export function shouldRefreshThumbnail(source: MediaRef & { syncState: MediaSyncState }, articles: ThumbArticle[], files: MediaRef[]): boolean {
  const paired = articles.filter((article) => articleThumbnail(article) && mediaReferenceMatches(article.featuredImage ?? '', source));
  if (paired.length === 0) return false;
  if (source.syncState !== 'synced') return true;
  return paired.some((article) => {
    const thumb = articleThumbnail(article);
    const match = files.find((file) => mediaReferenceMatches(thumb, file));
    return !match || match.syncState !== 'synced';
  });
}

export function listIconPath(blogDir: string, sha256: string): string {
  return path.join(blogDir, '.list-icons', `${sha256}.webp`);
}

export function listIconKeyForUrl(url: string): string {
  const name = new URL(url).pathname.split('/').pop() ?? '';
  const named = /^([a-f0-9]{64})\.[a-z0-9]+$/i.exec(name);
  if (named?.[1]) return named[1].toLowerCase();
  return createHash('sha256').update(url).digest('hex');
}

/** Turn a featured-image reference into an https URL on this blog’s own site. */
export function featuredSourceUrl(reference: string, publicBaseUrl: string, siteOrigin: string): string | null {
  const trimmed = reference.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  const allowed = new Set<string>();
  for (const origin of [publicBaseUrl, siteOrigin]) {
    try {
      allowed.add(new URL(origin).origin);
    } catch {
      // Ignore a blog that has no website origin yet.
    }
  }
  if (allowed.size === 0) return null;
  let url: URL;
  try {
    url = /^https:\/\//i.test(trimmed) ? new URL(trimmed) : new URL(trimmed, [...allowed][0]);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !allowed.has(url.origin)) return null;
  return url.toString();
}

export function rememberListIconSources(blogDir: string, sources: Record<string, string>): void {
  if (Object.keys(sources).length === 0) return;
  const file = path.join(blogDir, '.list-icons', 'sources.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let current: Record<string, string> = {};
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
    current = Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  } catch {
    current = {};
  }
  const next = { ...current, ...sources };
  fs.writeFileSync(file, JSON.stringify(next));
}

export function listIconSource(blogDir: string, sha256: string): string | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(blogDir, '.list-icons', 'sources.json'), 'utf8')) as Record<string, unknown>;
    const source = parsed[sha256];
    return typeof source === 'string' ? source : null;
  } catch {
    return null;
  }
}

/** Write a 64×64 cover once. A later call with the same source checksum only checks that the file is there. */
export async function ensureListIcon(blogDir: string, source: { absolutePath: string; sha256: string }): Promise<void> {
  if (!/^[a-f0-9]{64}$/.test(source.sha256)) throw new Error('The list icon needs a source checksum.');
  const target = listIconPath(blogDir, source.sha256);
  if (fs.existsSync(target) && fs.statSync(target).size > 0) return;
  await writeListIcon(blogDir, source.sha256, new Uint8Array(fs.readFileSync(source.absolutePath)));
}

export async function writeListIcon(blogDir: string, sha256: string, sourceBytes: Uint8Array): Promise<void> {
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error('The list icon needs a source checksum.');
  const target = listIconPath(blogDir, sha256);
  if (fs.existsSync(target) && fs.statSync(target).size > 0) return;
  const rendered = await renderListIcon(sourceBytes);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temporary, rendered);
  renameSyncWithRetry(temporary, target);
}

export async function renderListIcon(bytes: Uint8Array): Promise<Uint8Array> {
  const output = await sharp(Buffer.from(bytes))
    .rotate()
    .resize(LIST_ICON_SIZE, LIST_ICON_SIZE, { fit: 'cover', position: 'centre' })
    .webp({ quality: 70 })
    .toBuffer();
  if (output.byteLength === 0) throw new Error('The list icon could not be created.');
  return new Uint8Array(output);
}

export async function renderArticleThumbnail(bytes: Uint8Array): Promise<Uint8Array> {
  const output = await sharp(Buffer.from(bytes))
    .rotate()
    .resize(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  if (output.byteLength === 0) throw new Error('The thumbnail could not be created.');
  return new Uint8Array(output);
}

export async function regeneratePairedThumbnails(blogDir: string, source: LocalMediaFile, articles: ThumbArticle[]): Promise<string[]> {
  const files = scanMediaLibrary(blogDir);
  const targets: string[] = [];
  const seen = new Set<string>();
  for (const article of articles) {
    const thumb = articleThumbnail(article);
    if (!thumb || !mediaReferenceMatches(article.featuredImage ?? '', source)) continue;
    const match = files.find((file) => mediaReferenceMatches(thumb, file) && file.localName !== source.localName);
    const wanted = thumb.split(/[?#]/)[0]?.split('/').pop() ?? '';
    const localName = match?.localName || wanted;
    if (!localName || localName === source.localName || seen.has(localName)) continue;
    if (!localName.toLowerCase().endsWith('.webp')) throw new Error('Article thumbnails are WebP images.');
    seen.add(localName);
    targets.push(localName);
  }
  if (targets.length === 0) return [];
  const rendered = await renderArticleThumbnail(new Uint8Array(fs.readFileSync(source.absolutePath)));
  const updated: string[] = [];
  for (const localName of targets) {
    if (resolveMediaFile(path.join(blogDir, 'media'), localName)) {
      replaceLocalMediaBytes(blogDir, localName, rendered);
      updated.push(localName);
      continue;
    }
    const saved = saveLocalMedia(blogDir, localName, rendered);
    updated.push(saved.localName);
  }
  return updated;
}
