import { demandFromWorkSeed } from './demand.js';
import { defaultResourcePools } from './pools.js';
import { qty } from './quantity.js';
import type { ResourceDemand, ResourcePool } from './types.js';

const NOW = '2026-11-14T21:00:00.000Z';

export function resourceEconomicsFixtures(): {
  now: string;
  pools: ResourcePool[];
  concurrentRequests: ResourceDemand[];
  budgetTightPools: ResourcePool[];
  gpuContention: ResourceDemand[];
  securityBlocked: ResourceDemand;
  deadlineConflict: ResourceDemand[];
  unknownCost: ResourceDemand;
} {
  const pools = defaultResourcePools().map((pool) => {
    if (pool.kind === 'ai_inference_budget') {
      return {
        ...pool,
        capacity: qty({ unit: 'usd', value: 5, provenance: 'observed' }),
        hardLimit: 5,
      };
    }
    if (pool.kind === 'local_gpu_vram') {
      return {
        ...pool,
        capacity: qty({ unit: 'vram_mb', value: 8192, provenance: 'observed' }),
        hardLimit: 8192,
      };
    }
    if (pool.kind === 'concurrent_sessions') {
      return {
        ...pool,
        capacity: qty({ unit: 'sessions', value: 2, provenance: 'observed' }),
        hardLimit: 2,
      };
    }
    return pool;
  });

  const concurrentRequests = [
    demandFromWorkSeed({
      id: 'RDEM_a',
      title: 'Production delivery A',
      estimatedCostUsd: 1.5,
      costProvenance: 'estimated',
      expectedDurationHours: 2,
      durationProvenance: 'estimated',
      priority: 'high',
      now: NOW,
    }),
    demandFromWorkSeed({
      id: 'RDEM_b',
      title: 'Production delivery B',
      estimatedCostUsd: 1.5,
      costProvenance: 'estimated',
      expectedDurationHours: 2,
      durationProvenance: 'estimated',
      priority: 'high',
      now: NOW,
    }),
    demandFromWorkSeed({
      id: 'RDEM_c',
      title: 'Experimental spike C',
      estimatedCostUsd: 2.5,
      costProvenance: 'estimated',
      expectedDurationHours: 4,
      durationProvenance: 'estimated',
      priority: 'medium',
      risk: 'high',
      needsLocalGpu: true,
      now: NOW,
    }),
  ];

  const budgetTightPools = pools.map((pool) => (
    pool.kind === 'ai_inference_budget'
      ? { ...pool, capacity: qty({ unit: 'usd', value: 2, provenance: 'observed' }), hardLimit: 2 }
      : pool
  ));

  const gpuContention = [
    demandFromWorkSeed({
      id: 'RDEM_gpu1',
      title: 'Local model eval 1',
      estimatedCostUsd: 0.2,
      costProvenance: 'estimated',
      needsLocalGpu: true,
      priority: 'high',
      now: NOW,
    }),
    demandFromWorkSeed({
      id: 'RDEM_gpu2',
      title: 'Local model eval 2',
      estimatedCostUsd: 0.2,
      costProvenance: 'estimated',
      needsLocalGpu: true,
      priority: 'high',
      now: NOW,
    }),
  ];

  const securityBlocked = demandFromWorkSeed({
    id: 'RDEM_sec',
    title: 'Critical but gated deploy',
    estimatedCostUsd: 0.5,
    costProvenance: 'estimated',
    priority: 'critical',
    requiresApproval: true,
    blockedBySecurity: ['constitution:deploy_requires_approval'],
    now: NOW,
  });

  const deadlineConflict = [
    demandFromWorkSeed({
      id: 'RDEM_soon',
      title: 'Deadline soon',
      estimatedCostUsd: 1,
      costProvenance: 'estimated',
      deadlineAt: '2026-11-14T22:00:00.000Z',
      priority: 'medium',
      now: NOW,
    }),
    demandFromWorkSeed({
      id: 'RDEM_later',
      title: 'Higher priority later',
      estimatedCostUsd: 1,
      costProvenance: 'estimated',
      deadlineAt: '2026-11-20T22:00:00.000Z',
      priority: 'critical',
      now: NOW,
    }),
  ];

  const unknownCost = demandFromWorkSeed({
    id: 'RDEM_unk',
    title: 'Unknown cost work',
    costProvenance: 'unknown',
    priority: 'high',
    now: NOW,
  });

  return {
    now: NOW,
    pools,
    concurrentRequests,
    budgetTightPools,
    gpuContention,
    securityBlocked,
    deadlineConflict,
    unknownCost,
  };
}
