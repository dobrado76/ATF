import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => '.', isPackaged: false },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (s: string) => Buffer.from(s, 'utf8'),
    decryptString: (b: Buffer) => b.toString('utf8'),
  },
}));

import { createWebAccessService } from './webAccessService.js';

function makeResponse(
  body: string,
  options: { status?: number; headers?: Record<string, string>; url?: string } = {},
): Response {
  const res = new Response(body, {
    status: options.status ?? 200,
    headers: options.headers ?? { 'content-type': 'text/html; charset=utf-8' },
  });
  if (options.url) {
    Object.defineProperty(res, 'url', { value: options.url });
  }
  return res;
}

describe('webAccessService', () => {
  it('uses DuckDuckGo zero-config default when no API keys are configured', async () => {
    const fetchMock = vi.fn(async () =>
      makeResponse(
        `<div class="result"><div class="links_main"><a class="result__a" href="https://example.com/news">Example Headline</a><a class="result__snippet">Fresh summary text.</a></div></div>`,
        { url: 'https://html.duckduckgo.com/html/?q=test' },
      ),
    );
    const service = createWebAccessService({
      fetchImpl: fetchMock as unknown as typeof fetch,
      lookupDns: async () => ['52.142.124.215'],
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
      now: () => '2026-12-10T00:00:00.000Z',
    });

    const result = await service.searchWeb({ query: 'example news', maxResults: 3 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.provider).toBe('duckduckgo');
    expect(result.fetchedAt).toBe('2026-12-10T00:00:00.000Z');
    expect(result.results).toEqual([
      { title: 'Example Headline', url: 'https://example.com/news', snippet: 'Fresh summary text.' },
    ]);
  });

  it('upgrades automatically to Brave when Brave key is configured, and Tavily when Tavily key is configured', async () => {
    const braveFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)['X-Subscription-Token']).toBe('BSA-test-key');
      return makeResponse(
        JSON.stringify({
          web: {
            results: [
              { title: 'Brave Result', url: 'https://brave.example.com', description: 'From Brave API' },
            ],
          },
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    });
    const braveSvc = createWebAccessService({
      fetchImpl: braveFetch as unknown as typeof fetch,
      lookupDns: async () => ['104.18.0.1'],
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: true,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: 'BSA-test-key', tavilyApiKey: '' }),
    });
    const braveRes = await braveSvc.searchWeb({ query: 'vitest', freshness: 'week' });
    expect(braveRes.ok).toBe(true);
    if (braveRes.ok) {
      expect(braveRes.provider).toBe('brave');
      expect(braveRes.results[0]?.title).toBe('Brave Result');
    }

    const tavilyFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as { api_key?: string; time_range?: string };
      expect(parsedBody.api_key).toBe('tvly-test-key');
      expect(parsedBody.time_range).toBe('day');
      return makeResponse(
        JSON.stringify({
          results: [
            { title: 'Tavily Result', url: 'https://tavily.example.com', content: 'From Tavily API' },
          ],
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    });
    const tavilySvc = createWebAccessService({
      fetchImpl: tavilyFetch as unknown as typeof fetch,
      lookupDns: async () => ['34.120.0.1'],
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: true,
        tavilyApiKeyConfigured: true,
      }),
      getSecrets: () => ({ braveApiKey: 'BSA-test-key', tavilyApiKey: 'tvly-test-key' }),
    });
    const tavilyRes = await tavilySvc.searchWeb({ query: 'ai news', freshness: 'day' });
    expect(tavilyRes.ok).toBe(true);
    if (tavilyRes.ok) {
      expect(tavilyRes.provider).toBe('tavily');
      expect(tavilyRes.results[0]?.title).toBe('Tavily Result');
    }
  });

  it('respects the owner webAccess.enabled toggle', async () => {
    const fetchMock = vi.fn();
    const service = createWebAccessService({
      fetchImpl: fetchMock as unknown as typeof fetch,
      getSettings: () => ({
        enabled: false,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
    });

    const search = await service.searchWeb({ query: 'anything' });
    expect(search.ok).toBe(false);
    if (!search.ok) expect(search.code).toBe('disabled');

    const page = await service.fetchWebPage({ url: 'https://example.com' });
    expect(page.ok).toBe(false);
    if (!page.ok) expect(page.code).toBe('disabled');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('blocks SSRF targets on URL, DNS resolution, and redirect hops', async () => {
    const fetchMock = vi.fn();
    const service = createWebAccessService({
      fetchImpl: fetchMock as unknown as typeof fetch,
      lookupDns: async (host) => {
        if (host === 'rebind.example.com') return ['169.254.169.254'];
        if (host === 'tailscale.example.com') return ['100.100.100.100'];
        return ['93.184.216.34'];
      },
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
    });

    expect((await service.fetchWebPage({ url: 'http://127.0.0.1:8080/secret' })).ok).toBe(false);
    expect((await service.fetchWebPage({ url: 'https://rebind.example.com/' })).ok).toBe(false);
    expect((await service.fetchWebPage({ url: 'https://tailscale.example.com/' })).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();

    // Redirect to private IP must be blocked before connecting to redirect target
    const redirectFetch = vi.fn(async () =>
      makeResponse('', {
        status: 302,
        headers: { location: 'http://192.168.1.1/router' },
      }),
    );
    const redirectSvc = createWebAccessService({
      fetchImpl: redirectFetch as unknown as typeof fetch,
      lookupDns: async () => ['93.184.216.34'],
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
    });
    const redirRes = await redirectSvc.fetchWebPage({ url: 'https://public.example.com/start' });
    expect(redirRes.ok).toBe(false);
    expect(redirectFetch).toHaveBeenCalledTimes(1);
  });

  it('enforces max redirects and max response size, and extracts readable HTML', async () => {
    // 1. Safe redirect chain -> readable HTML extraction
    let hop = 0;
    const okFetch = vi.fn(async (url: string) => {
      hop += 1;
      if (hop === 1) {
        return makeResponse('', {
          status: 301,
          headers: { location: 'https://docs.example.com/final' },
        });
      }
      return makeResponse(
        `<html><head><title>Final Page</title><script>evil()</script></head><body><main><p>${'Clean text content. '.repeat(30)}</p></main></body></html>`,
        { url },
      );
    });
    const service = createWebAccessService({
      fetchImpl: okFetch as unknown as typeof fetch,
      lookupDns: async () => ['93.184.216.34'],
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
      maxBytes: 1024 * 1024,
    });

    const page = await service.fetchWebPage({ url: 'https://docs.example.com/old', maxChars: 220 });
    expect(page.ok).toBe(true);
    if (page.ok) {
      expect(page.finalUrl).toBe('https://docs.example.com/final');
      expect(page.title).toBe('Final Page');
      expect(page.text).toContain('Clean text content.');
      expect(page.text).not.toContain('evil()');
      expect(page.truncated).toBe(true);
    }

    // 2. Oversized response rejected
    const bigFetch = vi.fn(async () => makeResponse('X'.repeat(5000)));
    const smallLimitSvc = createWebAccessService({
      fetchImpl: bigFetch as unknown as typeof fetch,
      lookupDns: async () => ['93.184.216.34'],
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
      maxBytes: 1024,
    });
    const bigRes = await smallLimitSvc.fetchWebPage({ url: 'https://docs.example.com/huge' });
    expect(bigRes.ok).toBe(false);
    if (!bigRes.ok) expect(bigRes.code).toBe('response_too_large');
  });

  it('invokes the internal headless renderer directly when render: true is requested', async () => {
    const fetchMock = vi.fn();
    const renderMock = vi.fn(async () => ({
      ok: true as const,
      title: 'Rendered SPA Docs',
      finalUrl: 'https://spa.example.com/docs',
      text: 'Client-rendered documentation content loaded after hydration.',
      links: [{ text: 'API Reference', url: 'https://spa.example.com/api' }],
    }));

    const service = createWebAccessService({
      fetchImpl: fetchMock as unknown as typeof fetch,
      lookupDns: async () => ['93.184.216.34'],
      renderPage: renderMock,
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
      now: () => '2026-12-10T00:00:00.000Z',
    });

    const page = await service.fetchWebPage({
      url: 'https://spa.example.com/docs',
      maxChars: 2000,
      render: true,
    });
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    expect(page.rendered).toBe(true);
    expect(page.title).toBe('Rendered SPA Docs');
    expect(page.finalUrl).toBe('https://spa.example.com/docs');
    expect(page.text).toContain('Client-rendered documentation content');
    expect(page.links).toEqual([{ text: 'API Reference', url: 'https://spa.example.com/api' }]);
    expect(renderMock).toHaveBeenCalledTimes(1);
    expect(renderMock).toHaveBeenCalledWith({
      url: 'https://spa.example.com/docs',
      maxChars: 2000,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('auto-falls back to the internal headless renderer on thin JS-only SPA shells and HTTP 403/503 challenges', async () => {
    const spaFetch = vi.fn(async (url: string) =>
      makeResponse(
        '<!doctype html><html><head><title>App</title></head><body><div id="root"></div><script src="/assets/app.js"></script></body></html>',
        { url },
      ),
    );
    const renderMock = vi.fn(async () => ({
      ok: true as const,
      title: 'Hydrated SPA Title',
      finalUrl: 'https://app.example.com/dashboard',
      text: 'Full hydrated SPA content rendered by the internal sandboxed headless browser.',
    }));

    const spaSvc = createWebAccessService({
      fetchImpl: spaFetch as unknown as typeof fetch,
      lookupDns: async () => ['93.184.216.34'],
      renderPage: renderMock,
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
    });

    const spaPage = await spaSvc.fetchWebPage({ url: 'https://app.example.com/dashboard' });
    expect(spaPage.ok).toBe(true);
    if (spaPage.ok) {
      expect(spaPage.rendered).toBe(true);
      expect(spaPage.title).toBe('Hydrated SPA Title');
      expect(spaPage.text).toContain('Full hydrated SPA content');
    }
    expect(spaFetch).toHaveBeenCalledTimes(1);
    expect(renderMock).toHaveBeenCalledTimes(1);

    // HTTP 403 / 503 challenge fallback
    const challengeFetch = vi.fn(async () =>
      makeResponse('<html><body>Checking browser...</body></html>', { status: 403 }),
    );
    const challengeRender = vi.fn(async () => ({
      ok: true as const,
      title: 'Public Article',
      finalUrl: 'https://news.example.com/story',
      text: 'Article body loaded cleanly after JS check.',
    }));
    const challengeSvc = createWebAccessService({
      fetchImpl: challengeFetch as unknown as typeof fetch,
      lookupDns: async () => ['93.184.216.34'],
      renderPage: challengeRender,
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
    });

    const challengePage = await challengeSvc.fetchWebPage({ url: 'https://news.example.com/story' });
    expect(challengePage.ok).toBe(true);
    if (challengePage.ok) {
      expect(challengePage.rendered).toBe(true);
      expect(challengePage.text).toContain('Article body loaded cleanly');
    }
    expect(challengeRender).toHaveBeenCalledTimes(1);
  });

  it('blocks SSRF targets before the internal renderer is ever invoked', async () => {
    const fetchMock = vi.fn();
    const renderMock = vi.fn();
    const service = createWebAccessService({
      fetchImpl: fetchMock as unknown as typeof fetch,
      lookupDns: async (host) => {
        if (host === 'rebind-meta.example.com') return ['169.254.169.254'];
        return ['93.184.216.34'];
      },
      renderPage: renderMock,
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
    });

    const targets = [
      'http://127.0.0.1',
      'http://169.254.169.254',
      'http://100.64.0.1',
      'https://rebind-meta.example.com/',
    ];

    for (const url of targets) {
      const resPlain = await service.fetchWebPage({ url });
      expect(resPlain.ok).toBe(false);
      const resRendered = await service.fetchWebPage({ url, render: true });
      expect(resRendered.ok).toBe(false);
    }

    expect(fetchMock).not.toHaveBeenCalled();
    expect(renderMock).not.toHaveBeenCalled();
  });

  it('blocks both plain fetch and headless render when webAccess.enabled is false', async () => {
    const fetchMock = vi.fn();
    const renderMock = vi.fn();
    const service = createWebAccessService({
      fetchImpl: fetchMock as unknown as typeof fetch,
      renderPage: renderMock,
      getSettings: () => ({
        enabled: false,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
    });

    const plain = await service.fetchWebPage({ url: 'https://example.com' });
    expect(plain.ok).toBe(false);
    if (!plain.ok) expect(plain.code).toBe('disabled');

    const rendered = await service.fetchWebPage({ url: 'https://example.com', render: true });
    expect(rendered.ok).toBe(false);
    if (!rendered.ok) expect(rendered.code).toBe('disabled');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(renderMock).not.toHaveBeenCalled();
  });

  it('extracts HTML + og:image + srcset images, resolves relative URLs, and includes top images on fetchWebPage', async () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Gallery Article</title>
          <meta property="og:image" content="/images/og-hero.jpg" />
          <meta name="twitter:image" content="https://cdn.example.com/tw-hero.png" />
        </head>
        <body>
          <main>
            <h1>Gallery Article</h1>
            <p>${'Long enough readable body content for static fetchWebPage extraction. '.repeat(6)}</p>
            <img srcset="/images/chart-1x.png 1x, /images/chart-2x.png 2x" src="/images/chart-1x.png" alt="Architecture Chart" width="1024" height="512" />
            <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="Data pixel" />
            <img src="https://tracker.example.com/1x1.gif" width="1" height="1" />
          </main>
        </body>
      </html>
    `;
    const fetchMock = vi.fn(async () => makeResponse(html, { headers: { 'content-type': 'text/html' } }));
    const service = createWebAccessService({
      fetchImpl: fetchMock as unknown as typeof fetch,
      lookupDns: async () => ['93.184.216.34'],
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
    });

    const extracted = await service.extractWebPageImages({ url: 'https://example.com/posts/gallery', maxImages: 10 });
    expect(extracted.ok).toBe(true);
    if (extracted.ok) {
      expect(extracted.rendered).toBe(false);
      expect(extracted.images.map((i) => i.url)).toEqual([
        'https://example.com/images/og-hero.jpg',
        'https://cdn.example.com/tw-hero.png',
        'https://example.com/images/chart-2x.png',
      ]);
      expect(extracted.images[2]?.alt).toBe('Architecture Chart');
    }

    const page = await service.fetchWebPage({ url: 'https://example.com/posts/gallery' });
    expect(page.ok).toBe(true);
    if (page.ok) {
      expect(page.images?.map((i) => i.url)).toEqual([
        'https://example.com/images/og-hero.jpg',
        'https://cdn.example.com/tw-hero.png',
        'https://example.com/images/chart-2x.png',
      ]);
    }
  });

  it('falls back to headless DOM image extraction when static JS shell yields too few images', async () => {
    const fetchMock = vi.fn(async () =>
      makeResponse('<html><body><div id="root"></div><script src="/bundle.js"></script></body></html>'),
    );
    const renderMock = vi.fn(async () => ({
      ok: true as const,
      title: 'SPA Gallery',
      finalUrl: 'https://spa.example.com/gallery',
      text: 'Hydrated gallery',
      images: [
        { url: 'https://cdn.spa.example.com/photo-1.webp', alt: 'Photo 1', width: 1200, height: 800, source: 'dom' as const },
        { url: 'https://cdn.spa.example.com/photo-2.webp', alt: 'Photo 2', width: 1200, height: 800, source: 'dom' as const },
      ],
    }));

    const service = createWebAccessService({
      fetchImpl: fetchMock as unknown as typeof fetch,
      lookupDns: async () => ['93.184.216.34'],
      renderPage: renderMock,
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
    });

    const res = await service.extractWebPageImages({ url: 'https://spa.example.com/gallery' });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.rendered).toBe(true);
      expect(res.images).toHaveLength(2);
      expect(res.images[0]?.url).toBe('https://cdn.spa.example.com/photo-1.webp');
    }
    expect(renderMock).toHaveBeenCalledTimes(1);
  });

  it('blocks SSRF targets, non-image MIME types, and oversized payloads in downloadWebImage and extractWebPageImages', async () => {
    const fetchMock = vi.fn(async (url: string | URL) => {
      const target = String(url);
      if (target.includes('/redirect-private')) {
        return new Response('', {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        });
      }
      if (target.includes('/not-an-image')) {
        return new Response('<html><body>Not an image</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }
      if (target.includes('/too-large')) {
        return new Response(Buffer.alloc(2048, 0x41), {
          status: 200,
          headers: { 'content-type': 'image/png', 'content-length': '2048' },
        });
      }
      return new Response('unexpected', { status: 404 });
    });

    const saveSpy = vi.fn();
    const service = createWebAccessService({
      fetchImpl: fetchMock as unknown as typeof fetch,
      lookupDns: async (host) => {
        if (host === 'rebind.example.com') return ['127.0.0.1'];
        return ['93.184.216.34'];
      },
      maxImageBytes: 1024,
      saveWebImage: saveSpy,
      getSettings: () => ({
        enabled: true,
        preferredProvider: 'auto',
        braveApiKeyConfigured: false,
        tavilyApiKeyConfigured: false,
      }),
      getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
    });

    // SSRF blocking on both extractWebPageImages and downloadWebImage
    for (const badUrl of [
      'http://localhost:3000/img.png',
      'http://127.0.0.1/img.png',
      'http://192.168.1.5/img.png',
      'http://100.64.0.1/img.png',
      'file:///C:/Windows/win.ini',
      'https://rebind.example.com/img.png',
    ]) {
      expect((await service.extractWebPageImages({ url: badUrl })).ok, badUrl).toBe(false);
      expect((await service.downloadWebImage({ imageUrl: badUrl })).ok, badUrl).toBe(false);
    }

    // Redirect hop to cloud metadata IP is blocked
    const redir = await service.downloadWebImage({ imageUrl: 'https://public.example.com/redirect-private' });
    expect(redir.ok).toBe(false);

    // Non-image MIME type (HTML) is rejected
    const htmlRes = await service.downloadWebImage({ imageUrl: 'https://public.example.com/not-an-image' });
    expect(htmlRes.ok).toBe(false);
    if (!htmlRes.ok) expect(htmlRes.code).toBe('unsupported_content_type');

    // Oversized image payload is rejected
    const bigRes = await service.downloadWebImage({ imageUrl: 'https://public.example.com/too-large' });
    expect(bigRes.ok).toBe(false);
    if (!bigRes.ok) expect(bigRes.code).toBe('image_too_large');

    expect(saveSpy).not.toHaveBeenCalled();
  });

  it('downloads a validated web image atomically into Media Manager with provenance metadata and SHA-256 dedup', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { initLibrary } = await import('@mmg/domain');
    const { readMediaManagerStore } = await import('@mmg/domain/mediaManager');
    const { libraryService } = await import('./libraryService.js');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bcc-web-img-'));
    const previousRoot = libraryService.getRoot();
    try {
      initLibrary({ root: tmpDir, name: 'Web Image Test Org' });
      libraryService.open(tmpDir);

      // Minimal valid 1x1 PNG header bytes (non-empty binary payload)
      const pngBytes = Buffer.from(
        '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
        'hex',
      );
      const fetchMock = vi.fn(async () =>
        new Response(pngBytes, {
          status: 200,
          headers: { 'content-type': 'image/png' },
        }),
      );

      const service = createWebAccessService({
        fetchImpl: fetchMock as unknown as typeof fetch,
        lookupDns: async () => ['93.184.216.34'],
        getSettings: () => ({
          enabled: true,
          preferredProvider: 'auto',
          braveApiKeyConfigured: false,
          tavilyApiKeyConfigured: false,
        }),
        getSecrets: () => ({ braveApiKey: '', tavilyApiKey: '' }),
      });

      const first = await service.downloadWebImage({
        imageUrl: 'https://cdn.example.com/photos/launch-hero.png',
        pageUrl: 'https://example.com/launch',
        title: 'Launch Hero',
        alt: 'Product launch hero banner',
        tags: ['launch', 'hero'],
      });

      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.assetId).toMatch(/^MMA_/);
      expect(first.relativePath).toMatch(/^media\/imports\/MMA_.*\.png$/);
      expect(first.title).toBe('Launch Hero');
      expect(first.mimeType).toBe('image/png');
      expect(first.sizeBytes).toBe(pngBytes.byteLength);
      expect(first.sourceUrl).toBe('https://cdn.example.com/photos/launch-hero.png');
      expect(first.pageUrl).toBe('https://example.com/launch');
      expect(fs.existsSync(path.join(tmpDir, first.relativePath))).toBe(true);

      const store = readMediaManagerStore(tmpDir, libraryService.status().libraryId ?? 'test');
      const savedAsset = store.assets.find((a) => a.id === first.assetId);
      expect(savedAsset).toBeDefined();
      expect(savedAsset?.origin).toBe('web_import');
      expect(savedAsset?.sourceUrl).toBe('https://cdn.example.com/photos/launch-hero.png');
      expect(savedAsset?.pageUrl).toBe('https://example.com/launch');
      expect(savedAsset?.alt).toBe('Product launch hero banner');
      expect(savedAsset?.tags).toEqual(expect.arrayContaining(['web-import', 'launch', 'hero']));

      // Importing the identical bytes again deduplicates cleanly by SHA-256
      const second = await service.downloadWebImage({
        imageUrl: 'https://cdn.example.com/photos/launch-hero-copy.png',
      });
      expect(second.ok).toBe(true);
      if (second.ok) {
        expect(second.assetId).toBe(first.assetId);
        expect(second.deduplicated).toBe(true);
      }
    } finally {
      if (previousRoot) {
        libraryService.open(previousRoot);
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
