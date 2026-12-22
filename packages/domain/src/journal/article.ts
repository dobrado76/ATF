import { canonicalJson } from './bytes.js';
import { JournalProtocolError } from './errors.js';

export const JOURNAL_PREFIX = 'journal';
export const JOURNAL_MEDIA_PREFIX = 'journal/media';
export const DEFAULT_PUBLIC_PATH_PATTERN = '/blog/f/{slug}';
export const DEFAULT_ARTICLE_API_PATTERN = '/api/journal/article/{slug}';
export const JOURNAL_MANIFEST_KEY = `${JOURNAL_PREFIX}/index.json`;
/** Left blank so a new article does not publish under someone else's name. */
export const PUBLIC_AUTHOR = '';
export const MAX_MEDIA_BYTES = 32 * 1024 * 1024;

const TIMEZONE = /(Z|[+-]\d{2}:\d{2})$/;
// eslint-disable-next-line no-control-regex -- control characters are matched deliberately
const SLUG_FORBIDDEN = /[/?#\u0000-\u001F\u007F]/;
const EDITION = /^[a-z0-9][a-z0-9-]{0,63}$/;

export type JournalVisibility = 'published' | 'unpublished';

export type JournalArticle = {
  postId: string;
  slug: string;
  title: string;
  publishedAt: string;
  description: string;
  markdown: string;
  migrated: boolean;
  categories: string[];
  tags: string[];
  featuredImage: string;
  thumbnail?: string;
  coverAlt: string;
  imageSources: string[];
  updatedAt?: string;
  author?: string;
  contentStatus?: string;
  wordCount?: number;
  newsletterEdition?: string;
  [key: string]: unknown;
};

export type JournalSummary = {
  postId: string;
  slug: string;
  title: string;
  publishedAt: string;
  description: string;
  migrated: boolean;
  categories: string[];
  tags: string[];
  featuredImage: string;
  coverAlt: string;
  imageSources: string[];
  updatedAt?: string;
  wordCount?: number;
  contentStatus?: string;
  newsletterEdition?: string;
};

export function formatIsoWithOffset(date: Date, timeZone = 'UTC'): string {
  if (timeZone === 'Z' || /^[+-]\d{2}:\d{2}$/.test(timeZone)) {
    return formatFixedOffset(date, timeZone);
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'longOffset',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  let offset = (parts.timeZoneName ?? 'GMT').replace(/^GMT|^UTC/, '');
  if (!offset || offset === 'Z') offset = 'Z';
  else if (/^[+-]\d{2}$/.test(offset)) offset = `${offset}:00`;
  else if (/^[+-]\d{4}$/.test(offset)) offset = `${offset.slice(0, 3)}:${offset.slice(3)}`;
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return `${parts.year}-${parts.month}-${parts.day}T${hour}:${parts.minute}:${parts.second}${offset}`;
}

function formatFixedOffset(date: Date, offset: string): string {
  if (offset === 'Z' || offset === '+00:00') return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const match = /^([+-])(\d{2}):(\d{2})$/.exec(offset);
  if (!match) return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const sign = match[1] === '-' ? -1 : 1;
  const minutes = sign * (Number(match[2]) * 60 + Number(match[3]));
  const wall = new Date(date.getTime() + minutes * 60_000).toISOString().slice(0, 19);
  return `${wall}${offset}`;
}

export function countWords(markdown: string): number {
  const words = markdown.trim().split(/\s+/).filter(Boolean);
  return words.length;
}

export function proposeSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    // eslint-disable-next-line no-control-regex -- control characters are matched deliberately
    .replace(/[/?#\u0000-\u001F\u007F]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function applyArticlePathPattern(pattern: string, slug: string): string {
  const value = (pattern || DEFAULT_PUBLIC_PATH_PATTERN).trim();
  if (!value.includes('{slug}') || !value.startsWith('/') || value.includes('..') || value.includes('://') || value.includes('\\')) {
    throw new JournalProtocolError('validation', 'The article path pattern must start with / and include {slug}.');
  }
  return value.replaceAll('{slug}', encodeURIComponent(slug));
}

export function publicArticleUrl(siteOrigin: string, slug: string, pattern = DEFAULT_PUBLIC_PATH_PATTERN): string {
  const origin = siteOrigin.replace(/\/$/, '');
  return `${origin}${applyArticlePathPattern(pattern, slug)}`;
}

export function assertExplicitTimezone(value: string, field: string): void {
  if (Number.isNaN(Date.parse(value)) || !TIMEZONE.test(value)) {
    throw new JournalProtocolError(
      'validation',
      `${field} must be an ISO date-time with an explicit timezone.`,
    );
  }
}

export function assertSlug(slug: string): void {
  if (typeof slug !== 'string' || slug.length === 0 || SLUG_FORBIDDEN.test(slug)) {
    throw new JournalProtocolError(
      'validation',
      'Slug must be a non-empty string without /, ?, #, or control characters.',
    );
  }
}

function requireString(source: Record<string, unknown>, field: string): string {
  const value = source[field];
  if (typeof value !== 'string' || value.length === 0) {
    throw new JournalProtocolError('validation', `${field} is required.`);
  }
  return value;
}

function stringArray(value: unknown, field: string, fallback: boolean): string[] {
  if (value === undefined && fallback) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new JournalProtocolError('validation', `${field} must be an array of strings.`);
  }
  return [...value];
}

export function validateArticle(input: unknown): JournalArticle {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new JournalProtocolError('validation', 'Article must be an object.');
  }
  const source = input as Record<string, unknown>;
  const article: JournalArticle = { ...(source as JournalArticle) };
  article.postId = requireString(source, 'postId');
  article.slug = requireString(source, 'slug');
  assertSlug(article.slug);
  article.title = requireString(source, 'title');
  article.publishedAt = requireString(source, 'publishedAt');
  assertExplicitTimezone(article.publishedAt, 'publishedAt');
  article.description = typeof source.description === 'string' ? source.description : '';
  if (typeof source.description !== 'string') {
    throw new JournalProtocolError('validation', 'description is required.');
  }
  if (typeof source.markdown !== 'string') {
    throw new JournalProtocolError('validation', 'markdown is required.');
  }
  article.markdown = source.markdown;
  if (typeof source.migrated !== 'boolean') {
    throw new JournalProtocolError('validation', 'migrated must be a boolean.');
  }
  article.migrated = source.migrated;
  article.categories = stringArray(source.categories, 'categories', source.categories === undefined);
  article.tags = stringArray(source.tags, 'tags', source.tags === undefined);
  article.imageSources = stringArray(source.imageSources, 'imageSources', source.imageSources === undefined);
  article.featuredImage = typeof source.featuredImage === 'string' ? source.featuredImage : '';
  if (source.featuredImage !== undefined && typeof source.featuredImage !== 'string') {
    throw new JournalProtocolError('validation', 'featuredImage must be a string.');
  }
  if (source.thumbnail !== undefined && typeof source.thumbnail !== 'string') {
    throw new JournalProtocolError('validation', 'thumbnail must be a string.');
  }
  if (typeof source.thumbnail === 'string') article.thumbnail = source.thumbnail;
  else delete article.thumbnail;
  article.coverAlt = typeof source.coverAlt === 'string' ? source.coverAlt : '';
  if (source.coverAlt !== undefined && typeof source.coverAlt !== 'string') {
    throw new JournalProtocolError('validation', 'coverAlt must be a string.');
  }
  if (source.updatedAt !== undefined) {
    if (typeof source.updatedAt !== 'string') {
      throw new JournalProtocolError('validation', 'updatedAt must be a string.');
    }
    assertExplicitTimezone(source.updatedAt, 'updatedAt');
    article.updatedAt = source.updatedAt;
  }
  if (source.wordCount !== undefined && typeof source.wordCount !== 'number') {
    throw new JournalProtocolError('validation', 'wordCount must be a number.');
  }
  if (source.newsletterEdition !== undefined && source.newsletterEdition !== '') {
    if (typeof source.newsletterEdition !== 'string' || !EDITION.test(source.newsletterEdition)) {
      throw new JournalProtocolError('validation', 'newsletterEdition is not valid.');
    }
  }
  if (source.author === null) {
    // Migrated publications store a missing author as null.
    delete article.author;
  } else if (source.author !== undefined && typeof source.author !== 'string') {
    throw new JournalProtocolError('validation', 'author must be a string.');
  }
  if (source.contentStatus !== undefined && typeof source.contentStatus !== 'string') {
    throw new JournalProtocolError('validation', 'contentStatus must be a string.');
  }
  return article;
}

export function projectSummary(article: JournalArticle): JournalSummary {
  const summary: JournalSummary = {
    postId: article.postId,
    slug: article.slug,
    title: article.title,
    publishedAt: article.publishedAt,
    description: article.description,
    migrated: article.migrated,
    categories: article.categories ?? [],
    tags: article.tags ?? [],
    featuredImage: article.featuredImage ?? '',
    coverAlt: article.coverAlt ?? '',
    imageSources: article.imageSources ?? [],
  };
  if (typeof article.updatedAt === 'string' && article.updatedAt.length > 0) summary.updatedAt = article.updatedAt;
  if (typeof article.wordCount === 'number') summary.wordCount = article.wordCount;
  if (typeof article.contentStatus === 'string' && article.contentStatus.length > 0) {
    summary.contentStatus = article.contentStatus;
  }
  if (typeof article.newsletterEdition === 'string' && article.newsletterEdition.length > 0) {
    summary.newsletterEdition = article.newsletterEdition;
  }
  return summary;
}

export function normalizeSummary(input: unknown): JournalSummary {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new JournalProtocolError('integrity', 'Manifest summary is not an object.');
  }
  const source = input as Record<string, unknown>;
  return projectSummary(
    validateArticle({
      ...source,
      description: typeof source.description === 'string' ? source.description : '',
      markdown: '',
      migrated: typeof source.migrated === 'boolean' ? source.migrated : false,
    }),
  );
}

