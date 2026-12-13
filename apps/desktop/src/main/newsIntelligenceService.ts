import { randomUUID } from 'node:crypto';
import {
  applyRuleRelevance,
  assertSafeRedirectChain,
  assertSafeRemoteUrl,
  buildNewsDigest,
  conditionalHeaders,
  discoverFeedUrls,
  exportOpml,
  feedHealth,
  mergeFetchedItems,
  normaliseConfig,
  outlinesToFeedDrafts,
  parseFeedXml,
  parseOpml,
  proposeNewsActions,
  readNewsStore,
  refreshIntervalMinutes,
  scheduleSummary,
  searchNewsItems,
  selectForAiAnalysis,
  toNewsItems,
  upsertFeed,
  upsertFolder,
  upsertProfile,
  writeNewsStore,
  type DigestWindow,
  type NewsFeed,
  type NewsFolder,
  type NewsIntelligenceConfig,
  type NewsIntelligenceStore,
  type NewsInterestProfile,
  type NewsItem,
} from '@mmg/domain/newsIntelligence';
import { libraryService } from './libraryService.js';
import { libraryWatcher } from './watcher.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

function notify(reason: string): void {
  libraryWatcher.notifyMutation(reason);
}

async function mapPool<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let index = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await fn(items[current]!);
    }
  });
  await Promise.all(workers);
  return results;
}

