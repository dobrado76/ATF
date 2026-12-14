import { describe, expect, it, vi } from 'vitest';
import {
  describeBccScreen,
  formatJarvisScreenContext,
  validateJarvisNavigationRoute,
} from '@mmg/domain/jarvis';

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  app: { getPath: () => '.', isPackaged: false },
  dialog: { showOpenDialog: vi.fn(), showSaveDialog: vi.fn() },
  shell: { openExternal: vi.fn(), openPath: vi.fn() },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (s: string) => Buffer.from(s, 'utf8'),
    decryptString: (b: Buffer) => b.toString('utf8'),
  },
}));

import {
  MAX_JARVIS_TOOL_OUTPUT_BYTES,
  boundToolOutput,
  runJarvisTool,
} from './jarvisToolRunner.js';

describe('boundToolOutput', () => {
  it('returns small payloads unchanged', () => {
    const small = { ok: true, pages: [{ title: 'Home', excerpt: 'Welcome' }] };
    const out = boundToolOutput(small);
    expect(JSON.parse(out)).toEqual(small);
  });

  it('caps oversized array payloads cleanly with truncated and totalMatches metadata', () => {
    const hugeList = Array.from({ length: 120 }, (_, i) => ({
      pageId: `page-${i}`,
      path: `notes/page-${i}.md`,
      title: `Page ${i}`,
      snippet: `Detailed summary for page ${i}: ${'lorem ipsum '.repeat(25)}`,
    }));
    const out = boundToolOutput({ ok: true, hits: hugeList });
    expect(Buffer.byteLength(out, 'utf8')).toBeLessThanOrEqual(MAX_JARVIS_TOOL_OUTPUT_BYTES);
    const parsed = JSON.parse(out) as {
      ok: boolean;
      truncated: boolean;
      totalMatches: number;
      returned: number;
      hits: unknown[];
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.truncated).toBe(true);
    expect(parsed.totalMatches).toBe(120);
    expect(parsed.returned).toBe(parsed.hits.length);
    expect(parsed.returned).toBeGreaterThan(0);
    expect(parsed.returned).toBeLessThan(120);
  });

  it('caps oversized wiki page markdown cleanly with truncated metadata', () => {
    const bigPage = {
      ok: true,
      output: {
        pageId: 'page-big',
        path: 'architecture/overview.md',
        title: 'Architecture Overview',
        markdown: '# Architecture\n\n' + 'Long paragraph content. '.repeat(2000),
      },
    };
    const out = boundToolOutput(bigPage);
    expect(Buffer.byteLength(out, 'utf8')).toBeLessThanOrEqual(MAX_JARVIS_TOOL_OUTPUT_BYTES);
    const parsed = JSON.parse(out) as {
      ok: boolean;
      truncated: boolean;
      originalLength: number;
      output: { markdown: string };
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.truncated).toBe(true);
    expect(parsed.originalLength).toBeGreaterThan(20_000);
    expect(parsed.output.markdown).toContain('[truncated]');
  });

  it('caps arbitrary oversized raw strings to the byte budget', () => {
    const raw = 'A'.repeat(MAX_JARVIS_TOOL_OUTPUT_BYTES * 4);
    const out = boundToolOutput(raw);
    expect(Buffer.byteLength(out, 'utf8')).toBeLessThanOrEqual(MAX_JARVIS_TOOL_OUTPUT_BYTES);
    const parsed = JSON.parse(out) as { truncated: boolean; preview: string };
    expect(parsed.truncated).toBe(true);
    expect(parsed.preview.length).toBeGreaterThan(0);
  });
});

