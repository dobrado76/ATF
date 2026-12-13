/**
 * Pure helpers so Jarvis / operational news read tools can prefer News Folio
 * (workforce/news-folio/) while still merging legacy newsIntelligence feeds/items.
 * Prepare/list/get only — never publish or send.
 */

import type { FolioArticle, FolioSource, FolioTopic, FolioVault } from './types.js';

export type JarvisNewsFeedOrigin = 'folio' | 'intelligence';

export type JarvisNewsFeedRow = {
  id: string;
  title: string;
  url: string;
  enabled: boolean;
  health?: string;
  origin: JarvisNewsFeedOrigin;
  lastFetchedAt?: string | null;
  type?: string;
};

export type JarvisNewsTopicRow = {
  id: string;
  name: string;
  priority: number;
  mode: string;
  sourceIds: string[];
  description?: string;
  origin: 'folio';
};

export type JarvisNewsArticleListRow = {
  id: string;
  title: string;
  sourceId: string;
  sourceName: string;
  topics: string[];
  publishedAt: string;
  ingestedAt?: string;
  starred: boolean;
  read: boolean;
  unread: boolean;
  path?: string;
  canonicalUrl?: string;
  excerpt?: string;
  summary?: string;
  origin: JarvisNewsFeedOrigin;
};

export type JarvisNewsArticleDetail = JarvisNewsArticleListRow & {
  savedContent: string;
  userNotes: string;
  contentCompleteness?: string;
  summaryBasis?: string | null;
};

export type JarvisNewsEmptyState =
  | 'library_closed'
  | 'no_folio_sources_or_topics'
  | 'not_refreshed'
  | 'folio_empty_after_refresh'
  | 'ok';

export type JarvisNewsFolioSummary = {
  emptyState: JarvisNewsEmptyState;
  message: string;
  primary: 'folio';
  topics: JarvisNewsTopicRow[];
  sources: JarvisNewsFeedRow[];
  recent: JarvisNewsArticleListRow[];
  counts: {
    topics: number;
    sources: number;
    articles: number;
    unread: number;
    starred: number;
    intelligenceFeeds: number;
    intelligenceItems: number;
  };
  intelligenceFeeds: JarvisNewsFeedRow[];
  note: string;
};

function normalizeUrl(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, '');
}

function isRecentQuery(query: string | undefined): boolean {
  const q = (query ?? '').trim().toLowerCase();
  return !q || q === 'latest' || q === '*' || q === 'recent' || q === 'all';
}

function articleSortKey(article: FolioArticle): string {
  return article.publishedAt || article.ingestedAt || article.updatedAt || '';
}

export function folioSourceToFeedRow(source: FolioSource): JarvisNewsFeedRow {
  return {
    id: source.id,
    title: source.name,
    url: source.url,
    enabled: source.enabled,
    health: source.lastStatus,
    origin: 'folio',
    lastFetchedAt: source.lastFetchedAt,
    type: source.type,
  };
}

export function folioTopicToRow(topic: FolioTopic): JarvisNewsTopicRow {
  return {
    id: topic.id,
    name: topic.name,
    priority: topic.priority,
    mode: topic.mode,
    sourceIds: topic.sourceIds,
    description: topic.description || undefined,
    origin: 'folio',
  };
}

export function folioArticleToListRow(article: FolioArticle): JarvisNewsArticleListRow {
  return {
    id: article.id,
    title: article.title,
    sourceId: article.sourceId,
    sourceName: article.sourceName,
    topics: article.topics,
    publishedAt: article.publishedAt,
    ingestedAt: article.ingestedAt,
    starred: article.starred,
    read: article.read,
    unread: !article.read,
    path: article.filePath,
    canonicalUrl: article.canonicalUrl,
    excerpt: article.excerpt || undefined,
    summary: article.summary || undefined,
    origin: 'folio',
  };
}

export function folioArticleToDetail(article: FolioArticle): JarvisNewsArticleDetail {
  return {
    ...folioArticleToListRow(article),
    savedContent: article.savedContent,
    userNotes: article.userNotes,
    contentCompleteness: article.contentCompleteness,
    summaryBasis: article.summaryBasis ?? null,
  };
}

export function listFolioFeedRows(vault: FolioVault): JarvisNewsFeedRow[] {
  return vault.sources
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(folioSourceToFeedRow);
}

export function listFolioTopicRows(vault: FolioVault): JarvisNewsTopicRow[] {
  return vault.topics
    .slice()
    .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name))
    .map(folioTopicToRow);
}

