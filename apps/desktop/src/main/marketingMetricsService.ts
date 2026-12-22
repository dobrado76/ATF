import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import process from 'node:process';
import { app } from 'electron';
import {
  BUFFER_METRIC_DEFINITION_ALLOWLIST,
  evaluateMetricFreshness,
  mapBufferMetrics,
  reconcileMetricObservation,
  rollupCampaignMetric,
  type BufferPost,
  type TransportResult,
} from '@mmg/domain';
import {
  generateEntityId,
  SCHEMA_VERSION,
  serializeCanonicalJson,
  type CampaignRecord,
  type MetricDefinitionRecord,
  type MetricObservationRecord,
  type PromotionRecord,
  type PromotionTracking,
} from '@mmg/schemas';
import type {
  CreateEntityInput,
  EntityDetail,
  EntitySummary,
  MarketingCampaignPerformanceSummaryResultDto,
  MarketingMetricsSyncCountsDto,
  MarketingMetricsSyncErrorDto,
  MarketingMetricsSyncPromotionDto,
  MarketingMetricsSyncResultDto,
  MarketingMetricsSyncScopeDto,
  SaveEntityInput,
  SaveEntityResult,
} from '../shared/contracts.js';
import { createBufferClient } from './bufferClientFactory.js';
import { libraryService } from './libraryService.js';
import {
  marketingTransportService,
  type MarketingTransportService,
} from './marketingTransportService.js';
import { renameSyncWithRetry } from '@mmg/domain';

const JOURNAL_VERSION = 1;
const MAX_JOURNAL_OPERATIONS = 250;

export const MAX_CAMPAIGN_METRICS_SYNC_PROMOTIONS = 20;
export const MARKETING_METRICS_STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export interface BufferMetricsClientLike {
  getPost(
    apiKey: string,
    remotePostId: string,
  ): Promise<TransportResult<BufferPost>>;
}

export type MarketingMetricsConnectionLike = Pick<
  MarketingTransportService,
  'publishingAccess' | 'recordRateLimit'
>;

export interface MarketingMetricsEntitiesLike {
  get(id: string): EntityDetail | null;
  query(input: { entityType?: string; ipId?: string }): EntitySummary[];
  create(input: CreateEntityInput): SaveEntityResult;
  save(input: SaveEntityInput): SaveEntityResult;
}

export type MarketingMetricsServiceOptions = {
  journalPath: () => string;
  client: BufferMetricsClientLike;
  connection: MarketingMetricsConnectionLike;
  entities: MarketingMetricsEntitiesLike;
  now?: () => Date;
  staleAfterMs?: number;
};

type MetricsJournal = {
  storeVersion: 1;
  operations: MarketingMetricsSyncResultDto[];
};

type CanonicalCache = {
  definitionsByKey: Map<string, MetricDefinitionRecord>;
  observationDetails: Map<string, EntityDetail>;
  observations: MetricObservationRecord[];
};

type ScopeResolution =
  | {
      ok: true;
      scope: MarketingMetricsSyncScopeDto;
      promotionIds: string[];
      warnings: string[];
    }
  | { ok: false; error: MarketingMetricsSyncErrorDto };

function emptyCounts(): MarketingMetricsSyncCountsDto {
  return {
    promotionsRequested: 0,
    promotionsSucceeded: 0,
    promotionsPartial: 0,
    promotionsFailed: 0,
    postsFetched: 0,
    definitionsCreated: 0,
    observationsCreated: 0,
    observationsUnchanged: 0,
    observationsCorrected: 0,
    unknownMetrics: 0,
    writeFailures: 0,
  };
}

function safeCode(value: string): string {
  return /^[a-z][a-z0-9_]{0,63}$/.test(value) ? value : 'operation_failed';
}

