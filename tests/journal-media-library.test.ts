import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { MEANINGFULNESS_BLOG_ID, MemoryObjectStore, createJournalRecord, meaningfulnessBlogRecord, publishRevision, validateArticle } from '@mmg/domain';
import type { JournalCredentialPort, JournalSecrets } from '../apps/desktop/src/main/journalCredentials.js';
import { defaultJournalConfig } from '../apps/desktop/src/main/journalCredentials.js';
import type { JournalLibraryPort } from '../apps/desktop/src/main/journalLibrary.js';
import { reconcileMedia, rememberRemote, resolveMediaFile, saveLocalMedia, scanMediaLibrary } from '../apps/desktop/src/main/journalMediaLibrary.js';
import { JournalService } from '../apps/desktop/src/main/journalService.js';

const tempDirs: string[] = [];
const MEDIA_PREFIX = 'validation/desktop-unit-media';
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0x00, 0xd9]);

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('local blog media', () => {
  it('shows a new file immediately and keeps a local edit when the server still has the old bytes', () => {
    const blogDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-media-'));
    tempDirs.push(blogDir);
    saveLocalMedia(blogDir, 'cover.jpg', jpeg);
    const first = scanMediaLibrary(blogDir);
    expect(first.map((file) => file.syncState)).toEqual(['local_only']);

    const remoteKey = `${MEDIA_PREFIX}/${first[0].sha256}.jpg`;
    const plan = reconcileMedia(first, [remoteKey]);
    expect(plan.download).toEqual([]);
    expect(plan.bind).toEqual([{ localName: 'cover.jpg', remoteKey, remoteSha256: first[0].sha256 }]);
    rememberRemote(blogDir, 'cover.jpg', remoteKey, first[0].sha256);
    expect(scanMediaLibrary(blogDir)[0].syncState).toBe('synced');

    fs.writeFileSync(path.join(blogDir, 'media', 'cover.jpg'), Uint8Array.from([0xff, 0xd8, 0xff, 0x01, 0xd9]));
    const edited = scanMediaLibrary(blogDir);
    expect(edited[0].syncState).toBe('modified');
    const again = reconcileMedia(edited, [remoteKey]);
    expect(again.download).toEqual([]);
    expect(fs.readFileSync(path.join(blogDir, 'media', 'cover.jpg'))[3]).toBe(1);
    expect(resolveMediaFile(path.join(blogDir, 'media'), '../outside.jpg')).toBeNull();
  });

  it('lists the local folder without asking the server, then copies a missing server image', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-media-lib-'));
    tempDirs.push(root);
    const media = new MemoryObjectStore();
    let listed = 0;
    const list = media.list.bind(media);
    media.list = async (...args) => {
      listed += 1;
      return list(...args);
    };
    const digest = createHash('sha256').update(jpeg).digest('hex');
    await media.put(`${MEDIA_PREFIX}/${digest}.jpg`, jpeg, { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' });
    const journal = new JournalService({
      library: diskLibrary(root),
      credentials: credentials(),
      createStore: (_config, _secrets, bucket) => (bucket === 'journal-media' ? media : new MemoryObjectStore()),
      fetchImpl: async () => ({
        status: 200,
        text: async () => '',
        arrayBuffer: async () => jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.byteLength),
        headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? 'image/jpeg' : null },
      }),
    });

    saveLocalMedia(path.join(root, 'blogs', 'meaningfulness-journal'), 'mine.jpg', Uint8Array.from([0xff, 0xd8, 0xff, 0x02, 0xd9]));
    const local = await journal.listMedia({ blogId: MEANINGFULNESS_BLOG_ID });
    expect(listed).toBe(0);
    expect(local.items.map((item) => item.syncState)).toEqual(['local_only']);
    expect(local.items[0].previewUrl.startsWith('mmg-media://image/')).toBe(true);

    const synced = await journal.syncMedia(MEANINGFULNESS_BLOG_ID);
    expect(listed).toBeGreaterThan(0);
    expect(synced.ok).toBe(true);
    expect(synced.items.map((item) => item.localName).sort()).toEqual([`${digest}.jpg`, 'mine.jpg']);
    expect(synced.items.find((item) => item.localName === 'mine.jpg')?.syncState).toBe('local_only');
    expect(synced.items.find((item) => item.localName === `${digest}.jpg`)?.syncState).toBe('synced');
    expect(synced.message).toContain('Copied 1 image');
    expect(fs.existsSync(path.join(root, 'blogs', 'meaningfulness-journal', 'media', `${digest}.jpg`))).toBe(true);
  });

  it('hides files named by an article thumbnail field', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-media-lib-'));
    tempDirs.push(root);
    const blogDir = path.join(root, 'blogs', 'meaningfulness-journal');
    saveLocalMedia(blogDir, 'cover.jpg', jpeg);
    saveLocalMedia(blogDir, 'cover-thumbs.jpg', Uint8Array.from([0xff, 0xd8, 0xff, 0x01, 0xd9]));
    const record = createJournalRecord({
      title: 'City',
      blogId: MEANINGFULNESS_BLOG_ID,
      now: '2026-06-01T00:00:00.000Z',
      article: validateArticle({
        postId: 'post-city',
        slug: 'city',
        title: 'City',
        publishedAt: '2026-01-01T00:00:00Z',
        description: 'A note',
        markdown: 'Hello',
        migrated: false,
        categories: [],
        tags: [],
        featuredImage: `/${MEDIA_PREFIX}/cover.jpg`,
        coverAlt: '',
        imageSources: [],
        thumbnail: `/${MEDIA_PREFIX}/cover-thumbs.jpg`,
      }),
    });
    const journal = new JournalService({
      library: libraryWith(root, [record as unknown as Record<string, unknown>]),
      credentials: credentials(),
      createStore: () => new MemoryObjectStore(),
    });
    const page = await journal.listMedia({ blogId: MEANINGFULNESS_BLOG_ID });
    expect(page.items.map((item) => item.localName)).toEqual(['cover.jpg']);
  });

  it('publishes a locally edited image and a regenerated thumbnail together', async () => {
    const fixture = await editedCover();
    const listed = await fixture.journal.listMedia({ blogId: MEANINGFULNESS_BLOG_ID });
    expect(listed.items.map((item) => item.localName)).toEqual(['cover.png']);
    expect(listed.items[0]?.syncState).toBe('modified');

    const published = await fixture.journal.publish(fixture.detail.localId, fixture.detail.revision);
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    const thumbBytes = fs.readFileSync(path.join(fixture.blogDir, 'media', 'cover-thumbs.webp'));
    const coverKey = `${MEDIA_PREFIX}/cover.png`;
    const thumbKey = `${MEDIA_PREFIX}/cover-thumbs.webp`;
    expect(published.detail.record.article.featuredImage).toBe(`/${coverKey}`);
    expect(published.detail.record.article.thumbnail).toBe(`/${thumbKey}`);
    expect(published.detail.record.article.markdown).toContain(`/${coverKey}`);
    expect(published.message).toContain('Pushed 2 linked images');
    const meta = await sharp(thumbBytes).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(480);
    expect(meta.height).toBe(320);
    const stored = (await fixture.media.list(`${MEDIA_PREFIX}/`)).objects.map((item) => item.key);
    expect(stored).toContain(coverKey);
    expect(stored).toContain(thumbKey);
    const again = await fixture.journal.listMedia({ blogId: MEANINGFULNESS_BLOG_ID });
    expect(again.items.map((item) => item.localName)).toEqual(['cover.png']);
    expect(again.items[0]?.syncState).toBe('synced');
  });

  it('pushes an edited image from the media library and points the article at the new thumbnail', async () => {
    const fixture = await editedCover();
    const pushed = await fixture.journal.pushMedia({ blogId: MEANINGFULNESS_BLOG_ID, localName: 'cover.png' });
    expect(pushed.ok).toBe(true);
    expect(pushed.items.map((item) => item.localName)).toEqual(['cover.png']);
    expect(pushed.items[0]?.syncState).toBe('synced');
    expect(pushed.message).toContain('thumbnail');
    const opened = await fixture.journal.open(fixture.detail.localId);
    const featured = String(opened?.record.article.featuredImage ?? '');
    const thumbnail = String(opened?.record.article.thumbnail ?? '');
    expect(featured).toBe(`/${MEDIA_PREFIX}/cover.png`);
    expect(thumbnail).toBe(`/${MEDIA_PREFIX}/cover-thumbs.webp`);
    expect(opened?.record.sync.state).toBe('local_draft');
    const meta = await sharp(fs.readFileSync(path.join(fixture.blogDir, 'media', 'cover-thumbs.webp'))).metadata();
    expect(meta.width).toBe(480);
    expect(meta.height).toBe(320);
    const keys = (await fixture.media.list(`${MEDIA_PREFIX}/`)).objects.map((item) => item.key);
    expect(keys).toContain(featured.slice(1));
    expect(keys).toContain(thumbnail.slice(1));
  });

  it('caches a 64 pixel square list icon and reuses it', async () => {
    const fixture = await editedCover();
    const listed = await fixture.journal.list(MEANINGFULNESS_BLOG_ID);
    const row = listed.articles.find((item) => item.slug === 'city-notes');
    expect(row?.coverUrl).toMatch(/^mmg-media:\/\/list-icon\/.+\/[a-f0-9]{64}\.webp$/);
    const sha = row?.coverUrl?.match(/([a-f0-9]{64})\.webp$/)?.[1] ?? '';
    const cache = path.join(fixture.blogDir, '.list-icons', `${sha}.webp`);
    const meta = await sharp(fs.readFileSync(cache)).metadata();
    expect(meta.width).toBe(64);
    expect(meta.height).toBe(64);
    const stamped = fs.statSync(cache).mtimeMs;
    const again = await fixture.journal.list(MEANINGFULNESS_BLOG_ID);
    expect(again.articles.find((item) => item.slug === 'city-notes')?.coverUrl).toBe(row?.coverUrl);
    expect(fs.statSync(cache).mtimeMs).toBe(stamped);
    const preview = fixture.journal.readMediaPreview(row?.coverUrl ?? '');
    expect(preview?.contentType).toBe('image/webp');
    expect(preview?.bytes.byteLength).toBe(fs.statSync(cache).size);
    expect(scanMediaLibrary(fixture.blogDir).some((file) => file.localName.endsWith('.webp') && file.localName !== 'cover-thumbs.webp')).toBe(false);
  });

  it('caches a remote featured image as a 64 pixel icon on first display', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-media-lib-'));
    tempDirs.push(root);
    const records = new Map<string, { record: Record<string, unknown>; revision: string; absolutePath: string }>();
    let revision = 1;
    let fetches = 0;
    const png = await solidImage(90, 40, { r: 20, g: 90, b: 160 }, 'png');
    const hash = 'ab'.repeat(32);
    const imageUrl = `https://example.com/${MEDIA_PREFIX}/${hash}.png`;
    const journal = new JournalService({
      library: {
        root: () => root,
        list: () => [...records.values()],
        read: (id) => records.get(id) ?? null,
        write: (absolutePath, record, expectedRevision) => {
          const id = String(record.id ?? '');
          const current = records.get(id);
          if (expectedRevision && current && current.revision !== expectedRevision) return { ok: false, message: 'stale revision' };
          const next = String(revision);
          revision += 1;
          records.set(id, { record, revision: next, absolutePath });
          return { ok: true, revision: next };
        },
        listBlogs: () => [{ record: testBlog() as unknown as Record<string, unknown>, revision: '1', absolutePath: path.join(root, 'blogs', 'meaningfulness-journal.json') }],
      },
      credentials: credentials(),
      createStore: () => new MemoryObjectStore(),
      fetchImpl: async (url) => {
        fetches += 1;
        expect(url).toBe(imageUrl);
        return {
          status: 200,
          text: async () => '',
          arrayBuffer: async () => png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength),
          headers: { get: () => 'image/png' },
        };
      },
      now: () => new Date('2026-06-01T00:00:00Z'),
    });
    const created = await journal.create({ title: 'Remote cover', slug: 'remote-cover' });
    if (!created.ok) throw new Error(created.message);
    const saved = await journal.save({
      localId: created.detail.localId,
      expectedRevision: created.detail.revision,
      title: 'Remote cover',
      editorialStatus: 'ready',
      article: { ...created.detail.record.article, featuredImage: imageUrl },
    });
    if (!saved.ok) throw new Error(saved.message);
    const listed = await journal.list(MEANINGFULNESS_BLOG_ID);
    const row = listed.articles.find((item) => item.slug === 'remote-cover');
    expect(fetches).toBe(0);
    expect(row?.coverUrl).toBe(`mmg-media://list-icon/${encodeURIComponent(MEANINGFULNESS_BLOG_ID)}/${hash}.webp`);
    const cache = path.join(root, 'blogs', 'meaningfulness-journal', '.list-icons', `${hash}.webp`);
    expect(fs.existsSync(cache)).toBe(false);
    const preview = await journal.materializeListIcon(row?.coverUrl ?? '');
    expect(fetches).toBe(1);
    expect(preview?.contentType).toBe('image/webp');
    const meta = await sharp(fs.readFileSync(cache)).metadata();
    expect(meta.width).toBe(64);
    expect(meta.height).toBe(64);
    await journal.materializeListIcon(row?.coverUrl ?? '');
    expect(fetches).toBe(1);
  });

  it('imports a local image path into the media folder', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-media-lib-'));
    tempDirs.push(root);
    const outside = path.join(root, 'outside.png');
    const png = await solidImage(64, 48, { r: 10, g: 20, b: 30 }, 'png');
    fs.writeFileSync(outside, png);
    const remotePng = await solidImage(80, 60, { r: 200, g: 10, b: 40 }, 'png');
    const bodies = new Map<string, Uint8Array>([
      [outside, png],
      ['https://example.com/folder/remote-cover.png', remotePng],
    ]);
    const media = new MemoryObjectStore();
    const journal = new JournalService({
      library: diskLibrary(root),
      credentials: credentials(),
      createStore: (_config, _secrets, bucket) => (bucket === 'journal-media' ? media : new MemoryObjectStore()),
      fetchImpl: async (url) => {
        const fromMap = bodies.get(url);
        if (fromMap) {
          return {
            status: 200,
            text: async () => '',
            arrayBuffer: async () => fromMap.buffer.slice(fromMap.byteOffset, fromMap.byteOffset + fromMap.byteLength),
            headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? 'image/png' : null },
          };
        }
        const key = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
        const object = await media.get(key);
        if (!object) {
          return { status: 404, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), headers: { get: () => null } };
        }
        const bytes = object.bytes;
        return {
          status: 200,
          text: async () => '',
          arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
          headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? object.contentType ?? 'image/png' : null },
        };
      },
    });
    const imported = await journal.importMedia({ blogId: MEANINGFULNESS_BLOG_ID, source: outside });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.item.localName).toBe('outside.png');
    expect(fs.existsSync(path.join(root, 'blogs', 'meaningfulness-journal', 'media', 'outside.png'))).toBe(true);

    const remote = await journal.importMedia({
      blogId: MEANINGFULNESS_BLOG_ID,
      source: 'https://example.com/folder/remote-cover.png',
    });
    expect(remote.ok).toBe(true);
    if (!remote.ok) return;
    expect(remote.item.localName).toBe('remote-cover.png');
  });

  it('uploads a replacement image, rebuilds its thumbnail, and pushes both together', async () => {
    const fixture = await editedCover();
    const first = await fixture.journal.pushMedia({ blogId: MEANINGFULNESS_BLOG_ID, localName: 'cover.png' });
    expect(first.ok).toBe(true);
    const replacement = await solidImage(1200, 800, { r: 20, g: 160, b: 70 }, 'png');
    const uploaded = await fixture.journal.uploadMedia({
      blogId: MEANINGFULNESS_BLOG_ID,
      fileName: 'cover.png',
      bytesBase64: Buffer.from(replacement).toString('base64'),
    });
    expect(uploaded.ok).toBe(true);
    if (!uploaded.ok) return;
    expect(uploaded.item?.localName).toBe('cover.png');
    expect(uploaded.item?.syncState).toBe('synced');
    expect(uploaded.message).toMatch(/thumbnail|Pushed/i);
    expect(fs.existsSync(path.join(fixture.blogDir, 'media', 'cover-2.png'))).toBe(false);
    const coverBytes = fs.readFileSync(path.join(fixture.blogDir, 'media', 'cover.png'));
    const thumbBytes = fs.readFileSync(path.join(fixture.blogDir, 'media', 'cover-thumbs.webp'));
    expect(createHash('sha256').update(coverBytes).digest('hex')).toBe(createHash('sha256').update(replacement).digest('hex'));
    const meta = await sharp(thumbBytes).metadata();
    expect(meta.width).toBe(480);
    expect(meta.height).toBe(320);
    const opened = await fixture.journal.open(fixture.detail.localId);
    const featured = String(opened?.record.article.featuredImage ?? '');
    const thumbnail = String(opened?.record.article.thumbnail ?? '');
    expect(featured).toBe(`/${MEDIA_PREFIX}/cover.png`);
    expect(thumbnail).toBe(`/${MEDIA_PREFIX}/cover-thumbs.webp`);
    const keys = (await fixture.media.list(`${MEDIA_PREFIX}/`)).objects.map((item) => item.key);
    expect(keys).toContain(featured.slice(1));
    expect(keys).toContain(thumbnail.slice(1));
    const listed = await fixture.journal.listMedia({ blogId: MEANINGFULNESS_BLOG_ID });
    expect(listed.items.map((item) => item.localName)).toEqual(['cover.png']);
  });
});

