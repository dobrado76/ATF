import dns from 'node:dns';
import {
  WEB_ACCESS_DEFAULT_MAX_CHARS,
  WEB_ACCESS_DEFAULT_MAX_IMAGES,
  WEB_ACCESS_DEFAULT_MAX_RESULTS,
  WEB_ACCESS_DEFAULT_TIMEOUT_MS,
  WEB_ACCESS_MAX_IMAGE_BYTES,
  WEB_ACCESS_MAX_REDIRECTS,
  WEB_ACCESS_MAX_RESPONSE_BYTES,
  assertSafeResolvedAddresses,
  clampReadableText,
  clampWebPageMaxChars,
  clampWebPageMaxImages,
  clampWebSearchMaxResults,
  extractReadableWebPage,
  extractWebPageImagesFromHtml,
  normalizeAllowedWebImageMimeType,
  normalizeWebAccessPreferredProvider,
  parseBraveResponse,
  parseDuckDuckGoHtml,
  parseTavilyResponse,
  resolveWebSearchProvider,
  sanitizeWebSvg,
  validatePublicWebUrl,
  type DownloadWebImageRequest,
  type DownloadWebImageResponse,
  type ExtractWebPageImagesRequest,
  type ExtractWebPageImagesResponse,
  type FetchWebPageRequest,
  type FetchWebPageResponse,
  type WebAccessConfig,
  type WebAccessPreferredProvider,
  type WebAccessSettings,
  type WebPageImageCandidate,
  type WebSearchFreshness,
  type WebSearchProvider,
  type WebSearchRequest,
  type WebSearchResponse,
} from '@mmg/domain/webAccess';
import {
  renderPublicWebPage,
  type RenderPublicWebPageInput,
  type RenderPublicWebPageResult,
} from './headlessBrowser.js';
import { mediaManagerService } from './media/mediaManagerService.js';
import { loadSettings, readWebAccessSecrets, saveSettings } from './settingsStore.js';

const WEB_ACCESS_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 BusinessControlCentre/1.0';

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const RENDER_FALLBACK_HTTP_STATUSES = new Set([403, 503]);
const RENDER_FALLBACK_MIN_READABLE_CHARS = 200;

export interface WebAccessServiceDeps {
  fetchImpl?: typeof fetch;
  lookupDns?: (hostname: string) => Promise<string[]>;
  renderPage?: (input: RenderPublicWebPageInput) => Promise<RenderPublicWebPageResult>;
  getSettings?: () => WebAccessSettings;
  getSecrets?: () => { braveApiKey: string; tavilyApiKey: string };
  saveConfigSettings?: (input: {
    enabled?: boolean;
    preferredProvider?: WebAccessPreferredProvider;
    braveApiKey?: string;
    tavilyApiKey?: string;
  }) => WebAccessSettings;
  now?: () => string;
  timeoutMs?: number;
  maxBytes?: number;
  maxImageBytes?: number;
  maxRedirects?: number;
  saveWebImage?: (input: {
    bytes: Buffer;
    mimeType: string;
    sourceUrl: string;
    pageUrl?: string;
    title?: string;
    alt?: string;
    tags?: string[];
    collectionId?: string;
    requestingEmployeeId?: string;
  }) =>
    | {
        ok: true;
        asset: {
          id: string;
          relativePath: string;
          title: string;
          mimeType: string;
          byteSize: number;
          width?: number;
          height?: number;
        };
        deduplicated: boolean;
      }
    | { ok: false; message: string };
}

async function defaultLookupDns(hostname: string): Promise<string[]> {
  const records = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  return records.map((r) => r.address);
}

function defaultSaveConfigSettings(input: {
  enabled?: boolean;
  preferredProvider?: WebAccessPreferredProvider;
  braveApiKey?: string;
  tavilyApiKey?: string;
}): WebAccessSettings {
  const current = loadSettings().webAccess;
  const saved = saveSettings({
    webAccess: {
      ...current,
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.preferredProvider !== undefined
        ? { preferredProvider: normalizeWebAccessPreferredProvider(input.preferredProvider) }
        : {}),
    },
    ...(input.braveApiKey !== undefined ? { webAccessBraveApiKey: input.braveApiKey } : {}),
    ...(input.tavilyApiKey !== undefined ? { webAccessTavilyApiKey: input.tavilyApiKey } : {}),
  });
  return saved.webAccess;
}