function safeError(codeInput: string): MarketingMetricsSyncErrorDto {
  const code = safeCode(codeInput);
  const messages: Record<string, string> = {
    campaign_not_found: 'Campaign not found.',
    promotion_not_found: 'Promotion not found.',
    missing_remote_post: 'Promotion has no linked Buffer post.',
    not_connected: 'The selected Buffer destination is unavailable.',
    encryption_unavailable: 'Secure Buffer credentials are unavailable.',
    invalid_credentials: 'Buffer credentials are unavailable or invalid.',
    rate_limited: 'Buffer metric requests are temporarily rate limited.',
    timeout: 'Buffer did not respond before the request timeout.',
    network: 'Buffer could not be reached.',
    malformed_response: 'Buffer returned an invalid metrics response.',
    provider_error: 'Buffer could not provide metrics for this Promotion.',
    provider_validation: 'Buffer rejected the metrics request.',
    conflict: 'Canonical metric data conflicts with the incoming snapshot.',
    stale_revision: 'A Metric Observation changed before its correction was saved.',
    validation_failed: 'Canonical metric data failed validation.',
    write_failed: 'Canonical metric data could not be written.',
    canonical_write_failed: 'Canonical metric data could not be written.',
    journal_write_failed: 'The metrics sync journal could not be written.',
    library_unavailable: 'No readable canonical library is open.',
    partial_failure: 'Some Promotion metrics could not be synchronized.',
    operation_failed: 'Metrics synchronization failed safely.',
  };
  return {
    code,
    message: messages[code] ?? messages.operation_failed!,
  };
}

function sanitizeProviderIdentifier(value: string): string {
  const trimmed = value.trim();
  return /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(trimmed)
    ? trimmed
    : '[invalid-provider-identifier]';
}

function validIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function effectiveTime(post: BufferPost):
  | {
      effectiveAt: string;
      source: 'metricsUpdatedAt' | 'updatedAt' | 'sentAt';
      warning?: string;
    }
  | null {
  const metricsUpdatedAt = validIso(post.metricsUpdatedAt);
  if (metricsUpdatedAt) {
    return { effectiveAt: metricsUpdatedAt, source: 'metricsUpdatedAt' };
  }
  const updatedAt = validIso(post.updatedAt);
  if (updatedAt) {
    return {
      effectiveAt: updatedAt,
      source: 'updatedAt',
      warning:
        'Buffer omitted metricsUpdatedAt; post.updatedAt was used as the snapshot time.',
    };
  }
  const sentAt = validIso(post.sentAt);
  if (sentAt) {
    return {
      effectiveAt: sentAt,
      source: 'sentAt',
      warning:
        'Buffer omitted metricsUpdatedAt and updatedAt; post.sentAt was used as the snapshot time.',
    };
  }
  return null;
}

function trackingParameters(
  tracking: PromotionTracking | undefined,
): PromotionTracking | null {
  if (!tracking) return null;
  const result: PromotionTracking = {};
  for (const key of ['source', 'medium', 'campaign', 'content', 'term'] as const) {
    const value = tracking[key];
    if (typeof value === 'string' && value.trim()) result[key] = value.trim();
  }
  return Object.keys(result).length > 0 ? result : null;
}

export class MarketingMetricsService {
  private readonly journalPath: () => string;
  private readonly client: BufferMetricsClientLike;
  private readonly connection: MarketingMetricsConnectionLike;
  private readonly entities: MarketingMetricsEntitiesLike;
  private readonly now: () => Date;
  private readonly staleAfterMs: number;

  constructor(options: MarketingMetricsServiceOptions) {
    this.journalPath = options.journalPath;
    this.client = options.client;
    this.connection = options.connection;
    this.entities = options.entities;
    this.now = options.now ?? (() => new Date());
    this.staleAfterMs = Math.max(
      0,
      options.staleAfterMs ?? MARKETING_METRICS_STALE_AFTER_MS,
    );
  }

  syncPromotion(promotionId: string): Promise<MarketingMetricsSyncResultDto> {
    return this.runSync({
      kind: 'promotion',
      promotionId,
    });
  }

  syncCampaign(campaignId: string): Promise<MarketingMetricsSyncResultDto> {
    return this.runSync({
      kind: 'campaign',
      campaignId,
      promotionIds: [],
      totalPromotionCount: 0,
      omittedPromotionCount: 0,
    });
  }

