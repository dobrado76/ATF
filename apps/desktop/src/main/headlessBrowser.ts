import { randomUUID } from 'node:crypto';
import dns from 'node:dns';
import { BrowserWindow, session, type Session } from 'electron';
import {
  WEB_ACCESS_DEFAULT_MAX_CHARS,
  WEB_ACCESS_MAX_IMAGES_LIMIT,
  assertSafeResolvedAddresses,
  clampReadableText,
  clampWebPageMaxChars,
  isLikelyTrackingPixel,
  validatePublicWebUrl,
  type WebPageImageCandidate,
  type WebPageLink,
} from '@mmg/domain/webAccess';

export const HEADLESS_BROWSER_DEFAULT_TIMEOUT_MS = 15_000;
const HEADLESS_BROWSER_MIN_TIMEOUT_MS = 2_000;
const HEADLESS_BROWSER_MAX_TIMEOUT_MS = 30_000;
export const HEADLESS_BROWSER_DEFAULT_SETTLE_MS = 1_000;
const HEADLESS_BROWSER_MAX_SETTLE_MS = 3_000;
const HEADLESS_BROWSER_MAX_CONCURRENT = 2;
const HEADLESS_BROWSER_MAX_LINKS = 15;

const HEADLESS_BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 BusinessControlCentre/1.0';

const BLOCKED_RESOURCE_TYPES = new Set<string>([
  'media',
  'font',
  'object',
  'webSocket',
  'ping',
  'cspReport',
]);

export interface RenderPublicWebPageInput {
  url: string;
  maxChars?: number;
  timeoutMs?: number;
  waitUntilIdleMs?: number;
}

export type RenderPublicWebPageResult =
  | {
      ok: true;
      title: string;
      finalUrl: string;
      text: string;
      truncated?: boolean;
      links?: WebPageLink[];
      images?: WebPageImageCandidate[];
    }
  | {
      ok: false;
      code: string;
      message: string;
    };

class HeadlessTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HeadlessTimeoutError';
  }
}

let activeHeadlessWindows = 0;
const headlessWaitQueue: Array<() => void> = [];

async function acquireHeadlessSlot(): Promise<void> {
  if (activeHeadlessWindows < HEADLESS_BROWSER_MAX_CONCURRENT) {
    activeHeadlessWindows += 1;
    return;
  }
  await new Promise<void>((resolve) => {
    headlessWaitQueue.push(resolve);
  });
  activeHeadlessWindows += 1;
}

function releaseHeadlessSlot(): void {
  activeHeadlessWindows = Math.max(0, activeHeadlessWindows - 1);
  const next = headlessWaitQueue.shift();
  if (next) next();
}

function clampTimeoutMs(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return HEADLESS_BROWSER_DEFAULT_TIMEOUT_MS;
  }
  return Math.max(HEADLESS_BROWSER_MIN_TIMEOUT_MS, Math.min(HEADLESS_BROWSER_MAX_TIMEOUT_MS, Math.floor(value)));
}

function clampSettleMs(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return HEADLESS_BROWSER_DEFAULT_SETTLE_MS;
  }
  return Math.max(0, Math.min(HEADLESS_BROWSER_MAX_SETTLE_MS, Math.floor(value)));
}

function withDeadline<T>(promise: Promise<T>, remainingMs: number, label: string): Promise<T> {
  if (remainingMs <= 0) {
    return Promise.reject(new HeadlessTimeoutError(`${label} timed out.`));
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new HeadlessTimeoutError(`${label} timed out.`));
    }, remainingMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function delayMs(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function lookupAndValidateHost(
  hostname: string,
  cache: Map<string, boolean>,
): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  const cleanHost = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const cached = cache.get(cleanHost);
  if (cached === true) return { ok: true };
  if (cached === false) {
    return {
      ok: false,
      code: 'blocked_resolved_ip',
      message: `Access to resolved host "${cleanHost}" is blocked.`,
    };
  }

  let addresses: string[];
  try {
    const records = await dns.promises.lookup(cleanHost, { all: true, verbatim: true });
    addresses = records.map((r) => r.address);
  } catch (err) {
    cache.set(cleanHost, false);
    return {
      ok: false,
      code: 'dns_failed',
      message: `DNS lookup failed for "${cleanHost}": ${err instanceof Error ? err.message : 'unknown error'}`,
    };
  }

  const dnsCheck = assertSafeResolvedAddresses(cleanHost, addresses);
  cache.set(cleanHost, dnsCheck.ok);
  return dnsCheck;
}

