import { SCHEMA_VERSION } from '@mmg/schemas';
import {
  DEFAULT_ARTICLE_API_PATTERN,
  DEFAULT_PUBLIC_PATH_PATTERN,
  JOURNAL_MEDIA_PREFIX,
  JOURNAL_PREFIX,
} from './article.js';
import { MEANINGFULNESS_BLOG_ID } from './blogIds.js';

export { MEANINGFULNESS_BLOG_ID };

export const BLOG_ENTITY_SCHEMA = 'mmg://schemas/blog/1.0.0';

export type BlogStatus = 'enabled' | 'disabled' | 'unavailable';

export type BlogRemixTarget = {
  id: string;
  label: string;
};

export type BlogRecord = {
  $schema: string;
  schemaVersion: '1.0.0';
  id: string;
  entityType: 'blog';
  title: string;
  /** Folder and file name under `blogs/`. Stable after creation. */
  slug?: string;
  description?: string;
  status: BlogStatus;
  siteOrigin: string;
  publicPathPattern: string;
  articleApiPattern: string;
  endpoint: string;
  publicationBucket: string;
  mediaBucket: string;
  prefix: string;
  mediaPrefix: string;
  publicBaseUrl: string;
  guidanceDocumentId?: string;
  /** Prefill IP on new articles for this blog. */
  defaultIpId?: string;
  /** Prefill Assets on new articles for this blog (filtered to defaultIpId when set). */
  defaultAssetIds?: string[];
  topics: string[];
  remixTargets: BlogRemixTarget[];
  timeOffset: string;
  createdAt?: string;
  updatedAt?: string;
};

export function articleBlogId(record: { blogId?: string } | null | undefined): string {
  const id = record?.blogId?.trim();
  return id || MEANINGFULNESS_BLOG_ID;
}

export function meaningfulnessBlogRecord(input: {
  siteOrigin?: string;
  endpoint?: string;
  publicationBucket?: string;
  mediaBucket?: string;
  prefix?: string;
  mediaPrefix?: string;
  publicBaseUrl?: string;
  publicPathPattern?: string;
  articleApiPattern?: string;
  topics?: string[];
  remixTargets?: BlogRemixTarget[];
  timeOffset?: string;
  now?: string;
}): BlogRecord {
  const now = input.now ?? new Date().toISOString();
  return {
    $schema: BLOG_ENTITY_SCHEMA,
    schemaVersion: SCHEMA_VERSION,
    id: MEANINGFULNESS_BLOG_ID,
    entityType: 'blog',
    title: 'Meaningfulness — Journal',
    slug: 'meaningfulness-journal',
    status: 'enabled',
    siteOrigin: input.siteOrigin ?? '',
    publicPathPattern: input.publicPathPattern?.trim() || DEFAULT_PUBLIC_PATH_PATTERN,
    articleApiPattern: input.articleApiPattern?.trim() || DEFAULT_ARTICLE_API_PATTERN,
    endpoint: input.endpoint ?? '',
    publicationBucket: input.publicationBucket ?? '',
    mediaBucket: input.mediaBucket ?? '',
    prefix: input.prefix?.trim() || JOURNAL_PREFIX,
    mediaPrefix: input.mediaPrefix?.trim() || JOURNAL_MEDIA_PREFIX,
    publicBaseUrl: input.publicBaseUrl ?? '',
    topics: cleanTopics(input.topics),
    remixTargets: cleanRemixTargets(input.remixTargets),
    timeOffset: input.timeOffset?.trim() || '+00:00',
    createdAt: now,
    updatedAt: now,
  };
}

export function parseBlogRecord(value: unknown): BlogRecord | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Partial<BlogRecord>;
  if (record.entityType !== 'blog' || typeof record.id !== 'string' || typeof record.title !== 'string') return null;
  if (record.status !== 'enabled' && record.status !== 'disabled' && record.status !== 'unavailable') return null;
  return {
    $schema: typeof record.$schema === 'string' ? record.$schema : BLOG_ENTITY_SCHEMA,
    schemaVersion: '1.0.0',
    id: record.id,
    entityType: 'blog',
    title: record.title,
    ...(validSlug(record.slug) ? { slug: record.slug } : {}),
    ...(typeof record.description === 'string' && record.description.trim() ? { description: record.description } : {}),
    status: record.status,
    siteOrigin: stringOf(record.siteOrigin),
    publicPathPattern: stringOf(record.publicPathPattern) || DEFAULT_PUBLIC_PATH_PATTERN,
    articleApiPattern: stringOf(record.articleApiPattern) || DEFAULT_ARTICLE_API_PATTERN,
    endpoint: stringOf(record.endpoint),
    publicationBucket: stringOf(record.publicationBucket),
    mediaBucket: stringOf(record.mediaBucket),
    prefix: stringOf(record.prefix) || JOURNAL_PREFIX,
    mediaPrefix: stringOf(record.mediaPrefix) || JOURNAL_MEDIA_PREFIX,
    publicBaseUrl: stringOf(record.publicBaseUrl),
    ...(typeof record.guidanceDocumentId === 'string' && record.guidanceDocumentId.trim()
      ? { guidanceDocumentId: record.guidanceDocumentId.trim() }
      : {}),
    ...(typeof record.defaultIpId === 'string' && record.defaultIpId.trim()
      ? { defaultIpId: record.defaultIpId.trim() }
      : {}),
    ...(cleanIdList(record.defaultAssetIds).length
      ? { defaultAssetIds: cleanIdList(record.defaultAssetIds) }
      : {}),
    topics: cleanTopics(record.topics),
    remixTargets: cleanRemixTargets(record.remixTargets),
    timeOffset: stringOf(record.timeOffset),
    ...(typeof record.createdAt === 'string' ? { createdAt: record.createdAt } : {}),
    ...(typeof record.updatedAt === 'string' ? { updatedAt: record.updatedAt } : {}),
  };
}

function cleanIdList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

function validSlug(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 80;
}

function stringOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function cleanTopics(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim());
}

function cleanRemixTargets(value: unknown): BlogRemixTarget[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const targets: BlogRemixTarget[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { id?: unknown; label?: unknown };
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const label = typeof row.label === 'string' ? row.label.trim() : '';
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    targets.push({ id, label });
  }
  return targets;
}