export function summariesMatch(article: JournalArticle, summary: unknown): boolean {
  return canonicalJson(projectSummary(article)) === canonicalJson(normalizeSummary(summary));
}

export function publicationDateLocked(publishedAt: string, onManifest: boolean, now = new Date()): boolean {
  if (!onManifest) return false;
  const instant = Date.parse(publishedAt);
  return Number.isNaN(instant) || instant <= now.getTime();
}

export function applyArticleEdits(
  base: JournalArticle,
  edits: Partial<JournalArticle>,
  locked: boolean,
  options?: { publishedAtLocked?: boolean },
): JournalArticle {
  const publishedAtLocked = options?.publishedAtLocked ?? locked;
  const next = validateArticle({ ...base, ...edits, markdown: edits.markdown ?? base.markdown });
  if (locked) {
    if (edits.slug !== undefined && edits.slug !== base.slug) {
      throw new JournalProtocolError('identity', 'The published slug cannot be changed.');
    }
    if (edits.postId !== undefined && edits.postId !== base.postId) {
      throw new JournalProtocolError('identity', 'The published article ID cannot be changed.');
    }
    if (publishedAtLocked && edits.publishedAt !== undefined && edits.publishedAt !== base.publishedAt) {
      throw new JournalProtocolError(
        'identity',
        'The publication date stays fixed once its time has passed.',
      );
    }
    if (edits.migrated !== undefined && edits.migrated !== base.migrated) {
      throw new JournalProtocolError('identity', 'The migrated flag cannot be changed.');
    }
    next.postId = base.postId;
    next.slug = base.slug;
    if (publishedAtLocked) next.publishedAt = base.publishedAt;
    next.migrated = base.migrated;
    if (base.newsletterEdition !== undefined && edits.newsletterEdition === undefined) {
      next.newsletterEdition = base.newsletterEdition;
    }
  }
  next.wordCount = countWords(next.markdown);
  return validateArticle(next);
}

