import { generateEntityId } from '@mmg/schemas';
import {
  appendPlan,
  applyPlanReservations,
  availableCapacity,
  demandFromWorkSeed,
  formatPlanSummary,
  formatResourceBrief,
  listWorkSpecifications,
  planAllocation,
  readResourceStore,
  reconcileCosts,
  recordActualWithoutDoubleCount,
  releaseReservationsForDemand,
  replacePools,
  setReservations,
  syncPoolsFromWorkforceBudget,
  upsertDemand,
  writeResourceStore,
  type AllocationStrategy,
  type ResourceDemand,
  type ResourceEconomicsStore,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { workforceService } from './workforceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: 'RSRC' | 'RBUD' | 'RALL' | 'RQUO' | 'RDEM' | 'RPLAN'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function load(now = new Date().toISOString()): { root: string; store: ResourceEconomicsStore } | { error: string } {
  const root = openRoot();
  if (!root) return { error: 'Open a library first.' };
  let store = readResourceStore(root, now);
  const snap = workforceService.snapshot();
  if (snap.ok) {
    const desk = snap.desk as { snapshot: { policies: Array<{ monthlyLimit?: number }> } };
    const monthly = desk.snapshot.policies.find((p) => p.monthlyLimit != null)?.monthlyLimit;
    store = replacePools(store, syncPoolsFromWorkforceBudget(store.pools, monthly), now);
  }
  return { root, store };
}

function persist(root: string, store: ResourceEconomicsStore): void {
  writeResourceStore(root, store);
}

