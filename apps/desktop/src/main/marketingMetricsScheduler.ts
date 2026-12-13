import type {
  MarketingMetricsSchedulerPersistedStateDto,
  MarketingMetricsSchedulerStatusDto,
} from '../shared/contracts.js';
import { publishingProviders } from '@mmg/domain/marketing/publishingProvider';
import { libraryService } from './libraryService.js';
import { marketingMetricsService } from './marketingMetricsService.js';
import { marketingTransportService } from './marketingTransportService.js';
import { loadSettings, saveSettings } from './settingsStore.js';
import { libraryWatcher } from './watcher.js';

export const MARKETING_METRICS_SCHEDULER_QUEUE_LIMIT = 10;
const MIN_INTERVAL_MINUTES = 15;
const MAX_TIMEOUT_MS = 2_147_000_000;

export type MarketingMetricsSchedulerOptions = {
  load?: typeof loadSettings;
  save?: typeof saveSettings;
  bufferStatus?: typeof marketingTransportService.status;
  libraryRoot?: () => string | null;
  campaigns?: () => Array<{ id: string; title?: string; status?: string }>;
  syncCampaign?: typeof marketingMetricsService.syncCampaign;
  notifyMutation?: (reason: string) => void;
  now?: () => Date;
};

export class MarketingMetricsScheduler {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private runningCampaignId: string | null = null;
  private started = false;
  private readonly load: typeof loadSettings;
  private readonly save: typeof saveSettings;
  private readonly bufferStatus: typeof marketingTransportService.status;
  private readonly libraryRoot: () => string | null;
  private readonly campaigns: () => Array<{
    id: string;
    title?: string;
    status?: string;
  }>;
  private readonly syncCampaign: typeof marketingMetricsService.syncCampaign;
  private readonly notifyMutation: (reason: string) => void;
  private readonly now: () => Date;

  constructor(options: MarketingMetricsSchedulerOptions = {}) {
    this.load = options.load ?? loadSettings;
    this.save = options.save ?? saveSettings;
    this.bufferStatus =
      options.bufferStatus ?? (() => marketingTransportService.status());
    this.libraryRoot = options.libraryRoot ?? (() => libraryService.getRoot());
    this.campaigns =
      options.campaigns ??
      (() => libraryService.query({ entityType: 'campaign' }));
    this.syncCampaign =
      options.syncCampaign ??
      ((campaignId) => marketingMetricsService.syncCampaign(campaignId));
    this.notifyMutation =
      options.notifyMutation ?? ((reason) => libraryWatcher.notifyMutation(reason));
    this.now = options.now ?? (() => new Date());
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    const current = this.load().marketingMetricsScheduler;
    if (!current.enabled) {
      this.persist({ ...current, state: 'disabled', nextRunAt: null });
      return;
    }
    const recovered = {
      ...current,
      state: current.state === 'running' ? ('idle' as const) : current.state,
      lastError:
        current.state === 'running'
          ? 'The previous automatic refresh ended when the app closed.'
          : current.lastError,
    };
    this.persist(recovered);
    this.arm(recovered.nextRunAt);
  }

  stop(): void {
    this.started = false;
    this.clearTimer();
  }

  status(): MarketingMetricsSchedulerStatusDto {
    return {
      ...this.load().marketingMetricsScheduler,
      queueLimit: MARKETING_METRICS_SCHEDULER_QUEUE_LIMIT,
      runningCampaignId: this.runningCampaignId,
    };
  }

  configure(input: {
    enabled: boolean;
    intervalMinutes: number;
  }): MarketingMetricsSchedulerStatusDto {
    const intervalMinutes = Math.max(
      MIN_INTERVAL_MINUTES,
      Math.min(24 * 60, Math.round(input.intervalMinutes || 60)),
    );
    this.clearTimer();
    const next: MarketingMetricsSchedulerPersistedStateDto = {
      ...this.load().marketingMetricsScheduler,
      enabled: input.enabled,
      intervalMinutes,
      state: input.enabled ? 'idle' : 'disabled',
      nextRunAt: input.enabled
        ? new Date(this.now().getTime() + intervalMinutes * 60_000).toISOString()
        : null,
      lastError: null,
    };
    this.persist(next);
    if (this.started && next.enabled) this.arm(next.nextRunAt);
    return this.status();
  }

