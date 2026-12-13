import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';
import {
  openWorkspace,
  seedCosToEngineerOrg,
  selectEmployeeByTitle,
  workforceCommandRaw,
} from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'workforce-failures', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('a rejected UI action shows a warning in the status region (C11)', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;
  await openWorkspace(page);
  await seedCosToEngineerOrg(page);
  await selectEmployeeByTitle(page, 'Software Engineer');

  // Expand composer actions if the embedded more menu is collapsed.
  const more = page.getByRole('button', { name: /more|actions/i });
  if (await more.count()) {
    try { await more.first().click({ timeout: 1000 }); } catch { /* optional */ }
  }

  await page.getByLabel(/Ask Software Engineer|Message/i).fill('Stop a session that is not running.');
  await page.getByRole('button', { name: 'Intervene now', exact: true }).click();
  await expect(page.getByRole('status')).toContainText(/Nothing is executing/i);
});

test('removing the library yields an error without crashing the window (C12)', async () => {
  test.setTimeout(60_000);
  const page = ctx.page;
  await openWorkspace(page);
  const libraryRoot = ctx.paths.libraryRoot;
  expect(fs.existsSync(libraryRoot)).toBe(true);

  // Let initial workspace snapshot/watcher file writes settle before removing the directory on Windows.
  await page.waitForTimeout(350);
  fs.rmSync(libraryRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  expect(fs.existsSync(libraryRoot)).toBe(false);

  const result = await workforceCommandRaw(page, { action: 'createUnit', title: 'Should fail' });
  expect(result.ok).toBe(false);
  expect(result.message.length).toBeGreaterThan(0);

  await expect(page.getByTestId('workforce-page')).toBeVisible();
  await expect(page.getByTestId('workforce-tab-workspace')).toBeEnabled();
});
