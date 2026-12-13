import {
  assertIsolatedPublicationPrefix,
  JOURNAL_PREFIX,
  type JournalArticle,
  type JournalSummary,
  type JournalVisibility,
  normalizeSummary,
  projectSummary,
  publicationDateLocked,
  validateArticle,
} from './article.js';
import { decodeUtf8, serializeJsonBytes, sha256 } from './bytes.js';
import { JournalProtocolError, JournalStoreError, isPrecondition, isTimeout } from './errors.js';
import { type ObjectStore, type PutOptions } from './store.js';

const IMMUTABLE_CACHE = 'public,max-age=31536000,immutable';
const JSON_TYPE = 'application/json';

export type ManifestPointer = { key: string; sha256: string };

export type ManifestEntry = {
  summary: JournalSummary;
  key: string;
  sha256: string;
  visibility: JournalVisibility;
};

export type JournalManifest = {
  schemaVersion: 1;
  generation: number;
  previous: null | string | ManifestPointer;
  createdAt: string;
  entries: ManifestEntry[];
  search: ManifestPointer;
};

export type PublishOptions = {
  expectedEtag: string | null;
  allowEmptyStore?: boolean;
  visibility?: JournalVisibility;
  prefix?: string;
  now?: () => Date;
};

export type PublishSuccess = {
  ok: true;
  verificationPending: boolean;
  manifestEtag: string;
  generation: number;
  revisionKey: string;
  sha256: string;
  visibility: JournalVisibility;
  article: JournalArticle;
};

export type PublishFailure = {
  ok: false;
  code: 'conflict' | 'identity' | 'validation' | 'integrity' | 'timeout_unconfirmed' | 'failed';
  message: string;
};

export type PublishResult = PublishSuccess | PublishFailure;

export function revisionKey(prefix: string, postId: string, revisionSha: string): string {
  return `${prefix}/articles/${sha256(new TextEncoder().encode(postId))}/${revisionSha}.json`;
}

export function serializeRevision(article: JournalArticle): Uint8Array {
  return serializeJsonBytes({ schemaVersion: 1, article });
}

export function parseRevision(bytes: Uint8Array): JournalArticle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeUtf8(bytes));
  } catch {
    throw new JournalProtocolError('integrity', 'Article revision is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new JournalProtocolError('integrity', 'Article revision is not an object.');
  }
  const record = parsed as { schemaVersion?: unknown; article?: unknown };
  if (record.schemaVersion !== 1) {
    throw new JournalProtocolError('integrity', 'Article revision schemaVersion must be 1.');
  }
  return validateArticle(record.article);
}

export function parseManifest(bytes: Uint8Array): JournalManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeUtf8(bytes));
  } catch {
    throw new JournalProtocolError('integrity', 'Publication manifest is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new JournalProtocolError('integrity', 'Publication manifest is not an object.');
  }
  const record = parsed as Partial<JournalManifest>;
  if (record.schemaVersion !== 1 || typeof record.generation !== 'number' || !Array.isArray(record.entries)) {
    throw new JournalProtocolError('integrity', 'Publication manifest failed validation.');
  }
  if (!record.search || typeof record.search.key !== 'string' || typeof record.search.sha256 !== 'string') {
    throw new JournalProtocolError('integrity', 'Publication manifest is missing its search pointer.');
  }
  const entries: ManifestEntry[] = record.entries.map((entry) => {
    const item = entry as Partial<ManifestEntry>;
    const sha256 = item.sha256 ?? '';
    if (!item || typeof item.key !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) {
      throw new JournalProtocolError('integrity', 'Manifest entry is missing a revision pointer.');
    }
    if (item.visibility !== 'published' && item.visibility !== 'unpublished') {
      throw new JournalProtocolError('integrity', 'Manifest visibility is invalid.');
    }
    return {
      summary: normalizeSummary(item.summary),
      key: item.key,
      sha256,
      visibility: item.visibility,
    };
  });
  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const entry of entries) {
    if (ids.has(entry.summary.postId) || slugs.has(entry.summary.slug)) {
      throw new JournalProtocolError('integrity', 'Manifest contains a duplicate article ID or slug.');
    }
    ids.add(entry.summary.postId);
    slugs.add(entry.summary.slug);
  }
  return {
    schemaVersion: 1,
    generation: record.generation,
    previous: record.previous ?? null,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : '',
    entries,
    search: { key: record.search.key, sha256: record.search.sha256 },
  };
}

