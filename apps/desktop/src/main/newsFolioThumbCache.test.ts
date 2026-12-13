import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NewsFolioThumbCache, detectImageContentType } from './newsFolioThumbCache.js';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0x02, 0x03]);

const tempDirs: string[] = [];
function makeCacheDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-folio-thumb-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('NewsFolioThumbCache', () => {
  it('detects PNG content type from magic bytes even when server sends octet-stream', () => {
    expect(detectImageContentType(PNG_BYTES, 'application/octet-stream')).toBe('image/png');
    expect(detectImageContentType(new Uint8Array([1, 2, 3, 4]), 'text/html')).toBeNull();
  });

  it('caches downloaded thumbnails on disk and serves subsequent reads without network fetches', async () => {
    const dir = makeCacheDir();
    let fetchCount = 0;
    const cache = new NewsFolioThumbCache(() => dir, {
      fetchImpl: async (url) => {
        fetchCount += 1;
        return new Response(PNG_BYTES, {
          status: 200,
          headers: { 'content-type': 'image/png' },
        }) as Response & { url: string };
      },
    });

    const first = await cache.resolveForArticle({
      articleId: 'art-1',
      imageUrl: 'https://cdn.example.net/hero.png',
      canonicalUrl: 'https://news.example.net/story-1',
    });
    expect(first?.fromCache).toBe(false);
    expect(first?.contentType).toBe('image/png');
    expect(fetchCount).toBe(1);

    // Fresh cache instance pointing at the same disk directory simulates app restart
    const restarted = new NewsFolioThumbCache(() => dir, {
      fetchImpl: async () => {
        fetchCount += 1;
        throw new Error('Should not hit network on disk cache hit');
      },
    });
    const second = await restarted.resolveForArticle({
      articleId: 'art-1',
      imageUrl: 'https://cdn.example.net/hero.png',
      canonicalUrl: 'https://news.example.net/story-1',
    });
    expect(second?.fromCache).toBe(true);
    expect(second?.contentType).toBe('image/png');
    expect(Array.from(second?.bytes ?? [])).toEqual(Array.from(PNG_BYTES));
    expect(fetchCount).toBe(1);
  });

  it('deduplicates concurrent requests for the same thumbnail URL', async () => {
    const dir = makeCacheDir();
    let fetchCount = 0;
    const cache = new NewsFolioThumbCache(() => dir, {
      fetchImpl: async () => {
        fetchCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));
        return new Response(PNG_BYTES, { status: 200, headers: { 'content-type': 'image/png' } });
      },
    });

    const [a, b] = await Promise.all([
      cache.getOrFetchImage('https://cdn.example.net/shared.png'),
      cache.getOrFetchImage('https://cdn.example.net/shared.png'),
    ]);
    expect(a?.contentType).toBe('image/png');
    expect(b?.contentType).toBe('image/png');
    expect(fetchCount).toBe(1);
  });

  it('discovers og:image on demand, persists it via callback, and retries 403 hotlink blocks with Referer', async () => {
    const dir = makeCacheDir();
    const calls: Array<{ url: string; referer: string | null }> = [];
    const cache = new NewsFolioThumbCache(() => dir, {
      fetchImpl: async (input, init) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        calls.push({ url, referer: headers.get('referer') });
        if (url === 'https://blog.example.net/posts/copilot') {
          return new Response(
            '<html><head><meta property="og:image" content="https://img.example.net/copilot-card.png" /></head></html>',
            { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } },
          );
        }
        if (url === 'https://img.example.net/copilot-card.png') {
          if (!headers.get('referer')) {
            return new Response('Forbidden', { status: 403 });
          }
          return new Response(PNG_BYTES, { status: 200, headers: { 'content-type': 'image/png' } });
        }
        return new Response('Not found', { status: 404 });
      },
    });

    let discovered: string | undefined;
    const thumb = await cache.resolveForArticle({
      articleId: 'art-copilot',
      canonicalUrl: 'https://blog.example.net/posts/copilot',
      onImageDiscovered: (imgUrl) => {
        discovered = imgUrl;
      },
    });
    expect(thumb?.contentType).toBe('image/png');
    expect(discovered).toBe('https://img.example.net/copilot-card.png');
    expect(calls).toEqual([
      { url: 'https://blog.example.net/posts/copilot', referer: null },
      { url: 'https://img.example.net/copilot-card.png', referer: null },
      { url: 'https://img.example.net/copilot-card.png', referer: 'https://blog.example.net/' },
    ]);
  });

  it('negatively caches articles with no image so subsequent opens do not re-fetch HTML', async () => {
    const dir = makeCacheDir();
    let htmlFetches = 0;
    const cache = new NewsFolioThumbCache(() => dir, {
      fetchImpl: async () => {
        htmlFetches += 1;
        return new Response('<html><head><title>Text only</title></head><body><p>Hello</p></body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      },
    });

    const first = await cache.resolveForArticle({
      articleId: 'text-only',
      canonicalUrl: 'https://plain.example.net/post',
    });
    const second = await cache.resolveForArticle({
      articleId: 'text-only',
      canonicalUrl: 'https://plain.example.net/post',
    });
    expect(first).toBeNull();
    expect(second).toBeNull();
    expect(htmlFetches).toBe(1);
  });
});
