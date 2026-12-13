import { describe, expect, it } from 'vitest';
import {
  acceptDistributionVariants,
  buildDistributionPackage,
  canonicalSourceUrl,
  planDistributionTimes,
  promotionDraftsFromPackage,
} from './distributionCampaign.js';

const source = {
  kind: 'publication' as const,
  id: 'MMG-PUB-1',
  title: 'Sample note',
  description: 'A short sample article.',
  permalink: 'https://example.com/blog/f/sample-note',
  author: 'Sample Author',
  topics: ['AI'],
};

const destinations = [
  {
    channelId: 'facebook',
    label: 'Facebook',
    platform: 'facebook',
    providerId: 'buffer',
    destinationKey: 'facebook-example',
  },
  {
    channelId: 'bluesky',
    label: 'Bluesky',
    platform: 'bluesky',
    providerId: 'bluesky',
    destinationKey: 'example-bluesky',
  },
];

describe('distribution campaign package', () => {
  it('uses the DOI when present and otherwise the permalink', () => {
    expect(canonicalSourceUrl(source)).toBe('https://example.com/blog/f/sample-note');
    expect(canonicalSourceUrl({ ...source, doi: '10.1234/sample' })).toBe('https://doi.org/10.1234/sample');
  });

  it('staggers approved posts and does not invent source facts', () => {
    const times = planDistributionTimes({ start: '2026-11-03T22:00:00.000Z', count: 2, intervalHours: 48 });
    expect(times).toEqual(['2026-11-03T22:00:00.000Z', '2026-11-05T22:00:00.000Z']);
    const pack = buildDistributionPackage({
      source,
      destinations,
      start: '2026-11-03T22:00:00.000Z',
    });
    expect(pack.contributions.some((item) => item.includes('Sample note'))).toBe(true);
    expect(pack.variants.length).toBeGreaterThan(2);
    expect(pack.variants.every((variant) => variant.body.includes(source.permalink!))).toBe(true);
    expect(pack.variants.some((variant) => variant.angleId === 'announcement')).toBe(true);
    expect(pack.variants.some((variant) => variant.angleId === 'evergreen')).toBe(true);
    const accepted = acceptDistributionVariants(pack, [pack.variants[0]!.id]);
    const drafts = promotionDraftsFromPackage(accepted);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      destinationKey: 'facebook-example',
      approvalState: 'pending_review',
      transport: { provider: 'buffer' },
    });
  });
});
