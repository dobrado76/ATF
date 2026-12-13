import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Buffer } from 'node:buffer';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  BufferAccount,
  BufferChannel,
  BufferPost,
  TransportResult,
} from '@mmg/domain';
import type {
  MetricDefinitionRecord,
  MetricObservationRecord,
} from '@mmg/schemas';
import type {
  CreateEntityInput,
  EntityDetail,
  EntitySummary,
  SaveEntityInput,
  SaveEntityResult,
} from '../apps/desktop/src/shared/contracts.js';
import type { BufferClientLike } from '../apps/desktop/src/main/bufferClient.js';
import {
  MAX_CAMPAIGN_METRICS_SYNC_PROMOTIONS,
  MarketingMetricsService,
  type BufferMetricsClientLike,
  type MarketingMetricsEntitiesLike,
} from '../apps/desktop/src/main/marketingMetricsService.js';
import { MarketingTransportService } from '../apps/desktop/src/main/marketingTransportService.js';

const tempDirs: string[] = [];
const campaignId = 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const promotionId = 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const assetId = 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const ipId = 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const fixedNow = new Date('2026-09-16T03:00:00.000Z');

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const channel: BufferChannel = {
  id: 'channel-linkedin',
  organizationId: 'org-mmg',
  name: 'mmg',
  displayName: 'MMG LinkedIn',
  service: 'linkedin',
  isQueuePaused: false,
  allowedActions: ['readPost'],
};

function summaryFor(record: Record<string, unknown>): EntitySummary {
  return {
    id: String(record.id),
    entityType: String(record.entityType),
    path: `${String(record.entityType)}/${String(record.id)}.json`,
    ...(typeof record.title === 'string' ? { title: record.title } : {}),
    ...(typeof record.assetId === 'string' ? { assetId: record.assetId } : {}),
    ...(typeof record.ipId === 'string' ? { ipId: record.ipId } : {}),
    ...(typeof record.campaignId === 'string'
      ? { campaignId: record.campaignId }
      : {}),
  };
}

class MemoryEntities implements MarketingMetricsEntitiesLike {
  private readonly details = new Map<string, EntityDetail>();
  private revision = 1;

  constructor(records: Record<string, unknown>[]) {
    for (const record of records) this.add(record);
  }

  get(id: string): EntityDetail | null {
    const detail = this.details.get(id);
    return detail ? clone(detail) : null;
  }

  query(input: { entityType?: string }): EntitySummary[] {
    return [...this.details.values()]
      .filter(
        (detail) =>
          !input.entityType ||
          detail.summary.entityType === input.entityType,
      )
      .map((detail) => clone(detail.summary));
  }

  create(input: CreateEntityInput): SaveEntityResult {
    const record = clone(input.record);
    const id = String(record.id);
    if (this.details.has(id)) {
      return {
        ok: false,
        code: 'write_failed',
        message: 'duplicate',
      };
    }
    const detail = this.add(record);
    return { ok: true, detail: clone(detail) };
  }

  save(input: SaveEntityInput): SaveEntityResult {
    const existing = this.details.get(input.id);
    if (!existing) {
      return { ok: false, code: 'not_found', message: 'missing' };
    }
    if (input.expectedRevision !== existing.revision) {
      return {
        ok: false,
        code: 'stale_revision',
        message: 'stale',
        currentRevision: existing.revision,
      };
    }
    const next: EntityDetail = {
      ...existing,
      revision: `rev-${this.revision++}`,
      record: {
        ...existing.record,
        ...clone(input.record),
      },
    };
    this.details.set(input.id, next);
    return { ok: true, detail: clone(next) };
  }

  records(entityType: string): Record<string, unknown>[] {
    return [...this.details.values()]
      .filter((detail) => detail.summary.entityType === entityType)
      .map((detail) => clone(detail.record));
  }

  patch(id: string, patch: Record<string, unknown>): void {
    const detail = this.details.get(id)!;
    this.details.set(id, {
      ...detail,
      revision: `rev-${this.revision++}`,
      record: { ...detail.record, ...clone(patch) },
    });
  }

  private add(record: Record<string, unknown>): EntityDetail {
    const detail: EntityDetail = {
      summary: summaryFor(record),
      record: clone(record),
      absolutePath: path.join('memory', `${String(record.id)}.json`),
      revision: `rev-${this.revision++}`,
    };
    this.details.set(detail.summary.id, detail);
    return detail;
  }
}