export function previousKey(previous: JournalManifest['previous']): string | null {
  if (!previous) return null;
  if (typeof previous === 'string') return previous;
  return previous.key;
}

export async function putImmutableObject(store: ObjectStore, key: string, bytes: Uint8Array, contentType: string): Promise<void> {
  const options: PutOptions = {
    contentType,
    cacheControl: IMMUTABLE_CACHE,
    ifNoneMatch: '*',
  };
  try {
    await store.put(key, bytes, options);
  } catch (error) {
    if (!isPrecondition(error)) throw error;
  }
  const stored = await store.get(key);
  if (!stored || sha256(stored.bytes) !== sha256(bytes)) {
    throw new JournalProtocolError('integrity', `Immutable object ${key} does not match the bytes just written.`);
  }
}

function failure(code: PublishFailure['code'], message: string): PublishFailure {
  return { ok: false, code, message };
}

function storeFailure(error: unknown): PublishFailure {
  if (error instanceof JournalProtocolError) {
    const code = error.code === 'identity' ? 'identity' : error.code === 'validation' ? 'validation' : 'integrity';
    return failure(code, error.message);
  }
  if (error instanceof JournalStoreError) {
    if (error.code === 'precondition_failed' || error.code === 'conflict') {
      return failure('conflict', 'The publication manifest changed. This save was not committed.');
    }
    if (error.code === 'timeout') {
      return failure('timeout_unconfirmed', 'The publication request timed out before it could be confirmed.');
    }
    return failure('failed', error.message);
  }
  return failure('failed', 'Publication failed.');
}

export async function publishRevision(
  store: ObjectStore,
  articleInput: unknown,
  options: PublishOptions,
): Promise<PublishResult> {
  let article: JournalArticle;
  try {
    article = validateArticle(articleInput);
  } catch (error) {
    return storeFailure(error);
  }
  const prefix = (options.prefix ?? JOURNAL_PREFIX).replace(/\/+$/, '');
  const manifestKey = `${prefix}/index.json`;
  const now = options.now ?? (() => new Date());

  let head: Awaited<ReturnType<ObjectStore['get']>>;
  try {
    head = await store.get(manifestKey);
  } catch (error) {
    return storeFailure(error);
  }

  if (!head) {
    if (!options.allowEmptyStore || options.expectedEtag !== null) {
      return failure(
        'validation',
        'The publication manifest is missing. MCC will not create the live manifest.',
      );
    }
    try {
      assertIsolatedPublicationPrefix(prefix);
    } catch (error) {
      return storeFailure(error);
    }
    return commit({
      store,
      article,
      prefix,
      manifestKey,
      previousManifest: null,
      entries: [],
      generation: 0,
      visibility: options.visibility ?? 'published',
      expected: null,
      now,
    });
  }

  if (options.expectedEtag !== head.etag) {
    return failure(
      'conflict',
      'The publication manifest changed since this article was loaded. Reload it before publishing.',
    );
  }

  let manifest: JournalManifest;
  try {
    manifest = parseManifest(head.bytes);
  } catch (error) {
    return storeFailure(error);
  }

  const existing = manifest.entries.find((entry) => entry.summary.postId === article.postId);
  if (existing) {
    if (existing.summary.slug !== article.slug || existing.summary.migrated !== article.migrated) {
      return failure('identity', 'This article already has a permanent ID and slug. Those values were left unchanged.');
    }
    if (
      existing.summary.publishedAt !== article.publishedAt &&
      publicationDateLocked(existing.summary.publishedAt, true, now())
    ) {
      return failure('identity', 'The publication date stays fixed once its time has passed.');
    }
  } else if (manifest.entries.some((entry) => entry.summary.slug === article.slug)) {
    return failure('identity', 'That slug is already reserved by another article.');
  }

  const visibility = options.visibility ?? existing?.visibility ?? 'published';
  return commit({
    store,
    article,
    prefix,
    manifestKey,
    previousManifest: head,
    entries: manifest.entries,
    generation: manifest.generation,
    visibility,
    expected: head.etag,
    now,
  });
}

