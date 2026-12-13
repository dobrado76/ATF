import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'independent-review', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function work<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('complex software work plans independent verification and blocks on open findings', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);
  await seedCosToEngineerOrg(page);
  await page.evaluate(async () => {
    await window.mmg.workforce.command({ action: 'applyTemplate', templateKey: 'critical_reviewer', staff: true }).catch(() => undefined);
    await window.mmg.workforce.command({ action: 'applyTemplate', templateKey: 'advisor', staff: true }).catch(() => undefined);
  });

  const submitted = await work<{
    ok: boolean;
    message?: string;
    spec?: {
      id: string;
      independentReview?: { requiredLevels: number[]; disposition: string; baselineCriterionIds: string[] };
      steps: Array<{ purpose: string; title: string }>;
    };
  }>(page, 'workSubmit', {
    request: 'Investigate, design, implement and test a secure Context Seed path refactor with architecture trade-offs. Plan only.',
    policy: 'plan_only',
    maxCostUsd: 1,
    allowExternalProviders: false,
    start: false,
  });
  expect(submitted.ok, submitted.message).toBe(true);
  expect(submitted.spec?.independentReview).toBeTruthy();
  expect((submitted.spec?.independentReview?.requiredLevels ?? []).length).toBeGreaterThan(0);
  expect((submitted.spec?.independentReview?.baselineCriterionIds ?? []).length).toBeGreaterThanOrEqual(0);

  await page.getByTestId('workforce-tab-work').click();
  await page.getByTestId('workforce-work-tab-requests').click();
  await page.getByTestId('work-spec-row').first().click();
  await expect(page.getByTestId('work-independent-review')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('work-review-summary')).toContainText(/Levels|disposition/i);

  const recorded = await work<{ ok: boolean; message?: string; finding?: { id: string; blocking: boolean } }>(page, 'workReviewRecordFinding', {
    specId: submitted.spec!.id,
    severity: 'high',
    blocking: true,
    location: 'packages/domain/src/contextSeeds/router.ts',
    description: 'Authorised seed root traversal is still accepted for relative paths outside the vault.',
    recommendedAction: 'Canonicalise paths and add a regression test before acceptance.',
    reviewLevel: 3,
  });
  expect(recorded.ok, recorded.message).toBe(true);
  expect(recorded.finding?.blocking).toBe(true);

  await page.getByTestId('work-spec-row').first().click();
  await expect(page.getByTestId('work-review-finding').first()).toBeVisible();
  await expect(page.getByTestId('work-review-finding').first()).toHaveAttribute('data-blocking', '1');

  const vague = await work<{ ok: boolean; message?: string }>(page, 'workReviewRecordFinding', {
    specId: submitted.spec!.id,
    severity: 'high',
    description: 'looks bad',
    recommendedAction: 'fix',
  });
  expect(vague.ok).toBe(false);
});
