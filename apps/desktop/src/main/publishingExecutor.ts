import path from 'node:path';
import {
  acquirePublishingExecutorLock,
  releasePublishingExecutorLock,
  type PublishingExecutorMode,
} from './publishingExecutorLock.js';

export type PublishingExecutorStatus = {
  running: boolean;
  mode?: PublishingExecutorMode;
  pid?: number;
  startedAt?: string;
  lastDrainAt?: string;
  message: string;
};

type Drain = () => Promise<void>;

export class PublishingExecutor {
  private timer: NodeJS.Timeout | undefined;
  private lastDrainAt: string | undefined;
  private lock:
    | { ok: true; mode: PublishingExecutorMode; startedAt: string }
    | { ok: false; message: string }
    | null = null;
  private draining = false;

  constructor(
    private readonly options: {
      lockPath: () => string;
      drain: Drain;
      intervalMs?: number;
    },
  ) {}

  start(mode: PublishingExecutorMode): PublishingExecutorStatus {
    const acquired = acquirePublishingExecutorLock({ lockPath: this.options.lockPath(), mode });
    if (!acquired.ok) {
      this.lock = {
        ok: false,
        message: `Publishing executor ${acquired.holder.pid} is already running (${acquired.holder.mode}). This process will not drain queues.`,
      };
      return this.status();
    }
    this.lock = { ok: true, mode, startedAt: acquired.lock.startedAt };
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      void this.tick();
    }, this.options.intervalMs ?? 30_000);
    this.timer.unref?.();
    void this.tick();
    return this.status();
  }

  async tick(): Promise<void> {
    if (!this.lock?.ok || this.draining) return;
    this.draining = true;
    try {
      await this.options.drain();
      this.lastDrainAt = new Date().toISOString();
    } finally {
      this.draining = false;
    }
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    if (this.lock?.ok) releasePublishingExecutorLock(this.options.lockPath());
    this.lock = null;
  }

  status(): PublishingExecutorStatus {
    if (!this.lock) {
      return { running: false, message: 'The publishing executor has not started.' };
    }
    if (!this.lock.ok) {
      return { running: false, message: this.lock.message };
    }
    return {
      running: true,
      mode: this.lock.mode,
      pid: process.pid,
      startedAt: this.lock.startedAt,
      lastDrainAt: this.lastDrainAt,
      message:
        this.lock.mode === 'worker'
          ? 'Headless publishing worker drains the local queue every 30 seconds. Buffer is queried only when approved posts need a queue read or a scheduled vacancy check.'
          : 'MCC drains the local queue every 30 seconds, including while the window is closed. Buffer is queried only when approved posts need submission or a scheduled vacancy check.',
    };
  }
}

export function publishingLockPath(userData: string): string {
  return path.join(userData, 'publishing-executor.lock');
}
