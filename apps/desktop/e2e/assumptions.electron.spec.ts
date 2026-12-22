import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg, workforceCommand } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'assumptions', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function assumptions<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Assumptions registry records, dedupes, contradicts, and links dependent work', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);
  await seedCosToEngineerOrg(page);

  const submitted = await page.evaluate(async () => window.mmg.workforce.workSubmit({
    request: 'Implement idempotent payment API retries using the payment SDK. Plan only.',
    policy: 'plan_only',
    maxCostUsd: 0.25,
    allowExternalProviders: false,
    start: false,
  })) as { ok: boolean; message?: string; spec?: { id: string; assumptionIds?: string[] } };
  expect(submitted.ok, submitted.message).toBe(true);
  expect((submitted.spec?.assumptionIds ?? []).length).toBeGreaterThan(0);

  await page.getByTestId('workforce-tab-institution').click();
  await page.getByTestId('workforce-institution-tab-assumptions').click();
  await expect(page.getByTestId('assumption-registry')).toBeVisible();

  const created = await assumptions<{ ok: boolean; assumption: { id: string }; created: boolean; message?: string }>(page, 'assumptionsCreate', {
    statement: 'The payment API supports idempotent retries for this release.',
    origin: 'inferred',
    impactIfIncorrect: 'critical',
    subjects: [{ kind: 'work_spec', id: submitted.spec!.id }],
    dependents: [{ kind: 'work_spec', id: submitted.spec!.id }],
  });
  expect(created.ok, created.message).toBe(true);

  const dup = await assumptions<{ ok: boolean; created: boolean; assumption: { id: string } }>(page, 'assumptionsCreate', {
    statement: 'The payment API supports idempotent retries for this release.',
    origin: 'source',
    subjects: [{ kind: 'decision', id: 'dec-pay' }],
  });
  expect(dup.ok).toBe(true);
  expect(dup.created).toBe(false);
  expect(dup.assumption.id).toBe(created.assumption.id);

  await page.getByTestId('assumption-filter-critical').click();
  await expect(page.getByTestId('assumption-list').locator('[data-testid="assumption-item"]').first()).toBeVisible({ timeout: 15_000 });

  const contradicted = await assumptions<{
    ok: boolean;
    assumption: { status: string };
    impact?: { attentionSuggested: boolean; recommendedActions: string[] };
    message?: string;
  }>(page, 'assumptionsEvidence', {
    assumptionId: created.assumption.id,
    evidence: {
      kind: 'quote',
      ref: 'docs/api.md#retries',
      note: 'Vendor docs say retries are not idempotent.',
      polarity: 'contradicting',
      at: new Date().toISOString(),
    },
  });
  expect(contradicted.ok, contradicted.message).toBe(true);
  expect(contradicted.assumption.status).toBe('contradicted');
  expect(contradicted.impact?.attentionSuggested).toBe(true);
  expect(contradicted.impact?.recommendedActions.some((line) => /not silently rewrite/i.test(line))).toBe(true);

  await page.getByTestId('assumption-filter-contradicted').click();
  const row = page.locator(`[data-testid="assumption-item"][data-id="${created.assumption.id}"]`);
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.getByTestId('assumption-detail')).toHaveAttribute('data-id', created.assumption.id);
  await expect(page.getByTestId('assumption-dependents')).toContainText(submitted.spec!.id);
  await expect(page.getByTestId('assumption-impact')).toContainText(/dependent|review/i);

  const brief = await assumptions<{ ok: boolean; context: string }>(page, 'assumptionsAdvisorBrief', { decisionHasOptions: true });
  expect(brief.ok).toBe(true);
  expect(brief.context).toMatch(/Assumptions & uncertainty|contradicted/i);
  expect(brief.context).not.toMatch(/probability\s*=|p\s*=\s*0\./i);

  const registryPath = path.join(ctx.paths.libraryRoot, 'workforce', 'assumptions', 'registry.json');
  expect(fs.existsSync(registryPath)).toBe(true);
  const stored = JSON.parse(fs.readFileSync(registryPath, 'utf8')) as { assumptions: Array<{ id: string; status: string }> };
  expect(stored.assumptions.some((item) => item.id === created.assumption.id && item.status === 'contradicted')).toBe(true);

  await workforceCommand(page, {
    action: 'recordDecision',
    problem: 'Choose payment retry strategy',
    options: ['Idempotent retries', 'No retries'],
    recommendation: 'Idempotent retries',
    uncertainties: ['Whether the payment API still supports idempotent retries under load'],
  });
  const listed = await assumptions<{ ok: boolean; assumptions: Array<{ statement: string }> }>(page, 'assumptionsList', { includeClosed: true });
  expect(listed.assumptions.some((item) => /idempotent|payment api|retries/i.test(item.statement))).toBe(true);
});

test('Work Specification shows critical assumptions strip', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);

  const submitted = await page.evaluate(async () => window.mmg.workforce.workSubmit({
    request: 'Implement a git helper that assumes the GitHub Copilot CLI remains installed on build agents. Plan only.',
    policy: 'plan_only',
    maxCostUsd: 0.25,
    allowExternalProviders: false,
    start: false,
  })) as { ok: boolean; message?: string; spec?: { id: string; assumptionIds?: string[] } };
  expect(submitted.ok, submitted.message).toBe(true);
  expect((submitted.spec?.assumptionIds ?? []).length).toBeGreaterThan(0);

  const linked = await assumptions<{ ok: boolean; assumptions: Array<{ id: string }> }>(page, 'assumptionsForWork', submitted.spec!.id);
  expect(linked.ok).toBe(true);
  expect(linked.assumptions.length).toBeGreaterThan(0);

  await page.getByTestId('workforce-tab-work').click();
  await page.getByTestId('workforce-work-tab-requests').click();
  const row = page.getByTestId('work-spec-row').filter({ hasText: /GitHub Copilot CLI|git helper|build agents/i }).first();
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.click();
  await expect(page.getByTestId('work-assumptions')).toBeVisible({ timeout: 15_000 });
});
