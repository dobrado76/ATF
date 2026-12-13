import { describe, expect, it } from 'vitest';
import { collectDistributionExceptions } from './distributionExceptions.js';

describe('distribution exceptions', () => {
  it('reports only conditions that need a person', () => {
    const exceptions = collectDistributionExceptions({
      schedulerOnline: false,
      missingCredentials: [{ providerId: 'bluesky', label: 'Bluesky', destinationKey: 'mmg-bluesky' }],
      quotaLimited: [{ destinationKey: 'facebook-mmg', label: 'Facebook' }],
      promotions: [
        { id: 'p1', title: 'Review me', approvalState: 'pending_review', campaignId: 'c1' },
        { id: 'p2', title: 'Lost reply', remoteStatus: 'indeterminate', providerId: 'buffer' },
      ],
    });
    expect(exceptions.map((item) => item.kind).sort()).toEqual([
      'awaiting_approval',
      'indeterminate_outcome',
      'missing_credentials',
      'quota_limited',
      'scheduler_offline',
    ]);
  });
});