  campaignPerformance(
    campaignId: string,
  ): MarketingCampaignPerformanceSummaryResultDto {
    try {
      const campaignDetail = this.entities.get(campaignId);
      if (
        !campaignDetail ||
        campaignDetail.summary.entityType !== 'campaign'
      ) {
        return { ok: false, ...safeError('campaign_not_found') };
      }

      const promotionDetails = this.entities
        .query({ entityType: 'promotion' })
        .filter((row) => row.campaignId === campaignId)
        .map((row) => this.entities.get(row.id))
        .filter(
          (detail): detail is EntityDetail =>
            Boolean(detail && detail.summary.entityType === 'promotion'),
        );
      const promotions = promotionDetails.map(
        (detail) => detail.record as unknown as PromotionRecord,
      );
      const promotionTitleById = new Map(
        promotions.map((promotion) => [promotion.id, promotion.title]),
      );
      const promotionIds = new Set(promotions.map((promotion) => promotion.id));
      const definitions = this.loadDetails('metric_definition').map(
        (detail) => detail.record as unknown as MetricDefinitionRecord,
      );
      const observations = this.loadDetails('metric_observation')
        .map(
          (detail) => detail.record as unknown as MetricObservationRecord,
        )
        .filter(
          (observation) =>
            observation.campaignId === campaignId ||
            Boolean(
              observation.promotionId &&
                promotionIds.has(observation.promotionId),
            ),
        );
      const observedMetricIds = new Set(
        observations.map((observation) => observation.metricId),
      );
      const allowlistedDefinitionKeys = new Set(
        Object.values(BUFFER_METRIC_DEFINITION_ALLOWLIST).map(
          (definition) => definition.key,
        ),
      );
      const now = this.now();
      const metrics = definitions
        .filter(
          (definition) =>
            observedMetricIds.has(definition.id) ||
            allowlistedDefinitionKeys.has(definition.key),
        )
        .sort(
          (left, right) =>
            left.key.localeCompare(right.key) ||
            left.id.localeCompare(right.id),
        )
        .map((definition) => {
          const rollup = rollupCampaignMetric({
            campaignId,
            promotions,
            definition,
            observations,
          });
          const freshness = evaluateMetricFreshness({
            asOf: rollup.ingestedAt ?? rollup.effectiveAt,
            now,
            staleAfterMs: this.staleAfterMs,
          });
          const sourceProviders = [
            ...new Set(
              observations
                .filter(
                  (observation) =>
                    observation.metricId === definition.id &&
                    typeof observation.source?.provider === 'string',
                )
                .map((observation) =>
                  sanitizeProviderIdentifier(observation.source!.provider),
                ),
            ),
          ].sort();
          return {
            metricId: rollup.metricId,
            definitionKey: rollup.definitionKey,
            title: rollup.title,
            unit: rollup.unit,
            aggregation: rollup.aggregation ?? null,
            availability: rollup.availability,
            value: rollup.value,
            effectiveAt: rollup.effectiveAt,
            ingestedAt: rollup.ingestedAt,
            sourceProviders,
            freshness,
            stale: freshness.state === 'stale',
            formula: rollup.formula,
            counts: {
              includedPromotions: rollup.includedPromotionCount,
              excludedPromotions: rollup.excludedPromotionCount,
              includedObservations: rollup.includedObservationCount,
              excludedObservations: rollup.excludedObservationCount,
            },
            promotionValues: rollup.promotionValues.map((value) => ({
              ...value,
              promotionTitle:
                promotionTitleById.get(value.promotionId) ?? value.promotionId,
              sourceProvider: value.sourceProvider
                ? sanitizeProviderIdentifier(value.sourceProvider)
                : null,
              trend: (() => {
                const currentTime = Date.parse(value.effectiveAt);
                const previous = observations
                  .filter(
                    (observation) =>
                      observation.metricId === definition.id &&
                      observation.promotionId === value.promotionId &&
                      observation.id !== value.observationId,
                  )
                  .map((observation) => ({
                    observation,
                    effectiveAt:
                      observation.source?.effectiveAt ??
                      observation.observedAt,
                  }))
                  .filter(
                    (candidate) => {
                      const timestamp = Date.parse(candidate.effectiveAt);
                      return (
                        Number.isFinite(timestamp) &&
                        timestamp < currentTime
                      );
                    },
                  )
                  .sort(
                    (left, right) =>
                      Date.parse(right.effectiveAt) -
                        Date.parse(left.effectiveAt) ||
                      right.observation.id.localeCompare(left.observation.id),
                  )[0];
                if (!previous) {
                  return {
                    direction: 'unavailable' as const,
                    previousValue: null,
                    change: null,
                    changePercent: null,
                    previousEffectiveAt: null,
                  };
                }
                const change = value.value - previous.observation.value;
                return {
                  direction:
                    change > 0
                      ? ('up' as const)
                      : change < 0
                        ? ('down' as const)
                        : ('flat' as const),
                  previousValue: previous.observation.value,
                  change,
                  changePercent:
                    previous.observation.value === 0
                      ? null
                      : (change / Math.abs(previous.observation.value)) * 100,
                  previousEffectiveAt: previous.effectiveAt,
                };
              })(),
            })),
            exclusions: rollup.exclusions.map((exclusion) => ({
              ...exclusion,
            })),
          };
        });
      const preparedPromotions = promotions
        .map((promotion) => ({
          promotionId: promotion.id,
          promotionTitle: promotion.title,
          parameters: trackingParameters(promotion.tracking),
        }))
        .filter(
          (
            item,
          ): item is {
            promotionId: string;
            promotionTitle: string;
            parameters: PromotionTracking;
          } => item.parameters !== null,
        );
      const definitionTitleById = new Map(
        definitions.map((definition) => [definition.id, definition.title]),
      );
      const webObservations = observations.flatMap((observation) => {
        const source = observation.source;
        if (!source || source.sourceKind !== 'web_analytics') return [];
        return [
          {
            observationId: observation.id,
            provider: sanitizeProviderIdentifier(source.provider),
            metricTitle:
              definitionTitleById.get(observation.metricId) ??
              source.metricKey,
            outcomeKind: source.outcomeKind,
            value: observation.value,
            effectiveAt: source.effectiveAt,
            matchState: source.attribution.matchState,
            ...(observation.promotionId
              ? {
                  promotionId: observation.promotionId,
                  promotionTitle:
                    promotionTitleById.get(observation.promotionId) ??
                    observation.promotionId,
                }
              : {}),
            candidatePromotionIds:
              source.attribution.candidatePromotionIds,
          },
        ];
      });

      return {
        ok: true,
        summary: {
          campaignId,
          generatedAt: now.toISOString(),
          promotionCount: promotions.length,
          metrics,
          attributionPreparation: {
            state:
              preparedPromotions.length > 0 ? 'prepared' : 'not_prepared',
            analyticsSourceConfigured: webObservations.length > 0,
            observedVisits: webObservations.some(
              (observation) => observation.outcomeKind === 'visit',
            ),
            observedConversions: webObservations.some(
              (observation) => observation.outcomeKind === 'conversion',
            ),
            promotions: preparedPromotions,
            webObservations,
            notice:
              webObservations.length > 0
                ? 'Imported web observations use exact UTM joins. Unmatched and ambiguous rows remain explicit and are never guessed.'
                : 'Tracking parameters prepare future attribution; Buffer metrics do not prove website visits or conversions.',
          },
        },
      };
    } catch {
      return { ok: false, ...safeError('library_unavailable') };
    }
  }