class MetricsClient implements BufferMetricsClientLike {
  readonly calls: string[] = [];
  readonly results = new Map<string, TransportResult<BufferPost>>();

  async getPost(
    _apiKey: string,
    remotePostId: string,
  ): Promise<TransportResult<BufferPost>> {
    this.calls.push(remotePostId);
    return (
      this.results.get(remotePostId) ?? {
        ok: true,
        value: post(remotePostId, [
          { type: 'impressions', name: 'Impressions', value: 10, unit: 'count' },
        ]),
      }
    );
  }
}

function campaign(): Record<string, unknown> {
  return {
    $schema: 'mmg://schemas/campaign/1.0.0',
    schemaVersion: '1.0.0',
    id: campaignId,
    entityType: 'campaign',
    title: 'Campaign',
    status: 'active',
    ipId,
  };
}

function asset(): Record<string, unknown> {
  return {
    $schema: 'mmg://schemas/asset/1.0.0',
    schemaVersion: '1.0.0',
    id: assetId,
    entityType: 'asset',
    title: 'Asset',
    slug: 'asset',
    assetType: 'article',
    status: 'active',
    ipId,
  };
}

function promotion(
  id = promotionId,
  remotePostId = 'remote-post',
): Record<string, unknown> {
  return {
    $schema: 'mmg://schemas/promotion/1.0.0',
    schemaVersion: '1.0.0',
    id,
    entityType: 'promotion',
    title: id,
    assetId,
    campaignId,
    channel: 'linkedin',
    destinationKey: 'linkedin-mmg',
    status: 'published',
    tracking: {
      source: 'linkedin',
      medium: 'social',
      campaign: 'launch',
    },
    transport: {
      provider: 'buffer',
      remotePostId,
      remoteChannelId: channel.id,
      remoteStatus: 'sent',
    },
  };
}

function post(
  id: string,
  metrics: NonNullable<BufferPost['metrics']>,
): BufferPost {
  return {
    id,
    channelId: channel.id,
    channelService: 'linkedin',
    text: 'Provider copy must never enter the metrics journal.',
    status: 'sent',
    sentAt: '2026-09-14T02:00:07.000Z',
    updatedAt: '2026-09-15T03:00:00.000Z',
    metricsUpdatedAt: '2026-09-15T02:30:00.000Z',
    metrics,
  };
}

async function setup(records = [campaign(), asset(), promotion()]) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-metrics-'));
  tempDirs.push(root);
  const discoveryClient: BufferClientLike = {
    getAccount: async (): Promise<TransportResult<BufferAccount>> => ({
      ok: true,
      value: {
        id: 'account',
        organizations: [{ id: channel.organizationId, name: 'MMG' }],
      },
    }),
    getChannels: async () => ({ ok: true, value: [channel] }),
  };
  const connection = new MarketingTransportService({
    storePath: () => path.join(root, 'connection.json'),
    secretStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (value) => Buffer.from(`enc:${value}`),
      decryptString: (value) => value.toString().replace(/^enc:/, ''),
    },
    client: discoveryClient,
    now: () => fixedNow,
  });
  await connection.connect('secret-test-key');
  await connection.refreshDestinations();
  connection.mapDestination({
    destinationKey: 'linkedin-mmg',
    channel: 'linkedin',
    bufferChannelId: channel.id,
  });
  const entities = new MemoryEntities(records);
  const client = new MetricsClient();
  const journalPath = path.join(root, 'metrics-journal.json');
  const service = new MarketingMetricsService({
    journalPath: () => journalPath,
    client,
    connection,
    entities,
    now: () => fixedNow,
  });
  return { root, journalPath, service, entities, client, connection };
}

