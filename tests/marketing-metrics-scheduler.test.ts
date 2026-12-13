import { afterEach, describe, expect, it } from 'vitest';
import type {
  AppSettings,
  MarketingMetricsSchedulerPersistedStateDto,
  MarketingMetricsSyncResultDto,
} from '../apps/desktop/src/shared/contracts.js';
import { MarketingMetricsScheduler } from '../apps/desktop/src/main/marketingMetricsScheduler.js';

const schedulers: MarketingMetricsScheduler[] = [];

afterEach(() => {
  for (const scheduler of schedulers) scheduler.stop();
  schedulers.length = 0;
});

function harness(options?: { connected?: boolean }) {
  let state: MarketingMetricsSchedulerPersistedStateDto = {
    enabled: true,
    intervalMinutes: 60,
    state: 'idle',
    lastRunAt: null,
    nextRunAt: null,
    lastError: null,
    lastCampaignCount: 0,
  };
  const calls: string[] = [];
  let active = 0;
  let maxActive = 0;
  const scheduler = new MarketingMetricsScheduler({
    load: () => ({ marketingMetricsScheduler: state }) as AppSettings,
    save: (patch) => {
      if (patch.marketingMetricsScheduler) state = patch.marketingMetricsScheduler;
      return ({ marketingMetricsScheduler: state }) as AppSettings;
    },
    bufferStatus: () =>
      ({
        connected: options?.connected ?? true,
        rateLimit: null,
      }) as never,
    libraryRoot: () => 'library',
    campaigns: () => [
      { id: 'campaign-1', title: 'One', status: 'active' },
      { id: 'campaign-2', title: 'Two', status: 'planned' },
      { id: 'campaign-archived', title: 'Old', status: 'archived' },
    ],
    syncCampaign: async (campaignId) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      calls.push(campaignId);
      await Promise.resolve();
      active -= 1;
      return {
        ok: true,
        operationId: campaignId,
        scope: {
          kind: 'campaign',
          campaignId,
          promotionIds: [],
          totalPromotionCount: 0,
          omittedPromotionCount: 0,
        },
        state: 'succeeded',
        startedAt: '2026-09-17T00:00:00.000Z',
        completedAt: '2026-09-17T00:00:01.000Z',
        counts: {
          promotionsRequested: 0,
          promotionsSucceeded: 0,
          promotionsPartial: 0,
          promotionsFailed: 0,
          postsFetched: 0,
          definitionsCreated: 0,
          observationsCreated: 0,
          observationsUnchanged: 0,
          observationsCorrected: 0,
          unknownMetrics: 0,
          writeFailures: 0,
        },
        unknownKeys: [],
        promotions: [],
        warnings: [],
      } satisfies MarketingMetricsSyncResultDto;
    },
    notifyMutation: () => undefined,
    now: () => new Date('2026-09-17T00:00:00.000Z'),
  });
  schedulers.push(scheduler);
  return { scheduler, calls, state: () => state, maxActive: () => maxActive };
}

describe('automatic marketing metrics scheduler', () => {
  it('runs current Campaigns through a serial bounded queue', async () => {
    const test = harness();
    await test.scheduler.runNow();
    expect(test.calls).toEqual(['campaign-1', 'campaign-2']);
    expect(test.maxActive()).toBe(1);
    expect(test.state()).toMatchObject({
      state: 'idle',
      lastCampaignCount: 2,
      lastRunAt: '2026-09-17T00:00:00.000Z',
    });
  });

  it('pauses without running the queue while Buffer is disconnected', async () => {
    const test = harness({ connected: false });
    await test.scheduler.runNow();
    expect(test.calls).toEqual([]);
    expect(test.state()).toMatchObject({
      state: 'paused',
      lastError: 'Automatic metrics refresh is paused until Buffer is connected.',
    });
  });
});