  private async runSync(
    requestedScope: MarketingMetricsSyncScopeDto,
  ): Promise<MarketingMetricsSyncResultDto> {
    const startedAt = this.now().toISOString();
    const operation: MarketingMetricsSyncResultDto = {
      ok: false,
      operationId: `buffer-metrics-${randomUUID()}`,
      scope: requestedScope,
      state: 'running',
      startedAt,
      completedAt: null,
      counts: emptyCounts(),
      unknownKeys: [],
      promotions: [],
      warnings: [],
    };

    try {
      this.insertOperation(operation);
    } catch {
      return {
        ...operation,
        state: 'failed',
        completedAt: this.now().toISOString(),
        error: safeError('journal_write_failed'),
      };
    }

    try {
      const resolved = this.resolveScope(requestedScope);
      if (!resolved.ok) {
        return this.finishOperation({
          ...operation,
          state: 'failed',
          completedAt: this.now().toISOString(),
          error: resolved.error,
        });
      }

      operation.scope = resolved.scope;
      operation.counts.promotionsRequested = resolved.promotionIds.length;
      operation.warnings = resolved.warnings;
      this.replaceOperation(operation);

      const cache = this.loadCanonicalCache();
      for (const promotionId of resolved.promotionIds) {
        const item = await this.syncOnePromotion(
          promotionId,
          operation.operationId,
          cache,
        );
        operation.promotions.push(item);
        operation.counts.postsFetched += item.counts.postsFetched;
        operation.counts.definitionsCreated +=
          item.counts.definitionsCreated;
        operation.counts.observationsCreated +=
          item.counts.observationsCreated;
        operation.counts.observationsUnchanged +=
          item.counts.observationsUnchanged;
        operation.counts.observationsCorrected +=
          item.counts.observationsCorrected;
        operation.counts.unknownMetrics += item.counts.unknownMetrics;
        operation.counts.writeFailures += item.counts.writeFailures;
        if (item.state === 'succeeded') {
          operation.counts.promotionsSucceeded += 1;
        } else if (item.state === 'partial') {
          operation.counts.promotionsPartial += 1;
        } else {
          operation.counts.promotionsFailed += 1;
        }
        operation.unknownKeys = [
          ...new Set([
            ...operation.unknownKeys,
            ...item.unknownKeys,
          ]),
        ].sort();
        operation.warnings = [
          ...new Set([
            ...operation.warnings,
            ...item.warnings.map(
              (warning) => `${promotionId}: ${warning}`,
            ),
          ]),
        ];
        this.replaceOperation(operation);
      }

      const failed =
        operation.counts.promotionsFailed +
        operation.counts.promotionsPartial;
      operation.ok = failed === 0;
      operation.state =
        failed === 0
          ? 'succeeded'
          : operation.counts.promotionsSucceeded > 0 ||
              operation.counts.promotionsPartial > 0
            ? 'partial'
            : 'failed';
      operation.completedAt = this.now().toISOString();
      if (!operation.ok) operation.error = safeError('partial_failure');
      return this.finishOperation(operation);
    } catch {
      return this.finishOperation({
        ...operation,
        ok: false,
        state: 'failed',
        completedAt: this.now().toISOString(),
        error: safeError('operation_failed'),
      });
    }
  }