describe('Marketing metrics synchronization', () => {
  it('creates allowlisted definitions and fully linked observations', async () => {
    const { service, entities, client } = await setup();
    client.results.set('remote-post', {
      ok: true,
      value: post('remote-post', [
        { type: 'impressions', name: 'Impressions', value: 842, unit: 'count' },
        { type: 'clicks', name: 'Clicks', value: 19, unit: 'count' },
      ]),
    });

    const result = await service.syncPromotion(promotionId);

    expect(result).toMatchObject({
      ok: true,
      state: 'succeeded',
      counts: {
        definitionsCreated: 2,
        observationsCreated: 2,
      },
    });
    expect(
      entities.records('metric_definition').map((record) => record.key),
    ).toEqual(['buffer.impressions', 'buffer.clicks']);
    expect(entities.records('metric_observation')[0]).toMatchObject({
      ipId,
      assetId,
      campaignId,
      promotionId,
      observedAt: '2026-09-15T02:30:00.000Z',
      source: {
        provider: 'buffer',
        remotePostId: 'remote-post',
        effectiveAt: '2026-09-15T02:30:00.000Z',
        operationId: result.operationId,
      },
    });
  });

  it('makes repeated values a no-op and audits same-snapshot corrections', async () => {
    const { service, entities, client } = await setup();
    client.results.set('remote-post', {
      ok: true,
      value: post('remote-post', [
        { type: 'impressions', name: 'Impressions', value: 820, unit: 'count' },
      ]),
    });
    const first = await service.syncPromotion(promotionId);
    expect(first.counts.observationsCreated).toBe(1);

    const repeated = await service.syncPromotion(promotionId);
    expect(repeated.counts.observationsUnchanged).toBe(1);
    expect(entities.records('metric_observation')).toHaveLength(1);

    const observation = entities.records('metric_observation')[0]!;
    entities.patch(String(observation.id), {
      fields: { retained: 'yes' },
    });
    client.results.set('remote-post', {
      ok: true,
      value: post('remote-post', [
        { type: 'impressions', name: 'Impressions', value: 842, unit: 'count' },
      ]),
    });
    const corrected = await service.syncPromotion(promotionId);
    expect(corrected.counts.observationsCorrected).toBe(1);

    expect(entities.records('metric_observation')).toHaveLength(1);
    expect(entities.records('metric_observation')[0]).toMatchObject({
      value: 842,
      fields: {
        retained: 'yes',
        corrections: [
          {
            previousValue: 820,
            previousOperationId: first.operationId,
            correctedValue: 842,
            correctionOperationId: corrected.operationId,
          },
        ],
      },
      source: { operationId: corrected.operationId },
    });
  });

  it('reports unknown keys safely without guessing or writing them', async () => {
    const { service, entities, client } = await setup();
    client.results.set('remote-post', {
      ok: true,
      value: post('remote-post', [
        { type: 'video_views', name: 'Video views', value: 12, unit: 'count' },
        {
          type: 'secret key: Provider copy',
          name: 'Untrusted',
          value: 1,
          unit: 'count',
        },
      ]),
    });

    const result = await service.syncPromotion(promotionId);

    expect(result.unknownKeys).toEqual([
      '[invalid-provider-identifier]',
      'video_views',
    ]);
    expect(result.counts.unknownMetrics).toBe(2);
    expect(entities.records('metric_definition')).toEqual([]);
    expect(entities.records('metric_observation')).toEqual([]);
    expect(JSON.stringify(result)).not.toContain('Provider copy');
  });

  it('records rate limits and blocks the next sync before another request', async () => {
    const { service, client, connection } = await setup();
    client.results.set('remote-post', {
      ok: false,
      error: {
        code: 'rate_limited',
        message: 'Provider detail',
        retryable: true,
      },
      rateLimit: {
        retryAfterSeconds: 300,
        windows: [
          { name: '100-in-15min', remaining: 0, resetSeconds: 300 },
        ],
      },
    });

    expect(await service.syncPromotion(promotionId)).toMatchObject({
      ok: false,
      promotions: [{ error: { code: 'rate_limited' } }],
    });
    expect(connection.status().rateLimit?.pausedUntil).toBeTruthy();
    expect(await service.syncPromotion(promotionId)).toMatchObject({
      ok: false,
      promotions: [{ error: { code: 'rate_limited' } }],
    });
    expect(client.calls).toHaveLength(1);
  });

  it('redacts provider failures and raw post content from the atomic journal', async () => {
    const { service, client, journalPath } = await setup();
    client.results.set('remote-post', {
      ok: false,
      error: {
        code: 'provider_error',
        message:
          'secret-test-key Provider copy must never enter the metrics journal.',
        retryable: false,
      },
    });

    const result = await service.syncPromotion(promotionId);
    const journal = fs.readFileSync(journalPath, 'utf8');

    expect(result).toMatchObject({
      ok: false,
      state: 'failed',
      promotions: [{ error: { code: 'provider_error' } }],
    });
    expect(journal).not.toContain('secret-test-key');
    expect(journal).not.toContain('Provider copy');
    expect(journal).not.toContain('"text"');
    expect(JSON.parse(journal)).toMatchObject({
      storeVersion: 1,
      operations: [{ operationId: result.operationId, state: 'failed' }],
    });
  });

  it('bounds Campaign sync to a deterministic maximum', async () => {
    const promotions = Array.from({ length: 21 }, (_, index) =>
      promotion(
        `MMG-PROMO-${String(index).padStart(26, '0')}`,
        `remote-${String(index).padStart(2, '0')}`,
      ),
    );
    const { service, client } = await setup([
      campaign(),
      asset(),
      ...promotions,
    ]);

    const result = await service.syncCampaign(campaignId);

    expect(result.scope).toMatchObject({
      kind: 'campaign',
      totalPromotionCount: 21,
      omittedPromotionCount: 1,
    });
    expect(result.counts.promotionsRequested).toBe(
      MAX_CAMPAIGN_METRICS_SYNC_PROMOTIONS,
    );
    expect(client.calls).toHaveLength(
      MAX_CAMPAIGN_METRICS_SYNC_PROMOTIONS,
    );
  });
});

