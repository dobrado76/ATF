import { describe, expect, it } from 'vitest';
import { validateRecord } from '../validateRecord.js';

const CAMPAIGN_ID = 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const IP_ID = 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const PROJECT_ID = 'MMG-PROJECT-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const ASSET_ID = 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const PROMOTION_ID = 'MMG-PROMO-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const METRIC_ID = 'MMG-METRIC-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const OBSERVATION_ID = 'MMG-METRICOBS-01J2Z6M5Y7E6K4H0F8N9XQ3R2T';

describe('Marketing Studio schemas', () => {
  it('accepts additive Campaign strategy and shared channels', () => {
    const result = validateRecord({
      $schema: 'mmg://schemas/campaign/1.0.0',
      schemaVersion: '1.0.0',
      id: CAMPAIGN_ID,
      entityType: 'campaign',
      title: 'Research launch',
      status: 'active',
      ipId: IP_ID,
      projectId: PROJECT_ID,
      assetIds: [ASSET_ID],
      channels: ['linkedin', 'bluesky', 'newsletter'],
      deliverables: [],
      approvalState: 'draft',
      startsAt: '2026-10-01T00:00:00.000Z',
      endsAt: '2026-10-31T23:59:59.000Z',
      objective: 'Introduce the research to relevant readers.',
      audience: 'Researchers and systems practitioners.',
      keyMessage: 'The paper offers a practical explanatory framework.',
      callToAction: 'Read the paper.',
      notes: 'Fixture only.',
    });

    expect(result.ok).toBe(true);
  });

  it('continues to accept a legacy Campaign channel alias', () => {
    const result = validateRecord({
      $schema: 'mmg://schemas/campaign/1.0.0',
      schemaVersion: '1.0.0',
      id: CAMPAIGN_ID,
      entityType: 'campaign',
      title: 'Legacy campaign',
      status: 'planned',
      channels: ['linkedin_mmg'],
    });

    expect(result.ok).toBe(true);
  });

  it('accepts a Promotion content item with review and transport metadata', () => {
    const result = validateRecord({
      $schema: 'mmg://schemas/promotion/1.0.0',
      schemaVersion: '1.0.0',
      id: PROMOTION_ID,
      entityType: 'promotion',
      title: 'LinkedIn research launch',
      assetId: ASSET_ID,
      campaignId: CAMPAIGN_ID,
      channel: 'linkedin',
      status: 'scheduled',
      approvalState: 'approved',
      body: 'A grounded fixture post.',
      callToAction: 'Read the paper.',
      targetUrl: 'https://example.com/paper',
      tracking: {
        source: 'linkedin',
        medium: 'social',
        campaign: 'research-launch',
        content: 'framework-angle',
      },
      destinationKey: 'mmg-linkedin',
      mediaLinks: [
        {
          id: 'hero-image',
          kind: 'url',
          label: 'Public hero image',
          value: 'https://example.com/hero.png',
        },
      ],
      scheduledAt: '2026-10-02T02:00:00.000Z',
      provenance: {
        sourceKind: 'ai',
        proposalId: 'prop_fixture',
        provider: 'mock',
        model: 'fixture',
        taskVersion: '1',
        acceptedAt: '2026-09-16T02:00:00.000Z',
        sourceRecordIds: [CAMPAIGN_ID, ASSET_ID],
      },
      transport: {
        provider: 'buffer',
        remotePostId: 'buf_post_fixture',
        remoteChannelId: 'buf_channel_fixture',
        remoteStatus: 'scheduled',
        synchronisedFingerprint: 'sha256:fixture',
        outOfSync: false,
        remoteDueAt: '2026-10-02T02:00:00.000Z',
        lastSyncedAt: '2026-09-16T02:05:00.000Z',
      },
    });

    expect(result.ok).toBe(true);
  });

  it('continues to accept the original Promotion shape', () => {
    const result = validateRecord({
      $schema: 'mmg://schemas/promotion/1.0.0',
      schemaVersion: '1.0.0',
      id: PROMOTION_ID,
      entityType: 'promotion',
      title: 'Legacy receipt',
      assetId: ASSET_ID,
      channel: 'linkedin_mmg',
      status: 'published',
      url: 'https://www.linkedin.com/feed/update/fixture',
      publishedAt: '2026-09-01T02:00:00.000Z',
    });

    expect(result.ok).toBe(true);
  });

  it('accepts Promotion-scoped metric definitions and sourced observations', () => {
    const definition = validateRecord({
      $schema: 'mmg://schemas/metric_definition/1.0.0',
      schemaVersion: '1.0.0',
      id: METRIC_ID,
      entityType: 'metric_definition',
      title: 'Buffer impressions',
      key: 'buffer.impressions',
      unit: 'count',
      direction: 'higher_better',
      aggregation: 'latest_per_promotion_sum',
      status: 'active',
    });
    const observation = validateRecord({
      $schema: 'mmg://schemas/metric_observation/1.0.0',
      schemaVersion: '1.0.0',
      id: OBSERVATION_ID,
      entityType: 'metric_observation',
      title: 'LinkedIn impressions',
      metricId: METRIC_ID,
      value: 842,
      observedAt: '2026-09-15T02:30:00.000Z',
      ipId: IP_ID,
      assetId: ASSET_ID,
      campaignId: CAMPAIGN_ID,
      promotionId: PROMOTION_ID,
      source: {
        provider: 'buffer',
        remotePostId: 'buf_post_sent_fixture',
        metricKey: 'impressions',
        effectiveAt: '2026-09-15T02:30:00.000Z',
        ingestedAt: '2026-09-16T02:30:00.000Z',
        operationId: 'marketing-sync-fixture',
      },
    });

    expect(definition.ok).toBe(true);
    expect(observation.ok).toBe(true);
  });
});