  private resolveScope(
    requested: MarketingMetricsSyncScopeDto,
  ): ScopeResolution {
    if (requested.kind === 'promotion') {
      const detail = this.entities.get(requested.promotionId);
      if (!detail || detail.summary.entityType !== 'promotion') {
        return { ok: false, error: safeError('promotion_not_found') };
      }
      return {
        ok: true,
        scope: requested,
        promotionIds: [requested.promotionId],
        warnings: [],
      };
    }

    const detail = this.entities.get(requested.campaignId);
    if (!detail || detail.summary.entityType !== 'campaign') {
      return { ok: false, error: safeError('campaign_not_found') };
    }
    const allPromotionIds = this.entities
      .query({ entityType: 'promotion' })
      .filter((row) => row.campaignId === requested.campaignId)
      .map((row) => row.id)
      .sort();
    const promotionIds = allPromotionIds.slice(
      0,
      MAX_CAMPAIGN_METRICS_SYNC_PROMOTIONS,
    );
    const omittedPromotionCount =
      allPromotionIds.length - promotionIds.length;
    return {
      ok: true,
      scope: {
        kind: 'campaign',
        campaignId: requested.campaignId,
        promotionIds,
        totalPromotionCount: allPromotionIds.length,
        omittedPromotionCount,
      },
      promotionIds,
      warnings:
        omittedPromotionCount > 0
          ? [
              `Campaign sync was limited to ${MAX_CAMPAIGN_METRICS_SYNC_PROMOTIONS} Promotions; ${omittedPromotionCount} were not requested.`,
            ]
          : [],
    };
  }