describe('Campaign performance summary', () => {
  it('rolls up only each Promotion latest value and exposes freshness and attribution limits', async () => {
    const secondPromotionId =
      'MMG-PROMO-11J2Z6M5Y7E6K4H0F8N9XQ3R2T';
    const definition: MetricDefinitionRecord = {
      $schema: 'mmg://schemas/metric_definition/1.0.0',
      schemaVersion: '1.0.0',
      id: 'MMG-METRIC-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      entityType: 'metric_definition',
      title: 'Buffer impressions',
      key: 'buffer.impressions',
      unit: 'count',
      aggregation: 'latest_per_promotion_sum',
    };
    const observation = (
      id: string,
      promotionIdValue: string,
      value: number,
      effectiveAt: string,
    ): MetricObservationRecord => ({
      $schema: 'mmg://schemas/metric_observation/1.0.0',
      schemaVersion: '1.0.0',
      id,
      entityType: 'metric_observation',
      metricId: definition.id,
      value,
      observedAt: effectiveAt,
      assetId,
      campaignId,
      promotionId: promotionIdValue,
      source: {
        provider: 'buffer',
        remotePostId: `remote-${promotionIdValue}`,
        metricKey: 'impressions',
        effectiveAt,
        ingestedAt: effectiveAt,
        operationId: `sync-${id}`,
      },
    });
    const { service } = await setup([
      campaign(),
      asset(),
      promotion(),
      promotion(secondPromotionId, 'remote-second'),
      definition as unknown as Record<string, unknown>,
      observation(
        'MMG-METRICOBS-01J2Z6M5Y7E6K4H0F8N9XQ3R2A',
        promotionId,
        10,
        '2026-09-14T00:00:00.000Z',
      ) as unknown as Record<string, unknown>,
      observation(
        'MMG-METRICOBS-01J2Z6M5Y7E6K4H0F8N9XQ3R2B',
        promotionId,
        15,
        '2026-09-16T02:00:00.000Z',
      ) as unknown as Record<string, unknown>,
      observation(
        'MMG-METRICOBS-01J2Z6M5Y7E6K4H0F8N9XQ3R2C',
        secondPromotionId,
        7,
        '2026-09-16T01:00:00.000Z',
      ) as unknown as Record<string, unknown>,
    ]);

    const result = service.campaignPerformance(campaignId);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.summary.metrics[0]).toMatchObject({
      value: 22,
      sourceProviders: ['buffer'],
      stale: false,
      freshness: { state: 'fresh' },
      counts: {
        includedPromotions: 2,
        includedObservations: 2,
        excludedObservations: 1,
      },
    });
    expect(result.summary.metrics[0]?.formula).toMatch(
      /latest cumulative observation per Promotion/i,
    );
    expect(result.summary.metrics[0]?.exclusions).toContainEqual(
      expect.objectContaining({ reason: 'older_cumulative_snapshot' }),
    );
    expect(result.summary.metrics[0]?.promotionValues).toContainEqual(
      expect.objectContaining({
        promotionId,
        promotionTitle: promotionId,
        trend: expect.objectContaining({
          direction: 'up',
          previousValue: 10,
          change: 5,
          changePercent: 50,
        }),
      }),
    );
    expect(result.summary.attributionPreparation).toMatchObject({
      state: 'prepared',
      analyticsSourceConfigured: false,
      observedVisits: false,
      observedConversions: false,
    });
  });
});
