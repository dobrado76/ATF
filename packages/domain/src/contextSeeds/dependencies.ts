import type { DependencyResolutionResult, SeedIndex, SeedSourceConfig } from './types.js';

function satisfiesConstraint(constraint: string | undefined, actual: string | undefined): boolean {
  if (!constraint || !constraint.trim()) return true;
  if (!actual) return false;
  const c = constraint.trim();
  const a = actual.trim();
  if (c === a || c === '*') return true;
  if (c.startsWith('^') || c.startsWith('~')) {
    const reqParts = c.slice(1).split('.').map(Number);
    const actParts = a.split('.').map(Number);
    if (c.startsWith('^')) return reqParts[0] === actParts[0] && (actParts[1] ?? 0) >= (reqParts[1] ?? 0);
    return reqParts[0] === actParts[0] && reqParts[1] === actParts[1] && (actParts[2] ?? 0) >= (reqParts[2] ?? 0);
  }
  if (c.startsWith('>=')) {
    return a.localeCompare(c.slice(2).trim(), undefined, { numeric: true }) >= 0;
  }
  return a.startsWith(c);
}

/**
 * Resolve direct and transitive Context Seed dependencies without copying source files.
 * Detects missing dependencies, version mismatches, and circular chains.
 */
export function resolveSeedDependencyGraph(input: {
  rootSeedId: string;
  configs: readonly SeedSourceConfig[];
  indices?: ReadonlyMap<string, SeedIndex>;
  maxDepth?: number;
}): DependencyResolutionResult {
  const configById = new Map(input.configs.map((cfg) => [cfg.id, cfg]));
  const maxDepth = Math.max(1, Math.min(8, input.maxDepth ?? 4));
  const resolved = new Set<string>();
  const edges: DependencyResolutionResult['edges'] = [];
  const missingDependencies: DependencyResolutionResult['missingDependencies'] = [];
  const circularChains: string[][] = [];
  const versionMismatches: DependencyResolutionResult['versionMismatches'] = [];

  const visit = (seedId: string, stack: string[], depth: number) => {
    const cfg = configById.get(seedId);
    if (!cfg || !cfg.enabled) return;
    resolved.add(seedId);
    if (depth >= maxDepth) return;

    for (const dep of cfg.dependencies ?? []) {
      edges.push({
        fromSeedId: seedId,
        toSeedId: dep.seedId,
        versionConstraint: dep.versionConstraint,
        optional: dep.optional,
      });

      if (stack.includes(dep.seedId)) {
        const cycleStart = stack.indexOf(dep.seedId);
        circularChains.push([...stack.slice(cycleStart), dep.seedId]);
        continue;
      }

      const targetCfg = configById.get(dep.seedId);
      if (!targetCfg || !targetCfg.enabled) {
        missingDependencies.push({
          fromSeedId: seedId,
          missingSeedId: dep.seedId,
          optional: dep.optional === true,
          reason: !targetCfg
            ? `Referenced seed “${dep.seedId}” is not configured in this library.`
            : `Referenced seed “${dep.seedId}” is disabled.`,
        });
        continue;
      }

      const actualVersion = input.indices?.get(dep.seedId)?.packageVersion;
      if (dep.versionConstraint && !satisfiesConstraint(dep.versionConstraint, actualVersion)) {
        versionMismatches.push({
          fromSeedId: seedId,
          targetSeedId: dep.seedId,
          required: dep.versionConstraint,
          actual: actualVersion,
        });
      }

      visit(dep.seedId, [...stack, dep.seedId], depth + 1);
    }
  };

  visit(input.rootSeedId, [input.rootSeedId], 0);

  return {
    rootSeedId: input.rootSeedId,
    resolvedSeedIds: [...resolved],
    edges,
    missingDependencies,
    circularChains,
    versionMismatches,
  };
}