  private async syncOnePromotion(
    promotionId: string,
    operationId: string,
    cache: CanonicalCache,
  ): Promise<MarketingMetricsSyncPromotionDto> {
    const counts = {
      postsFetched: 0,
      definitionsCreated: 0,
      observationsCreated: 0,
      observationsUnchanged: 0,
      observationsCorrected: 0,
      unknownMetrics: 0,
      writeFailures: 0,
    };
    const base = {
      promotionId,
      counts,
      unknownKeys: [] as string[],
      warnings: [] as string[],
    };
    const detail = this.entities.get(promotionId);
    if (!detail || detail.summary.entityType !== 'promotion') {
      return {
        ...base,
        state: 'failed',
        error: safeError('promotion_not_found'),
      };
    }
    const promotion = detail.record as unknown as PromotionRecord;
    const remotePostId = promotion.transport?.remotePostId;
    if (!remotePostId) {
      return {
        ...base,
        state: 'failed',
        error: safeError('missing_remote_post'),
      };
    }
    const access = this.connection.publishingAccess(
      promotion.destinationKey ?? '',
    );
    if (!access.ok) {
      return {
        ...base,
        state: 'failed',
        error: safeError(access.code),
      };
    }

    let result: TransportResult<BufferPost>;
    try {
      result = await this.client.getPost(access.apiKey, remotePostId);
    } catch {
      return {
        ...base,
        state: 'failed',
        error: safeError('network'),
      };
    }
    try {
      this.connection.recordRateLimit(result.rateLimit);
    } catch {
      return {
        ...base,
        state: 'failed',
        error: safeError('operation_failed'),
      };
    }
    if (!result.ok) {
      return {
        ...base,
        state: 'failed',
        error: safeError(result.error.code),
      };
    }
    counts.postsFetched = 1;
    if (result.value.id !== remotePostId) {
      return {
        ...base,
        state: 'failed',
        error: safeError('conflict'),
      };
    }

    const mapping = mapBufferMetrics(result.value.metrics ?? []);
    base.unknownKeys = [
      ...new Set(
        mapping.unknown.map((metric) =>
          sanitizeProviderIdentifier(metric.type),
        ),
      ),
    ].sort();
    counts.unknownMetrics = mapping.unknown.length;
    const mappedKeys = mapping.mapped.map(
      ({ definition }) => definition.key,
    );
    if (new Set(mappedKeys).size !== mappedKeys.length) {
      return {
        ...base,
        state: 'failed',
        error: safeError('malformed_response'),
      };
    }
    if (mapping.mapped.length === 0) {
      return { ...base, state: 'succeeded' };
    }

    const effective = effectiveTime(result.value);
    if (!effective) {
      return {
        ...base,
        state: 'failed',
        error: safeError('malformed_response'),
      };
    }
    if (effective.warning) base.warnings.push(effective.warning);
    const ingestedAt = this.now().toISOString();
    const campaignId =
      typeof promotion.campaignId === 'string'
        ? promotion.campaignId
        : undefined;
    const assetId =
      typeof promotion.assetId === 'string'
        ? promotion.assetId
        : undefined;
    const ipId = this.resolveIpId(assetId, campaignId);
    let successfulMetricWrites = 0;
    let firstError: MarketingMetricsSyncErrorDto | undefined;

    for (const mapped of mapping.mapped) {
      let definition = cache.definitionsByKey.get(
        mapped.definition.key,
      );
      if (!definition) {
        const created = this.entities.create({
          entityType: 'metric_definition',
          record: {
            $schema: 'mmg://schemas/metric_definition/1.0.0',
            schemaVersion: SCHEMA_VERSION,
            id: generateEntityId('METRIC'),
            entityType: 'metric_definition',
            ...mapped.definition,
            createdAt: ingestedAt,
          },
        });
        if (!created.ok) {
          counts.writeFailures += 1;
          firstError ??= safeError(created.code);
          continue;
        }
        definition =
          created.detail.record as unknown as MetricDefinitionRecord;
        cache.definitionsByKey.set(definition.key, definition);
        counts.definitionsCreated += 1;
      }

      const incoming: MetricObservationRecord = {
        $schema: 'mmg://schemas/metric_observation/1.0.0',
        schemaVersion: SCHEMA_VERSION,
        id: generateEntityId('METRICOBS'),
        entityType: 'metric_observation',
        metricId: definition.id,
        value: mapped.metric.value,
        observedAt: effective.effectiveAt,
        ...(ipId ? { ipId } : {}),
        ...(assetId ? { assetId } : {}),
        ...(campaignId ? { campaignId } : {}),
        promotionId,
        source: {
          provider: 'buffer',
          remotePostId,
          metricKey: mapped.metric.type,
          effectiveAt: effective.effectiveAt,
          ingestedAt,
          operationId,
        },
        createdAt: ingestedAt,
      };
      const reconciliation = reconcileMetricObservation(
        cache.observations,
        incoming,
      );
      if (reconciliation.action === 'conflict') {
        counts.writeFailures += 1;
        firstError ??= safeError('conflict');
        continue;
      }
      if (reconciliation.action === 'no_op') {
        counts.observationsUnchanged += 1;
        successfulMetricWrites += 1;
        continue;
      }
      if (reconciliation.action === 'insert') {
        const created = this.entities.create({
          entityType: 'metric_observation',
          record: incoming as unknown as Record<string, unknown>,
        });
        if (!created.ok) {
          counts.writeFailures += 1;
          firstError ??= safeError(created.code);
          continue;
        }
        const createdObservation =
          created.detail.record as unknown as MetricObservationRecord;
        cache.observations.push(createdObservation);
        cache.observationDetails.set(
          createdObservation.id,
          created.detail,
        );
        counts.observationsCreated += 1;
        successfulMetricWrites += 1;
        continue;
      }

      const existingDetail = cache.observationDetails.get(
        reconciliation.observation.id,
      );
      if (!existingDetail) {
        counts.writeFailures += 1;
        firstError ??= safeError('canonical_write_failed');
        continue;
      }
      const existing =
        existingDetail.record as unknown as MetricObservationRecord;
      const priorCorrections = existing.fields?.corrections;
      if (
        priorCorrections !== undefined &&
        !Array.isArray(priorCorrections)
      ) {
        counts.writeFailures += 1;
        firstError ??= safeError('conflict');
        continue;
      }
      const correction = {
        previousValue: existing.value,
        previousEffectiveAt:
          existing.source?.effectiveAt ?? existing.observedAt,
        previousIngestedAt:
          existing.source?.ingestedAt ?? existing.observedAt,
        previousOperationId:
          existing.source?.operationId ?? 'unavailable',
        correctedValue: incoming.value,
        correctedIngestedAt: ingestedAt,
        correctionOperationId: operationId,
      };
      const corrected: MetricObservationRecord = {
        ...reconciliation.observation,
        fields: {
          ...(existing.fields ?? {}),
          corrections: [...(priorCorrections ?? []), correction],
        },
      };
      const saved = this.entities.save({
        id: existing.id,
        expectedRevision: existingDetail.revision,
        record: corrected as unknown as Record<string, unknown>,
      });
      if (!saved.ok) {
        counts.writeFailures += 1;
        firstError ??= safeError(saved.code);
        continue;
      }
      const savedObservation =
        saved.detail.record as unknown as MetricObservationRecord;
      cache.observations = cache.observations.map((observation) =>
        observation.id === savedObservation.id
          ? savedObservation
          : observation,
      );
      cache.observationDetails.set(savedObservation.id, saved.detail);
      counts.observationsCorrected += 1;
      successfulMetricWrites += 1;
    }

    if (counts.writeFailures === 0) {
      return {
        ...base,
        state: 'succeeded',
        effectiveAt: effective.effectiveAt,
        effectiveAtSource: effective.source,
      };
    }
    return {
      ...base,
      state: successfulMetricWrites > 0 ? 'partial' : 'failed',
      effectiveAt: effective.effectiveAt,
      effectiveAtSource: effective.source,
      error: firstError ?? safeError('canonical_write_failed'),
    };
  }

