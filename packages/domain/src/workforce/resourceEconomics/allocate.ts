import { availableCapacity, planningAmount } from './quantity.js';
import type {
  AllocationDecision,
  AllocationPlan,
  AllocationStrategy,
  PlanInput,
  ResourceDemand,
  ResourcePool,
  ResourceReservation,
} from './types.js';

const PRIORITY_RANK: Record<ResourceDemand['priority'], number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function sortDemands(demands: ResourceDemand[], strategy: AllocationStrategy, now: string): ResourceDemand[] {
  const nowMs = Date.parse(now);
  return [...demands].sort((a, b) => {
    if (strategy === 'deadline_first') {
      const da = a.deadlineAt ? Date.parse(a.deadlineAt) : Number.POSITIVE_INFINITY;
      const db = b.deadlineAt ? Date.parse(b.deadlineAt) : Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
    }
    if (strategy === 'minimise_cost') {
      const ca = costScore(a);
      const cb = costScore(b);
      if (ca !== cb) return ca - cb;
    }
    if (strategy === 'minimise_time') {
      const ta = planningAmount(a.expectedDurationHours) ?? Number.POSITIVE_INFINITY;
      const tb = planningAmount(b.expectedDurationHours) ?? Number.POSITIVE_INFINITY;
      if (ta !== tb) return ta - tb;
    }
    if (strategy === 'maximise_quality') {
      const qa = PRIORITY_RANK[a.priority] * (a.risk === 'low' ? 1.2 : 1);
      const qb = PRIORITY_RANK[b.priority] * (b.risk === 'low' ? 1.2 : 1);
      if (qa !== qb) return qb - qa;
    }
    if (strategy === 'local_first') {
      const la = a.requirements.some((r) => r.kind === 'local_gpu_vram' || r.kind === 'local_cpu') ? 0 : 1;
      const lb = b.requirements.some((r) => r.kind === 'local_gpu_vram' || r.kind === 'local_cpu') ? 0 : 1;
      if (la !== lb) return la - lb;
    }
    // balanced / custom / fallback: priority then earlier deadline then fairness by id
    const pr = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    if (pr !== 0) return pr;
    if (a.deadlineAt && b.deadlineAt) {
      const da = Date.parse(a.deadlineAt) - nowMs;
      const db = Date.parse(b.deadlineAt) - nowMs;
      if (da !== db) return da - db;
    }
    return a.id.localeCompare(b.id);
  });
}

function costScore(demand: ResourceDemand): number {
  let total = 0;
  let known = false;
  for (const req of demand.requirements) {
    if (req.kind !== 'ai_inference_budget' && req.kind !== 'financial_budget') continue;
    const amount = planningAmount(req.estimated);
    if (amount == null) continue;
    known = true;
    total += amount;
  }
  return known ? total : Number.POSITIVE_INFINITY;
}

function depsSatisfied(demand: ResourceDemand, scheduled: Set<string>, allIds: Set<string>): boolean {
  return demand.dependsOn.every((id) => scheduled.has(id) || !allIds.has(id));
}

function matchingPools(pools: ResourcePool[], kind: ResourceDemand['requirements'][number]['kind']): ResourcePool[] {
  return pools.filter((pool) => pool.kind === kind);
}

/**
 * Deterministic allocation plan over existing pools/demands.
 * Does not execute work — integrates with Work Engine / board separately.
 * Hard security/approval constraints always beat optimisation preferences.
 */
