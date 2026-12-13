import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { referenceTwinFixture } from './baseline.js';
import { compareScenarioRuns } from './compare.js';
import { proposeScenarioFromQuestion } from './nlScenario.js';
import { approveScenarioForAction, materialiseRecommendationRequest } from './promote.js';
import {
  appendRun,
  emptyScenarioStore,
  readScenarioStore,
  upsertScenario,
  upsertTwin,
  writeScenarioStore,
} from './records.js';
import {
  applyScenarioDeltas,
  scheduleTwin,
  simulateScenario,
} from './simulate.js';
import {
  STRATEGIC_RUN_SCHEMA,
  STRATEGIC_SCENARIO_SCHEMA,
  type StrategicScenario,
} from './types.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const NOW = '2026-11-14T16:00:00.000Z';

function draftScenario(overrides: Partial<StrategicScenario> & Pick<StrategicScenario, 'id' | 'twinId' | 'deltas'>): StrategicScenario {
  return {
    schema: STRATEGIC_SCENARIO_SCHEMA,
    schemaVersion: 1,
    title: overrides.title ?? 'Test scenario',
    question: overrides.question ?? 'What if we change capacity?',
    requiredAssumptions: overrides.requiredAssumptions ?? [],
    status: overrides.status ?? 'draft',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe('strategic scenarios — reference scheduling', () => {
  it('computes critical path A1→A2→B1 and parallel C1 slack on the reference twin', () => {
    const twin = referenceTwinFixture(NOW);
    const { schedule, metrics } = scheduleTwin(twin);

    // A1(8) → A2(16) → B1(24) on emp-1 = 48h makespan for that chain.
    // C1(40) on emp-2 finishes at 40h, so critical path is A1→A2→B1.
    expect(metrics.makespanHours).toBe(48);
    expect(metrics.criticalPath).toEqual(['A1', 'A2', 'B1']);
    expect(schedule.find((row) => row.itemId === 'C1')?.onCriticalPath).toBe(false);
    expect(schedule.find((row) => row.itemId === 'C1')!.slackHours).toBeGreaterThan(0);
    expect(metrics.totalCostUsd).toBe(2900);
    expect(metrics.budgetRemainingUsd).toBe(7100);
    expect(metrics.resourceConflicts).toEqual([]);
  });

  it('propagates dependency removal and capacity deltas deterministically', () => {
    const twin = referenceTwinFixture(NOW);
    const removed = applyScenarioDeltas(twin, [{
      kind: 'remove_dependency',
      targetId: 'B1',
      fromId: 'A2',
      note: 'Unblock B1 from A2.',
    }]);
    const { metrics: free } = scheduleTwin(removed);
    // Assignee load still serialises A1→A2→B1 on emp-1, so makespan stays 48 until reassignment.
    expect(free.makespanHours).toBe(48);

    const parallelised = applyScenarioDeltas(removed, [
      { kind: 'change_assignee', targetId: 'B1', employeeId: 'emp-2' },
      { kind: 'reallocate_effort', targetId: 'C1', amount: 0, note: 'Park parallel work so emp-2 can take the unblocked path.' },
    ]);
    const { metrics: parallel } = scheduleTwin(parallelised);
    // A1+A2 on emp-1 = 24h; B1(24) on emp-2 from t=0 → makespan 24.
    expect(parallel.makespanHours).toBe(24);
    expect(parallel.criticalPath).toEqual(expect.arrayContaining(['A1', 'A2']));
    expect(parallel.criticalPath).toContain('B1');
  });

  it('flags resource overload when available hours are cut', () => {
    const twin = referenceTwinFixture(NOW);
    const constrained = applyScenarioDeltas(twin, [{
      kind: 'add_capacity',
      employeeId: 'emp-1',
      amount: -60,
      note: 'Reduce available window.',
    }]);
    // available was 80; after −60 → 20; load is 48 → overload 28.
    const { metrics } = scheduleTwin(constrained);
    expect(metrics.resourceConflicts.some((row) => row.employeeId === 'emp-1' && row.overloadHours === 28)).toBe(true);
  });

  it('keeps simulation isolated from the stored twin fingerprint', () => {
    const twin = referenceTwinFixture(NOW);
    const scenario = draftScenario({
      id: 'SCEN_ref',
      twinId: twin.id,
      deltas: [{ kind: 'accelerate_item', targetId: 'B1', amount: 8 }],
    });
    const run = simulateScenario({ twin, scenario, runId: 'SRUN_ref', now: NOW });
    expect(run.schema).toBe(STRATEGIC_RUN_SCHEMA);
    expect(run.metrics.makespanHours).toBe(40); // 8+16+16
    expect(twin.items.find((item) => item.id === 'B1')!.effortHours.value).toBe(24);
    expect(run.reproducible).toBe(true);
    expect(run.uncertainty.modelLimitations.some((line) => /not a forecast/i.test(line))).toBe(true);
    expect(run.recommendations.every((rec) => rec.requiresApproval === true)).toBe(true);
  });

  it('compares baseline vs scenario and marks critical-path fragility', () => {
    const twin = referenceTwinFixture(NOW);
    const baselineScenario = draftScenario({
      id: 'SCEN_base',
      twinId: twin.id,
      deltas: [],
      question: 'Baseline',
      title: 'Baseline',
    });
    const altScenario = draftScenario({
      id: 'SCEN_alt',
      twinId: twin.id,
      question: 'Concentrate on foundation path',
      deltas: [
        { kind: 'postpone_initiative', targetId: 'C1', amount: 80 },
        { kind: 'accelerate_item', targetId: 'B1', amount: 4 },
      ],
    });
    const baseline = simulateScenario({ twin, scenario: baselineScenario, runId: 'SRUN_b', now: NOW });
    const alt = simulateScenario({ twin, scenario: altScenario, runId: 'SRUN_a', now: NOW });
    const comparison = compareScenarioRuns(baseline, alt);
    expect(comparison.makespanDeltaHours).toBe(alt.metrics.makespanHours - baseline.metrics.makespanHours);
    expect(comparison.robustConclusions.length + comparison.fragileConclusions.length).toBeGreaterThan(0);
  });

  it('proposes NL scenarios without fabricating twin items', () => {
    const twin = referenceTwinFixture(NOW);
    const proposed = proposeScenarioFromQuestion({
      id: 'SCEN_nl',
      twin,
      question: 'What would happen if we concentrated development effort on the foundation path for the next three months?',
      now: NOW,
    });
    expect(proposed.deltas.length).toBeGreaterThan(0);
    for (const delta of proposed.deltas) {
      if (delta.targetId) expect(twin.items.some((item) => item.id === delta.targetId)).toBe(true);
      if (delta.employeeId) expect(twin.employees.some((emp) => emp.employeeId === delta.employeeId)).toBe(true);
    }
    expect(proposed.requiredAssumptions.length).toBeGreaterThan(0);
  });

  it('requires approval to materialise recommendations and never mutates the store twin', () => {
    const twin = referenceTwinFixture(NOW);
    const scenario = draftScenario({
      id: 'SCEN_promo',
      twinId: twin.id,
      status: 'reviewed',
      deltas: [{ kind: 'add_capacity', employeeId: 'emp-1', amount: 40 }],
    });
    const run = simulateScenario({ twin, scenario, runId: 'SRUN_promo', now: NOW });
    const blocked = materialiseRecommendationRequest({
      scenario,
      run,
      recommendationId: 'missing',
    });
    expect(blocked.ok).toBe(false);

    const approved = approveScenarioForAction(scenario, NOW);
    expect(approved.status).toBe('approved_for_action');
    const materialised = materialiseRecommendationRequest({
      scenario: approved,
      run,
      recommendationId: run.recommendations[0]!.id,
    });
    expect(materialised.ok).toBe(true);
    if (materialised.ok) {
      expect(materialised.notes.some((line) => /unchanged/i.test(line))).toBe(true);
    }
  });

  it('persists twins/scenarios/runs under workforce/strategic-scenarios without touching other dirs', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-scen-'));
    roots.push(root);
    const twin = referenceTwinFixture(NOW, 'STWIN_persist');
    let store = emptyScenarioStore(NOW);
    store = upsertTwin(store, twin, NOW);
    const scenario = draftScenario({ id: 'SCEN_persist', twinId: twin.id, deltas: [] });
    store = upsertScenario(store, scenario, NOW);
    const run = simulateScenario({ twin, scenario, runId: 'SRUN_persist', now: NOW });
    store = appendRun(store, run, NOW);
    writeScenarioStore(root, store);

    const reloaded = readScenarioStore(root, NOW);
    expect(reloaded.twins).toHaveLength(1);
    expect(reloaded.scenarios).toHaveLength(1);
    expect(reloaded.runs).toHaveLength(1);
    expect(fs.existsSync(path.join(root, 'workforce', 'strategic-scenarios', 'registry.json'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'workforce', 'tasks'))).toBe(false);
  });

  it('reproduces identical metrics for the same twin and deltas', () => {
    const twin = referenceTwinFixture(NOW);
    const scenario = draftScenario({
      id: 'SCEN_rep',
      twinId: twin.id,
      deltas: [{ kind: 'cut_budget', amount: 500 }],
    });
    const a = simulateScenario({ twin, scenario, runId: 'SRUN_a', now: NOW });
    const b = simulateScenario({ twin, scenario, runId: 'SRUN_b', now: NOW });
    expect(a.metrics).toEqual(b.metrics);
    expect(a.workingTwinFingerprint).toBe(b.workingTwinFingerprint);
    expect(a.schedule).toEqual(b.schedule);
  });
});