async function commit(input: {
  store: ObjectStore;
  article: JournalArticle;
  prefix: string;
  manifestKey: string;
  previousManifest: { bytes: Uint8Array; etag: string } | null;
  entries: ManifestEntry[];
  generation: number;
  visibility: JournalVisibility;
  expected: string | null;
  now: () => Date;
}): Promise<PublishResult> {
  const revisionBytes = serializeRevision(input.article);
  const revisionSha = sha256(revisionBytes);
  const key = revisionKey(input.prefix, input.article.postId, revisionSha);
  try {
    await putImmutableObject(input.store, key, revisionBytes, JSON_TYPE);
    const summary = projectSummary(input.article);
    const nextEntries = input.entries.some((entry) => entry.summary.postId === input.article.postId)
      ? input.entries.map((entry) =>
          entry.summary.postId === input.article.postId
            ? { summary, key, sha256: revisionSha, visibility: input.visibility }
            : entry,
        )
      : [...input.entries, { summary, key, sha256: revisionSha, visibility: input.visibility }];

    const search = await projectSearchPointer(
      input.store,
      input.prefix,
      searchField(input.previousManifest?.bytes ?? null),
      nextEntries.map((entry) => ({ summary: { postId: entry.summary.postId } })),
      { postId: input.article.postId, text: input.article.markdown.toLowerCase() },
    );
    const searchKey = search.key;
    const searchSha = search.sha256;

    let previous: JournalManifest['previous'] = null;
    if (input.previousManifest) {
      const archivedSha = sha256(input.previousManifest.bytes);
      const archivedKey = `${input.prefix}/manifests/${archivedSha}.json`;
      await putImmutableObject(input.store, archivedKey, input.previousManifest.bytes, JSON_TYPE);
      previous = { key: archivedKey, sha256: archivedSha };
    }

    const manifest: JournalManifest = {
      schemaVersion: 1,
      generation: input.generation + 1,
      previous,
      createdAt: input.now().toISOString(),
      entries: nextEntries,
      search: { key: searchKey, sha256: searchSha },
    };
    const manifestBytes = serializeJsonBytes(manifest);
    try {
      await input.store.put(input.manifestKey, manifestBytes, {
        contentType: JSON_TYPE,
        cacheControl: 'no-store',
        ...(input.expected === null ? { ifNoneMatch: '*' as const } : { ifMatch: input.expected }),
      });
    } catch (error) {
      if (isTimeout(error)) return reconcile(input, key, revisionSha);
      if (isPrecondition(error)) {
        return failure('conflict', 'The publication manifest changed. This save was not committed.');
      }
      throw error;
    }
    return confirm(input, key, revisionSha);
  } catch (error) {
    if (isTimeout(error)) return reconcile(input, key, revisionSha);
    return storeFailure(error);
  }
}

async function confirm(
  input: {
    store: ObjectStore;
    article: JournalArticle;
    manifestKey: string;
    visibility: JournalVisibility;
  },
  revisionKeyValue: string,
  revisionSha: string,
): Promise<PublishResult> {
  try {
    const committed = await input.store.get(input.manifestKey);
    if (!committed) {
      return pending(input, revisionKeyValue, revisionSha, '');
    }
    const manifest = parseManifest(committed.bytes);
    const entry = manifest.entries.find((item) => item.summary.postId === input.article.postId);
    if (
      !entry ||
      entry.sha256 !== revisionSha ||
      entry.key !== revisionKeyValue ||
      entry.visibility !== input.visibility
    ) {
      return pending(input, revisionKeyValue, revisionSha, committed.etag, manifest.generation);
    }
    return {
      ok: true,
      verificationPending: false,
      manifestEtag: committed.etag,
      generation: manifest.generation,
      revisionKey: revisionKeyValue,
      sha256: revisionSha,
      visibility: input.visibility,
      article: input.article,
    };
  } catch (error) {
    if (isTimeout(error)) return pending(input, revisionKeyValue, revisionSha, '');
    return storeFailure(error);
  }
}

async function reconcile(
  input: {
    store: ObjectStore;
    article: JournalArticle;
    manifestKey: string;
    visibility: JournalVisibility;
  },
  revisionKeyValue: string,
  revisionSha: string,
): Promise<PublishResult> {
  try {
    const current = await input.store.get(input.manifestKey);
    if (!current) {
      return failure(
        'timeout_unconfirmed',
        'The publish request timed out and the manifest could not be read back.',
      );
    }
    const manifest = parseManifest(current.bytes);
    const entry = manifest.entries.find((item) => item.summary.postId === input.article.postId);
    if (
      entry &&
      entry.sha256 === revisionSha &&
      entry.key === revisionKeyValue &&
      entry.visibility === input.visibility
    ) {
      return pending(input, revisionKeyValue, revisionSha, current.etag, manifest.generation);
    }
    return failure(
      'timeout_unconfirmed',
      'The publish request timed out. The manifest does not show this revision, so it was not confirmed.',
    );
  } catch {
    return failure(
      'timeout_unconfirmed',
      'The publish request timed out and could not be reconciled.',
    );
  }
}