describe('navigateToView tool & screen-awareness validation', () => {
  it('allows safe internal BCC routes and normalizes aliases such as /board -> /boards', async () => {
    const allowedRoutes: Array<[string, string, string]> = [
      ['/', '/', 'Dashboard'],
      ['/wiki', '/wiki', 'Wiki'],
      ['/tasks', '/tasks', 'Tasks'],
      ['/tasks/MMG-TASK-42', '/tasks/MMG-TASK-42', 'Tasks → Task Detail'],
      ['/workforce', '/workforce', 'Workforce'],
      ['/workforce?tab=work&sub=worklog', '/workforce?tab=work&sub=worklog', 'Workforce → Work Log'],
      ['/workforce?attention=att-123', '/workforce?attention=att-123', 'Workforce → Attention'],
      ['/projects', '/projects', 'Projects'],
      ['/calendar', '/calendar', 'Calendar'],
      ['/board', '/boards', 'Board'],
      ['/boards', '/boards', 'Board'],
      ['/boards?projectId=proj-1', '/boards?projectId=proj-1', 'Board → Project'],
      ['/mission-control', '/mission-control', 'Mission Control'],
      ['/deliverables', '/deliverables', 'Deliverables'],
      ['/skills', '/skills', 'Skills'],
      ['/settings', '/settings', 'Settings'],
      ['/news', '/news', 'News'],
      ['/scenario-lab', '/scenario-lab', 'Scenario Lab'],
      ['/screenshots', '/screenshots', 'Screenshots'],
      ['/business-operations', '/business-operations', 'Business Operations'],
      ['/ip', '/ip', 'IP Explorer'],
      ['/documents', '/documents', 'Documents'],
      ['/jarvis', '/workforce', 'Workforce'],
    ];

    for (const [inputRoute, expectedRoute, expectedLabel] of allowedRoutes) {
      const raw = await runJarvisTool(
        'navigateToView',
        JSON.stringify({ route: inputRoute }),
        'principal_owner',
      );
      const parsed = JSON.parse(raw) as { ok: boolean; route?: string; label?: string };
      expect(parsed.ok).toBe(true);
      expect(parsed.route).toBe(expectedRoute);
      expect(parsed.label).toBe(expectedLabel);
    }
  });

  it('rejects external URLs, scripts, traversal, unknown routes, and unsafe query parameters', async () => {
    const rejectedRoutes = [
      '',
      'https://example.com/wiki',
      'http://localhost:3000/tasks',
      'javascript:alert(1)',
      'file:///C:/Windows/System32',
      '//evil.example/wiki',
      '/wiki/../settings',
      '/tasks\\evil',
      '/wiki#fragment',
      '/admin/delete',
      '/phone',
      '/workforce?redirect=https://evil.com',
      '/workforce?tab=work&sub=../../etc',
      'wiki',
    ];

    for (const badRoute of rejectedRoutes) {
      const validated = validateJarvisNavigationRoute(badRoute);
      expect(validated.ok).toBe(false);

      const raw = await runJarvisTool(
        'navigateToView',
        JSON.stringify({ route: badRoute }),
        'principal_owner',
      );
      const parsed = JSON.parse(raw) as { ok: boolean; message?: string };
      expect(parsed.ok).toBe(false);
      expect(parsed.message).toBeTruthy();
    }
  });

  it('describes active BCC screens and formats lightweight turn context', () => {
    expect(describeBccScreen('/wiki')).toEqual({ pathname: '/wiki', label: 'Wiki' });
    expect(describeBccScreen('/workforce', '?tab=work&sub=worklog')).toEqual({
      pathname: '/workforce',
      search: '?tab=work&sub=worklog',
      label: 'Workforce → Work Log',
    });
    expect(describeBccScreen('/boards', '?projectId=proj-1')).toEqual({
      pathname: '/boards',
      search: '?projectId=proj-1',
      label: 'Board → Project',
    });
    expect(formatJarvisScreenContext(describeBccScreen('/tasks'))).toBe(
      'Active BCC screen: Tasks (route: /tasks).',
    );
    expect(formatJarvisScreenContext(null)).toBe('');
  });
});

