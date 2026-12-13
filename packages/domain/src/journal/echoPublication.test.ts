import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { sha256 } from './bytes.js';
import {
  ECHO_PUBLICATION_PREFIX,
  echoCanonicalPath,
  publishEchoRevision,
  repairEchoPublication,
  sydneyPublishDate,
} from './echoPublication.js';
import { revisionKey } from './publish.js';
import { MemoryObjectStore } from './store.js';

const PREFIX = ECHO_PUBLICATION_PREFIX;
const PUBLISHED_AT = '2026-11-07T06:25:00.000Z';

function article(overrides: Record<string, unknown> = {}) {
  const slug = String(overrides.slug ?? 'kept-signal');
  const publishedAt = String(overrides.publishedAt ?? PUBLISHED_AT);
  return {
    postId: 'post-kept',
    slug,
    canonicalPath: echoCanonicalPath(slug),
    title: 'Kept signal',
    publishedAt,
    publishDate: sydneyPublishDate(publishedAt),
    description: 'Existing broadcast',
    markdown: 'Unchanged prose.',
    migrated: false,
    wordCount: 2,
    legacyPaths: ['/broadcast/old-kept/'],
    categoryLinks: [{ name: 'Signals & Sightings', href: '/signals' }],
    thumbnail: '/stratum-echo/blog/media/kept-signal-thumbs.jpg',
    paragraphs: ['Unchanged prose.'],
    ...overrides,
  };
}

function putRevision(store: MemoryObjectStore, body: Record<string, unknown>) {
  const bytes = new TextEncoder().encode(JSON.stringify({ schemaVersion: 1, article: body }));
  const digest = sha256(bytes);
  const key = revisionKey(PREFIX, String(body.postId), digest);
  return store.put(key, bytes, { contentType: 'application/json', cacheControl: 'immutable', ifNoneMatch: '*' }).then(() => ({ key, digest, bytes }));
}

describe('Echo publication contract', () => {
  it('repairs a malformed index without rewriting intact revisions', async () => {
    const store = new MemoryObjectStore();
    const kept = article();
    const broken = article({
      postId: 'post-test',
      slug: 'testing-mcc-publishing',
      title: 'Testing MCC publishing',
      description: 'Test desc',
      markdown: 'Hello from MCC.',
      wordCount: undefined,
      canonicalPath: undefined,
      publishDate: undefined,
      legacyPaths: undefined,
      categoryLinks: undefined,
      thumbnail: '/stratum-echo/blog/media/testing-mcc-publishing-thumbs.jpg',
      paragraphs: undefined,
    });
    delete broken.wordCount;
    delete broken.canonicalPath;
    delete broken.publishDate;
    const keptObject = await putRevision(store, kept);
    const brokenObject = await putRevision(store, broken);
    const malformed = {
      schemaVersion: 1,
      generation: 24,
      previous: { key: `${PREFIX}/manifests/old.json`, sha256: 'a'.repeat(64) },
      createdAt: PUBLISHED_AT,
      entries: [
        {
          summary: { postId: kept.postId, slug: kept.slug, title: kept.title, publishedAt: kept.publishedAt },
          key: keptObject.key,
          sha256: keptObject.digest,
          visibility: 'published',
        },
        {
          summary: { postId: broken.postId, slug: broken.slug, title: broken.title, publishedAt: broken.publishedAt },
          key: brokenObject.key,
          sha256: brokenObject.digest,
          visibility: 'published',
        },
      ],
      search: { key: `${PREFIX}/search/${'b'.repeat(64)}.json`, sha256: 'b'.repeat(64) },
    };
    const manifestBytes = new TextEncoder().encode(JSON.stringify(malformed));
    const head = await store.put(`${PREFIX}/index.json`, manifestBytes, { contentType: 'application/json', cacheControl: 'no-store' });
    const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'echo-repair-'));
    const repaired = await repairEchoPublication(store, { prefix: PREFIX, backupDir });
    expect(repaired.ok).toBe(true);
    if (!repaired.ok) return;
    expect(repaired.generation).toBe(25);
    expect(repaired.rewritten).toBe(1);
    expect(fs.existsSync(repaired.backupPath)).toBe(true);
    const committed = await store.get(`${PREFIX}/index.json`);
    const manifest = JSON.parse(new TextDecoder().decode(committed!.bytes));
    expect(manifest.previous).toBe(`${PREFIX}/manifests/${sha256(manifestBytes)}.json`);
    expect(typeof manifest.previous).toBe('string');
    expect(manifest.mediaAliases).toEqual({});
    expect(manifest.entries).toHaveLength(2);
    const keptEntry = manifest.entries.find((entry: { summary: { postId: string } }) => entry.summary.postId === kept.postId);
    expect(keptEntry.key).toBe(keptObject.key);
    expect(keptEntry.summary.canonicalPath).toBe(kept.canonicalPath);
    expect(keptEntry.summary.legacyPaths).toEqual(kept.legacyPaths);
    expect(keptEntry.summary.categoryLinks).toEqual(kept.categoryLinks);
    expect(keptEntry.summary.thumbnail).toBe(kept.thumbnail);
    expect(keptEntry.summary.markdown).toBeUndefined();
    const testEntry = manifest.entries.find((entry: { summary: { slug: string } }) => entry.summary.slug === 'testing-mcc-publishing');
    expect(testEntry.summary.canonicalPath).toBe('/broadcast/testing-mcc-publishing/');
    expect(testEntry.summary.publishDate).toBe(sydneyPublishDate(PUBLISHED_AT));
    expect(testEntry.key).not.toBe(brokenObject.key);
    const archived = await store.get(manifest.previous);
    expect(new TextDecoder().decode(archived!.bytes)).toBe(new TextDecoder().decode(manifestBytes));
    expect(committed!.etag).not.toBe(head.etag);

    const edited = article({
      ...kept,
      title: 'Kept signal revised',
      markdown: 'Changed prose.',
      paragraphs: ['Unchanged prose.'],
    });
    const published = await publishEchoRevision(store, edited as never, { expectedEtag: committed!.etag, prefix: PREFIX });
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    expect(published.generation).toBe(26);
    const next = JSON.parse(new TextDecoder().decode((await store.get(`${PREFIX}/index.json`))!.bytes));
    expect(typeof next.previous).toBe('string');
    const revised = next.entries.find((entry: { summary: { postId: string } }) => entry.summary.postId === kept.postId);
    expect(revised.summary.canonicalPath).toBe(kept.canonicalPath);
    expect(revised.summary.legacyPaths).toEqual(kept.legacyPaths);
    expect(revised.summary.paragraphs).toBeUndefined();
    expect(revised.summary.publishDate).toBe(kept.publishDate);
  });
});
