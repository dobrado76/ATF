import { describe, expect, it } from 'vitest';
import {
  isExcludedFromOwnerEngineeringReview,
  listOwnerBoardReviews,
  softengOwnerReviewStatus,
  softengQaInProgressStatus,
} from './pendingEngineeringReviews';

describe('pendingEngineeringReviews — owner Verify exclusion', () => {
  const engineering = {
    running: ['run-1'],
    queued: ['queue-1'],
    qaReviewing: ['qa-1'],
  };

  it('excludes running, queued, and qaReviewing task ids', () => {
    expect(isExcludedFromOwnerEngineeringReview('run-1', engineering)).toBe(true);
    expect(isExcludedFromOwnerEngineeringReview('queue-1', engineering)).toBe(true);
    expect(isExcludedFromOwnerEngineeringReview('qa-1', engineering)).toBe(true);
    expect(isExcludedFromOwnerEngineeringReview('ready-1', engineering)).toBe(false);
  });

  it('awaiting_review + qaReviewing stays excluded; after qa clears it is not', () => {
    const taskId = 'TASK-qa';
    expect(isExcludedFromOwnerEngineeringReview(taskId, { qaReviewing: [taskId] })).toBe(true);
    expect(isExcludedFromOwnerEngineeringReview(taskId, { qaReviewing: [] })).toBe(false);
    expect(isExcludedFromOwnerEngineeringReview(taskId, {})).toBe(false);
  });

  it('softengQaInProgressStatus never reads as Waiting for your review', () => {
    expect(softengQaInProgressStatus('Ship fix', 'QA verifying (round 1/2)')).toBe(
      '“Ship fix”: QA verifying (round 1/2).',
    );
    expect(softengQaInProgressStatus('Ship fix')).toBe('QA is verifying “Ship fix”.');
    expect(softengQaInProgressStatus('Ship fix')).not.toMatch(/Waiting for your review/i);
  });

  it('Softeng Status ⊆ Owner board; empty board ⇒ no in-review claim', () => {
    const softeng = {
      id: 'T-soft',
      title: 'Ship fix',
      assignment: { lifecycle: 'awaiting_review' as const, workKind: 'software', outputRefs: ['wf/ship'] },
    };
    const ctx = { branches: { 'T-soft': 'wf/ship' } };
    expect(listOwnerBoardReviews([softeng], ctx).map((r) => r.id)).toEqual(['T-soft']);
    expect(softengOwnerReviewStatus(softeng, ctx)).toMatch(/Waiting for your review/);

    expect(listOwnerBoardReviews([softeng], { ...ctx, qaReviewing: ['T-soft'] })).toEqual([]);
    expect(softengOwnerReviewStatus(softeng, { ...ctx, qaReviewing: ['T-soft'] })).toBeNull();
  });

  it('lists departmental Marq awaiting_review on the same Owner board', () => {
    const marq = {
      id: 'T-marq',
      title: 'PASD campaign',
      assignment: {
        lifecycle: 'awaiting_review' as const,
        workKind: 'marketing',
        outputRefs: ['campaigns/pasd'],
      },
    };
    const listed = listOwnerBoardReviews([marq], {});
    expect(listed).toHaveLength(1);
    expect(listed[0]?.kind).toBe('departmental');
    expect(softengOwnerReviewStatus(marq, {})).toMatch(/Waiting for your review/);
  });
});
