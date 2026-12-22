import fs from 'node:fs';
import path from 'node:path';
import {
  NEWS_INTEL_SCHEMA,
  NEWS_INTEL_SCHEMA_VERSION,
  defaultNewsConfig,
  emptyMetrics,
  feedHealth,
  type NewsAiMode,
  type NewsFeed,
  type NewsFolder,
  type NewsIntelligenceConfig,
  type NewsIntelligenceStore,
  type NewsInterestProfile,
  type NewsItem,
  type NewsRefreshInterval,
} from './types.js';
import { applyDeduplication } from './dedupe.js';
import { renameSyncWithRetry } from '../atomicWriteText.js';

export function newsIntelPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'news-intelligence', 'registry.json');
}

export function emptyNewsStore(now: string): NewsIntelligenceStore {
  return {
    schema: NEWS_INTEL_SCHEMA,
    schemaVersion: NEWS_INTEL_SCHEMA_VERSION,
    config: defaultNewsConfig(),
    folders: [],
    feeds: [],
    profiles: [],
    items: [],
    digests: [],
    metrics: emptyMetrics(),
    updatedAt: now,
  };
}

export function readNewsStore(libraryRoot: string, now = new Date().toISOString()): NewsIntelligenceStore {
  const file = newsIntelPath(libraryRoot);
  if (!fs.existsSync(file)) return emptyNewsStore(now);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<NewsIntelligenceStore> & {
      feeds?: NewsFeed[];
      items?: NewsItem[];
    };
    return migrateStore(raw, now);
  } catch {
    return emptyNewsStore(now);
  }
}

export function writeNewsStore(libraryRoot: string, store: NewsIntelligenceStore): void {
  const file = newsIntelPath(libraryRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  const next: NewsIntelligenceStore = {
    ...store,
    schema: NEWS_INTEL_SCHEMA,
    schemaVersion: NEWS_INTEL_SCHEMA_VERSION,
    feeds: store.feeds.map((feed) => ({ ...feed, health: feedHealth(feed) })),
  };
  fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  renameSyncWithRetry(temp, file);
}

function migrateStore(raw: Partial<NewsIntelligenceStore>, now: string): NewsIntelligenceStore {
  const base = emptyNewsStore(now);
  return {
    ...base,
    config: normaliseConfig(raw.config),
    folders: Array.isArray(raw.folders) ? raw.folders : [],
    feeds: Array.isArray(raw.feeds) ? raw.feeds : [],
    profiles: Array.isArray(raw.profiles) ? raw.profiles.map(normaliseProfile) : [],
    items: Array.isArray(raw.items) ? raw.items.slice(0, 3000) : [],
    digests: Array.isArray(raw.digests) ? raw.digests.slice(0, 40) : [],
    metrics: { ...emptyMetrics(), ...(raw.metrics ?? {}) },
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  };
}

export function normaliseConfig(raw: Partial<NewsIntelligenceConfig> | undefined): NewsIntelligenceConfig {
  const base = defaultNewsConfig();
  if (!raw) return base;
  const refresh: NewsRefreshInterval =
    raw.refreshInterval === '8h' ||
    raw.refreshInterval === '12h' ||
    raw.refreshInterval === 'manual' ||
    raw.refreshInterval === 'custom'
      ? raw.refreshInterval
      : base.refreshInterval;
  const aiMode: NewsAiMode =
    raw.aiMode === 'disabled' || raw.aiMode === 'filtered' || raw.aiMode === 'full'
      ? raw.aiMode
      : base.aiMode;
  return {
    refreshInterval: refresh,
    customIntervalMinutes:
      typeof raw.customIntervalMinutes === 'number'
        ? Math.min(10080, Math.max(15, Math.round(raw.customIntervalMinutes)))
        : base.customIntervalMinutes,
    aiMode,
    aiBudgetPerRefresh:
      typeof raw.aiBudgetPerRefresh === 'number' && Number.isFinite(raw.aiBudgetPerRefresh)
        ? Math.min(100, Math.max(0, Math.round(raw.aiBudgetPerRefresh)))
        : base.aiBudgetPerRefresh,
    interestKeywords: Array.isArray(raw.interestKeywords)
      ? raw.interestKeywords.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 40)
      : [],
    paused: raw.paused === true,
    maxCatchUpRefreshes:
      typeof raw.maxCatchUpRefreshes === 'number'
        ? Math.min(3, Math.max(0, Math.round(raw.maxCatchUpRefreshes)))
        : base.maxCatchUpRefreshes,
    concurrency:
      typeof raw.concurrency === 'number' ? Math.min(8, Math.max(1, Math.round(raw.concurrency))) : base.concurrency,
  };
}

