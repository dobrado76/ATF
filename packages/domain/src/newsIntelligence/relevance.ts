import type { NewsAiMode, NewsInterestProfile, NewsItem, NewsItemRelevance } from './types.js';

function haystack(item: Pick<NewsItem, 'title' | 'summary' | 'bodyExcerpt' | 'categories' | 'author'>): string {
  return `${item.title}\n${item.summary ?? ''}\n${item.bodyExcerpt ?? ''}\n${(item.categories ?? []).join(' ')}\n${item.author ?? ''}`.toLowerCase();
}

function matchScore(hay: string, terms: readonly string[], weight: number): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];
  for (const raw of terms) {
    const key = raw.trim().toLowerCase();
    if (!key || key.length < 2) continue;
    if (hay.includes(key)) {
      score += weight + (key.length >= 8 ? 4 : 0);
      reasons.push(`Matched “${raw.trim()}”`);
    }
  }
  return { score, reasons };
}

export function scoreAgainstProfile(
  item: Pick<NewsItem, 'title' | 'summary' | 'bodyExcerpt' | 'categories' | 'author' | 'feedId' | 'publishedAt' | 'fetchedAt'>,
  profile: NewsInterestProfile,
  now = Date.now(),
): NewsItemRelevance {
  const hay = haystack(item);
  const excluded = profile.excludedSubjects.some((term) => {
    const key = term.trim().toLowerCase();
    return key.length >= 2 && hay.includes(key);
  });
  if (excluded) {
    return {
      score: 0,
      reasons: ['Excluded by interest profile'],
      marketingCandidate: false,
      profileIds: [profile.id],
      analysedBy: 'rules',
      uncertainty: 'Excluded subject matched.',
    };
  }

  const topic = matchScore(hay, [...profile.topics, ...profile.keywords], 14);
  const entity = matchScore(hay, profile.entities, 16);
  let score = topic.score + entity.score;
  const reasons = [...topic.reasons, ...entity.reasons].slice(0, 8);

  if (profile.preferredFeedIds.includes(item.feedId)) {
    score += 8;
    reasons.push('Preferred source');
  }

  const published = Date.parse(item.publishedAt ?? item.fetchedAt);
  let timeliness = 10;
  if (Number.isFinite(published)) {
    const ageHours = (now - published) / 3_600_000;
    timeliness = ageHours <= profile.freshnessHours ? 18 : ageHours <= profile.freshnessHours * 3 ? 10 : 4;
    score += Math.round(timeliness / 3);
  }

  const marketingCandidate = score >= Math.max(profile.relevanceThreshold, 24) && /\b(community|audience|launch|product|market|campaign)\b/i.test(hay);
  const coverageGap = marketingCandidate && /\b(reddit|forum|discord|newsletter|hn|hacker news|linkedin)\b/i.test(hay);
  const researchCandidate = score >= profile.relevanceThreshold && /\b(paper|study|research|arxiv|journal)\b/i.test(hay);
  if (coverageGap) reasons.push('Possible community coverage gap');
  if (researchCandidate) reasons.push('Possible research lead');

  return {
    score: Math.min(100, score),
    reasons,
    topicFit: Math.min(100, topic.score),
    strategicSignificance: Math.min(100, entity.score + (profile.objectiveIds.length ? 8 : 0)),
    novelty: 12,
    timeliness,
    credibility: 12,
    actionability: marketingCandidate || researchCandidate ? 16 : 8,
    marketingCandidate,
    ...(coverageGap ? { coverageGap: true } : {}),
    ...(researchCandidate ? { researchCandidate: true } : {}),
    profileIds: [profile.id],
    analysedBy: 'rules',
  };
}

/** Deterministic keyword scoring (legacy global keywords + enabled profiles). */
export function scoreNewsItem(
  item: Pick<NewsItem, 'title' | 'summary' | 'bodyExcerpt' | 'categories' | 'author' | 'feedId' | 'publishedAt' | 'fetchedAt'>,
  keywords: readonly string[],
  profiles: readonly NewsInterestProfile[] = [],
  now = Date.now(),
): NewsItemRelevance {
  const enabled = profiles.filter((p) => p.enabled);
  if (enabled.length) {
    const scored = enabled.map((profile) => scoreAgainstProfile(item, profile, now));
    scored.sort((a, b) => b.score - a.score);
    const best = scored[0]!;
    const profileIds = scored.filter((s) => s.score >= 12).flatMap((s) => s.profileIds ?? []);
    return { ...best, profileIds: [...new Set(profileIds)].slice(0, 8) };
  }
  const synthetic: NewsInterestProfile = {
    id: 'keywords',
    title: 'Keywords',
    enabled: true,
    scope: 'organisation',
    topics: [],
    keywords: [...keywords],
    entities: [],
    excludedSubjects: [],
    preferredFeedIds: [],
    languages: [],
    projectIds: [],
    objectiveIds: [],
    contextSeedIds: [],
    relevanceThreshold: 18,
    freshnessHours: 72,
    createdAt: '',
    updatedAt: '',
  };
  return scoreAgainstProfile(item, synthetic, now);
}

export function selectForAiAnalysis(
  items: readonly NewsItem[],
  mode: NewsAiMode,
  budget: number,
): NewsItem[] {
  if (mode === 'disabled' || budget <= 0) return [];
  const candidates = items
    .filter((item) => !item.dismissed && !item.archived && !item.duplicateOfId)
    .filter((item) => item.relevance?.analysedBy !== 'ai')
    .slice()
    .sort((a, b) => (b.relevance?.score ?? 0) - (a.relevance?.score ?? 0));
  if (mode === 'full') return candidates.slice(0, budget);
  return candidates.filter((item) => (item.relevance?.score ?? 0) >= 18).slice(0, budget);
}

export function applyRuleRelevance(
  items: NewsItem[],
  keywords: readonly string[],
  now: string,
  profiles: readonly NewsInterestProfile[] = [],
): NewsItem[] {
  return items.map((item) => ({
    ...item,
    relevance: {
      ...scoreNewsItem(item, keywords, profiles, Number.isFinite(Date.parse(now)) ? Date.parse(now) : Date.now()),
      analysedAt: now,
    },
    analysisStatus: 'scored' as const,
  }));
}
