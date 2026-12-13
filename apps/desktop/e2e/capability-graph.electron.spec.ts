import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg, workforceCommand } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'capability-graph', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function graph<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Capability Explorer shows inventory, readiness and remediation for a real request', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);
  await seedCosToEngineerOrg(page);
  await page.getByTestId('workforce-tab-institution').click();
  await page.getByTestId('workforce-institution-tab-capabilities').click();
  await expect(page.getByTestId('capability-explorer')).toBeVisible();

  await page.getByTestId('capability-refresh').click();
  await expect(page.getByTestId('capability-inventory').locator('[data-testid="capability-item"]').first()).toBeVisible({ timeout: 15_000 });

  const code = page.locator('[data-testid="capability-item"][data-id="code_editing"]');
  await expect(code).toBeVisible();
  await code.click();
  await expect(page.getByTestId('capability-detail')).toHaveAttribute('data-id', 'code_editing');
  await expect(page.getByTestId('capability-reasons').locator('li').first()).toBeVisible();

  await page.getByTestId('capability-probe-request').fill('Implement and test a git worktree helper. Do not deploy.');
  await page.getByTestId('capability-assess').click();
  await expect(page.getByTestId('capability-plan')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('capability-plan')).toContainText(/ready|not ready/i);

  const inventory = await graph<{ ok: boolean; graph: { inventory: Array<{ capabilityId: string; status: string }> } }>(page, 'capabilityGraphInventory');
  expect(inventory.ok).toBe(true);
  expect(inventory.graph.inventory.some((item) => item.capabilityId === 'code_editing')).toBe(true);

  // Verification status remains unverified until a Health Check passes — chips alone are not proof.
  const codeStatus = inventory.graph.inventory.find((item) => item.capabilityId === 'code_editing')?.status;
  expect(codeStatus === 'available_verified' || codeStatus === 'available_unverified' || codeStatus === 'missing' || codeStatus === 'partially_compatible').toBe(true);
});

test('a Work Specification carries capability requirements that the explorer can assess', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);
  await workforceCommand(page, { action: 'applyTemplate', templateKey: 'software_engineer', staff: true }).catch(() => undefined);

  const submitted = await page.evaluate(async () => window.mmg.workforce.workSubmit({
    request: 'Implement and test a tiny helper function. Plan only.',
    policy: 'plan_only',
    maxCostUsd: 0.25,
    allowExternalProviders: false,
  })) as { ok: boolean; message?: string; spec?: { id: string; capabilityRequirements?: unknown[] } };
  expect(submitted.ok, submitted.message).toBe(true);
  expect((submitted.spec?.capabilityRequirements ?? []).length).toBeGreaterThan(0);

  await page.getByTestId('workforce-tab-institution').click();
  await page.getByTestId('workforce-institution-tab-capabilities').click();
  await page.getByTestId('capability-work-spec').fill(submitted.spec!.id);
  await page.getByTestId('capability-assess').click();
  await expect(page.getByTestId('capability-plan')).toBeVisible({ timeout: 15_000 });

  const ready = await graph<{ ok: boolean; plan: { explanation: string[] } }>(page, 'capabilityGraphReadiness', { workSpecId: submitted.spec!.id });
  expect(ready.ok).toBe(true);
  expect(ready.plan.explanation.length).toBeGreaterThan(0);
});
