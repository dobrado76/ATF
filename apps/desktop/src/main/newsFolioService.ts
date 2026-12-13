import path from 'node:path';
import { app, dialog } from 'electron';
import { createAiProvider, type AiProviderConfig } from '@mmg/domain';
import {
  assertSafeRedirectChain,
  assertSafeRemoteUrl,
  conditionalHeaders,
} from '@mmg/domain/newsIntelligence';
import {
  buildFolioTopicGenerationMessages,
  extractOgImageFromHtml,
  extractReadableArticleFromHtml,
  folioSlug,
  folioVaultRoot,
  importFolioVaultDir,
  needsFolioHeroImageDiscovery,
  normalizeCanonicalUrl,
  parseFolioFeedBody,
  parseGeneratedTopicDraftJson,
  planFolioIngest,
  readFolioVault,
  readRawFolioArticleMarkdown,
  recategorizeFolioArticles,
  removeFolioFile,
  seedDefaultFolioVault,
  writeFolioArticle,
  writeFolioSource,
  writeFolioTopic,
  type FolioArticle,
  type FolioGeneratedTopicDraft,
  type FolioRefreshSummary,
  type FolioSource,
  type FolioSuggestedSourceDraft,
  type FolioSummaryBasis,
  type FolioTopic,
  type FolioVault,
} from '@mmg/domain/newsFolio';
import { demoLiveAiAllowed } from './demoIsolation.js';
import { libraryService } from './libraryService.js';
import { FOLIO_BROWSER_UA, NewsFolioThumbCache, type CachedThumbnail } from './newsFolioThumbCache.js';
import { loadSettings } from './settingsStore.js';
import { libraryWatcher } from './watcher.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

const thumbCache = new NewsFolioThumbCache(() => path.join(app.getPath('userData'), 'news-folio-thumb-cache'));

let articleLookupCache: { root: string; loadedAt: number; byId: Map<string, FolioArticle> } | null = null;

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function invalidateArticleLookup(): void {
  articleLookupCache = null;
}

function notify(): void {
  invalidateArticleLookup();
  libraryWatcher.notifyMutation('news-folio');
}

function snapshot(root: string): FolioVault {
  const vault = readFolioVault(root);
  articleLookupCache = {
    root,
    loadedAt: Date.now(),
    byId: new Map(vault.articles.map((article) => [article.id, article])),
  };
  return vault;
}

function findArticleFast(root: string, articleId: string): FolioArticle | undefined {
  const now = Date.now();
  if (
    !articleLookupCache
    || articleLookupCache.root !== root
    || now - articleLookupCache.loadedAt > 30_000
  ) {
    snapshot(root);
  }
  const hit = articleLookupCache?.byId.get(articleId);
  if (hit) return hit;
  // One fallback refresh in case an article was added externally
  snapshot(root);
  return articleLookupCache?.byId.get(articleId);
}

function aiProviderConfig(): AiProviderConfig {
  if (
    (process.env.MMG_E2E_AI_MOCK === '1' && typeof process.env.MMG_E2E_LIBRARY_ROOT === 'string')
    || !demoLiveAiAllowed()
  ) {
    return { enabled: true, kind: 'mock', model: 'mock-1.0' };
  }
  const s = loadSettings();
  return {
    enabled: s.aiEnabled,
    kind: s.aiProvider,
    baseUrl: s.aiBaseUrl,
    model: s.aiModel,
    apiKey: s.aiApiKey || undefined,
  };
}

function determineSummaryBasis(article: FolioArticle): FolioSummaryBasis {
  if (article.savedContent.trim().length >= 600) return 'full-text';
  if (article.savedContent.trim().length >= 80 || article.excerpt.trim().length >= 60) return 'excerpt-only';
  return 'headline-only';
}

async function fetchSafeHtml(url: string, timeoutMs: number): Promise<{ html: string; finalUrl: string } | null> {
  const safe = assertSafeRemoteUrl(url);
  if (!safe.ok) return null;
  try {
    const response = await fetch(safe.url.toString(), {
      headers: {
        'User-Agent': FOLIO_BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const redirect = assertSafeRedirectChain(response.url);
    if (!redirect.ok || !response.ok) return null;
    const contentType = response.headers.get('content-type') || '';
    if (contentType && !contentType.toLowerCase().includes('html') && !contentType.toLowerCase().includes('xml')) return null;
    return { html: await response.text(), finalUrl: response.url || safe.url.toString() };
  } catch {
    return null;
  }
}

async function fetchOgImageSafe(url: string): Promise<string | undefined> {
  const page = await fetchSafeHtml(url, 4_500);
  if (!page) return undefined;
  return extractOgImageFromHtml(page.html, page.finalUrl);
}

async function fetchReadableSafe(url: string) {
  const page = await fetchSafeHtml(url, 9_000);
  if (!page) return null;
  return extractReadableArticleFromHtml(page.html, page.finalUrl);
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]!);
    }
  });
  await Promise.all(runners);
  return results;
}

