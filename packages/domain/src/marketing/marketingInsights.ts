export const MARKETING_ANALYSIS_TASK_VERSION = 'marketing-analysis-v1';

export type MarketingInsightPromotion = {
  id: string;
  title: string;
  channel?: string;
  tags?: string[];
  angle?: string;
  approvalState?: string;
  status?: string;
};

export type MarketingInsightMetricDefinition = {
  id: string;
  title: string;
  direction?: 'higher_better' | 'lower_better' | 'neutral';
  unit?: string;
};

export type MarketingInsightObservation = {
  id: string;
  metricId: string;
  promotionId?: string;
  value: number;
  effectiveAt: string;
  ingestedAt?: string;
};

export type MarketingInsightComparison = {
  key: string;
  average: number;
  promotionCount: number;
};

export type MarketingInsightMetricResult = {
  metricId: string;
  title: string;
  direction: 'higher_better' | 'lower_better' | 'neutral';
  unit?: string;
  top: Array<{ promotionId: string; title: string; value: number }>;
  bottom: Array<{ promotionId: string; title: string; value: number }>;
  byChannel: MarketingInsightComparison[];
  byTag: MarketingInsightComparison[];
  byAngle: MarketingInsightComparison[];
  exclusions: Array<{ id: string; reason: string }>;
};

export type MarketingInsightsSummary = {
  taskVersion: typeof MARKETING_ANALYSIS_TASK_VERSION;
  campaignId: string;
  generatedAt: string;
  reviewBacklog: Array<{ promotionId: string; title: string }>;
  freshness: {
    fresh: number;
    stale: number;
    unavailable: number;
    staleAfterMs: number;
  };
  metrics: MarketingInsightMetricResult[];
  warnings: string[];
};

type LatestValue = {
  promotion: MarketingInsightPromotion;
  observation: MarketingInsightObservation;
  timestamp: number;
};

function compareValues(
  left: LatestValue,
  right: LatestValue,
  direction: MarketingInsightMetricResult['direction'],
): number {
  const delta =
    direction === 'lower_better'
      ? left.observation.value - right.observation.value
      : right.observation.value - left.observation.value;
  return delta || left.promotion.id.localeCompare(right.promotion.id);
}

function comparisons(
  values: LatestValue[],
  keys: (promotion: MarketingInsightPromotion) => string[],
  direction: MarketingInsightMetricResult['direction'],
): MarketingInsightComparison[] {
  const grouped = new Map<string, LatestValue[]>();
  for (const value of values) {
    for (const key of [...new Set(keys(value.promotion).map((item) => item.trim()).filter(Boolean))]) {
      grouped.set(key, [...(grouped.get(key) ?? []), value]);
    }
  }
  return [...grouped.entries()]
    .map(([key, rows]) => ({
      key,
      average:
        rows.reduce((total, row) => total + row.observation.value, 0) /
        rows.length,
      promotionCount: rows.length,
    }))
    .sort(
      (left, right) =>
        (direction === 'lower_better'
          ? left.average - right.average
          : right.average - left.average) ||
        left.key.localeCompare(right.key),
    );
}

export function buildMarketingInsights(input: {
  campaignId: string;
  promotions: readonly MarketingInsightPromotion[];
  definitions: readonly MarketingInsightMetricDefinition[];
  observations: readonly MarketingInsightObservation[];
  now?: Date;
  staleAfterMs?: number;
}): MarketingInsightsSummary {
  const now = input.now ?? new Date();
  const staleAfterMs = input.staleAfterMs ?? 24 * 60 * 60 * 1000;
  const promotionById = new Map(
    input.promotions.map((promotion) => [promotion.id, promotion]),
  );
  let fresh = 0;
  let stale = 0;
  let unavailable = 0;
  const metrics = input.definitions
    .slice()
    .sort(
      (left, right) =>
        left.title.localeCompare(right.title) || left.id.localeCompare(right.id),
    )
    .map((definition): MarketingInsightMetricResult => {
      const latest = new Map<string, LatestValue>();
      const exclusions: MarketingInsightMetricResult['exclusions'] = [];
      for (const observation of input.observations.filter(
        (candidate) => candidate.metricId === definition.id,
      )) {
        const promotion = observation.promotionId
          ? promotionById.get(observation.promotionId)
          : undefined;
        const timestamp = Date.parse(observation.effectiveAt);
        if (!promotion) {
          exclusions.push({ id: observation.id, reason: 'Missing Campaign Promotion link' });
          continue;
        }
        if (!Number.isFinite(observation.value) || !Number.isFinite(timestamp)) {
          exclusions.push({ id: observation.id, reason: 'Invalid value or effective time' });
          continue;
        }
        const current = latest.get(promotion.id);
        if (
          !current ||
          timestamp > current.timestamp ||
          (timestamp === current.timestamp &&
            observation.id.localeCompare(current.observation.id) > 0)
        ) {
          latest.set(promotion.id, { promotion, observation, timestamp });
        }
      }
      const rows = [...latest.values()];
      const latestTimestamp =
        rows.length > 0 ? Math.max(...rows.map((row) => row.timestamp)) : null;
      if (latestTimestamp == null) unavailable += 1;
      else if (now.getTime() - latestTimestamp > staleAfterMs) stale += 1;
      else fresh += 1;
      const direction = definition.direction ?? 'neutral';
      const ranked = rows.sort((left, right) =>
        compareValues(left, right, direction),
      );
      const topCount = Math.min(3, Math.ceil(ranked.length / 2));
      const bottomCount = Math.min(3, ranked.length - topCount);
      const bottomRows =
        bottomCount > 0 ? ranked.slice(-bottomCount).reverse() : [];
      return {
        metricId: definition.id,
        title: definition.title,
        direction,
        ...(definition.unit ? { unit: definition.unit } : {}),
        top: ranked.slice(0, topCount).map((row) => ({
          promotionId: row.promotion.id,
          title: row.promotion.title,
          value: row.observation.value,
        })),
        bottom: bottomRows.map((row) => ({
          promotionId: row.promotion.id,
          title: row.promotion.title,
          value: row.observation.value,
        })),
        byChannel: comparisons(
          ranked,
          (promotion) => (promotion.channel ? [promotion.channel] : []),
          direction,
        ),
        byTag: comparisons(
          ranked,
          (promotion) => promotion.tags ?? [],
          direction,
        ),
        byAngle: comparisons(
          ranked,
          (promotion) => (promotion.angle ? [promotion.angle] : []),
          direction,
        ),
        exclusions: exclusions.sort((left, right) => left.id.localeCompare(right.id)),
      };
    });

  return {
    taskVersion: MARKETING_ANALYSIS_TASK_VERSION,
    campaignId: input.campaignId,
    generatedAt: now.toISOString(),
    reviewBacklog: input.promotions
      .filter((promotion) => promotion.approvalState === 'pending_review')
      .map((promotion) => ({
        promotionId: promotion.id,
        title: promotion.title,
      }))
      .sort((left, right) => left.title.localeCompare(right.title)),
    freshness: { fresh, stale, unavailable, staleAfterMs },
    metrics,
    warnings: [
      'Comparisons are descriptive and use the latest compatible canonical observation per Promotion.',
      'Buffer engagement and click metrics do not prove website visits, conversions, or causal attribution.',
      ...(metrics.length === 0
        ? ['No compatible metric definitions and observations are available yet.']
        : []),
    ],
  };
}
