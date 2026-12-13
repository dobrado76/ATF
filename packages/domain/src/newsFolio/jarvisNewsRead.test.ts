import { describe, expect, it } from 'vitest';
import {
  buildJarvisNewsFolioSummary,
  folioArticleToDetail,
  mergeNewsFeedRows,
  mergeNewsSearchRows,
  resolveJarvisNewsEmptyState,
  searchFolioArticles,
} from './jarvisNewsRead.js';
import type { FolioArticle, FolioSource, FolioTopic, FolioVault } from './types.js';

function topic(partial: Partial<FolioTopic> & Pick<FolioTopic, 'id' | 'name'>): FolioTopic {
  return {
    slug: partial.id,
    priority: 70,
    mode: 'broad',
    notification: 'digest',
    dedicatedView: false,
    includeTerms: [],
    requiredPhrases: [],
    contextTerms: [],
    excludeTerms: [],
    sourceIds: [],
    description: '',
    updatedAt: '2026-12-05T00:00:00.000Z',
    ...partial,
  };
}

function source(partial: Partial<FolioSource> & Pick<FolioSource, 'id' | 'name' | 'url'>): FolioSource {
  return {
    type: 'rss',
    official: false,
    enabled: true,
    priorityBoost: 10,
    fetchIntervalMinutes: 30,
    lastFetchedAt: null,
    lastStatus: 'pending',
    notes: '',
    updatedAt: '2026-12-05T00:00:00.000Z',
    ...partial,
  };
}

function article(partial: Partial<FolioArticle> & Pick<FolioArticle, 'id' | 'title'>): FolioArticle {
  return {
    canonicalUrl: `https://example.com/${partial.id}`,
    sourceId: 'src-1',
    sourceName: 'Demo Wire',
    officialSource: false,
    publishedAt: '2026-12-04T12:00:00.000Z',
    ingestedAt: '2026-12-04T13:00:00.000Z',
    updatedAt: '2026-12-04T13:00:00.000Z',
    revision: 1,
    topics: ['watch'],
    topicScores: { watch: 80 },
    relevanceScore: 80,
    read: false,
    starred: false,
    excerpt: 'Short excerpt',
    savedContent: 'Full saved article body for Jarvis.',
    contentCompleteness: 'full',
    summary: 'TL;DR line',
    userNotes: 'Owner note',
    filePath: `workforce/news-folio/articles/2026-12/${partial.id}.md`,
    ...partial,
  };
}

