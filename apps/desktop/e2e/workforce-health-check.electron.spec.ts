import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';
import { openOrganization, openWorkspace, seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'workforce-health', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('simulated Health Check runs and writes a library report', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;
  await openWorkspace(page);
  await seedCosToEngineerOrg(page);
  await openOrganization(page);

  await expect(page.getByTestId('workforce-health-check')).toBeVisible();
  await page.getByTestId('workforce-health-run-simulated').click();
  await expect(page.getByTestId('workforce-health-results')).toBeVisible();
  await expect(page.getByTestId('workforce-health-results')).toContainText(/passed/i);

  const runsDir = path.join(ctx.paths.libraryRoot, 'workforce', 'capability-runs');
  expect(fs.existsSync(runsDir)).toBe(true);
  const files = fs.readdirSync(runsDir).filter((file) => file.endsWith('.json'));
  expect(files.length).toBeGreaterThan(0);
  const run = JSON.parse(fs.readFileSync(path.join(runsDir, files[0]!), 'utf8')) as { mode: string; passed: number };
  expect(run.mode).toBe('simulated');
  expect(run.passed).toBeGreaterThan(0);
});
