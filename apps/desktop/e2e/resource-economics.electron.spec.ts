import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'resource', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function resource<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Resource economics overview, strategy, and plan diagnostics', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-dashboard').click();
  await page.getByTestId('workforce-dashboard-tab-resources').click();
  const panel = page.getByTestId('resource-economics');
  await panel.scrollIntoViewIfNeeded().catch(() => undefined);
  await expect(panel).toBeVisible({ timeout: 30_000 });

  const overview = await resource<{
    ok: boolean;
    store?: { pools: unknown[]; policy: { securityGatesImmutable: true } };
    availability?: Array<{ available?: number }>;
    message?: string;
  }>(page, 'resourceOverview');
  expect(overview.ok, overview.message).toBe(true);
  expect(overview.store?.pools.length).toBeGreaterThan(0);
  expect(overview.store?.policy.securityGatesImmutable).toBe(true);

  const strategy = await resource<{ ok: boolean }>(page, 'resourceSetStrategy', { strategy: 'deadline_first' });
  expect(strategy.ok).toBe(true);

  // Sync may yield zero demands on a fresh fixture — planning should say so cleanly.
  const synced = await resource<{ ok: boolean; message?: string }>(page, 'resourceSyncDemands');
  expect(synced.ok, synced.message).toBe(true);

  const planned = await resource<{ ok: boolean; message?: string; plan?: { monetaryPrecisionNote: string } }>(page, 'resourcePlan', {
    strategy: 'balanced',
  });
  // Either a plan runs or we get a clear "no demands" refusal — both are acceptable on empty work.
  if (planned.ok) {
    expect(planned.plan?.monetaryPrecisionNote).toMatch(/not precise monetary/i);
  } else {
    expect(planned.message).toMatch(/demand/i);
  }

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'resource-economics', 'registry.json');
  // Overview/strategy should have created the store
  await resource(page, 'resourceOverview');
  expect(fs.existsSync(registry)).toBe(true);

  await expect(page.getByTestId('resource-availability')).toBeVisible();
});