function diskLibrary(root: string): JournalLibraryPort {
  const record = meaningfulnessBlogRecord({
    now: '2026-11-07T00:00:00.000Z',
    endpoint: 'https://example.r2.cloudflarestorage.com',
    publicationBucket: 'publications',
    mediaBucket: 'journal-media',
    prefix: 'validation/desktop-unit',
    mediaPrefix: MEDIA_PREFIX,
    publicBaseUrl: 'https://example.com',
    siteOrigin: 'https://example.com',
  });
  return {
    root: () => root,
    list: () => [],
    read: () => null,
    write: () => ({ ok: true, revision: '1' }),
    listBlogs: () => [{ record: record as unknown as Record<string, unknown>, revision: '1', absolutePath: path.join(root, 'blogs', 'meaningfulness-journal.json') }],
  };
}

function libraryWith(root: string, records: Record<string, unknown>[]): JournalLibraryPort {
  return {
    root: () => root,
    list: () => records.map((record, index) => ({ record, revision: '1', absolutePath: path.join(root, `${index}.json`) })),
    read: () => null,
    write: () => ({ ok: true, revision: '1' }),
    listBlogs: () => [{ record: testBlog() as unknown as Record<string, unknown>, revision: '1', absolutePath: path.join(root, 'blogs', 'meaningfulness-journal.json') }],
  };
}

