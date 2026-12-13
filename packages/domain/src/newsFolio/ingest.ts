import { folioArticleId } from './document.js';
import {
  computeRelevanceScore,
  evaluateTopicMatch,
  findDuplicateArticle,
  normalizeCanonicalUrl,
  pickWinningTopic,
} from './match.js';
import type { FetchedFolioItem, FolioArticle, FolioSource, FolioTopic } from './types.js';

export type FolioIngestPlan = {
  created: FolioArticle[];
  duplicates: number;
  skipped: number;
};

/** Keep one article per story, filed under the single best topic. Unmatched items are not stored. */
export function planFolioIngest(input: {
  source: FolioSource;
  topics: FolioTopic[];
  articles: FolioArticle[];
  items: FetchedFolioItem[];
  now: string;
}): FolioIngestPlan {
  const topicsById = new Map(input.topics.map((topic) => [topic.id, topic]));
  const known = [...input.articles];
  const created: FolioArticle[] = [];
  let duplicates = 0;
  let skipped = 0;
  const nowMs = Date.parse(input.now);

  for (const item of input.items) {
    const url = normalizeCanonicalUrl(item.url);
    if (!url || !item.title.trim()) {
      skipped += 1;
      continue;
    }
    if (findDuplicateArticle(url, item.title, item.publishedAt || input.now, known)) {
      duplicates += 1;
      continue;
    }
    const matches = input.topics.flatMap((topic) => {
      const result = evaluateTopicMatch(item.title, item.excerpt, item.content, input.source, topic);
      return result.matched ? [{ topic, matchStrength: result.matchStrength }] : [];
    });
    const winner = pickWinningTopic(matches);
    if (!winner) {
      skipped += 1;
      continue;
    }
    const savedContent = (item.content || item.excerpt).trim();
    const completeness =
      item.contentCompleteness
      ?? (savedContent.length >= 600 ? 'full' : savedContent.length > 0 ? 'excerpt' : 'headline-only');
    const article: FolioArticle = {
      id: folioArticleId(url),
      canonicalUrl: url,
      title: item.title.trim(),
      sourceId: input.source.id,
      sourceName: input.source.name,
      officialSource: input.source.official,
      publishedAt: item.publishedAt || input.now,
      ingestedAt: input.now,
      updatedAt: input.now,
      revision: 1,
      topics: [winner.topicId],
      topicScores: { [winner.topicId]: winner.matchStrength },
      relevanceScore: 0,
      read: false,
      starred: false,
      ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
      excerpt: item.excerpt.trim(),
      savedContent,
      contentCompleteness: completeness,
      summary: '',
      userNotes: '',
    };
    article.relevanceScore = computeRelevanceScore(article, topicsById, input.source.priorityBoost, Number.isNaN(nowMs) ? Date.now() : nowMs);
    created.push(article);
    known.push(article);
  }

  return { created, duplicates, skipped };
}

/** Re-evaluate winning topic & relevance score across existing vault articles without touching read/star/notes. */
export function recategorizeFolioArticles(input: {
  articles: FolioArticle[];
  topics: FolioTopic[];
  sources: FolioSource[];
  now: string;
}): FolioArticle[] {
  const topicsById = new Map(input.topics.map((topic) => [topic.id, topic]));
  const sourcesById = new Map(input.sources.map((source) => [source.id, source]));
  const nowMs = Date.parse(input.now);
  const changed: FolioArticle[] = [];

  for (const article of input.articles) {
    const source = sourcesById.get(article.sourceId);
    const matches = input.topics.flatMap((topic) => {
      const result = evaluateTopicMatch(article.title, article.excerpt, article.savedContent, source, topic);
      return result.matched ? [{ topic, matchStrength: result.matchStrength }] : [];
    });
    const winner = pickWinningTopic(matches);
    const nextTopics = winner ? [winner.topicId] : [];
    const nextScores = winner ? { [winner.topicId]: winner.matchStrength } : {};
    const nextRelevance = computeRelevanceScore(
      { ...article, topics: nextTopics, topicScores: nextScores },
      topicsById,
      source?.priorityBoost ?? 0,
      Number.isNaN(nowMs) ? Date.now() : nowMs,
    );
    const sameTopics =
      nextTopics.length === article.topics.length
      && nextTopics.every((id, idx) => article.topics[idx] === id);
    if (sameTopics && Math.abs(nextRelevance - article.relevanceScore) < 0.01) continue;
    changed.push({
      ...article,
      topics: nextTopics,
      topicScores: nextScores,
      relevanceScore: nextRelevance,
      updatedAt: input.now,
      revision: article.revision + 1,
    });
  }

  return changed;
}
