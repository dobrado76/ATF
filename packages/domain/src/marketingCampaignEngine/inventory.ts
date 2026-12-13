import { createHash } from 'node:crypto';

export type InventoryEntry = {
  id: string;
  title: string;
  kind: 'published_article' | 'draft' | 'research' | 'campaign_asset' | 'post' | 'community' | 'newsletter' | 'idea';
  url?: string;
  topics?: string[];
  publishedAt?: string;
  campaignId?: string;
};

export function inventoryFingerprint(entry: Pick<InventoryEntry, 'title' | 'kind' | 'url'>): string {
  const raw = [entry.kind, (entry.url ?? '').toLowerCase(), entry.title.trim().toLowerCase()].join('|');
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

/** Detect near-duplicate titles for the same kind to prevent repeated identical promotion. */
export function findDuplicateCandidates(
  candidate: Pick<InventoryEntry, 'title' | 'kind' | 'url'>,
  inventory: readonly InventoryEntry[],
): InventoryEntry[] {
  const fp = inventoryFingerprint(candidate);
  const normalised = candidate.title.trim().toLowerCase().replace(/\s+/g, ' ');
  return inventory.filter((entry) => {
    if (entry.kind !== candidate.kind && !(entry.kind === 'published_article' && candidate.kind === 'draft')) {
      return false;
    }
    if (candidate.url && entry.url && candidate.url === entry.url) return true;
    if (inventoryFingerprint(entry) === fp) return true;
    const other = entry.title.trim().toLowerCase().replace(/\s+/g, ' ');
    return other === normalised || (normalised.length > 12 && (other.includes(normalised) || normalised.includes(other)));
  });
}

export function contentInventorySearch(
  inventory: readonly InventoryEntry[],
  query: string,
  limit = 40,
): InventoryEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return inventory.slice(0, limit);
  return inventory
    .filter((entry) => {
      const hay = [entry.title, entry.kind, ...(entry.topics ?? []), entry.url ?? ''].join(' ').toLowerCase();
      return hay.includes(q);
    })
    .slice(0, limit);
}
