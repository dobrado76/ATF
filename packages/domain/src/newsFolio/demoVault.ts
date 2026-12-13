import path from 'node:path';
import { folioArticleId, folioSlug, serializeFolioArticle, serializeFolioSource, serializeFolioTopic } from './document.js';
import { normalizeCanonicalUrl } from './match.js';
import type { FolioArticle, FolioSource, FolioTopic } from './types.js';

/** Fictional Folio files for a demo library, built from that library’s own news fixtures. */
export function demoFolioFiles(input: {
  now: string;
  feeds: Array<{ key: string; title: string; url: string }>;
  items: Array<{ key: string; title: string; summary: string; feedKey: string; publishedAt: string }>;
}): Array<{ relative: string; body: string }> {
  if (input.feeds.length === 0 || input.items.length === 0) return [];
  const primaryFeed = input.feeds[0]!;
  const secondaryFeed = input.feeds[1];

  const topics: FolioTopic[] = [
    {
      id: 'priority-tracker',
      name: primaryFeed.title,
      slug: 'priority-tracker',
      priority: 95,
      mode: 'product-tracker',
      notification: 'immediate',
      dedicatedView: true,
      includeTerms: [],
      requiredPhrases: [],
      contextTerms: [],
      excludeTerms: [],
      sourceIds: [primaryFeed.key],
      description: 'Dedicated tracker for primary fictional signals in this demo organisation.',
      updatedAt: input.now,
    },
    {
      id: 'what-we-watch',
      name: 'What we watch',
      slug: 'what-we-watch',
      priority: 75,
      mode: 'broad',
      notification: 'digest',
      dedicatedView: true,
      includeTerms: [],
      requiredPhrases: [],
      contextTerms: [],
      excludeTerms: [],
      sourceIds: secondaryFeed ? [secondaryFeed.key] : [primaryFeed.key],
      description: 'Broader industry and operational watch items for this organisation. Refresh keeps later matches in this same vault.',
      updatedAt: input.now,
    },
  ];

  const sources: FolioSource[] = input.feeds.slice(0, 3).map((feed, idx) => ({
    id: feed.key,
    name: feed.title,
    url: feed.url,
    type: 'rss',
    official: idx === 0,
    enabled: true,
    priorityBoost: idx === 0 ? 20 : 8,
    fetchIntervalMinutes: 720,
    lastFetchedAt: input.now,
    lastStatus: 'ok',
    notes: 'Fictional fixture feed. It does not publish anything.',
    updatedAt: input.now,
  }));

  const feedByKey = new Map(sources.map((s) => [s.id, s]));
  const files: Array<{ relative: string; body: string }> = [
    ...topics.map((topic) => ({
      relative: path.join('workforce', 'news-folio', 'topics', `${topic.slug}.md`),
      body: serializeFolioTopic(topic),
    })),
    ...sources.map((source) => ({
      relative: path.join('workforce', 'news-folio', 'sources', `${folioSlug(source.id)}.md`),
      body: serializeFolioSource(source),
    })),
  ];

  for (const [index, story] of input.items.slice(0, 4).entries()) {
    const source = feedByKey.get(story.feedKey) ?? sources[0]!;
    const topic = source.id === primaryFeed.key && index % 2 === 0 ? topics[0]! : topics[1]!;
    const url = normalizeCanonicalUrl(`${source.url.replace(/\/feed\.xml$/, '')}/stories/${story.key}`);
    const article: FolioArticle = {
      id: folioArticleId(url),
      canonicalUrl: url,
      title: story.title,
      sourceId: source.id,
      sourceName: source.name,
      officialSource: source.official,
      publishedAt: story.publishedAt,
      ingestedAt: input.now,
      updatedAt: input.now,
      revision: 1,
      topics: [topic.id],
      topicScores: { [topic.id]: 82 - index * 4 },
      relevanceScore: 88 - index * 3,
      read: index === 3,
      starred: index === 0,
      excerpt: story.summary,
      savedContent: `${story.summary}\n\nThis fictional item is stored directly as Markdown in the demo library’s Folio vault so the reading pane, archive, starred list, and notes can be tested offline.`,
      contentCompleteness: 'excerpt',
      summary: index === 0 ? `**What happened:** ${story.summary}\n\n**Why it matters:** Keeps the demo organisation’s leadership aligned before committing time or budget.` : '',
      ...(index === 0 ? { summaryBasis: 'excerpt-only' as const, summaryModel: 'demo-fixture', summaryGeneratedAt: input.now } : {}),
      userNotes: index === 0 ? 'Review during weekly operational briefing.' : '',
    };
    files.push({
      relative: path.join('workforce', 'news-folio', 'articles', story.publishedAt.slice(0, 7), `${folioSlug(story.title)}-${article.id.slice(-6)}.md`),
      body: serializeFolioArticle(article),
    });
  }
  return files;
}
