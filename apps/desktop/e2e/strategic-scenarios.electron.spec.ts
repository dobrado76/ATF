import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'scen', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function scen<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Strategic scenarios capture twin, simulate what-if, and preview Work Spec without mutating live tasks', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-dashboard').click();
  await page.getByTestId('workforce-dashboard-tab-scenarios').click();
  await expect(page.getByTestId('strategic-scenarios')).toBeVisible({ timeout: 30_000 });

  const captured = await scen<{ ok: boolean; twinId?: string; message?: string }>(page, 'strategicScenariosCaptureTwin', {
    mode: 'reference',
  });
  expect(captured.ok, captured.message).toBe(true);
  expect(captured.twinId).toBeTruthy();

  const proposed = await scen<{
    ok: boolean;
    scenarioId?: string;
    scenario?: { deltas: unknown[]; requiredAssumptions: unknown[] };
    message?: string;
  }>(page, 'strategicScenariosPropose', {
    twinId: captured.twinId,
    question: 'What would happen if we concentrated development effort on the foundation path for the next three months?',
  });
  expect(proposed.ok, proposed.message).toBe(true);
  expect(proposed.scenarioId).toBeTruthy();
  expect((proposed.scenario?.deltas.length ?? 0)).toBeGreaterThan(0);
  expect((proposed.scenario?.requiredAssumptions.length ?? 0)).toBeGreaterThan(0);

  const simulated = await scen<{
    ok: boolean;
    run?: {
      id: string;
      metrics: { makespanHours: number; criticalPath: string[] };
      recommendations: Array<{ id: string }>;
      reproducible: boolean;
    };
    comparison?: { makespanDeltaHours: number };
    message?: string;
  }>(page, 'strategicScenariosSimulate', {
    scenarioId: proposed.scenarioId,
    compareBaseline: true,
  });
  expect(simulated.ok, simulated.message).toBe(true);
  expect(simulated.run?.reproducible).toBe(true);
  expect(simulated.run?.metrics.makespanHours).toBeGreaterThan(0);
  expect(simulated.run?.metrics.criticalPath.length).toBeGreaterThan(0);
  expect(simulated.comparison).toBeTruthy();

  const refused = await scen<{ ok: boolean }>(page, 'strategicScenariosPromote', {
    scenarioId: proposed.scenarioId,
    runId: simulated.run!.id,
    recommendationId: simulated.run!.recommendations[0]!.id,
  });
  expect(refused.ok).toBe(false);

  const approved = await scen<{ ok: boolean; message?: string }>(page, 'strategicScenariosSetStatus', {
    scenarioId: proposed.scenarioId,
    status: 'approved_for_action',
  });
  expect(approved.ok, approved.message).toBe(true);

  const promoted = await scen<{
    ok: boolean;
    previewMarkdown?: string;
    notes?: string[];
    message?: string;
  }>(page, 'strategicScenariosPromote', {
    scenarioId: proposed.scenarioId,
    runId: simulated.run!.id,
    recommendationId: simulated.run!.recommendations[0]!.id,
  });
  expect(promoted.ok, promoted.message).toBe(true);
  expect(promoted.previewMarkdown || promoted.message).toBeTruthy();
  expect(promoted.notes?.some((line) => /unchanged/i.test(line))).toBe(true);

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'strategic-scenarios', 'registry.json');
  expect(fs.existsSync(registry)).toBe(true);
  const store = JSON.parse(fs.readFileSync(registry, 'utf8')) as {
    twins: unknown[];
    scenarios: unknown[];
    runs: unknown[];
  };
  expect(store.twins.length).toBeGreaterThan(0);
  expect(store.scenarios.length).toBeGreaterThan(0);
  expect(store.runs.length).toBeGreaterThan(0);

  // Live workforce tasks file (if present) must not be rewritten by simulation.
  const orgPath = path.join(ctx.paths.libraryRoot, 'workforce', 'organization.json');
  const before = fs.existsSync(orgPath) ? fs.readFileSync(orgPath, 'utf8') : '';
  await scen(page, 'strategicScenariosSimulate', { scenarioId: proposed.scenarioId });
  const after = fs.existsSync(orgPath) ? fs.readFileSync(orgPath, 'utf8') : '';
  expect(after).toBe(before);

  await page.getByTestId('strategic-scenarios').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('strategic-twin')).toBeVisible();
  await expect(page.getByTestId('strategic-metrics')).toContainText(/Makespan/i);
  await expect(page.getByTestId('strategic-critical-path')).toBeVisible();
  await page.getByTestId('strategic-question').fill('What if we add capacity on Engineer A?');
  await page.getByTestId('strategic-propose-btn').click({ force: true });
  await expect(page.getByTestId('strategic-deltas')).toBeVisible({ timeout: 15_000 });
});