export const resourceEconomicsService = {
  overview(): Result<{
    store: ResourceEconomicsStore;
    brief: string;
    availability: Array<{ poolId: string; title: string; available?: number; unit: string }>;
    message: string;
  }> {
    const now = new Date().toISOString();
    const loaded = load(now);
    if ('error' in loaded) return { ok: false, message: loaded.error };
    persist(loaded.root, { ...loaded.store, updatedAt: now });
    const availability = loaded.store.pools.map((pool) => ({
      poolId: pool.id,
      title: pool.title,
      available: availableCapacity(pool),
      unit: pool.unit,
    }));
    return {
      ok: true,
      store: loaded.store,
      brief: formatResourceBrief(loaded.store),
      availability,
      message: `${loaded.store.demands.length} demand(s), ${loaded.store.plans.length} plan(s).`,
    };
  },

  syncDemandsFromWork(): Result<{ demands: ResourceDemand[]; message: string }> {
    const now = new Date().toISOString();
    const loaded = load(now);
    if ('error' in loaded) return { ok: false, message: loaded.error };
    const specs = listWorkSpecifications(loaded.root)
      .filter((spec) => !['delivered', 'cancelled', 'failed'].includes(spec.state))
      .slice(0, 40);

    let store = loaded.store;
    const demands: ResourceDemand[] = [];
    for (const spec of specs) {
      const estimated = spec.steps.reduce((sum, step) => sum + (step.estimatedCostUsd ?? 0), 0);
      const hasEstimate = spec.steps.some((step) => step.estimatedCostUsd != null);
      const pendingApproval = (spec.approvals ?? []).some((a) => a.state === 'pending');
      const demand = demandFromWorkSeed({
        id: newId('RDEM'),
        title: spec.title,
        workSpecId: spec.id,
        ...(hasEstimate
          ? { estimatedCostUsd: estimated, costProvenance: 'estimated' as const }
          : { costProvenance: 'unknown' as const }),
        priority: /critical|urgent/i.test(spec.title) ? 'critical' : 'medium',
        requiresApproval: pendingApproval,
        ...(pendingApproval ? { blockedBySecurity: ['work_engine:pending_approval'] } : {}),
        expectedOutcome: spec.request.slice(0, 160) || 'Work Spec outcome',
        now,
      });
      const stable: ResourceDemand = { ...demand, id: `RDEM_${spec.id}` };
      demands.push(stable);
      store = upsertDemand(store, stable, now);
    }
    persist(loaded.root, store);
    return {
      ok: true,
      demands,
      message: `Synced ${demands.length} open Work Spec demand(s). Unknown costs stay unknown.`,
    };
  },

  plan(input: { strategy?: AllocationStrategy } = {}): Result<{
    plan: ReturnType<typeof planAllocation>;
    summary: string;
    message: string;
  }> {
    const now = new Date().toISOString();
    const loaded = load(now);
    if ('error' in loaded) return { ok: false, message: loaded.error };
    if (!loaded.store.demands.length) {
      return { ok: false, message: 'No demands yet. Sync from Work Specs or add demands first.' };
    }
    const strategy = input.strategy ?? loaded.store.policy.strategy;
    const plan = planAllocation({
      now,
      planId: newId('RPLAN'),
      pools: loaded.store.pools,
      demands: loaded.store.demands,
      reservations: loaded.store.reservations,
      strategy,
      policy: { ...loaded.store.policy, strategy },
    });
    let store = appendPlan(loaded.store, plan, now);
    store = {
      ...store,
      policy: { ...store.policy, strategy },
      diagnostics: [
        ...plan.bottlenecks.map((title, index) => ({
          id: `diag_${plan.id}_${index}`,
          severity: 'warning' as const,
          title,
          detail: title,
          actionable: 'Reallocate, raise capacity with approval, or defer — do not uncontrolled-retry.',
          at: now,
        })),
        ...store.diagnostics,
      ].slice(0, 50),
    };
    persist(loaded.root, store);
    return {
      ok: true,
      plan,
      summary: formatPlanSummary(plan),
      message: `Plan ${plan.id}: ${plan.decisions.filter((d) => d.status === 'scheduled').length} scheduled. ${plan.monetaryPrecisionNote}`,
    };
  },

  applyLatestPlan(): Result<{ reservations: number; message: string }> {
    const now = new Date().toISOString();
    const loaded = load(now);
    if ('error' in loaded) return { ok: false, message: loaded.error };
    const plan = loaded.store.plans[0];
    if (!plan) return { ok: false, message: 'No plan to apply. Run plan first.' };
    const applied = applyPlanReservations(plan, loaded.store.pools, now, (i) => newId('RALL') + `_${i}`);
    let store = replacePools(loaded.store, applied.pools, now);
    store = setReservations(store, [...applied.reservations, ...store.reservations], now);
    persist(loaded.root, store);
    return {
      ok: true,
      reservations: applied.reservations.length,
      message: `Reserved ${applied.reservations.length} allocation(s). Execution still goes through Work Engine / board — not a second scheduler.`,
    };
  },

  releaseDemand(input: { demandId: string; reason: 'cancelled' | 'failed' | 'completed' }): Result<{ message: string }> {
    const now = new Date().toISOString();
    const loaded = load(now);
    if ('error' in loaded) return { ok: false, message: loaded.error };
    const released = releaseReservationsForDemand(
      loaded.store.reservations,
      loaded.store.pools,
      input.demandId,
      now,
      input.reason,
    );
    let store = replacePools(loaded.store, released.pools, now);
    store = setReservations(store, released.reservations, now);
    store = {
      ...store,
      diagnostics: [{
        id: newId('RQUO'),
        severity: (input.reason === 'failed' ? 'warning' : 'info') as 'warning' | 'info',
        title: `Resources ${input.reason} for ${input.demandId}`,
        detail: released.diagnosticsNote,
        actionable: input.reason === 'failed'
          ? 'Diagnose failure before re-planning; do not uncontrolled-retry.'
          : 'Capacity returned to pools.',
        relatedDemandIds: [input.demandId],
        at: now,
      }, ...store.diagnostics].slice(0, 50),
      updatedAt: now,
    };
    persist(loaded.root, store);
    return { ok: true, message: released.diagnosticsNote };
  },

  recordActual(input: {
    demandId: string;
    amount: number;
    workSpecId?: string;
    category?: 'task' | 'project' | 'employee_model' | 'retry' | 'verification' | 'local';
    parentDemandId?: string;
  }): Result<{ message: string }> {
    const now = new Date().toISOString();
    const loaded = load(now);
    if ('error' in loaded) return { ok: false, message: loaded.error };
    if (input.amount < 0) return { ok: false, message: 'Actual cost cannot be negative.' };
    const actual = recordActualWithoutDoubleCount({
      id: newId('RALL'),
      demandId: input.demandId,
      ...(input.workSpecId ? { workSpecId: input.workSpecId } : {}),
      amount: input.amount,
      unit: 'usd',
      category: input.category ?? 'task',
      ...(input.parentDemandId ? { parentDemandId: input.parentDemandId } : {}),
      now,
    });
    const { insights, diagnostics } = reconcileCosts(loaded.store.demands, [...loaded.store.actuals, actual], now);
    const store: ResourceEconomicsStore = {
      ...loaded.store,
      actuals: [actual, ...loaded.store.actuals].slice(0, 200),
      diagnostics: [...diagnostics, ...loaded.store.diagnostics].slice(0, 50),
      updatedAt: now,
    };
    // Attach latest insight note onto diagnostics for UI
    for (const insight of insights.filter((item) => item.demandId === input.demandId)) {
      store.diagnostics.unshift({
        id: `insight_${input.demandId}_${now}`,
        severity: 'info',
        title: `Forecast: ${input.demandId}`,
        detail: insight.varianceNote,
        actionable: insight.improveEstimateHint ?? 'Use verified history for next plan.',
        relatedDemandIds: [input.demandId],
        at: now,
      });
    }
    persist(loaded.root, store);
    return { ok: true, message: `Recorded actual $${input.amount}. ${insights[0]?.varianceNote ?? ''}`.trim() };
  },

  setStrategy(strategy: AllocationStrategy): Result<{ message: string }> {
    const now = new Date().toISOString();
    const loaded = load(now);
    if ('error' in loaded) return { ok: false, message: loaded.error };
    persist(loaded.root, {
      ...loaded.store,
      policy: { ...loaded.store.policy, strategy, securityGatesImmutable: true },
      updatedAt: now,
    });
    return { ok: true, message: `Strategy set to ${strategy}. Hard security gates remain immutable.` };
  },

  brief(): Result<{ context: string; message: string }> {
    const overview = this.overview();
    if (!overview.ok) return overview;
    return { ok: true, context: overview.brief, message: overview.message };
  },
};
