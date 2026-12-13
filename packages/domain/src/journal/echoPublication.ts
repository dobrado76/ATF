import { countWords, validateArticle, type JournalArticle, type JournalVisibility } from './article.js';
import { canonicalJson, decodeUtf8, encodeUtf8, sha256 } from './bytes.js';
import { JournalProtocolError } from './errors.js';
import { projectSearchPointer, putImmutableObject, revisionKey, type PublishResult } from './publish.js';
import type { ObjectStore } from './store.js';

/** The Stratum Echo publication namespace. Meaningfulness never uses this prefix. */
export const ECHO_PUBLICATION_PREFIX = 'stratum-echo/blog';

const JSON_TYPE = 'application/json';
const TIMEZONE = /(Z|[+-]\d{2}:\d{2})$/;
const DIGEST = /^[a-f0-9]{64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type EchoVisibility = JournalVisibility;

export type EchoManifestEntry = {
  summary: Record<string, unknown>;
  key: string;
  sha256: string;
  visibility: EchoVisibility;
};

export type EchoManifest = {
  schemaVersion: 1;
  generation: number;
  previous: string | null;
  createdAt: string;
  entries: EchoManifestEntry[];
  search: { key: string; sha256: string };
  mediaAliases: Record<string, unknown>;
};

export function isEchoPublicationPrefix(prefix: string): boolean {
  return prefix.replace(/\/+$/, '') === ECHO_PUBLICATION_PREFIX;
}

export function echoCanonicalPath(slug: string): string {
  return `/broadcast/${encodeURIComponent(slug)}/`;
}

/** Calendar day of an ISO timestamp in Australia/Sydney. */
export function sydneyPublishDate(iso: string): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime()) || !TIMEZONE.test(iso)) {
    throw new JournalProtocolError('validation', 'publishedAt must be an ISO date-time with an explicit timezone.');
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Australia/Sydney',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(instant).map((part) => [part.type, part.value]),
  );
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  if (!DAY.test(day)) throw new JournalProtocolError('validation', 'publishDate could not be derived for Australia/Sydney.');
  return day;
}

export function echoSummary(article: Record<string, unknown>): Record<string, unknown> {
  const summary = { ...article };
  delete summary.markdown;
  return summary;
}

/**
 * Fill only the Echo fields the website requires when they are missing.
 * Existing canonical paths, publication days, and prose stay as stored.
 */
export function ensureEchoArticle(input: Record<string, unknown>, options?: { markdownChanged?: boolean }): Record<string, unknown> {
  const article: Record<string, unknown> = { ...input };
  const slug = typeof article.slug === 'string' ? article.slug : '';
  const publishedAt = typeof article.publishedAt === 'string' ? article.publishedAt : '';
  if (!article.canonicalPath) article.canonicalPath = echoCanonicalPath(slug);
  if (!article.publishDate) article.publishDate = sydneyPublishDate(publishedAt);
  if (typeof article.wordCount !== 'number' && typeof article.markdown === 'string') {
    article.wordCount = countWords(article.markdown);
  }
  if (options?.markdownChanged) delete article.paragraphs;
  assertEchoArticle(article);
  return article;
}

export function assertEchoArticle(article: Record<string, unknown>): void {
  validateArticle(article);
  const slug = String(article.slug);
  const canonical = echoCanonicalPath(slug);
  if (article.canonicalPath !== canonical) {
    throw new JournalProtocolError('validation', `canonicalPath must be ${canonical}.`);
  }
  const expectedDay = sydneyPublishDate(String(article.publishedAt));
  if (typeof article.publishDate !== 'string' || !DAY.test(article.publishDate)) {
    throw new JournalProtocolError('validation', 'publishDate must be YYYY-MM-DD.');
  }
  if (article.publishDate !== expectedDay) {
    throw new JournalProtocolError('validation', `publishDate must be the Australia/Sydney day of publishedAt (${expectedDay}).`);
  }
  if (typeof article.wordCount !== 'number' || !Number.isFinite(article.wordCount)) {
    throw new JournalProtocolError('validation', 'wordCount is required.');
  }
}