export function withWordCount(article: JournalArticle): JournalArticle {
  return validateArticle({ ...article, wordCount: countWords(article.markdown) });
}

export function assertIsolatedPublicationPrefix(prefix: string): void {
  const normalised = prefix.replace(/\/+$/, '');
  if (
    normalised === JOURNAL_PREFIX
    || normalised === JOURNAL_MEDIA_PREFIX
    || normalised.startsWith(`${JOURNAL_PREFIX}/`)
  ) {
    throw new JournalProtocolError(
      'validation',
      'Refusing to use the live journal prefix for an isolated test.',
    );
  }
  if (!normalised.startsWith('validation/')) {
    throw new JournalProtocolError(
      'validation',
      'Isolated tests must use validation/<id>.',
    );
  }
}

export type PublicationListingState = 'unpublished' | 'scheduled' | 'published';

export function listingState(
  visibility: JournalVisibility,
  publishedAt: string,
  now = new Date(),
): PublicationListingState {
  if (visibility === 'unpublished') return 'unpublished';
  const instant = Date.parse(publishedAt);
  if (!Number.isNaN(instant) && instant > now.getTime()) return 'scheduled';
  return 'published';
}

export function isPubliclyEligible(
  visibility: JournalVisibility,
  publishedAt: string,
  now = new Date(),
): boolean {
  return visibility === 'published' && Date.parse(publishedAt) <= now.getTime();
}
