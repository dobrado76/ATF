import type {
  MetricDefinitionRecord,
  MetricObservationRecord,
  PromotionRecord,
} from '@mmg/schemas';

export type MetricObservationSource = NonNullable<MetricObservationRecord['source']>;

export type MetricCorrectionAudit = {
  sourceKey: string;
  observationId: string;
  metricId: string;
  previousValue: number;
  correctedValue: number;
  previousIngestedAt: string;
  correctedIngestedAt: string;
  operationId: string;
};

export type MetricObservationReconciliation =
  | {
      action: 'insert';
      sourceKey: string;
      observation: MetricObservationRecord;
    }
  | {
      action: 'no_op';
      sourceKey: string;
      observation: MetricObservationRecord;
      duplicateObservationIds: string[];
    }
  | {
      action: 'correction';
      sourceKey: string;
      observation: MetricObservationRecord;
      audit: MetricCorrectionAudit;
      duplicateObservationIds: string[];
    }
  | {
      action: 'conflict';
      sourceKey: string | null;
      observation: MetricObservationRecord;
      reason: 'missing_source' | 'unlike_definition' | 'different_promotion';
    };

export function metricObservationSourceKey(
  input: MetricObservationRecord | MetricObservationSource,
): string | null {
  const source = 'entityType' in input ? input.source : input;
  if (!source) return null;
  if (source.sourceKind === 'web_analytics') {
    return JSON.stringify([
      source.sourceKind,
      source.provider,
      source.datasetId,
      source.recordId,
      source.metricKey,
      source.effectiveAt,
    ]);
  }
  return JSON.stringify([
    source.provider,
    source.remotePostId,
    source.metricKey,
    source.effectiveAt,
  ]);
}

