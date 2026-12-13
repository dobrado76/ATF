import { describe, expect, it } from 'vitest';
import {
  assertSafeResolvedAddresses,
  extractReadableWebPage,
  extractWebPageImagesFromHtml,
  isBlockedIpAddress,
  normalizeAllowedWebImageMimeType,
  parseBraveResponse,
  parseDuckDuckGoHtml,
  parseTavilyResponse,
  resolveWebSearchProvider,
  sanitizeWebSvg,
  validatePublicWebUrl,
} from './index.js';

describe('webAccess URL & IP SSRF guard', () => {
  it('allows public http and https URLs', () => {
    const a = validatePublicWebUrl('https://example.com/docs/intro');
    expect(a.ok).toBe(true);
    const b = validatePublicWebUrl('http://1.1.1.1/status');
    expect(b.ok).toBe(true);
    const c = validatePublicWebUrl('https://[2606:4700:4700::1111]/');
    expect(c.ok).toBe(true);
  });

  it('blocks non-http(s) schemes and embedded credentials', () => {
    for (const bad of [
      'file:///etc/passwd',
      'ftp://example.com/file',
      'javascript:alert(1)',
      'data:text/html,<h1>hi</h1>',
      'https://user:pass@example.com/',
    ]) {
      const res = validatePublicWebUrl(bad);
      expect(res.ok, bad).toBe(false);
    }
  });

  it('blocks localhost, local, and internal metadata hostnames', () => {
    for (const host of [
      'http://localhost/',
      'http://localhost:3000/api',
      'http://sub.localhost/',
      'http://printer.local/',
      'http://metadata.google.internal/computeMetadata/v1/',
      'http://service.internal/',
      'http://localhost./',
    ]) {
      const res = validatePublicWebUrl(host);
      expect(res.ok, host).toBe(false);
    }
  });

  it('blocks loopback, RFC1918, link-local/metadata, Tailscale CGNAT, and IPv6 private/mapped ranges', () => {
    const blockedIps = [
      '0.0.0.0',
      '127.0.0.1',
      '127.255.255.254',
      '10.0.0.1',
      '10.255.255.255',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.0.1',
      '192.168.1.42',
      '169.254.169.254',
      '100.64.0.1',
      '100.100.100.100',
      '100.127.255.254',
      '224.0.0.1',
      '::',
      '::1',
      'fc00::1',
      'fd12:3456:789a::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.5',
      '::ffff:169.254.169.254',
      '::ffff:100.64.0.12',
    ];
    for (const ip of blockedIps) {
      expect(isBlockedIpAddress(ip), `expected ${ip} blocked`).toBe(true);
    }

    const allowedIps = [
      '1.1.1.1',
      '8.8.8.8',
      '93.184.216.34',
      '100.63.255.255',
      '100.128.0.1',
      '172.15.255.255',
      '172.32.0.1',
      '2606:4700:4700::1111',
    ];
    for (const ip of allowedIps) {
      expect(isBlockedIpAddress(ip), `expected ${ip} allowed`).toBe(false);
    }
  });

  it('rejects DNS resolution if any resolved IP is blocked', () => {
    expect(assertSafeResolvedAddresses('example.com', ['93.184.216.34']).ok).toBe(true);
    expect(assertSafeResolvedAddresses('rebind.example', ['93.184.216.34', '127.0.0.1']).ok).toBe(false);
    expect(assertSafeResolvedAddresses('ts.example', ['100.88.1.5']).ok).toBe(false);
    expect(assertSafeResolvedAddresses('empty.example', []).ok).toBe(false);
  });
});

