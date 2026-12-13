import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import type { ServerResponse } from 'node:http';
import {
  branchPreviewMountPath,
  getPreviewRendererOrigin,
  isPreviewRunning,
  matchBranchPreviewRequest,
  rewriteProxiedPreviewText,
} from '../workforce/branchPreview.js';
import {
  PHONE_SHELL_SW_PATH,
  PHONE_SHELL_SW_SOURCE,
  phoneShellSwRegisterSnippet,
} from './phoneShellSw.js';

/** Where the home server reads the phone layout. A dev session proxies the renderer. A packaged app serves the built files. */
export type PhonePageSource = {
  directory?: string;
  devOrigin?: string;
};

const MAX_PAGE_BYTES = 40 * 1024 * 1024;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const UNAVAILABLE = '<!doctype html><html><head><title>Business Control Centre</title></head><body><p>The phone page is not available. Leave Business Control Centre awake on the home computer with Start server. Phone is online-only — it loads the live UI from home.</p></body></html>';

const PREVIEW_LAUNCHING = '<!doctype html><html><head><meta name="mmg-surface" content="phone"><title>Business Control Centre</title></head><body style="font-family:system-ui;padding:24px;background:#0b1220;color:#e2e8f0;min-height:100vh"><p><strong>Launching…</strong></p><p>Home is starting this branch’s UI. Stay on Verify and tap <strong>Open on this phone</strong> again when Preview shows ready — or wait a few seconds and refresh.</p></body></html>';

const PREVIEW_MISSING = '<!doctype html><html><head><meta name="mmg-surface" content="phone"><title>Business Control Centre</title></head><body style="font-family:system-ui;padding:24px;background:#0b1220;color:#e2e8f0;min-height:100vh"><p><strong>No Preview</strong></p><p>That branch preview is not running. Return to home Verify and tap <strong>Preview branch</strong>.</p><p><a href="/#/phone" style="color:#93c5fd">Back to home phone</a></p></body></html>';

const PHONE_BOOT_STYLE = `<style id="mmg-phone-boot">html,body,#root{margin:0;min-height:100%;background:#0b1220;color:#e2e8f0;font-family:system-ui,sans-serif}#root:empty{display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center}#root:empty::before{content:"Opening Business Control Centre…";font-size:14px;opacity:.75}#mmg-phone-boot-fail{display:none;max-width:28rem;margin:0 auto;padding:24px;font:14px/1.45 system-ui,sans-serif;color:#e2e8f0;background:#0b1220;min-height:100vh;box-sizing:border-box}#mmg-phone-boot-fail h1{font-size:1.05rem;margin:0 0 10px}#mmg-phone-boot-fail p{margin:0 0 10px;opacity:.9}#mmg-phone-boot-fail button{margin-top:8px;padding:10px 14px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#e2e8f0;font:inherit}</style>`;

/** sessionStorage latch so fail-fast auto-recovers at most once per browsing session. */
export const PHONE_BOOT_AUTO_RECOVER_KEY = 'mmg.phone.bootAutoRecovered';

/** How long `#root` may stay empty before auto-recover / fail card. */
export const PHONE_BOOT_FAIL_FAST_MS = 12_000;

/**
 * If React never mounts, purge leftover SW/disk caches once, then show a fail card.
 * Phone is online-only — do not blame Tailscale when home already answered.
 */
