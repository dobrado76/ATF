import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'model-intelligence', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('AI page Model Intelligence panel saves routing policy, routes deterministic tool & evaluates without paid inference', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;

  await page.evaluate(() => {
    window.location.hash = '#/ai';
  });
  await expect(page.getByTestId('model-intelligence-panel')).toBeVisible();

  await page.getByTestId('mi-tab-policies').click();
  await page.getByTestId('mi-policy-preference').selectOption('local_first');
  await page.getByTestId('mi-policy-save').click();

  // Deterministic tool shortcut for hash verification ($0 AI inference).
  await page.getByTestId('mi-route-title').fill('Compare hash sha256 for build artifact');
  await page.getByTestId('mi-route-preview-btn').click();
  await expect(page.getByTestId('mi-route-preview-output')).toContainText('deterministic_tool');

  await page.getByTestId('mi-tab-history').click();
  await expect(page.getByTestId('mi-view-history')).toContainText('Compare hash sha256 for build artifact');

  // Verify Evaluation & Catalog tabs render cleanly without live network calls.
  await page.getByTestId('mi-tab-evaluation').click();
  await expect(page.getByTestId('mi-eval-deterministic')).toBeVisible();
  await page.getByTestId('mi-tab-compare').click();
  await expect(page.getByTestId('mi-view-compare')).toBeVisible();

  expect(fs.existsSync(path.join(ctx.paths.libraryRoot, 'workforce', 'model-intelligence.json'))).toBe(true);
});
