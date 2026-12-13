import { describe, expect, it } from 'vitest';
import { approveReadyItems, planBulkReview } from './campaignBulkReview.js';

describe('campaign bulk review', () => {
  it('submits drafts then approves the pending items', () => {
    const planned = approveReadyItems([
      { promotionId: 'a', expectedRevision: '1', approvalState: 'draft' },
      { promotionId: 'b', expectedRevision: '2', approvalState: 'pending_review' },
      { promotionId: 'c', expectedRevision: '3', approvalState: 'approved' },
    ]);
    expect(planned.map((item) => `${item.promotionId}:${item.action}`)).toEqual([
      'a:submit',
      'a:approve',
      'b:approve',
    ]);
    const results = planBulkReview(planned);
    expect(results.every((item) => item.ok)).toBe(true);
  });

  it('refuses an illegal transition without changing the others', () => {
    const results = planBulkReview([
      { promotionId: 'a', expectedRevision: '1', approvalState: 'approved', action: 'approve' },
      { promotionId: 'b', expectedRevision: '2', approvalState: 'pending_review', action: 'reject' },
    ]);
    expect(results[0]?.ok).toBe(false);
    expect(results[1]).toMatchObject({ ok: true, to: 'rejected' });
  });
});
