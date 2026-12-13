import { describe, expect, it, vi } from 'vitest';

const folioVault = {
  topics: [
    {
      id: 'watch',
      name: 'What we watch',
      slug: 'watch',
      priority: 90,
      mode: 'broad' as const,
      notification: 'digest' as const,
      dedicatedView: false,
      includeTerms: [] as string[],
      requiredPhrases: [] as string[],
      contextTerms: [] as string[],
      excludeTerms: [] as string[],
      sourceIds: ['src-1'],
      description: 'Demo topic',
      updatedAt: '2026-12-05T00:00:00.000Z',
    },
  ],
  sources: [
    {
      id: 'src-1',
      name: 'Demo Wire',
      url: 'https://feeds.example.com/demo.xml',
      type: 'rss' as const,
      official: true,
      enabled: true,
      priorityBoost: 20,
      fetchIntervalMinutes: 30,
      lastFetchedAt: '2026-12-05T10:00:00.000Z',
      lastStatus: 'ok' as const,
      notes: '',
      updatedAt: '2026-12-05T00:00:00.000Z',
    },
  ],
  articles: [
    {
      id: 'art-folio-1',
      canonicalUrl: 'https://example.com/art-folio-1',
      title: 'Folio-only Story',
      sourceId: 'src-1',
      sourceName: 'Demo Wire',
      officialSource: true,
      publishedAt: '2026-12-05T09:00:00.000Z',
      ingestedAt: '2026-12-05T09:30:00.000Z',
      updatedAt: '2026-12-05T09:30:00.000Z',
      revision: 1,
      topics: ['watch'],
      topicScores: { watch: 88 },
      relevanceScore: 88,
      read: false,
      starred: true,
      excerpt: 'Excerpt from Folio vault',
      savedContent: 'Full Folio article body for Jarvis.',
      contentCompleteness: 'full' as const,
      summary: 'TL;DR Folio',
      userNotes: 'Owner note on Folio article',
      filePath: 'workforce/news-folio/articles/2026-12/art-folio-1.md',
    },
  ],
};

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

vi.mock('../newsFolioService.js', () => ({
  newsFolioService: {
    overview: () => ({
      ok: true as const,
      vault: folioVault,
      vaultDir: 'workforce/news-folio',
      message: '1 topic(s), 1 unread.',
    }),
  },
}));

vi.mock('../newsIntelligenceService.js', () => ({
  newsIntelligenceService: {
    overview: () => ({
      ok: true as const,
      store: {
        feeds: [],
        items: [],
        profiles: [],
        folders: [],
        digests: [],
        config: {},
        metrics: {},
      },
      scheduleSummary: 'manual',
      message: '0 feed(s); 0 item(s).',
    }),
    search: () => ({ ok: true as const, items: [] }),
  },
}));

vi.mock('../libraryService.js', () => ({
  libraryService: {
    getRoot: () => 'C:/tmp/folio-lib',
    query: () => [],
    get: () => null,
    create: () => ({ ok: false, message: 'unused' }),
    save: () => ({ ok: false, message: 'unused' }),
    getRecordsByTypeReadonly: () => [],
  },
}));

vi.mock('../taskService.js', () => ({
  taskService: { transition: () => ({ ok: false, reason: 'unused' }) },
}));

vi.mock('../soeIpc.js', () => ({
  soeService: {
    list: () => [],
    section: () => ({ ok: false, message: 'unused' }),
    createRecord: () => ({ ok: false, message: 'unused' }),
    saveRecord: () => ({ ok: false, message: 'unused' }),
  },
}));

vi.mock('../channelIntelligenceService.js', () => ({
  channelIntelligenceService: {
    overview: () => ({ ok: false, message: 'unused' }),
    analyseGaps: () => ({ ok: false, message: 'unused' }),
    setOpportunityStatus: () => ({ ok: false, message: 'unused' }),
  },
}));

vi.mock('../marketingCampaignEngineService.js', () => ({
  marketingCampaignEngineService: {
    overview: () => ({ ok: false, message: 'unused' }),
    propose: () => ({ ok: false, message: 'unused' }),
    prepareTopOpportunities: () => ({ ok: false, message: 'unused' }),
    writeItem: () => ({ ok: false, message: 'unused' }),
    submitItemsForApproval: () => ({ ok: false, message: 'unused' }),
    attachEditorialMaterial: () => ({ ok: false, message: 'unused' }),
  },
}));

vi.mock('./skillsBankService.js', () => ({
  skillsBankService: {
    list: () => ({ ok: false, message: 'unused' }),
    get: () => ({ ok: false, message: 'unused' }),
  },
}));

vi.mock('./editorialLoopService.js', () => ({
  editorialLoopService: {
    startCycle: async () => ({ ok: false, message: 'unused' }),
  },
}));

import { buildOperationalWorkspaceView } from './operationalWorkspace.js';

describe('buildOperationalWorkspaceView news Folio adapter', () => {
  it('returns Folio vault sources/articles when intelligence store is empty', () => {
    const view = buildOperationalWorkspaceView();

    const feeds = view.listNewsFeeds?.() ?? [];
    expect(feeds.length).toBeGreaterThan(0);
    expect(feeds.some((feed) => feed.id === 'src-1' && feed.origin === 'folio')).toBe(true);
    expect(feeds.every((feed) => feed.origin !== 'intelligence')).toBe(true);

    const topics = view.listNewsTopics?.() ?? [];
    expect(topics.some((topic) => topic.id === 'watch')).toBe(true);

    const items = view.searchNews?.({ query: 'latest', limit: 10 }) ?? [];
    expect(items.some((item) => item.id === 'art-folio-1' && item.origin === 'folio')).toBe(true);
    expect(items[0]).toMatchObject({
      title: 'Folio-only Story',
      sourceName: 'Demo Wire',
      starred: true,
      unread: true,
      path: 'workforce/news-folio/articles/2026-12/art-folio-1.md',
    });

    const detail = view.getNewsItem?.('art-folio-1');
    expect(detail).toMatchObject({
      id: 'art-folio-1',
      origin: 'folio',
      savedContent: 'Full Folio article body for Jarvis.',
      userNotes: 'Owner note on Folio article',
      summary: 'TL;DR Folio',
    });
  });
});
