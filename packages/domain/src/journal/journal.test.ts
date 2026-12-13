import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { validateRecord } from '../validateRecord.js';
import {
  MEANINGFULNESS_BLOG_ID,
  MemoryObjectStore,
  applyArticleEdits,
  applyArticlePathPattern,
  articleBlogId,
  articlesReferencing,
  assertIsolatedPublicationPrefix,
  createJournalRecord,
  decideBlogAccess,
  formatIsoWithOffset,
  meaningfulnessBlogRecord,
  publicationDateLocked,
  isPubliclyEligible,
  parseManifest,
  parseRevision,
  proposeSlug,
  publicArticleUrl,
  publishRevision,
  readArticleRevision,
  removePublishedArticle,
  projectSummary,
  revisionHistory,
  revisionKey,
  serializeRevision,
  validateArticle,
  validateImageBytes,
  verifyWebsitePublication,
  normalizeRemixes,
  type JournalArticle,
} from './index.js';

const PREFIX = 'validation/unit-journal';
const NOW = () => new Date('2026-06-01T00:00:00.000Z');

function article(overrides: Partial<JournalArticle> = {}): JournalArticle {
  return validateArticle({
    postId: 'post-1',
    slug: 'Exact-Slug',
    title: 'Original title',
    publishedAt: '2020-05-04T09:30:00+11:00',
    description: 'Summary',
    markdown: 'Hello **world**\n\n<div class="legacy">kept</div>',
    migrated: true,
    categories: ['Philosophy'],
    tags: ['Agency'],
    featuredImage: '',
    coverAlt: '',
    imageSources: [],
    author: 'Sample Author',
    contentStatus: 'full',
    newsletterEdition: 'spring',
    sourceUrl: 'https://example.com/original',
    sourceMetadata: { importer: 'replit' },
    ...overrides,
  });
}

function publishNew(
  store: MemoryObjectStore,
  value: JournalArticle,
  expectedEtag: string | null = null,
) {
  return publishRevision(store, value, {
    expectedEtag,
    allowEmptyStore: expectedEtag === null,
    prefix: PREFIX,
    now: NOW,
  });
}