const DOM_EXTRACTOR_SCRIPT = `(() => {
  const title = typeof document.title === 'string' ? document.title.trim() : '';
  const finalUrl = typeof window.location?.href === 'string' ? window.location.href : '';
  const body = document.body;
  if (!body) {
    return { title, finalUrl, text: '', links: [] };
  }
  const clone = body.cloneNode(true);
  const removeSelector = 'script, style, noscript, svg, nav, footer, aside, template, iframe, [hidden], [aria-hidden="true"]';
  clone.querySelectorAll(removeSelector).forEach((el) => el.remove());

  const links = [];
  const seenUrls = new Set();
  for (const a of clone.querySelectorAll('a[href]')) {
    if (links.length >= ${HEADLESS_BROWSER_MAX_LINKS}) break;
    const rawHref = a.getAttribute('href') || '';
    if (!rawHref || rawHref.startsWith('#') || /^javascript:/i.test(rawHref)) continue;
    let resolved = '';
    try {
      resolved = new URL(rawHref, finalUrl).toString();
    } catch {
      continue;
    }
    if (!/^https?:\\/\\//i.test(resolved) || seenUrls.has(resolved)) continue;
    const linkText = (a.innerText || a.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 140);
    if (!linkText) continue;
    seenUrls.add(resolved);
    links.push({ text: linkText, url: resolved });
  }

  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\\n'));
  const blockSelector = 'p, div, section, article, main, li, tr, h1, h2, h3, h4, h5, h6, blockquote, pre';
  clone.querySelectorAll(blockSelector).forEach((el) => {
    el.appendChild(document.createTextNode('\\n'));
  });

  const rawText = (clone.innerText || clone.textContent || '')
    .replace(/\\r\\n/g, '\\n')
    .replace(/[ \\t]+\\n/g, '\\n')
    .replace(/\\n[ \\t]+/g, '\\n')
    .replace(/[ \\t]{2,}/g, ' ')
    .replace(/\\n{3,}/g, '\\n\\n')
    .trim();

  const images = [];
  const seenImages = new Set();
  const pushImg = (rawUrl, alt, width, height, source) => {
    if (images.length >= ${WEB_ACCESS_MAX_IMAGES_LIMIT}) return;
    if (!rawUrl || /^data:/i.test(rawUrl) || /^blob:/i.test(rawUrl) || /^javascript:/i.test(rawUrl)) return;
    let resolved = '';
    try {
      resolved = new URL(rawUrl, finalUrl).toString();
    } catch {
      return;
    }
    if (!/^https?:\\/\\//i.test(resolved) || seenImages.has(resolved)) return;
    const w = typeof width === 'number' && Number.isFinite(width) && width > 0 ? Math.round(width) : undefined;
    const h = typeof height === 'number' && Number.isFinite(height) && height > 0 ? Math.round(height) : undefined;
    if ((w && w <= 16 && (!h || h <= 16)) || (h && h <= 16 && (!w || w <= 16))) return;
    seenImages.add(resolved);
    const cleanAlt = typeof alt === 'string' ? alt.replace(/\\s+/g, ' ').trim().slice(0, 300) : '';
    images.push({
      url: resolved,
      ...(cleanAlt ? { alt: cleanAlt } : {}),
      ...(w ? { width: w } : {}),
      ...(h ? { height: h } : {}),
      source,
    });
  };

  for (const meta of document.querySelectorAll('meta[property="og:image"], meta[property="og:image:secure_url"], meta[name="og:image"]')) {
    pushImg(meta.getAttribute('content') || '', '', undefined, undefined, 'og:image');
  }
  for (const meta of document.querySelectorAll('meta[name="twitter:image"], meta[name="twitter:image:src"], meta[property="twitter:image"]')) {
    pushImg(meta.getAttribute('content') || '', '', undefined, undefined, 'twitter:image');
  }
  for (const img of document.querySelectorAll('img')) {
    const src = img.currentSrc || img.getAttribute('src') || img.getAttribute('data-src') || '';
    const w = img.naturalWidth || Number(img.getAttribute('width')) || undefined;
    const h = img.naturalHeight || Number(img.getAttribute('height')) || undefined;
    pushImg(src, img.getAttribute('alt') || '', w, h, 'dom');
  }

  return { title, finalUrl, text: rawText, links, images };
})()`;

interface RawExtractedDom {
  title?: unknown;
  finalUrl?: unknown;
  text?: unknown;
  links?: unknown;
  images?: unknown;
}