  private resolveIpId(
    assetId: string | undefined,
    campaignId: string | undefined,
  ): string | undefined {
    if (assetId) {
      const asset = this.entities.get(assetId);
      if (
        asset?.summary.entityType === 'asset' &&
        typeof asset.record.ipId === 'string'
      ) {
        return asset.record.ipId;
      }
    }
    if (campaignId) {
      const campaign = this.entities.get(campaignId);
      if (
        campaign?.summary.entityType === 'campaign' &&
        typeof (campaign.record as unknown as CampaignRecord).ipId ===
          'string'
      ) {
        return (campaign.record as unknown as CampaignRecord).ipId;
      }
    }
    return undefined;
  }

  private loadCanonicalCache(): CanonicalCache {
    const definitionDetails = this.loadDetails('metric_definition');
    const definitionsByKey = new Map<string, MetricDefinitionRecord>();
    for (const detail of definitionDetails.sort((left, right) =>
      left.summary.id.localeCompare(right.summary.id),
    )) {
      const definition =
        detail.record as unknown as MetricDefinitionRecord;
      if (!definitionsByKey.has(definition.key)) {
        definitionsByKey.set(definition.key, definition);
      }
    }
    const observationDetails = new Map(
      this.loadDetails('metric_observation').map((detail) => [
        detail.summary.id,
        detail,
      ]),
    );
    return {
      definitionsByKey,
      observationDetails,
      observations: [...observationDetails.values()].map(
        (detail) =>
          detail.record as unknown as MetricObservationRecord,
      ),
    };
  }

