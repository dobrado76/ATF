import { extractReadableArticleFromHtml } from '../newsFolio/feed.js';
import type {
  WebAccessPreferredProvider,
  WebPageImageCandidate,
  WebSearchProvider,
  WebSearchResultItem,
} from './types.js';
import {
  WEB_ACCESS_DEFAULT_MAX_CHARS,
  WEB_ACCESS_DEFAULT_MAX_IMAGES,
  WEB_ACCESS_DEFAULT_MAX_RESULTS,
  WEB_ACCESS_MAX_CHARS_LIMIT,
  WEB_ACCESS_MAX_IMAGES_LIMIT,
  WEB_ACCESS_MAX_RESULTS_LIMIT,
  validatePublicWebUrl,
} from './urlGuard.js';

export function clampWebSearchMaxResults(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return WEB_ACCESS_DEFAULT_MAX_RESULTS;
  return Math.max(1, Math.min(WEB_ACCESS_MAX_RESULTS_LIMIT, Math.floor(n)));
}

export function clampWebPageMaxChars(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return WEB_ACCESS_DEFAULT_MAX_CHARS;
  return Math.max(200, Math.min(WEB_ACCESS_MAX_CHARS_LIMIT, Math.floor(n)));
}

export function clampWebPageMaxImages(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return WEB_ACCESS_DEFAULT_MAX_IMAGES;
  return Math.max(1, Math.min(WEB_ACCESS_MAX_IMAGES_LIMIT, Math.floor(n)));
}

/** Choose the effective search provider from owner preference and configured API keys. */
export function resolveWebSearchProvider(
  preferred: WebAccessPreferredProvider,
  keys: { tavilyApiKey?: string; braveApiKey?: string },
): WebSearchProvider {
  const hasTavily = Boolean(keys.tavilyApiKey?.trim());
  const hasBrave = Boolean(keys.braveApiKey?.trim());
  if (preferred === 'tavily') return 'tavily';
  if (preferred === 'brave') return 'brave';
  if (preferred === 'duckduckgo') return 'duckduckgo';
  if (hasTavily) return 'tavily';
  if (hasBrave) return 'brave';
  return 'duckduckgo';
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    });
}

function cleanInlineText(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeResultUrl(raw: string): string | null {
  const trimmed = decodeHtmlEntities(raw).trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    // Unwrap DuckDuckGo redirect links (?uddg=...)
    if (
      (parsed.hostname === 'duckduckgo.com' || parsed.hostname.endsWith('.duckduckgo.com')) &&
      parsed.pathname.startsWith('/l/')
    ) {
      const target = parsed.searchParams.get('uddg');
      if (target) candidate = target;
    }
  } catch {
    return null;
  }
  const safe = validatePublicWebUrl(candidate);
  return safe.ok ? safe.url.toString() : null;
}

/** Parse Tavily `/search` JSON response. */
export function parseTavilyResponse(
  payload: unknown,
  maxResults = WEB_ACCESS_DEFAULT_MAX_RESULTS,
): WebSearchResultItem[] {
  const cap = clampWebSearchMaxResults(maxResults);
  if (!payload || typeof payload !== 'object') return [];
  const rawResults = (payload as { results?: unknown }).results;
  if (!Array.isArray(rawResults)) return [];

  const out: WebSearchResultItem[] = [];
  const seen = new Set<string>();
  for (const item of rawResults) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const url = normalizeResultUrl(String(obj.url ?? ''));
    if (!url || seen.has(url)) continue;
    const title = cleanInlineText(String(obj.title ?? '')) || url;
    const snippet = cleanInlineText(String(obj.content ?? obj.snippet ?? '')).slice(0, 400);
    const publishedAt =
      typeof obj.published_date === 'string' && obj.published_date.trim()
        ? obj.published_date.trim()
        : typeof obj.publishedAt === 'string' && obj.publishedAt.trim()
          ? obj.publishedAt.trim()
          : undefined;
    seen.add(url);
    out.push({ title, url, snippet, ...(publishedAt ? { publishedAt } : {}) });
    if (out.length >= cap) break;
  }
  return out;
}

