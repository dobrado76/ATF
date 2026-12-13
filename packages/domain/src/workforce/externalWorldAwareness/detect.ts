import { contentFingerprint, developmentFingerprint } from './fingerprint.js';
import type { ChangeKind, ExternalObservation, ExternalSource, SourceAuthority } from './types.js';

/** Recorded fixture / structured feed item for deterministic detection. */
export type StructuredFeedItem = {
  id: string;
  title: string;
  summary: string;
  url?: string;
  publishedAt: string;
  changeKind: ChangeKind;
  structured?: Record<string, string | number | boolean>;
  structuredKey?: string;
};

/**
 * Prefer deterministic comparisons for structured sources.
 * Model inference is not used here — semantic analysis is opt-in elsewhere.
 */
export function detectChangesFromFeed(input: {
  source: ExternalSource;
  previousFingerprints: Set<string>;
  items: StructuredFeedItem[];
  now: string;
}): { observations: ExternalObservation[]; skippedUnchanged: number; skippedStale: number } {
  const observations: ExternalObservation[] = [];
  let skippedUnchanged = 0;
  let skippedStale = 0;
  const staleBefore = Date.parse(input.now) - 1000 * 60 * 60 * 24 * 365;

  for (const item of input.items) {
    const published = Date.parse(item.publishedAt);
    if (Number.isFinite(published) && published < staleBefore) {
      skippedStale += 1;
      continue;
    }
    const fp = contentFingerprint({
      key: item.structuredKey ?? input.source.structuredKey ?? item.id,
      kind: item.changeKind,
      structured: item.structured ?? {},
      title: item.title,
    });
    if (input.previousFingerprints.has(fp)) {
      skippedUnchanged += 1;
      continue;
    }
    observations.push({
      id: `obs-${item.id}`,
      sourceId: input.source.id,
      ...(item.url ? { sourceUrl: item.url } : input.source.url ? { sourceUrl: input.source.url } : {}),
      observedAt: input.now,
      changeKind: item.changeKind,
      title: item.title,
      summary: item.summary,
      contentFingerprint: fp,
      ...(item.structured ? { structured: item.structured } : {}),
      authority: input.source.authority,
    });
  }
  return { observations, skippedUnchanged, skippedStale };
}

export function detectPriceChange(input: {
  sourceId: string;
  authority: SourceAuthority;
  productKey: string;
  previousPrice?: number;
  nextPrice: number;
  currency: string;
  now: string;
  url?: string;
}): ExternalObservation | null {
  if (input.previousPrice == null || input.previousPrice === input.nextPrice) return null;
  return {
    id: `obs-price-${input.productKey}`,
    sourceId: input.sourceId,
    ...(input.url ? { sourceUrl: input.url } : {}),
    observedAt: input.now,
    changeKind: 'price_change',
    title: `Price change: ${input.productKey}`,
    summary: `${input.previousPrice} → ${input.nextPrice} ${input.currency}`,
    contentFingerprint: contentFingerprint({
      key: input.productKey,
      kind: 'price_change',
      previous: input.previousPrice,
      next: input.nextPrice,
    }),
    structured: {
      productKey: input.productKey,
      previousPrice: input.previousPrice,
      nextPrice: input.nextPrice,
      currency: input.currency,
    },
    authority: input.authority,
  };
}

export function eventFingerprintFromObservation(obs: ExternalObservation): string {
  const versionOrId = String(obs.structured?.version ?? obs.structured?.cve ?? obs.structured?.productKey ?? '');
  return developmentFingerprint({
    changeKind: obs.changeKind,
    structuredKey: typeof obs.structured?.productKey === 'string' ? obs.structured.productKey : undefined,
    title: obs.title,
    versionOrId,
  });
}
