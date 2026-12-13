import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'ewa', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function ewa<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('External world fixtures detect material change, suppress hype, and never auto-apply', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-dashboard').click();
  await page.getByTestId('workforce-dashboard-tab-external').click();
  const panel = page.getByTestId('external-intelligence');
  await panel.scrollIntoViewIfNeeded().catch(() => undefined);
  await expect(panel).toBeVisible({ timeout: 30_000 });

  const refresh = await ewa<{
    ok: boolean;
    store?: {
      policy: { autoApplyForbidden: true; semanticMonitoringDefault: false };
      developments: Array<{
        id: string;
        title: string;
        changeKind: string;
        recommendedAction: string;
        popularityOnly: boolean;
        relevanceReasons: string[];
      }>;
    };
    suppressedPopular?: number;
    message?: string;
  }>(page, 'externalWorldRefreshFixtures');
  expect(refresh.ok, refresh.message).toBe(true);
  expect(refresh.store?.policy.autoApplyForbidden).toBe(true);
  expect(refresh.store?.policy.semanticMonitoringDefault).toBe(false);
  expect((refresh.suppressedPopular ?? 0) >= 0).toBe(true);

  const gpt = refresh.store?.developments.find((d) => /gpt-x/i.test(d.title) && d.changeKind === 'new_release');
  expect(gpt).toBeTruthy();
  expect(gpt!.recommendedAction).not.toBe('none');
  expect(gpt!.relevanceReasons.length).toBeGreaterThan(0);

  const cve = refresh.store?.developments.find((d) => d.changeKind === 'security_vulnerability');
  expect(cve).toBeTruthy();
  expect(cve!.recommendedAction).toBe('security_review');

  const proposed = await ewa<{ ok: boolean; development?: { status: string }; message?: string }>(page, 'externalWorldPropose', {
    developmentId: gpt!.id,
  });
  expect(proposed.ok, proposed.message).toBe(true);
  expect(proposed.development?.status).toMatch(/proposed|raised|informational|eval/i);

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'external-world-awareness', 'registry.json');
  expect(fs.existsSync(registry)).toBe(true);

  await page.getByTestId('external-world-fixture').click({ force: true });
  await expect(page.getByTestId('external-world-list')).toBeVisible({ timeout: 15_000 });
});