/** Parse Brave Search API `/res/v1/web/search` JSON response. */
export function parseBraveResponse(
  payload: unknown,
  maxResults = WEB_ACCESS_DEFAULT_MAX_RESULTS,
): WebSearchResultItem[] {
  const cap = clampWebSearchMaxResults(maxResults);
  if (!payload || typeof payload !== 'object') return [];
  const web = (payload as { web?: { results?: unknown } }).web;
  const rawResults = web && typeof web === 'object' ? web.results : undefined;
  if (!Array.isArray(rawResults)) return [];

  const out: WebSearchResultItem[] = [];
  const seen = new Set<string>();
  for (const item of rawResults) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const url = normalizeResultUrl(String(obj.url ?? ''));
    if (!url || seen.has(url)) continue;
    const title = cleanInlineText(String(obj.title ?? '')) || url;
    const snippet = cleanInlineText(String(obj.description ?? obj.snippet ?? '')).slice(0, 400);
    const publishedAt =
      typeof obj.page_age === 'string' && obj.page_age.trim()
        ? obj.page_age.trim()
        : typeof obj.age === 'string' && obj.age.trim()
          ? obj.age.trim()
          : undefined;
    seen.add(url);
    out.push({ title, url, snippet, ...(publishedAt ? { publishedAt } : {}) });
    if (out.length >= cap) break;
  }
  return out;
}