export function phoneBootFailFastSnippet(): string {
  return `<script id="mmg-phone-boot-failfast">
(function(){
  var START = Date.now();
  var LIMIT_MS = ${PHONE_BOOT_FAIL_FAST_MS};
  var RECOVER_KEY = ${JSON.stringify(PHONE_BOOT_AUTO_RECOVER_KEY)};
  function rootEmpty(){
    var root = document.getElementById('root');
    return !root || root.childElementCount === 0;
  }
  function looksStaleVite(){
    var nodes = document.querySelectorAll('script[src]');
    for (var i = 0; i < nodes.length; i++) {
      var src = nodes[i].getAttribute('src') || '';
      if (src.indexOf('/@vite/') !== -1 || src.indexOf('/@fs/') !== -1) return true;
      if (/\\/main\\.tsx($|\\?)/.test(src) || /\\/src\\/renderer\\//.test(src)) return true;
    }
    return false;
  }
  function alreadyRecovered(){
    try { return sessionStorage.getItem(RECOVER_KEY) === '1'; } catch (e) { return false; }
  }
  function markRecovered(){
    try { sessionStorage.setItem(RECOVER_KEY, '1'); } catch (e) {}
  }
  function purgeShellCaches(){
    var pending = [];
    try {
      if (window.BccPhoneShell && typeof window.BccPhoneShell.clearShellCaches === 'function') {
        window.BccPhoneShell.clearShellCaches();
      }
    } catch (e) {}
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
        pending.push(navigator.serviceWorker.getRegistrations().then(function(regs){
          return Promise.all(regs.map(function(r){ return r.unregister(); }));
        }));
      }
    } catch (e) {}
    try {
      if (window.caches && caches.keys) {
        pending.push(caches.keys().then(function(keys){
          return Promise.all(keys.map(function(k){ return caches.delete(k); }));
        }));
      }
    } catch (e) {}
    return Promise.all(pending).catch(function(){});
  }
  function reloadFresh(){
    // Brief delay so Android clearShellCaches can finish WebView.clearCache on the UI thread.
    purgeShellCaches().then(function(){
      setTimeout(function(){ location.reload(); }, 150);
    });
  }
  function autoRecoverOnce(){
    if (alreadyRecovered()) return false;
    markRecovered();
    reloadFresh();
    return true;
  }
  function showFail(){
    if (!rootEmpty()) return;
    if (document.getElementById('mmg-phone-boot-fail')) return;
    if (autoRecoverOnce()) return;
    var root = document.getElementById('root');
    if (!root) return;
    var box = document.createElement('div');
    box.id = 'mmg-phone-boot-fail';
    box.innerHTML = '<h1>Phone UI did not finish opening</h1>'
      + '<p>Home BCC answered, but the live phone UI never finished loading. Phone is online-only — this is a stuck live load (leftover shell cache or a bad entry page), not Tailscale being offline.</p>'
      + '<p>1. Tap Retry below (clears leftover shell cache and reloads from home).<br>'
      + '2. If it still hangs: menu ⋮ → Reload, or Change home address, save again, then reopen.<br>'
      + '3. Only if home is truly unreachable: confirm Tailscale is Connected and home BCC is awake with Start server.</p>';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Retry';
    btn.onclick = function(){ reloadFresh(); };
    box.appendChild(btn);
    root.style.display = 'none';
    document.body.appendChild(box);
    box.style.display = 'block';
  }
  function tick(){
    if (!rootEmpty()) return;
    if (looksStaleVite() && autoRecoverOnce()) return;
    if (Date.now() - START >= LIMIT_MS) { showFail(); return; }
    setTimeout(tick, 500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tick);
  else tick();
})();
</script>`;
}

export function markPhoneSurface(html: string): string {
  let next = html;
  if (!next.includes('name="mmg-surface"')) {
    next = next.replace('<head>', '<head><meta name="mmg-surface" content="phone">');
  }
  if (!next.includes('id="mmg-phone-boot"')) {
    next = next.replace('<head>', `<head>${PHONE_BOOT_STYLE}`);
  }
  if (!next.includes('id="mmg-phone-boot-failfast"')) {
    next = next.replace('<head>', `<head>${phoneBootFailFastSnippet()}`);
  }
  if (!next.includes('id="mmg-phone-sw-register"')) {
    next = next.replace('<head>', `<head>${phoneShellSwRegisterSnippet()}`);
  }
  return next;
}

function rendererCandidates(here: string): string[] {
  return [
    path.resolve(here, '../renderer'),
    path.resolve(here, '../../renderer'),
    path.resolve(here, '../../../renderer'),
    path.resolve(process.cwd(), 'out/renderer'),
    path.resolve(process.cwd(), 'apps/desktop/out/renderer'),
    path.resolve(process.cwd(), 'renderer'),
  ];
}

/**
 * Phone always prefers the built renderer (few hashed assets).
 * Supervisor/dev sets ELECTRON_RENDERER_URL for the desktop window, but proxying
 * Vite’s unbundled module graph to a phone over Tailscale hangs forever on
 * “Opening Business Control Centre…”. Only fall back to Vite when no build exists.
 */
export function phonePageSource(): PhonePageSource {
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const candidate of rendererCandidates(here)) {
    if (fs.existsSync(path.join(candidate, 'index.html'))) return { directory: candidate };
  }
  const devOrigin = process.env.ELECTRON_RENDERER_URL?.trim().replace(/\/+$/, '');
  if (devOrigin) return { devOrigin };
  return {};
}

