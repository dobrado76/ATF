export type RunFolder = { name: string; mtimeMs: number };

/**
 * Keep the newest `keep` runs; of those, also drop any older than `maxAgeDays`.
 * Returns the folder names to delete. `current` is never deleted.
 */
export function runsToPrune(
  runs: readonly RunFolder[],
  options: { keep: number; maxAgeDays: number; now: number; current?: string },
): string[] {
  const sorted = [...runs].sort((a, b) => b.mtimeMs - a.mtimeMs);
  const cutoff = options.now - options.maxAgeDays * 24 * 60 * 60 * 1000;
  return sorted
    .filter((run, index) => run.name !== options.current && (index >= options.keep || run.mtimeMs < cutoff))
    .map((run) => run.name);
}
