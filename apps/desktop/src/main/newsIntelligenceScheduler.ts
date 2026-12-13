import { newsIntelligenceService } from './newsIntelligenceService.js';

/**
 * Lightweight news refresh timer. Uses library-persisted feed timestamps
 * so a restart does not double-fetch within the configured interval.
 */
class NewsIntelligenceScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private started = false;
  private running = false;

  start(): void {
    if (this.started) return;
    this.started = true;
    this.timer = setInterval(() => {
      void this.tick();
    }, 60_000);
    void this.tick();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.started = false;
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    if (!newsIntelligenceService.dueForScheduledRefresh()) return;
    this.running = true;
    try {
      await newsIntelligenceService.refreshFeed();
    } catch {
      // Keep scheduler alive; next tick retries.
    } finally {
      this.running = false;
    }
  }
}

export const newsIntelligenceScheduler = new NewsIntelligenceScheduler();