export function assertEchoManifest(manifest: EchoManifest, prefix = ECHO_PUBLICATION_PREFIX): void {
  if (manifest.schemaVersion !== 1 || !Number.isInteger(manifest.generation) || manifest.generation < 1) {
    throw new JournalProtocolError('integrity', 'Echo manifest generation is invalid.');
  }
  if (manifest.previous !== null && !isEchoObjectKey(manifest.previous, prefix, 'manifests')) {
    throw new JournalProtocolError('integrity', 'Echo manifest previous must be a manifest key or null.');
  }
  if (!TIMEZONE.test(manifest.createdAt) || Number.isNaN(Date.parse(manifest.createdAt))) {
    throw new JournalProtocolError('integrity', 'Echo manifest createdAt needs an explicit timezone.');
  }
  if (!manifest.search || !isEchoObjectKey(manifest.search.key, prefix, 'search') || !DIGEST.test(manifest.search.sha256)) {
    throw new JournalProtocolError('integrity', 'Echo manifest search pointer is invalid.');
  }
  if (!manifest.mediaAliases || typeof manifest.mediaAliases !== 'object' || Array.isArray(manifest.mediaAliases)) {
    throw new JournalProtocolError('integrity', 'Echo manifest mediaAliases must be an object.');
  }
  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const entry of manifest.entries) {
    if (!DIGEST.test(entry.sha256) || !isEchoObjectKey(entry.key, prefix, 'articles')) {
      throw new JournalProtocolError('integrity', 'Echo manifest entry key is invalid.');
    }
    if (entry.visibility !== 'published' && entry.visibility !== 'unpublished') {
      throw new JournalProtocolError('integrity', 'Echo manifest visibility is invalid.');
    }
    assertEchoArticle({ ...entry.summary, markdown: '' });
    const postId = String(entry.summary.postId);
    const slug = String(entry.summary.slug);
    if (ids.has(postId) || slugs.has(slug)) {
      throw new JournalProtocolError('integrity', 'Echo manifest contains a duplicate article ID or slug.');
    }
    ids.add(postId);
    slugs.add(slug);
    const expectedKey = revisionKey(prefix, postId, entry.sha256);
    if (entry.key !== expectedKey) {
      throw new JournalProtocolError('integrity', `Revision key does not match ${postId}.`);
    }
  }
}

export function echoManifestIsCurrent(value: unknown, prefix = ECHO_PUBLICATION_PREFIX): boolean {
  try {
    assertEchoManifest(parseEchoManifest(value), prefix);
    return true;
  } catch {
    return false;
  }
}

export async function publishEchoRevision(
  store: ObjectStore,
  articleInput: JournalArticle,
  options: { expectedEtag: string | null; visibility?: EchoVisibility; prefix?: string; now?: () => Date },
): Promise<PublishResult> {
  const prefix = (options.prefix ?? ECHO_PUBLICATION_PREFIX).replace(/\/+$/, '');
  if (!isEchoPublicationPrefix(prefix)) {
    return { ok: false, code: 'validation', message: 'This publisher only writes The Stratum Echo publication.' };
  }
  const manifestKey = `${prefix}/index.json`;
  const now = options.now ?? (() => new Date());
  let head: Awaited<ReturnType<ObjectStore['get']>>;
  try {
    head = await store.get(manifestKey);
  } catch (error) {
    return failed(error);
  }
  if (!head) {
    return { ok: false, code: 'validation', message: 'The Echo publication manifest is missing. MCC will not create it.' };
  }
  if (options.expectedEtag !== head.etag) {
    return { ok: false, code: 'conflict', message: 'The publication manifest changed since this article was loaded. Reload it before publishing.' };
  }
  let current: EchoManifest;
  try {
    current = parseEchoManifest(JSON.parse(decodeUtf8(head.bytes)));
    assertEchoManifest(current, prefix);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'The index failed validation.';
    return {
      ok: false,
      code: 'validation',
      message: `The Stratum Echo index on R2 does not match the website contract (${reason}). Repair the publication index before publishing again.`,
    };
  }
  try {
    const existing = current.entries.find((entry) => entry.summary.postId === articleInput.postId);
    const remote = existing ? await readEchoRevision(store, existing) : null;
    if (existing) {
      if (existing.summary.slug !== articleInput.slug) {
        return { ok: false, code: 'identity', message: 'This article already has a permanent slug. That value was left unchanged.' };
      }
      if (remote && remote.publishedAt !== articleInput.publishedAt) {
        return { ok: false, code: 'identity', message: 'The publication timestamp stays fixed for an Echo article.' };
      }
    } else if (current.entries.some((entry) => entry.summary.slug === articleInput.slug)) {
      return { ok: false, code: 'identity', message: 'That slug is already reserved by another Echo article.' };
    }
    const markdownChanged = Boolean(remote && remote.markdown !== articleInput.markdown);
    const article = ensureEchoArticle({
      ...(remote ?? {}),
      ...editableEchoFields(articleInput),
      postId: articleInput.postId,
      slug: articleInput.slug,
      publishedAt: remote?.publishedAt ?? articleInput.publishedAt,
      migrated: typeof articleInput.migrated === 'boolean' ? articleInput.migrated : Boolean(remote?.migrated),
    }, { markdownChanged });
    const visibility = options.visibility ?? existing?.visibility ?? 'published';
    const revisionBytes = jsonBytes({ schemaVersion: 1, article });
    const revisionSha = sha256(revisionBytes);
    const key = revisionKey(prefix, String(article.postId), revisionSha);
    await putImmutableObject(store, key, revisionBytes, JSON_TYPE);
    const entry: EchoManifestEntry = {
      summary: echoSummary(article),
      key,
      sha256: revisionSha,
      visibility,
    };
    const entries = existing
      ? current.entries.map((item) => item.summary.postId === article.postId ? entry : item)
      : [...current.entries, entry];
    const next = await assembleEchoManifest(store, {
      prefix,
      previousBytes: head.bytes,
      previousGeneration: current.generation,
      entries,
      mediaAliases: current.mediaAliases,
      now: now(),
      search: {
        previous: current.search,
        postId: String(article.postId),
        text: String(article.markdown ?? '').toLowerCase(),
      },
    });
    await store.put(manifestKey, jsonBytes(next), {
      contentType: JSON_TYPE,
      cacheControl: 'no-store',
      ifMatch: head.etag,
    });
    const committed = await store.get(manifestKey);
    if (!committed) return { ok: false, code: 'failed', message: 'The Echo manifest commit could not be verified.' };
    const verified = parseEchoManifest(JSON.parse(decodeUtf8(committed.bytes)));
    assertEchoManifest(verified, prefix);
    return {
      ok: true,
      verificationPending: false,
      manifestEtag: committed.etag,
      generation: verified.generation,
      revisionKey: key,
      sha256: revisionSha,
      visibility,
      article: validateArticle(article),
    };
  } catch (error) {
    return failed(error);
  }
}

