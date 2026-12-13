import type {
  MetricDefinitionRecord,
  MetricObservationRecord,
  PromotionRecord,
} from '@mmg/schemas';
import { describe, expect, it } from 'vitest';
import {
  BUFFER_METRIC_DEFINITION_ALLOWLIST,
  bufferMetricDefinition,
  evaluateMetricFreshness,
  mapBufferMetrics,
  metricDefinitionsCompatible,
  metricObservationSourceKey,
  reconcileMetricObservation,
  rollupCampaignMetric,
  rollupPromotionMetric,
} from './index.js';

const CAMPAIGN_ID = 'MMG-CAMP-performance';
const METRIC_ID = 'MMG-METRIC-impressions';

function metricDefinition(
  overrides: Partial<MetricDefinitionRecord> = {},
): MetricDefinitionRecord {
  return {
    $schema: 'mmg://schemas/metric_definition/1.0.0',
    schemaVersion: '1.0.0',
    id: METRIC_ID,
    entityType: 'metric_definition',
    title: 'Buffer impressions',
    key: 'buffer.impressions',
    unit: 'count',
    aggregation: 'latest_per_promotion_sum',
    ...overrides,
  };
}

function promotion(
  id: string,
  overrides: Partial<PromotionRecord> = {},
): PromotionRecord {
  return {
    $schema: 'mmg://schemas/promotion/1.0.0',
    schemaVersion: '1.0.0',
    id,
    entityType: 'promotion',
    title: id,
    assetId: `MMG-ASSET-${id}`,
    campaignId: CAMPAIGN_ID,
    channel: 'linkedin',
    status: 'published',
    ...overrides,
  };
}

function observation(
  id: string,
  promotionId: string,
  value: number,
  effectiveAt: string,
  overrides: Partial<MetricObservationRecord> = {},
): MetricObservationRecord {
  return {
    $schema: 'mmg://schemas/metric_observation/1.0.0',
    schemaVersion: '1.0.0',
    id,
    entityType: 'metric_observation',
    metricId: METRIC_ID,
    value,
    observedAt: effectiveAt,
    campaignId: CAMPAIGN_ID,
    promotionId,
    source: {
      provider: 'buffer',
      remotePostId: `buffer-${promotionId}`,
      metricKey: 'impressions',
      effectiveAt,
      ingestedAt: effectiveAt,
      operationId: `sync-${id}`,
    },
    ...overrides,
  };
}

describe('Buffer metric mapping', () => {
  it('maps only the curated metric keys and reports unknown keys', () => {
    expect(Object.keys(BUFFER_METRIC_DEFINITION_ALLOWLIST)).toEqual([
      'impressions',
      'reactions',
      'comments',
      'clicks',
    ]);
    expect(bufferMetricDefinition('impressions')).toMatchObject({
      title: 'Buffer impressions',
      unit: 'count',
      aggregation: 'latest_per_promotion_sum',
    });
    expect(bufferMetricDefinition('engagement_rate')).toBeNull();

    const report = mapBufferMetrics([
      { type: 'clicks', name: 'Clicks', value: 0, unit: 'count' },
      { type: 'video_views', name: 'Video views', value: 12, unit: 'count' },
      { type: 'video_views', name: 'Video views', value: 14, unit: 'count' },
    ]);
    expect(report.mapped).toHaveLength(1);
    expect(report.mapped[0]?.metric.value).toBe(0);
    expect(report.unknown).toHaveLength(2);
    expect(report.unknownKeys).toEqual(['video_views']);
  });
});

describe('Metric observation reconciliation', () => {
  it('uses provider/post/key/effective time for no-op deduplication', () => {
    const existing = observation(
      'MMG-METRICOBS-existing',
      'MMG-PROMO-one',
      842,
      '2026-09-15T02:30:00.000Z',
    );
    const repeated = observation(
      'MMG-METRICOBS-repeated',
      'MMG-PROMO-one',
      842,
      '2026-09-15T02:30:00.000Z',
      {
        source: {
          ...existing.source!,
          ingestedAt: '2026-09-16T02:30:00.000Z',
          operationId: 'sync-repeat',
        },
      },
    );

    expect(metricObservationSourceKey(existing)).toBe(
      metricObservationSourceKey(repeated),
    );
    expect(reconcileMetricObservation([existing], repeated)).toMatchObject({
      action: 'no_op',
      observation: { id: existing.id, value: 842 },
    });
  });

  it('returns a correction retaining identity and auditing the previous value', () => {
    const existing = observation(
      'MMG-METRICOBS-existing',
      'MMG-PROMO-one',
      820,
      '2026-09-15T02:30:00.000Z',
    );
    const corrected = observation(
      'MMG-METRICOBS-new-id',
      'MMG-PROMO-one',
      842,
      '2026-09-15T02:30:00.000Z',
      {
        source: {
          ...existing.source!,
          ingestedAt: '2026-09-16T02:30:00.000Z',
          operationId: 'sync-correction',
        },
      },
    );

    const result = reconcileMetricObservation([existing], corrected);
    expect(result).toMatchObject({
      action: 'correction',
      observation: { id: existing.id, value: 842 },
      audit: {
        observationId: existing.id,
        previousValue: 820,
        correctedValue: 842,
        operationId: 'sync-correction',
      },
    });
  });
});