describe('jarvisNewsRead Folio-backed helpers', () => {
  const vault: FolioVault = {
    topics: [topic({ id: 'watch', name: 'What we watch', priority: 90 })],
    sources: [
      source({
        id: 'src-1',
        name: 'Demo Wire',
        url: 'https://feeds.example.com/demo.xml',
        lastFetchedAt: '2026-12-05T10:00:00.000Z',
        lastStatus: 'ok',
      }),
    ],
    articles: [
      article({
        id: 'art-new',
        title: 'Fresh Folio Story',
        publishedAt: '2026-12-05T09:00:00.000Z',
        starred: true,
      }),
      article({
        id: 'art-old',
        title: 'Older Gauge Note',
        publishedAt: '2026-12-01T09:00:00.000Z',
        read: true,
      }),
    ],
  };

  it('lists recent Folio articles for latest queries and keeps starred/unread/path', () => {
    const rows = searchFolioArticles(vault, { query: 'latest', limit: 10 });
    expect(rows.map((row) => row.id)).toEqual(['art-new', 'art-old']);
    expect(rows[0]).toMatchObject({
      title: 'Fresh Folio Story',
      sourceName: 'Demo Wire',
      topics: ['watch'],
      starred: true,
      unread: true,
      origin: 'folio',
      path: 'workforce/news-folio/articles/2026-12/art-new.md',
    });
  });

  it('searches Folio by title/source/topic and returns full article detail', () => {
    const hits = searchFolioArticles(vault, { query: 'gauge', limit: 5 });
    expect(hits).toHaveLength(1);
    expect(hits[0]?.id).toBe('art-old');
    const detail = folioArticleToDetail(vault.articles[1]!);
    expect(detail.savedContent).toContain('Full saved article body');
    expect(detail.userNotes).toBe('Owner note');
    expect(detail.summary).toBe('TL;DR line');
  });

  it('merges Folio sources ahead of legacy intelligence feeds without emptying Folio content', () => {
    const feeds = mergeNewsFeedRows({
      folioSources: [
        {
          id: 'src-1',
          title: 'Demo Wire',
          url: 'https://feeds.example.com/demo.xml',
          enabled: true,
          origin: 'folio',
        },
      ],
      intelligenceFeeds: [
        {
          id: 'NFEED-1',
          title: 'Demo Wire',
          url: 'https://feeds.example.com/demo.xml/',
          enabled: true,
          health: 'ok',
        },
        {
          id: 'NFEED-2',
          title: 'Legacy Only',
          url: 'https://feeds.example.com/legacy.xml',
          enabled: true,
          health: 'stale',
        },
      ],
    });
    expect(feeds.map((row) => row.id)).toEqual(['src-1', 'NFEED-2']);
    expect(feeds[0]?.origin).toBe('folio');
    expect(feeds[1]?.origin).toBe('intelligence');

    const merged = mergeNewsSearchRows({
      folioItems: searchFolioArticles(vault, { query: 'latest', limit: 10 }),
      intelligenceItems: [
        { id: 'art-new', title: 'dup', url: 'https://example.com/art-new' },
        { id: 'intel-1', title: 'Legacy item', url: 'https://example.com/intel-1', feedId: 'NFEED-2' },
      ],
      limit: 10,
    });
    expect(merged.some((row) => row.id === 'art-new' && row.origin === 'folio')).toBe(true);
    expect(merged.some((row) => row.id === 'intel-1' && row.origin === 'intelligence')).toBe(true);
    expect(merged.filter((row) => row.id === 'art-new')).toHaveLength(1);
  });

  it('builds Folio summary with honest empty states', () => {
    expect(resolveJarvisNewsEmptyState({ libraryOpen: false, topics: 0, sources: 0, articles: 0 })).toBe(
      'library_closed',
    );
    expect(resolveJarvisNewsEmptyState({ libraryOpen: true, topics: 0, sources: 0, articles: 0 })).toBe(
      'no_folio_sources_or_topics',
    );
    expect(
      resolveJarvisNewsEmptyState({
        libraryOpen: true,
        topics: 1,
        sources: 1,
        articles: 0,
        anySourceFetched: false,
      }),
    ).toBe('not_refreshed');
    expect(
      resolveJarvisNewsEmptyState({
        libraryOpen: true,
        topics: 1,
        sources: 1,
        articles: 0,
        anySourceFetched: true,
      }),
    ).toBe('folio_empty_after_refresh');

    const summary = buildJarvisNewsFolioSummary({
      libraryOpen: true,
      vault,
      intelligenceFeeds: [{ id: 'NFEED-2', title: 'Legacy Only', url: 'https://feeds.example.com/legacy.xml', enabled: true }],
      intelligenceItemCount: 3,
      limit: 5,
    });
    expect(summary.emptyState).toBe('ok');
    expect(summary.primary).toBe('folio');
    expect(summary.topics[0]?.name).toBe('What we watch');
    expect(summary.sources[0]?.origin).toBe('folio');
    expect(summary.recent[0]?.id).toBe('art-new');
    expect(summary.counts.articles).toBe(2);
    expect(summary.counts.unread).toBe(1);
    expect(summary.counts.starred).toBe(1);
    expect(summary.intelligenceFeeds).toHaveLength(1);
    expect(summary.message).toMatch(/Folio/i);
  });

  it('never reports empty Folio content when the vault has articles', () => {
    const summary = buildJarvisNewsFolioSummary({ libraryOpen: true, vault, limit: 2 });
    expect(summary.emptyState).toBe('ok');
    expect(summary.recent.length).toBeGreaterThan(0);
    expect(summary.counts.articles).toBeGreaterThan(0);
  });
});