export async function repairEchoPublication(
  store: ObjectStore,
  options: { prefix?: string; backupDir: string; now?: () => Date },
): Promise<
  | { ok: true; generation: number; etag: string; articles: number; rewritten: number; backupPath: string; message: string }
  | { ok: false; message: string }
> {
  const prefix = (options.prefix ?? ECHO_PUBLICATION_PREFIX).replace(/\/+$/, '');
  if (!isEchoPublicationPrefix(prefix)) return { ok: false, message: 'Repair applies only to The Stratum Echo publication.' };
  const manifestKey = `${prefix}/index.json`;
  const now = options.now ?? (() => new Date());
  let head: Awaited<ReturnType<ObjectStore['get']>>;
  try {
    head = await store.get(manifestKey);
  } catch (error) {
    return { ok: false, message: messageOf(error) };
  }
  if (!head) return { ok: false, message: 'The Echo publication manifest is missing.' };
  const backupPath = await writeBackup(options.backupDir, head.bytes, head.etag, now());
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(decodeUtf8(head.bytes)) as Record<string, unknown>;
  } catch {
    return { ok: false, message: 'The current Echo index is not JSON. Nothing was published.' };
  }
  const listed = Array.isArray(raw.entries) ? raw.entries : null;
  if (!listed || typeof raw.generation !== 'number') {
    return { ok: false, message: 'The current Echo index has no generation. Nothing was published.' };
  }
  const entries: EchoManifestEntry[] = [];
  let rewritten = 0;
  try {
    for (const item of listed) {
      const row = item as Partial<EchoManifestEntry>;
      if (!row || typeof row.key !== 'string' || typeof row.sha256 !== 'string') {
        throw new JournalProtocolError('integrity', 'A manifest entry is missing its revision pointer.');
      }
      const object = await store.get(row.key);
      if (!object || sha256(object.bytes) !== row.sha256) {
        throw new JournalProtocolError('integrity', `Revision ${row.key} failed its checksum. Repair stopped.`);
      }
      const revision = JSON.parse(decodeUtf8(object.bytes)) as { schemaVersion?: unknown; article?: Record<string, unknown> };
      if (revision.schemaVersion !== 1 || !revision.article || typeof revision.article !== 'object') {
        throw new JournalProtocolError('integrity', `Revision ${row.key} is not an Echo article envelope.`);
      }
      const repaired = ensureEchoArticle(revision.article);
      let key = row.key;
      let digest = row.sha256;
      if (canonicalJson(repaired) !== canonicalJson(revision.article)) {
        const bytes = jsonBytes({ schemaVersion: 1, article: repaired });
        digest = sha256(bytes);
        key = revisionKey(prefix, String(repaired.postId), digest);
        await putImmutableObject(store, key, bytes, JSON_TYPE);
        const stored = await store.get(key);
        if (!stored || sha256(stored.bytes) !== digest) {
          throw new JournalProtocolError('integrity', `Repaired revision ${key} did not verify.`);
        }
        rewritten += 1;
      }
      const visibility = row.visibility === 'unpublished' ? 'unpublished' : 'published';
      entries.push({ summary: echoSummary(repaired), key, sha256: digest, visibility });
    }
    const mediaAliases = raw.mediaAliases && typeof raw.mediaAliases === 'object' && !Array.isArray(raw.mediaAliases)
      ? raw.mediaAliases as Record<string, unknown>
      : {};
    const next = await assembleEchoManifest(store, {
      prefix,
      previousBytes: head.bytes,
      previousGeneration: raw.generation,
      entries,
      mediaAliases,
      now: now(),
      search: 'rebuild',
    });
    assertEchoManifest(next, prefix);
    await store.put(manifestKey, jsonBytes(next), {
      contentType: JSON_TYPE,
      cacheControl: 'no-store',
      ifMatch: head.etag,
    });
  } catch (error) {
    return { ok: false, message: messageOf(error) };
  }
  const committed = await store.get(manifestKey);
  if (!committed || committed.etag === head.etag) {
    return { ok: false, message: 'The Echo index changed before the repair could commit. Reload and try again. The backup was kept.' };
  }
  try {
    const verified = parseEchoManifest(JSON.parse(decodeUtf8(committed.bytes)));
    assertEchoManifest(verified, prefix);
    return {
      ok: true,
      generation: verified.generation,
      etag: committed.etag,
      articles: verified.entries.length,
      rewritten,
      backupPath,
      message: `Repaired Echo publication as generation ${verified.generation}. ${verified.entries.length} articles, ${rewritten} revision${rewritten === 1 ? '' : 's'} rewritten. Backup: ${backupPath}`,
    };
  } catch (error) {
    return { ok: false, message: `The committed index failed validation. ${messageOf(error)}` };
  }
}

