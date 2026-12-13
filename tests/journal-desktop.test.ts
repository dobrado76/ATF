import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MEANINGFULNESS_BLOG_ID,
  MemoryObjectStore,
  createJournalRecord,
  parseManifest,
  publishRevision,
  serializeRevision,
  validateArticle,
} from '@mmg/domain';
import { IPC } from '../apps/desktop/src/shared/contracts.js';
import {
  createFileCredentialStore,
  defaultJournalConfig,
  type JournalConfig,
  type JournalCredentialPort,
  type JournalSecrets,
  type JournalSecretStorage,
} from '../apps/desktop/src/main/journalCredentials.js';
import type { JournalLibraryPort } from '../apps/desktop/src/main/journalLibrary.js';
import { JournalService } from '../apps/desktop/src/main/journalService.js';

const tempDirs: string[] = [];
const PREFIX = 'validation/desktop-unit';

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function memoryLibrary(): JournalLibraryPort {
  const files = new Map<string, { record: Record<string, unknown>; revision: string; absolutePath: string }>();
  let revision = 1;
  return {
    root: () => 'library',
    list: () => [...files.values()],
    read: (id) => files.get(id) ?? null,
    write: (absolutePath, record, expectedRevision) => {
      const id = String(record.id ?? '');
      const current = files.get(id);
      if (expectedRevision && current?.revision !== expectedRevision) return { ok: false, message: 'stale revision' };
      const next = String(revision);
      revision += 1;
      files.set(id, { record, revision: next, absolutePath });
      return { ok: true, revision: next };
    },
    remove: (id) => {
      if (!files.delete(id)) return { ok: false, message: 'Article not found.' };
      return { ok: true };
    },
  };
}

function memoryCredentials(initial?: Partial<JournalConfig>, secrets: JournalSecrets | null = null): JournalCredentialPort {
  let config: JournalConfig = {
    ...defaultJournalConfig(),
    endpoint: 'https://example.r2.cloudflarestorage.com',
    publicationBucket: 'publications',
    mediaBucket: 'journal-media',
    publicBaseUrl: 'https://example.com',
    siteOrigin: 'https://example.com',
    prefix: PREFIX,
    mediaPrefix: 'validation/desktop-unit-media',
    ...initial,
  };
  let stored = secrets;
  return {
    encryptionAvailable: () => true,
    read: () => ({ config: { ...config }, secrets: stored }),
    write: (next, nextSecrets) => {
      config = { ...next };
      if (nextSecrets) stored = nextSecrets;
    },
    clear: () => {
      config = { ...defaultJournalConfig(), prefix: PREFIX };
      stored = null;
    },
  };
}

function service(credentials: JournalCredentialPort, publications: MemoryObjectStore, media: MemoryObjectStore) {
  return new JournalService({
    library: memoryLibrary(),
    credentials,
    createStore: (_config, _secrets, bucket) => (bucket === 'journal-media' ? media : publications),
    fetchImpl: async () => ({
      status: 404,
      text: async () => '',
      arrayBuffer: async () => new ArrayBuffer(0),
      headers: { get: () => null },
    }),
    now: () => new Date('2026-06-01T00:00:00Z'),
    randomId: () => '22222222-2222-4222-8222-222222222222',
  });
}