function normaliseProfile(raw: NewsInterestProfile): NewsInterestProfile {
  return {
    ...raw,
    topics: raw.topics ?? [],
    keywords: raw.keywords ?? [],
    entities: raw.entities ?? [],
    excludedSubjects: raw.excludedSubjects ?? [],
    preferredFeedIds: raw.preferredFeedIds ?? [],
    languages: raw.languages ?? [],
    projectIds: raw.projectIds ?? [],
    objectiveIds: raw.objectiveIds ?? [],
    contextSeedIds: raw.contextSeedIds ?? [],
    relevanceThreshold: typeof raw.relevanceThreshold === 'number' ? raw.relevanceThreshold : 18,
    freshnessHours: typeof raw.freshnessHours === 'number' ? raw.freshnessHours : 72,
    scope: raw.scope === 'employee' ? 'employee' : 'organisation',
    enabled: raw.enabled !== false,
  };
}

export function upsertFeed(store: NewsIntelligenceStore, feed: NewsFeed, now: string): NewsIntelligenceStore {
  const feeds = store.feeds.filter((row) => row.id !== feed.id);
  feeds.push({ ...feed, health: feedHealth(feed) });
  return { ...store, feeds, updatedAt: now };
}

export function upsertFolder(store: NewsIntelligenceStore, folder: NewsFolder, now: string): NewsIntelligenceStore {
  const folders = store.folders.filter((row) => row.id !== folder.id);
  folders.push(folder);
  return { ...store, folders, updatedAt: now };
}

export function upsertProfile(store: NewsIntelligenceStore, profile: NewsInterestProfile, now: string): NewsIntelligenceStore {
  const profiles = store.profiles.filter((row) => row.id !== profile.id);
  profiles.push(normaliseProfile(profile));
  return { ...store, profiles, updatedAt: now };
}

export function mergeFetchedItems(
  store: NewsIntelligenceStore,
  feedId: string,
  incoming: NewsItem[],
  now: string,
): { store: NewsIntelligenceStore; newCount: number; duplicateCount: number } {
  const byKey = new Map(store.items.map((item) => [`${item.feedId}:${item.guid}`, item]));
  let newCount = 0;
  for (const item of incoming) {
    const key = `${item.feedId}:${item.guid}`;
    const prior = byKey.get(key);
    if (prior) {
      byKey.set(key, {
        ...prior,
        ...item,
        read: prior.read,
        saved: prior.saved,
        archived: prior.archived,
        dismissed: prior.dismissed,
        relevance: prior.relevance?.analysedBy === 'ai' ? prior.relevance : item.relevance,
      });
    } else {
      newCount += 1;
      byKey.set(key, item);
    }
  }
  const merged = [...byKey.values()]
    .sort((a, b) => (b.publishedAt ?? b.fetchedAt).localeCompare(a.publishedAt ?? a.fetchedAt))
    .slice(0, 3000);
  const { items, duplicateCount } = applyDeduplication(merged);
  return {
    store: {
      ...store,
      items,
      updatedAt: now,
      metrics: {
        ...store.metrics,
        newArticles: store.metrics.newArticles + newCount,
        duplicates: store.metrics.duplicates + duplicateCount,
        fetchedTotal: store.metrics.fetchedTotal + incoming.length,
      },
    },
    newCount,
    duplicateCount,
  };
}

export function searchNewsItems(
  store: NewsIntelligenceStore,
  query: string,
  options?: { savedOnly?: boolean; unreadOnly?: boolean; feedId?: string; limit?: number },
): NewsItem[] {
  const q = query.trim().toLowerCase();
  return store.items
    .filter((item) => {
      if (item.dismissed) return false;
      if (options?.savedOnly && !item.saved) return false;
      if (options?.unreadOnly && item.read) return false;
      if (options?.feedId && item.feedId !== options.feedId) return false;
      if (!q) return true;
      const hay = `${item.title}\n${item.summary ?? ''}\n${item.author ?? ''}`.toLowerCase();
      return hay.includes(q);
    })
    .slice(0, options?.limit ?? 100);
}