function timestamp(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function latestIngestedObservation(
  observations: readonly MetricObservationRecord[],
): MetricObservationRecord {
  return observations.reduce((latest, candidate) => {
    const latestAt = timestamp(latest.source?.ingestedAt) ?? Number.NEGATIVE_INFINITY;
    const candidateAt =
      timestamp(candidate.source?.ingestedAt) ?? Number.NEGATIVE_INFINITY;
    if (candidateAt !== latestAt) return candidateAt > latestAt ? candidate : latest;
    return candidate.id.localeCompare(latest.id) > 0 ? candidate : latest;
  });
}

export function findMetricObservationBySource(
  observations: readonly MetricObservationRecord[],
  source: MetricObservationSource,
): MetricObservationRecord | null {
  const sourceKey = metricObservationSourceKey(source);
  const matches = observations.filter(
    (observation) => metricObservationSourceKey(observation) === sourceKey,
  );
  return matches.length > 0 ? latestIngestedObservation(matches) : null;
}

export function reconcileMetricObservation(
  existing: readonly MetricObservationRecord[],
  incoming: MetricObservationRecord,
): MetricObservationReconciliation {
  const sourceKey = metricObservationSourceKey(incoming);
  if (!sourceKey || !incoming.source) {
    return {
      action: 'conflict',
      sourceKey,
      observation: incoming,
      reason: 'missing_source',
    };
  }

  const matches = existing.filter(
    (observation) => metricObservationSourceKey(observation) === sourceKey,
  );
  if (matches.length === 0) {
    return { action: 'insert', sourceKey, observation: incoming };
  }

  const current = latestIngestedObservation(matches);
  if (current.metricId !== incoming.metricId) {
    return {
      action: 'conflict',
      sourceKey,
      observation: current,
      reason: 'unlike_definition',
    };
  }
  if (current.promotionId !== incoming.promotionId) {
    return {
      action: 'conflict',
      sourceKey,
      observation: current,
      reason: 'different_promotion',
    };
  }

  const duplicateObservationIds = matches
    .filter((observation) => observation.id !== current.id)
    .map((observation) => observation.id)
    .sort();
  if (current.value === incoming.value) {
    return {
      action: 'no_op',
      sourceKey,
      observation: current,
      duplicateObservationIds,
    };
  }

  const corrected: MetricObservationRecord = {
    ...current,
    ...incoming,
    id: current.id,
    ...(current.createdAt ? { createdAt: current.createdAt } : {}),
  };
  return {
    action: 'correction',
    sourceKey,
    observation: corrected,
    audit: {
      sourceKey,
      observationId: current.id,
      metricId: current.metricId,
      previousValue: current.value,
      correctedValue: incoming.value,
      previousIngestedAt: current.source!.ingestedAt,
      correctedIngestedAt: incoming.source.ingestedAt,
      operationId: incoming.source.operationId,
    },
    duplicateObservationIds,
  };
}

export function metricDefinitionsCompatible(
  left: MetricDefinitionRecord,
  right: MetricDefinitionRecord,
): boolean {
  return (
    left.id === right.id &&
    left.key === right.key &&
    left.unit === right.unit &&
    left.aggregation === right.aggregation
  );
}

export type MetricFreshness = {
  state: 'fresh' | 'stale' | 'unavailable';
  asOf: string | null;
  ageMs: number | null;
  staleAfterMs: number;
};

export function evaluateMetricFreshness(input: {
  asOf?: string | null;
  now: string | number | Date;
  staleAfterMs: number;
}): MetricFreshness {
  const now =
    input.now instanceof Date
      ? input.now.getTime()
      : typeof input.now === 'number'
        ? input.now
        : Date.parse(input.now);
  const asOf = input.asOf ? Date.parse(input.asOf) : Number.NaN;
  const staleAfterMs = Math.max(0, input.staleAfterMs);
  if (!Number.isFinite(now) || !Number.isFinite(asOf)) {
    return {
      state: 'unavailable',
      asOf: input.asOf ?? null,
      ageMs: null,
      staleAfterMs,
    };
  }
  const ageMs = Math.max(0, now - asOf);
  return {
    state: ageMs > staleAfterMs ? 'stale' : 'fresh',
    asOf: input.asOf!,
    ageMs,
    staleAfterMs,
  };
}

export type MetricRollupExclusionReason =
  | 'unavailable'
  | 'unlike_definition'
  | 'older_cumulative_snapshot'
  | 'invalid_effective_time'
  | 'missing_promotion'
  | 'not_latest_for_scope'
  | 'unsupported_aggregation';

export type MetricRollupExclusion = {
  subject: 'promotion' | 'observation';
  id: string;
  promotionId?: string;
  reason: MetricRollupExclusionReason;
};

export type MetricRollupPromotionValue = {
  promotionId: string;
  observationId: string;
  value: number;
  effectiveAt: string;
  ingestedAt: string | null;
  sourceProvider: string | null;
};

export type MarketingMetricRollup = {
  scope: 'promotion' | 'campaign';
  scopeId: string;
  metricId: string;
  definitionKey: string;
  title: string;
  unit: string | null;
  aggregation: MetricDefinitionRecord['aggregation'] | null;
  availability: 'available' | 'unavailable';
  value: number | null;
  effectiveAt: string | null;
  ingestedAt: string | null;
  includedPromotionCount: number;
  excludedPromotionCount: number;
  includedObservationCount: number;
  excludedObservationCount: number;
  promotionValues: MetricRollupPromotionValue[];
  exclusions: MetricRollupExclusion[];
  formula: string;
};

type RollupInput = {
  scope: MarketingMetricRollup['scope'];
  scopeId: string;
  promotions: readonly PromotionRecord[];
  definition: MetricDefinitionRecord;
  observations: readonly MetricObservationRecord[];
};

function observationMatchesDefinition(
  observation: MetricObservationRecord,
  definition: MetricDefinitionRecord,
): boolean {
  if (observation.metricId !== definition.id) return false;
  if (!observation.source) return true;
  return (
    definition.key ===
    `${observation.source.provider}.${observation.source.metricKey}`
  );
}

function effectiveTimestamp(
  observation: MetricObservationRecord,
): { iso: string; time: number } | null {
  const iso = observation.source?.effectiveAt ?? observation.observedAt;
  const time = timestamp(iso);
  return time === null ? null : { iso, time };
}

function compareObservations(
  left: MetricObservationRecord,
  right: MetricObservationRecord,
): number {
  const effective =
    (effectiveTimestamp(left)?.time ?? Number.NEGATIVE_INFINITY) -
    (effectiveTimestamp(right)?.time ?? Number.NEGATIVE_INFINITY);
  if (effective !== 0) return effective;
  const ingested =
    (timestamp(left.source?.ingestedAt) ?? Number.NEGATIVE_INFINITY) -
    (timestamp(right.source?.ingestedAt) ?? Number.NEGATIVE_INFINITY);
  if (ingested !== 0) return ingested;
  return left.id.localeCompare(right.id);
}

function rollupMetric(input: RollupInput): MarketingMetricRollup {
  const promotions = [
    ...new Map(input.promotions.map((promotion) => [promotion.id, promotion])).values(),
  ];
  const promotionIds = new Set(promotions.map((promotion) => promotion.id));
  const scopedObservations = input.observations.filter((observation) => {
    if (observation.promotionId && promotionIds.has(observation.promotionId)) return true;
    return (
      input.scope === 'campaign' &&
      observation.campaignId === input.scopeId
    );
  });
  const exclusions: MetricRollupExclusion[] = [];
  const aggregation = input.definition.aggregation ?? null;

  if (
    aggregation !== 'latest' &&
    aggregation !== 'latest_per_promotion_sum' &&
    aggregation !== 'latest_per_promotion_average'
  ) {
    for (const promotion of promotions) {
      exclusions.push({
        subject: 'promotion',
        id: promotion.id,
        promotionId: promotion.id,
        reason: 'unsupported_aggregation',
      });
    }
    for (const observation of scopedObservations) {
      exclusions.push({
        subject: 'observation',
        id: observation.id,
        ...(observation.promotionId ? { promotionId: observation.promotionId } : {}),
        reason: 'unsupported_aggregation',
      });
    }
    return {
      scope: input.scope,
      scopeId: input.scopeId,
      metricId: input.definition.id,
      definitionKey: input.definition.key,
      title: input.definition.title,
      unit: input.definition.unit ?? null,
      aggregation,
      availability: 'unavailable',
      value: null,
      effectiveAt: null,
      ingestedAt: null,
      includedPromotionCount: 0,
      excludedPromotionCount: promotions.length,
      includedObservationCount: 0,
      excludedObservationCount: scopedObservations.length,
      promotionValues: [],
      exclusions,
      formula: 'Unavailable: the Metric Definition has no supported aggregation rule.',
    };
  }

  const selected: MetricRollupPromotionValue[] = [];
  for (const promotion of promotions) {
    const candidates: MetricObservationRecord[] = [];
    const promotionObservations = scopedObservations.filter(
      (observation) => observation.promotionId === promotion.id,
    );
    for (const observation of promotionObservations) {
      if (!observationMatchesDefinition(observation, input.definition)) {
        exclusions.push({
          subject: 'observation',
          id: observation.id,
          promotionId: promotion.id,
          reason: 'unlike_definition',
        });
      } else if (!effectiveTimestamp(observation)) {
        exclusions.push({
          subject: 'observation',
          id: observation.id,
          promotionId: promotion.id,
          reason: 'invalid_effective_time',
        });
      } else {
        candidates.push(observation);
      }
    }

    candidates.sort(compareObservations);
    const latest = candidates.at(-1);
    for (const observation of candidates.slice(0, -1)) {
      exclusions.push({
        subject: 'observation',
        id: observation.id,
        promotionId: promotion.id,
        reason: 'older_cumulative_snapshot',
      });
    }
    if (!latest) {
      exclusions.push({
        subject: 'promotion',
        id: promotion.id,
        promotionId: promotion.id,
        reason: 'unavailable',
      });
      continue;
    }

    const effective = effectiveTimestamp(latest)!;
    selected.push({
      promotionId: promotion.id,
      observationId: latest.id,
      value: latest.value,
      effectiveAt: effective.iso,
      ingestedAt: latest.source?.ingestedAt ?? null,
      sourceProvider: latest.source?.provider ?? null,
    });
  }

  for (const observation of scopedObservations) {
    if (!observation.promotionId || !promotionIds.has(observation.promotionId)) {
      exclusions.push({
        subject: 'observation',
        id: observation.id,
        ...(observation.promotionId ? { promotionId: observation.promotionId } : {}),
        reason: 'missing_promotion',
      });
    }
  }

  let included = selected;
  if (aggregation === 'latest' && selected.length > 1) {
    included = selected
      .slice()
      .sort((left, right) => {
        const effective =
          Date.parse(left.effectiveAt) - Date.parse(right.effectiveAt);
        if (effective !== 0) return effective;
        return left.observationId.localeCompare(right.observationId);
      })
      .slice(-1);
    const includedIds = new Set(included.map((value) => value.observationId));
    for (const value of selected) {
      if (!includedIds.has(value.observationId)) {
        exclusions.push({
          subject: 'observation',
          id: value.observationId,
          promotionId: value.promotionId,
          reason: 'not_latest_for_scope',
        });
      }
    }
  }

  const values = included.map((item) => item.value);
  const value =
    values.length === 0
      ? null
      : aggregation === 'latest_per_promotion_average'
        ? values.reduce((sum, candidate) => sum + candidate, 0) / values.length
        : aggregation === 'latest'
          ? values[0]!
          : values.reduce((sum, candidate) => sum + candidate, 0);
  const effectiveAt =
    included
      .map((item) => item.effectiveAt)
      .sort((left, right) => Date.parse(left) - Date.parse(right))
      .at(-1) ?? null;
  const ingestedAt =
    included
      .map((item) => item.ingestedAt)
      .filter((candidate): candidate is string => candidate !== null)
      .sort((left, right) => Date.parse(left) - Date.parse(right))
      .at(-1) ?? null;
  const includedPromotionIds = new Set(included.map((item) => item.promotionId));
  const formula =
    aggregation === 'latest_per_promotion_sum'
      ? `Latest cumulative observation per Promotion, summed across ${included.length} Promotion(s).`
      : aggregation === 'latest_per_promotion_average'
        ? `Latest cumulative observation per Promotion, averaged across ${included.length} Promotion(s).`
        : 'Latest eligible observation across the scope.';

  return {
    scope: input.scope,
    scopeId: input.scopeId,
    metricId: input.definition.id,
    definitionKey: input.definition.key,
    title: input.definition.title,
    unit: input.definition.unit ?? null,
    aggregation,
    availability: value === null ? 'unavailable' : 'available',
    value,
    effectiveAt,
    ingestedAt,
    includedPromotionCount: includedPromotionIds.size,
    excludedPromotionCount: promotions.length - includedPromotionIds.size,
    includedObservationCount: included.length,
    excludedObservationCount: scopedObservations.length - included.length,
    promotionValues: included,
    exclusions,
    formula,
  };
}

export function rollupPromotionMetric(input: {
  promotion: PromotionRecord;
  definition: MetricDefinitionRecord;
  observations: readonly MetricObservationRecord[];
}): MarketingMetricRollup {
  return rollupMetric({
    scope: 'promotion',
    scopeId: input.promotion.id,
    promotions: [input.promotion],
    definition: input.definition,
    observations: input.observations,
  });
}

export function rollupCampaignMetric(input: {
  campaignId: string;
  promotions: readonly PromotionRecord[];
  definition: MetricDefinitionRecord;
  observations: readonly MetricObservationRecord[];
}): MarketingMetricRollup {
  return rollupMetric({
    scope: 'campaign',
    scopeId: input.campaignId,
    promotions: input.promotions.filter(
      (promotion) => promotion.campaignId === input.campaignId,
    ),
    definition: input.definition,
    observations: input.observations,
  });
}
