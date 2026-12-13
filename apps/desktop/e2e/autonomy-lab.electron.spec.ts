import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'alab', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function alab<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Autonomy Lab acceptance demo plans, recovers, improves and reports without claiming 30 real days', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-dashboard').click();
  await page.getByTestId('workforce-dashboard-tab-lab').click();
  const panel = page.getByTestId('autonomy-lab');
  await panel.scrollIntoViewIfNeeded().catch(() => undefined);
  await expect(panel).toBeVisible({ timeout: 30_000 });

  const demo = await alab<{
    ok: boolean;
    campaign?: {
      mode: string;
      status: string;
      productionWritesForbidden: boolean;
      productSelfDev?: { verified: boolean };
    };
    store?: {
      policy: { silentSimToLiveForbidden: true; claimDurationOnlyIfElapsed: true };
      reports: Array<{ claimedRealWorldDays: number; verifiedDeliverables: string[] }>;
    };
    message?: string;
  }>(page, 'autonomyLabAcceptanceDemo');
  expect(demo.ok, demo.message).toBe(true);
  expect(demo.campaign?.mode).toBe('deterministic_simulation');
  expect(demo.campaign?.status).toBe('completed');
  expect(demo.campaign?.productionWritesForbidden).toBe(true);
  expect(demo.campaign?.productSelfDev?.verified).toBe(true);
  expect(demo.store?.policy.silentSimToLiveForbidden).toBe(true);
  expect(demo.store?.reports[0]?.claimedRealWorldDays).toBe(0);
  expect((demo.store?.reports[0]?.verifiedDeliverables.length ?? 0)).toBeGreaterThan(0);

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'autonomy-lab', 'registry.json');
  expect(fs.existsSync(registry)).toBe(true);

  await page.getByTestId('autonomy-lab-acceptance').click({ force: true });
  await expect(page.getByTestId('autonomy-lab-report')).toBeVisible({ timeout: 15_000 });
});
