import { randomUUID } from 'node:crypto';
import {
  matchWebAttribution,
  reconcileMetricObservation,
} from '@mmg/domain';
import {
  generateEntityId,
  type MetricDefinitionRecord,
  type MetricObservationRecord,
  type PromotionRecord,
} from '@mmg/schemas';
import type {
  EntityDetail,
  EntitySummary,
  SaveEntityResult,
  WebAnalyticsObservationImportInputDto,
  WebAnalyticsObservationImportResultDto,
} from '../shared/contracts.js';
import { libraryService } from './libraryService.js';

type WebAttributionEntities = {
  get(id: string): EntityDetail | null;
  query(input: { entityType?: string; ipId?: string }): EntitySummary[];
  create(input: {
    entityType: 'metric_definition' | 'metric_observation';
    record: Record<string, unknown>;
  }): SaveEntityResult;
  save(input: {
    id: string;
    expectedRevision: string;
    record: Record<string, unknown>;
  }): SaveEntityResult;
};

function clean(value: string | undefined, max: number): string {
  return value?.trim().slice(0, max) ?? '';
}

function keyPart(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'unknown'
  );
}

export class WebAttributionService {
  constructor(
    private readonly entities: WebAttributionEntities,
    private readonly now: () => Date = () => new Date(),
  ) {}

  import(
    input: WebAnalyticsObservationImportInputDto,
  ): WebAnalyticsObservationImportResultDto {
    const operationId = `web-analytics-${randomUUID()}`;
    const result: WebAnalyticsObservationImportResultDto = {
      ok: true,
      operationId,
      created: 0,
      unchanged: 0,
      corrected: 0,
      matched: 0,
      unmatched: 0,
      ambiguous: 0,
      failures: [],
    };
    const campaign = this.entities.get(input.campaignId);
    if (!campaign || campaign.summary.entityType !== 'campaign') {
      return {
        ...result,
        ok: false,
        failures: [`Campaign not found: ${input.campaignId}`],
      };
    }
    const provider = clean(input.provider, 120);
    const datasetId = clean(input.datasetId, 240);
    if (!provider || !datasetId) {
      return {
        ...result,
        ok: false,
        failures: ['Provider label and dataset ID are required.'],
      };
    }
    const promotionDetails = this.details('promotion').filter(
      (detail) => detail.record.campaignId === input.campaignId,
    );
    const attributionPromotions = promotionDetails.flatMap((detail) => {
      const promotion = detail.record as unknown as PromotionRecord;
      return promotion.tracking
        ? [{ promotionId: promotion.id, parameters: promotion.tracking }]
        : [];
    });
    const definitions = this.details('metric_definition');
    let observations = this.details('metric_observation');
    const ingestedAt = this.now().toISOString();

    for (const row of input.observations.slice(0, 500)) {
      try {
        if (
          !clean(row.recordId, 240) ||
          !clean(row.metricKey, 120) ||
          !clean(row.metricTitle, 240) ||
          !Number.isFinite(row.value) ||
          !Number.isFinite(Date.parse(row.effectiveAt)) ||
          !clean(row.utm.source, 500) ||
          !clean(row.utm.medium, 500) ||
          !clean(row.utm.campaign, 500)
        ) {
          throw new Error(`Invalid web observation: ${row.recordId || '(missing record ID)'}`);
        }
        const definitionKey = `web.${keyPart(provider)}.${keyPart(row.metricKey)}`;
        let definitionDetail = definitions.find(
          (detail) => detail.record.key === definitionKey,
        );
        if (!definitionDetail) {
          const createdDefinition = this.entities.create({
            entityType: 'metric_definition',
            record: {
              title: clean(row.metricTitle, 240),
              key: definitionKey,
              description: `Provider-neutral web analytics metric imported from ${provider}.`,
              unit: clean(row.unit, 80) || 'count',
              category: 'web_analytics',
              direction: 'neutral',
              aggregation: 'latest_per_promotion_sum',
              status: 'active',
              fields: {
                sourceKind: 'web_analytics',
                provider,
                metricKey: clean(row.metricKey, 120),
                outcomeKind: row.outcomeKind,
              },
            },
          });
          if (!createdDefinition.ok) throw new Error(createdDefinition.message);
          definitionDetail = createdDefinition.detail;
          definitions.push(definitionDetail);
        } else if (
          String(definitionDetail.record.unit ?? '') !==
          (clean(row.unit, 80) || 'count')
        ) {
          throw new Error(
            `Metric ${row.metricKey} was previously imported with a different unit.`,
          );
        }
        const parameters = {
          source: clean(row.utm.source, 500),
          medium: clean(row.utm.medium, 500),
          campaign: clean(row.utm.campaign, 500),
          ...(clean(row.utm.content, 500)
            ? { content: clean(row.utm.content!, 500) }
            : {}),
          ...(clean(row.utm.term, 500)
            ? { term: clean(row.utm.term!, 500) }
            : {}),
        };
        const match = matchWebAttribution(parameters, attributionPromotions);
        result[match.matchState === 'matched' ? 'matched' : match.matchState] += 1;
        const incoming: MetricObservationRecord = {
          $schema: 'mmg://schemas/metric_observation/1.0.0',
          schemaVersion: '1.0.0',
          id: generateEntityId('METRICOBS'),
          entityType: 'metric_observation',
          title: `${clean(row.metricTitle, 240)} — ${clean(row.recordId, 240)}`,
          metricId: definitionDetail.summary.id,
          value: row.value,
          observedAt: row.effectiveAt,
          campaignId: input.campaignId,
          ...(match.promotionId ? { promotionId: match.promotionId } : {}),
          source: {
            sourceKind: 'web_analytics',
            provider,
            datasetId,
            recordId: clean(row.recordId, 240),
            metricKey: clean(row.metricKey, 120),
            outcomeKind: row.outcomeKind,
            effectiveAt: row.effectiveAt,
            ingestedAt,
            operationId,
            attribution: {
              method: 'utm_exact',
              parameters,
              matchState: match.matchState,
              candidatePromotionIds: match.candidatePromotionIds,
            },
          },
        };
        const reconciliation = reconcileMetricObservation(
          observations.map(
            (detail) => detail.record as unknown as MetricObservationRecord,
          ),
          incoming,
        );
        if (reconciliation.action === 'insert') {
          const created = this.entities.create({
            entityType: 'metric_observation',
            record: incoming as unknown as Record<string, unknown>,
          });
          if (!created.ok) throw new Error(created.message);
          observations.push(created.detail);
          result.created += 1;
        } else if (reconciliation.action === 'no_op') {
          result.unchanged += 1;
        } else if (reconciliation.action === 'correction') {
          const current = observations.find(
            (detail) => detail.summary.id === reconciliation.observation.id,
          );
          if (!current) throw new Error('Existing observation could not be loaded.');
          const saved = this.entities.save({
            id: current.summary.id,
            expectedRevision: current.revision,
            record: reconciliation.observation as unknown as Record<string, unknown>,
          });
          if (!saved.ok) throw new Error(saved.message);
          observations = observations.map((detail) =>
            detail.summary.id === saved.detail.summary.id ? saved.detail : detail,
          );
          result.corrected += 1;
        } else {
          throw new Error(
            `Observation conflicts with canonical ${reconciliation.reason.replaceAll('_', ' ')}.`,
          );
        }
      } catch (error) {
        result.failures.push(error instanceof Error ? error.message : String(error));
      }
    }
    result.ok = result.failures.length === 0;
    return result;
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

export const webAttributionService = new WebAttributionService(libraryService);