describe('journal desktop transport', () => {
  it('redacts credentials from the status DTO and stores only ciphertext', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-journal-'));
    tempDirs.push(dir);
    const file = path.join(dir, 'journal-r2.v1.json');
    const store = createFileCredentialStore({
      filePath: () => file,
      secrets: fakeSecrets(true),
    });
    const journal = new JournalService({
      library: memoryLibrary(),
      credentials: store,
      createStore: () => new MemoryObjectStore(),
    });
    const connected = journal.connect({
      endpoint: 'https://example.r2.cloudflarestorage.com',
      publicationBucket: 'publications',
      mediaBucket: 'journal-media',
      prefix: 'journal',
      mediaPrefix: 'journal/media',
      publicBaseUrl: 'https://example.com',
      siteOrigin: 'https://example.com',
      accessKeyId: 'plain-key-id',
      secretAccessKey: 'plain-secret-value',
    });
    expect(connected.ok).toBe(true);
    const raw = fs.readFileSync(file, 'utf8');
    expect(raw).not.toContain('plain-key-id');
    expect(raw).not.toContain('plain-secret-value');
    expect(raw).toContain('accessKeyIdEnc');
    const status = JSON.stringify(journal.status());
    expect(status).not.toContain('plain-key-id');
    expect(status).not.toContain('plain-secret-value');
    expect(status).not.toContain('Enc');
  });

  it('refuses to replace a credential file when encryption is unavailable', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-journal-'));
    tempDirs.push(dir);
    const file = path.join(dir, 'journal-r2.v1.json');
    fs.writeFileSync(file, '{"storeVersion":1,"accessKeyIdEnc":"kept"}\n');
    const store = createFileCredentialStore({ filePath: () => file, secrets: fakeSecrets(false) });
    expect(() => store.write({ ...defaultJournalConfig(), configured: true }, { accessKeyId: 'new', secretAccessKey: 'new-secret' })).toThrow(/unavailable/);
    expect(fs.readFileSync(file, 'utf8')).toContain('kept');
    expect(fs.readFileSync(file, 'utf8')).not.toContain('new-secret');
  });

  it('names the journal IPC channels without exposing secrets', () => {
    expect(IPC.journalPublish).toBe('mmg:journal:publish');
    expect(IPC.journalMediaUpload).toBe('mmg:journal:mediaUpload');
    const ipc = fs.readFileSync(path.join(import.meta.dirname, '../apps/desktop/src/main/journalIpc.ts'), 'utf8');
    expect(ipc).toContain('IPC.journalPublish');
    expect(ipc).not.toMatch(/secretAccessKeyEnc|accessKeyIdEnc/);
  });

  it('refuses publication while writes are disabled and then publishes and updates without changing identity', async () => {
    const publications = new MemoryObjectStore(() => new Date('2026-06-01T00:00:00Z'));
    const media = new MemoryObjectStore();
    await publishRevision(publications, validateArticle({
      postId: '11111111-1111-4111-8111-111111111111',
      slug: 'existing-seed',
      title: 'Existing',
      publishedAt: '2020-01-01T00:00:00+11:00',
      description: 'seed',
      markdown: 'seed',
      migrated: false,
      categories: [],
      tags: [],
      featuredImage: '',
      coverAlt: '',
      imageSources: [],
      author: 'Sample Author',
    }), { expectedEtag: null, allowEmptyStore: true, prefix: PREFIX, visibility: 'published' });

    const credentials = memoryCredentials({ configured: true, writesEnabled: false, lastTestResult: 'ok' }, {
      accessKeyId: 'key',
      secretAccessKey: 'secret',
    });
    const journal = service(credentials, publications, media);
    const created = await journal.create({ title: 'New essay', slug: 'new-essay' });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const blocked = await journal.publish(created.detail.localId, created.detail.revision);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.message).toMatch(/disabled/i);
    expect((await media.list('journal/media/')).objects).toHaveLength(0);

    journal.setWritesEnabled(true);
    const saved = await journal.save({
      localId: created.detail.localId,
      expectedRevision: created.detail.revision,
      title: 'New essay',
      editorialStatus: 'ready',
      article: { ...created.detail.record.article, markdown: 'Hello journal', description: 'A note' },
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const published = await journal.publish(saved.detail.localId, saved.detail.revision);
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    expect(published.detail.record.article.slug).toBe('new-essay');
    expect(published.detail.record.article.publishedAt).toBe(created.detail.record.article.publishedAt);
    expect(published.detail.record.identity.slugLocked).toBe(true);
    expect(JSON.stringify(published.detail.record)).not.toMatch(/secretAccessKey|accessKeyId/);

    const edited = await journal.save({
      localId: published.detail.localId,
      expectedRevision: published.detail.revision,
      title: 'Renamed essay',
      editorialStatus: 'ready',
      article: { ...published.detail.record.article, title: 'Renamed essay', markdown: 'Updated body' },
    });
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const updated = await journal.publish(edited.detail.localId, edited.detail.revision);
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.detail.record.article.slug).toBe('new-essay');
    expect(updated.detail.record.article.publishedAt).toBe(created.detail.record.article.publishedAt);
    expect(updated.detail.record.article.title).toBe('Renamed essay');
    expect(updated.detail.record.receipts?.at(-1)?.operation).toBe('update');

    const deleted = await journal.deleteArticle(updated.detail.localId, updated.detail.revision);
    expect(deleted.ok).toBe(true);
    const listed = await journal.list();
    expect(listed.articles.some((item) => item.slug === 'new-essay')).toBe(false);
    const manifest = parseManifest((await publications.get(`${PREFIX}/index.json`))!.bytes);
    expect(manifest.entries.some((entry) => entry.summary.slug === 'new-essay')).toBe(false);
    expect(manifest.entries.some((entry) => entry.summary.slug === 'existing-seed')).toBe(true);
  });

  it('saves remixes on the parent and leaves them out of the publication store', async () => {
    const publications = new MemoryObjectStore(() => new Date('2026-06-01T00:00:00Z'));
    const media = new MemoryObjectStore();
    await publishRevision(publications, validateArticle({
      postId: '11111111-1111-4111-8111-111111111111',
      slug: 'existing-seed',
      title: 'Existing',
      publishedAt: '2020-01-01T00:00:00+11:00',
      description: 'seed',
      markdown: 'seed',
      migrated: false,
      categories: [],
      tags: [],
      featuredImage: '',
      coverAlt: '',
      imageSources: [],
      author: 'Sample Author',
    }), { expectedEtag: null, allowEmptyStore: true, prefix: PREFIX, visibility: 'published' });
    const journal = service(memoryCredentials({ configured: true, writesEnabled: true, lastTestResult: 'ok' }, {
      accessKeyId: 'key',
      secretAccessKey: 'secret',
    }), publications, media);
    const created = await journal.create({ title: 'Parent essay', slug: 'parent-essay' });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const saved = await journal.save({
      localId: created.detail.localId,
      expectedRevision: created.detail.revision,
      title: 'Parent essay',
      editorialStatus: 'ready',
      article: { ...created.detail.record.article, markdown: 'Canonical body' },
      remixes: [{
        id: 'remix-medium',
        target: 'medium',
        title: 'Medium cut',
        description: 'A shorter opening',
        markdown: 'MEDIUM ONLY PHRASE',
        status: 'rewriting',
        createdAt: '2026-06-01T00:00:00.000Z',
        updatedAt: '2026-06-01T00:00:00.000Z',
      }],
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.detail.record.remixes?.[0]?.markdown).toBe('MEDIUM ONLY PHRASE');
    expect((await journal.list()).articles.find((row) => row.localId === saved.detail.localId)?.remixCount).toBe(1);
    const kept = await journal.save({
      localId: saved.detail.localId,
      expectedRevision: saved.detail.revision,
      title: 'Parent essay',
      editorialStatus: 'ready',
      article: saved.detail.record.article,
    });
    expect(kept.ok).toBe(true);
    if (!kept.ok) return;
    expect(kept.detail.record.remixes?.[0]?.target).toBe('medium');
    const published = await journal.publish(kept.detail.localId, kept.detail.revision);
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    expect(published.detail.record.article.slug).toBe('parent-essay');
    expect(published.detail.record.remixes?.[0]?.markdown).toBe('MEDIUM ONLY PHRASE');
    const bytes = (await Promise.all(publications.keys().map(async (key) => {
      const object = await publications.get(key);
      return object ? new TextDecoder().decode(object.bytes) : '';
    }))).join('\n');
    expect(bytes).toContain('Canonical body');
    expect(bytes).not.toContain('MEDIUM ONLY PHRASE');
  });

  it('isolates two blogs, leaves a disabled blog unread for writes, and keeps a third blog as configuration', async () => {
    const echoId = 'MMG-BLOG-01ARZ3NDEKTSV4RRFFQ69G5FB2';
    const publications = new Map<string, MemoryObjectStore>([
      ['pub-a', new MemoryObjectStore(() => new Date('2026-06-01T00:00:00Z'))],
      ['pub-b', new MemoryObjectStore(() => new Date('2026-06-01T00:00:00Z'))],
    ]);
    const media = new Map<string, MemoryObjectStore>([
      ['media-a', new MemoryObjectStore()],
      ['media-b', new MemoryObjectStore()],
    ]);
    for (const [bucket, prefix] of [['pub-a', 'validation/blog-a'], ['pub-b', 'validation/blog-b']] as const) {
      await publishRevision(publications.get(bucket)!, validateArticle({
        postId: bucket,
        slug: 'seed',
        title: 'Seed',
        publishedAt: '2020-01-01T00:00:00+11:00',
        description: 'seed',
        markdown: 'seed',
        migrated: false,
        categories: [],
        tags: [],
        featuredImage: '',
        coverAlt: '',
        imageSources: [],
      }), { expectedEtag: null, allowEmptyStore: true, prefix, visibility: 'published' });
    }
    const credentials = memoryBlogCredentials();
    credentials.seed(MEANINGFULNESS_BLOG_ID, {
      publicationBucket: 'pub-a',
      mediaBucket: 'media-a',
      prefix: 'validation/blog-a',
      mediaPrefix: 'validation/blog-a-media',
      publicPathPattern: '/blog/f/{slug}',
      writesEnabled: true,
      lastTestResult: 'ok',
      configured: true,
    }, { accessKeyId: 'key-a', secretAccessKey: 'secret-a' });
    credentials.seed(echoId, {
      publicationBucket: 'pub-b',
      mediaBucket: 'media-b',
      prefix: 'validation/blog-b',
      mediaPrefix: 'validation/blog-b-media',
      publicPathPattern: '/echoes/{slug}',
      articleApiPattern: '/api/echoes/{slug}',
      writesEnabled: true,
      lastTestResult: 'ok',
      configured: true,
      blogStatus: 'enabled',
    }, { accessKeyId: 'key-b', secretAccessKey: 'secret-b' });
    const blogs = new Map<string, { record: Record<string, unknown>; revision: string; absolutePath: string }>();
    const journal = new JournalService({
      library: {
        ...memoryLibrary(),
        listBlogs: () => [...blogs.values()],
        writeBlog: (record) => {
          const id = String(record.id);
          blogs.set(id, { record, revision: '1', absolutePath: `blogs/${id}.json` });
          return { ok: true, revision: '1' };
        },
        deleteBlog: (id) => (blogs.delete(id) ? { ok: true } : { ok: false, message: 'That blog is not in the open library.' }),
      },
      credentials,
      createStore: (_config, _secrets, bucket) => publications.get(bucket) ?? media.get(bucket) ?? new MemoryObjectStore(),
      fetchImpl: async () => ({ status: 404, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), headers: { get: () => null } }),
      now: () => new Date('2026-06-01T00:00:00Z'),
      randomId: () => '33333333-3333-4333-8333-333333333333',
    });
    const first = await journal.create({ title: 'Shared', slug: 'shared-slug', blogId: MEANINGFULNESS_BLOG_ID });
    const second = await journal.create({ title: 'Shared', slug: 'shared-slug', blogId: echoId });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.detail.record.id).not.toBe(second.detail.record.id);
    expect(first.detail.record.blogId).toBe(MEANINGFULNESS_BLOG_ID);
    expect(second.detail.record.blogId).toBe(echoId);
    expect(first.detail.record.article.slug).toBe(second.detail.record.article.slug);
    const listed = await journal.list(echoId);
    expect(listed.articles.some((row) => row.localId === first.detail.localId)).toBe(false);
    expect(listed.articles.some((row) => row.publicUrl.endsWith('/echoes/shared-slug'))).toBe(true);
    const denied = await journal.deleteMedia('validation/blog-a-media/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg', echoId);
    expect(denied.ok).toBe(false);
    expect(publications.get('pub-a')!.keys().some((key) => key.startsWith('validation/blog-b/'))).toBe(false);
    journal.status(MEANINGFULNESS_BLOG_ID);
    const disabled = journal.saveBlog({ id: MEANINGFULNESS_BLOG_ID, status: 'disabled' });
    expect(disabled.ok).toBe(true);
    const blocked = await journal.publish(first.detail.localId, first.detail.revision, MEANINGFULNESS_BLOG_ID);
    expect(blocked.ok).toBe(false);
    const echoPublished = await journal.publish(second.detail.localId, second.detail.revision, echoId);
    expect(echoPublished.ok).toBe(true);
    const third = journal.createBlog({ title: 'Third blog' });
    expect(third.ok).toBe(true);
    if (!third.ok) return;
    expect(third.blog.status).toBe('disabled');
    expect(third.blog.endpoint).toBe('');
    expect(third.blog.topics).toEqual([]);
    expect(third.blog.id).not.toBe(MEANINGFULNESS_BLOG_ID);
    expect(third.blog.id).not.toBe(echoId);
    expect(journal.deleteBlog(MEANINGFULNESS_BLOG_ID).ok).toBe(false);
    expect(journal.deleteBlog(echoId).ok).toBe(false);
    const removed = journal.deleteBlog(third.blog.id);
    expect(removed.ok).toBe(true);
    expect(journal.listBlogs().blogs.some((blog) => blog.id === third.blog.id)).toBe(false);
    const employee = journal.forEmployee(
      { status: 'active', allowedCapabilities: ['blogs'], allowedBlogIds: [] },
      echoId,
      'list',
    );
    await expect(employee).resolves.toMatchObject({ ok: false });
  });

  it('clears a failed sync left by a null author in another article', async () => {
    const article = validateArticle({
      postId: '11111111-1111-4111-8111-111111111111',
      slug: 'existing-seed',
      title: 'Existing',
      publishedAt: '2020-01-01T00:00:00+11:00',
      description: 'seed',
      markdown: 'seed',
      migrated: false,
      categories: ['Philosophy'],
      tags: [],
      featuredImage: '',
      coverAlt: '',
      imageSources: [],
      author: 'Djeff Bee',
    });
    const publishedSha = createHash('sha256').update(serializeRevision(article)).digest('hex');
    const changed = validateArticle({ ...article, categories: ['Philosophy', 'Writing'] });
    const library = memoryLibrary();
    const credentials = memoryCredentials({ configured: true, writesEnabled: true, lastTestResult: 'ok' }, {
      accessKeyId: 'key',
      secretAccessKey: 'secret',
    });
    const journal = new JournalService({
      library,
      credentials,
      createStore: () => new MemoryObjectStore(),
      now: () => new Date('2026-06-01T00:00:00Z'),
    });
    const matching = createJournalRecord({
      title: article.title,
      article,
      editorialStatus: 'ready',
      slugLocked: true,
      sync: { state: 'failed', lastError: 'author must be a string.' },
      remote: {
        visibility: 'published',
        baseManifestEtag: '"1"',
        baseRevisionSha256: publishedSha,
        observedManifestEtag: '"1"',
        observedRevisionSha256: publishedSha,
      },
    });
    const edited = createJournalRecord({
      title: changed.title,
      article: changed,
      editorialStatus: 'ready',
      slugLocked: true,
      sync: { state: 'failed', lastError: 'author must be a string.' },
      remote: {
        visibility: 'published',
        baseManifestEtag: '"1"',
        baseRevisionSha256: publishedSha,
        observedManifestEtag: '"1"',
        observedRevisionSha256: publishedSha,
      },
    });
    library.write('library/journal/matching.json', matching as unknown as Record<string, unknown>);
    library.write('library/journal/edited.json', edited as unknown as Record<string, unknown>);

    const listed = await journal.list();
    const matchingRow = listed.articles.find((row) => row.localId === matching.id);
    const editedRow = listed.articles.find((row) => row.localId === edited.id);
    expect(matchingRow?.syncState).toBe('synchronized');
    expect(matchingRow?.updatedAt).toBeNull();
    expect(editedRow?.syncState).toBe('locally_modified');
  });

  it('saves remote-only articles into the library and leaves a local edit in place', async () => {
    const publications = new MemoryObjectStore(() => new Date('2026-06-01T00:00:00Z'));
    const kept = validateArticle({
      postId: '11111111-1111-4111-8111-111111111111',
      slug: 'kept-essay',
      title: 'Kept',
      publishedAt: '2020-01-01T00:00:00+11:00',
      description: 'Kept',
      markdown: 'published body',
      migrated: false,
      categories: ['Writing'],
      tags: [],
      featuredImage: '',
      coverAlt: '',
      imageSources: [],
      author: 'Sample Author',
    });
    const added = validateArticle({
      postId: '33333333-3333-4333-8333-333333333333',
      slug: 'added-essay',
      title: 'Added',
      publishedAt: '2021-01-01T00:00:00+11:00',
      description: 'Added',
      markdown: 'the other essay',
      migrated: false,
      categories: ['Writing'],
      tags: ['agency'],
      featuredImage: '',
      coverAlt: '',
      imageSources: [],
      author: 'Sample Author',
    });
    const first = await publishRevision(publications, kept, { expectedEtag: null, allowEmptyStore: true, prefix: PREFIX, visibility: 'published' });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = await publishRevision(publications, added, { expectedEtag: first.manifestEtag, prefix: PREFIX, visibility: 'published' });
    expect(second.ok).toBe(true);
    const before = (await publications.list(PREFIX)).objects.map((object) => object.key).sort();
    const library = memoryLibrary();
    const local = createJournalRecord({
      title: kept.title,
      article: validateArticle({ ...kept, markdown: 'local edit' }),
      editorialStatus: 'ready',
      slugLocked: true,
      sync: { state: 'locally_modified' },
      remote: {
        visibility: 'published',
        baseManifestEtag: first.manifestEtag,
        baseRevisionSha256: first.sha256,
        observedRevisionSha256: first.sha256,
      },
    });
    library.write('library/journal/kept.json', local as unknown as Record<string, unknown>);
    const journal = new JournalService({
      library,
      credentials: memoryCredentials({ configured: true, writesEnabled: false, lastTestResult: 'ok' }, {
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      }),
      createStore: (_config, _secrets, bucket) => (bucket === 'journal-media' ? new MemoryObjectStore() : publications),
      now: () => new Date('2026-06-01T00:00:00Z'),
    });

    const synced = await journal.syncRemote();
    expect(synced.ok).toBe(true);
    expect(synced.message).toBe('Saved 1 remote article into the library.');
    expect(synced.articles.find((row) => row.postId === kept.postId)?.syncState).toBe('locally_modified');
    const addedRow = synced.articles.find((row) => row.postId === added.postId);
    expect(addedRow?.syncState).toBe('synchronized');
    expect(addedRow?.editorialStatus).toBe('ready');
    const stored = addedRow?.localId ? library.read(addedRow.localId) : null;
    expect(stored?.record).toMatchObject({ article: { markdown: 'the other essay', tags: ['agency'] } });
    expect(library.read(local.id)?.record).toMatchObject({ article: { markdown: 'local edit' } });
    expect((await publications.list(PREFIX)).objects.map((object) => object.key).sort()).toEqual(before);

    const again = await journal.syncRemote();
    expect(again.message).toBe('Every remote article is already in the library.');
    expect(again.articles.filter((row) => row.postId === added.postId)).toHaveLength(1);
  });
});

