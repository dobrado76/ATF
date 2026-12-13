export type PromotionListItem = {
  id: string;
  title?: string;
  campaignId?: string;
  approvalState?: string;
  status?: string;
  channel?: string;
  assetId?: string;
  scheduledAt?: string;
};

export type PromotionScheduleFilter = 'all' | 'upcoming' | 'past' | 'unscheduled';

export type PromotionListFilters = {
  campaignId?: string;
  approvalState?: string;
  deliveryState?: string;
  channel?: string;
  assetId?: string;
  schedule: PromotionScheduleFilter;
};

export type PromotionGroupBy =
  | 'campaign'
  | 'approval'
  | 'delivery'
  | 'channel'
  | 'asset'
  | 'scheduled_date';

export type PromotionListGroup<T extends PromotionListItem = PromotionListItem> = {
  key: string;
  items: T[];
};

export function filterPromotions<T extends PromotionListItem>(
  promotions: readonly T[],
  filters: PromotionListFilters,
  now = Date.now(),
): T[] {
  return promotions
    .filter((promotion) => !filters.campaignId || promotion.campaignId === filters.campaignId)
    .filter(
      (promotion) =>
        !filters.approvalState ||
        (promotion.approvalState ?? 'draft') === filters.approvalState,
    )
    .filter(
      (promotion) => !filters.deliveryState || promotion.status === filters.deliveryState,
    )
    .filter((promotion) => !filters.channel || promotion.channel === filters.channel)
    .filter((promotion) => !filters.assetId || promotion.assetId === filters.assetId)
    .filter((promotion) => {
      if (filters.schedule === 'all') return true;
      const scheduled = Date.parse(promotion.scheduledAt ?? '');
      if (filters.schedule === 'unscheduled') return !Number.isFinite(scheduled);
      if (!Number.isFinite(scheduled)) return false;
      return filters.schedule === 'upcoming' ? scheduled >= now : scheduled < now;
    })
    .sort((a, b) => {
      const scheduleOrder = (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? '');
      if (scheduleOrder !== 0) return scheduleOrder;
      return (a.title ?? a.id).localeCompare(b.title ?? b.id);
    });
}

export function groupPromotions<T extends PromotionListItem>(
  promotions: readonly T[],
  groupBy: PromotionGroupBy,
): Array<PromotionListGroup<T>> {
  const groups = new Map<string, T[]>();
  for (const promotion of promotions) {
    const key = promotionGroupKey(promotion, groupBy);
    groups.set(key, [...(groups.get(key) ?? []), promotion]);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, items]) => ({ key, items }));
}

function promotionGroupKey(
  promotion: PromotionListItem,
  groupBy: PromotionGroupBy,
): string {
  switch (groupBy) {
    case 'campaign':
      return promotion.campaignId ?? 'unassigned';
    case 'approval':
      return promotion.approvalState ?? 'draft';
    case 'delivery':
      return promotion.status ?? 'unknown';
    case 'channel':
      return promotion.channel ?? 'unknown';
    case 'asset':
      return promotion.assetId ?? 'unassigned';
    case 'scheduled_date': {
      const scheduled = promotion.scheduledAt;
      if (!scheduled || !Number.isFinite(Date.parse(scheduled))) return 'unscheduled';
      return new Date(scheduled).toISOString().slice(0, 10);
    }
  }
}