/**
 * Render a public web page inside a hidden, sandboxed, ephemeral Electron BrowserWindow
 * and extract clean readable text, title, final URL, and top visible links.
 *
 * Strictly read-only: never clicks, submits forms, persists cookies/storage, or bypasses auth/paywalls.
 */
export async function renderPublicWebPage(
  input: RenderPublicWebPageInput,
): Promise<RenderPublicWebPageResult> {
  // 1. Validate URL and DNS BEFORE creating any Electron session or BrowserWindow.
  const initialCheck = validatePublicWebUrl(input.url);
  if (!initialCheck.ok) {
    return { ok: false, code: initialCheck.code, message: initialCheck.message };
  }

  const hostValidationCache = new Map<string, boolean>();
  const initialDnsCheck = await lookupAndValidateHost(initialCheck.url.hostname, hostValidationCache);
  if (!initialDnsCheck.ok) {
    return initialDnsCheck;
  }

  if (typeof BrowserWindow !== 'function' || typeof session?.fromPartition !== 'function') {
    return {
      ok: false,
      code: 'renderer_unavailable',
      message: 'Internal headless Chromium renderer is unavailable in this environment.',
    };
  }

  const maxChars = clampWebPageMaxChars(input.maxChars ?? WEB_ACCESS_DEFAULT_MAX_CHARS);
  const timeoutMs = clampTimeoutMs(input.timeoutMs);
  const requestedSettleMs = clampSettleMs(input.waitUntilIdleMs);

  await acquireHeadlessSlot();

  const deadline = Date.now() + timeoutMs;
  const partition = `temp:jarvis-browse-${randomUUID()}`;
  let ses: Session | null = null;
  let win: BrowserWindow | null = null;

  try {
    ses = session.fromPartition(partition, { cache: false });

    // Deny all browser permissions (camera, mic, geolocation, notifications, etc.).
    ses.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false);
    });
    if (typeof ses.setPermissionCheckHandler === 'function') {
      ses.setPermissionCheckHandler(() => false);
    }

    // Block all downloads.
    ses.on('will-download', (event, item) => {
      event.preventDefault();
      try {
        item.cancel();
      } catch {
        // ignore cancel error
      }
    });

    // Block non-http(s) schemes, private/loopback/link-local/metadata/Tailscale hosts, and heavy media/fonts.
    ses.webRequest.onBeforeRequest((details, callback) => {
      if (BLOCKED_RESOURCE_TYPES.has(details.resourceType)) {
        callback({ cancel: true });
        return;
      }
      const reqCheck = validatePublicWebUrl(details.url);
      if (!reqCheck.ok) {
        callback({ cancel: true });
        return;
      }
      void lookupAndValidateHost(reqCheck.url.hostname, hostValidationCache)
        .then((dnsRes) => {
          callback({ cancel: !dnsRes.ok });
        })
        .catch(() => {
          callback({ cancel: true });
        });
    });

    win = new BrowserWindow({
      show: false,
      width: 1280,
      height: 800,
      webPreferences: {
        session: ses,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        javascript: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        backgroundThrottling: false,
      },
    });

    win.webContents.setAudioMuted(true);
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    win.webContents.on('will-navigate', (event, targetUrl) => {
      if (!validatePublicWebUrl(targetUrl).ok) {
        event.preventDefault();
      }
    });
    win.webContents.on('will-redirect', (event, targetUrl) => {
      if (!validatePublicWebUrl(targetUrl).ok) {
        event.preventDefault();
      }
    });

    await withDeadline(
      win.loadURL(initialCheck.url.toString(), {
        userAgent: HEADLESS_BROWSER_USER_AGENT,
      }),
      deadline - Date.now(),
      'Page load',
    );

    // Brief settle wait for SPA hydration, capped within remaining timeout budget.
    const settleBudget = Math.max(0, deadline - Date.now() - 500);
    const settleMs = Math.min(requestedSettleMs, settleBudget);
    if (settleMs > 0) {
      await delayMs(settleMs);
    }

    if (win.isDestroyed()) {
      return { ok: false, code: 'renderer_closed', message: 'Headless renderer closed before extraction.' };
    }

    const extracted = (await withDeadline(
      win.webContents.executeJavaScript(DOM_EXTRACTOR_SCRIPT, false),
      deadline - Date.now(),
      'DOM extraction',
    )) as RawExtractedDom | null;

    const rawFinalUrl =
      typeof extracted?.finalUrl === 'string' && extracted.finalUrl.trim()
        ? extracted.finalUrl.trim()
        : win.webContents.getURL() || initialCheck.url.toString();

    const finalCheck = validatePublicWebUrl(rawFinalUrl);
    if (!finalCheck.ok) {
      return { ok: false, code: finalCheck.code, message: finalCheck.message };
    }

    const rawText = typeof extracted?.text === 'string' ? extracted.text : '';
    const clamped = clampReadableText(rawText, maxChars);
    const title =
      typeof extracted?.title === 'string' && extracted.title.trim()
        ? extracted.title.trim()
        : finalCheck.url.hostname;

    const safeLinks: WebPageLink[] = [];
    if (Array.isArray(extracted?.links)) {
      for (const item of extracted.links) {
        if (safeLinks.length >= HEADLESS_BROWSER_MAX_LINKS) break;
        if (!item || typeof item !== 'object') continue;
        const row = item as { text?: unknown; url?: unknown };
        const linkText = typeof row.text === 'string' ? row.text.trim() : '';
        const linkUrl = typeof row.url === 'string' ? row.url.trim() : '';
        if (!linkText || !linkUrl) continue;
        const linkCheck = validatePublicWebUrl(linkUrl);
        if (!linkCheck.ok) continue;
        safeLinks.push({ text: linkText, url: linkCheck.url.toString() });
      }
    }

    const safeImages: WebPageImageCandidate[] = [];
    const seenImageUrls = new Set<string>();
    if (Array.isArray(extracted?.images)) {
      for (const item of extracted.images) {
        if (safeImages.length >= WEB_ACCESS_MAX_IMAGES_LIMIT) break;
        if (!item || typeof item !== 'object') continue;
        const row = item as {
          url?: unknown;
          alt?: unknown;
          width?: unknown;
          height?: unknown;
          source?: unknown;
        };
        const rawImgUrl = typeof row.url === 'string' ? row.url.trim() : '';
        if (!rawImgUrl) continue;
        const imgCheck = validatePublicWebUrl(rawImgUrl);
        if (!imgCheck.ok) continue;
        const normalizedUrl = imgCheck.url.toString();
        if (seenImageUrls.has(normalizedUrl)) continue;
        const width = typeof row.width === 'number' && Number.isFinite(row.width) && row.width > 0 ? Math.round(row.width) : undefined;
        const height = typeof row.height === 'number' && Number.isFinite(row.height) && row.height > 0 ? Math.round(row.height) : undefined;
        if (isLikelyTrackingPixel(normalizedUrl, width, height)) continue;
        const alt = typeof row.alt === 'string' && row.alt.trim() ? row.alt.trim().slice(0, 300) : undefined;
        const source: WebPageImageCandidate['source'] =
          row.source === 'og:image' || row.source === 'twitter:image' || row.source === 'picture' || row.source === 'srcset' || row.source === 'img'
            ? row.source
            : 'dom';
        seenImageUrls.add(normalizedUrl);
        safeImages.push({
          url: normalizedUrl,
          ...(alt ? { alt } : {}),
          ...(width !== undefined ? { width } : {}),
          ...(height !== undefined ? { height } : {}),
          source,
        });
      }
    }

    return {
      ok: true,
      title,
      finalUrl: finalCheck.url.toString(),
      text: clamped.text,
      truncated: clamped.truncated,
      ...(safeLinks.length > 0 ? { links: safeLinks } : {}),
      ...(safeImages.length > 0 ? { images: safeImages } : {}),
    };
  } catch (err) {
    if (err instanceof HeadlessTimeoutError) {
      return {
        ok: false,
        code: 'timeout',
        message: `Headless render timed out after ${Math.round(timeoutMs / 1000)}s.`,
      };
    }
    const msg = err instanceof Error ? err.message : 'Headless page render failed.';
    if (/ERR_BLOCKED_BY_CLIENT/i.test(msg)) {
      return {
        ok: false,
        code: 'blocked_redirect',
        message: 'Page navigation was blocked by SSRF security guard.',
      };
    }
    return {
      ok: false,
      code: 'render_failed',
      message: msg,
    };
  } finally {
    if (ses) {
      try {
        ses.webRequest.onBeforeRequest(null);
      } catch {
        // ignore listener cleanup error
      }
    }
    if (win && !win.isDestroyed()) {
      try {
        win.destroy();
      } catch {
        // ignore destroy error
      }
    }
    if (ses) {
      try {
        await ses.clearStorageData();
      } catch {
        // ignore storage clear error
      }
      try {
        await ses.clearCache();
      } catch {
        // ignore cache clear error
      }
    }
    releaseHeadlessSlot();
  }
}
