import { qty } from './quantity.js';
import type { ResourceEconomicsPolicy, ResourcePool } from './types.js';

export function defaultResourcePolicy(): ResourceEconomicsPolicy {
  return {
    strategy: 'balanced',
    fairnessWeight: 0.35,
    preventStarvation: true,
    securityGatesImmutable: true,
    maxConcurrentCritical: 2,
  };
}

/** Lightweight default pools — not an ERP chart of accounts. */
export function defaultResourcePools(nowNote?: string): ResourcePool[] {
  const note = nowNote ?? 'Default capacity — adjust from MIR, workforce policies and local hardware.';
  return [
    {
      id: 'RSRC_financial',
      kind: 'financial_budget',
      title: 'Organisation financial budget',
      unit: 'usd',
      capacity: qty({ unit: 'usd', value: 100, provenance: 'assumed', note }),
      reserved: qty({ unit: 'usd', value: 0, provenance: 'observed' }),
      allocated: qty({ unit: 'usd', value: 0, provenance: 'observed' }),
      consumed: qty({ unit: 'usd', value: 0, provenance: 'observed' }),
      hardLimit: 100,
      refillPolicy: 'monthly',
    },
    {
      id: 'RSRC_inference',
      kind: 'ai_inference_budget',
      title: 'AI inference budget',
      unit: 'usd',
      capacity: qty({ unit: 'usd', value: 50, provenance: 'assumed', note: 'Align with workforce BudgetPolicy monthlyLimit when present.' }),
      reserved: qty({ unit: 'usd', value: 0, provenance: 'observed' }),
      allocated: qty({ unit: 'usd', value: 0, provenance: 'observed' }),
      consumed: qty({ unit: 'usd', value: 0, provenance: 'observed' }),
      hardLimit: 50,
      refillPolicy: 'monthly',
    },
    {
      id: 'RSRC_sessions',
      kind: 'concurrent_sessions',
      title: 'Concurrent employee sessions',
      unit: 'sessions',
      capacity: qty({ unit: 'sessions', value: 4, provenance: 'assumed', note: 'Derived from active employees when available.' }),
      reserved: qty({ unit: 'sessions', value: 0, provenance: 'observed' }),
      allocated: qty({ unit: 'sessions', value: 0, provenance: 'observed' }),
      consumed: qty({ unit: 'sessions', value: 0, provenance: 'observed' }),
      hardLimit: 4,
      refillPolicy: 'none',
    },
    {
      id: 'RSRC_approvals',
      kind: 'human_approval',
      title: 'Human approval capacity',
      unit: 'approvals',
      capacity: qty({ unit: 'approvals', value: 8, provenance: 'assumed', note: 'Daily review bandwidth — soft organisational limit.' }),
      reserved: qty({ unit: 'approvals', value: 0, provenance: 'observed' }),
      allocated: qty({ unit: 'approvals', value: 0, provenance: 'observed' }),
      consumed: qty({ unit: 'approvals', value: 0, provenance: 'observed' }),
      hardLimit: 8,
      refillPolicy: 'manual',
    },
    {
      id: 'RSRC_gpu',
      kind: 'local_gpu_vram',
      title: 'Local GPU VRAM',
      unit: 'vram_mb',
      capacity: qty({ unit: 'vram_mb', value: 12288, provenance: 'assumed', note: 'Placeholder until host reports VRAM.' }),
      reserved: qty({ unit: 'vram_mb', value: 0, provenance: 'observed' }),
      allocated: qty({ unit: 'vram_mb', value: 0, provenance: 'observed' }),
      consumed: qty({ unit: 'vram_mb', value: 0, provenance: 'observed' }),
      hardLimit: 12288,
      refillPolicy: 'none',
    },
    {
      id: 'RSRC_dev',
      kind: 'software_dev_capacity',
      title: 'Software development capacity',
      unit: 'engineer_hours',
      capacity: qty({ unit: 'engineer_hours', value: 40, provenance: 'assumed', note: 'Weekly engineer hours.' }),
      reserved: qty({ unit: 'engineer_hours', value: 0, provenance: 'observed' }),
      allocated: qty({ unit: 'engineer_hours', value: 0, provenance: 'observed' }),
      consumed: qty({ unit: 'engineer_hours', value: 0, provenance: 'observed' }),
      hardLimit: 40,
      refillPolicy: 'manual',
    },
    {
      id: 'RSRC_api',
      kind: 'api_request_quota',
      title: 'External API request quota',
      unit: 'requests',
      capacity: qty({ unit: 'requests', value: 1000, provenance: 'assumed' }),
      reserved: qty({ unit: 'requests', value: 0, provenance: 'observed' }),
      allocated: qty({ unit: 'requests', value: 0, provenance: 'observed' }),
      consumed: qty({ unit: 'requests', value: 0, provenance: 'observed' }),
      hardLimit: 1000,
      refillPolicy: 'monthly',
    },
  ];
}

export function syncPoolsFromWorkforceBudget(pools: ResourcePool[], monthlyLimit: number | undefined): ResourcePool[] {
  if (monthlyLimit == null || !Number.isFinite(monthlyLimit)) return pools;
  return pools.map((pool) => {
    if (pool.kind !== 'ai_inference_budget' && pool.kind !== 'financial_budget') return pool;
    return {
      ...pool,
      capacity: { ...pool.capacity, value: monthlyLimit, provenance: 'observed', note: 'From workforce BudgetPolicy.monthlyLimit.' },
      hardLimit: monthlyLimit,
    };
  });
}
