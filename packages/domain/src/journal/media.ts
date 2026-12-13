import { createHash } from 'node:crypto';
import { JOURNAL_MEDIA_PREFIX, type JournalArticle, MAX_MEDIA_BYTES } from './article.js';
import { sha256 } from './bytes.js';
import { JournalProtocolError } from './errors.js';

export const MEDIA_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'] as const;
export type MediaExtension = (typeof MEDIA_EXTENSIONS)[number];

const MIME: Record<MediaExtension, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

export function mediaContentType(extension: MediaExtension): string {
  return MIME[extension];
}

export function mediaObjectKey(digest: string, extension: MediaExtension, prefix = JOURNAL_MEDIA_PREFIX): string {
  return `${prefix.replace(/\/+$/, '')}/${digest}.${extension}`;
}

export function sniffImage(bytes: Uint8Array): MediaExtension | null {
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'png';
  }
  const head = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.byteLength, 16)));
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) return 'gif';
  if (
    bytes.byteLength >= 12 &&
    head.startsWith('RIFF') &&
    new TextDecoder().decode(bytes.subarray(8, 12)) === 'WEBP'
  ) {
    return 'webp';
  }
  if (bytes.byteLength >= 12 && new TextDecoder().decode(bytes.subarray(4, 12)).includes('ftyp')) {
    const brand = new TextDecoder().decode(bytes.subarray(4, Math.min(bytes.byteLength, 32)));
    if (brand.includes('avif') || brand.includes('avis')) return 'avif';
  }
  return null;
}

export function validateImageBytes(bytes: Uint8Array, fileName: string): { extension: MediaExtension; contentType: string } {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_MEDIA_BYTES) {
    throw new JournalProtocolError('validation', 'Images must be non-empty and at most 32 MiB.');
  }
  const sniffed = sniffImage(bytes);
  if (!sniffed) {
    throw new JournalProtocolError('validation', 'Only PNG, JPEG, WebP, GIF, and AVIF images can be uploaded.');
  }
  const fromName = fileName.split('.').pop()?.toLowerCase();
  if (fromName && MEDIA_EXTENSIONS.includes(fromName as MediaExtension)) {
    const named = fromName as MediaExtension;
    const namedKind = named === 'jpeg' ? 'jpg' : named;
    const sniffedKind = sniffed === 'jpeg' ? 'jpg' : sniffed;
    if (namedKind !== sniffedKind) {
      throw new JournalProtocolError('validation', 'The file extension does not match the image contents.');
    }
    return { extension: named, contentType: mediaContentType(named) };
  }
  return { extension: sniffed, contentType: mediaContentType(sniffed) };
}

export function sha256Hex(bytes: Uint8Array): string {
  return sha256(bytes);
}

const MARKDOWN_IMAGE = /!\[[^\]]*]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const HTML_IMAGE = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;

export function articleThumbnail(article: { thumbnail?: unknown }): string {
  return typeof article.thumbnail === 'string' ? article.thumbnail.trim() : '';
}

export function collectMediaReferences(article: Pick<JournalArticle, 'markdown' | 'featuredImage' | 'imageSources'> & { thumbnail?: unknown }): string[] {
  const refs = new Set<string>();
  if (article.featuredImage) refs.add(article.featuredImage);
  const thumbnail = articleThumbnail(article);
  if (thumbnail) refs.add(thumbnail);
  for (const source of article.imageSources ?? []) {
    if (source) refs.add(source);
  }
  for (const match of article.markdown.matchAll(MARKDOWN_IMAGE)) {
    if (match[1]) refs.add(match[1]);
  }
  for (const match of article.markdown.matchAll(HTML_IMAGE)) {
    if (match[1]) refs.add(match[1]);
  }
  return [...refs];
}

export function referenceMatchesKey(reference: string, key: string): boolean {
  const file = key.split('/').pop() ?? key;
  if (reference === key || reference.endsWith(`/${key}`) || reference.endsWith(`/${file}`)) return true;
  if (reference.includes(key)) return true;
  try {
    const url = new URL(reference);
    return url.pathname.endsWith(`/${key}`) || url.pathname.endsWith(`/${file}`);
  } catch {
    return false;
  }
}

export function articlesReferencing(articles: JournalArticle[], key: string): string[] {
  return articles
    .filter((article) => collectMediaReferences(article).some((reference) => referenceMatchesKey(reference, key)))
    .map((article) => article.postId);
}

export function publicMediaUrl(publicBaseUrl: string, key: string): string {
  return `${publicBaseUrl.replace(/\/$/, '')}/${key}`;
}

export function isAllowedMediaKey(key: string, prefix = JOURNAL_MEDIA_PREFIX): boolean {
  const normalised = prefix.replace(/\/+$/, '');
  return key.startsWith(`${normalised}/`) && !key.includes('..');
}

/** Content hash helper exposed for tests that build fixture bytes. */
export function digestBytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
