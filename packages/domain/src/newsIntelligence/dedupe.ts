import { createHash } from 'node:crypto';
import type { NewsItem } from './types.js';

function normaliseTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function titleSimilarityKey(title: string): string {
  return normaliseTitle(title).split(' ').filter((w) => w.length > 3).slice(0, 8).join(' ');
}

export function clusterIdFor(item: Pick<NewsItem, 'canonicalUrl' | 'url' | 'title' | 'contentFingerprint'>): string {
  const canon = item.canonicalUrl || item.url;
  if (canon) return `url_${createHash('sha256').update(canon).digest('hex').slice(0, 12)}`;
  const titleKey = titleSimilarityKey(item.title);
  if (titleKey.length >= 12) return `title_${createHash('sha256').update(titleKey).digest('hex').slice(0, 12)}`;
  return `hash_${item.contentFingerprint.slice(0, 12)}`;
}

/**
 * Mark duplicates while keeping distinct sources as evidence.
 * First item in cluster stays primary; later ones point duplicateOfId at it.
 */
export function applyDeduplication(items: NewsItem[]): { items: NewsItem[]; duplicateCount: number } {
  const byCluster = new Map<string, string>();
  let duplicateCount = 0;
  const next = items.map((item) => {
    const clusterId = clusterIdFor(item);
    const primary = byCluster.get(clusterId);
    if (!primary) {
      byCluster.set(clusterId, item.id);
      return { ...item, clusterId, duplicateOfId: undefined };
    }
    if (primary === item.id) return { ...item, clusterId };
    duplicateCount += 1;
    return { ...item, clusterId, duplicateOfId: primary };
  });
  return { items: next, duplicateCount };
}

export function primaryItems(items: readonly NewsItem[]): NewsItem[] {
  return items.filter((item) => !item.duplicateOfId && !item.dismissed && !item.archived);
}
