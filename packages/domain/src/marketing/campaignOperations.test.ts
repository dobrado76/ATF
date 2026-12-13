import { describe, expect, it } from 'vitest';
import type { CampaignRecord } from '@mmg/schemas';
import { campaignOperationsSummary } from './campaignOperations.js';

const campaign: CampaignRecord = {
  $schema: 'mmg://schemas/campaign/1.0.0',
  schemaVersion: '1.0.0',
  id: 'MMG-CAMP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
  entityType: 'campaign',
  title: 'Campaign',
  status: 'active',
  objective: 'Reach readers',
  audience: 'Readers',
  keyMessage: 'Connection matters',
  assetIds: ['asset-present', 'asset-missing'],
};

describe('Campaign operations summary', () => {
  it('summarizes strategy, work, publishing, and metric freshness deterministically', () => {
    expect(
      campaignOperationsSummary({
        campaign,
        project: { id: 'project-1', status: 'active' },
        tasks: [
          { id: 'task-1', status: 'in_progress' },
          { id: 'task-2', status: 'blocked' },
          { id: 'task-3', status: 'done' },
        ],
        assets: [{ id: 'asset-present' }],
        promotions: [
          {
            id: 'promotion-1',
            approvalState: 'pending_review',
            status: 'planned',
            transportOutOfSync: true,
            transportStatus: 'scheduled',
          },
          {
            id: 'promotion-2',
            approvalState: 'approved',
            status: 'published',
          },
        ],
        metricObservedAt: ['2026-09-16T23:00:00.000Z'],
        now: new Date('2026-09-17T00:00:00.000Z'),
      }),
    ).toEqual({
      strategy: {
        completed: 3,
        total: 4,
        missing: ['Call to action'],
      },
      project: { linked: true, id: 'project-1', status: 'active' },
      tasks: { total: 3, open: 2, blocked: 1, completed: 1 },
      assets: {
        linked: 2,
        available: 1,
        missingIds: ['asset-missing'],
      },
      promotions: {
        total: 2,
        awaitingReview: 1,
        approved: 1,
        scheduled: 0,
        published: 1,
        failed: 0,
      },
      transport: { linked: 1, outOfSync: 1 },
      metrics: {
        state: 'fresh',
        latestObservedAt: '2026-09-16T23:00:00.000Z',
      },
    });
  });
});
