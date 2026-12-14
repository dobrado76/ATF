export type PendingPromiseSet = Set<Promise<unknown>>;

/**
 * Track a promise in a Set until it settles. The returned promise is the same input promise.
 * Safe against unhandled rejections from the internal `.finally()` chain.
 */
export function trackPendingPromise<T>(pending: PendingPromiseSet, promise: Promise<T>): Promise<T> {
  pending.add(promise as Promise<unknown>);
  void promise
    .finally(() => {
      pending.delete(promise as Promise<unknown>);
    })
    .catch(() => undefined);
  return promise;
}

/**
 * Await all currently in-flight promises, including ones that were added while waiting.
 * Uses `allSettled` so failures do not short-circuit.
 */
export async function awaitPendingPromises(pending: PendingPromiseSet): Promise<void> {
  while (pending.size > 0) {
    // Snapshot: promises may be added/removed during the await.
    const batch = Array.from(pending);
    if (batch.length === 0) break;
    await Promise.allSettled(batch);
  }
}