async function editedCover() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-media-lib-'));
  tempDirs.push(root);
  const publications = new MemoryObjectStore(() => new Date('2026-06-01T00:00:00Z'));
  const media = new MemoryObjectStore();
  await publishRevision(publications, validateArticle({
    postId: '11111111-1111-4111-8111-111111111111',
    slug: 'existing-seed',
    title: 'Existing',
    publishedAt: '2020-01-01T00:00:00Z',
    description: 'seed',
    markdown: 'seed',
    migrated: false,
    categories: [],
    tags: [],
    featuredImage: '',
    coverAlt: '',
    imageSources: [],
    author: 'Sample Author',
  }), { expectedEtag: null, allowEmptyStore: true, prefix: 'validation/desktop-unit', visibility: 'published' });
  const records = new Map<string, { record: Record<string, unknown>; revision: string; absolutePath: string }>();
  let revision = 1;
  const journal = new JournalService({
    library: {
      root: () => root,
      list: () => [...records.values()],
      read: (id) => records.get(id) ?? null,
      write: (absolutePath, record, expectedRevision) => {
        const id = String(record.id ?? '');
        const current = records.get(id);
        if (expectedRevision && current && current.revision !== expectedRevision) return { ok: false, message: 'stale revision' };
        const next = String(revision);
        revision += 1;
        records.set(id, { record, revision: next, absolutePath });
        return { ok: true, revision: next };
      },
      listBlogs: () => [{ record: testBlog() as unknown as Record<string, unknown>, revision: '1', absolutePath: path.join(root, 'blogs', 'meaningfulness-journal.json') }],
    },
    credentials: credentials(),
    createStore: (_config, _secrets, bucket) => (bucket === 'journal-media' ? media : publications),
    fetchImpl: async (url) => {
      const key = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
      const object = await media.get(key);
      if (!object) {
        return { status: 404, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), headers: { get: () => null } };
      }
      const bytes = object.bytes;
      return {
        status: 200,
        text: async () => '',
        arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? object.contentType ?? 'image/png' : null },
      };
    },
    now: () => new Date('2026-06-01T00:00:00Z'),
  });
  const blogDir = path.join(root, 'blogs', 'meaningfulness-journal');
  const full = await solidImage(1200, 800, { r: 12, g: 48, b: 140 }, 'png');
  const edited = await solidImage(1200, 800, { r: 190, g: 32, b: 32 }, 'png');
  const thumb = await solidImage(480, 320, { r: 12, g: 48, b: 140 }, 'webp');
  const savedFull = saveLocalMedia(blogDir, 'cover.png', full);
  const savedThumb = saveLocalMedia(blogDir, 'cover-thumbs.webp', thumb);
  rememberRemote(blogDir, savedFull.localName, `${MEDIA_PREFIX}/cover.png`, savedFull.sha256);
  rememberRemote(blogDir, savedThumb.localName, `${MEDIA_PREFIX}/cover-thumbs.webp`, savedThumb.sha256);
  const coverPath = path.join(blogDir, 'media', savedFull.localName);
  fs.writeFileSync(coverPath, edited);
  const stamp = new Date(Date.now() + 10_000);
  fs.utimesSync(coverPath, stamp, stamp);
  const created = await journal.create({ title: 'City notes', slug: 'city-notes' });
  if (!created.ok) throw new Error(created.message);
  const saved = await journal.save({
    localId: created.detail.localId,
    expectedRevision: created.detail.revision,
    title: 'City notes',
    editorialStatus: 'ready',
    article: {
      ...created.detail.record.article,
      description: 'A note',
      markdown: `The city ![city](/${MEDIA_PREFIX}/cover.png)`,
      featuredImage: `/${MEDIA_PREFIX}/cover.png`,
      thumbnail: `/${MEDIA_PREFIX}/cover-thumbs.webp`,
    },
  });
  if (!saved.ok) throw new Error(saved.message);
  return { journal, media, blogDir, detail: saved.detail };
}