describe('Board and calendar read tools', () => {
  it('rejects board reads when no library is open', async () => {
    const board = JSON.parse(
      await runJarvisTool('listBoard', '{}', 'principal_owner'),
    ) as { ok: boolean; message?: string };
    expect(board.ok).toBe(false);
    expect(board.message).toMatch(/library/i);

    const overview = JSON.parse(
      await runJarvisTool('getBoard', '{}', 'principal_owner'),
    ) as { ok: boolean; message?: string };
    expect(overview.ok).toBe(false);
  });
});

describe('News Folio read tools', () => {
  it('getNewsFolioSummary reports library_closed when no library is open', async () => {
    const summary = JSON.parse(
      await runJarvisTool('getNewsFolioSummary', JSON.stringify({ limit: 5 }), 'principal_owner'),
    ) as {
      ok: boolean;
      emptyState?: string;
      message?: string;
      primary?: string;
      recent?: unknown[];
    };
    expect(summary.ok).toBe(false);
    expect(summary.emptyState).toBe('library_closed');
    expect(summary.primary).toBe('folio');
    expect(summary.message).toMatch(/library/i);
    expect(summary.recent).toEqual([]);
  });

  it('refreshNewsFolio reports library_closed when no library is open', async () => {
    const result = JSON.parse(
      await runJarvisTool('refreshNewsFolio', '{}', 'principal_owner'),
    ) as {
      ok: boolean;
      emptyState?: string;
      message?: string;
    };
    expect(result.ok).toBe(false);
    expect(result.emptyState).toBe('library_closed');
    expect(result.message).toMatch(/library/i);
  });

  it('refreshNewsFolio invokes newsFolioService.refresh, broadcasts mutation, and returns compact bounded summary', async () => {
    const { libraryService } = await import('../libraryService.js');
    const { newsFolioService } = await import('../newsFolioService.js');
    const { libraryWatcher } = await import('../watcher.js');

    const rootSpy = vi.spyOn(libraryService, 'getRoot').mockReturnValue('/tmp/test-lib');
    const notifySpy = vi.spyOn(libraryWatcher, 'notifyMutation').mockImplementation(() => {});
    const refreshSpy = vi.spyOn(newsFolioService, 'refresh').mockResolvedValue({
      ok: true,
      created: 4,
      summary: {
        fetchedSources: 2,
        erroredSources: 1,
        newArticles: 4,
        deduplicatedMerges: 2,
      },
      message: 'Refreshed 2 source(s) · 4 new, 2 deduplicated. 1 source error(s).',
      vault: {
        topics: [],
        sources: [
          {
            id: 'src-1',
            name: 'Tech Wire',
            url: 'https://example.com/feed.xml',
            type: 'rss',
            official: false,
            enabled: true,
            priorityBoost: 0,
            fetchIntervalMinutes: 60,
            lastFetchedAt: '2026-12-09T10:00:00.000Z',
            lastStatus: 'ok',
            notes: '',
            updatedAt: '2026-12-09T10:00:00.000Z',
          },
          {
            id: 'src-2',
            name: 'Broken Feed',
            url: 'https://broken.example.com/feed.xml',
            type: 'rss',
            official: false,
            enabled: true,
            priorityBoost: 0,
            fetchIntervalMinutes: 60,
            lastFetchedAt: '2026-12-09T10:05:00.000Z',
            lastStatus: 'error',
            lastError: 'HTTP 503 Service Unavailable',
            notes: '',
            updatedAt: '2026-12-09T10:05:00.000Z',
          },
        ],
        articles: [
          {
            id: 'art-1',
            canonicalUrl: 'https://example.com/a1',
            title: 'Fresh Story',
            sourceId: 'src-1',
            sourceName: 'Tech Wire',
            officialSource: false,
            publishedAt: '2026-12-09T09:50:00.000Z',
            ingestedAt: '2026-12-09T10:00:00.000Z',
            updatedAt: '2026-12-09T10:00:00.000Z',
            revision: 1,
            topics: ['ai'],
            topicScores: { ai: 10 },
            relevanceScore: 10,
            read: false,
            starred: false,
            excerpt: 'Short excerpt',
            savedContent: 'Full body',
            contentCompleteness: 'full',
            summary: '',
            userNotes: '',
          },
        ],
      },
    });

    try {
      const raw = await runJarvisTool('refreshNewsFolio', '{}', 'principal_owner');
      expect(Buffer.byteLength(raw, 'utf8')).toBeLessThanOrEqual(MAX_JARVIS_TOOL_OUTPUT_BYTES);
      expect(refreshSpy).toHaveBeenCalledTimes(1);
      expect(notifySpy).toHaveBeenCalledWith('news-folio');

      const parsed = JSON.parse(raw) as {
        ok: boolean;
        sourcesChecked: number;
        fetchedSources: number;
        erroredSources: number;
        newItems: number;
        deduplicatedMerges: number;
        totalArticles: number;
        unreadCount: number;
        updatedAt: string;
        errors?: string[];
        message?: string;
      };
      expect(parsed.ok).toBe(true);
      expect(parsed.sourcesChecked).toBe(3);
      expect(parsed.fetchedSources).toBe(2);
      expect(parsed.erroredSources).toBe(1);
      expect(parsed.newItems).toBe(4);
      expect(parsed.deduplicatedMerges).toBe(2);
      expect(parsed.totalArticles).toBe(1);
      expect(parsed.unreadCount).toBe(1);
      expect(parsed.updatedAt).toBe('2026-12-09T10:05:00.000Z');
      expect(parsed.errors).toEqual(['Broken Feed: HTTP 503 Service Unavailable']);
      expect(parsed.message).toMatch(/Refreshed 2 source/);
    } finally {
      rootSpy.mockRestore();
      notifySpy.mockRestore();
      refreshSpy.mockRestore();
    }
  });

  it('refreshNewsFolio surfaces failure cleanly when newsFolioService.refresh returns ok: false', async () => {
    const { libraryService } = await import('../libraryService.js');
    const { newsFolioService } = await import('../newsFolioService.js');
    const { libraryWatcher } = await import('../watcher.js');

    const rootSpy = vi.spyOn(libraryService, 'getRoot').mockReturnValue('/tmp/test-lib');
    const notifySpy = vi.spyOn(libraryWatcher, 'notifyMutation').mockImplementation(() => {});
    const refreshSpy = vi.spyOn(newsFolioService, 'refresh').mockResolvedValue({
      ok: false,
      message: 'Add a source or load starter feeds before refreshing.',
    });

    try {
      const parsed = JSON.parse(
        await runJarvisTool('refreshNewsFolio', '{}', 'principal_owner'),
      ) as { ok: boolean; message?: string };
      expect(parsed.ok).toBe(false);
      expect(parsed.message).toMatch(/source/i);
      expect(notifySpy).not.toHaveBeenCalled();
    } finally {
      rootSpy.mockRestore();
      notifySpy.mockRestore();
      refreshSpy.mockRestore();
    }
  });
});

