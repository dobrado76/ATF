import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';
import { openWorkspace, seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'context-intel', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('Context Intelligence: integrity check, deterministic ZIP compiler, operational memory & knowledge gaps', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;

  // Prepare a small Context Seed directory inside the temp library.
  const seedDir = path.join(ctx.paths.libraryRoot, 'seeds', 'intel-demo');
  fs.mkdirSync(path.join(seedDir, '02_Research'), { recursive: true });
  fs.writeFileSync(path.join(seedDir, 'MANIFEST.yaml'), 'package: Intel-Demo\nversion: "1.0"\n');
  fs.writeFileSync(
    path.join(seedDir, '02_Research', 'Spec.md'),
    '---\ntitle: Spec\nauthority: published_research\n---\n# Integrity Spec\n\nKnowledge integrity prevents stale citations.\n',
  );

  await page.evaluate(() => {
    window.location.hash = '#/settings';
  });
  await expect(page.getByTestId('context-seeds-panel')).toBeVisible();

  await page.getByTestId('context-seed-id').fill('intel-demo');
  await page.getByTestId('context-seed-title').fill('Intel Demo Seed');
  await page.getByTestId('context-seed-type').selectOption('library_dir');
  await page.getByTestId('context-seed-path').fill('seeds/intel-demo');
  await page.getByTestId('context-seed-save').click();
  await page.getByTestId('context-seed-rebuild-intel-demo').click();
  await expect(page.getByTestId('context-seed-list')).toContainText(/2 docs/);

  // Run Knowledge Integrity check from Settings -> Context Seeds.
  await page.getByTestId('context-seed-integrity-btn').click();
  await expect(page.getByTestId('context-seed-integrity-summary')).toBeVisible();

  // Preview and compile a deterministic ZIP Context Seed.
  const compiledOut = path.join(ctx.paths.libraryRoot, 'exports', 'compiled-intel.zip');
  await page.getByTestId('compiler-profile').selectOption('scoped');
  await page.getByTestId('compiler-format').selectOption('zip');
  await page.getByTestId('compiler-output-path').fill(compiledOut);
  await page.getByTestId('compiler-preview-btn').click();
  await expect(page.getByTestId('compiler-preview-text')).toContainText(/Preview:/);
  await page.getByTestId('compiler-build-btn').click();
  await page.waitForTimeout(300);
  expect(fs.existsSync(compiledOut)).toBe(true);

  // Switch to Workforce -> Test & Autonomy -> Organisational Awareness and run integrity + record memory.
  await openWorkspace(page);
  await seedCosToEngineerOrg(page);
  await page.getByTestId('workforce-tab-dashboard').click();
  await page.getByTestId('workforce-dashboard-tab-dashboard').click();
  await page.getByTestId('dashboard-subtab-awareness').click();
  await expect(page.getByTestId('awareness-integrity-btn')).toBeVisible();
  await page.getByTestId('awareness-integrity-btn').click();
  await expect(page.getByTestId('awareness-record-memory-btn')).toBeVisible();
  await expect(page.getByTestId('awareness-memory-empty')).toBeVisible();
});
