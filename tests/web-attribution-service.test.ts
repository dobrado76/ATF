import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { libraryService } from '../apps/desktop/src/main/libraryService.js';
import { MarketingMetricsService } from '../apps/desktop/src/main/marketingMetricsService.js';
import { WebAttributionService } from '../apps/desktop/src/main/webAttributionService.js';

let root = '';

afterEach(() => {
  libraryService.close();
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = '';
});

describe('web attribution import service', () => {
  it('imports, reconciles, and exposes exact UTM matches without a provider adapter', () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-web-attribution-'));
    initLibrary({ root, name: 'Web attribution' });
    expect(libraryService.open(root).ok).toBe(true);
    const ip = libraryService.create({
      entityType: 'ip',
      record: { title: 'IP', slug: 'ip', status: 'active' },
    });
    expect(ip.ok).toBe(true);
    if (!ip.ok) return;
    const asset = libraryService.create({
      entityType: 'asset',
      ipSlug: 'ip',
      record: {
        title: 'Asset',
        slug: 'asset',
        assetType: 'article',
        status: 'drafting',
        ipId: ip.detail.summary.id,
      },
    });
    expect(asset.ok).toBe(true);
    if (!asset.ok) return;
    const campaign = libraryService.create({
      entityType: 'campaign',
      ipSlug: 'ip',
      record: {
        title: 'Launch',
        slug: 'launch',
        status: 'active',
        ipId: ip.detail.summary.id,
        assetIds: [asset.detail.summary.id],
        channels: ['linkedin'],
      },
    });
    expect(campaign.ok).toBe(true);
    if (!campaign.ok) return;
    const promotion = libraryService.create({
      entityType: 'promotion',
      assetDir: asset.detail.summary.path.replace(/\/asset\.json$/i, ''),
      record: {
        title: 'LinkedIn launch',
        assetId: asset.detail.summary.id,
        campaignId: campaign.detail.summary.id,
        channel: 'linkedin',
        status: 'published',
        tracking: {
          source: 'linkedin',
          medium: 'social',
          campaign: 'launch',
          content: 'grounded',
        },
      },
    });
    expect(promotion.ok).toBe(true);
    if (!promotion.ok) return;
    const service = new WebAttributionService(
      libraryService,
      () => new Date('2026-09-17T01:00:00.000Z'),
    );
    const input = {
      campaignId: campaign.detail.summary.id,
      provider: 'analytics export',
      datasetId: 'september',
      observations: [
        {
          recordId: 'visit-row-1',
          metricKey: 'visits',
          metricTitle: 'Website visits',
          unit: 'count',
          outcomeKind: 'visit' as const,
          value: 12,
          effectiveAt: '2026-09-17T00:00:00.000Z',
          utm: {
            source: 'linkedin',
            medium: 'social',
            campaign: 'launch',
            content: 'grounded',
          },
        },
      ],
    };

    expect(service.import(input)).toMatchObject({
      ok: true,
      created: 1,
      matched: 1,
    });
    expect(service.import(input)).toMatchObject({
      ok: true,
      unchanged: 1,
      matched: 1,
    });
    expect(
      service.import({
        ...input,
        observations: [{ ...input.observations[0]!, value: 15 }],
      }),
    ).toMatchObject({ ok: true, corrected: 1, matched: 1 });

    const performance = new MarketingMetricsService({
      journalPath: () => path.join(root, '.mmg', 'metrics-journal.json'),
      client: {
        getPost: async () => ({
          ok: false,
          error: { kind: 'network', message: 'unused', retryable: false },
        }),
      },
      connection: {
        publishingAccess: () => ({
          ok: false,
          error: { kind: 'not_connected', message: 'unused', retryable: false },
        }),
        recordRateLimit: () => undefined,
      },
      entities: libraryService,
      now: () => new Date('2026-09-17T02:00:00.000Z'),
    }).campaignPerformance(campaign.detail.summary.id);
    expect(performance.ok).toBe(true);
    if (!performance.ok) return;
    expect(performance.summary.attributionPreparation).toMatchObject({
      analyticsSourceConfigured: true,
      observedVisits: true,
      observedConversions: false,
      webObservations: [
        {
          value: 15,
          matchState: 'matched',
          promotionId: promotion.detail.summary.id,
          promotionTitle: 'LinkedIn launch',
        },
      ],
    });
  });
});