async function rebuiltEchoSearch(
  store: ObjectStore,
  prefix: string,
  entries: EchoManifestEntry[],
): Promise<{ key: string; sha256: string }> {
  const search: Array<{ postId: string; text: string }> = [];
  for (const entry of entries) {
    const object = await store.get(entry.key);
    if (!object || sha256(object.bytes) !== entry.sha256) {
      throw new JournalProtocolError('integrity', `Referenced revision ${entry.key} failed its checksum.`);
    }
    const revision = JSON.parse(decodeUtf8(object.bytes)) as { article?: Record<string, unknown> };
    const article = revision.article;
    if (!article || canonicalJson(echoSummary(article)) !== canonicalJson(entry.summary)) {
      throw new JournalProtocolError('integrity', `Revision ${entry.key} does not match its Echo summary.`);
    }
    search.push({ postId: String(article.postId), text: String(article.markdown ?? '').toLowerCase() });
  }
  if (new Set(search.map((row) => row.postId)).size !== entries.length) {
    throw new JournalProtocolError('integrity', 'Search rows must cover every manifest entry once.');
  }
  const searchBytes = jsonBytes(search);
  const digest = sha256(searchBytes);
  const key = `${prefix}/search/${digest}.json`;
  await putImmutableObject(store, key, searchBytes, JSON_TYPE);
  return { key, sha256: digest };
}

async function assembleEchoManifest(
  store: ObjectStore,
  input: {
    prefix: string;
    previousBytes: Uint8Array;
    previousGeneration: number;
    entries: EchoManifestEntry[];
    mediaAliases: Record<string, unknown>;
    now: Date;
    search: 'rebuild' | { previous: unknown; postId: string; text: string };
  },
): Promise<EchoManifest> {
  const pointer = input.search === 'rebuild'
    ? await rebuiltEchoSearch(store, input.prefix, input.entries)
    : await projectSearchPointer(
      store,
      input.prefix,
      input.search.previous,
      input.entries.map((entry) => ({ summary: entry.summary })),
      { postId: input.search.postId, text: input.search.text },
    );
  const searchKey = pointer.key;
  const searchSha = pointer.sha256;
  const archivedSha = sha256(input.previousBytes);
  const archivedKey = `${input.prefix}/manifests/${archivedSha}.json`;
  await putImmutableObject(store, archivedKey, input.previousBytes, JSON_TYPE);
  const manifest: EchoManifest = {
    schemaVersion: 1,
    generation: input.previousGeneration + 1,
    previous: archivedKey,
    createdAt: input.now.toISOString(),
    entries: input.entries,
    search: { key: searchKey, sha256: searchSha },
    mediaAliases: input.mediaAliases,
  };
  assertEchoManifest(manifest, input.prefix);
  return manifest;
}

