import type { CampaignRecord } from '@mmg/schemas';

export type CampaignOperationsTask = {
  id: string;
  status?: string;
};

export type CampaignOperationsAsset = {
  id: string;
};

export type CampaignOperationsPromotion = {
  id: string;
  approvalState?: string;
  status?: string;
  transportStatus?: string;
  transportOutOfSync?: boolean;
};

export type CampaignOperationsSummary = {
  strategy: {
    completed: number;
    total: number;
    missing: string[];
  };
  project: {
    linked: boolean;
    id?: string;
    status?: string;
  };
  tasks: {
    total: number;
    open: number;
    blocked: number;
    completed: number;
  };
  assets: {
    linked: number;
    available: number;
    missingIds: string[];
  };
  promotions: {
    total: number;
    awaitingReview: number;
    approved: number;
    scheduled: number;
    published: number;
    failed: number;
  };
  transport: {
    linked: number;
    outOfSync: number;
  };
  metrics: {
    state: 'missing' | 'fresh' | 'stale';
    latestObservedAt?: string;
  };
};

const STRATEGY_FIELDS = [
  ['objective', 'Objective'],
  ['audience', 'Audience'],
  ['keyMessage', 'Key message'],
  ['callToAction', 'Call to action'],
] as const;

const COMPLETED_TASK_STATES = new Set(['done', 'completed', 'cancelled', 'archived']);

export function campaignOperationsSummary(input: {
  campaign: CampaignRecord;
  project?: { id: string; status?: string };
  tasks?: readonly CampaignOperationsTask[];
  assets?: readonly CampaignOperationsAsset[];
  promotions?: readonly CampaignOperationsPromotion[];
  metricObservedAt?: readonly string[];
  now?: Date;
  staleAfterMs?: number;
}): CampaignOperationsSummary {
  const tasks = input.tasks ?? [];
  const promotions = input.promotions ?? [];
  const availableAssetIds = new Set((input.assets ?? []).map((asset) => asset.id));
  const linkedAssetIds = [...new Set(input.campaign.assetIds ?? [])];
  const missingStrategy = STRATEGY_FIELDS.flatMap(([field, label]) => {
    const value = input.campaign[field];
    return typeof value === 'string' && value.trim() ? [] : [label];
  });
  const validMetricDates = (input.metricObservedAt ?? [])
    .map((value) => ({ value, timestamp: Date.parse(value) }))
    .filter((value) => Number.isFinite(value.timestamp))
    .sort((a, b) => b.timestamp - a.timestamp);
  const latestMetric = validMetricDates[0];
  const now = (input.now ?? new Date()).getTime();
  const staleAfterMs = input.staleAfterMs ?? 24 * 60 * 60 * 1000;

  return {
    strategy: {
      completed: STRATEGY_FIELDS.length - missingStrategy.length,
      total: STRATEGY_FIELDS.length,
      missing: missingStrategy,
    },
    project: {
      linked: Boolean(input.project),
      ...(input.project
        ? { id: input.project.id, status: input.project.status }
        : {}),
    },
    tasks: {
      total: tasks.length,
      open: tasks.filter(
        (task) => !COMPLETED_TASK_STATES.has(task.status?.toLowerCase() ?? ''),
      ).length,
      blocked: tasks.filter((task) => task.status?.toLowerCase() === 'blocked').length,
      completed: tasks.filter((task) =>
        COMPLETED_TASK_STATES.has(task.status?.toLowerCase() ?? ''),
      ).length,
    },
    assets: {
      linked: linkedAssetIds.length,
      available: linkedAssetIds.filter((id) => availableAssetIds.has(id)).length,
      missingIds: linkedAssetIds.filter((id) => !availableAssetIds.has(id)),
    },
    promotions: {
      total: promotions.length,
      awaitingReview: promotions.filter(
        (promotion) => promotion.approvalState === 'pending_review',
      ).length,
      approved: promotions.filter(
        (promotion) => promotion.approvalState === 'approved',
      ).length,
      scheduled: promotions.filter((promotion) => promotion.status === 'scheduled')
        .length,
      published: promotions.filter((promotion) => promotion.status === 'published')
        .length,
      failed: promotions.filter((promotion) => promotion.status === 'failed').length,
    },
    transport: {
      linked: promotions.filter((promotion) => Boolean(promotion.transportStatus)).length,
      outOfSync: promotions.filter((promotion) => promotion.transportOutOfSync === true)
        .length,
    },
    metrics: latestMetric
      ? {
          state: now - latestMetric.timestamp <= staleAfterMs ? 'fresh' : 'stale',
          latestObservedAt: latestMetric.value,
        }
      : { state: 'missing' },
  };
}
