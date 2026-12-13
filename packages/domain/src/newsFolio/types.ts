/** NewsFolio vault records. The library Markdown is the store. Firebase is not. */

export type FolioTopicMode = 'product-tracker' | 'broad';
export type FolioNotification = 'immediate' | 'digest' | 'silent';
export type FolioSourceType = 'rss' | 'atom' | 'json';
export type FolioSourceStatus = 'ok' | 'error' | 'pending';
export type FolioContentCompleteness = 'full' | 'excerpt' | 'headline-only';
export type FolioSummaryBasis = 'full-text' | 'excerpt-only' | 'headline-only';

export type FolioTopic = {
  id: string;
  name: string;
  slug: string;
  priority: number;
  mode: FolioTopicMode;
  notification: FolioNotification;
  dedicatedView: boolean;
  includeTerms: string[];
  requiredPhrases: string[];
  contextTerms: string[];
  excludeTerms: string[];
  sourceIds: string[];
  description: string;
  updatedAt: string;
  filePath?: string;
};

export type FolioSource = {
  id: string;
  name: string;
  url: string;
  type: FolioSourceType;
  official: boolean;
  enabled: boolean;
  priorityBoost: number;
  fetchIntervalMinutes: number;
  lastFetchedAt: string | null;
  lastStatus: FolioSourceStatus;
  lastError?: string;
  etag?: string;
  lastModified?: string;
  notes: string;
  updatedAt: string;
  filePath?: string;
};

export type FolioArticle = {
  id: string;
  canonicalUrl: string;
  title: string;
  sourceId: string;
  sourceName: string;
  officialSource: boolean;
  publishedAt: string;
  ingestedAt: string;
  updatedAt: string;
  revision: number;
  topics: string[];
  topicScores: Record<string, number>;
  relevanceScore: number;
  read: boolean;
  starred: boolean;
  imageUrl?: string;
  excerpt: string;
  savedContent: string;
  contentCompleteness: FolioContentCompleteness;
  summary: string;
  summaryBasis?: FolioSummaryBasis | null;
  summaryModel?: string | null;
  summaryGeneratedAt?: string | null;
  userNotes: string;
  filePath?: string;
  extraMarkdown?: string;
  extraFrontmatter?: Record<string, unknown>;
};

export type FolioVault = {
  topics: FolioTopic[];
  sources: FolioSource[];
  articles: FolioArticle[];
};

export type FetchedFolioItem = {
  title: string;
  url: string;
  publishedAt: string;
  excerpt: string;
  content: string;
  contentCompleteness?: FolioContentCompleteness;
  imageUrl?: string;
};

export type FolioRefreshSummary = {
  fetchedSources: number;
  erroredSources: number;
  newArticles: number;
  deduplicatedMerges: number;
};
