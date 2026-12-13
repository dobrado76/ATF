export type BulkReviewAction = 'submit' | 'approve' | 'reject' | 'reopen';

export type BulkReviewItem = {
  promotionId: string;
  expectedRevision: string;
  approvalState: string;
  action: BulkReviewAction;
};

export type BulkReviewResult = {
  promotionId: string;
  ok: boolean;
  from: string;
  to?: string;
  reason?: string;
};

const TRANSITIONS: Record<BulkReviewAction, Partial<Record<string, string>>> = {
  submit: { draft: 'pending_review', rejected: 'pending_review' },
  approve: { pending_review: 'approved' },
  reject: { pending_review: 'rejected' },
  reopen: { pending_review: 'draft', approved: 'draft', rejected: 'draft' },
};

export function planBulkReview(items: readonly BulkReviewItem[]): BulkReviewResult[] {
  const state = new Map<string, string>();
  return items.map((item) => {
    const from = state.get(item.promotionId) ?? (item.approvalState || 'draft');
    const to = TRANSITIONS[item.action][from];
    if (!to) {
      return {
        promotionId: item.promotionId,
        ok: false,
        from,
        reason: `Cannot ${item.action} Promotion while approval state is ${from}`,
      };
    }
    state.set(item.promotionId, to);
    return { promotionId: item.promotionId, ok: true, from, to };
  });
}

export function approveReadyItems(
  items: ReadonlyArray<{ promotionId: string; expectedRevision: string; approvalState: string }>,
): BulkReviewItem[] {
  return items.flatMap((item) => {
    if (item.approvalState === 'draft' || item.approvalState === 'rejected') {
      return [{ ...item, action: 'submit' as const }, { ...item, action: 'approve' as const }];
    }
    if (item.approvalState === 'pending_review') {
      return [{ ...item, action: 'approve' as const }];
    }
    return [];
  });
}