function memoryBlogCredentials() {
  const slots = new Map<string, { config: JournalConfig; secrets: JournalSecrets | null }>();
  const readBlog = (blogId: string) => {
    const slot = slots.get(blogId);
    return slot
      ? { config: { ...slot.config }, secrets: slot.secrets }
      : { config: { ...defaultJournalConfig(), blogStatus: 'disabled' as const }, secrets: null };
  };
  return {
    encryptionAvailable: () => true,
    read: () => readBlog(MEANINGFULNESS_BLOG_ID),
    write: (config: JournalConfig, secrets: JournalSecrets | null) => {
      const previous = slots.get(MEANINGFULNESS_BLOG_ID);
      slots.set(MEANINGFULNESS_BLOG_ID, { config: { ...config }, secrets: secrets ?? previous?.secrets ?? null });
    },
    clear: () => { slots.delete(MEANINGFULNESS_BLOG_ID); },
    readBlog,
    writeBlog: (blogId: string, config: JournalConfig, secrets: JournalSecrets | null) => {
      const previous = slots.get(blogId);
      slots.set(blogId, { config: { ...config }, secrets: secrets ?? previous?.secrets ?? null });
    },
    clearBlog: (blogId: string) => { slots.delete(blogId); },
    seed: (blogId: string, config: Partial<JournalConfig>, secrets: JournalSecrets | null) => {
      slots.set(blogId, { config: { ...defaultJournalConfig(), ...config }, secrets });
    },
  };
}

function fakeSecrets(available: boolean): JournalSecretStorage {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (value) => Buffer.from(`enc:${value}`),
    decryptString: (value) => Buffer.from(value).toString('utf8').replace(/^enc:/, ''),
  };
}
