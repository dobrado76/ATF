import { describe, expect, it } from 'vitest';
import { buildMarketingInsights } from './marketingInsights.js';

describe('deterministic marketing insights', () => {
  it('ranks latest observations and compares channels, tags, and angles', () => {
    const result = buildMarketingInsights({
      campaignId: 'campaign-1',
      now: new Date('2026-09-17T00:00:00.000Z'),
      staleAfterMs: 86_400_000,
      promotions: [
        {
          id: 'promotion-a',
          title: 'A',
          channel: 'linkedin',
          tags: ['grounded'],
          angle: 'Practical',
          approvalState: 'pending_review',
        },
        {
          id: 'promotion-b',
          title: 'B',
          channel: 'newsletter',
          tags: ['evergreen'],
          angle: 'Reflective',
        },
      ],
      definitions: [
        {
          id: 'metric-clicks',
          title: 'Clicks',
          direction: 'higher_better',
          unit: 'count',
        },
      ],
      observations: [
        {
          id: 'old-a',
          metricId: 'metric-clicks',
          promotionId: 'promotion-a',
          value: 2,
          effectiveAt: '2026-09-16T10:00:00.000Z',
        },
        {
          id: 'new-a',
          metricId: 'metric-clicks',
          promotionId: 'promotion-a',
          value: 12,
          effectiveAt: '2026-09-16T22:00:00.000Z',
        },
        {
          id: 'b',
          metricId: 'metric-clicks',
          promotionId: 'promotion-b',
          value: 7,
          effectiveAt: '2026-09-16T20:00:00.000Z',
        },
        {
          id: 'orphan',
          metricId: 'metric-clicks',
          promotionId: 'missing',
          value: 100,
          effectiveAt: '2026-09-16T23:00:00.000Z',
        },
      ],
    });

    expect(result.reviewBacklog).toEqual([
      { promotionId: 'promotion-a', title: 'A' },
    ]);
    expect(result.freshness).toMatchObject({ fresh: 1, stale: 0, unavailable: 0 });
    expect(result.metrics[0]).toMatchObject({
      top: [{ promotionId: 'promotion-a', value: 12 }],
      bottom: [{ promotionId: 'promotion-b', value: 7 }],
      byChannel: [
        { key: 'linkedin', average: 12, promotionCount: 1 },
        { key: 'newsletter', average: 7, promotionCount: 1 },
      ],
      byTag: [
        { key: 'grounded', average: 12, promotionCount: 1 },
        { key: 'evergreen', average: 7, promotionCount: 1 },
      ],
      byAngle: [
        { key: 'Practical', average: 12, promotionCount: 1 },
        { key: 'Reflective', average: 7, promotionCount: 1 },
      ],
      exclusions: [{ id: 'orphan', reason: 'Missing Campaign Promotion link' }],
    });
  });
});