function recategorizeInPlace(root: string, now: string): number {
  const vault = snapshot(root);
  const changed = recategorizeFolioArticles({
    articles: vault.articles,
    topics: vault.topics,
    sources: vault.sources,
    now,
  });
  for (const article of changed) writeFolioArticle(root, article);
  return changed.length;
}

export const newsFolioService = {
  overview(): Result<{ vault: FolioVault; vaultDir: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const vault = snapshot(root);
    const unread = vault.articles.filter((article) => !article.read).length;
    return {
      ok: true,
      vault,
      vaultDir: path.relative(root, folioVaultRoot(root)).replace(/\\/g, '/'),
      message: `${vault.topics.length} topic(s), ${unread} unread.`,
    };
  },

  saveTopic(input: Partial<FolioTopic> & { name: string }): Result<{ vault: FolioVault; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const name = String(input.name ?? '').trim();
    if (!name) return { ok: false, message: 'Name the topic.' };
    const now = new Date().toISOString();
    const vault = snapshot(root);
    const existing = input.id ? vault.topics.find((topic) => topic.id === input.id) : undefined;
    let topicId = existing?.id || input.id?.trim() || folioSlug(name);
    if (!existing) {
      const used = new Set(vault.topics.map((t) => t.id));
      const base = topicId;
      let n = 2;
      while (used.has(topicId)) topicId = `${base}-${n++}`;
    }
    const topic: FolioTopic = {
      id: topicId,
      name,
      slug: existing?.slug || topicId,
      priority: Math.max(1, Math.min(100, Number(input.priority ?? existing?.priority ?? 70))),
      mode: input.mode === 'product-tracker' ? 'product-tracker' : (input.mode ?? existing?.mode ?? 'broad'),
      notification: input.notification === 'immediate' || input.notification === 'silent' || input.notification === 'digest'
        ? input.notification
        : existing?.notification ?? 'digest',
      dedicatedView: input.dedicatedView ?? existing?.dedicatedView ?? false,
      includeTerms: input.includeTerms ?? existing?.includeTerms ?? [],
      requiredPhrases: input.requiredPhrases ?? existing?.requiredPhrases ?? [],
      contextTerms: input.contextTerms ?? existing?.contextTerms ?? [],
      excludeTerms: input.excludeTerms ?? existing?.excludeTerms ?? [],
      sourceIds: input.sourceIds ?? existing?.sourceIds ?? [],
      description: input.description ?? existing?.description ?? '',
      updatedAt: now,
      ...(existing?.filePath ? { filePath: existing.filePath } : {}),
    };
    writeFolioTopic(root, topic);
    recategorizeInPlace(root, now);
    notify();
    return { ok: true, vault: snapshot(root), message: `Saved topic “${topic.name}”.` };
  },

  deleteTopic(id: string): Result<{ vault: FolioVault; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const topic = snapshot(root).topics.find((row) => row.id === id);
    if (!topic) return { ok: false, message: 'That topic is not in the vault.' };
    removeFolioFile(root, topic.filePath);
    recategorizeInPlace(root, new Date().toISOString());
    notify();
    return { ok: true, vault: snapshot(root), message: `Deleted topic “${topic.name}”.` };
  },

  reorderTopics(orderedIds: string[]): Result<{ vault: FolioVault; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const vault = snapshot(root);
    const byId = new Map(vault.topics.map((t) => [t.id, t]));
    const now = new Date().toISOString();
    const total = orderedIds.length;
    orderedIds.forEach((id, idx) => {
      const topic = byId.get(id);
      if (!topic) return;
      const nextPriority = Math.max(10, Math.min(99, 98 - Math.round((idx / Math.max(1, total - 1)) * 70)));
      writeFolioTopic(root, { ...topic, priority: nextPriority, updatedAt: now });
    });
    recategorizeInPlace(root, now);
    notify();
    return { ok: true, vault: snapshot(root), message: 'Updated topic priority order.' };
  },

  saveSource(input: Partial<FolioSource> & { name?: string; url: string }): Result<{ vault: FolioVault; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const safe = assertSafeRemoteUrl(input.url);
    if (!safe.ok) return safe;
    const now = new Date().toISOString();
    const vault = snapshot(root);
    const existing = input.id ? vault.sources.find((source) => source.id === input.id) : undefined;
    let sourceId = existing?.id || input.id?.trim() || folioSlug(input.name || safe.url.hostname);
    if (!existing) {
      const used = new Set(vault.sources.map((s) => s.id));
      const base = sourceId;
      let n = 2;
      while (used.has(sourceId)) sourceId = `${base}-${n++}`;
    }
    const source: FolioSource = {
      id: sourceId,
      name: (input.name || existing?.name || safe.url.hostname).trim(),
      url: safe.url.toString(),
      type: input.type === 'atom' || input.type === 'json' ? input.type : (input.type ?? existing?.type ?? 'rss'),
      official: input.official ?? existing?.official ?? false,
      enabled: input.enabled ?? existing?.enabled ?? true,
      priorityBoost: Number(input.priorityBoost ?? existing?.priorityBoost ?? (input.official ? 20 : 10)),
      fetchIntervalMinutes: Number(input.fetchIntervalMinutes ?? existing?.fetchIntervalMinutes ?? 30),
      lastFetchedAt: existing?.lastFetchedAt ?? null,
      lastStatus: existing?.lastStatus ?? 'pending',
      ...(existing?.lastError ? { lastError: existing.lastError } : {}),
      ...(existing?.etag ? { etag: existing.etag } : {}),
      ...(existing?.lastModified ? { lastModified: existing.lastModified } : {}),
      notes: input.notes ?? existing?.notes ?? '',
      updatedAt: now,
      ...(existing?.filePath ? { filePath: existing.filePath } : {}),
    };
    writeFolioSource(root, source);
    notify();
    return { ok: true, vault: snapshot(root), message: `Saved source “${source.name}”.` };
  },

  removeSource(id: string): Result<{ vault: FolioVault; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const source = snapshot(root).sources.find((row) => row.id === id);
    if (!source) return { ok: false, message: 'That source is not in the vault.' };
    removeFolioFile(root, source.filePath);
    notify();
    return { ok: true, vault: snapshot(root), message: `Removed source “${source.name}”. Articles already saved stay in the vault.` };
  },

  async testSource(id: string): Promise<{ ok: boolean; itemCount?: number; sampleTitles?: string[]; error?: string }> {
    const root = openRoot();
    if (!root) return { ok: false, error: 'Open a library first.' };
    const source = snapshot(root).sources.find((row) => row.id === id);
    if (!source) return { ok: false, error: 'Source not found.' };
    const safe = assertSafeRemoteUrl(source.url);
    if (!safe.ok) return { ok: false, error: safe.message };
    try {
      const response = await fetch(safe.url.toString(), {
        headers: {
          Accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/json, text/xml, */*',
          'User-Agent': 'FolioNewsHub/1.0 (Business Control Centre)',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(12_000),
      });
      const redirect = assertSafeRedirectChain(response.url);
      if (!redirect.ok) return { ok: false, error: redirect.message };
      if (!response.ok) return { ok: false, error: `HTTP ${response.status}` };
      const items = await parseFolioFeedBody({
        rawBody: await response.text(),
        sourceType: source.type,
        contentType: response.headers.get('content-type') ?? '',
      });
      return {
        ok: true,
        itemCount: items.length,
        sampleTitles: items.slice(0, 3).map((i) => i.title),
      };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Feed fetch failed' };
    }
  },

  async setArticle(input: {
    id: string;
    read?: boolean;
    starred?: boolean;
    userNotes?: string;
  }): Promise<Result<{ article: FolioArticle; vault: FolioVault; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const article = snapshot(root).articles.find((row) => row.id === input.id);
    if (!article) return { ok: false, message: 'That article is not in the vault.' };
    const now = new Date().toISOString();
    let next: FolioArticle = {
      ...article,
      ...(typeof input.read === 'boolean' ? { read: input.read } : {}),
      ...(typeof input.starred === 'boolean' ? { starred: input.starred } : {}),
      ...(typeof input.userNotes === 'string' ? { userNotes: input.userNotes } : {}),
      updatedAt: now,
      revision: article.revision + 1,
    };

    if (input.starred === true && (next.contentCompleteness !== 'full' || !next.imageUrl) && next.canonicalUrl) {
      const extracted = await fetchReadableSafe(next.canonicalUrl);
      if (extracted) {
        if (extracted.content.length > next.savedContent.length) {
          next = {
            ...next,
            savedContent: extracted.content,
            excerpt: extracted.excerpt || next.excerpt,
            contentCompleteness: extracted.completeness,
          };
        }
        if (!next.imageUrl && extracted.imageUrl) {
          next = { ...next, imageUrl: extracted.imageUrl };
        }
      }
    }

    writeFolioArticle(root, next);
    notify();
    return { ok: true, article: next, vault: snapshot(root), message: 'Article updated.' };
  },

  markAllRead(input: { topicId?: string | null; articleIds?: string[] }): Result<{ updatedCount: number; vault: FolioVault; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const vault = snapshot(root);
    const idFilter = Array.isArray(input.articleIds) && input.articleIds.length > 0 ? new Set(input.articleIds) : null;
    const now = new Date().toISOString();
    let updatedCount = 0;
    for (const article of vault.articles) {
      if (article.read) continue;
      if (idFilter && !idFilter.has(article.id)) continue;
      if (!idFilter && input.topicId && !article.topics.includes(input.topicId)) continue;
      writeFolioArticle(root, {
        ...article,
        read: true,
        updatedAt: now,
        revision: article.revision + 1,
      });
      updatedCount += 1;
    }
    if (updatedCount > 0) notify();
    return {
      ok: true,
      updatedCount,
      vault: snapshot(root),
      message: updatedCount > 0 ? `Archived ${updatedCount} unread article${updatedCount === 1 ? '' : 's'}.` : 'Nothing to archive.',
    };
  },

  getMarkdown(id: string): Result<{ relativePath: string; markdown: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const article = snapshot(root).articles.find((row) => row.id === id);
    if (!article) return { ok: false, message: 'That article is not in the vault.' };
    return { ...readRawFolioArticleMarkdown(root, article) , ok: true as const };
  },

  recategorize(): Result<{ updatedCount: number; vault: FolioVault; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const updatedCount = recategorizeInPlace(root, new Date().toISOString());
    if (updatedCount > 0) notify();
    return {
      ok: true,
      updatedCount,
      vault: snapshot(root),
      message: `Re-scored and categorized vault (${updatedCount} updated).`,
    };
  },

  async summarizeArticle(input: { id: string; force?: boolean }): Promise<Result<{ article: FolioArticle; vault: FolioVault; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const article = snapshot(root).articles.find((row) => row.id === input.id);
    if (!article) return { ok: false, message: 'That article is not in the vault.' };
    if (article.summary && !input.force) {
      return { ok: true, article, vault: snapshot(root), message: 'Summary already cached.' };
    }

    const config = aiProviderConfig();
    let provider;
    try {
      provider = createAiProvider(config);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'AI provider is not configured.' };
    }
    if (!provider) {
      return { ok: false, message: 'Enable an AI provider in Settings to generate TL;DR summaries.' };
    }

    let working: FolioArticle = { ...article };
    if ((working.contentCompleteness !== 'full' || !working.imageUrl) && working.canonicalUrl) {
      const extracted = await fetchReadableSafe(working.canonicalUrl);
      if (extracted) {
        if (extracted.content.length > working.savedContent.length) {
          working = {
            ...working,
            savedContent: extracted.content,
            excerpt: extracted.excerpt || working.excerpt,
            contentCompleteness: extracted.completeness,
          };
        }
        if (!working.imageUrl && extracted.imageUrl) {
          working = { ...working, imageUrl: extracted.imageUrl };
        }
      }
    }

    const basis = determineSummaryBasis(working);
    const basisNote =
      basis === 'full-text'
        ? 'You have the full saved article text.'
        : basis === 'excerpt-only'
          ? 'Only a headline and short feed excerpt are available. Do not invent facts beyond the provided text.'
          : 'Only the article headline is available. Summarize conservatively based strictly on the headline.';
    const bodyMaterial =
      working.savedContent.trim().length > working.excerpt.trim().length
        ? working.savedContent.slice(0, 12_000)
        : working.excerpt || '(No body text available)';

    const completion = await provider.complete({
      messages: [
        {
          role: 'system',
          content: `You are a calm, concise editorial intelligence briefer for a personal news reader.
Produce a compact TL;DR in plain Markdown with exactly two short paragraphs:
**What happened:** 1-2 crisp sentences explaining the core development, release, or announcement.
**Why it matters:** 1-2 crisp sentences explaining the practical significance, engineering impact, or strategic context.
Avoid hype, filler, or speculation. ${basisNote}`,
        },
        {
          role: 'user',
          content: `Title: ${working.title}\nSource: ${working.sourceName}\nPublished: ${working.publishedAt}\nURL: ${working.canonicalUrl}\nAvailable content (${basis}):\n${bodyMaterial}`,
        },
      ],
      responseFormat: 'text',
      temperature: 0.2,
      maxTokens: 420,
    });

    if (!completion.ok) {
      return { ok: false, message: completion.message || 'Summary generation failed.' };
    }

    const summaryText = completion.provider === 'mock'
      ? `**What happened:** ${working.title} (${working.sourceName}). ${working.excerpt || 'Reported in the feed.'}\n\n**Why it matters:** Saved offline in the Markdown vault for review.`
      : completion.text.trim();

    const now = new Date().toISOString();
    const updated: FolioArticle = {
      ...working,
      summary: summaryText,
      summaryBasis: basis,
      summaryModel: `${completion.provider}:${completion.model}`,
      summaryGeneratedAt: now,
      updatedAt: now,
      revision: working.revision + 1,
    };
    writeFolioArticle(root, updated);
    notify();
    return { ok: true, article: updated, vault: snapshot(root), message: 'TL;DR summary cached in vault.' };
  },

  async refresh(options?: { onlySourceIds?: string[] }): Promise<Result<{ vault: FolioVault; created: number; summary: FolioRefreshSummary; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const initialVault = snapshot(root);
    const onlySet = options?.onlySourceIds?.length ? new Set(options.onlySourceIds) : null;
    const targets = initialVault.sources.filter((source) => source.enabled && (!onlySet || onlySet.has(source.id)));
    if (!targets.length) return { ok: false, message: 'Add a source or load starter feeds before refreshing.' };
    if (!initialVault.topics.length) return { ok: false, message: 'Add a topic before refreshing. Unmatched stories are not kept.' };

    const now = new Date().toISOString();
    const fetchedResults = await mapWithConcurrency(targets, 4, async (source) => {
      const safe = assertSafeRemoteUrl(source.url);
      if (!safe.ok) {
        return { source, ok: false as const, error: safe.message };
      }
      try {
        const response = await fetch(safe.url.toString(), {
          headers: {
            ...conditionalHeaders(source),
            Accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/json, text/xml, */*',
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(15_000),
        });
        const redirect = assertSafeRedirectChain(response.url);
        if (!redirect.ok) return { source, ok: false as const, error: redirect.message };
        if (response.status === 304) {
          return { source, ok: true as const, notModified: true as const, items: [] };
        }
        if (!response.ok) return { source, ok: false as const, error: `HTTP ${response.status}` };
        const items = await parseFolioFeedBody({
          rawBody: await response.text(),
          sourceType: source.type,
          contentType: response.headers.get('content-type') ?? '',
          now,
        });
        return {
          source,
          ok: true as const,
          notModified: false as const,
          items,
          etag: response.headers.get('etag') ?? undefined,
          lastModified: response.headers.get('last-modified') ?? undefined,
        };
      } catch (error) {
        return { source, ok: false as const, error: error instanceof Error ? error.message : 'Fetch failed' };
      }
    });

    let allArticles = [...initialVault.articles];
    const newlyCreated: FolioArticle[] = [];
    let deduplicatedMerges = 0;
    let erroredSources = 0;
    const errors: string[] = [];

    for (const res of fetchedResults) {
      if (!res.ok) {
        erroredSources += 1;
        errors.push(`${res.source.name}: ${res.error}`);
        writeFolioSource(root, {
          ...res.source,
          lastStatus: 'error',
          lastError: res.error,
          lastFetchedAt: now,
          updatedAt: now,
        });
        continue;
      }

      if (!res.notModified && res.items.length > 0) {
        const plan = planFolioIngest({
          source: res.source,
          topics: initialVault.topics,
          articles: allArticles,
          items: res.items,
          now,
        });
        deduplicatedMerges += plan.duplicates;
        for (const article of plan.created) {
          newlyCreated.push(article);
          allArticles.push(article);
        }
      }

      writeFolioSource(root, {
        ...res.source,
        lastStatus: 'ok',
        lastError: undefined,
        lastFetchedAt: now,
        updatedAt: now,
        ...(res.etag ? { etag: res.etag } : {}),
        ...(res.lastModified ? { lastModified: res.lastModified } : {}),
      });
    }

    // Proactively fetch full readable article text & og:image for top newly created articles
    if (!process.env.MMG_E2E_LIBRARY_ROOT) {
      const toEnrich = [...newlyCreated]
        .filter((a) => (a.contentCompleteness !== 'full' || !a.imageUrl) && a.canonicalUrl)
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, 24);
      if (toEnrich.length > 0) {
        await mapWithConcurrency(toEnrich, 6, async (article) => {
          const readable = await fetchReadableSafe(article.canonicalUrl);
          if (!readable) return;
          if (readable.content.length > article.savedContent.length) {
            article.savedContent = readable.content;
            article.excerpt = readable.excerpt || article.excerpt;
            article.contentCompleteness = readable.completeness;
          }
          if (!article.imageUrl && readable.imageUrl) {
            article.imageUrl = readable.imageUrl;
          }
        });
      }

      // Opportunistically fetch og:image thumbnails for any additional new articles still missing images
      const missingImages = [...newlyCreated]
        .filter((a) => !a.imageUrl && a.canonicalUrl)
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, 18);
      if (missingImages.length > 0) {
        await mapWithConcurrency(missingImages, 6, async (article) => {
          const img = await fetchOgImageSafe(article.canonicalUrl);
          if (img) article.imageUrl = img;
        });
      }
    }

    for (const article of newlyCreated) {
      writeFolioArticle(root, article);
    }

    // Warm the local disk thumbnail cache for the top newly fetched articles with images
    if (!process.env.MMG_E2E_LIBRARY_ROOT) {
      const warmTargets = [...newlyCreated]
        .filter((a) => Boolean(a.imageUrl))
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, 24);
      if (warmTargets.length > 0) {
        await mapWithConcurrency(warmTargets, 6, async (article) => {
          if (!article.imageUrl) return;
          await thumbCache.getOrFetchImage(article.imageUrl, article.canonicalUrl);
        });
      }
    }

    notify();
    const summary: FolioRefreshSummary = {
      fetchedSources: targets.length - erroredSources,
      erroredSources,
      newArticles: newlyCreated.length,
      deduplicatedMerges,
    };
    const base = `Refreshed ${summary.fetchedSources} source(s) · ${summary.newArticles} new, ${summary.deduplicatedMerges} deduplicated.`;
    const message = errors.length ? `${base} ${errors.length} source error(s).` : base;
    return { ok: true, vault: snapshot(root), created: newlyCreated.length, summary, message };
  },

  async seedDefaults(input?: { refresh?: boolean }): Promise<Result<{ vault: FolioVault; addedTopics: number; addedSources: number; created?: number; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const seeded = seedDefaultFolioVault(root, new Date().toISOString());
    notify();
    if (input?.refresh) {
      const refreshed = await this.refresh();
      if (refreshed.ok) {
        return {
          ok: true,
          vault: refreshed.vault,
          addedTopics: seeded.addedTopics,
          addedSources: seeded.addedSources,
          created: refreshed.created,
          message: `Loaded ${seeded.addedTopics} topic(s) & ${seeded.addedSources} feed(s) · ${refreshed.message}`,
        };
      }
      return {
        ok: true,
        vault: snapshot(root),
        addedTopics: seeded.addedTopics,
        addedSources: seeded.addedSources,
        message: `Loaded ${seeded.addedTopics} topic(s) & ${seeded.addedSources} feed(s). Refresh note: ${refreshed.message}`,
      };
    }
    return {
      ok: true,
      vault: snapshot(root),
      addedTopics: seeded.addedTopics,
      addedSources: seeded.addedSources,
      message: `Loaded ${seeded.addedTopics} starter topic(s) and ${seeded.addedSources} source(s).`,
    };
  },

  async importVault(input?: { directoryPath?: string }): Promise<Result<{
    vault: FolioVault;
    importedTopics: number;
    importedSources: number;
    importedArticles: number;
    cancelled?: boolean;
    message: string;
  }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    let dir = input?.directoryPath?.trim();
    if (!dir) {
      const picked = await dialog.showOpenDialog({
        title: 'Import NewsFolio Vault Folder',
        buttonLabel: 'Import Vault',
        properties: ['openDirectory'],
      });
      if (picked.canceled || !picked.filePaths[0]) {
        return {
          ok: true,
          vault: snapshot(root),
          importedTopics: 0,
          importedSources: 0,
          importedArticles: 0,
          cancelled: true,
          message: '',
        };
      }
      dir = picked.filePaths[0];
    }
    const counts = importFolioVaultDir(root, dir);
    if (counts.importedTopics + counts.importedSources + counts.importedArticles === 0) {
      return {
        ok: false,
        message: 'No new NewsFolio Markdown files were found in that folder (expected topics/, sources/, or articles/).',
      };
    }
    notify();
    return {
      ok: true,
      vault: snapshot(root),
      ...counts,
      message: `Imported ${counts.importedTopics} topic(s), ${counts.importedSources} source(s), and ${counts.importedArticles} article(s).`,
    };
  },

  async generateTopicWithAi(input: { prompt: string }): Promise<Result<{ suggestion: FolioGeneratedTopicDraft; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const prompt = String(input.prompt ?? '').trim();
    if (!prompt) return { ok: false, message: 'Describe the topic you want to follow.' };

    const config = aiProviderConfig();
    let provider;
    try {
      provider = createAiProvider(config);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'AI provider is not configured.' };
    }
    if (!provider) {
      return { ok: false, message: 'Enable an AI provider in Settings to generate topics with AI.' };
    }

    const vault = snapshot(root);
    let draft: FolioGeneratedTopicDraft;

    if (provider.kind === 'mock') {
      const words = prompt
        .toLowerCase()
        .replace(/[^a-z0-9\s]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)
        .slice(0, 8);
      const title = prompt.trim().slice(0, 40);
      draft = {
        name: title.charAt(0).toUpperCase() + title.slice(1),
        description: `Tracks stories matching "${prompt.trim()}".`,
        priority: 70,
        mode: 'broad',
        notification: 'digest',
        dedicatedView: false,
        includeTerms: words.length > 0 ? words : [prompt.toLowerCase()],
        requiredPhrases: [],
        contextTerms: [],
        excludeTerms: [],
        existingSourceIds: vault.sources.slice(0, 2).map((s) => s.id),
        suggestedNewSources: [],
      };
    } else {
      const completion = await provider.complete({
        messages: buildFolioTopicGenerationMessages(prompt, vault.topics, vault.sources),
        responseFormat: 'json',
        temperature: 0.2,
        maxTokens: 1200,
      });
      if (!completion.ok) {
        return { ok: false, message: completion.message || 'AI topic generation failed.' };
      }
      try {
        draft = parseGeneratedTopicDraftJson(completion.text, vault.sources);
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : 'Invalid AI topic output.' };
      }
    }

    // Verify each suggested new source live with SSRF protection and a tight 4.5s cap
    const verifiedSources = await Promise.all(
      draft.suggestedNewSources.map(async (candidate): Promise<FolioSuggestedSourceDraft> => {
        const safe = assertSafeRemoteUrl(candidate.url);
        if (!safe.ok) {
          return { ...candidate, verified: false, error: safe.message };
        }
        try {
          const response = await fetch(safe.url.toString(), {
            headers: {
              Accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/json, text/xml, */*',
              'User-Agent': 'FolioNewsHub/1.0 (Business Control Centre)',
            },
            redirect: 'follow',
            signal: AbortSignal.timeout(4_500),
          });
          const redirect = assertSafeRedirectChain(response.url);
          if (!redirect.ok) return { ...candidate, verified: false, error: redirect.message };
          if (!response.ok) return { ...candidate, verified: false, error: `HTTP ${response.status}` };
          const items = await parseFolioFeedBody({
            rawBody: await response.text(),
            sourceType: candidate.type,
            contentType: response.headers.get('content-type') ?? '',
          });
          return {
            ...candidate,
            url: safe.url.toString(),
            verified: items.length > 0,
            itemCount: items.length,
            sampleTitle: items[0]?.title,
            error: items.length === 0 ? 'Feed returned 0 items' : undefined,
          };
        } catch (error) {
          return {
            ...candidate,
            verified: false,
            error: error instanceof Error ? error.message : 'Feed unreachable',
          };
        }
      }),
    );

    verifiedSources.sort((a, b) => Number(Boolean(b.verified)) - Number(Boolean(a.verified)));

    return {
      ok: true,
      suggestion: { ...draft, suggestedNewSources: verifiedSources },
      message: `Generated topic draft “${draft.name}”.`,
    };
  },

  async createTopicFromAi(input: {
    topic: Partial<FolioTopic>;
    newSources?: FolioSuggestedSourceDraft[];
  }): Promise<Result<{ topic: FolioTopic; vault: FolioVault; summary?: { fetchedSources: number; newArticles: number } | null; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const topicDraft = input.topic;
    const name = String(topicDraft?.name ?? '').trim();
    if (!name) return { ok: false, message: 'Topic name is required.' };

    const now = new Date().toISOString();
    const vault = snapshot(root);
    const sourceByUrl = new Map(vault.sources.map((s) => [normalizeCanonicalUrl(s.url), s]));
    const usedSourceIds = new Set(vault.sources.map((s) => s.id));
    const attachedSourceIds = new Set(
      Array.isArray(topicDraft.sourceIds) ? topicDraft.sourceIds.map(String).filter(Boolean) : [],
    );
    const createdSourceIds: string[] = [];

    for (const s of input.newSources ?? []) {
      if (!s?.name?.trim() || !s?.url?.trim()) continue;
      const safe = assertSafeRemoteUrl(s.url);
      if (!safe.ok) continue;
      const urlKey = normalizeCanonicalUrl(safe.url.toString());
      const existing = sourceByUrl.get(urlKey);
      if (existing) {
        attachedSourceIds.add(existing.id);
        continue;
      }
      const baseId = folioSlug(s.name);
      let candidateId = baseId;
      let counter = 2;
      while (usedSourceIds.has(candidateId)) candidateId = `${baseId}-${counter++}`;
      usedSourceIds.add(candidateId);
      const created: FolioSource = {
        id: candidateId,
        name: s.name.trim(),
        url: safe.url.toString(),
        type: s.type === 'atom' || s.type === 'json' ? s.type : 'rss',
        official: Boolean(s.official),
        enabled: true,
        priorityBoost: s.official ? 20 : 10,
        fetchIntervalMinutes: 30,
        lastFetchedAt: null,
        lastStatus: 'pending',
        notes: String(s.notes ?? ''),
        updatedAt: now,
      };
      writeFolioSource(root, created);
      sourceByUrl.set(urlKey, created);
      attachedSourceIds.add(created.id);
      createdSourceIds.push(created.id);
    }

    const usedTopicIds = new Set(vault.topics.map((t) => t.id));
    const baseSlug = folioSlug(topicDraft.slug || name);
    let topicSlug = baseSlug;
    let slugCounter = 2;
    while (usedTopicIds.has(topicSlug)) topicSlug = `${baseSlug}-${slugCounter++}`;

    const newTopic: FolioTopic = {
      id: topicSlug,
      name,
      slug: topicSlug,
      priority: Math.max(1, Math.min(100, Number(topicDraft.priority ?? 68))),
      mode: topicDraft.mode === 'product-tracker' ? 'product-tracker' : 'broad',
      notification:
        topicDraft.notification === 'immediate' || topicDraft.notification === 'silent'
          ? topicDraft.notification
          : 'digest',
      dedicatedView: Boolean(topicDraft.dedicatedView),
      includeTerms: Array.isArray(topicDraft.includeTerms)
        ? topicDraft.includeTerms.map((x) => String(x).trim()).filter(Boolean)
        : [],
      requiredPhrases: Array.isArray(topicDraft.requiredPhrases)
        ? topicDraft.requiredPhrases.map((x) => String(x).trim()).filter(Boolean)
        : [],
      contextTerms: Array.isArray(topicDraft.contextTerms)
        ? topicDraft.contextTerms.map((x) => String(x).trim()).filter(Boolean)
        : [],
      excludeTerms: Array.isArray(topicDraft.excludeTerms)
        ? topicDraft.excludeTerms.map((x) => String(x).trim()).filter(Boolean)
        : [],
      sourceIds: Array.from(attachedSourceIds),
      description: String(topicDraft.description ?? ''),
      updatedAt: now,
    };

    writeFolioTopic(root, newTopic);
    recategorizeInPlace(root, now);
    notify();

    if (createdSourceIds.length > 0) {
      const refreshed = await this.refresh({ onlySourceIds: createdSourceIds });
      if (refreshed.ok) {
        return {
          ok: true,
          topic: newTopic,
          vault: refreshed.vault,
          summary: { fetchedSources: refreshed.summary.fetchedSources, newArticles: refreshed.summary.newArticles },
          message: `Added “${newTopic.name}” · fetched ${refreshed.summary.newArticles} new article(s) from ${refreshed.summary.fetchedSources} source(s).`,
        };
      }
    }

    return {
      ok: true,
      topic: newTopic,
      vault: snapshot(root),
      summary: null,
      message: `Added topic “${newTopic.name}”.`,
    };
  },

  async fetchFullArticle(input: {
    id: string;
    force?: boolean;
  }): Promise<Result<{ article: FolioArticle; updated: boolean; vault: FolioVault; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const article = snapshot(root).articles.find((row) => row.id === input.id);
    if (!article) return { ok: false, message: 'That article is not in the vault.' };
    if (!article.canonicalUrl || process.env.MMG_E2E_LIBRARY_ROOT) {
      return { ok: true, article, updated: false, vault: snapshot(root), message: '' };
    }

    const stuckLowResHero = needsFolioHeroImageDiscovery(article.imageUrl);
    const extracted = await fetchReadableSafe(article.canonicalUrl);
    if (!extracted) {
      // Readable extract failed, but a stuck card URL can still be replaced via og:image alone.
      if (stuckLowResHero || !article.imageUrl) {
        const ogImage = await fetchOgImageSafe(article.canonicalUrl);
        if (ogImage && ogImage !== article.imageUrl && !needsFolioHeroImageDiscovery(ogImage)) {
          const now = new Date().toISOString();
          const updated: FolioArticle = {
            ...article,
            imageUrl: ogImage,
            updatedAt: now,
            revision: article.revision + 1,
          };
          writeFolioArticle(root, updated);
          void thumbCache.getOrFetchImage(updated.imageUrl!, updated.canonicalUrl);
          notify();
          return {
            ok: true,
            article: updated,
            updated: true,
            vault: snapshot(root),
            message: input.force
              ? 'Could not extract full text; saved a sharper hero image from the page.'
              : '',
          };
        }
      }
      return {
        ok: true,
        article,
        updated: false,
        vault: snapshot(root),
        message: input.force
          ? 'Could not extract full text from this publisher (site may block automated reading).'
          : '',
      };
    }

    const force = Boolean(input.force);
    const shouldReplaceContent =
      Boolean(extracted.content)
      && (force || extracted.content.length > article.savedContent.length + 60);
    const candidateImage = extracted.imageUrl;
    const shouldReplaceImage =
      Boolean(candidateImage)
      && (
        !article.imageUrl
        || (
          stuckLowResHero
          && candidateImage !== article.imageUrl
          && !needsFolioHeroImageDiscovery(candidateImage)
        )
      );

    if (!shouldReplaceContent && !shouldReplaceImage) {
      return {
        ok: true,
        article,
        updated: false,
        vault: snapshot(root),
        message: force ? 'Publisher did not provide additional readable text for this URL.' : '',
      };
    }

    const now = new Date().toISOString();
    const updated: FolioArticle = {
      ...article,
      savedContent: shouldReplaceContent ? extracted.content : article.savedContent,
      excerpt: shouldReplaceContent ? extracted.excerpt || article.excerpt : article.excerpt,
      contentCompleteness: shouldReplaceContent ? extracted.completeness : article.contentCompleteness,
      imageUrl: shouldReplaceImage ? candidateImage : article.imageUrl,
      updatedAt: now,
      revision: article.revision + 1,
    };

    writeFolioArticle(root, updated);
    if (updated.imageUrl) {
      void thumbCache.getOrFetchImage(updated.imageUrl, updated.canonicalUrl);
    }
    notify();
    return {
      ok: true,
      article: updated,
      updated: true,
      vault: snapshot(root),
      message: force ? 'Full article text saved to vault.' : '',
    };
  },

  async readCachedImageUrl(rawUrl: string, refererUrl?: string): Promise<CachedThumbnail | null> {
    if (!rawUrl) return null;
    const cached = await thumbCache.readCachedImage(rawUrl);
    if (cached) return cached;
    if (process.env.MMG_E2E_LIBRARY_ROOT) return null;
    return thumbCache.getOrFetchImage(rawUrl, refererUrl);
  },

  async readCachedThumbnail(articleId: string): Promise<CachedThumbnail | null> {
    const root = openRoot();
    if (!root) return null;
    const article = findArticleFast(root, articleId);
    if (!article) return null;
    const allowNetwork = !process.env.MMG_E2E_LIBRARY_ROOT;
    return thumbCache.resolveForArticle({
      articleId: article.id,
      imageUrl: article.imageUrl,
      canonicalUrl: article.canonicalUrl,
      allowNetwork,
      onImageDiscovered: (imageUrl) => {
        // Persist discovered og:image into the article Markdown so future sessions skip HTML fetching
        const latest = findArticleFast(root, article.id) ?? article;
        if (latest.imageUrl === imageUrl) return;
        const updated: FolioArticle = {
          ...latest,
          imageUrl,
          updatedAt: new Date().toISOString(),
        };
        writeFolioArticle(root, updated);
        if (articleLookupCache && articleLookupCache.root === root) {
          articleLookupCache.byId.set(updated.id, updated);
        }
      },
    });
  },
};
