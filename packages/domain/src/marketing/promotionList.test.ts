import { describe, expect, it } from 'vitest';
import { filterPromotions, groupPromotions, type PromotionListItem } from './promotionList.js';

const NOW = Date.parse('2026-09-16T00:00:00.000Z');

const promotions: PromotionListItem[] = [
  {
    id: 'draft',
    title: 'Draft',
    campaignId: 'campaign-a',
    approvalState: 'draft',
    status: 'planned',
    channel: 'linkedin',
    assetId: 'asset-a',
  },
  {
    id: 'upcoming',
    title: 'Upcoming',
    campaignId: 'campaign-a',
    approvalState: 'approved',
    status: 'scheduled',
    channel: 'bluesky',
    assetId: 'asset-a',
    scheduledAt: '2026-09-17T00:00:00.000Z',
  },
  {
    id: 'published',
    title: 'Published',
    campaignId: 'campaign-b',
    approvalState: 'approved',
    status: 'published',
    channel: 'linkedin',
    assetId: 'asset-b',
    scheduledAt: '2026-09-14T00:00:00.000Z',
  },
];

describe('Promotion list filters and groups', () => {
  it('combines Campaign, review, delivery, channel, Asset, and date filters', () => {
    expect(
      filterPromotions(
        promotions,
        {
          campaignId: 'campaign-a',
          approvalState: 'approved',
          deliveryState: 'scheduled',
          channel: 'bluesky',
          assetId: 'asset-a',
          schedule: 'upcoming',
        },
        NOW,
      ).map((promotion) => promotion.id),
    ).toEqual(['upcoming']);
  });

  it('distinguishes past, upcoming, and unscheduled content', () => {
    const base = {
      campaignId: '',
      approvalState: '',
      deliveryState: '',
      channel: '',
      assetId: '',
    };
    expect(filterPromotions(promotions, { ...base, schedule: 'past' }, NOW)).toHaveLength(1);
    expect(filterPromotions(promotions, { ...base, schedule: 'upcoming' }, NOW)).toHaveLength(1);
    expect(filterPromotions(promotions, { ...base, schedule: 'unscheduled' }, NOW)).toHaveLength(1);
  });

  it('groups deterministically across every supported dimension', () => {
    expect(groupPromotions(promotions, 'campaign').map((group) => group.key)).toEqual([
      'campaign-a',
      'campaign-b',
    ]);
    expect(groupPromotions(promotions, 'approval').map((group) => group.key)).toEqual([
      'approved',
      'draft',
    ]);
    expect(groupPromotions(promotions, 'scheduled_date').map((group) => group.key)).toEqual([
      '2026-09-14',
      '2026-09-17',
      'unscheduled',
    ]);
  });
});
