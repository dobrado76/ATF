/** AI News Manager — fetch vs understand are separate cost centres. */

export const NEWS_INTEL_SCHEMA = 'mcc.news-intelligence';
export const NEWS_INTEL_SCHEMA_VERSION = 2;

export type NewsRefreshInterval = '8h' | '12h' | 'manual' | 'custom';

export type NewsAiMode = 'disabled' | 'filtered' | 'full';

export type NewsFeedHealth = 'ok' | 'stale' | 'error' | 'unknown';

export type NewsFeed = {
  id: string;
  title: string;
  url: string;
  siteUrl?: string;
  enabled: boolean;
  folderId?: string;
  tags?: string[];
  /** Minutes override; null uses global interval. */
  fetchIntervalMinutes?: number | null;
  etag?: string;
  lastModified?: string;
  lastFetchedAt?: string;
  lastSuccessAt?: string;
  lastStatus?: number;
  lastError?: string;
  consecutiveFailures?: number;
  cooldownUntil?: string;
  itemCount?: number;
  health?: NewsFeedHealth;
};

export type NewsFolder = {
  id: string;
  title: string;
  parentId?: string;
};

export type NewsInterestProfile = {
  id: string;
  title: string;
  enabled: boolean;
  /** organisation | employee */
  scope: 'organisation' | 'employee';
  employeeId?: string;
  topics: string[];
  keywords: string[];
  entities: string[];
  excludedSubjects: string[];
  preferredFeedIds: string[];
  languages: string[];
  projectIds: string[];
  objectiveIds: string[];
  contextSeedIds: string[];
  relevanceThreshold: number;
  freshnessHours: number;
  createdAt: string;
  updatedAt: string;
};

export type NewsItemRelevance = {
  score: number;
  reasons: string[];
  topicFit?: number;
  strategicSignificance?: number;
  novelty?: number;
  timeliness?: number;
  credibility?: number;
  actionability?: number;
  marketingCandidate: boolean;
  coverageGap?: boolean;
  researchCandidate?: boolean;
  profileIds?: string[];
  analysedAt?: string;
  analysedBy?: 'rules' | 'ai';
  uncertainty?: string;
};

export type NewsItem = {
  id: string;
  feedId: string;
  guid: string;
  title: string;
  author?: string;
  url?: string;
  canonicalUrl?: string;
  summary?: string;
  /** Truncated body when lawfully present in the feed. */
  bodyExcerpt?: string;
  publishedAt?: string;
  updatedAt?: string;
  fetchedAt: string;
  contentFingerprint: string;
  categories?: string[];
  language?: string;
  mediaUrls?: string[];
  duplicateOfId?: string;
  clusterId?: string;
  read?: boolean;
  saved?: boolean;
  archived?: boolean;
  dismissed?: boolean;
  relevance?: NewsItemRelevance;
  analysisStatus?: 'pending' | 'scored' | 'ai_queued' | 'ai_done' | 'skipped';
};

export type NewsDigest = {
  id: string;
  title: string;
  createdAt: string;
  windowLabel: string;
  profileId?: string;
  itemIds: string[];
  markdown: string;
};

export type NewsMetrics = {
  fetchedTotal: number;
  newArticles: number;
  duplicates: number;
  relevantCandidates: number;
  aiEvaluations: number;
  failedFeeds: number;
  lastRefreshAt?: string;
  lastRefreshDurationMs?: number;
};

export type NewsIntelligenceConfig = {
  refreshInterval: NewsRefreshInterval;
  /** Used when refreshInterval is custom (15–10080). */
  customIntervalMinutes?: number;
  aiMode: NewsAiMode;
  aiBudgetPerRefresh: number;
  interestKeywords: string[];
  paused: boolean;
  maxCatchUpRefreshes: number;
  concurrency: number;
};

export type NewsIntelligenceStore = {
  schema: typeof NEWS_INTEL_SCHEMA;
  schemaVersion: typeof NEWS_INTEL_SCHEMA_VERSION;
  config: NewsIntelligenceConfig;
  folders: NewsFolder[];
  feeds: NewsFeed[];
  profiles: NewsInterestProfile[];
  items: NewsItem[];
  digests: NewsDigest[];
  metrics: NewsMetrics;
  updatedAt: string;
};

export function defaultNewsConfig(): NewsIntelligenceConfig {
  return {
    refreshInterval: '12h',
    aiMode: 'filtered',
    aiBudgetPerRefresh: 12,
    interestKeywords: [],
    paused: false,
    maxCatchUpRefreshes: 1,
    concurrency: 3,
  };
}

export function emptyMetrics(): NewsMetrics {
  return {
    fetchedTotal: 0,
    newArticles: 0,
    duplicates: 0,
    relevantCandidates: 0,
    aiEvaluations: 0,
    failedFeeds: 0,
  };
}

export function scheduleSummary(config: NewsIntelligenceConfig): string {
  if (config.paused) return 'News refresh is paused.';
  const refresh =
    config.refreshInterval === '8h'
      ? 'Check feeds approximately 3 times per day.'
      : config.refreshInterval === '12h'
        ? 'Check feeds approximately 2 times per day.'
        : config.refreshInterval === 'custom'
          ? `Check feeds about every ${config.customIntervalMinutes ?? 60} minutes.`
          : 'Feeds refresh only when you run them manually.';
  const ai =
    config.aiMode === 'disabled'
      ? 'AI relevance is off — collect only.'
      : config.aiMode === 'filtered'
        ? 'Only relevant candidates enter AI analysis.'
        : 'All new items may enter AI analysis within budget.';
  return `${refresh} ${ai}`;
}

export function refreshIntervalMinutes(config: NewsIntelligenceConfig): number | null {
  if (config.paused || config.refreshInterval === 'manual') return null;
  if (config.refreshInterval === '8h') return 8 * 60;
  if (config.refreshInterval === '12h') return 12 * 60;
  if (config.refreshInterval === 'custom') {
    const n = config.customIntervalMinutes ?? 60;
    return Math.min(10080, Math.max(15, Math.round(n)));
  }
  return null;
}

export function feedHealth(feed: NewsFeed, now = Date.now()): NewsFeedHealth {
  if (feed.lastError || (feed.consecutiveFailures ?? 0) >= 3) return 'error';
  if (!feed.lastSuccessAt && !feed.lastFetchedAt) return 'unknown';
  const stamp = Date.parse(feed.lastSuccessAt ?? feed.lastFetchedAt ?? '');
  if (!Number.isFinite(stamp)) return 'unknown';
  if (now - stamp > 48 * 60 * 60 * 1000) return 'stale';
  return 'ok';
}