/** True when the home process can serve phone HTML/JS (dev proxy or packaged renderer). */
export function phonePageSourceReady(source: PhonePageSource | undefined): boolean {
  if (!source) return false;
  if (source.devOrigin?.trim()) return true;
  if (source.directory && fs.existsSync(path.join(source.directory, 'index.html'))) return true;
  return false;
}

function safeRelative(urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const trimmed = decoded.replace(/^[/\\]+/, '');
  if (!trimmed) return 'index.html';
  if (trimmed.includes('\0') || trimmed.includes('\\') || path.isAbsolute(trimmed) || /^[a-zA-Z]:/.test(trimmed)) return null;
  const normalized = path.posix.normalize(trimmed.replace(/\\/g, '/'));
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) return null;
  return normalized;
}

/** True for Vite/rollup content-hashed bundles (`index-DSHkmbvV.js`) and dotted hashes. */
export function isHashedStaticAsset(filePath: string): boolean {
  const base = path.basename(filePath);
  if (/\.woff2?$/i.test(base)) return true;
  // Vite default: name-hash.ext (hash is 8+ URL-safe chars, not only hex).
  if (/-[A-Za-z0-9_-]{8,}\.(js|css|mjs)$/.test(base)) return true;
  // Some bundlers emit name.hash.ext with hex digests.
  if (/\.[a-f0-9]{8,}\.(js|css|mjs)$/i.test(base)) return true;
  return false;
}

/** True when a request path belongs to API or branch-preview and must never be cached. */
export function isUncachedPhonePath(filePath?: string): boolean {
  if (!filePath) return false;
  const normalized = filePath.replace(/\\/g, '/');
  return (
    normalized === '/v1' ||
    normalized.startsWith('/v1/') ||
    normalized === '/branch-preview' ||
    normalized.startsWith('/branch-preview/')
  );
}

/** Cache policy for phone static assets. HTML revalidates via ETag; hashed Vite bundles may be cached; /v1/* and /branch-preview/* stay no-store. */
export function cacheControlFor(contentType: string, filePath?: string): string {
  if (isUncachedPhonePath(filePath)) return 'no-store';
  // HTML uses private, no-cache + ETag so online stays fresh while HTTP caches and the native WebView mirror can store it.
  if (contentType.includes('text/html')) return 'private, no-cache';
  if (filePath && (filePath === PHONE_SHELL_SW_PATH || filePath.endsWith(PHONE_SHELL_SW_PATH))) {
    return 'no-cache';
  }
  if (filePath && isHashedStaticAsset(filePath)) {
    return 'public, max-age=86400, immutable';
  }
  if (contentType.includes('javascript') || contentType.includes('text/css') || contentType.includes('font/')) {
    return 'public, max-age=300';
  }
  return 'no-store';
}

export function computeEtag(body: Buffer): string {
  const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 16);
  return `"${hash}"`;
}

