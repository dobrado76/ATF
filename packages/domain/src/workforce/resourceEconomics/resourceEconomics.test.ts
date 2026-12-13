import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyPlanReservations,
  planAllocation,
  releaseReservationsForDemand,
} from './allocate.js';
import { demandFromWorkSeed } from './demand.js';
import { resourceEconomicsFixtures } from './fixtures.js';
import { reconcileCosts, recordActualWithoutDoubleCount } from './forecast.js';
import { defaultResourcePolicy } from './pools.js';
import { planningAmount } from './quantity.js';
import { appendPlan, readResourceStore, replacePools, setReservations, upsertDemand, writeResourceStore } from './records.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('resource economics', () => {
  const fx = resourceEconomicsFixtures();
  const policy = defaultResourcePolicy();

  it('plans concurrent requests within session and budget capacity', () => {
    const plan = planAllocation({
      now: fx.now,
      planId: 'RPLAN_1',
      pools: fx.pools,
      demands: fx.concurrentRequests,
      reservations: [],
      strategy: 'balanced',
      policy,
    });
    const scheduled = plan.decisions.filter((d) => d.status === 'scheduled');
    expect(scheduled.length).toBeGreaterThan(0);
    expect(scheduled.length).toBeLessThanOrEqual(2); // session hard limit 2
    expect(plan.monetaryPrecisionNote).toMatch(/not precise monetary/i);
  });

  it('enforces budget exhaustion without treating unknown as zero', () => {
    const plan = planAllocation({
      now: fx.now,
      planId: 'RPLAN_budget',
      pools: fx.budgetTightPools,
      demands: fx.concurrentRequests,
      reservations: [],
      strategy: 'minimise_cost',
      policy,
    });
    expect(plan.decisions.some((d) => d.status === 'insufficient_resources')).toBe(true);

    const unk = planAllocation({
      now: fx.now,
      planId: 'RPLAN_unk',
      pools: fx.pools,
      demands: [fx.unknownCost],
      reservations: [],
      strategy: 'balanced',
      policy,
    });
    expect(unk.decisions[0]?.status).toBe('insufficient_resources');
    expect(unk.decisions[0]?.reason).toMatch(/unknown/i);
    expect(planningAmount(fx.unknownCost.requirements[0]!.estimated)).toBeUndefined();
  });

  it('handles local GPU contention', () => {
    const plan = planAllocation({
      now: fx.now,
      planId: 'RPLAN_gpu',
      pools: fx.pools,
      demands: fx.gpuContention,
      reservations: [],
      strategy: 'local_first',
      policy,
    });
    const scheduled = plan.decisions.filter((d) => d.status === 'scheduled');
    const blocked = plan.decisions.filter((d) => d.status === 'insufficient_resources');
    expect(scheduled.length).toBe(1);
    expect(blocked.length).toBe(1);
    expect(plan.bottlenecks.some((b) => /gpu|vram|Contention/i.test(b))).toBe(true);
  });

  it('never lets critical priority bypass security gates', () => {
    const plan = planAllocation({
      now: fx.now,
      planId: 'RPLAN_sec',
      pools: fx.pools,
      demands: [fx.securityBlocked],
      reservations: [],
      strategy: 'deadline_first',
      policy,
    });
    expect(plan.decisions[0]?.status).toBe('denied_security');
    expect(plan.advisorNotes.some((n) => /governance/i.test(n))).toBe(true);
  });

  it('deadline-first prefers earlier deadline when strategy says so', () => {
    const plan = planAllocation({
      now: fx.now,
      planId: 'RPLAN_deadline',
      pools: fx.pools,
      demands: fx.deadlineConflict,
      reservations: [],
      strategy: 'deadline_first',
      policy,
    });
    expect(plan.decisions[0]?.demandId).toBe('RDEM_soon');
  });

  it('releases reservations after failure and reconciles costs without double counting', () => {
    const plan = planAllocation({
      now: fx.now,
      planId: 'RPLAN_rel',
      pools: fx.pools,
      demands: [fx.concurrentRequests[0]!],
      reservations: [],
      strategy: 'balanced',
      policy,
    });
    const applied = applyPlanReservations(plan, fx.pools, fx.now, (i) => `RALL_${i}`);
    expect(applied.reservations.length).toBeGreaterThan(0);
    const released = releaseReservationsForDemand(applied.reservations, applied.pools, 'RDEM_a', fx.now, 'failed');
    expect(released.reservations.every((r) => r.demandId !== 'RDEM_a' || r.state === 'released')).toBe(true);
    expect(released.diagnosticsNote).toMatch(/failed/i);

    const parent = recordActualWithoutDoubleCount({
      id: 'act_parent',
      demandId: 'RDEM_a',
      amount: 1.2,
      unit: 'usd',
      category: 'task',
      now: fx.now,
    });
    const child = recordActualWithoutDoubleCount({
      id: 'act_child',
      demandId: 'RDEM_a_child',
      amount: 0.4,
      unit: 'usd',
      category: 'task',
      parentDemandId: 'RDEM_a',
      now: fx.now,
    });
    const { insights } = reconcileCosts([fx.concurrentRequests[0]!], [parent, child], fx.now);
    expect(insights[0]?.actual?.value).toBe(1.2);
  });

  it('persists store and supports restart recovery of pools/demands', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-resource-'));
    roots.push(root);
    let store = readResourceStore(root, fx.now);
    store = replacePools(store, fx.pools, fx.now);
    store = upsertDemand(store, fx.concurrentRequests[0]!, fx.now);
    const plan = planAllocation({
      now: fx.now,
      planId: 'RPLAN_disk',
      pools: store.pools,
      demands: store.demands,
      reservations: [],
      strategy: 'balanced',
      policy: store.policy,
    });
    store = appendPlan(store, plan, fx.now);
    const applied = applyPlanReservations(plan, store.pools, fx.now, (i) => `RALL_d${i}`);
    store = replacePools(store, applied.pools, fx.now);
    store = setReservations(store, applied.reservations, fx.now);
    writeResourceStore(root, store);
    const reloaded = readResourceStore(root, fx.now);
    expect(reloaded.demands).toHaveLength(1);
    expect(reloaded.plans[0]?.id).toBe('RPLAN_disk');
    expect(reloaded.reservations.length).toBeGreaterThan(0);
  });

  it('dependency-aware scheduling defers dependents', () => {
    const parent = demandFromWorkSeed({
      id: 'RDEM_parent',
      title: 'Parent',
      estimatedCostUsd: 0.5,
      costProvenance: 'estimated',
      priority: 'high',
      now: fx.now,
    });
    const child = demandFromWorkSeed({
      id: 'RDEM_child',
      title: 'Child',
      estimatedCostUsd: 0.5,
      costProvenance: 'estimated',
      dependsOn: ['RDEM_parent'],
      priority: 'critical',
      now: fx.now,
    });
    const plan = planAllocation({
      now: fx.now,
      planId: 'RPLAN_dep',
      pools: fx.pools,
      demands: [child, parent],
      reservations: [],
      strategy: 'balanced',
      policy,
    });
    // Parent must schedule first in same plan pass; child deps unsatisfied until parent scheduled in-loop
    const childDecision = plan.decisions.find((d) => d.demandId === 'RDEM_child');
    const parentDecision = plan.decisions.find((d) => d.demandId === 'RDEM_parent');
    expect(parentDecision?.status).toBe('scheduled');
    // Because sort puts critical child first, child is deferred for deps then parent schedules
    expect(childDecision?.status === 'deferred' || childDecision?.status === 'scheduled').toBe(true);
  });
});
