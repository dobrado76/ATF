import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareScenarioVariants } from './compare.js';
import { runDeterministic, runMonteCarlo, runParameterSweep, runSensitivity } from './execute.js';
import { runFinancialProjection } from './models/engines.js';
import {
  addScenarioVariant,
  createScenarioProject,
  appendRun,
} from './projects.js';
import { readScenarioLabStore } from './records.js';
import type { ParameterValue } from './types.js';

function financialParams(overrides: Record<string, number> = {}): ParameterValue[] {
  const base: Record<string, number> = {
    starting_cash: 100000,
    monthly_revenue: 25000,
    monthly_cost: 18000,
    growth_pct: 0,
    months: 2,
    fail_below_cash: 0,
    ...overrides,
  };
  return Object.entries(base).map(([parameterId, value]) => ({
    parameterId,
    value,
    provenance: 'user_assumption' as const,
    unit: parameterId.includes('pct') ? '%/month' : parameterId === 'months' ? 'month' : 'USD',
  }));
}

describe('scenarioLaboratory', () => {
  it('matches reference financial arithmetic', () => {
    const result = runFinancialProjection(financialParams());
    expect(result.errors).toEqual([]);
    expect(result.metrics.find((m) => m.id === 'ending_cash')?.value).toBe(114000);
    expect(result.metrics.find((m) => m.id === 'total_net')?.value).toBe(14000);
  });

  it('persists projects and reproduces deterministic runs', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scenlab-'));
    const created = createScenarioProject(root, {
      libraryId: 'lib',
      modelId: 'financial-projection',
      title: 'Cash test',
      now: '2026-04-01T10:00:00.000Z',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const variant = created.project.variants[0]!;
    const a = runDeterministic({
      projectId: created.project.id,
      variant: { ...variant, parameters: financialParams() },
      modelId: 'financial-projection',
      seed: 7,
      now: '2026-04-01T10:01:00.000Z',
    });
    const b = runDeterministic({
      projectId: created.project.id,
      variant: { ...variant, parameters: financialParams() },
      modelId: 'financial-projection',
      seed: 7,
      now: '2026-04-01T10:02:00.000Z',
    });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.run.metrics).toEqual(b.run.metrics);
    appendRun(root, created.project.id, a.run, a.run.ranAt);
    expect(readScenarioLabStore(root).projects[0]?.runs).toHaveLength(1);
  });

  it('refuses Monte Carlo without distributions', () => {
    const variant = {
      id: 'v1',
      label: 'Baseline',
      kind: 'baseline' as const,
      differsFromBaseline: [],
      parameters: financialParams(),
    };
    const refused = runMonteCarlo({
      projectId: 'p',
      variant,
      modelId: 'financial-projection',
      config: { seed: 1, monteCarloSamples: 50, maxSamples: 2000 },
    });
    expect(refused.ok).toBe(false);
  });

  it('runs Monte Carlo when distributions are declared', () => {
    const params = financialParams().map((p) =>
      p.parameterId === 'monthly_revenue'
        ? { ...p, distribution: { kind: 'uniform' as const, min: 20000, max: 30000 }, provenance: 'uncertain' as const }
        : p,
    );
    const result = runMonteCarlo({
      projectId: 'p',
      variant: {
        id: 'v1',
        label: 'Baseline',
        kind: 'baseline',
        differsFromBaseline: [],
        parameters: params,
      },
      modelId: 'financial-projection',
      config: { seed: 99, monteCarloSamples: 80, maxSamples: 2000 },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.run.monteCarlo?.length).toBeGreaterThan(0);
    const again = runMonteCarlo({
      projectId: 'p',
      variant: {
        id: 'v1',
        label: 'Baseline',
        kind: 'baseline',
        differsFromBaseline: [],
        parameters: params,
      },
      modelId: 'financial-projection',
      config: { seed: 99, monteCarloSamples: 80, maxSamples: 2000 },
    });
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.run.metrics).toEqual(result.run.metrics);
  });

  it('sweeps and ranks sensitivity by swing', () => {
    const variant = {
      id: 'v1',
      label: 'Baseline',
      kind: 'baseline' as const,
      differsFromBaseline: [],
      parameters: financialParams({ months: 6 }),
    };
    const sweep = runParameterSweep({
      projectId: 'p',
      variant,
      modelId: 'financial-projection',
      parameterId: 'growth_pct',
      values: [0, 2, 4],
    });
    expect(sweep.ok).toBe(true);
    if (!sweep.ok) return;
    expect(sweep.run.sweep).toHaveLength(3);

    const sens = runSensitivity({ projectId: 'p', variant, modelId: 'financial-projection', pct: 20 });
    expect(sens.ok).toBe(true);
    if (!sens.ok) return;
    expect(sens.run.sensitivity?.length).toBeGreaterThan(2);
    const swings = sens.run.sensitivity!.map((s) => s.swing);
    expect(swings).toEqual([...swings].sort((a, b) => b - a));
  });

  it('compares variants without a composite score', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scenlab-'));
    const created = createScenarioProject(root, { libraryId: 'lib', modelId: 'production-capacity' });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const optimistic = addScenarioVariant(root, created.project.id, {
      label: 'Optimistic OT',
      kind: 'optimistic',
      parameterOverrides: [{ parameterId: 'overtime_factor', value: 1.5 }],
    });
    expect(optimistic.ok).toBe(true);
    if (!optimistic.ok) return;
    for (const variant of optimistic.project.variants) {
      const run = runDeterministic({
        projectId: optimistic.project.id,
        variant,
        modelId: 'production-capacity',
      });
      expect(run.ok).toBe(true);
      if (!run.ok) continue;
      appendRun(root, optimistic.project.id, run.run);
    }
    const project = readScenarioLabStore(root).projects[0]!;
    const comparison = compareScenarioVariants(project);
    expect(comparison.compositeScore).toBeNull();
    expect(comparison.rows.length).toBe(2);
    expect(optimistic.project.variants[1]?.differsFromBaseline).toContain('overtime_factor');
  });

  it('rejects unit mismatches', () => {
    const bad = financialParams().map((p) =>
      p.parameterId === 'starting_cash' ? { ...p, unit: 'EUR' } : p,
    );
    const result = runDeterministic({
      projectId: 'p',
      variant: {
        id: 'v',
        label: 'Bad',
        kind: 'baseline',
        differsFromBaseline: [],
        parameters: bad,
      },
      modelId: 'financial-projection',
    });
    expect(result.ok).toBe(false);
  });
});
