import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import type { ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import {
  acceptsGzip,
  cacheControlFor,
  computeEtag,
  etagMatches,
  isCompressibleContentType,
  isUncachedPhonePath,
  markPhoneSurface,
  PHONE_BOOT_AUTO_RECOVER_KEY,
  PHONE_BOOT_FAIL_FAST_MS,
  phoneBootFailFastSnippet,
  phonePageSourceReady,
  servePhonePage,
} from './phonePage.js';
import { PHONE_SHELL_CACHE_NAME, PHONE_SHELL_SW_PATH, PHONE_SHELL_SW_SOURCE } from './phoneShellSw.js';

describe('phone page bootstrap', () => {
  it('marks the phone surface and paints a boot hint before React mounts', () => {
    const html = markPhoneSurface('<!doctype html><html><head></head><body><div id="root"></div></body></html>');
    expect(html).toContain('name="mmg-surface"');
    expect(html).toContain('content="phone"');
    expect(html).toContain('id="mmg-phone-boot"');
    expect(html).toContain('Opening Business Control Centre');
    expect(html).toContain('id="mmg-phone-boot-failfast"');
    expect(html).toContain('id="mmg-phone-sw-register"');
    expect(html).not.toContain('navigator.serviceWorker.register');
    expect(html).toContain('unregister');
  });

  it('fail-fast auto-recovers leftover SW/shell cache once before the fail card', () => {
    const snippet = phoneBootFailFastSnippet();
    expect(PHONE_BOOT_FAIL_FAST_MS).toBe(12_000);
    expect(snippet).toContain(String(PHONE_BOOT_FAIL_FAST_MS));
    expect(snippet).toContain(PHONE_BOOT_AUTO_RECOVER_KEY);
    expect(snippet).toContain('sessionStorage');
    expect(snippet).toContain('getRegistrations');
    expect(snippet).toContain('unregister');
    expect(snippet).toContain('caches.delete');
    expect(snippet).toContain('clearShellCaches');
    expect(snippet).toContain('location.reload');
    expect(snippet).toContain('setTimeout');
    expect(snippet).toContain('/@vite/');
    expect(snippet).toContain('online-only');
    expect(snippet).toContain('not Tailscale being offline');
    expect(snippet).toContain('Retry');
    expect(snippet).not.toContain('This usually means Tailscale on the phone is offline');
    const html = markPhoneSurface('<!doctype html><html><head></head><body><div id="root"></div></body></html>');
    expect(html).toContain(PHONE_BOOT_AUTO_RECOVER_KEY);
    expect(html).toContain('clearShellCaches');
    expect(html).toContain('not Tailscale being offline');
  });

  it('serves HTML with private, no-cache and keeps /v1/* and /branch-preview/* no-store while hashed JS/CSS are cached', () => {
    expect(cacheControlFor('text/html; charset=utf-8')).toBe('private, no-cache');
    expect(cacheControlFor('text/html; charset=utf-8', '/index.html')).toBe('private, no-cache');
    expect(cacheControlFor('text/html; charset=utf-8', '/v1/health')).toBe('no-store');
    expect(cacheControlFor('application/json', '/v1/libraries')).toBe('no-store');
    expect(cacheControlFor('text/html; charset=utf-8', '/branch-preview/task-1/')).toBe('no-store');
    expect(cacheControlFor('text/javascript; charset=utf-8', '/branch-preview/task-1/assets/index-a1b2c3d4.js')).toBe(
      'no-store',
    );
    expect(isUncachedPhonePath('/v1')).toBe(true);
    expect(isUncachedPhonePath('/v1/health')).toBe(true);
    expect(isUncachedPhonePath('/branch-preview')).toBe(true);
    expect(isUncachedPhonePath('/branch-preview/task-1/index.html')).toBe(true);
    expect(isUncachedPhonePath('/index.html')).toBe(false);
    expect(isUncachedPhonePath('/assets/index-a1b2c3d4.js')).toBe(false);
    expect(cacheControlFor('text/javascript; charset=utf-8', 'assets/index-a1b2c3d4.js')).toBe(
      'public, max-age=86400, immutable',
    );
    expect(cacheControlFor('text/javascript; charset=utf-8', 'assets/index-DSHkmbvV.js')).toBe(
      'public, max-age=86400, immutable',
    );
    expect(cacheControlFor('text/css; charset=utf-8', 'assets/app-deadbeef.css')).toBe(
      'public, max-age=86400, immutable',
    );
    expect(cacheControlFor('text/javascript; charset=utf-8', '/assets/index-a1b2c3d4.js')).toBe(
      'public, max-age=86400, immutable',
    );
    expect(cacheControlFor('text/javascript; charset=utf-8', 'main.js')).toBe('public, max-age=300');
    expect(cacheControlFor('text/javascript', '/main.tsx')).toBe('public, max-age=300');
    expect(cacheControlFor('text/javascript; charset=utf-8', PHONE_SHELL_SW_PATH)).toBe('no-cache');
  });

  it('sends ETag + private, no-cache on phone HTML and returns 304 on matching If-None-Match', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-phone-page-'));
    try {
      fs.writeFileSync(
        path.join(tmpDir, 'index.html'),
        '<!doctype html><html><head></head><body><div id="root"></div></body></html>',
        'utf8',
      );
      const capture = () => {
        let statusCode = 0;
        let headers: Record<string, string | number> = {};
        let body: Buffer = Buffer.alloc(0);
        const res = {
          writeHead(status: number, hdrs?: Record<string, string | number>) {
            statusCode = status;
            headers = hdrs ?? {};
            return res;
          },
          end(chunk?: Buffer | string) {
            if (chunk) body = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            return res;
          },
        } as unknown as ServerResponse;
        return { res, get: () => ({ statusCode, headers, body }) };
      };

      const first = capture();
      const handled1 = await servePhonePage(
        { directory: tmpDir },
        'GET',
        new URL('http://100.64.0.1:47321/'),
        first.res,
      );
      expect(handled1).toBe(true);
      const res1 = first.get();
      expect(res1.statusCode).toBe(200);
      expect(res1.headers['cache-control']).toBe('private, no-cache');
      const etag = String(res1.headers['etag'] ?? '');
      expect(etag).toBe(computeEtag(res1.body));
      expect(etagMatches(etag, etag)).toBe(true);
      expect(etagMatches(`W/${etag}`, etag)).toBe(true);
      expect(etagMatches('"other"', etag)).toBe(false);

      const second = capture();
      const handled2 = await servePhonePage(
        { directory: tmpDir },
        'GET',
        new URL('http://100.64.0.1:47321/'),
        second.res,
        etag,
      );
      expect(handled2).toBe(true);
      const res2 = second.get();
      expect(res2.statusCode).toBe(304);
      expect(res2.headers['cache-control']).toBe('private, no-cache');
      expect(res2.headers['etag']).toBe(etag);
      expect(res2.body.length).toBe(0);

      // /v1/* is never handled by servePhonePage (handled by API with no-store).
      const apiCapture = capture();
      const handledApi = await servePhonePage(
        { directory: tmpDir },
        'GET',
        new URL('http://100.64.0.1:47321/v1/health'),
        apiCapture.res,
      );
      expect(handledApi).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('still paints the boot splash when the phone surface meta is already present', () => {
    const html = markPhoneSurface(
      '<!doctype html><html><head><meta name="mmg-surface" content="phone"></head><body><div id="root"></div></body></html>',
    );
    expect(html).toContain('id="mmg-phone-boot"');
    expect(html).toContain('Opening Business Control Centre');
    expect(html).toContain('#0b1220');
    expect(html).toContain('id="mmg-phone-boot-failfast"');
    expect(html).toContain('id="mmg-phone-sw-register"');
    expect(html).not.toContain('navigator.serviceWorker.register');
  });

  it('exposes an online-only no-op service worker that unregisters leftovers', () => {
    expect(PHONE_SHELL_CACHE_NAME).toBe('mmg-phone-shell-online-only');
    expect(PHONE_SHELL_SW_PATH).toBe('/phone-sw.js');
    expect(PHONE_SHELL_SW_SOURCE).toContain('online-only');
    expect(PHONE_SHELL_SW_SOURCE).toContain('unregister');
    expect(PHONE_SHELL_SW_SOURCE).toContain('mmg-phone-shell-');
    expect(PHONE_SHELL_SW_SOURCE).toContain('skipWaiting');
    expect(PHONE_SHELL_SW_SOURCE).not.toContain('MMG_PHONE_PRECACHE');
    expect(PHONE_SHELL_SW_SOURCE).not.toMatch(/addEventListener\('fetch'/);
  });

  it('treats empty source snapshots as not ready', () => {
    expect(phonePageSourceReady(undefined)).toBe(false);
    expect(phonePageSourceReady({})).toBe(false);
    expect(phonePageSourceReady({ directory: 'C:/missing-on-purpose' })).toBe(false);
    expect(phonePageSourceReady({ devOrigin: 'http://127.0.0.1:5173' })).toBe(true);
  });

  it('compresses compressible assets > 1 KB with gzip and preserves ETag + 304 handling', async () => {
    expect(acceptsGzip('gzip, deflate, br')).toBe(true);
    expect(acceptsGzip('GZIP')).toBe(true);
    expect(acceptsGzip('gzip;q=0')).toBe(false);
    expect(acceptsGzip('br, deflate')).toBe(false);
    expect(acceptsGzip(undefined)).toBe(false);

    expect(isCompressibleContentType('text/html; charset=utf-8')).toBe(true);
    expect(isCompressibleContentType('text/javascript; charset=utf-8')).toBe(true);
    expect(isCompressibleContentType('text/css; charset=utf-8')).toBe(true);
    expect(isCompressibleContentType('application/json; charset=utf-8')).toBe(true);
    expect(isCompressibleContentType('image/svg+xml')).toBe(true);
    expect(isCompressibleContentType('image/png')).toBe(false);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-phone-gzip-'));
    try {
      fs.writeFileSync(
        path.join(tmpDir, 'index.html'),
        '<!doctype html><html><head></head><body><div id="root"></div></body></html>',
        'utf8',
      );
      const assetsDir = path.join(tmpDir, 'assets');
      fs.mkdirSync(assetsDir, { recursive: true });
      const jsSource = `export const msg = ${JSON.stringify('Business Control Centre phone bundle '.repeat(200))};\n`;
      fs.writeFileSync(path.join(assetsDir, 'index-DSHkmbvV.js'), jsSource, 'utf8');
      fs.writeFileSync(path.join(assetsDir, 'tiny-a1b2c3d4.js'), 'console.log(1);', 'utf8');
      fs.writeFileSync(path.join(assetsDir, 'logo.png'), Buffer.alloc(2048, 0x89));

      const capture = () => {
        let statusCode = 0;
        let headers: Record<string, string | number> = {};
        let body: Buffer = Buffer.alloc(0);
        const res = {
          writeHead(status: number, hdrs?: Record<string, string | number>) {
            statusCode = status;
            headers = hdrs ?? {};
            return res;
          },
          end(chunk?: Buffer | string) {
            if (chunk) body = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            return res;
          },
        } as unknown as ServerResponse;
        return { res, get: () => ({ statusCode, headers, body }) };
      };

      // Large JS with Accept-Encoding: gzip -> compressed, smaller, valid gunzipped body
      const gz1 = capture();
      await servePhonePage(
        { directory: tmpDir },
        'GET',
        new URL('http://100.64.0.1:47321/assets/index-DSHkmbvV.js'),
        gz1.res,
        undefined,
        'gzip, deflate, br',
      );
      const r1 = gz1.get();
      expect(r1.statusCode).toBe(200);
      expect(r1.headers['content-encoding']).toBe('gzip');
      expect(r1.headers['vary']).toBe('Accept-Encoding');
      expect(r1.headers['cache-control']).toBe('public, max-age=86400, immutable');
      expect(r1.body.length).toBeLessThan(Buffer.byteLength(jsSource));
      expect(zlib.gunzipSync(r1.body).toString('utf8')).toBe(jsSource);
      const etag = String(r1.headers['etag'] ?? '');
      expect(etag).toBe(computeEtag(Buffer.from(jsSource, 'utf8')));

      // Matching If-None-Match + Accept-Encoding: gzip -> 304 Not Modified with Vary
      const gz304 = capture();
      await servePhonePage(
        { directory: tmpDir },
        'GET',
        new URL('http://100.64.0.1:47321/assets/index-DSHkmbvV.js'),
        gz304.res,
        etag,
        'gzip, deflate, br',
      );
      const r304 = gz304.get();
      expect(r304.statusCode).toBe(304);
      expect(r304.headers['etag']).toBe(etag);
      expect(r304.headers['vary']).toBe('Accept-Encoding');
      expect(r304.body.length).toBe(0);

      // Tiny JS (<= 1 KB) -> not gzipped
      const tiny = capture();
      await servePhonePage(
        { directory: tmpDir },
        'GET',
        new URL('http://100.64.0.1:47321/assets/tiny-a1b2c3d4.js'),
        tiny.res,
        undefined,
        'gzip',
      );
      expect(tiny.get().headers['content-encoding']).toBeUndefined();
      expect(tiny.get().body.toString('utf8')).toBe('console.log(1);');

      // Binary PNG (> 1 KB) -> not gzipped
      const png = capture();
      await servePhonePage(
        { directory: tmpDir },
        'GET',
        new URL('http://100.64.0.1:47321/assets/logo.png'),
        png.res,
        undefined,
        'gzip',
      );
      expect(png.get().headers['content-encoding']).toBeUndefined();
      expect(png.get().body.length).toBe(2048);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