describe('Live Web Access Jarvis tools', () => {
  it('executes searchWeb through webAccessService and returns structured results', async () => {
    const { webAccessService } = await import('../webAccessService.js');
    const searchSpy = vi.spyOn(webAccessService, 'searchWeb').mockResolvedValue({
      ok: true,
      provider: 'duckduckgo',
      query: 'vitest release',
      fetchedAt: '2026-12-10T00:00:00.000Z',
      results: [
        {
          title: 'Vitest Releases',
          url: 'https://vitest.dev/releases',
          snippet: 'Latest Vitest release notes.',
        },
      ],
    });
    try {
      const parsed = JSON.parse(
        await runJarvisTool('searchWeb', JSON.stringify({ query: 'vitest release', maxResults: 3, freshness: 'week' }), 'principal_owner'),
      ) as { ok: boolean; provider: string; results: Array<{ title: string; url: string }> };
      expect(parsed.ok).toBe(true);
      expect(parsed.provider).toBe('duckduckgo');
      expect(parsed.results[0]?.url).toBe('https://vitest.dev/releases');
      expect(searchSpy).toHaveBeenCalledWith({ query: 'vitest release', maxResults: 3, freshness: 'week' });
    } finally {
      searchSpy.mockRestore();
    }
  });

  it('executes fetchWebPage through webAccessService and blocks SSRF targets without network', async () => {
    const { webAccessService } = await import('../webAccessService.js');
    const fetchSpy = vi.spyOn(webAccessService, 'fetchWebPage').mockResolvedValue({
      ok: true,
      url: 'https://vitest.dev/guide/',
      finalUrl: 'https://vitest.dev/guide/',
      title: 'Getting Started | Vitest',
      text: 'Vitest is a blazing fast unit test framework.',
      truncated: false,
      rendered: false,
      fetchedAt: '2026-12-10T00:00:00.000Z',
    });
    try {
      const parsed = JSON.parse(
        await runJarvisTool('fetchWebPage', JSON.stringify({ url: 'https://vitest.dev/guide/', maxChars: 2000 }), 'principal_owner'),
      ) as { ok: boolean; title: string; text: string; rendered: boolean };
      expect(parsed.ok).toBe(true);
      expect(parsed.title).toBe('Getting Started | Vitest');
      expect(parsed.text).toContain('blazing fast');
      expect(parsed.rendered).toBe(false);
      expect(fetchSpy).toHaveBeenCalledWith({ url: 'https://vitest.dev/guide/', maxChars: 2000 });

      await runJarvisTool(
        'fetchWebPage',
        JSON.stringify({ url: 'https://vitest.dev/guide/', render: true }),
        'principal_owner',
      );
      expect(fetchSpy).toHaveBeenLastCalledWith({ url: 'https://vitest.dev/guide/', render: true });
    } finally {
      fetchSpy.mockRestore();
    }

    // Without mock, SSRF guard blocks localhost immediately before any network call
    const blocked = JSON.parse(
      await runJarvisTool('fetchWebPage', JSON.stringify({ url: 'http://127.0.0.1:8080/internal' }), 'principal_owner'),
    ) as { ok: boolean; code?: string };
    expect(blocked.ok).toBe(false);
    expect(blocked.code).toBe('blocked_ip');
  });

  it('executes navigateWebBrowser for public URLs and blocks unsafe schemes or private hosts', async () => {
    const okExplicit = JSON.parse(
      await runJarvisTool(
        'navigateWebBrowser',
        JSON.stringify({ url: 'https://vitest.dev/guide/' }),
        'principal_owner',
      ),
    ) as { ok: boolean; url?: string; message?: string };
    expect(okExplicit.ok).toBe(true);
    expect(okExplicit.url).toBe('https://vitest.dev/guide/');

    const okAutoHttps = JSON.parse(
      await runJarvisTool(
        'navigateWebBrowser',
        JSON.stringify({ url: 'example.com/docs' }),
        'principal_owner',
      ),
    ) as { ok: boolean; url?: string };
    expect(okAutoHttps.ok).toBe(true);
    expect(okAutoHttps.url).toBe('https://example.com/docs');

    const blockedFile = JSON.parse(
      await runJarvisTool(
        'navigateWebBrowser',
        JSON.stringify({ url: 'file:///C:/Windows/win.ini' }),
        'principal_owner',
      ),
    ) as { ok: boolean; code?: string };
    expect(blockedFile.ok).toBe(false);
    expect(blockedFile.code).toBe('blocked_scheme');

    const blockedJs = JSON.parse(
      await runJarvisTool(
        'navigateWebBrowser',
        JSON.stringify({ url: 'javascript:alert(1)' }),
        'principal_owner',
      ),
    ) as { ok: boolean; code?: string };
    expect(blockedJs.ok).toBe(false);
    expect(blockedJs.code).toBe('blocked_scheme');

    const blockedLocal = JSON.parse(
      await runJarvisTool(
        'navigateWebBrowser',
        JSON.stringify({ url: 'http://localhost:47321/' }),
        'principal_owner',
      ),
    ) as { ok: boolean; code?: string };
    expect(blockedLocal.ok).toBe(false);
    expect(blockedLocal.code).toBe('blocked_host');
  });

  it('executes extractWebPageImages and importWebImage through webAccessService and blocks SSRF targets without network', async () => {
    const { webAccessService } = await import('../webAccessService.js');
    const extractSpy = vi.spyOn(webAccessService, 'extractWebPageImages').mockResolvedValue({
      ok: true,
      url: 'https://example.com/gallery',
      finalUrl: 'https://example.com/gallery',
      title: 'Example Gallery',
      rendered: false,
      images: [
        { url: 'https://cdn.example.com/hero.png', alt: 'Hero Banner', width: 1200, height: 630, source: 'og:image' },
      ],
      fetchedAt: '2026-12-10T00:00:00.000Z',
    });
    const downloadSpy = vi.spyOn(webAccessService, 'downloadWebImage').mockResolvedValue({
      ok: true,
      assetId: 'MMA_WEB_99',
      relativePath: 'media/imports/MMA_WEB_99.png',
      title: 'Hero Banner',
      mimeType: 'image/png',
      sizeBytes: 4096,
      width: 1200,
      height: 630,
      sourceUrl: 'https://cdn.example.com/hero.png',
      pageUrl: 'https://example.com/gallery',
    });
    try {
      const extracted = JSON.parse(
        await runJarvisTool(
          'extractWebPageImages',
          JSON.stringify({ url: 'https://example.com/gallery', maxImages: 8 }),
          'principal_owner',
        ),
      ) as { ok: boolean; images: Array<{ url: string; alt?: string }> };
      expect(extracted.ok).toBe(true);
      expect(extracted.images[0]?.url).toBe('https://cdn.example.com/hero.png');
      expect(extractSpy).toHaveBeenCalledWith({ url: 'https://example.com/gallery', maxImages: 8 });

      const imported = JSON.parse(
        await runJarvisTool(
          'importWebImage',
          JSON.stringify({
            imageUrl: 'https://cdn.example.com/hero.png',
            pageUrl: 'https://example.com/gallery',
            title: 'Hero Banner',
            alt: 'Hero Banner',
            tags: ['hero'],
          }),
          'principal_owner',
        ),
      ) as { ok: boolean; assetId: string; sourceUrl: string };
      expect(imported.ok).toBe(true);
      expect(imported.assetId).toBe('MMA_WEB_99');
      expect(imported.sourceUrl).toBe('https://cdn.example.com/hero.png');
      expect(downloadSpy).toHaveBeenCalledWith({
        imageUrl: 'https://cdn.example.com/hero.png',
        pageUrl: 'https://example.com/gallery',
        title: 'Hero Banner',
        alt: 'Hero Banner',
        tags: ['hero'],
      });
    } finally {
      extractSpy.mockRestore();
      downloadSpy.mockRestore();
    }

    // Without mocks, SSRF guard blocks localhost/private IPs and non-http protocols immediately
    const blockedExtract = JSON.parse(
      await runJarvisTool(
        'extractWebPageImages',
        JSON.stringify({ url: 'http://127.0.0.1:8080/internal' }),
        'principal_owner',
      ),
    ) as { ok: boolean; code?: string };
    expect(blockedExtract.ok).toBe(false);
    expect(blockedExtract.code).toBe('blocked_ip');

    const blockedImport = JSON.parse(
      await runJarvisTool(
        'importWebImage',
        JSON.stringify({ imageUrl: 'file:///etc/passwd' }),
        'principal_owner',
      ),
    ) as { ok: boolean; code?: string };
    expect(blockedImport.ok).toBe(false);
    expect(blockedImport.code).toBe('blocked_scheme');
  });
});