function pending(
  input: { article: JournalArticle; visibility: JournalVisibility },
  revisionKeyValue: string,
  revisionSha: string,
  manifestEtag: string,
  generation = 0,
): PublishSuccess {
  return {
    ok: true,
    verificationPending: true,
    manifestEtag,
    generation,
    revisionKey: revisionKeyValue,
    sha256: revisionSha,
    visibility: input.visibility,
    article: input.article,
  };
}

export type HistoryItem = {
  generation: number;
  key: string;
  sha256: string;
  visibility: JournalVisibility;
  title: string;
  publishedAt: string;
  slug: string;
};

export async function removePublishedArticle(
  store: ObjectStore,
  postId: string,
  options: { prefix?: string; now?: () => Date } = {},
): Promise<
  | { ok: true; removed: boolean; manifestEtag: string; generation: number }
  | PublishFailure
> {
  const prefix = (options.prefix ?? JOURNAL_PREFIX).replace(/\/+$/, '');
  const manifestKey = `${prefix}/index.json`;
  const now = options.now ?? (() => new Date());
  let head: Awaited<ReturnType<ObjectStore['get']>>;
  try {
    head = await store.get(manifestKey);
  } catch (error) {
    return storeFailure(error);
  }
  if (!head) return { ok: true, removed: false, manifestEtag: '', generation: 0 };

  let tip: RawManifest;
  try {
    tip = readRawManifest(head.bytes);
  } catch (error) {
    return storeFailure(error);
  }
  if (!tip.entries.some((entry) => entryPostId(entry) === postId)) {
    return { ok: true, removed: false, manifestEtag: head.etag, generation: tip.generation };
  }

  const entries = tip.entries.filter((entry) => entryPostId(entry) !== postId);
  let search: ManifestPointer;
  try {
    search = await projectSearchPointer(store, prefix, tip.raw.search, entries);
  } catch (error) {
    return storeFailure(error);
  }

  const archivedSha = sha256(head.bytes);
  const archivedKey = `${prefix}/manifests/${archivedSha}.json`;
  const previous: JournalManifest['previous'] = typeof tip.previous === 'string'
    ? archivedKey
    : { key: archivedKey, sha256: archivedSha };
  try {
    await putImmutableObject(store, archivedKey, head.bytes, JSON_TYPE);
    const next = {
      ...tip.raw,
      schemaVersion: 1,
      generation: tip.generation + 1,
      previous,
      createdAt: now().toISOString(),
      entries,
      search,
    };
    await store.put(manifestKey, serializeJsonBytes(next), {
      contentType: JSON_TYPE,
      cacheControl: 'no-store',
      ifMatch: head.etag,
    });
  } catch (error) {
    if (isPrecondition(error)) return failure('conflict', 'The publication manifest changed. This article was not deleted.');
    return storeFailure(error);
  }

  const committed = await store.get(manifestKey);
  if (!committed) return failure('failed', 'The publication manifest could not be read back after delete.');
  let verified: RawManifest;
  try {
    verified = readRawManifest(committed.bytes);
  } catch (error) {
    return storeFailure(error);
  }
  if (verified.entries.some((entry) => entryPostId(entry) === postId)) {
    return failure('failed', 'The article is still in the publication index.');
  }
  return { ok: true, removed: true, manifestEtag: committed.etag, generation: verified.generation };
}

type RawManifest = {
  raw: Record<string, unknown>;
  entries: Array<Record<string, unknown>>;
  previous: JournalManifest['previous'];
  generation: number;
};

function readRawManifest(bytes: Uint8Array): RawManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(decodeUtf8(bytes));
  } catch {
    throw new JournalProtocolError('integrity', 'Publication manifest is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new JournalProtocolError('integrity', 'Publication manifest is not an object.');
  }
  const raw = parsed as Record<string, unknown>;
  if (!Array.isArray(raw.entries) || typeof raw.generation !== 'number') {
    throw new JournalProtocolError('integrity', 'Publication manifest failed validation.');
  }
  const entries = raw.entries.filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry));
  return {
    raw,
    entries,
    previous: (raw.previous ?? null) as JournalManifest['previous'],
    generation: raw.generation,
  };
}