async function readResponseTextBounded(
  response: Response,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; code: string; message: string }> {
  const contentLengthHeader = response.headers?.get?.('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        code: 'response_too_large',
        message: `Response exceeded the ${Math.round(maxBytes / (1024 * 1024))} MB size limit.`,
      };
    }
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          try {
            await reader.cancel();
          } catch {
            // ignore cancel error
          }
          return {
            ok: false,
            code: 'response_too_large',
            message: `Response exceeded the ${Math.round(maxBytes / (1024 * 1024))} MB size limit.`,
          };
        }
        chunks.push(value);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore release error
      }
    }
    const merged = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    return { ok: true, text: merged.toString('utf8') };
  }

  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    return {
      ok: false,
      code: 'response_too_large',
      message: `Response exceeded the ${Math.round(maxBytes / (1024 * 1024))} MB size limit.`,
    };
  }
  return { ok: true, text };
}

async function readResponseBytesBounded(
  response: Response,
  maxBytes: number,
): Promise<{ ok: true; bytes: Buffer } | { ok: false; code: string; message: string }> {
  const limitMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
  const contentLengthHeader = response.headers?.get?.('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        code: 'image_too_large',
        message: `Image exceeded the ${limitMb} MB size limit.`,
      };
    }
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          try {
            await reader.cancel();
          } catch {
            // ignore cancel error
          }
          return {
            ok: false,
            code: 'image_too_large',
            message: `Image exceeded the ${limitMb} MB size limit.`,
          };
        }
        chunks.push(value);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore release error
      }
    }
    return { ok: true, bytes: Buffer.concat(chunks.map((c) => Buffer.from(c))) };
  }

  const ab = await response.arrayBuffer();
  if (ab.byteLength > maxBytes) {
    return {
      ok: false,
      code: 'image_too_large',
      message: `Image exceeded the ${limitMb} MB size limit.`,
    };
  }
  return { ok: true, bytes: Buffer.from(ab) };
}

function braveFreshnessParam(freshness?: WebSearchFreshness): string | undefined {
  switch (freshness) {
    case 'day':
      return 'pd';
    case 'week':
      return 'pw';
    case 'month':
      return 'pm';
    case 'year':
      return 'py';
    default:
      return undefined;
  }
}

function ddgFreshnessParam(freshness?: WebSearchFreshness): string | undefined {
  switch (freshness) {
    case 'day':
      return 'd';
    case 'week':
      return 'w';
    case 'month':
      return 'm';
    case 'year':
      return 'y';
    default:
      return undefined;
  }
}