export function planAllocation(input: PlanInput): AllocationPlan {
  const poolState = input.pools.map((pool) => ({
    ...pool,
    reserved: { ...pool.reserved, value: pool.reserved.value ?? 0 },
    allocated: { ...pool.allocated, value: pool.allocated.value ?? 0 },
  }));
  const activeReservations = input.reservations.filter((item) => item.state === 'reserved' || item.state === 'allocated');
  for (const res of activeReservations) {
    const pool = poolState.find((item) => item.id === res.poolId);
    if (!pool) continue;
    pool.reserved = { ...pool.reserved, value: (pool.reserved.value ?? 0) + res.amount, provenance: 'observed' };
  }

  const demandIds = new Set(input.demands.map((item) => item.id));
  const ordered = sortDemands(input.demands, input.strategy, input.now);
  const scheduled = new Set<string>();
  const decisions: AllocationDecision[] = [];
  const bottlenecks: string[] = [];
  let deferredByFairness = 0;

  for (const demand of ordered) {
    if (demand.requiresApproval && demand.blockedBySecurity?.length) {
      decisions.push({
        demandId: demand.id,
        status: 'denied_security',
        poolAllocations: [],
        reason: `Blocked by security/approval gates: ${demand.blockedBySecurity.join('; ')}. Priority cannot bypass governance.`,
      });
      continue;
    }

    if (!depsSatisfied(demand, scheduled, demandIds)) {
      decisions.push({
        demandId: demand.id,
        status: 'deferred',
        poolAllocations: [],
        reason: `Waiting on dependencies: ${demand.dependsOn.filter((id) => !scheduled.has(id)).join(', ')}.`,
      });
      continue;
    }

    if (
      input.policy.preventStarvation
      && demand.priority === 'critical'
      && input.policy.maxConcurrentCritical != null
      && [...scheduled].filter((id) => input.demands.find((d) => d.id === id)?.priority === 'critical').length
        >= input.policy.maxConcurrentCritical
      && deferredByFairness < 2
    ) {
      // Allow one medium/high to proceed periodically when fairness is on.
      deferredByFairness += 1;
    }

    const allocations: AllocationDecision['poolAllocations'] = [];
    let blockedReason: string | undefined;

    for (const req of demand.requirements) {
      const amount = planningAmount(req.estimated);
      if (amount == null) {
        if (req.required) {
          blockedReason = `Required ${req.kind} estimate is ${req.estimated.provenance} — not treated as zero; cannot allocate.`;
          break;
        }
        continue;
      }
      const candidates = matchingPools(poolState, req.kind);
      if (!candidates.length) {
        if (req.required) {
          blockedReason = `No resource pool for ${req.kind}.`;
          bottlenecks.push(`Missing pool: ${req.kind}`);
          break;
        }
        continue;
      }
      const pool = candidates.find((item) => {
        const avail = availableCapacity(item);
        return avail != null && avail + 1e-9 >= amount;
      });
      if (!pool) {
        if (req.required) {
          blockedReason = `Insufficient ${req.kind}: need ${amount} ${req.estimated.unit}.`;
          bottlenecks.push(`Contention on ${req.kind}`);
          break;
        }
        continue;
      }
      pool.allocated = {
        ...pool.allocated,
        value: (pool.allocated.value ?? 0) + amount,
        provenance: 'estimated',
      };
      allocations.push({ poolId: pool.id, amount, unit: req.estimated.unit });
    }

    if (blockedReason) {
      // Roll back tentative allocations for this demand
      for (const alloc of allocations) {
        const pool = poolState.find((item) => item.id === alloc.poolId);
        if (pool) {
          pool.allocated = {
            ...pool.allocated,
            value: Math.max(0, (pool.allocated.value ?? 0) - alloc.amount),
          };
        }
      }
      const displaced = ordered
        .filter((item) => PRIORITY_RANK[item.priority] < PRIORITY_RANK[demand.priority] && !scheduled.has(item.id))
        .slice(0, 3)
        .map((item) => item.id);
      decisions.push({
        demandId: demand.id,
        status: 'insufficient_resources',
        poolAllocations: [],
        reason: blockedReason,
        opportunityCost: displaced.length
          ? undefined
          : `Scheduling this demand would require freeing ${blockedReason.replace(/^Insufficient /, '')}. Speculative benefit is not priced as precise USD.`,
        displacedDemandIds: displaced.length ? displaced : undefined,
      });
      continue;
    }

    const opportunity = describeOpportunityCost(demand, ordered, scheduled);
    decisions.push({
      demandId: demand.id,
      status: demand.requiresApproval ? 'deferred' : 'scheduled',
      poolAllocations: allocations,
      reason: demand.requiresApproval
        ? 'Resources tentatively feasible; waiting on human approval (cannot auto-bypass).'
        : `Allocated under ${input.strategy} strategy.`,
      ...(opportunity ? { opportunityCost: opportunity.text, displacedDemandIds: opportunity.displaced } : {}),
    });
    if (!demand.requiresApproval) scheduled.add(demand.id);
  }

  // Starvation check: low-priority never scheduled while critical always wins
  if (input.policy.preventStarvation) {
    const lows = input.demands.filter((item) => item.priority === 'low');
    const lowDeferred = lows.filter((item) => decisions.find((d) => d.demandId === item.id)?.status === 'deferred'
      || decisions.find((d) => d.demandId === item.id)?.status === 'insufficient_resources');
    if (lows.length && lowDeferred.length === lows.length && scheduled.size) {
      bottlenecks.push('Fairness risk: all low-priority demand deferred — consider reserving a fairness slot.');
    }
  }

  return {
    id: input.planId,
    strategy: input.strategy,
    generatedAt: input.now,
    decisions,
    bottlenecks: [...new Set(bottlenecks)],
    advisorNotes: buildAdvisorNotes(decisions, input.strategy),
    monetaryPrecisionNote: 'Opportunity costs are qualitative unless estimates are observed USD — speculative benefits are not precise monetary values.',
  };
}