describe('Explainable marketing metric rollups', () => {
  it('selects the latest cumulative Promotion snapshot instead of summing dates', () => {
    const promo = promotion('MMG-PROMO-one');
    const observations = [
      observation(
        'MMG-METRICOBS-day-one',
        promo.id,
        720,
        '2026-09-14T23:30:00.000Z',
      ),
      observation(
        'MMG-METRICOBS-day-two',
        promo.id,
        842,
        '2026-09-15T02:30:00.000Z',
      ),
    ];

    const promotionRollup = rollupPromotionMetric({
      promotion: promo,
      definition: metricDefinition(),
      observations,
    });
    const campaignRollup = rollupCampaignMetric({
      campaignId: CAMPAIGN_ID,
      promotions: [promo],
      definition: metricDefinition(),
      observations,
    });

    expect(promotionRollup.value).toBe(842);
    expect(campaignRollup).toMatchObject({
      value: 842,
      availability: 'available',
      includedPromotionCount: 1,
      excludedPromotionCount: 0,
      includedObservationCount: 1,
      excludedObservationCount: 1,
    });
    expect(campaignRollup.formula).toContain('Latest cumulative observation');
    expect(campaignRollup.exclusions).toContainEqual({
      subject: 'observation',
      id: 'MMG-METRICOBS-day-one',
      promotionId: promo.id,
      reason: 'older_cumulative_snapshot',
    });
  });

  it('preserves unavailable separately from an observed zero', () => {
    const measured = promotion('MMG-PROMO-measured');
    const unavailable = promotion('MMG-PROMO-unavailable');
    const noData = rollupPromotionMetric({
      promotion: unavailable,
      definition: metricDefinition(),
      observations: [],
    });
    expect(noData).toMatchObject({
      availability: 'unavailable',
      value: null,
      includedPromotionCount: 0,
      excludedPromotionCount: 1,
    });

    const withZero = rollupCampaignMetric({
      campaignId: CAMPAIGN_ID,
      promotions: [measured, unavailable],
      definition: metricDefinition(),
      observations: [
        observation(
          'MMG-METRICOBS-zero',
          measured.id,
          0,
          '2026-09-15T02:30:00.000Z',
        ),
      ],
    });
    expect(withZero).toMatchObject({
      availability: 'available',
      value: 0,
      includedPromotionCount: 1,
      excludedPromotionCount: 1,
    });
  });

  it('keeps observations from unlike definitions out of totals', () => {
    const promo = promotion('MMG-PROMO-one');
    const requested = metricDefinition();
    const unlike = metricDefinition({
      id: 'MMG-METRIC-provider-reach',
      key: 'other.reach',
      title: 'Other provider reach',
    });
    const rollup = rollupCampaignMetric({
      campaignId: CAMPAIGN_ID,
      promotions: [promo],
      definition: requested,
      observations: [
        observation(
          'MMG-METRICOBS-impressions',
          promo.id,
          12,
          '2026-09-15T02:30:00.000Z',
        ),
        observation(
          'MMG-METRICOBS-unlike',
          promo.id,
          999,
          '2026-09-16T02:30:00.000Z',
          {
            metricId: unlike.id,
            source: {
              provider: 'other',
              remotePostId: 'other-post',
              metricKey: 'reach',
              effectiveAt: '2026-09-16T02:30:00.000Z',
              ingestedAt: '2026-09-16T03:00:00.000Z',
              operationId: 'other-sync',
            },
          },
        ),
      ],
    });

    expect(metricDefinitionsCompatible(requested, unlike)).toBe(false);
    expect(rollup.value).toBe(12);
    expect(rollup.exclusions).toContainEqual({
      subject: 'observation',
      id: 'MMG-METRICOBS-unlike',
      promotionId: promo.id,
      reason: 'unlike_definition',
    });
  });
});

describe('Metric freshness', () => {
  it('distinguishes fresh, stale, and unavailable timestamps', () => {
    const now = '2026-09-16T12:00:00.000Z';
    const staleAfterMs = 24 * 60 * 60 * 1_000;
    expect(
      evaluateMetricFreshness({
        asOf: '2026-09-16T00:00:00.000Z',
        now,
        staleAfterMs,
      }).state,
    ).toBe('fresh');
    expect(
      evaluateMetricFreshness({
        asOf: '2026-09-14T00:00:00.000Z',
        now,
        staleAfterMs,
      }).state,
    ).toBe('stale');
    expect(evaluateMetricFreshness({ asOf: null, now, staleAfterMs }).state).toBe(
      'unavailable',
    );
  });
});
