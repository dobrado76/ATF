import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'cexp', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function causal<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Causal fixture demo analyses outcomes without overstating causation', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-dashboard').click();
  await page.getByTestId('workforce-dashboard-tab-experiments').click();
  const panel = page.getByTestId('causal-experiments');
  await panel.scrollIntoViewIfNeeded().catch(() => undefined);
  await expect(panel).toBeVisible({ timeout: 30_000 });

  const demo = await causal<{
    ok: boolean;
    experiment?: {
      results?: { causalClaim: string; observationalOnly: boolean; conclusive: boolean };
      advisor?: { doesNotReplaceStatistics: true };
      decision?: string;
    };
    message?: string;
  }>(page, 'causalFixtureDemo');
  expect(demo.ok, demo.message).toBe(true);
  expect(demo.experiment?.results).toBeTruthy();
  expect(demo.experiment?.advisor?.doesNotReplaceStatistics).toBe(true);

  const created = await causal<{ ok: boolean; experiment?: { id: string; status: string }; message?: string }>(page, 'causalCreate', {
    title: 'E2E observational check',
    hypothesis: 'Something correlated',
    intervention: 'Ship UI polish',
    kind: 'product',
    method: 'observational_analysis',
  });
  expect(created.ok, created.message).toBe(true);

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'causal-experimentation', 'registry.json');
  expect(fs.existsSync(registry)).toBe(true);

  await page.getByTestId('causal-fixture').click({ force: true });
  await expect(page.getByTestId('causal-list')).toBeVisible({ timeout: 15_000 });
});
