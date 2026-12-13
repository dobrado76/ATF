export type CachedInvoke = {
  status: number;
  body: unknown;
};

type Entry = CachedInvoke & { expires: number; pending?: Promise<CachedInvoke> };

const TTL_MS = 10 * 60 * 1000;

export class InvokeIdempotency {
  private readonly entries = new Map<string, Entry>();

  remember(key: string, value: CachedInvoke): void {
    this.prune();
    this.entries.set(key, { ...value, expires: Date.now() + TTL_MS });
  }

  read(key: string): CachedInvoke | undefined {
    this.prune();
    const found = this.entries.get(key);
    if (!found || found.pending) return found ? { status: found.status, body: found.body } : undefined;
    if (!found.body && found.status === 0) return undefined;
    return { status: found.status, body: found.body };
  }

  /** Share one in-flight execution for a key. A repeat waits for the first result. */
  async dedupe(key: string, run: () => Promise<CachedInvoke>): Promise<CachedInvoke> {
    this.prune();
    const existing = this.entries.get(key);
    if (existing?.pending) return existing.pending;
    if (existing && existing.status !== 0) return { status: existing.status, body: existing.body };
    const pending = run()
      .then((result) => {
        this.remember(key, result);
        return result;
      })
      .catch((error) => {
        this.entries.delete(key);
        throw error;
      });
    this.entries.set(key, { status: 0, body: null, expires: Date.now() + TTL_MS, pending });
    return pending;
  }

  private prune(): void {
    const now = Date.now();
    for (const [key, entry] of this.entries) {
      if (entry.expires <= now && !entry.pending) this.entries.delete(key);
    }
  }
}

const retryKeys = new Map<string, { key: string; at: number }>();

export function mutationKey(identity: string, fresh: () => string): string {
  const prior = retryKeys.get(identity);
  if (prior && Date.now() - prior.at < TTL_MS) return prior.key;
  const key = fresh();
  retryKeys.set(identity, { key, at: Date.now() });
  return key;
}

export function rememberFailedMutation(identity: string, key: string): void {
  retryKeys.set(identity, { key, at: Date.now() });
}

export function forgetMutation(identity: string): void {
  retryKeys.delete(identity);
}

export function resetMutationKeys(): void {
  retryKeys.clear();
}