  private loadDetails(entityType: string): EntityDetail[] {
    return this.entities
      .query({ entityType })
      .map((row) => this.entities.get(row.id))
      .filter(
        (detail): detail is EntityDetail =>
          Boolean(detail && detail.summary.entityType === entityType),
      );
  }

  private finishOperation(
    operation: MarketingMetricsSyncResultDto,
  ): MarketingMetricsSyncResultDto {
    try {
      this.replaceOperation(operation);
      return operation;
    } catch {
      return {
        ...operation,
        ok: false,
        state: 'failed',
        completedAt: operation.completedAt ?? this.now().toISOString(),
        error: safeError('journal_write_failed'),
      };
    }
  }

  private loadJournal(): MetricsJournal {
    const file = this.journalPath();
    if (!fs.existsSync(file)) {
      return { storeVersion: JOURNAL_VERSION, operations: [] };
    }
    try {
      const parsed = JSON.parse(
        fs.readFileSync(file, 'utf8'),
      ) as Partial<MetricsJournal>;
      return parsed.storeVersion === JOURNAL_VERSION &&
        Array.isArray(parsed.operations)
        ? {
            storeVersion: JOURNAL_VERSION,
            operations: parsed.operations,
          }
        : { storeVersion: JOURNAL_VERSION, operations: [] };
    } catch {
      return { storeVersion: JOURNAL_VERSION, operations: [] };
    }
  }

  private insertOperation(operation: MarketingMetricsSyncResultDto): void {
    const journal = this.loadJournal();
    journal.operations.unshift(operation);
    this.saveJournal(journal);
  }

  private replaceOperation(operation: MarketingMetricsSyncResultDto): void {
    const journal = this.loadJournal();
    const index = journal.operations.findIndex(
      (candidate) => candidate.operationId === operation.operationId,
    );
    if (index < 0) {
      throw new Error('Metrics sync journal operation is missing.');
    }
    journal.operations[index] = operation;
    this.saveJournal(journal);
  }

  private saveJournal(journal: MetricsJournal): void {
    const file = this.journalPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(
      temp,
      serializeCanonicalJson({
        storeVersion: JOURNAL_VERSION,
        operations: journal.operations.slice(
          0,
          MAX_JOURNAL_OPERATIONS,
        ),
      }),
      'utf8',
    );
    renameSyncWithRetry(temp, file);
  }
}

export const marketingMetricsService = new MarketingMetricsService({
  journalPath: () =>
    path.join(app.getPath('userData'), 'marketing-metrics-sync.v1.json'),
  client: createBufferClient(),
  connection: marketingTransportService,
  entities: libraryService,
});