function parseEchoManifest(value: unknown): EchoManifest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new JournalProtocolError('integrity', 'Echo manifest is not an object.');
  }
  const record = value as Partial<EchoManifest>;
  if (record.schemaVersion !== 1 || typeof record.generation !== 'number' || !Array.isArray(record.entries)) {
    throw new JournalProtocolError('integrity', 'Echo manifest failed validation.');
  }
  if (record.previous !== null && typeof record.previous !== 'string') {
    throw new JournalProtocolError('integrity', 'Echo manifest previous must be a key string or null.');
  }
  const entries = record.entries.map((entry) => {
    const item = entry as Partial<EchoManifestEntry>;
    if (!item?.summary || typeof item.summary !== 'object' || typeof item.key !== 'string' || typeof item.sha256 !== 'string') {
      throw new JournalProtocolError('integrity', 'Echo manifest entry is incomplete.');
    }
    if (item.visibility !== 'published' && item.visibility !== 'unpublished') {
      throw new JournalProtocolError('integrity', 'Echo manifest visibility is invalid.');
    }
    return {
      summary: item.summary as Record<string, unknown>,
      key: item.key,
      sha256: item.sha256,
      visibility: item.visibility,
    };
  });
  if (!record.search || typeof record.search.key !== 'string' || typeof record.search.sha256 !== 'string') {
    throw new JournalProtocolError('integrity', 'Echo manifest is missing its search pointer.');
  }
  const mediaAliases = record.mediaAliases && typeof record.mediaAliases === 'object' && !Array.isArray(record.mediaAliases)
    ? record.mediaAliases
    : {};
  return {
    schemaVersion: 1,
    generation: record.generation,
    previous: record.previous ?? null,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : '',
    entries,
    search: { key: record.search.key, sha256: record.search.sha256 },
    mediaAliases,
  };
}

async function readEchoRevision(store: ObjectStore, entry: EchoManifestEntry): Promise<Record<string, unknown>> {
  const object = await store.get(entry.key);
  if (!object || sha256(object.bytes) !== entry.sha256) {
    throw new JournalProtocolError('integrity', `Revision ${entry.key} failed its checksum.`);
  }
  const revision = JSON.parse(decodeUtf8(object.bytes)) as { article?: Record<string, unknown> };
  if (!revision.article) throw new JournalProtocolError('integrity', `Revision ${entry.key} has no article.`);
  return revision.article;
}

function editableEchoFields(article: JournalArticle): Record<string, unknown> {
  const next: Record<string, unknown> = {
    title: article.title,
    description: article.description,
    markdown: article.markdown,
    categories: article.categories ?? [],
    tags: article.tags ?? [],
    featuredImage: article.featuredImage ?? '',
    coverAlt: article.coverAlt ?? '',
    imageSources: article.imageSources ?? [],
  };
  if (typeof article.thumbnail === 'string') next.thumbnail = article.thumbnail;
  if (typeof article.author === 'string') next.author = article.author;
  if (typeof article.contentStatus === 'string') next.contentStatus = article.contentStatus;
  if (typeof article.updatedAt === 'string') next.updatedAt = article.updatedAt;
  for (const [key, value] of Object.entries(article)) {
    if (key in next || key === 'postId' || key === 'slug' || key === 'publishedAt' || key === 'migrated') continue;
    if (value !== undefined) next[key] = value;
  }
  return next;
}

function isEchoObjectKey(key: string, prefix: string, kind: 'articles' | 'manifests' | 'search'): boolean {
  return key.startsWith(`${prefix}/${kind}/`) && key.endsWith('.json') && !key.includes('..');
}

function jsonBytes(value: unknown): Uint8Array {
  return encodeUtf8(JSON.stringify(value));
}

async function writeBackup(dir: string, bytes: Uint8Array, etag: string, now: Date): Promise<string> {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  mkdirSync(dir, { recursive: true });
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const file = join(dir, `echo-index-${stamp}.json`);
  writeFileSync(file, bytes);
  writeFileSync(`${file}.etag`, etag);
  return file;
}

function failed(error: unknown): PublishResult {
  if (error instanceof JournalProtocolError) {
    const code = error.code === 'identity' ? 'identity' : error.code === 'validation' ? 'validation' : 'integrity';
    return { ok: false, code, message: error.message };
  }
  return { ok: false, code: 'failed', message: messageOf(error) };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Echo publication failed.';
}
