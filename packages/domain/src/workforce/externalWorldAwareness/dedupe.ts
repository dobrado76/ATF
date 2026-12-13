import { eventFingerprintFromObservation } from './detect.js';
import type { ExternalDevelopment, ExternalObservation } from './types.js';
import type { evaluateRelevance } from './relevance.js';

type Relevance = ReturnType<typeof evaluateRelevance>;

/**
 * Merge observations that describe the same event; refresh last verification.
 */
export function mergeIntoDevelopments(input: {
  existing: ExternalDevelopment[];
  observations: ExternalObservation[];
  relevanceFor: (obs: ExternalObservation) => Relevance;
  now: string;
}): { developments: ExternalDevelopment[]; created: number; merged: number; suppressedPopular: number } {
  const byFp = new Map(input.existing.map((d) => [d.fingerprint, { ...d }]));
  let created = 0;
  let merged = 0;
  let suppressedPopular = 0;

  for (const obs of input.observations) {
    const fp = eventFingerprintFromObservation(obs);
    const relevance = input.relevanceFor(obs);
    if (relevance.popularityOnly || relevance.recommendedAction === 'none') {
      if (relevance.popularityOnly) suppressedPopular += 1;
      // Still track informational low-score items lightly if they match a watch
      if (relevance.score < 12 && !relevance.watchInterestIds.length) continue;
    }

    const prior = byFp.get(fp);
    if (prior) {
      merged += 1;
      const sourceIds = [...new Set([...prior.sourceIds, obs.sourceId])];
      const sourceUrls = [...new Set([...prior.sourceUrls, ...(obs.sourceUrl ? [obs.sourceUrl] : [])])];
      byFp.set(fp, {
        ...prior,
        lastVerifiedAt: input.now,
        sourceIds,
        sourceUrls,
        relevanceScore: Math.max(prior.relevanceScore, relevance.score),
        relevanceReasons: [...new Set([...prior.relevanceReasons, ...relevance.reasons])].slice(0, 12),
        affectedEntities: mergeAffected(prior.affectedEntities, relevance.affectedEntities),
        history: [...prior.history, { at: input.now, event: 'reverified', note: obs.sourceId }].slice(-40),
      });
      continue;
    }

    created += 1;
    byFp.set(fp, {
      id: `dev-${fp}`,
      fingerprint: fp,
      title: obs.title,
      changeKind: obs.changeKind,
      summary: obs.summary,
      watchInterestIds: relevance.watchInterestIds,
      sourceIds: [obs.sourceId],
      sourceUrls: obs.sourceUrl ? [obs.sourceUrl] : [],
      firstDetectedAt: input.now,
      lastVerifiedAt: input.now,
      affectedEntities: relevance.affectedEntities,
      relevanceScore: relevance.score,
      relevanceReasons: relevance.reasons,
      popularityOnly: relevance.popularityOnly,
      status: 'detected',
      recommendedAction: relevance.recommendedAction,
      history: [{ at: input.now, event: 'detected', note: obs.sourceId }],
    });
  }

  const developments = [...byFp.values()].sort((a, b) => b.relevanceScore - a.relevanceScore || b.lastVerifiedAt.localeCompare(a.lastVerifiedAt));
  return { developments, created, merged, suppressedPopular };
}

function mergeAffected(
  a: ExternalDevelopment['affectedEntities'],
  b: ExternalDevelopment['affectedEntities'],
): ExternalDevelopment['affectedEntities'] {
  const key = (item: { kind: string; id: string }) => `${item.kind}:${item.id}`;
  const map = new Map(a.map((item) => [key(item), item]));
  for (const item of b) map.set(key(item), item);
  return [...map.values()].slice(0, 20);
}