export const newsIntelligenceService = {
  overview(): Result<{ store: NewsIntelligenceStore; scheduleSummary: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readNewsStore(root);
    return {
      ok: true,
      store,
      scheduleSummary: scheduleSummary(store.config),
      message: `${store.feeds.filter((f) => f.enabled).length} feed(s); ${store.items.filter((i) => !i.dismissed && !i.archived).length} item(s).`,
    };
  },

  setConfig(input: Partial<NewsIntelligenceConfig>): Result<{ store: NewsIntelligenceStore; scheduleSummary: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readNewsStore(root, now);
    store = { ...store, config: normaliseConfig({ ...store.config, ...input }), updatedAt: now };
    writeNewsStore(root, store);
    notify('news-config');
    return { ok: true, store, scheduleSummary: scheduleSummary(store.config), message: scheduleSummary(store.config) };
  },

  upsertFeed(input: {
    id?: string;
    title: string;
    url: string;
    siteUrl?: string;
    enabled?: boolean;
    folderId?: string;
    tags?: string[];
    fetchIntervalMinutes?: number | null;
  }): Result<{ store: NewsIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const safe = assertSafeRemoteUrl(input.url);
    if (!safe.ok) return safe;
    const now = new Date().toISOString();
    let store = readNewsStore(root, now);
    const existing = input.id ? store.feeds.find((f) => f.id === input.id) : undefined;
    const feed: NewsFeed = {
      id: existing?.id || input.id?.trim() || newId('NFEED'),
      title: input.title.trim() || safe.url.hostname,
      url: safe.url.toString(),
      ...(input.siteUrl ? { siteUrl: input.siteUrl.trim() } : existing?.siteUrl ? { siteUrl: existing.siteUrl } : {}),
      enabled: input.enabled ?? existing?.enabled ?? true,
      ...(input.folderId || existing?.folderId ? { folderId: input.folderId ?? existing?.folderId } : {}),
      ...(input.tags || existing?.tags ? { tags: input.tags ?? existing?.tags } : {}),
      fetchIntervalMinutes: input.fetchIntervalMinutes === undefined ? existing?.fetchIntervalMinutes : input.fetchIntervalMinutes,
      etag: existing?.etag,
      lastModified: existing?.lastModified,
      lastFetchedAt: existing?.lastFetchedAt,
      lastSuccessAt: existing?.lastSuccessAt,
      lastStatus: existing?.lastStatus,
      lastError: existing?.lastError,
      consecutiveFailures: existing?.consecutiveFailures,
      itemCount: existing?.itemCount,
    };
    store = upsertFeed(store, feed, now);
    writeNewsStore(root, store);
    notify('news-feed');
    return { ok: true, store, message: `Saved feed “${feed.title}”.` };
  },

  removeFeed(id: string): Result<{ store: NewsIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readNewsStore(root, now);
    store = {
      ...store,
      feeds: store.feeds.filter((row) => row.id !== id),
      items: store.items.filter((row) => row.feedId !== id),
      updatedAt: now,
    };
    writeNewsStore(root, store);
    notify('news-feed-removed');
    return { ok: true, store, message: 'Feed removed.' };
  },

  upsertFolder(input: { id?: string; title: string; parentId?: string }): Result<{ store: NewsIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readNewsStore(root, now);
    const folder: NewsFolder = {
      id: input.id?.trim() || newId('NFOLDER'),
      title: input.title.trim() || 'Folder',
      ...(input.parentId ? { parentId: input.parentId } : {}),
    };
    store = upsertFolder(store, folder, now);
    writeNewsStore(root, store);
    notify('news-folder');
    return { ok: true, store, message: `Saved folder “${folder.title}”.` };
  },

  upsertProfile(input: Partial<NewsInterestProfile> & { title: string }): Result<{ store: NewsIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readNewsStore(root, now);
    const existing = input.id ? store.profiles.find((p) => p.id === input.id) : undefined;
    const profile: NewsInterestProfile = {
      id: existing?.id || input.id || newId('NPROF'),
      title: input.title.trim(),
      enabled: input.enabled ?? existing?.enabled ?? true,
      scope: input.scope ?? existing?.scope ?? 'organisation',
      employeeId: input.employeeId ?? existing?.employeeId,
      topics: input.topics ?? existing?.topics ?? [],
      keywords: input.keywords ?? existing?.keywords ?? [],
      entities: input.entities ?? existing?.entities ?? [],
      excludedSubjects: input.excludedSubjects ?? existing?.excludedSubjects ?? [],
      preferredFeedIds: input.preferredFeedIds ?? existing?.preferredFeedIds ?? [],
      languages: input.languages ?? existing?.languages ?? [],
      projectIds: input.projectIds ?? existing?.projectIds ?? [],
      objectiveIds: input.objectiveIds ?? existing?.objectiveIds ?? [],
      contextSeedIds: input.contextSeedIds ?? existing?.contextSeedIds ?? [],
      relevanceThreshold: input.relevanceThreshold ?? existing?.relevanceThreshold ?? 18,
      freshnessHours: input.freshnessHours ?? existing?.freshnessHours ?? 72,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    store = upsertProfile(store, profile, now);
    writeNewsStore(root, store);
    notify('news-profile');
    return { ok: true, store, message: `Saved interest profile “${profile.title}”.` };
  },

  removeProfile(id: string): Result<{ store: NewsIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readNewsStore(root, now);
    store = { ...store, profiles: store.profiles.filter((p) => p.id !== id), updatedAt: now };
    writeNewsStore(root, store);
    notify('news-profile-removed');
    return { ok: true, store, message: 'Profile removed.' };
  },

  importOpml(xml: string): Result<{ store: NewsIntelligenceStore; imported: number; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const drafts = outlinesToFeedDrafts(parseOpml(xml));
    if (!drafts.length) return { ok: false, message: 'No RSS outlines found in OPML.' };
    const now = new Date().toISOString();
    let store = readNewsStore(root, now);
    let imported = 0;
    for (const draft of drafts) {
      const safe = assertSafeRemoteUrl(draft.url);
      if (!safe.ok) continue;
      if (store.feeds.some((f) => f.url === safe.url.toString())) continue;
      let folderId: string | undefined;
      if (draft.folderTitle) {
        const existingFolder = store.folders.find((f) => f.title === draft.folderTitle);
        if (existingFolder) folderId = existingFolder.id;
        else {
          const folder = { id: newId('NFOLDER'), title: draft.folderTitle };
          store = upsertFolder(store, folder, now);
          folderId = folder.id;
        }
      }
      store = upsertFeed(
        store,
        {
          id: newId('NFEED'),
          title: draft.title,
          url: safe.url.toString(),
          ...(draft.siteUrl ? { siteUrl: draft.siteUrl } : {}),
          enabled: true,
          ...(folderId ? { folderId } : {}),
        },
        now,
      );
      imported += 1;
    }
    writeNewsStore(root, store);
    notify('news-opml-import');
    return { ok: true, store, imported, message: `Imported ${imported} feed(s).` };
  },

  exportOpml(): Result<{ opml: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readNewsStore(root);
    return {
      ok: true,
      opml: exportOpml({ title: 'MCC News feeds', feeds: store.feeds, folders: store.folders }),
      message: `Exported ${store.feeds.length} feed(s).`,
    };
  },

  async discoverFromSite(pageUrl: string): Promise<Result<{ urls: string[]; message: string }>> {
    const safe = assertSafeRemoteUrl(pageUrl);
    if (!safe.ok) return safe;
    try {
      const response = await fetch(safe.url.toString(), {
        headers: { Accept: 'text/html', 'User-Agent': 'Business-Control-Centre-News/1.0' },
        redirect: 'follow',
        signal: AbortSignal.timeout(15_000),
      });
      const finalCheck = assertSafeRedirectChain(response.url);
      if (!finalCheck.ok) return finalCheck;
      if (!response.ok) return { ok: false, message: `HTTP ${response.status}` };
      const html = await response.text();
      const urls = discoverFeedUrls(html, response.url).filter((url) => assertSafeRemoteUrl(url).ok);
      return { ok: true, urls, message: urls.length ? `Found ${urls.length} feed candidate(s).` : 'No feed links found on that page.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Discovery failed' };
    }
  },

  async refreshFeed(feedId?: string): Promise<Result<{ store: NewsIntelligenceStore; fetched: number; notModified: number; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const started = Date.now();
    const now = new Date().toISOString();
    let store = readNewsStore(root, now);
    const targets = store.feeds.filter((feed) => feed.enabled && (!feedId || feed.id === feedId));
    if (!targets.length) return { ok: false, message: 'No enabled feeds to refresh.' };

    let fetched = 0;
    let notModified = 0;
    let failedFeeds = 0;

    const results = await mapPool(targets, store.config.concurrency, async (feed) => {
      if (feed.cooldownUntil && Date.parse(feed.cooldownUntil) > Date.now()) {
        return { feed, kind: 'cooldown' as const };
      }
      const safe = assertSafeRemoteUrl(feed.url);
      if (!safe.ok) return { feed, kind: 'error' as const, error: safe.message };
      try {
        const response = await fetch(safe.url.toString(), {
          headers: conditionalHeaders(feed),
          redirect: 'follow',
          signal: AbortSignal.timeout(20_000),
        });
        const redirectCheck = assertSafeRedirectChain(response.url);
        if (!redirectCheck.ok) return { feed, kind: 'error' as const, error: redirectCheck.message };
        const etag = response.headers.get('etag') ?? undefined;
        const lastModified = response.headers.get('last-modified') ?? undefined;
        if (response.status === 304) {
          return { feed, kind: 'notModified' as const, etag, lastModified, status: 304 };
        }
        if (!response.ok) {
          return { feed, kind: 'error' as const, error: `HTTP ${response.status}`, status: response.status };
        }
        const body = await response.text();
        const parsed = await parseFeedXml(body);
        let items = toNewsItems(feed.id, parsed.items, now, parsed.language);
        items = applyRuleRelevance(items, store.config.interestKeywords, now, store.profiles);
        return {
          feed,
          kind: 'ok' as const,
          etag,
          lastModified,
          status: response.status,
          items,
          feedTitle: parsed.title,
          siteUrl: parsed.link,
        };
      } catch (error) {
        return { feed, kind: 'error' as const, error: error instanceof Error ? error.message : 'Fetch failed' };
      }
    });

    for (const result of results) {
      if (result.kind === 'cooldown') continue;
      if (result.kind === 'notModified') {
        notModified += 1;
        store = upsertFeed(
          store,
          {
            ...result.feed,
            lastFetchedAt: now,
            lastSuccessAt: now,
            lastStatus: result.status,
            lastError: undefined,
            consecutiveFailures: 0,
            etag: result.etag ?? result.feed.etag,
            lastModified: result.lastModified ?? result.feed.lastModified,
            health: 'ok',
          },
          now,
        );
        continue;
      }
      if (result.kind === 'error') {
        failedFeeds += 1;
        const failures = (result.feed.consecutiveFailures ?? 0) + 1;
        store = upsertFeed(
          store,
          {
            ...result.feed,
            lastFetchedAt: now,
            lastStatus: result.status,
            lastError: result.error,
            consecutiveFailures: failures,
            cooldownUntil: new Date(Date.now() + Math.min(60, failures * 5) * 60_000).toISOString(),
            health: 'error',
          },
          now,
        );
        continue;
      }
      const merged = mergeFetchedItems(store, result.feed.id, result.items, now);
      store = merged.store;
      fetched += result.items.length;
      store = upsertFeed(
        store,
        {
          ...result.feed,
          title: result.feed.title || result.feedTitle || result.feed.url,
          ...(result.siteUrl && !result.feed.siteUrl ? { siteUrl: result.siteUrl } : {}),
          lastFetchedAt: now,
          lastSuccessAt: now,
          lastStatus: result.status,
          lastError: undefined,
          consecutiveFailures: 0,
          cooldownUntil: undefined,
          etag: result.etag ?? result.feed.etag,
          lastModified: result.lastModified ?? result.feed.lastModified,
          itemCount: result.items.length,
          health: feedHealth({ ...result.feed, lastSuccessAt: now, consecutiveFailures: 0 }),
        },
        now,
      );
    }

    const forAi = selectForAiAnalysis(store.items, store.config.aiMode, store.config.aiBudgetPerRefresh);
    if (forAi.length && store.config.aiMode !== 'disabled') {
      store = {
        ...store,
        items: store.items.map((item) => {
          if (!forAi.some((row) => row.id === item.id)) return item;
          return {
            ...item,
            analysisStatus: 'ai_queued',
            relevance: {
              ...(item.relevance ?? { score: 0, reasons: [], marketingCandidate: false }),
              reasons: [...(item.relevance?.reasons ?? []), 'Queued for AI relevance (budgeted)'],
              analysedAt: now,
            },
          };
        }),
        metrics: {
          ...store.metrics,
          aiEvaluations: store.metrics.aiEvaluations + forAi.length,
          relevantCandidates: store.metrics.relevantCandidates + forAi.length,
        },
        updatedAt: now,
      };
    }

    store = {
      ...store,
      metrics: {
        ...store.metrics,
        failedFeeds: store.metrics.failedFeeds + failedFeeds,
        lastRefreshAt: now,
        lastRefreshDurationMs: Date.now() - started,
      },
      updatedAt: now,
    };
    writeNewsStore(root, store);
    notify('news-refresh');
    return {
      ok: true,
      store,
      fetched,
      notModified,
      message: `Fetched ${fetched} item(s); ${notModified} unchanged; ${failedFeeds} failed.`,
    };
  },

  setItemFlags(input: {
    id: string;
    saved?: boolean;
    dismissed?: boolean;
    read?: boolean;
    archived?: boolean;
  }): Result<{ store: NewsIntelligenceStore; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readNewsStore(root, now);
    store = {
      ...store,
      items: store.items.map((item) =>
        item.id === input.id
          ? {
              ...item,
              ...(typeof input.saved === 'boolean' ? { saved: input.saved } : {}),
              ...(typeof input.dismissed === 'boolean' ? { dismissed: input.dismissed } : {}),
              ...(typeof input.read === 'boolean' ? { read: input.read } : {}),
              ...(typeof input.archived === 'boolean' ? { archived: input.archived } : {}),
            }
          : item,
      ),
      updatedAt: now,
    };
    writeNewsStore(root, store);
    notify('news-item-flags');
    return { ok: true, store, message: 'Updated.' };
  },

  search(input: { query?: string; savedOnly?: boolean; unreadOnly?: boolean; feedId?: string; limit?: number }): Result<{ items: NewsItem[]; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readNewsStore(root);
    const items = searchNewsItems(store, input.query ?? '', input);
    return { ok: true, items, message: `${items.length} result(s).` };
  },

  createDigest(input: { window?: DigestWindow; profileId?: string }): Result<{ store: NewsIntelligenceStore; digest: ReturnType<typeof buildNewsDigest>; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readNewsStore(root, now);
    const profile = input.profileId ? store.profiles.find((p) => p.id === input.profileId) : undefined;
    const digest = buildNewsDigest({
      items: store.items,
      now,
      window: input.window ?? '12h',
      profile,
    });
    store = { ...store, digests: [digest, ...store.digests].slice(0, 40), updatedAt: now };
    writeNewsStore(root, store);
    notify('news-digest');
    return { ok: true, store, digest, message: `Digest with ${digest.itemIds.length} story(ies).` };
  },

  proposeActions(itemId: string): Result<{ proposals: ReturnType<typeof proposeNewsActions>; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readNewsStore(root);
    const item = store.items.find((row) => row.id === itemId);
    if (!item) return { ok: false, message: 'Article not found.' };
    const proposals = proposeNewsActions(item);
    return {
      ok: true,
      proposals,
      message: proposals.length
        ? `${proposals.length} proposal(s) — none publish without HITL.`
        : 'No action proposals for this item.',
    };
  },

  dueForScheduledRefresh(): boolean {
    const root = openRoot();
    if (!root) return false;
    const store = readNewsStore(root);
    const minutes = refreshIntervalMinutes(store.config);
    if (minutes == null) return false;
    const latest = store.feeds
      .filter((f) => f.enabled)
      .map((f) => f.lastFetchedAt)
      .filter((v): v is string => Boolean(v))
      .sort()
      .at(-1);
    if (!latest) return true;
    return Date.now() - Date.parse(latest) >= minutes * 60_000;
  },
};