  async runNow(): Promise<MarketingMetricsSchedulerStatusDto> {
    if (!this.started) this.start();
    await this.execute();
    return this.status();
  }

  private arm(nextRunAt?: string | null): void {
    this.clearTimer();
    const current = this.load().marketingMetricsScheduler;
    if (!this.started || !current.enabled) return;
    const now = this.now().getTime();
    const target = nextRunAt ? Date.parse(nextRunAt) : Number.NaN;
    const delay = Number.isFinite(target)
      ? Math.max(1_000, target - now)
      : current.intervalMinutes * 60_000;
    const scheduledAt = new Date(now + delay).toISOString();
    this.persist({
      ...current,
      state: current.state === 'paused' ? 'paused' : 'idle',
      nextRunAt: scheduledAt,
    });
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.execute();
    }, Math.min(delay, MAX_TIMEOUT_MS));
    this.timer.unref?.();
  }

  private async execute(): Promise<void> {
    const current = this.load().marketingMetricsScheduler;
    if (!current.enabled || current.state === 'running') return;
    if (!publishingProviders.hasCapability('buffer', 'metrics')) return;
    const buffer = this.bufferStatus();
    const pausedUntil = buffer.rateLimit?.pausedUntil ?? null;
    if (!buffer.connected) {
      const next = this.nextState(current, {
        state: 'paused',
        lastError: 'Automatic metrics refresh is paused until Buffer is connected.',
      });
      this.persist(next);
      this.arm(next.nextRunAt);
      return;
    }
    if (pausedUntil && Date.parse(pausedUntil) > this.now().getTime()) {
      const next = {
        ...current,
        state: 'paused' as const,
        nextRunAt: pausedUntil,
        lastError: `Buffer rate limit pause is active until ${pausedUntil}.`,
      };
      this.persist(next);
      this.arm(pausedUntil);
      return;
    }
    if (!this.libraryRoot()) {
      const next = this.nextState(current, {
        state: 'paused',
        lastError: 'Automatic metrics refresh is waiting for an open library.',
      });
      this.persist(next);
      this.arm(next.nextRunAt);
      return;
    }
    const campaigns = this
      .campaigns()
      .filter(
        (campaign) =>
          campaign.status !== 'archived' &&
          campaign.status !== 'cancelled',
      )
      .slice(0, MARKETING_METRICS_SCHEDULER_QUEUE_LIMIT);
    this.persist({
      ...current,
      state: 'running',
      nextRunAt: null,
      lastError: null,
      lastCampaignCount: campaigns.length,
    });
    const failures: string[] = [];
    let changed = false;
    for (const campaign of campaigns) {
      this.runningCampaignId = campaign.id;
      try {
        const result = await this.syncCampaign(campaign.id);
        if (!result.ok) {
          failures.push(
            `${campaign.title ?? campaign.id}: ${result.error?.message ?? result.state}`,
          );
        }
        changed ||= Boolean(
          result.counts.definitionsCreated ||
            result.counts.observationsCreated ||
            result.counts.observationsCorrected,
        );
      } catch (error) {
        failures.push(
          `${campaign.title ?? campaign.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    this.runningCampaignId = null;
    if (changed) this.notifyMutation('automatic-marketing-metrics-sync');
    const finishedAt = this.now().toISOString();
    const next = this.nextState(this.load().marketingMetricsScheduler, {
      state: 'idle',
      lastRunAt: finishedAt,
      lastError: failures.length > 0 ? failures.join(' | ').slice(0, 2_000) : null,
      lastCampaignCount: campaigns.length,
    });
    this.persist(next);
    this.arm(next.nextRunAt);
  }

  private nextState(
    current: MarketingMetricsSchedulerPersistedStateDto,
    patch: Partial<MarketingMetricsSchedulerPersistedStateDto>,
  ): MarketingMetricsSchedulerPersistedStateDto {
    return {
      ...current,
      ...patch,
      nextRunAt: new Date(
        this.now().getTime() + current.intervalMinutes * 60_000,
      ).toISOString(),
    };
  }

  private persist(state: MarketingMetricsSchedulerPersistedStateDto): void {
    this.save({ marketingMetricsScheduler: state });
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

export const marketingMetricsScheduler = new MarketingMetricsScheduler();
