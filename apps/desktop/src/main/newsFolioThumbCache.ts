import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  assertSafeRedirectChain,
  assertSafeRemoteUrl,
} from '@mmg/domain/newsIntelligence';
import { extractOgImageFromHtml, needsFolioHeroImageDiscovery } from '@mmg/domain/newsFolio';

export const FOLIO_BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const PERMANENT_MISS_TTL_MS = 24 * 60 * 60 * 1000;
const TRANSIENT_MISS_TTL_MS = 15 * 60 * 1000;
const MAX_CONCURRENT_FETCHES = 6;
const IMAGE_FETCH_TIMEOUT_MS = 10_000;
const HTML_FETCH_TIMEOUT_MS = 6_000;

export type CachedThumbnail = {
  bytes: Uint8Array;
  contentType: string;
  imageUrl: string;
  fromCache: boolean;
};

type CachedImageMeta = {
  contentType: string;
  imageUrl: string;
  cachedAt: string;
  bytes: number;
};

type NegativeCacheEntry = {
  checkedAt: number;
  ttlMs: number;
  reason: string;
};

type FetchLike = typeof fetch;

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function detectImageContentType(bytes: Uint8Array, headerType?: string | null): string | null {
  const cleanHeader = (headerType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (cleanHeader.startsWith('image/') && cleanHeader !== 'image/x-icon') {
    return cleanHeader;
  }
  if (bytes.length >= 4) {
    // PNG
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    // JPEG
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    // GIF
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
    // WebP (RIFF....WEBP)
    if (
      bytes.length >= 12
      && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
      && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
    // AVIF / HEIF (....ftypavif / ....ftypavis)
    if (
      bytes.length >= 12
      && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70
      && bytes[8] === 0x61 && bytes[9] === 0x76 && bytes[10] === 0x69
    ) {
      return 'image/avif';
    }
  }
  // SVG text check
  if (bytes.length >= 16) {
    const head = Buffer.from(bytes.subarray(0, 256)).toString('utf8').trimStart();
    if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
      return 'image/svg+xml';
    }
  }
  return null;
}

class ConcurrencyGate {
  private active = 0;
  private queue: Array<() => void> = [];

  constructor(private readonly maxConcurrent: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

async function atomicWriteBuffer(filePath: string, data: Uint8Array | string): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  await fs.writeFile(tmp, data);
  try {
    await fs.rename(tmp, filePath);
  } catch (error) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw error;
  }
}

export class NewsFolioThumbCache {
  private readonly gate = new ConcurrencyGate(MAX_CONCURRENT_FETCHES);
  private readonly inFlightImages = new Map<string, Promise<CachedThumbnail | null>>();
  private readonly inFlightArticles = new Map<string, Promise<CachedThumbnail | null>>();
  private readonly fetchFn: FetchLike;
  private readonly nowFn: () => number;

  constructor(
    private readonly getCacheDir: () => string,
    options?: { fetchImpl?: FetchLike; now?: () => number },
  ) {
    this.fetchFn = options?.fetchImpl ?? globalThis.fetch;
    this.nowFn = options?.now ?? (() => Date.now());
  }

  private imagePaths(imageUrl: string): { binPath: string; metaPath: string } {
    const dir = this.getCacheDir();
    const key = sha256(imageUrl);
    return {
      binPath: path.join(dir, `img-${key}.bin`),
      metaPath: path.join(dir, `img-${key}.json`),
    };
  }

  private missPath(articleKey: string): string {
    return path.join(this.getCacheDir(), `miss-${sha256(articleKey)}.json`);
  }

  async readCachedImage(imageUrl: string): Promise<CachedThumbnail | null> {
    const { binPath, metaPath } = this.imagePaths(imageUrl);
    try {
      const [metaRaw, bytes] = await Promise.all([
        fs.readFile(metaPath, 'utf8'),
        fs.readFile(binPath),
      ]);
      const meta = JSON.parse(metaRaw) as Partial<CachedImageMeta>;
      if (!meta.contentType || bytes.length === 0) return null;
      return {
        bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
        contentType: meta.contentType,
        imageUrl: meta.imageUrl || imageUrl,
        fromCache: true,
      };
    } catch {
      return null;
    }
  }

  private async isNegativelyCached(articleKey: string): Promise<boolean> {
    try {
      const raw = await fs.readFile(this.missPath(articleKey), 'utf8');
      const entry = JSON.parse(raw) as Partial<NegativeCacheEntry>;
      if (typeof entry.checkedAt !== 'number' || typeof entry.ttlMs !== 'number') return false;
      return this.nowFn() - entry.checkedAt < entry.ttlMs;
    } catch {
      return false;
    }
  }

  private async writeNegativeCache(articleKey: string, reason: string, permanent: boolean): Promise<void> {
    const entry: NegativeCacheEntry = {
      checkedAt: this.nowFn(),
      ttlMs: permanent ? PERMANENT_MISS_TTL_MS : TRANSIENT_MISS_TTL_MS,
      reason,
    };
    try {
      await atomicWriteBuffer(this.missPath(articleKey), JSON.stringify(entry));
    } catch {
      /* ignore cache write errors */
    }
  }

  async clearNegativeCache(articleKey: string): Promise<void> {
    await fs.rm(this.missPath(articleKey), { force: true }).catch(() => {});
  }

  private async fetchImageBytes(
    imageUrl: string,
    refererOrigin?: string,
  ): Promise<{ bytes: Uint8Array; contentType: string } | { status?: number; failed: true }> {
    const safe = assertSafeRemoteUrl(imageUrl);
    if (!safe.ok) return { failed: true };

    const attempt = async (withReferer: boolean) => {
      const headers: Record<string, string> = {
        'User-Agent': FOLIO_BROWSER_UA,
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      };
      if (withReferer && refererOrigin) {
        headers.Referer = `${refererOrigin}/`;
      }
      return this.fetchFn(safe.url.toString(), {
        headers,
        redirect: 'follow',
        signal: AbortSignal.timeout(IMAGE_FETCH_TIMEOUT_MS),
      });
    };

    try {
      let response = await attempt(false);
      if ((response.status === 401 || response.status === 403) && refererOrigin) {
        response = await attempt(true);
      }
      const redirect = assertSafeRedirectChain(response.url || safe.url.toString());
      if (!redirect.ok) return { failed: true };
      if (!response.ok) return { status: response.status, failed: true };
      const declaredLen = Number(response.headers.get('content-length') ?? 0);
      if (Number.isFinite(declaredLen) && declaredLen > MAX_IMAGE_BYTES) return { failed: true };
      const buf = new Uint8Array(await response.arrayBuffer());
      if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES) return { failed: true };
      const contentType = detectImageContentType(buf, response.headers.get('content-type'));
      if (!contentType) return { failed: true };
      return { bytes: buf, contentType };
    } catch {
      return { failed: true };
    }
  }

  private async discoverOgImage(canonicalUrl: string): Promise<string | undefined> {
    const safe = assertSafeRemoteUrl(canonicalUrl);
    if (!safe.ok) return undefined;
    try {
      const response = await this.fetchFn(safe.url.toString(), {
        headers: {
          'User-Agent': FOLIO_BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(HTML_FETCH_TIMEOUT_MS),
      });
      const finalUrl = response.url || safe.url.toString();
      const redirect = assertSafeRedirectChain(finalUrl);
      if (!redirect.ok || !response.ok) return undefined;
      const ct = (response.headers.get('content-type') ?? '').toLowerCase();
      if (ct && !ct.includes('html') && !ct.includes('xml')) return undefined;
      const html = await response.text();
      return extractOgImageFromHtml(html, finalUrl);
    } catch {
      return undefined;
    }
  }

  /** Ensure a known remote image URL is cached on disk and return its bytes. */
  async getOrFetchImage(imageUrl: string, refererUrl?: string): Promise<CachedThumbnail | null> {
    const cached = await this.readCachedImage(imageUrl);
    if (cached) return cached;

    const existing = this.inFlightImages.get(imageUrl);
    if (existing) return existing;

    let refererOrigin: string | undefined;
    if (refererUrl) {
      try {
        refererOrigin = new URL(refererUrl).origin;
      } catch {
        refererOrigin = undefined;
      }
    }

    const promise = this.gate
      .run(async (): Promise<CachedThumbnail | null> => {
        const recheck = await this.readCachedImage(imageUrl);
        if (recheck) return recheck;
        const fetched = await this.fetchImageBytes(imageUrl, refererOrigin);
        if ('failed' in fetched) return null;
        const { binPath, metaPath } = this.imagePaths(imageUrl);
        const meta: CachedImageMeta = {
          contentType: fetched.contentType,
          imageUrl,
          cachedAt: new Date(this.nowFn()).toISOString(),
          bytes: fetched.bytes.length,
        };
        try {
          await atomicWriteBuffer(binPath, fetched.bytes);
          await atomicWriteBuffer(metaPath, JSON.stringify(meta));
        } catch {
          /* still return bytes even if cache write fails */
        }
        return {
          bytes: fetched.bytes,
          contentType: fetched.contentType,
          imageUrl,
          fromCache: false,
        };
      })
      .finally(() => {
        this.inFlightImages.delete(imageUrl);
      });

    this.inFlightImages.set(imageUrl, promise);
    return promise;
  }

  /**
   * Resolve a thumbnail for an article:
   * 1. Serve immediately from disk cache if `article.imageUrl` is cached (and not a stuck
   *    non-rewriteable low-res card URL — those should be replaced via og:image).
   * 2. Otherwise fetch `article.imageUrl` once and cache it on disk.
   * 3. If `article.imageUrl` is missing, dead, or stuck low-res, discover `og:image` from
   *    `article.canonicalUrl`, fetch & cache it, and invoke `onImageDiscovered` so the vault
   *    Markdown stores a display-worthy URL.
   */
  async resolveForArticle(input: {
    articleId: string;
    imageUrl?: string;
    canonicalUrl?: string;
    allowNetwork?: boolean;
    onImageDiscovered?: (imageUrl: string) => void;
  }): Promise<CachedThumbnail | null> {
    const stuckLowRes = needsFolioHeroImageDiscovery(input.imageUrl);
    if (input.imageUrl && !stuckLowRes) {
      const hit = await this.readCachedImage(input.imageUrl);
      if (hit) return hit;
    }

    if (input.allowNetwork === false) return null;

    const dedupeKey = `${input.articleId}|${input.imageUrl ?? ''}|${stuckLowRes ? 'upgrade' : 'ok'}`;
    const running = this.inFlightArticles.get(dedupeKey);
    if (running) return running;

    const task = (async (): Promise<CachedThumbnail | null> => {
      if (input.imageUrl && !stuckLowRes) {
        const downloaded = await this.getOrFetchImage(input.imageUrl, input.canonicalUrl);
        if (downloaded) return downloaded;
      }

      if (!input.canonicalUrl) {
        // Last resort: still try the stuck card rather than showing nothing in the list.
        if (stuckLowRes && input.imageUrl) {
          return this.getOrFetchImage(input.imageUrl, input.canonicalUrl);
        }
        return null;
      }
      const missKey = `${input.articleId}|${input.canonicalUrl}`;
      if (await this.isNegativelyCached(missKey)) {
        if (stuckLowRes && input.imageUrl) {
          return this.getOrFetchImage(input.imageUrl, input.canonicalUrl);
        }
        return null;
      }

      const discovered = await this.gate.run(() => this.discoverOgImage(input.canonicalUrl!));
      if (!discovered) {
        await this.writeNegativeCache(missKey, 'no-image', true);
        if (stuckLowRes && input.imageUrl) {
          return this.getOrFetchImage(input.imageUrl, input.canonicalUrl);
        }
        return null;
      }

      const downloaded = await this.getOrFetchImage(discovered, input.canonicalUrl);
      if (!downloaded) {
        await this.writeNegativeCache(missKey, 'image-fetch-failed', false);
        if (stuckLowRes && input.imageUrl) {
          return this.getOrFetchImage(input.imageUrl, input.canonicalUrl);
        }
        return null;
      }

      if (discovered !== input.imageUrl) {
        try {
          input.onImageDiscovered?.(discovered);
        } catch {
          /* ignore persistence callback errors */
        }
      }
      return downloaded;
    })().finally(() => {
      this.inFlightArticles.delete(dedupeKey);
    });

    this.inFlightArticles.set(dedupeKey, task);
    return task;
  }
}