export function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const target = etag.replace(/^W\//i, '').trim();
  for (const part of ifNoneMatch.split(',')) {
    const candidate = part.trim();
    if (candidate === '*') return true;
    if (candidate.replace(/^W\//i, '').trim() === target) return true;
  }
  return false;
}

const GZIP_MIN_BYTES = 1024;
const MAX_GZIP_CACHE_ENTRIES = 128;
const gzipCache = new Map<string, Buffer>();

export function acceptsGzip(acceptEncoding: string | undefined): boolean {
  if (!acceptEncoding) return false;
  for (const part of acceptEncoding.split(',')) {
    const [rawEncoding, ...params] = part.trim().toLowerCase().split(';');
    if (rawEncoding?.trim() !== 'gzip') continue;
    const qParam = params.find((p) => p.trim().startsWith('q='));
    if (qParam) {
      const q = Number.parseFloat(qParam.trim().slice(2));
      if (!Number.isNaN(q) && q <= 0) return false;
    }
    return true;
  }
  return false;
}

export function isCompressibleContentType(contentType: string): boolean {
  return /text\/html|javascript|text\/css|application\/json|image\/svg\+xml/i.test(contentType);
}

function getGzippedBuffer(body: Buffer, cacheKey?: string): Buffer {
  if (cacheKey) {
    const cached = gzipCache.get(cacheKey);
    if (cached) return cached;
  }
  const compressed = zlib.gzipSync(body);
  if (cacheKey) {
    if (gzipCache.size >= MAX_GZIP_CACHE_ENTRIES) {
      const oldestKey = gzipCache.keys().next().value;
      if (oldestKey !== undefined) gzipCache.delete(oldestKey);
    }
    gzipCache.set(cacheKey, compressed);
  }
  return compressed;
}

function sendBytes(
  res: ServerResponse,
  status: number,
  body: Buffer,
  contentType: string,
  filePath?: string,
  ifNoneMatch?: string,
  acceptEncoding?: string,
  gzipCacheKey?: string,
): void {
  const cacheControl = status === 200 ? cacheControlFor(contentType, filePath) : 'no-store';
  const compressible = status === 200 && isCompressibleContentType(contentType) && body.length > GZIP_MIN_BYTES;
  const willGzip = compressible && acceptsGzip(acceptEncoding);

  if (status === 200 && cacheControl !== 'no-store') {
    const etag = computeEtag(body);
    if (etagMatches(ifNoneMatch, etag)) {
      const headers: Record<string, string | number> = {
        'cache-control': cacheControl,
        etag,
      };
      if (compressible) headers.vary = 'Accept-Encoding';
      res.writeHead(304, headers);
      res.end();
      return;
    }
    if (willGzip) {
      const payload = getGzippedBuffer(body, gzipCacheKey);
      res.writeHead(status, {
        'content-type': contentType,
        'cache-control': cacheControl,
        etag,
        'content-encoding': 'gzip',
        vary: 'Accept-Encoding',
        'content-length': payload.length,
      });
      res.end(payload);
      return;
    }
    const headers: Record<string, string | number> = {
      'content-type': contentType,
      'cache-control': cacheControl,
      etag,
      'content-length': body.length,
    };
    if (compressible) headers.vary = 'Accept-Encoding';
    res.writeHead(status, headers);
    res.end(body);
    return;
  }

  if (willGzip) {
    const payload = getGzippedBuffer(body, gzipCacheKey);
    res.writeHead(status, {
      'content-type': contentType,
      'cache-control': cacheControl,
      'content-encoding': 'gzip',
      vary: 'Accept-Encoding',
      'content-length': payload.length,
    });
    res.end(payload);
    return;
  }

  const headers: Record<string, string | number> = {
    'content-type': contentType,
    'cache-control': cacheControl,
    'content-length': body.length,
  };
  if (compressible) headers.vary = 'Accept-Encoding';
  res.writeHead(status, headers);
  res.end(body);
}

function sendHtml(
  res: ServerResponse,
  status: number,
  html: string,
  filePath?: string,
  ifNoneMatch?: string,
  acceptEncoding?: string,
): void {
  sendBytes(res, status, Buffer.from(html, 'utf8'), 'text/html; charset=utf-8', filePath, ifNoneMatch, acceptEncoding);
}

function servePhoneShellSw(res: ServerResponse, ifNoneMatch?: string, acceptEncoding?: string): void {
  sendBytes(
    res,
    200,
    Buffer.from(PHONE_SHELL_SW_SOURCE, 'utf8'),
    'text/javascript; charset=utf-8',
    PHONE_SHELL_SW_PATH,
    ifNoneMatch,
    acceptEncoding,
  );
}

function serveDirectory(
  directory: string,
  url: URL,
  res: ServerResponse,
  ifNoneMatch?: string,
  acceptEncoding?: string,
): void {
  const relative = safeRelative(url.pathname);
  const root = path.resolve(directory);
  if (!relative) {
    sendHtml(res, 404, '<!doctype html><title>Business Control Centre</title><p>That page is not on the home computer.</p>');
    return;
  }
  const full = path.resolve(root, relative);
  const fromRoot = path.relative(root, full);
  if (fromRoot.startsWith('..') || path.isAbsolute(fromRoot)) {
    sendHtml(res, 404, '<!doctype html><title>Business Control Centre</title><p>That page is not on the home computer.</p>');
    return;
  }
  let file = full;
  let stat = fs.existsSync(file) ? fs.statSync(file) : null;
  if (!stat || !stat.isFile()) {
    if (path.extname(relative)) {
      sendHtml(res, 404, '<!doctype html><title>Business Control Centre</title><p>That page is not on the home computer.</p>');
      return;
    }
    file = path.join(root, 'index.html');
    stat = fs.existsSync(file) ? fs.statSync(file) : null;
  }
  if (!stat || !stat.isFile()) {
    sendHtml(res, 503, UNAVAILABLE);
    return;
  }
  const ext = path.extname(file).toLowerCase();
  let body = fs.readFileSync(file);
  let type = TYPES[ext] ?? 'application/octet-stream';
  if (ext === '.html') {
    body = Buffer.from(markPhoneSurface(body.toString('utf8')), 'utf8');
    type = 'text/html; charset=utf-8';
  }
  const gzipCacheKey = `${file}:${stat.mtimeMs}:${stat.size}`;
  sendBytes(res, 200, body, type, file, ifNoneMatch, acceptEncoding, gzipCacheKey);
}

async function proxyDevPage(
  devOrigin: string,
  url: URL,
  res: ServerResponse,
  opts?: { upstreamPath?: string; mountPath?: string; ifNoneMatch?: string; acceptEncoding?: string },
): Promise<void> {
  const origin = devOrigin.replace(/\/+$/, '');
  const upstreamPath = opts?.upstreamPath ?? `${url.pathname}${url.search}`;
  const target = new URL(upstreamPath, `${origin}/`);
  try {
    const upstream = await fetch(target);
    const type = upstream.headers.get('content-type') ?? 'application/octet-stream';
    let body = Buffer.from(await upstream.arrayBuffer());
    if (body.length > MAX_PAGE_BYTES) {
      sendHtml(res, 502, '<!doctype html><title>Business Control Centre</title><p>The phone page from this home computer is too large to send.</p>');
      return;
    }
    if (/text\/html|javascript|text\/css|application\/json/i.test(type)) {
      let text = body.toString('utf8');
      text = opts?.mountPath
        ? rewriteProxiedPreviewText(text, origin, opts.mountPath)
        : text.split(origin).join('');
      if (type.includes('text/html')) text = markPhoneSurface(text);
      body = Buffer.from(text, 'utf8');
    }
    // Pass the request path so hashed Vite assets get immutable cache headers (same as serveDirectory),
    // and /branch-preview/* stays no-store.
    sendBytes(
      res,
      upstream.status,
      body,
      type.includes('text/html') ? 'text/html; charset=utf-8' : type,
      url.pathname,
      opts?.ifNoneMatch,
      opts?.acceptEncoding,
    );
  } catch {
    sendHtml(res, 503, opts?.mountPath ? markPhoneSurface(PREVIEW_LAUNCHING) : UNAVAILABLE);
  }
}

/** Proxies `/branch-preview/<taskId>/…` to the live worktree Vite origin for phone Verify. */
async function serveBranchPreviewPhone(url: URL, res: ServerResponse, acceptEncoding?: string): Promise<boolean> {
  const matched = matchBranchPreviewRequest(url.pathname);
  if (!matched) return false;
  const origin = getPreviewRendererOrigin(matched.taskId);
  const mount = branchPreviewMountPath(matched.taskId);
  if (!origin) {
    const body = isPreviewRunning(matched.taskId) ? PREVIEW_LAUNCHING : PREVIEW_MISSING;
    sendHtml(res, 503, markPhoneSurface(body), url.pathname);
    return true;
  }
  const upstreamPath = `${matched.restPath === '/' ? '/' : matched.restPath}${url.search}`;
  await proxyDevPage(origin, url, res, { upstreamPath, mountPath: mount, acceptEncoding });
  return true;
}

/** Serves the phone layout without a pairing token. Returns false when this request belongs to the API. */
export async function servePhonePage(
  source: PhonePageSource | undefined,
  method: string,
  url: URL,
  res: ServerResponse,
  ifNoneMatch?: string,
  acceptEncoding?: string,
): Promise<boolean> {
  if (method !== 'GET') return false;
  if (url.pathname === '/v1' || url.pathname.startsWith('/v1/')) return false;

  // Service worker is always served from the home origin (even when renderer files are missing).
  if (url.pathname === PHONE_SHELL_SW_PATH) {
    servePhoneShellSw(res, ifNoneMatch, acceptEncoding);
    return true;
  }

  // Softeng branch preview for phone — before the home (main) renderer proxy.
  if (await serveBranchPreviewPhone(url, res, acceptEncoding)) return true;

  if (!source) return false;

  // Re-resolve if the snapshot was empty (e.g. out/renderer appeared after server start).
  let resolved = source;
  if (!phonePageSourceReady(resolved)) {
    const fresh = phonePageSource();
    if (phonePageSourceReady(fresh)) resolved = fresh;
  }

  if (resolved.devOrigin) {
    await proxyDevPage(resolved.devOrigin, url, res, { ifNoneMatch, acceptEncoding });
    return true;
  }
  if (resolved.directory) {
    serveDirectory(resolved.directory, url, res, ifNoneMatch, acceptEncoding);
    return true;
  }
  sendHtml(res, 503, markPhoneSurface(UNAVAILABLE));
  return true;
}