export function createWebAccessService(deps: WebAccessServiceDeps = {}) {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const lookupDns = deps.lookupDns ?? defaultLookupDns;
  const renderPage = deps.renderPage ?? renderPublicWebPage;
  const getSettings = deps.getSettings ?? (() => loadSettings().webAccess);
  const getSecrets = deps.getSecrets ?? readWebAccessSecrets;
  const saveConfigSettings = deps.saveConfigSettings ?? defaultSaveConfigSettings;
  const now = deps.now ?? (() => new Date().toISOString());
  const timeoutMs = deps.timeoutMs ?? WEB_ACCESS_DEFAULT_TIMEOUT_MS;
  const maxBytes = deps.maxBytes ?? WEB_ACCESS_MAX_RESPONSE_BYTES;
  const maxImageBytes = deps.maxImageBytes ?? WEB_ACCESS_MAX_IMAGE_BYTES;
  const maxRedirects = deps.maxRedirects ?? WEB_ACCESS_MAX_REDIRECTS;
  const saveWebImage = deps.saveWebImage ?? ((input) => mediaManagerService.importWebImageBuffer(input));

  async function validateAndResolveUrl(
    rawUrl: string,
  ): Promise<{ ok: true; url: URL } | { ok: false; code: string; message: string }> {
    const urlCheck = validatePublicWebUrl(rawUrl);
    if (!urlCheck.ok) {
      return { ok: false, code: urlCheck.code, message: urlCheck.message };
    }

    const hostname = urlCheck.url.hostname.replace(/^\[|\]$/g, '');
    let addresses: string[];
    try {
      addresses = await lookupDns(hostname);
    } catch (err) {
      return {
        ok: false,
        code: 'dns_failed',
        message: `DNS lookup failed for "${hostname}": ${err instanceof Error ? err.message : 'unknown error'}`,
      };
    }

    const dnsCheck = assertSafeResolvedAddresses(hostname, addresses);
    if (!dnsCheck.ok) {
      return { ok: false, code: dnsCheck.code, message: dnsCheck.message };
    }

    return { ok: true, url: urlCheck.url };
  }

  async function safeFetch(
    rawUrl: string,
    init: {
      method?: 'GET' | 'POST';
      headers?: Record<string, string>;
      body?: string;
    } = {},
  ): Promise<
    | { ok: true; response: Response; finalUrl: string; text: string }
    | { ok: false; code: string; message: string }
  > {
    let currentUrl = rawUrl;
    let method = init.method ?? 'GET';
    let body = init.body;

    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const urlCheck = validatePublicWebUrl(currentUrl);
      if (!urlCheck.ok) {
        return { ok: false, code: urlCheck.code, message: urlCheck.message };
      }

      const hostname = urlCheck.url.hostname.replace(/^\[|\]$/g, '');
      let addresses: string[];
      try {
        addresses = await lookupDns(hostname);
      } catch (err) {
        return {
          ok: false,
          code: 'dns_failed',
          message: `DNS lookup failed for "${hostname}": ${err instanceof Error ? err.message : 'unknown error'}`,
        };
      }

      const dnsCheck = assertSafeResolvedAddresses(hostname, addresses);
      if (!dnsCheck.ok) {
        return { ok: false, code: dnsCheck.code, message: dnsCheck.message };
      }

      let response: Response;
      try {
        response = await fetchImpl(urlCheck.url.toString(), {
          method,
          headers: {
            'User-Agent': WEB_ACCESS_USER_AGENT,
            ...(init.headers ?? {}),
          },
          ...(body !== undefined && method !== 'GET' ? { body } : {}),
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network request failed.';
        const isTimeout =
          err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
        return {
          ok: false,
          code: isTimeout ? 'timeout' : 'network_error',
          message: isTimeout ? `Request timed out after ${Math.round(timeoutMs / 1000)}s.` : msg,
        };
      }

      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers?.get?.('location');
        if (!location) {
          return { ok: false, code: 'invalid_redirect', message: 'Redirect response missing Location header.' };
        }
        if (hop === maxRedirects) {
          return {
            ok: false,
            code: 'too_many_redirects',
            message: `Exceeded maximum of ${maxRedirects} redirects.`,
          };
        }
        try {
          currentUrl = new URL(location, urlCheck.url).toString();
        } catch {
          return { ok: false, code: 'invalid_redirect', message: 'Redirect target URL is invalid.' };
        }
        if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === 'POST')) {
          method = 'GET';
          body = undefined;
        }
        continue;
      }

      const bounded = await readResponseTextBounded(response, maxBytes);
      if (!bounded.ok) {
        return bounded;
      }

      return {
        ok: true,
        response,
        finalUrl: response.url || urlCheck.url.toString(),
        text: bounded.text,
      };
    }

    return {
      ok: false,
      code: 'too_many_redirects',
      message: `Exceeded maximum of ${maxRedirects} redirects.`,
    };
  }

  async function safeFetchImageBytes(
    rawUrl: string,
  ): Promise<
    | { ok: true; finalUrl: string; mimeType: string; bytes: Buffer }
    | { ok: false; code: string; message: string }
  > {
    let currentUrl = rawUrl;

    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const resolved = await validateAndResolveUrl(currentUrl);
      if (!resolved.ok) {
        return resolved;
      }

      let response: Response;
      try {
        response = await fetchImpl(resolved.url.toString(), {
          method: 'GET',
          headers: {
            'User-Agent': WEB_ACCESS_USER_AGENT,
            Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,image/svg+xml;q=0.8,*/*;q=0.1',
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network request failed.';
        const isTimeout =
          err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
        return {
          ok: false,
          code: isTimeout ? 'timeout' : 'network_error',
          message: isTimeout ? `Request timed out after ${Math.round(timeoutMs / 1000)}s.` : msg,
        };
      }

      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers?.get?.('location');
        if (!location) {
          return { ok: false, code: 'invalid_redirect', message: 'Redirect response missing Location header.' };
        }
        if (hop === maxRedirects) {
          return {
            ok: false,
            code: 'too_many_redirects',
            message: `Exceeded maximum of ${maxRedirects} redirects.`,
          };
        }
        try {
          currentUrl = new URL(location, resolved.url).toString();
        } catch {
          return { ok: false, code: 'invalid_redirect', message: 'Redirect target URL is invalid.' };
        }
        continue;
      }

      if (!response.ok) {
        return {
          ok: false,
          code: 'http_error',
          message: `Image request failed (${response.status}).`,
        };
      }

      const rawContentType = response.headers?.get?.('content-type') ?? '';
      const mimeType = normalizeAllowedWebImageMimeType(rawContentType);
      if (!mimeType) {
        return {
          ok: false,
          code: 'unsupported_content_type',
          message: `Unsupported image Content-Type "${rawContentType || 'unknown'}". Only PNG, JPEG, WebP, GIF, AVIF, and SVG images are allowed.`,
        };
      }

      const bounded = await readResponseBytesBounded(response, maxImageBytes);
      if (!bounded.ok) {
        return bounded;
      }
      if (bounded.bytes.byteLength === 0) {
        return { ok: false, code: 'empty_response', message: 'Image response was empty.' };
      }

      const finalUrl = response.url || resolved.url.toString();
      const finalCheck = validatePublicWebUrl(finalUrl);
      if (!finalCheck.ok) {
        return { ok: false, code: finalCheck.code, message: finalCheck.message };
      }

      return {
        ok: true,
        finalUrl: finalCheck.url.toString(),
        mimeType,
        bytes: bounded.bytes,
      };
    }

    return {
      ok: false,
      code: 'too_many_redirects',
      message: `Exceeded maximum of ${maxRedirects} redirects.`,
    };
  }

  function getConfig(): WebAccessConfig {
    const settings = getSettings();
    const secrets = getSecrets();
    const effectiveProvider = resolveWebSearchProvider(settings.preferredProvider, secrets);
    return {
      ...settings,
      braveApiKeyConfigured: Boolean(secrets.braveApiKey),
      tavilyApiKeyConfigured: Boolean(secrets.tavilyApiKey),
      effectiveProvider,
    };
  }

  function saveConfig(input: {
    enabled?: boolean;
    preferredProvider?: WebAccessPreferredProvider;
    braveApiKey?: string;
    tavilyApiKey?: string;
  }): { ok: true; config: WebAccessConfig } | { ok: false; message: string } {
    try {
      saveConfigSettings(input);
      return { ok: true, config: getConfig() };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Could not save Web Access settings.',
      };
    }
  }

  async function searchTavily(
    query: string,
    maxResults: number,
    freshness: WebSearchFreshness | undefined,
    apiKey: string,
  ): Promise<WebSearchResponse> {
    const payload: Record<string, unknown> = {
      api_key: apiKey,
      query,
      max_results: maxResults,
      search_depth: 'basic',
      include_answer: false,
    };
    if (freshness) payload.time_range = freshness;

    const fetched = await safeFetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!fetched.ok) return fetched;
    if (!fetched.response.ok) {
      return {
        ok: false,
        code: 'provider_error',
        message: `Tavily search failed (${fetched.response.status}).`,
      };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(fetched.text);
    } catch {
      return { ok: false, code: 'parse_error', message: 'Tavily returned invalid JSON.' };
    }
    return {
      ok: true,
      provider: 'tavily',
      query,
      results: parseTavilyResponse(parsed, maxResults),
      fetchedAt: now(),
    };
  }

  async function searchBrave(
    query: string,
    maxResults: number,
    freshness: WebSearchFreshness | undefined,
    apiKey: string,
  ): Promise<WebSearchResponse> {
    const url = new URL('https://api.search.brave.com/res/v1/web/search');
    url.searchParams.set('q', query);
    url.searchParams.set('count', String(maxResults));
    const fresh = braveFreshnessParam(freshness);
    if (fresh) url.searchParams.set('freshness', fresh);

    const fetched = await safeFetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': apiKey,
      },
    });
    if (!fetched.ok) return fetched;
    if (!fetched.response.ok) {
      return {
        ok: false,
        code: 'provider_error',
        message: `Brave Search failed (${fetched.response.status}).`,
      };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(fetched.text);
    } catch {
      return { ok: false, code: 'parse_error', message: 'Brave Search returned invalid JSON.' };
    }
    return {
      ok: true,
      provider: 'brave',
      query,
      results: parseBraveResponse(parsed, maxResults),
      fetchedAt: now(),
    };
  }

  async function searchDuckDuckGo(
    query: string,
    maxResults: number,
    freshness: WebSearchFreshness | undefined,
  ): Promise<WebSearchResponse> {
    const fresh = ddgFreshnessParam(freshness);
    const endpoints = [
      'https://html.duckduckgo.com/html/',
      'https://lite.duckduckgo.com/lite/',
    ];

    let lastError: { code: string; message: string } | null = null;
    for (const base of endpoints) {
      const url = new URL(base);
      url.searchParams.set('q', query);
      if (fresh) url.searchParams.set('df', fresh);

      const fetched = await safeFetch(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      if (!fetched.ok) {
        lastError = { code: fetched.code, message: fetched.message };
        continue;
      }
      if (!fetched.response.ok) {
        lastError = {
          code: 'provider_error',
          message: `DuckDuckGo search failed (${fetched.response.status}).`,
        };
        continue;
      }
      const results = parseDuckDuckGoHtml(fetched.text, maxResults);
      if (results.length > 0 || base === endpoints[endpoints.length - 1]) {
        return {
          ok: true,
          provider: 'duckduckgo',
          query,
          results,
          fetchedAt: now(),
        };
      }
    }

    return {
      ok: false,
      code: lastError?.code ?? 'provider_error',
      message: lastError?.message ?? 'DuckDuckGo search failed.',
    };
  }

  async function searchWeb(input: WebSearchRequest): Promise<WebSearchResponse> {
    const settings = getSettings();
    if (!settings.enabled) {
      return {
        ok: false,
        code: 'disabled',
        message: 'Live Web Access is disabled in Settings → Integrations → Live Web Access.',
      };
    }

    const query = String(input.query ?? '').trim();
    if (!query) {
      return { ok: false, code: 'invalid_query', message: 'searchWeb requires a non-empty query.' };
    }

    const maxResults = clampWebSearchMaxResults(input.maxResults ?? WEB_ACCESS_DEFAULT_MAX_RESULTS);
    const freshness = input.freshness;
    const secrets = getSecrets();
    const provider: WebSearchProvider = resolveWebSearchProvider(settings.preferredProvider, secrets);

    if (provider === 'tavily') {
      if (!secrets.tavilyApiKey.trim()) {
        return {
          ok: false,
          code: 'missing_api_key',
          message: 'Tavily is selected as the search provider, but no Tavily API key is configured in Settings.',
        };
      }
      return searchTavily(query, maxResults, freshness, secrets.tavilyApiKey.trim());
    }

    if (provider === 'brave') {
      if (!secrets.braveApiKey.trim()) {
        return {
          ok: false,
          code: 'missing_api_key',
          message: 'Brave Search is selected as the search provider, but no Brave Search API key is configured in Settings.',
        };
      }
      return searchBrave(query, maxResults, freshness, secrets.braveApiKey.trim());
    }

    return searchDuckDuckGo(query, maxResults, freshness);
  }

  async function renderViaHeadlessBrowser(
    requestedUrl: string,
    targetUrl: string,
    maxChars: number,
  ): Promise<FetchWebPageResponse> {
    const resolved = await validateAndResolveUrl(targetUrl);
    if (!resolved.ok) {
      return { ok: false, code: resolved.code, message: resolved.message };
    }

    const rendered = await renderPage({
      url: resolved.url.toString(),
      maxChars,
    });
    if (!rendered.ok) {
      return { ok: false, code: rendered.code, message: rendered.message };
    }

    const finalCheck = validatePublicWebUrl(rendered.finalUrl || resolved.url.toString());
    if (!finalCheck.ok) {
      return { ok: false, code: finalCheck.code, message: finalCheck.message };
    }

    const clamped = clampReadableText(rendered.text, maxChars);
    const renderedImages = (rendered.images ?? [])
      .slice(0, 8)
      .map((img) => ({ url: img.url, ...(img.alt ? { alt: img.alt } : {}) }));
    return {
      ok: true,
      url: requestedUrl,
      finalUrl: finalCheck.url.toString(),
      title: rendered.title?.trim() || finalCheck.url.hostname,
      text: clamped.text,
      truncated: rendered.truncated ?? clamped.truncated,
      rendered: true,
      ...(rendered.links && rendered.links.length > 0 ? { links: rendered.links } : {}),
      ...(renderedImages.length > 0 ? { images: renderedImages } : {}),
      fetchedAt: now(),
    };
  }

  async function fetchWebPage(input: FetchWebPageRequest): Promise<FetchWebPageResponse> {
    const settings = getSettings();
    if (!settings.enabled) {
      return {
        ok: false,
        code: 'disabled',
        message: 'Live Web Access is disabled in Settings → Integrations → Live Web Access.',
      };
    }

    const rawUrl = String(input.url ?? '').trim();
    const initialCheck = validatePublicWebUrl(rawUrl);
    if (!initialCheck.ok) {
      return { ok: false, code: initialCheck.code, message: initialCheck.message };
    }

    const maxChars = clampWebPageMaxChars(input.maxChars ?? WEB_ACCESS_DEFAULT_MAX_CHARS);
    const requestedUrl = initialCheck.url.toString();

    if (input.render === true) {
      return renderViaHeadlessBrowser(requestedUrl, requestedUrl, maxChars);
    }

    const fetched = await safeFetch(requestedUrl, {
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml,text/plain,text/markdown,application/json;q=0.9,*/*;q=0.5',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!fetched.ok) return fetched;
    if (!fetched.response.ok) {
      if (RENDER_FALLBACK_HTTP_STATUSES.has(fetched.response.status)) {
        const fallback = await renderViaHeadlessBrowser(requestedUrl, requestedUrl, maxChars);
        if (fallback.ok) return fallback;
      }
      return {
        ok: false,
        code: 'http_error',
        message: `Web page request failed (${fetched.response.status}).`,
      };
    }

    const finalCheck = validatePublicWebUrl(fetched.finalUrl);
    if (!finalCheck.ok) {
      return { ok: false, code: finalCheck.code, message: finalCheck.message };
    }

    const contentType = (fetched.response.headers?.get?.('content-type') ?? '').toLowerCase();
    const isHtml = !contentType || contentType.includes('html') || contentType.includes('xml');
    const isText =
      contentType.includes('text/plain') ||
      contentType.includes('text/markdown') ||
      contentType.includes('application/json');

    if (!isHtml && !isText) {
      return {
        ok: false,
        code: 'unsupported_content_type',
        message: `Unsupported content type "${contentType}". Only HTML and plain-text pages can be read.`,
      };
    }

    if (isHtml) {
      const extracted = extractReadableWebPage(fetched.text, finalCheck.url.toString(), maxChars);
      const isThinJsShell =
        extracted.text.trim().length < RENDER_FALLBACK_MIN_READABLE_CHARS &&
        (/<script\b/i.test(fetched.text) || fetched.text.trim().length === 0);

      if (isThinJsShell) {
        const fallback = await renderViaHeadlessBrowser(
          requestedUrl,
          finalCheck.url.toString(),
          maxChars,
        );
        if (fallback.ok && fallback.text.trim().length > extracted.text.trim().length) {
          return fallback;
        }
      }

      const discoveredImages = extractWebPageImagesFromHtml(fetched.text, finalCheck.url.toString(), 8)
        .map((img) => ({ url: img.url, ...(img.alt ? { alt: img.alt } : {}) }));

      return {
        ok: true,
        url: requestedUrl,
        finalUrl: finalCheck.url.toString(),
        title: extracted.title,
        text: extracted.text,
        truncated: extracted.truncated,
        rendered: false,
        ...(discoveredImages.length > 0 ? { images: discoveredImages } : {}),
        fetchedAt: now(),
      };
    }

    const clamped = clampReadableText(fetched.text, maxChars);
    return {
      ok: true,
      url: requestedUrl,
      finalUrl: finalCheck.url.toString(),
      title: finalCheck.url.hostname,
      text: clamped.text,
      truncated: clamped.truncated,
      rendered: false,
      fetchedAt: now(),
    };
  }

  async function renderImagesViaHeadlessBrowser(
    requestedUrl: string,
    targetUrl: string,
    maxImages: number,
  ): Promise<ExtractWebPageImagesResponse> {
    const resolved = await validateAndResolveUrl(targetUrl);
    if (!resolved.ok) {
      return { ok: false, code: resolved.code, message: resolved.message };
    }

    const rendered = await renderPage({
      url: resolved.url.toString(),
      maxChars: WEB_ACCESS_DEFAULT_MAX_CHARS,
    });
    if (!rendered.ok) {
      return { ok: false, code: rendered.code, message: rendered.message };
    }

    const finalCheck = validatePublicWebUrl(rendered.finalUrl || resolved.url.toString());
    if (!finalCheck.ok) {
      return { ok: false, code: finalCheck.code, message: finalCheck.message };
    }

    const deduped: WebPageImageCandidate[] = [];
    const seen = new Set<string>();
    for (const img of rendered.images ?? []) {
      if (deduped.length >= maxImages) break;
      const safe = validatePublicWebUrl(img.url);
      if (!safe.ok) continue;
      const normalized = safe.url.toString();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      deduped.push({ ...img, url: normalized });
    }

    return {
      ok: true,
      url: requestedUrl,
      finalUrl: finalCheck.url.toString(),
      title: rendered.title?.trim() || finalCheck.url.hostname,
      rendered: true,
      images: deduped,
      fetchedAt: now(),
    };
  }

  async function extractWebPageImages(
    input: ExtractWebPageImagesRequest,
  ): Promise<ExtractWebPageImagesResponse> {
    const settings = getSettings();
    if (!settings.enabled) {
      return {
        ok: false,
        code: 'disabled',
        message: 'Live Web Access is disabled in Settings → Integrations → Live Web Access.',
      };
    }

    const rawUrl = String(input.url ?? '').trim();
    const initialCheck = validatePublicWebUrl(rawUrl);
    if (!initialCheck.ok) {
      return { ok: false, code: initialCheck.code, message: initialCheck.message };
    }

    const maxImages = clampWebPageMaxImages(input.maxImages ?? WEB_ACCESS_DEFAULT_MAX_IMAGES);
    const requestedUrl = initialCheck.url.toString();

    if (input.render === true) {
      return renderImagesViaHeadlessBrowser(requestedUrl, requestedUrl, maxImages);
    }

    const fetched = await safeFetch(requestedUrl, {
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!fetched.ok) return fetched;
    if (!fetched.response.ok) {
      if (RENDER_FALLBACK_HTTP_STATUSES.has(fetched.response.status)) {
        const fallback = await renderImagesViaHeadlessBrowser(requestedUrl, requestedUrl, maxImages);
        if (fallback.ok) return fallback;
      }
      return {
        ok: false,
        code: 'http_error',
        message: `Web page request failed (${fetched.response.status}).`,
      };
    }

    const finalCheck = validatePublicWebUrl(fetched.finalUrl);
    if (!finalCheck.ok) {
      return { ok: false, code: finalCheck.code, message: finalCheck.message };
    }

    const contentType = (fetched.response.headers?.get?.('content-type') ?? '').toLowerCase();
    const isHtml = !contentType || contentType.includes('html') || contentType.includes('xml');
    if (!isHtml) {
      return {
        ok: false,
        code: 'unsupported_content_type',
        message: `Unsupported content type "${contentType}". Only HTML pages can be inspected for images.`,
      };
    }

    const finalUrl = finalCheck.url.toString();
    const staticImages = extractWebPageImagesFromHtml(fetched.text, finalUrl, maxImages);
    const extracted = extractReadableWebPage(fetched.text, finalUrl, 400);

    // If static HTML yielded very few images on a JS-driven page, try headless DOM extraction.
    if (staticImages.length < 2 && /<script\b/i.test(fetched.text)) {
      const fallback = await renderImagesViaHeadlessBrowser(requestedUrl, finalUrl, maxImages);
      if (fallback.ok && fallback.images.length > staticImages.length) {
        return fallback;
      }
    }

    return {
      ok: true,
      url: requestedUrl,
      finalUrl,
      title: extracted.title,
      rendered: false,
      images: staticImages,
      fetchedAt: now(),
    };
  }

  async function downloadWebImage(
    input: DownloadWebImageRequest,
  ): Promise<DownloadWebImageResponse> {
    const settings = getSettings();
    if (!settings.enabled) {
      return {
        ok: false,
        code: 'disabled',
        message: 'Live Web Access is disabled in Settings → Integrations → Live Web Access.',
      };
    }

    const rawImageUrl = String(input.imageUrl ?? '').trim();
    const initialCheck = validatePublicWebUrl(rawImageUrl);
    if (!initialCheck.ok) {
      return { ok: false, code: initialCheck.code, message: initialCheck.message };
    }

    let safePageUrl: string | undefined;
    if (input.pageUrl && String(input.pageUrl).trim()) {
      const pageCheck = validatePublicWebUrl(String(input.pageUrl).trim());
      if (pageCheck.ok) {
        safePageUrl = pageCheck.url.toString();
      }
    }

    const fetched = await safeFetchImageBytes(initialCheck.url.toString());
    if (!fetched.ok) return fetched;

    let bytesToSave = fetched.bytes;
    if (fetched.mimeType === 'image/svg+xml') {
      const sanitized = sanitizeWebSvg(fetched.bytes.toString('utf8'));
      if (!sanitized.ok) {
        return { ok: false, code: 'invalid_svg', message: sanitized.message };
      }
      bytesToSave = Buffer.from(sanitized.sanitized, 'utf8');
    }

    const saved = saveWebImage({
      bytes: bytesToSave,
      mimeType: fetched.mimeType,
      sourceUrl: fetched.finalUrl,
      ...(safePageUrl ? { pageUrl: safePageUrl } : {}),
      ...(input.title?.trim() ? { title: input.title.trim() } : {}),
      ...(input.alt?.trim() ? { alt: input.alt.trim() } : {}),
      ...(Array.isArray(input.tags) && input.tags.length > 0 ? { tags: input.tags } : {}),
      ...(input.collectionId?.trim() ? { collectionId: input.collectionId.trim() } : {}),
      ...(input.requestingEmployeeId?.trim()
        ? { requestingEmployeeId: input.requestingEmployeeId.trim() }
        : {}),
    });

    if (!saved.ok) {
      return { ok: false, code: 'media_save_failed', message: saved.message };
    }

    return {
      ok: true,
      assetId: saved.asset.id,
      relativePath: saved.asset.relativePath,
      title: saved.asset.title,
      mimeType: saved.asset.mimeType,
      sizeBytes: saved.asset.byteSize,
      ...(saved.asset.width !== undefined ? { width: saved.asset.width } : {}),
      ...(saved.asset.height !== undefined ? { height: saved.asset.height } : {}),
      sourceUrl: fetched.finalUrl,
      ...(safePageUrl ? { pageUrl: safePageUrl } : {}),
      ...(saved.deduplicated ? { deduplicated: true } : {}),
    };
  }

  async function testSearch(input?: { query?: string; maxResults?: number }): Promise<WebSearchResponse> {
    const query = String(input?.query ?? '').trim() || 'OpenAI documentation';
    return searchWeb({ query, maxResults: input?.maxResults ?? 3 });
  }

  return {
    getConfig,
    saveConfig,
    searchWeb,
    fetchWebPage,
    extractWebPageImages,
    downloadWebImage,
    testSearch,
  };
}

export const webAccessService = createWebAccessService();
