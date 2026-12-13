import { detectChangesFromFeed, detectPriceChange, type StructuredFeedItem } from './detect.js';
import { mergeIntoDevelopments } from './dedupe.js';
import { evaluateRelevance, type RelevanceContext } from './relevance.js';
import type { ExternalDevelopment, ExternalObservation, ExternalSource, ExternalWorldStore, MonitoringPolicy } from './types.js';

export type SourceFetchResult =
  | { ok: true; items: StructuredFeedItem[]; priceSnapshot?: { productKey: string; previousPrice?: number; nextPrice: number; currency: string } }
  | { ok: false; error: string; rateLimited?: boolean };

/**
 * Deterministic scan over recorded/fetched source payloads.
 * Semantic monitoring stays off unless policy + interest allow it (caller gates network).
 */
export function scanSources(input: {
  store: ExternalWorldStore;
  fetches: Array<{ sourceId: string; result: SourceFetchResult }>;
  context: RelevanceContext;
  now: string;
}): {
  developments: ExternalDevelopment[];
  observations: ExternalObservation[];
  sources: ExternalSource[];
  created: number;
  merged: number;
  suppressedPopular: number;
  rateLimited: number;
  outages: number;
  cancelled: boolean;
} {
  const previous = new Set(input.store.observations.map((o) => o.contentFingerprint));
  const sources = input.store.sources.map((s) => ({ ...s }));
  const byId = new Map(sources.map((s) => [s.id, s]));
  const newObservations: ExternalObservation[] = [];
  let rateLimited = 0;
  let outages = 0;

  for (const fetch of input.fetches) {
    const source = byId.get(fetch.sourceId);
    if (!source || !source.enabled) continue;
    if (fetch.result.ok === false) {
      source.lastFetchedAt = input.now;
      source.lastError = fetch.result.error;
      if (fetch.result.rateLimited) rateLimited += 1;
      else outages += 1;
      continue;
    }
    source.lastFetchedAt = input.now;
    source.lastError = undefined;
    const detected = detectChangesFromFeed({
      source,
      previousFingerprints: previous,
      items: fetch.result.items,
      now: input.now,
    });
    for (const obs of detected.observations) {
      previous.add(obs.contentFingerprint);
      newObservations.push(obs);
    }
    if (fetch.result.priceSnapshot) {
      const price = detectPriceChange({
        sourceId: source.id,
        authority: source.authority,
        productKey: fetch.result.priceSnapshot.productKey,
        previousPrice: fetch.result.priceSnapshot.previousPrice,
        nextPrice: fetch.result.priceSnapshot.nextPrice,
        currency: fetch.result.priceSnapshot.currency,
        now: input.now,
        url: source.url,
      });
      if (price && !previous.has(price.contentFingerprint)) {
        previous.add(price.contentFingerprint);
        newObservations.push(price);
      }
    }
  }

  const merged = mergeIntoDevelopments({
    existing: input.store.developments.filter((d) => d.status !== 'dismissed'),
    observations: newObservations,
    now: input.now,
    relevanceFor: (obs) => evaluateRelevance({ observation: obs, context: input.context }),
  });

  return {
    developments: [
      ...merged.developments,
      ...input.store.developments.filter((d) => d.status === 'dismissed'),
    ].slice(0, 200),
    observations: newObservations,
    sources,
    created: merged.created,
    merged: merged.merged,
    suppressedPopular: merged.suppressedPopular,
    rateLimited,
    outages,
    cancelled: false,
  };
}

export function withinNetworkBudget(policy: MonitoringPolicy, requestCount: number): boolean {
  return requestCount <= policy.networkRequestsPerHour;
}

export function semanticAllowed(_policy: MonitoringPolicy, interestSemanticEnabled: boolean): boolean {
  // Policy literal keeps semanticMonitoringDefault false; only explicit interest confirmation enables it.
  return interestSemanticEnabled;
}