/** Parse DuckDuckGo HTML (`html.duckduckgo.com`) or Lite (`lite.duckduckgo.com`) search pages. */
export function parseDuckDuckGoHtml(
  html: string,
  maxResults = WEB_ACCESS_DEFAULT_MAX_RESULTS,
): WebSearchResultItem[] {
  const cap = clampWebSearchMaxResults(maxResults);
  if (!html) return [];

  const out: WebSearchResultItem[] = [];
  const seen = new Set<string>();

  // 1. Standard HTML endpoint: <a ... class="result__a" href="...">Title</a> + nearby result__snippet
  const htmlBlockRe = /<div\b[^>]*class=["'][^"']*\bresult\b[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = htmlBlockRe.exec(html)) && out.length < cap) {
    const block = blockMatch[1] ?? '';
    if (/\bresult--ad\b/i.test(blockMatch[0])) continue;
    const linkMatch = /<a\b[^>]*class=["'][^"']*\bresult__a\b[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i.exec(block)
      ?? /<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*\bresult__a\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!linkMatch) continue;
    const url = normalizeResultUrl(linkMatch[1] ?? '');
    if (!url || seen.has(url)) continue;
    const title = cleanInlineText(linkMatch[2] ?? '') || url;
    const snippetMatch = /class=["'][^"']*\bresult__snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|span)>/i.exec(block);
    const snippet = snippetMatch ? cleanInlineText(snippetMatch[1] ?? '').slice(0, 400) : '';
    seen.add(url);
    out.push({ title, url, snippet });
  }

  if (out.length > 0) return out;

  // 2. Fallback anchor scan for HTML endpoint where result blocks have varying nesting
  const anchorRe = /<a\b[^>]*class=["'][^"']*\b(?:result__a|result-link)\b[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>|<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*\b(?:result__a|result-link)\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
  const snippets: string[] = [];
  const snippetScanRe = /class=["'][^"']*\b(?:result__snippet|result-snippet)\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|td|div|span)>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = snippetScanRe.exec(html))) {
    snippets.push(cleanInlineText(sm[1] ?? '').slice(0, 400));
  }

  let anchorMatch: RegExpExecArray | null;
  let idx = 0;
  while ((anchorMatch = anchorRe.exec(html)) && out.length < cap) {
    const rawHref = anchorMatch[1] ?? anchorMatch[3] ?? '';
    const rawTitle = anchorMatch[2] ?? anchorMatch[4] ?? '';
    const url = normalizeResultUrl(rawHref);
    const snippet = snippets[idx] ?? '';
    idx += 1;
    if (!url || seen.has(url)) continue;
    const title = cleanInlineText(rawTitle) || url;
    seen.add(url);
    out.push({ title, url, snippet });
  }

  return out;
}

function extractHtmlTitle(html: string): string {
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (titleMatch?.[1]) {
    const cleaned = cleanInlineText(titleMatch[1]);
    if (cleaned) return cleaned;
  }
  const ogMatch =
    /<meta\b[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["'][^>]*>/i.exec(html) ??
    /<meta\b[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["'][^>]*>/i.exec(html);
  if (ogMatch?.[1]) {
    const cleaned = cleanInlineText(ogMatch[1]);
    if (cleaned) return cleaned;
  }
  const h1Match = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  if (h1Match?.[1]) {
    const cleaned = cleanInlineText(h1Match[1]);
    if (cleaned) return cleaned;
  }
  return '';
}

function htmlToFallbackPlainText(html: string): string {
  const body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] ?? html;
  const cleaned = body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|nav|header|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|section|article|main|li|tr|h[1-6]|blockquote|pre)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(cleaned)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function clampReadableText(
  rawText: string,
  maxChars = WEB_ACCESS_DEFAULT_MAX_CHARS,
): { text: string; truncated: boolean } {
  const cap = clampWebPageMaxChars(maxChars);
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (normalized.length <= cap) {
    return { text: normalized, truncated: false };
  }
  const slice = normalized.slice(0, cap);
  const lastBreak = Math.max(slice.lastIndexOf('\n\n'), slice.lastIndexOf('. '), slice.lastIndexOf(' '));
  const cut = lastBreak > cap * 0.7 ? slice.slice(0, lastBreak).trimEnd() : slice.trimEnd();
  return { text: `${cut}…`, truncated: true };
}

/**
 * Extract readable plain text and title from an HTML web page, reusing
 * `extractReadableArticleFromHtml` from News Folio when it yields substantial content
 * and falling back to chrome-stripped plain text for general pages.
 */
export function extractReadableWebPage(
  html: string,
  finalUrl: string,
  maxChars = WEB_ACCESS_DEFAULT_MAX_CHARS,
): { title: string; text: string; truncated: boolean } {
  const title = extractHtmlTitle(html) || finalUrl;
  const article = extractReadableArticleFromHtml(html, finalUrl);
  const candidate =
    article && article.content.trim().length >= 180
      ? article.content
      : htmlToFallbackPlainText(html);
  const clamped = clampReadableText(candidate, maxChars);
  return {
    title,
    text: clamped.text,
    truncated: clamped.truncated,
  };
}

const TRACKING_PIXEL_PATH_RE = /(?:^|[/._-])(?:1x1|pixel|spacer|blank|clear|beacon|track(?:ing)?|transparent)\.(?:gif|png)$/i;
const MIN_MEANINGFUL_IMAGE_DIM = 16;

function readHtmlAttr(tag: string, attrName: string): string | undefined {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
  const match = re.exec(tag);
  const raw = match?.[1] ?? match?.[2] ?? match?.[3];
  if (raw === undefined) return undefined;
  return decodeHtmlEntities(raw).trim();
}

function parsePositiveDimension(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/px$/i, '');
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return undefined;
  const n = Math.round(Number(cleaned));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function isLikelyTrackingPixel(url: string, width?: number, height?: number): boolean {
  if (width !== undefined && width > 0 && width <= MIN_MEANINGFUL_IMAGE_DIM) {
    if (height === undefined || height <= MIN_MEANINGFUL_IMAGE_DIM) return true;
  }
  if (height !== undefined && height > 0 && height <= MIN_MEANINGFUL_IMAGE_DIM) {
    if (width === undefined || width <= MIN_MEANINGFUL_IMAGE_DIM) return true;
  }
  if (width !== undefined && height !== undefined && width * height <= 256) {
    return true;
  }
  try {
    const parsed = new URL(url);
    if (TRACKING_PIXEL_PATH_RE.test(parsed.pathname)) return true;
  } catch {
    return true;
  }
  return false;
}

function resolveCandidateImageUrl(raw: string | undefined, baseUrl: string): string | null {
  if (!raw) return null;
  const trimmed = decodeHtmlEntities(raw).trim();
  if (!trimmed || /^data:/i.test(trimmed) || /^blob:/i.test(trimmed) || /^javascript:/i.test(trimmed)) {
    return null;
  }
  let resolved: string;
  try {
    resolved = new URL(trimmed, baseUrl).toString();
  } catch {
    return null;
  }
  const safe = validatePublicWebUrl(resolved);
  return safe.ok ? safe.url.toString() : null;
}

/** Pick the highest-resolution candidate URL from an HTML srcset attribute. */
export function pickBestSrcsetUrl(srcset: string, baseUrl: string): string | null {
  if (!srcset.trim()) return null;
  // Split candidates safely without breaking URLs that contain commas (e.g. CDN transform params)
  // by matching `<url> [descriptor]` segments separated by `,` followed by whitespace or end.
  const entries = srcset
    .split(/,(?=\s*(?:https?:\/\/|\/\/|\/|\.\.?\/|[a-zA-Z0-9_%-]))/)
    .map((part) => part.trim())
    .filter(Boolean);

  let bestUrl: string | null = null;
  let bestScore = -1;

  for (const entry of entries) {
    const tokens = entry.split(/\s+/).filter(Boolean);
    const rawUrl = tokens[0];
    const descriptor = tokens[1] ?? '';
    const resolved = resolveCandidateImageUrl(rawUrl, baseUrl);
    if (!resolved) continue;

    let score = 1;
    const widthMatch = /^(\d+)w$/i.exec(descriptor);
    const densityMatch = /^(\d+(?:\.\d+)?)x$/i.exec(descriptor);
    if (widthMatch) {
      score = Number(widthMatch[1]);
    } else if (densityMatch) {
      score = Number(densityMatch[1]) * 1000;
    }

    if (score >= bestScore) {
      bestScore = score;
      bestUrl = resolved;
    }
  }

  return bestUrl;
}

/**
 * Extract resolved, SSRF-validated public http(s) image candidates from raw HTML:
 * `meta[property="og:image"]`, `meta[name="twitter:image"]`, `<picture><source srcset>`,
 * and `<img>` (`src`, `data-src`, `srcset`), deduplicating by URL and filtering out
 * `data:` URIs and tiny tracking pixels.
 */
export function extractWebPageImagesFromHtml(
  html: string,
  baseUrl: string,
  maxImages = WEB_ACCESS_DEFAULT_MAX_IMAGES,
): WebPageImageCandidate[] {
  const cap = clampWebPageMaxImages(maxImages);
  if (!html) return [];

  const out: WebPageImageCandidate[] = [];
  const seen = new Set<string>();

  const pushCandidate = (candidate: WebPageImageCandidate) => {
    if (out.length >= cap) return;
    if (seen.has(candidate.url)) return;
    if (isLikelyTrackingPixel(candidate.url, candidate.width, candidate.height)) return;
    seen.add(candidate.url);
    out.push(candidate);
  };

  // 1. OpenGraph and Twitter meta images (high-signal hero / preview images)
  const metaTagRe = /<meta\b[^>]*>/gi;
  let metaMatch: RegExpExecArray | null;
  const twitterCandidates: string[] = [];
  while ((metaMatch = metaTagRe.exec(html))) {
    const tag = metaMatch[0];
    const prop = (readHtmlAttr(tag, 'property') ?? '').toLowerCase();
    const name = (readHtmlAttr(tag, 'name') ?? '').toLowerCase();
    const content = readHtmlAttr(tag, 'content');
    if (!content) continue;

    if (prop === 'og:image' || prop === 'og:image:secure_url' || prop === 'og:image:url' || name === 'og:image') {
      const url = resolveCandidateImageUrl(content, baseUrl);
      if (url) pushCandidate({ url, source: 'og:image' });
    } else if (
      name === 'twitter:image' ||
      name === 'twitter:image:src' ||
      prop === 'twitter:image' ||
      prop === 'twitter:image:src'
    ) {
      const url = resolveCandidateImageUrl(content, baseUrl);
      if (url) twitterCandidates.push(url);
    }
  }
  for (const url of twitterCandidates) {
    pushCandidate({ url, source: 'twitter:image' });
  }

  // 2. <picture><source srcset="..."> blocks (inherit sibling <img> alt if present)
  const pictureRe = /<picture\b[^>]*>([\s\S]*?)<\/picture>/gi;
  let picMatch: RegExpExecArray | null;
  while ((picMatch = pictureRe.exec(html)) && out.length < cap) {
    const inner = picMatch[1] ?? '';
    const imgInPic = /<img\b[^>]*>/i.exec(inner)?.[0];
    const alt = imgInPic ? readHtmlAttr(imgInPic, 'alt') : undefined;
    const width = imgInPic ? parsePositiveDimension(readHtmlAttr(imgInPic, 'width')) : undefined;
    const height = imgInPic ? parsePositiveDimension(readHtmlAttr(imgInPic, 'height')) : undefined;

    const sourceRe = /<source\b[^>]*>/gi;
    let srcMatch: RegExpExecArray | null;
    while ((srcMatch = sourceRe.exec(inner)) && out.length < cap) {
      const srcset = readHtmlAttr(srcMatch[0], 'srcset') ?? readHtmlAttr(srcMatch[0], 'data-srcset');
      if (!srcset) continue;
      const best = pickBestSrcsetUrl(srcset, baseUrl);
      if (best) {
        pushCandidate({
          url: best,
          ...(alt ? { alt: alt.slice(0, 300) } : {}),
          ...(width !== undefined ? { width } : {}),
          ...(height !== undefined ? { height } : {}),
          source: 'picture',
        });
      }
    }
  }

  // 3. <img> tags (srcset preferred for highest resolution, then src / data-src / data-original)
  const imgRe = /<img\b[^>]*>/gi;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgRe.exec(html)) && out.length < cap) {
    const tag = imgMatch[0];
    const alt = readHtmlAttr(tag, 'alt');
    const width = parsePositiveDimension(readHtmlAttr(tag, 'width'));
    const height = parsePositiveDimension(readHtmlAttr(tag, 'height'));
    const srcset = readHtmlAttr(tag, 'srcset') ?? readHtmlAttr(tag, 'data-srcset');
    const bestSrcset = srcset ? pickBestSrcsetUrl(srcset, baseUrl) : null;
    const directSrc = resolveCandidateImageUrl(
      readHtmlAttr(tag, 'src') ?? readHtmlAttr(tag, 'data-src') ?? readHtmlAttr(tag, 'data-original'),
      baseUrl,
    );

    if (bestSrcset) {
      pushCandidate({
        url: bestSrcset,
        ...(alt ? { alt: alt.slice(0, 300) } : {}),
        ...(width !== undefined ? { width } : {}),
        ...(height !== undefined ? { height } : {}),
        source: 'srcset',
      });
    } else if (directSrc) {
      pushCandidate({
        url: directSrc,
        ...(alt ? { alt: alt.slice(0, 300) } : {}),
        ...(width !== undefined ? { width } : {}),
        ...(height !== undefined ? { height } : {}),
        source: 'img',
      });
    }
  }

  return out;
}

/**
 * Strip active content from an SVG payload before saving locally:
 * removes `<script>`, `<foreignObject>`, inline `on*` event handlers, and `javascript:` URIs.
 */
export function sanitizeWebSvg(rawSvg: string): { ok: true; sanitized: string } | { ok: false; message: string } {
  const trimmed = rawSvg.trim();
  if (!/<svg\b/i.test(trimmed)) {
    return { ok: false, message: 'SVG payload does not contain a valid <svg> root element.' };
  }
  const sanitized = trimmed
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
  return { ok: true, sanitized };
}
