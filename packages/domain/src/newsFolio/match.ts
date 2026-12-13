import type { FolioArticle, FolioSource, FolioTopic } from './types.js';

const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
  'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'ref', 'source', 's',
]);

const STOP_WORDS = new Set(['the', 'a', 'an', 'and', 'or', 'for', 'to', 'of', 'in', 'on', 'with', 'by', 'is', 'are', 'new', 'how', 'why', 'what']);

export function normalizeCanonicalUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = '';
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) parsed.searchParams.delete(key);
    }
    parsed.searchParams.sort();
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    let result = parsed.toString();
    if (result.endsWith('/') && parsed.pathname !== '/') result = result.slice(0, -1);
    return result;
  } catch {
    return rawUrl.trim();
  }
}

export function tokenizeTitle(title: string): string[] {
  return title.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((word) => word.length > 1 && !STOP_WORDS.has(word));
}

export function titleSimilarity(titleA: string, titleB: string): number {
  const a = new Set(tokenizeTitle(titleA));
  const b = new Set(tokenizeTitle(titleB));
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsTerm(haystack: string, term: string): boolean {
  const clean = term.trim().toLowerCase();
  if (!clean) return false;
  if (clean.length <= 5 && /^[a-z0-9]+$/.test(clean)) return new RegExp(`\\b${escapeRegExp(clean)}\\b`, 'i').test(haystack);
  return haystack.includes(clean);
}

export function evaluateTopicMatch(
  title: string,
  excerpt: string,
  content: string,
  source: FolioSource | undefined,
  topic: FolioTopic,
): { matched: boolean; matchStrength: number } {
  if (topic.sourceIds.length > 0 && source && !topic.sourceIds.includes(source.id)) return { matched: false, matchStrength: 0 };
  const titleLower = title.toLowerCase();
  const bodyLower = `${excerpt}\n${content}`.toLowerCase();
  const combined = `${titleLower}\n${bodyLower}`;
  const hasRequiredPhrase = topic.requiredPhrases.some((phrase) => containsTerm(combined, phrase));
  const hasExcluded = topic.excludeTerms.some((term) => containsTerm(combined, term));
  if (hasExcluded && !hasRequiredPhrase) return { matched: false, matchStrength: 0 };

  if (topic.mode === 'product-tracker') {
    const dedicated = Boolean(source?.official && (source.id.includes(topic.slug) || source.name.toLowerCase().includes(topic.name.toLowerCase())));
    const hasContext = topic.contextTerms.length === 0 || topic.contextTerms.some((term) => containsTerm(combined, term));
    const titleHits = topic.includeTerms.filter((term) => containsTerm(titleLower, term));
    const bodyHits = topic.includeTerms.filter((term) => containsTerm(bodyLower, term));
    const qualified = hasRequiredPhrase || dedicated || ((titleHits.length > 0 || bodyHits.length > 0) && hasContext);
    if (!qualified) return { matched: false, matchStrength: 0 };
    let strength = 45;
    if (hasRequiredPhrase) strength += 25;
    if (topic.requiredPhrases.some((phrase) => containsTerm(titleLower, phrase))) strength += 15;
    strength += Math.min(20, titleHits.length * 10 + bodyHits.length * 4);
    if (source?.official) strength += 10;
    return { matched: true, matchStrength: Math.min(100, strength) };
  }

  const titleHits = topic.includeTerms.filter((term) => containsTerm(titleLower, term));
  const bodyHits = topic.includeTerms.filter((term) => containsTerm(bodyLower, term));
  if (topic.includeTerms.length > 0 && titleHits.length === 0 && bodyHits.length === 0 && !hasRequiredPhrase) {
    return { matched: false, matchStrength: 0 };
  }
  let strength = 35;
  strength += Math.min(35, titleHits.length * 18);
  strength += Math.min(20, bodyHits.length * 6);
  if (hasRequiredPhrase) strength += 15;
  if (source?.official) strength += 8;
  return { matched: true, matchStrength: Math.min(100, strength) };
}

export function pickWinningTopic(candidates: Array<{ topic: FolioTopic; matchStrength: number }>): { topicId: string; matchStrength: number } | null {
  let best: { topic: FolioTopic; matchStrength: number; composite: number } | null = null;
  for (const candidate of candidates) {
    const composite = candidate.topic.priority * 0.65 + candidate.matchStrength * 0.35 + (candidate.topic.mode === 'product-tracker' ? 8 : 0);
    if (
      !best
      || composite > best.composite
      || (composite === best.composite && candidate.topic.priority > best.topic.priority)
      || (composite === best.composite && candidate.topic.priority === best.topic.priority && candidate.matchStrength > best.matchStrength)
    ) {
      best = { topic: candidate.topic, matchStrength: candidate.matchStrength, composite };
    }
  }
  return best ? { topicId: best.topic.id, matchStrength: best.matchStrength } : null;
}

export function computeRelevanceScore(
  article: Pick<FolioArticle, 'publishedAt' | 'topicScores' | 'topics' | 'officialSource'>,
  topicsById: Map<string, FolioTopic>,
  sourcePriorityBoost = 0,
  nowMs = Date.now(),
): number {
  if (article.topics.length === 0) return 10;
  let maxTopicPriority = 0;
  let maxMatchStrength = 0;
  for (const topicId of article.topics) {
    const priority = topicsById.get(topicId)?.priority ?? 50;
    const strength = article.topicScores[topicId] ?? 50;
    if (priority > maxTopicPriority) maxTopicPriority = priority;
    if (strength > maxMatchStrength) maxMatchStrength = strength;
  }
  const ageHours = Math.max(0, (nowMs - new Date(article.publishedAt).getTime()) / 3_600_000);
  const freshness = 100 * Math.exp(-ageHours / 48);
  const score = maxTopicPriority * 0.45 + maxMatchStrength * 0.25 + freshness * 0.3
    + Math.min(12, Math.max(0, article.topics.length - 1) * 6)
    + (article.officialSource ? 8 : 0)
    + Math.min(10, sourcePriorityBoost * 0.25);
  return Math.round(score * 100) / 100;
}

export function findDuplicateArticle(candidateUrl: string, candidateTitle: string, candidatePublishedAt: string, existing: FolioArticle[]): FolioArticle | null {
  const normUrl = normalizeCanonicalUrl(candidateUrl);
  const candidateTime = new Date(candidatePublishedAt).getTime();
  const windowMs = 72 * 60 * 60 * 1000;
  for (const article of existing) {
    if (normalizeCanonicalUrl(article.canonicalUrl) === normUrl) return article;
    if (Math.abs(candidateTime - new Date(article.publishedAt).getTime()) <= windowMs && titleSimilarity(candidateTitle, article.title) >= 0.82) {
      return article;
    }
  }
  return null;
}