describe('journal article identity', () => {
  it('preserves an existing slug, publication timestamp, and unknown fields', async () => {
    const store = new MemoryObjectStore(NOW);
    const original = article();
    const created = await publishNew(store, original);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const edited = applyArticleEdits(
      original,
      { title: 'A rewritten title', markdown: original.markdown },
      true,
    );
    expect(edited.slug).toBe('Exact-Slug');
    expect(edited.publishedAt).toBe('2020-05-04T09:30:00+11:00');
    expect(edited.newsletterEdition).toBe('spring');
    expect(proposeSlug('A rewritten title')).not.toBe(edited.slug);

    const updated = await publishRevision(store, { ...edited, updatedAt: '2026-06-02T10:00:00+10:00' }, {
      expectedEtag: created.manifestEtag,
      prefix: PREFIX,
      now: NOW,
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.article.slug).toBe('Exact-Slug');
    expect(updated.article.publishedAt).toBe('2020-05-04T09:30:00+11:00');

    const reloaded = parseRevision((await store.get(updated.revisionKey))!.bytes);
    expect(reloaded.slug).toBe('Exact-Slug');
    expect(reloaded.markdown).toBe(original.markdown);
    expect(reloaded.sourceUrl).toBe('https://example.com/original');
    expect(reloaded.sourceMetadata).toEqual({ importer: 'replit' });
    expect(serializeRevision(reloaded)).toEqual(serializeRevision(validateArticle(reloaded)));
    expect(publicArticleUrl('https://example.com', reloaded.slug)).toBe(
      'https://example.com/blog/f/Exact-Slug',
    );
  });

  it('rejects a changed slug, duplicate slug, and a rewritten publication timestamp', async () => {
    const store = new MemoryObjectStore(NOW);
    const created = await publishNew(store, article());
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const changedSlug = await publishRevision(
      store,
      article({ title: 'Still the same article', slug: 'different-slug' }),
      { expectedEtag: created.manifestEtag, prefix: PREFIX, now: NOW },
    );
    expect(changedSlug).toMatchObject({ ok: false, code: 'identity' });

    const changedDate = await publishRevision(
      store,
      article({ publishedAt: '2020-05-03T22:30:00.000Z' }),
      { expectedEtag: created.manifestEtag, prefix: PREFIX, now: NOW },
    );
    expect(changedDate).toMatchObject({ ok: false, code: 'identity' });

    const duplicate = await publishNew(
      store,
      article({ postId: 'post-2', slug: 'Exact-Slug', migrated: false }),
      created.manifestEtag,
    );
    expect(duplicate).toMatchObject({ ok: false, code: 'identity' });

    const head = await store.get(`${PREFIX}/index.json`);
    const manifest = parseManifest(head!.bytes);
    expect(manifest.entries).toHaveLength(1);
    expect(manifest.entries[0]?.summary.slug).toBe('Exact-Slug');
    expect(manifest.entries[0]?.summary.publishedAt).toBe('2020-05-04T09:30:00+11:00');
  });

  it('lets a future publication date move until that time has passed', async () => {
    const store = new MemoryObjectStore(NOW);
    const scheduled = article({ publishedAt: '2026-12-01T09:00:00+11:00', migrated: false });
    const created = await publishNew(store, scheduled);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const moved = await publishRevision(
      store,
      article({ publishedAt: '2027-01-15T09:00:00+11:00', migrated: false }),
      { expectedEtag: created.manifestEtag, prefix: PREFIX, now: NOW },
    );
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.article.publishedAt).toBe('2027-01-15T09:00:00+11:00');

    const revealed = await publishRevision(
      store,
      article({ publishedAt: '2027-02-01T09:00:00+11:00', migrated: false }),
      { expectedEtag: moved.manifestEtag, prefix: PREFIX, now: () => new Date('2027-02-01T00:00:00.000Z') },
    );
    expect(revealed).toMatchObject({ ok: false, code: 'identity' });
  });

  it('does not republish an unpublished article on an ordinary save', async () => {
    const store = new MemoryObjectStore(NOW);
    const created = await publishRevision(store, article(), {
      expectedEtag: null,
      allowEmptyStore: true,
      visibility: 'unpublished',
      prefix: PREFIX,
      now: NOW,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const saved = await publishRevision(store, article({ title: 'Edited privately' }), {
      expectedEtag: created.manifestEtag,
      prefix: PREFIX,
      now: NOW,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.visibility).toBe('unpublished');
    expect(isPubliclyEligible(saved.visibility, saved.article.publishedAt, NOW())).toBe(false);
  });
});

describe('journal publication protocol', () => {
  it('keeps the previous manifest when the final commit fails', async () => {
    const store = new MemoryObjectStore(NOW);
    const created = await publishNew(store, article());
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    store.failNextPut(`${PREFIX}/index.json`, 'before', 'network');
    const failed = await publishRevision(store, article({ title: 'Should not commit' }), {
      expectedEtag: created.manifestEtag,
      prefix: PREFIX,
      now: NOW,
    });
    expect(failed.ok).toBe(false);
    const manifest = parseManifest((await store.get(`${PREFIX}/index.json`))!.bytes);
    expect(manifest.generation).toBe(created.generation);
    expect(manifest.entries[0]?.summary.title).toBe('Original title');
  });

  it('detects a stale manifest and reconciles an ambiguous timeout', async () => {
    const store = new MemoryObjectStore(NOW);
    const created = await publishNew(store, article());
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const other = await publishRevision(
      store,
      article({ postId: 'post-2', slug: 'second-article', title: 'Second', migrated: false }),
      { expectedEtag: created.manifestEtag, prefix: PREFIX, now: NOW },
    );
    expect(other.ok).toBe(true);
    if (!other.ok) return;
    const stale = await publishRevision(store, article({ title: 'Stale edit' }), {
      expectedEtag: created.manifestEtag,
      prefix: PREFIX,
      now: NOW,
    });
    expect(stale).toMatchObject({ ok: false, code: 'conflict' });

    store.failNextPut(`${PREFIX}/index.json`, 'after', 'timeout');
    const ambiguous = await publishRevision(store, article({ title: 'Maybe committed' }), {
      expectedEtag: other.manifestEtag,
      prefix: PREFIX,
      now: NOW,
    });
    expect(ambiguous.ok).toBe(true);
    if (!ambiguous.ok) return;
    expect(ambiguous.verificationPending).toBe(true);
    const manifest = parseManifest((await store.get(`${PREFIX}/index.json`))!.bytes);
    expect(manifest.entries.find((entry) => entry.summary.postId === 'post-2')?.summary.title).toBe('Second');
    expect(manifest.entries.find((entry) => entry.summary.postId === 'post-1')?.summary.slug).toBe('Exact-Slug');
  });

  it('restores one article without reverting another', async () => {
    const store = new MemoryObjectStore(NOW);
    const first = await publishNew(store, article({ markdown: 'version one' }));
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = await publishRevision(
      store,
      article({ postId: 'post-2', slug: 'other', title: 'Other', markdown: 'untouched', migrated: false }),
      { expectedEtag: first.manifestEtag, prefix: PREFIX, now: NOW },
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const edited = await publishRevision(store, article({ markdown: 'version two', title: 'Edited' }), {
      expectedEtag: second.manifestEtag,
      prefix: PREFIX,
      now: NOW,
    });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const history = await revisionHistory(store, 'post-1', PREFIX);
    const original = history.find((item) => item.title === 'Original title');
    expect(original).toBeTruthy();
    const restoredBody = await readArticleRevision(store, original!.key, original!.sha256);
    const restored = await publishRevision(
      store,
      { ...restoredBody, updatedAt: '2026-06-03T12:00:00+10:00' },
      { expectedEtag: edited.manifestEtag, prefix: PREFIX, now: NOW },
    );
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.article.markdown).toBe('version one');
    expect(restored.article.slug).toBe('Exact-Slug');
    const manifest = parseManifest((await store.get(`${PREFIX}/index.json`))!.bytes);
    expect(manifest.generation).toBeGreaterThan(edited.generation);
    expect(manifest.entries.find((entry) => entry.summary.postId === 'post-2')?.summary.title).toBe('Other');
    expect(manifest.previous).toMatchObject({ sha256: expect.any(String) });
  });

  it('deletes one article from the current publication index', async () => {
    const store = new MemoryObjectStore(NOW);
    const first = await publishNew(store, article({ markdown: 'version one' }));
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = await publishRevision(
      store,
      article({ postId: 'post-2', slug: 'other', title: 'Other', markdown: 'keep me', migrated: false }),
      { expectedEtag: first.manifestEtag, prefix: PREFIX, now: NOW },
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const edited = await publishRevision(store, article({ markdown: 'version two', title: 'Edited' }), {
      expectedEtag: second.manifestEtag,
      prefix: PREFIX,
      now: NOW,
    });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;

    const head = (await store.get(`${PREFIX}/index.json`))!;
    const raw = JSON.parse(new TextDecoder().decode(head.bytes)) as {
      entries: Array<{ summary: { postId: string; thumbnail?: string } }>;
      previous: string | { key: string; sha256: string } | null;
    };
    const kept = raw.entries.find((entry) => entry.summary.postId === 'post-2');
    kept!.summary.thumbnail = '/journal/media/kept.jpg';
    raw.previous = typeof raw.previous === 'string' ? raw.previous : raw.previous?.key ?? null;
    await store.put(`${PREFIX}/index.json`, new TextEncoder().encode(JSON.stringify(raw)), {
      contentType: 'application/json',
      ifMatch: head.etag,
    });

    const removed = await removePublishedArticle(store, 'post-1', { prefix: PREFIX, now: NOW });
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    expect(removed.removed).toBe(true);
    const manifest = JSON.parse(new TextDecoder().decode((await store.get(`${PREFIX}/index.json`))!.bytes)) as {
      entries: Array<{ summary: { postId: string; title: string; thumbnail?: string } }>;
      previous: string;
    };
    expect(manifest.entries.map((entry) => entry.summary.postId)).toEqual(['post-2']);
    expect(manifest.entries[0]?.summary.title).toBe('Other');
    expect(manifest.entries[0]?.summary.thumbnail).toBe('/journal/media/kept.jpg');
    expect(typeof manifest.previous).toBe('string');
    expect((await revisionHistory(store, 'post-2', PREFIX)).length).toBeGreaterThan(0);

    const reused = await publishRevision(store, article({ markdown: 'fresh start' }), {
      expectedEtag: removed.manifestEtag,
      prefix: PREFIX,
      now: NOW,
    });
    expect(reused.ok).toBe(true);
    if (!reused.ok) return;
    expect(reused.article.slug).toBe('Exact-Slug');
  });

  it('reads a migrated revision whose author is null and publishes beside it', async () => {
    const store = new MemoryObjectStore(NOW);
    const created = await publishNew(store, article());
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const legacy = article({ postId: 'post-legacy', slug: 'legacy-article', title: 'Legacy', migrated: false });
    const bytes = new TextEncoder().encode(JSON.stringify({ schemaVersion: 1, article: { ...legacy, author: null } }));
    const sha = createHash('sha256').update(bytes).digest('hex');
    const key = revisionKey(PREFIX, legacy.postId, sha);
    await store.put(key, bytes, { contentType: 'application/json', ifNoneMatch: '*' });
    const head = (await store.get(`${PREFIX}/index.json`))!;
    const manifest = parseManifest(head.bytes);
    manifest.entries.push({ summary: projectSummary(legacy), key, sha256: sha, visibility: 'published' });
    await store.put(`${PREFIX}/index.json`, new TextEncoder().encode(JSON.stringify(manifest)), {
      contentType: 'application/json',
      ifMatch: head.etag,
    });

    const opened = await readArticleRevision(store, key, sha);
    expect(opened.title).toBe('Legacy');
    expect(opened.author).toBeUndefined();

    const published = await publishRevision(store, article({ title: 'Still publishable' }), {
      expectedEtag: (await store.get(`${PREFIX}/index.json`))!.etag,
      prefix: PREFIX,
      now: NOW,
    });
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    expect(published.article.title).toBe('Still publishable');
  });

  it('refuses to initialise the live journal prefix', async () => {
    const store = new MemoryObjectStore(NOW);
    const result = await publishRevision(store, article(), {
      expectedEtag: null,
      allowEmptyStore: true,
      now: NOW,
    });
    expect(result).toMatchObject({ ok: false, code: 'validation' });
    expect(() => assertIsolatedPublicationPrefix('journal')).toThrow(/live journal/);
    expect(store.keys().some((key) => key.startsWith('journal/media/'))).toBe(false);
  });
});

describe('journal media and verification', () => {
  it('blocks deletion of a referenced image and keeps drafts out of the media prefix', () => {
    const image = validateArticle(
      article({
        featuredImage: 'https://example.com/journal/media/abc.jpg',
        thumbnail: 'https://example.com/journal/media/thumb.jpg',
        markdown: '![cover](https://example.com/journal/media/abc.jpg)',
      }),
    );
    expect(articlesReferencing([image], 'journal/media/abc.jpg')).toEqual(['post-1']);
    expect(articlesReferencing([image], 'journal/media/thumb.jpg')).toEqual(['post-1']);
    expect(articlesReferencing([image], 'journal/media/other.jpg')).toEqual([]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    expect(validateImageBytes(png, 'cover.png').contentType).toBe('image/png');
    expect(() => validateImageBytes(new Uint8Array([1, 2, 3]), 'notes.txt')).toThrow(/PNG, JPEG/);
  });

  it('distinguishes a verified public page from a hidden article', async () => {
    const visible = await verifyWebsitePublication({
      siteOrigin: 'https://example.com',
      slug: 'Exact-Slug',
      expect: 'visible',
      postId: 'post-1',
      title: 'Original title',
      markdown: 'Hello',
      budgetMs: 0,
      intervalMs: 0,
      fetchImpl: async (url) => ({
        status: 200,
        async text() {
          return url.includes('/api/')
            ? JSON.stringify({ postId: 'post-1', title: 'Original title', markdown: 'Hello' })
            : '<link rel="canonical" href="https://example.com/blog/f/Exact-Slug">';
        },
      }),
    });
    expect(visible.state).toBe('revision_verified');

    const hidden = await verifyWebsitePublication({
      siteOrigin: 'https://example.com',
      slug: 'Exact-Slug',
      expect: 'hidden',
      postId: 'post-1',
      title: 'Original title',
      markdown: 'Hello',
      budgetMs: 0,
      intervalMs: 0,
      fetchImpl: async (url) => ({
        status: url.includes('/api/') ? 200 : 404,
        async text() {
          return url.includes('/api/') ? 'null' : 'missing';
        },
      }),
    });
    expect(hidden.state).toBe('hidden');
  });

  it('stores a canonical journal record without dropping public article metadata', () => {
    const record = createJournalRecord({
      title: 'Original title',
      article: article(),
      now: '2026-06-01T00:00:00.000Z',
    });
    const validation = validateRecord(record);
    expect(validation.ok, JSON.stringify(validation.findings)).toBe(true);
    expect(record.article.sourceUrl).toBe('https://example.com/original');
    expect(record.identity.slugLocked).toBe(false);
    expect(JSON.stringify(record)).not.toMatch(/secret|accessKey/i);
  });

  it('keeps channel remixes on the local record and out of the published revision', async () => {
    const store = new MemoryObjectStore(NOW);
    const record = createJournalRecord({
      title: 'Original title',
      article: article(),
      now: '2026-06-01T00:00:00.000Z',
    });
    record.remixes = normalizeRemixes([
      {
        id: 'remix-1',
        target: 'substack',
        title: 'Substack cut',
        description: 'Shorter',
        markdown: 'SUBSTACK ONLY PHRASE',
        status: 'ready',
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
      },
      {
        id: 'website-copy',
        target: 'mmg_website',
        title: 'Should not publish as a remix',
        description: '',
        markdown: 'WEBSITE REMIX',
        status: 'draft',
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
      },
    ]);
    expect(record.remixes).toEqual([
      expect.objectContaining({ target: 'substack', markdown: 'SUBSTACK ONLY PHRASE' }),
    ]);
    const validation = validateRecord(record);
    expect(validation.ok, JSON.stringify(validation.findings)).toBe(true);
    await publishRevision(store, record.article, {
      expectedEtag: null,
      allowEmptyStore: true,
      prefix: PREFIX,
      visibility: 'published',
    });
    const published = (await Promise.all(store.keys().map(async (key) => {
      const object = await store.get(key);
      return object ? new TextDecoder().decode(object.bytes) : '';
    }))).join('\n');
    expect(published).toContain('Hello **world**');
    expect(published).not.toContain('SUBSTACK ONLY PHRASE');
    expect(published).not.toContain('remixes');
  });
});

describe('blogs', () => {
  it('keeps Meaningfulness paths, the journal manifest key, and the locked publication date', async () => {
    expect(publicArticleUrl('https://example.com', 'Exact-Slug')).toBe('https://example.com/blog/f/Exact-Slug');
    expect(applyArticlePathPattern('/api/journal/article/{slug}', 'Exact-Slug')).toBe('/api/journal/article/Exact-Slug');
    expect(publicationDateLocked('2020-05-04T09:30:00+11:00', true, NOW())).toBe(true);
    expect(() => applyArticleEdits(article(), { publishedAt: '2026-07-01T00:00:00+11:00' }, true, { publishedAtLocked: true })).toThrow(/publication date/i);
    expect(() => assertIsolatedPublicationPrefix('journal')).toThrow(/live journal/);
    const migrated = meaningfulnessBlogRecord({
      siteOrigin: 'https://example.com',
      prefix: 'journal',
      mediaPrefix: 'journal/media',
      topics: ['Philosophy'],
    });
    expect(migrated.id).toBe(MEANINGFULNESS_BLOG_ID);
    expect(migrated.slug).toBe('meaningfulness-journal');
    expect(migrated.prefix).toBe('journal');
    expect(`${migrated.prefix}/index.json`).toBe('journal/index.json');
    expect(migrated.publicPathPattern).toBe('/blog/f/{slug}');
    expect(migrated.articleApiPattern).toBe('/api/journal/article/{slug}');
    expect(migrated.status).toBe('enabled');
    expect(validateRecord(migrated).ok).toBe(true);
  });

  it('keeps a second publication from reading or writing the first publication’s keys', async () => {
    const first = new MemoryObjectStore(NOW);
    const second = new MemoryObjectStore(NOW);
    await publishRevision(first, article({ postId: 'post-a', slug: 'shared-slug' }), {
      expectedEtag: null,
      allowEmptyStore: true,
      prefix: 'validation/blog-a',
      visibility: 'published',
    });
    await publishRevision(second, article({ postId: 'post-b', slug: 'shared-slug' }), {
      expectedEtag: null,
      allowEmptyStore: true,
      prefix: 'validation/blog-b',
      visibility: 'published',
    });
    expect(first.keys().every((key) => key.startsWith('validation/blog-a/'))).toBe(true);
    expect(second.keys().some((key) => key.startsWith('validation/blog-a/'))).toBe(false);
    expect(publicArticleUrl('https://echo.example', 'shared-slug', '/echoes/{slug}')).toBe('https://echo.example/echoes/shared-slug');
    const left = createJournalRecord({ title: 'One', article: article({ postId: 'post-a', slug: 'shared-slug' }), blogId: MEANINGFULNESS_BLOG_ID });
    const right = createJournalRecord({ title: 'Two', article: article({ postId: 'post-b', slug: 'shared-slug' }), blogId: 'MMG-BLOG-01ARZ3NDEKTSV4RRFFQ69G5FB2' });
    expect(left.id).not.toBe(right.id);
    expect(left.blogId).not.toBe(right.blogId);
    expect(articleBlogId(createJournalRecord({ title: 'Legacy', article: article() }))).toBe(MEANINGFULNESS_BLOG_ID);
  });

  it('treats another blog as configuration and denies an empty workforce allowlist', () => {
    const echo = {
      ...meaningfulnessBlogRecord({ topics: ['Philosophy'], remixTargets: [{ id: 'linkedin', label: 'LinkedIn' }] }),
      id: 'MMG-BLOG-01ARZ3NDEKTSV4RRFFQ69G5FB2',
      title: 'The Stratum Echo — Echoes',
      status: 'disabled' as const,
      topics: [],
      remixTargets: [],
      endpoint: '',
      publicationBucket: '',
      prefix: '',
    };
    const third = { ...echo, id: 'MMG-BLOG-01ARZ3NDEKTSV4RRFFQ69G5FB3', title: 'Third blog' };
    expect(echo.topics).toEqual([]);
    expect(echo.endpoint).toBe('');
    expect(third.prefix).toBe('');
    expect(third.id).not.toBe(echo.id);
    expect(decideBlogAccess({ status: 'active', allowedCapabilities: ['blogs'], allowedBlogIds: [] }, echo.id).ok).toBe(false);
    expect(decideBlogAccess({ status: 'active', allowedCapabilities: [], allowedBlogIds: [echo.id] }, echo.id).ok).toBe(false);
    expect(decideBlogAccess({ status: 'active', allowedCapabilities: ['blogs'], allowedBlogIds: [echo.id] }, MEANINGFULNESS_BLOG_ID).ok).toBe(false);
    expect(decideBlogAccess({ status: 'active', allowedCapabilities: ['blogs'], allowedBlogIds: [echo.id] }, echo.id).ok).toBe(true);
  });
});

describe('journal timestamps', () => {
  it('writes a fixed offset in summer and winter', () => {
    expect(formatIsoWithOffset(new Date('2026-01-01T00:00:00.000Z'), '+11:00')).toBe('2026-01-01T11:00:00+11:00');
    expect(formatIsoWithOffset(new Date('2026-06-01T00:00:00.000Z'), '+11:00')).toBe('2026-06-01T11:00:00+11:00');
    expect(formatIsoWithOffset(new Date('2026-01-01T05:30:00.000Z'), '-05:00')).toBe('2026-01-01T00:30:00-05:00');
  });
});