async function solidImage(width: number, height: number, color: { r: number; g: number; b: number }, format: 'png' | 'webp') {
  const image = sharp({ create: { width, height, channels: 3, background: color } });
  const buffer = format === 'png' ? await image.png().toBuffer() : await image.webp().toBuffer();
  return new Uint8Array(buffer);
}

function testBlog() {
  return meaningfulnessBlogRecord({
    now: '2026-11-07T00:00:00.000Z',
    endpoint: 'https://example.r2.cloudflarestorage.com',
    publicationBucket: 'publications',
    mediaBucket: 'journal-media',
    prefix: 'validation/desktop-unit',
    mediaPrefix: MEDIA_PREFIX,
    publicBaseUrl: 'https://example.com',
    siteOrigin: 'https://example.com',
  });
}

function credentials(): JournalCredentialPort {
  const config = {
    ...defaultJournalConfig(),
    endpoint: 'https://example.r2.cloudflarestorage.com',
    publicationBucket: 'publications',
    mediaBucket: 'journal-media',
    prefix: 'validation/desktop-unit',
    mediaPrefix: MEDIA_PREFIX,
    publicBaseUrl: 'https://example.com',
    siteOrigin: 'https://example.com',
    writesEnabled: true,
    lastTestResult: 'ok' as const,
    configured: true,
  };
  const secrets: JournalSecrets = { accessKeyId: 'key', secretAccessKey: 'secret' };
  return {
    encryptionAvailable: () => true,
    read: () => ({ config: { ...config }, secrets }),
    write: () => undefined,
  };
}
