import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'hatt', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function hatt<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Executive inbox policy, quiet critical exception, and silence≠approval', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-work').click();
  await page.getByTestId('workforce-work-tab-inbox').click();
  const panel = page.getByTestId('executive-inbox');
  await panel.scrollIntoViewIfNeeded().catch(() => undefined);
  await expect(panel).toBeVisible({ timeout: 30_000 });

  const policy = await hatt<{ ok: boolean; message?: string }>(page, 'humanAttentionSetPolicy', {
    quietPeriods: [{ startHhMm: '00:00', endHhMm: '23:59', label: 'test quiet' }],
    digestMode: 'session',
    attentionBudgetPerSession: 3,
    groupLowRiskApprovals: true,
    suppressDuplicateAlerts: true,
    allowSimilarAutoApprove: false,
  });
  expect(policy.ok, policy.message).toBe(true);

  const rebuilt = await hatt<{
    ok: boolean;
    store?: { policy: { silenceIsNotApproval: true; mandatoryApprovalsImmutable: true }; cards: unknown[] };
    message?: string;
  }>(page, 'humanAttentionRebuild');
  expect(rebuilt.ok, rebuilt.message).toBe(true);
  expect(rebuilt.store?.policy.silenceIsNotApproval).toBe(true);
  expect(rebuilt.store?.policy.mandatoryApprovalsImmutable).toBe(true);

  const feedback = await hatt<{ ok: boolean; message?: string }>(page, 'humanAttentionFeedback', {
    kind: 'ignored_urgent',
    note: 'Must not train unimportant',
  });
  expect(feedback.ok, feedback.message).toBe(true);
  expect(feedback.message).toMatch(/not used to mark/i);

  const grouped = await hatt<{ ok: boolean; message?: string }>(page, 'humanAttentionGroup', {});
  // May fail if fewer than two low-risk scopes — acceptable
  if (grouped.ok) {
    expect(grouped.message).toMatch(/explicit decision/i);
  } else {
    expect(grouped.message).toMatch(/group|low-risk|disabled/i);
  }

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'human-attention', 'registry.json');
  expect(fs.existsSync(registry)).toBe(true);

  await page.getByTestId('executive-rebuild').click({ force: true });
  await expect(page.getByTestId('exec-requires-decision')).toBeVisible({ timeout: 15_000 });
});