describe('webAccess response parsers and readable HTML extraction', () => {
  it('resolves provider priority automatically', () => {
    expect(resolveWebSearchProvider('auto', {})).toBe('duckduckgo');
    expect(resolveWebSearchProvider('auto', { braveApiKey: 'BSA-1' })).toBe('brave');
    expect(resolveWebSearchProvider('auto', { braveApiKey: 'BSA-1', tavilyApiKey: 'tvly-1' })).toBe('tavily');
    expect(resolveWebSearchProvider('duckduckgo', { tavilyApiKey: 'tvly-1' })).toBe('duckduckgo');
  });

  it('parses Tavily responses cleanly and filters unsafe URLs', () => {
    const parsed = parseTavilyResponse(
      {
        results: [
          {
            title: 'TypeScript 5.8 Release',
            url: 'https://devblogs.microsoft.com/typescript/5-8',
            content: 'New features in TypeScript 5.8.',
            published_date: '2026-03-01',
          },
          {
            title: 'Local secret',
            url: 'http://127.0.0.1:8080/admin',
            content: 'Should be skipped',
          },
        ],
      },
      5,
    );
    expect(parsed).toEqual([
      {
        title: 'TypeScript 5.8 Release',
        url: 'https://devblogs.microsoft.com/typescript/5-8',
        snippet: 'New features in TypeScript 5.8.',
        publishedAt: '2026-03-01',
      },
    ]);
  });

  it('parses Brave Search responses cleanly', () => {
    const parsed = parseBraveResponse(
      {
        web: {
          results: [
            {
              title: 'MDN Fetch API',
              url: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API',
              description: 'The Fetch API provides an interface for fetching resources.',
              page_age: '2026-10-01T00:00:00',
            },
          ],
        },
      },
      5,
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({
      title: 'MDN Fetch API',
      url: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API',
      publishedAt: '2026-10-01T00:00:00',
    });
  });

  it('parses DuckDuckGo HTML responses, unwraps uddg redirects, and skips ads', () => {
    const html = `
      <div class="result results_links results_links_deep web-result result--ad">
        <div class="links_main"><a class="result__a" href="https://ads.example.com/ad">Sponsored Ad</a></div>
      </div>
      <div class="result results_links results_links_deep web-result">
        <div class="links_main">
          <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fnodejs.org%2Fen%2Fdocs&amp;rut=123">Node.js &amp; Docs</a>
          <a class="result__snippet">Official Node.js runtime documentation.</a>
        </div>
      </div>
    `;
    const parsed = parseDuckDuckGoHtml(html, 5);
    expect(parsed).toEqual([
      {
        title: 'Node.js & Docs',
        url: 'https://nodejs.org/en/docs',
        snippet: 'Official Node.js runtime documentation.',
      },
    ]);
  });

  it('extracts readable HTML text, strips scripts/styles/nav, and clamps to maxChars', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Example Docs &amp; Guide</title>
          <style>body { color: red; }</style>
          <script>window.secret = "do-not-include";</script>
        </head>
        <body>
          <nav>Top Menu Link 1 Link 2</nav>
          <main>
            <h1>Getting Started</h1>
            <p>${'Readable documentation paragraph with useful facts. '.repeat(25)}</p>
          </main>
          <footer>Copyright footer chrome</footer>
        </body>
      </html>
    `;
    const extracted = extractReadableWebPage(html, 'https://example.com/guide', 240);
    expect(extracted.title).toBe('Example Docs & Guide');
    expect(extracted.text).toContain('Readable documentation paragraph');
    expect(extracted.text).not.toContain('do-not-include');
    expect(extracted.text).not.toContain('color: red');
    expect(extracted.truncated).toBe(true);
    expect(extracted.text.length).toBeLessThanOrEqual(241);
  });

  it('extracts og:image, twitter:image, picture/srcset, and img tags, resolves relative URLs, and filters tracking pixels & data URIs', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <meta property="og:image" content="/assets/hero.jpg" />
          <meta name="twitter:image" content="https://cdn.example.com/twitter-card.png" />
        </head>
        <body>
          <picture>
            <source srcset="/img/banner-400.webp 400w, /img/banner-1200.webp 1200w" type="image/webp" />
            <img src="/img/banner-fallback.jpg" alt="Product Banner" width="1200" height="600" />
          </picture>
          <img src="/assets/hero.jpg" alt="Duplicate Hero" />
          <img srcset="/img/chart-1x.png 1x, /img/chart-2x.png 2x" src="/img/chart-1x.png" alt="Quarterly Chart" width="800" height="450" />
          <img src="data:image/png;base64,iVBORw0KGgo=" alt="Inline data URI" />
          <img src="https://tracker.example.com/pixel.gif" width="1" height="1" alt="" />
          <img src="http://127.0.0.1:8080/internal.png" alt="SSRF internal" />
        </body>
      </html>
    `;
    const images = extractWebPageImagesFromHtml(html, 'https://example.com/blog/post', 10);
    expect(images.map((i) => i.url)).toEqual([
      'https://example.com/assets/hero.jpg',
      'https://cdn.example.com/twitter-card.png',
      'https://example.com/img/banner-1200.webp',
      'https://example.com/img/banner-fallback.jpg',
      'https://example.com/img/chart-2x.png',
    ]);
    expect(images[0]?.source).toBe('og:image');
    expect(images[1]?.source).toBe('twitter:image');
    expect(images[2]?.alt).toBe('Product Banner');
    expect(images[4]?.alt).toBe('Quarterly Chart');
    expect(images[4]?.width).toBe(800);
    expect(images[4]?.height).toBe(450);
  });

  it('normalises allowed image MIME types and sanitises SVG payloads', () => {
    expect(normalizeAllowedWebImageMimeType('image/png; charset=binary')).toBe('image/png');
    expect(normalizeAllowedWebImageMimeType('image/jpg')).toBe('image/jpeg');
    expect(normalizeAllowedWebImageMimeType('image/webp')).toBe('image/webp');
    expect(normalizeAllowedWebImageMimeType('image/avif')).toBe('image/avif');
    expect(normalizeAllowedWebImageMimeType('image/svg+xml')).toBe('image/svg+xml');
    expect(normalizeAllowedWebImageMimeType('text/html; charset=utf-8')).toBeNull();
    expect(normalizeAllowedWebImageMimeType('application/javascript')).toBeNull();

    const clean = sanitizeWebSvg('<svg onload="alert(1)"><script>evil()</script><rect width="10" height="10"/></svg>');
    expect(clean.ok).toBe(true);
    if (clean.ok) {
      expect(clean.sanitized).not.toMatch(/script|onload/i);
      expect(clean.sanitized).toContain('<rect');
    }
    expect(sanitizeWebSvg('<html>not an svg</html>').ok).toBe(false);
  });
});
