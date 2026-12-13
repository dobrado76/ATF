import {
  buildMarketingInsights,
  type MarketingInsightMetricDefinition,
  type MarketingInsightObservation,
  type MarketingInsightPromotion,
  type MarketingInsightsSummary,
} from '@mmg/domain';
import type {
  MetricDefinitionRecord,
  MetricObservationRecord,
  PromotionRecord,
} from '@mmg/schemas';
import type { EntityDetail, EntitySummary } from '../shared/contracts.js';
import { libraryService } from './libraryService.js';

type InsightsEntities = {
  get(id: string): EntityDetail | null;
  query(input: { entityType?: string; ipId?: string }): EntitySummary[];
};

export class MarketingInsightsService {
  private readonly entities: InsightsEntities;
  private readonly now: () => Date;

  constructor(options: { entities: InsightsEntities; now?: () => Date }) {
    this.entities = options.entities;
    this.now = options.now ?? (() => new Date());
  }

  summary(campaignId: string): MarketingInsightsSummary | null {
    const campaign = this.entities.get(campaignId);
    if (!campaign || campaign.summary.entityType !== 'campaign') return null;
    const promotionDetails = this.details('promotion').filter(
      (detail) => detail.record.campaignId === campaignId,
    );
    const promotionIds = new Set(
      promotionDetails.map((detail) => detail.summary.id),
    );
    const observationRecords = this.details('metric_observation')
      .map((detail) => detail.record as unknown as MetricObservationRecord)
      .filter(
        (observation) =>
          observation.campaignId === campaignId ||
          Boolean(
            observation.promotionId &&
              promotionIds.has(observation.promotionId),
          ),
      );
    const observedMetricIds = new Set(
      observationRecords.map((observation) => observation.metricId),
    );
    const definitions = this.details('metric_definition')
      .map((detail) => detail.record as unknown as MetricDefinitionRecord)
      .filter((definition) => observedMetricIds.has(definition.id))
      .map(
        (definition): MarketingInsightMetricDefinition => ({
          id: definition.id,
          title: definition.title,
          ...(definition.direction ? { direction: definition.direction } : {}),
          ...(definition.unit ? { unit: definition.unit } : {}),
        }),
      );
    const promotions = promotionDetails.map((detail): MarketingInsightPromotion => {
      const promotion = detail.record as unknown as PromotionRecord;
      return {
        id: promotion.id,
        title: promotion.title,
        channel: promotion.channel,
        tags: promotion.tags ?? [],
        ...(promotion.selectedAngle?.title
          ? { angle: promotion.selectedAngle.title }
          : {}),
        approvalState: promotion.approvalState,
        status: promotion.status,
      };
    });
    const observations = observationRecords.map(
      (observation): MarketingInsightObservation => ({
        id: observation.id,
        metricId: observation.metricId,
        ...(observation.promotionId
          ? { promotionId: observation.promotionId }
          : {}),
        value: observation.value,
        effectiveAt:
          observation.source?.effectiveAt ?? observation.observedAt,
        ...(observation.source?.ingestedAt
          ? { ingestedAt: observation.source.ingestedAt }
          : {}),
      }),
    );
    return buildMarketingInsights({
      campaignId,
      promotions,
      definitions,
      observations,
      now: this.now(),
    });
  }

  private details(entityType: string): EntityDetail[] {
    return this.entities
      .query({ entityType })
      .flatMap((row) => {
        const detail = this.entities.get(row.id);
        return detail ? [detail] : [];
      });
  }
}

export const marketingInsightsService = new MarketingInsightsService({
  entities: libraryService,
});
