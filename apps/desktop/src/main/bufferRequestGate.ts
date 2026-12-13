import type { BufferRateLimit } from '@mmg/domain';

/** Connected-channel metadata is stable enough to reuse between explicit refreshes. */
export const BUFFER_CHANNEL_CACHE_MS = 15 * 60 * 1000;
/** Leave a small reserve so a publish can still fit when the window is nearly spent. */
export const BUFFER_QUOTA_RESERVE = 5;

export type BufferOperation =
  | 'getAccount'
  | 'getChannels'
  | 'listPosts'
  | 'getPost'
  | 'createPost'
  | 'editPost'
  | 'deletePost'
  | 'other';

const ESSENTIAL = new Set<BufferOperation>(['getPost', 'createPost', 'editPost', 'deletePost']);

export type BufferUsageSnapshot = {
  sessionRequests: number;
  sessionSuppressed: number;
  lastRequestAt?: string;
  pausedUntil?: string;
  rateLimit?: BufferRateLimit;
  observedAt?: string;
  byOperation: Array<{ operation: BufferOperation; count: number }>;
};

export class BufferRequestGate {
  private sessionRequests = 0;
  private sessionSuppressed = 0;
  private lastRequestAt?: string;
  private pausedUntil?: number;
  private rateLimit?: BufferRateLimit;
  private observedAt?: string;
  private readonly byOperation = new Map<BufferOperation, number>();
  private tail: Promise<void> = Promise.resolve();

  snapshot(now = Date.now()): BufferUsageSnapshot {
    return {
      sessionRequests: this.sessionRequests,
      sessionSuppressed: this.sessionSuppressed,
      ...(this.lastRequestAt ? { lastRequestAt: this.lastRequestAt } : {}),
      ...(this.pausedUntil && this.pausedUntil > now
        ? { pausedUntil: new Date(this.pausedUntil).toISOString() }
        : {}),
      ...(this.rateLimit ? { rateLimit: this.rateLimit } : {}),
      ...(this.observedAt ? { observedAt: this.observedAt } : {}),
      byOperation: [...this.byOperation.entries()].map(([operation, count]) => ({ operation, count })),
    };
  }

  allows(operation: BufferOperation, now = Date.now()): boolean {
    return this.blockReason(ESSENTIAL.has(operation), now) == null;
  }

  note(rateLimit: BufferRateLimit | undefined, now = new Date()): void {
    if (!rateLimit) return;
    this.rateLimit = rateLimit;
    this.observedAt = now.toISOString();
    const retry = rateLimit.retryAfterSeconds ?? 0;
    const reset = Math.max(
      0,
      ...rateLimit.windows
        .filter((window) => window.remaining === 0)
        .map((window) => window.resetSeconds ?? 0),
    );
    const seconds = Math.max(retry, reset);
    if (seconds > 0) this.pausedUntil = now.getTime() + seconds * 1000;
  }

  /**
   * One in-flight Buffer request for the whole process. UI actions and the
   * publishing executor share this gate, so neither can burst past it.
   */
  run<T>(
    operation: BufferOperation,
    execute: () => Promise<T>,
    now = new Date(),
  ): Promise<{ ok: true; value: T } | { ok: false; message: string }> {
    const job = this.tail.then(async () => {
      const reason = this.blockReason(ESSENTIAL.has(operation), now.getTime());
      if (reason) {
        this.sessionSuppressed += 1;
        return { ok: false as const, message: reason };
      }
      const value = await execute();
      this.sessionRequests += 1;
      this.byOperation.set(operation, (this.byOperation.get(operation) ?? 0) + 1);
      this.lastRequestAt = now.toISOString();
      return { ok: true as const, value };
    });
    this.tail = job.then(() => undefined, () => undefined);
    return job;
  }

  private blockReason(essential: boolean, now: number): string | null {
    if (this.pausedUntil && this.pausedUntil > now) {
      return `Buffer requests are paused until ${new Date(this.pausedUntil).toISOString()}.`;
    }
    if (!essential && this.nearExhaustion(now)) {
      return 'Buffer quota is nearly exhausted. MCC skipped a nonessential request.';
    }
    return null;
  }

  private nearExhaustion(now: number): boolean {
    const observed = this.observedAt ? Date.parse(this.observedAt) : Number.NaN;
    return (this.rateLimit?.windows ?? []).some((window) => {
      if (window.remaining == null) return false;
      if (
        window.resetSeconds != null &&
        Number.isFinite(observed) &&
        now >= observed + window.resetSeconds * 1000
      ) {
        return false;
      }
      if (window.remaining <= BUFFER_QUOTA_RESERVE) return true;
      return window.limit != null && window.limit > 0 && window.remaining / window.limit <= 0.1;
    });
  }
}

export const bufferRequestGate = new BufferRequestGate();

export function bufferOperationFromQuery(query: string): BufferOperation {
  if (query.includes('GetOrganizations')) return 'getAccount';
  if (query.includes('GetChannels')) return 'getChannels';
  if (query.includes('FindPosts')) return 'listPosts';
  if (query.includes('createPost')) return 'createPost';
  if (query.includes('editPost')) return 'editPost';
  if (query.includes('deletePost')) return 'deletePost';
  if (query.includes('post(id:')) return 'getPost';
  return 'other';
}