export function searchFolioArticles(
  vault: FolioVault,
  input: { query?: string; savedOnly?: boolean; limit?: number } = {},
): JarvisNewsArticleListRow[] {
  const limit = Math.max(1, Math.min(200, Math.floor(input.limit ?? 40)));
  const recent = isRecentQuery(input.query);
  const q = (input.query ?? '').trim().toLowerCase();

  let rows = vault.articles.slice();
  if (input.savedOnly) {
    rows = rows.filter((article) => article.starred);
  }
  if (!recent) {
    rows = rows.filter((article) => {
      const hay = [
        article.title,
        article.sourceName,
        article.excerpt,
        article.summary,
        article.userNotes,
        article.topics.join(' '),
        article.canonicalUrl,
      ]
        .join('\n')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  return rows
    .sort((a, b) => articleSortKey(b).localeCompare(articleSortKey(a)))
    .slice(0, limit)
    .map(folioArticleToListRow);
}

export function mergeNewsFeedRows(input: {
  folioSources: JarvisNewsFeedRow[];
  intelligenceFeeds: Array<{
    id: string;
    title: string;
    url: string;
    enabled: boolean;
    health?: string;
    lastFetchedAt?: string;
  }>;
}): JarvisNewsFeedRow[] {
  const folioUrls = new Set(input.folioSources.map((row) => normalizeUrl(row.url)).filter(Boolean));
  const merged = [...input.folioSources];
  for (const feed of input.intelligenceFeeds) {
    const url = normalizeUrl(feed.url);
    if (url && folioUrls.has(url)) continue;
    merged.push({
      id: feed.id,
      title: feed.title,
      url: feed.url,
      enabled: feed.enabled,
      health: feed.health,
      origin: 'intelligence',
      lastFetchedAt: feed.lastFetchedAt ?? null,
    });
  }
  return merged;
}

export function mergeNewsSearchRows(input: {
  folioItems: JarvisNewsArticleListRow[];
  intelligenceItems: Array<Record<string, unknown>>;
  limit?: number;
}): Array<Record<string, unknown>> {
  const limit = Math.max(1, Math.min(200, Math.floor(input.limit ?? 40)));
  const folioUrls = new Set(
    input.folioItems.map((row) => normalizeUrl(row.canonicalUrl ?? '')).filter(Boolean),
  );
  const folioIds = new Set(input.folioItems.map((row) => row.id));
  const out: Array<Record<string, unknown>> = input.folioItems.map((row) => ({ ...row }));

  for (const item of input.intelligenceItems) {
    if (out.length >= limit) break;
    const id = typeof item.id === 'string' ? item.id : '';
    if (id && folioIds.has(id)) continue;
    const url =
      typeof item.canonicalUrl === 'string'
        ? item.canonicalUrl
        : typeof item.url === 'string'
          ? item.url
          : '';
    if (url && folioUrls.has(normalizeUrl(url))) continue;
    out.push({
      ...item,
      origin: 'intelligence',
      starred: item.saved === true || item.starred === true,
      read: item.read === true,
      unread: item.read !== true,
      sourceName:
        typeof item.sourceName === 'string'
          ? item.sourceName
          : typeof item.feedId === 'string'
            ? item.feedId
            : undefined,
      topics: Array.isArray(item.categories)
        ? item.categories.filter((value): value is string => typeof value === 'string')
        : [],
    });
  }

  return out.slice(0, limit);
}

export function resolveJarvisNewsEmptyState(input: {
  libraryOpen: boolean;
  topics: number;
  sources: number;
  articles: number;
  anySourceFetched?: boolean;
}): JarvisNewsEmptyState {
  if (!input.libraryOpen) return 'library_closed';
  if (input.topics === 0 && input.sources === 0) return 'no_folio_sources_or_topics';
  if (input.articles === 0) {
    return input.anySourceFetched ? 'folio_empty_after_refresh' : 'not_refreshed';
  }
  return 'ok';
}

export function emptyStateMessage(state: JarvisNewsEmptyState, counts?: { sources: number; topics: number }): string {
  switch (state) {
    case 'library_closed':
      return 'Open a library first. News Folio and legacy feeds are unavailable until a library is open.';
    case 'no_folio_sources_or_topics':
      return 'News Folio has no sources or topics yet. Add them in News → Folio (Topics & Sources), or load starter topics.';
    case 'not_refreshed':
      return `News Folio has ${counts?.topics ?? 0} topic(s) and ${counts?.sources ?? 0} source(s), but no articles yet — refresh Folio in News → Folio.`;
    case 'folio_empty_after_refresh':
      return 'News Folio sources were refreshed, but no articles matched your topics right now.';
    case 'ok':
      return 'News Folio is the primary reading store Jarvis uses for news.';
  }
}

export function buildJarvisNewsFolioSummary(input: {
  libraryOpen: boolean;
  vault?: FolioVault | null;
  intelligenceFeeds?: Array<{
    id: string;
    title: string;
    url: string;
    enabled: boolean;
    health?: string;
    lastFetchedAt?: string;
  }>;
  intelligenceItemCount?: number;
  limit?: number;
}): JarvisNewsFolioSummary {
  const limit = Math.max(1, Math.min(50, Math.floor(input.limit ?? 8)));
  const vault = input.vault ?? { topics: [], sources: [], articles: [] };
  const topics = input.libraryOpen ? listFolioTopicRows(vault) : [];
  const sources = input.libraryOpen ? listFolioFeedRows(vault) : [];
  const recent = input.libraryOpen ? searchFolioArticles(vault, { query: 'latest', limit }) : [];
  const intelligenceFeeds = input.libraryOpen
    ? mergeNewsFeedRows({ folioSources: [], intelligenceFeeds: input.intelligenceFeeds ?? [] })
    : [];
  const emptyState = resolveJarvisNewsEmptyState({
    libraryOpen: input.libraryOpen,
    topics: topics.length,
    sources: sources.length,
    articles: vault.articles.length,
    anySourceFetched: vault.sources.some((source) => Boolean(source.lastFetchedAt)),
  });
  const unread = vault.articles.filter((article) => !article.read).length;
  const starred = vault.articles.filter((article) => article.starred).length;

  return {
    emptyState,
    message: emptyStateMessage(emptyState, { sources: sources.length, topics: topics.length }),
    primary: 'folio',
    topics,
    sources,
    recent,
    counts: {
      topics: topics.length,
      sources: sources.length,
      articles: vault.articles.length,
      unread,
      starred,
      intelligenceFeeds: intelligenceFeeds.length,
      intelligenceItems: input.intelligenceItemCount ?? 0,
    },
    intelligenceFeeds,
    note:
      'Jarvis news tools read News → Folio (workforce/news-folio/) first. Legacy All News / Feeds tabs (newsIntelligence) are merged when present. navigateToView /news remains valid. Prepare verbs only — no publish.',
  };
}
