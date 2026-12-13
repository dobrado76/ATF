import { missingQty, qty, unknownQty } from './quantity.js';
import type { ResourceDemand, ResourceKind, ResourceQuantity } from './types.js';

export type WorkDemandSeed = {
  id: string;
  title: string;
  workSpecId?: string;
  taskId?: string;
  estimatedCostUsd?: number;
  costProvenance?: ResourceQuantity['provenance'];
  expectedDurationHours?: number;
  durationProvenance?: ResourceQuantity['provenance'];
  requiredCapabilities?: string[];
  dependsOn?: string[];
  deadlineAt?: string;
  priority?: ResourceDemand['priority'];
  risk?: ResourceDemand['risk'];
  expectedOutcome?: string;
  requiresApproval?: boolean;
  blockedBySecurity?: string[];
  needsLocalGpu?: boolean;
  needsSession?: boolean;
  now: string;
};

/** Build demand from Work Spec / task signals. Unknown costs stay unknown. */
export function demandFromWorkSeed(seed: WorkDemandSeed): ResourceDemand {
  const requirements: ResourceDemand['requirements'] = [];

  if (seed.estimatedCostUsd == null || seed.costProvenance === 'unknown' || seed.costProvenance === 'missing') {
    requirements.push({
      kind: 'ai_inference_budget',
      estimated: unknownQty('usd', 'Work Spec cost not estimated — unknown, not $0.'),
      required: true,
    });
  } else {
    const low = Number((seed.estimatedCostUsd * 0.8).toFixed(4));
    const high = Number((seed.estimatedCostUsd * 1.25).toFixed(4));
    requirements.push({
      kind: 'ai_inference_budget',
      estimated: qty({
        unit: 'usd',
        value: seed.estimatedCostUsd,
        low,
        high,
        provenance: seed.costProvenance ?? 'estimated',
        note: 'Range reflects estimate uncertainty.',
      }),
      required: true,
    });
  }

  if (seed.needsSession !== false) {
    requirements.push({
      kind: 'concurrent_sessions',
      estimated: qty({ unit: 'sessions', value: 1, provenance: 'assumed', note: 'One employee session slot.' }),
      required: true,
    });
  }

  if (seed.needsLocalGpu) {
    requirements.push({
      kind: 'local_gpu_vram',
      estimated: qty({
        unit: 'vram_mb',
        low: 4096,
        high: 12288,
        provenance: 'estimated',
        note: 'VRAM band — exact footprint unknown until measured.',
      }),
      required: true,
    });
  }

  if (seed.requiresApproval) {
    requirements.push({
      kind: 'human_approval',
      estimated: qty({ unit: 'approvals', value: 1, provenance: 'assumed' }),
      required: true,
    });
  }

  const duration = seed.expectedDurationHours == null || seed.durationProvenance === 'missing' || seed.durationProvenance === 'unknown'
    ? missingQty('hours', 'Duration not on Work Spec — missing, not zero hours.')
    : qty({
      unit: 'hours',
      value: seed.expectedDurationHours,
      low: seed.expectedDurationHours * 0.75,
      high: seed.expectedDurationHours * 1.5,
      provenance: seed.durationProvenance ?? 'estimated',
    });

  return {
    id: seed.id,
    ...(seed.workSpecId ? { workSpecId: seed.workSpecId } : {}),
    ...(seed.taskId ? { taskId: seed.taskId } : {}),
    title: seed.title,
    requirements,
    expectedDurationHours: duration,
    requiredCapabilities: seed.requiredCapabilities ?? [],
    dependsOn: seed.dependsOn ?? [],
    ...(seed.deadlineAt ? { deadlineAt: seed.deadlineAt } : {}),
    priority: seed.priority ?? 'medium',
    risk: seed.risk ?? 'medium',
    expectedOutcome: seed.expectedOutcome ?? 'Verified work outcome',
    requiresApproval: seed.requiresApproval === true,
    ...(seed.blockedBySecurity?.length ? { blockedBySecurity: seed.blockedBySecurity } : {}),
    createdAt: seed.now,
  };
}

export function kindLabel(kind: ResourceKind): string {
  return kind.replaceAll('_', ' ');
}
