import { test, expect } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';
import { openWorkspace, seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'workforce-dashboard', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('Test & Autonomy dashboard runs a simulated preset, shows readiness, proposals, and awareness', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;
  await openWorkspace(page);
  await seedCosToEngineerOrg(page);

  await page.getByTestId('workforce-tab-dashboard').click();
  await page.getByTestId('workforce-dashboard-tab-dashboard').click();
  await expect(page.getByTestId('workforce-dashboard')).toBeVisible();
  await expect(page.getByTestId('dashboard-summary-line')).toContainText(/Active employees:/);

  // Run Full Workforce Health Check preset ($0 simulated) and inspect result.
  await page.getByTestId('preset-run-full_health_check').click();
  await expect(page.getByTestId('dashboard-run-inspector')).toBeVisible();
  await expect(page.getByTestId('dashboard-run-inspector')).toContainText(/passed/i);

  // Switch across all 4 principal views.
  await page.getByTestId('dashboard-subtab-readiness').click();
  await expect(page.getByTestId('dashboard-view-readiness')).toContainText(/Chief of Staff/i);

  await page.getByTestId('dashboard-subtab-awareness').click();
  await expect(page.getByTestId('dashboard-view-awareness')).toBeVisible();
  await page.getByRole('button', { name: 'Run CoS review' }).click();

  await page.getByTestId('dashboard-subtab-proposals').click();
  await expect(page.getByTestId('dashboard-view-proposals')).toBeVisible();
  await page.getByTestId('product-evolution-discover').click();

  // Planning and Improvement are section tabs under Test & Autonomy.
  await page.getByTestId('workforce-dashboard-tab-planning').click();
  await expect(page.getByTestId('workforce-planning-review')).toBeVisible();
  await page.getByTestId('workforce-planning-run-full').click();
  await page.getByTestId('workforce-dashboard-tab-improvement').click();
  await expect(page.getByTestId('workforce-improvement-review')).toBeVisible();
});