function entryPostId(entry: Record<string, unknown>): string {
  const summary = entry.summary;
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) return '';
  const postId = (summary as Record<string, unknown>).postId;
  return typeof postId === 'string' ? postId : '';
}

function searchField(bytes: Uint8Array | null): unknown {
  if (!bytes) return null;
  try {
    const parsed = JSON.parse(decodeUtf8(bytes)) as { search?: unknown };
    return parsed.search ?? null;
  } catch {
    return null;
  }
}

/** Keep the current search document and replace one article. Does not download other revisions. */
export async function projectSearchPointer(
  store: ObjectStore,
  prefix: string,
  search: unknown,
  entries: Array<Record<string, unknown>>,
  replacement?: { postId: string; text: string },
): Promise<ManifestPointer> {
  const pointer = search && typeof search === 'object' && !Array.isArray(search)
    ? search as Partial<ManifestPointer>
    : {};
  let rows: Array<{ postId: string; text: string }> = [];
  if (typeof pointer.key === 'string') {
    const existing = await store.get(pointer.key);
    if (existing && (typeof pointer.sha256 !== 'string' || sha256(existing.bytes) === pointer.sha256)) {
      try {
        const parsed = JSON.parse(decodeUtf8(existing.bytes)) as Array<{ postId?: string; text?: string }>;
        if (Array.isArray(parsed)) {
          rows = parsed.flatMap((row) => (
            row && typeof row.postId === 'string' && typeof row.text === 'string'
              ? [{ postId: row.postId, text: row.text }]
              : []
          ));
        }
      } catch {
        rows = [];
      }
    }
  }
  if (replacement) {
    rows = rows.filter((row) => row.postId !== replacement.postId);
    rows.push(replacement);
  }
  const kept = new Set(entries.map((entry) => entryPostId(entry)));
  rows = rows.filter((row) => kept.has(row.postId));
  const present = new Set(rows.map((row) => row.postId));
  for (const entry of entries) {
    const id = entryPostId(entry);
    if (id && !present.has(id)) rows.push({ postId: id, text: '' });
  }
  const bytes = serializeJsonBytes(rows);
  const digest = sha256(bytes);
  const key = `${prefix}/search/${digest}.json`;
  await putImmutableObject(store, key, bytes, JSON_TYPE);
  return { key, sha256: digest };
}

export async function revisionHistory(
  store: ObjectStore,
  postId: string,
  prefix = JOURNAL_PREFIX,
): Promise<HistoryItem[]> {
  const manifestKey = `${prefix.replace(/\/+$/, '')}/index.json`;
  const head = await store.get(manifestKey);
  if (!head) return [];
  const items: HistoryItem[] = [];
  const seenRevisions = new Set<string>();
  const seenManifests = new Set<string>();
  let current: { bytes: Uint8Array } | null = head;
  let guard = 0;
  while (current && guard < 500) {
    guard += 1;
    const digest = sha256(current.bytes);
    if (seenManifests.has(digest)) break;
    seenManifests.add(digest);
    const manifest = parseManifest(current.bytes);
    const entry = manifest.entries.find((item) => item.summary.postId === postId);
    if (entry && !seenRevisions.has(entry.key)) {
      seenRevisions.add(entry.key);
      items.push({
        generation: manifest.generation,
        key: entry.key,
        sha256: entry.sha256,
        visibility: entry.visibility,
        title: entry.summary.title,
        publishedAt: entry.summary.publishedAt,
        slug: entry.summary.slug,
      });
    }
    const olderKey = previousKey(manifest.previous);
    if (!olderKey) break;
    const older = await store.get(olderKey);
    if (!older || sha256(older.bytes) !== (typeof manifest.previous === 'object' && manifest.previous ? manifest.previous.sha256 : sha256(older.bytes))) {
      if (!older) break;
      if (typeof manifest.previous === 'object' && manifest.previous && sha256(older.bytes) !== manifest.previous.sha256) {
        throw new JournalProtocolError('integrity', 'Historical manifest checksum failed.');
      }
    }
    current = older;
  }
  return items;
}

export async function readArticleRevision(store: ObjectStore, key: string, expectedSha: string): Promise<JournalArticle> {
  const object = await store.get(key);
  if (!object || sha256(object.bytes) !== expectedSha) {
    throw new JournalProtocolError('integrity', 'The selected revision failed its checksum.');
  }
  return parseRevision(object.bytes);
}
