/** Seeded PRNG — mulberry32. Same seed ⇒ same sequence. */

export function createRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleDistribution(
  dist: { kind: string; value?: number; min?: number; max?: number; mean?: number; stdev?: number; mode?: number },
  rng: () => number,
): number {
  switch (dist.kind) {
    case 'fixed':
      return Number(dist.value ?? 0);
    case 'uniform': {
      const min = Number(dist.min ?? 0);
      const max = Number(dist.max ?? 1);
      return min + (max - min) * rng();
    }
    case 'normal': {
      // Box-Muller
      const u1 = Math.max(1e-12, rng());
      const u2 = rng();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      return Number(dist.mean ?? 0) + z * Number(dist.stdev ?? 1);
    }
    case 'triangular': {
      const min = Number(dist.min ?? 0);
      const max = Number(dist.max ?? 1);
      const mode = Number(dist.mode ?? (min + max) / 2);
      const u = rng();
      const fc = (mode - min) / (max - min || 1);
      if (u < fc) return min + Math.sqrt(u * (max - min) * (mode - min));
      return max - Math.sqrt((1 - u) * (max - min) * (max - mode));
    }
    default:
      return Number(dist.value ?? 0);
  }
}

export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * (sorted.length - 1))));
  return sorted[idx]!;
}
