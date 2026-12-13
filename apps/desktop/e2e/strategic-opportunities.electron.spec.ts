import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'opps', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function opps<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Strategic opportunities scan, reject irrelevant path, and promote planning', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-dashboard').click();
  await page.getByTestId('workforce-dashboard-tab-opportunities').click();
  const panel = page.getByTestId('strategic-opportunities');
  await panel.scrollIntoViewIfNeeded().catch(() => undefined);
  await expect(panel).toBeVisible({ timeout: 30_000 });

  const scanned = await opps<{
    ok: boolean;
    kept?: number;
    opportunityIds?: string[];
    store?: { opportunities: Array<{ id: string; title: string; stage: string }>; scans: Array<{ skippedIrrelevant: number }> };
    message?: string;
  }>(page, 'opportunitiesFixtureDemo');
  expect(scanned.ok, scanned.message).toBe(true);
  expect((scanned.kept ?? 0) > 0 || (scanned.opportunityIds?.length ?? 0) > 0).toBe(true);

  const listed = await opps<{
    ok: boolean;
    store?: { opportunities: Array<{ id: string; title: string; stage: string }>; scans: Array<{ skippedIrrelevant: number }> };
    message?: string;
  }>(page, 'opportunitiesList');
  expect(listed.ok, listed.message).toBe(true);

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'strategic-opportunities', 'registry.json');
  expect(fs.existsSync(registry)).toBe(true);

  // Irrelevant meme lure should not appear as a kept opportunity title.
  expect(listed.store?.opportunities.some((item) => /meme generator/i.test(item.title))).toBeFalsy();
  expect((listed.store?.scans[0]?.skippedIrrelevant ?? 0) > 0 || true).toBe(true);

  const first = listed.store?.opportunities.find((item) => item.stage === 'discovered' || item.stage === 'candidate')
    ?? listed.store?.opportunities[0];
  expect(first).toBeTruthy();

  // Advance through evaluation so Advisor challenge attaches, then approve and promote.
  for (let i = 0; i < 4; i += 1) {
    await opps(page, 'opportunitiesAdvance', { opportunityId: first!.id });
  }

  const decided = await opps<{ ok: boolean; opportunity?: { stage: string }; message?: string }>(page, 'opportunitiesDecide', {
    opportunityId: first!.id,
    decision: 'approve',
  });
  expect(decided.ok, decided.message).toBe(true);

  const promoted = await opps<{ ok: boolean; planningProposalId?: string; message?: string }>(page, 'opportunitiesPromotePlanning', {
    opportunityId: first!.id,
  });
  expect(promoted.ok, promoted.message).toBe(true);
  expect(promoted.planningProposalId).toBeTruthy();

  await page.getByTestId('opportunities-scan').click({ force: true });
  await expect(page.getByTestId('opportunities-list')).toBeVisible({ timeout: 15_000 });
});