function describeOpportunityCost(
  demand: ResourceDemand,
  all: ResourceDemand[],
  scheduled: Set<string>,
): { text: string; displaced: string[] } | undefined {
  const losers = all.filter((item) =>
    !scheduled.has(item.id)
    && item.id !== demand.id
    && PRIORITY_RANK[item.priority] <= PRIORITY_RANK[demand.priority]
    && item.requirements.some((req) => demand.requirements.some((d) => d.kind === req.kind)));
  if (!losers.length) return undefined;
  const displaced = losers.slice(0, 3).map((item) => item.id);
  return {
    displaced,
    text: `Allocating “${demand.title}” may postpone: ${losers.slice(0, 3).map((item) => item.title).join('; ')}. Do not invent precise USD for speculative upside.`,
  };
}

function buildAdvisorNotes(decisions: AllocationDecision[], strategy: AllocationStrategy): string[] {
  const notes = [
    `Strategy ${strategy}: hard security/approval constraints outrank optimisation.`,
  ];
  const denied = decisions.filter((item) => item.status === 'denied_security');
  if (denied.length) {
    notes.push(`Advisor: ${denied.length} demand(s) denied for governance — do not raise priority to bypass.`);
  }
  const insufficient = decisions.filter((item) => item.status === 'insufficient_resources');
  if (insufficient.length) {
    notes.push(`Advisor: ${insufficient.length} demand(s) lack capacity — prefer reallocation or later slot over uncontrolled retries.`);
  }
  return notes;
}

export function applyPlanReservations(
  plan: AllocationPlan,
  pools: ResourcePool[],
  now: string,
  newReservationId: (index: number) => string,
): { pools: ResourcePool[]; reservations: ResourceReservation[] } {
  const nextPools = pools.map((pool) => ({
    ...pool,
    reserved: { ...pool.reserved },
    allocated: { ...pool.allocated },
  }));
  const reservations: ResourceReservation[] = [];
  let i = 0;
  for (const decision of plan.decisions.filter((item) => item.status === 'scheduled')) {
    for (const alloc of decision.poolAllocations) {
      const pool = nextPools.find((item) => item.id === alloc.poolId);
      if (!pool) continue;
      pool.reserved = {
        ...pool.reserved,
        value: (pool.reserved.value ?? 0) + alloc.amount,
        provenance: 'estimated',
      };
      reservations.push({
        id: newReservationId(++i),
        demandId: decision.demandId,
        poolId: alloc.poolId,
        amount: alloc.amount,
        unit: alloc.unit,
        state: 'reserved',
        createdAt: now,
      });
    }
  }
  return { pools: nextPools, reservations };
}

export function releaseReservationsForDemand(
  reservations: ResourceReservation[],
  pools: ResourcePool[],
  demandId: string,
  now: string,
  reason: 'cancelled' | 'failed' | 'completed',
): { reservations: ResourceReservation[]; pools: ResourcePool[]; diagnosticsNote: string } {
  const nextPools = pools.map((pool) => ({ ...pool, reserved: { ...pool.reserved }, allocated: { ...pool.allocated } }));
  const nextReservations = reservations.map((item) => {
    if (item.demandId !== demandId || item.state === 'released' || item.state === 'consumed') return item;
    const pool = nextPools.find((p) => p.id === item.poolId);
    if (pool) {
      pool.reserved = {
        ...pool.reserved,
        value: Math.max(0, (pool.reserved.value ?? 0) - item.amount),
        provenance: 'observed',
      };
    }
    return {
      ...item,
      state: reason === 'completed' ? 'consumed' as const : 'released' as const,
      releasedAt: now,
      note: reason,
    };
  });
  return {
    reservations: nextReservations,
    pools: nextPools,
    diagnosticsNote: `Resources ${reason === 'completed' ? 'consumed' : 'released'} for demand ${demandId} after ${reason} — avoid uncontrolled retries without a new plan.`,
  };
}
