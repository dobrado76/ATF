import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'context-seeds', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('Settings → Context Seeds configures, indexes, queries, expands, and benchmarks a library Context Seed', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;

  // Create a portable Context Seed directory inside the temp library.
  const seedDir = path.join(ctx.paths.libraryRoot, 'seeds', 'demo');
  fs.mkdirSync(path.join(seedDir, '02_Research'), { recursive: true });
  fs.writeFileSync(path.join(seedDir, 'MANIFEST.yaml'), 'package: E2E-Seed\nversion: "1.0"\n');
  fs.writeFileSync(
    path.join(seedDir, '02_Research', 'TR-002.md'),
    '---\ntitle: TR-002\nauthority: published_research\n---\n# Process Sovereignty\n\nProcess Sovereignty keeps agency decisions bounded and inspectable.\n',
  );

  await page.evaluate(() => {
    window.location.hash = '#/settings';
  });
  await expect(page.getByTestId('context-seeds-panel')).toBeVisible();

  await page.getByTestId('context-seed-id').fill('demo-seed');
  await page.getByTestId('context-seed-title').fill('Demo Context Seed');
  await page.getByTestId('context-seed-type').selectOption('library_dir');
  await page.getByTestId('context-seed-path').fill('seeds/demo');
  await page.getByTestId('context-seed-save').click();

  await expect(page.getByTestId('context-seed-list')).toContainText('Demo Context Seed');
  await page.getByTestId('context-seed-rebuild-demo-seed').click();
  await expect(page.getByTestId('context-seed-list')).toContainText(/2 docs/);

  await page.getByTestId('context-seed-query').fill('What is Process Sovereignty?');
  await page.getByTestId('context-seed-search-btn').click();
  await expect(page.getByTestId('context-seed-results')).toContainText('supported');
  await expect(page.getByTestId('context-seed-results')).toContainText('Process Sovereignty keeps agency decisions bounded');

  await page.getByTestId('context-seed-results').getByRole('button', { name: 'Expand' }).first().click();
  await expect(page.getByTestId('context-seed-results')).toContainText('Linked evidence records:');

  // Run built-in retrieval benchmark on the indexed seed.
  await page.getByTestId('context-seed-list').getByRole('button', { name: 'Benchmark' }).first().click();
  await expect(page.getByTestId('context-seeds-panel')).toContainText(/Benchmark \(\d+ cases\):/);

  // Verify config persisted in <library>/context-seeds.json and index under .generated/context-seeds/.
  expect(fs.existsSync(path.join(ctx.paths.libraryRoot, 'context-seeds.json'))).toBe(true);
  expect(fs.existsSync(path.join(ctx.paths.libraryRoot, '.generated', 'context-seeds', 'demo-seed', 'index.json'))).toBe(true);

  // Navigate to Wiki, initialize the vault, and file a Context Seed grasp proposal.
  await page.evaluate(() => {
    window.location.hash = '#/wiki';
  });
  await page.getByRole('button', { name: 'Initialize vault' }).click();
  await expect(page.getByRole('button', { name: 'Add a source' })).toBeEnabled();
  await page.getByRole('button', { name: 'Add a source' }).click();
  await page.getByTestId('wiki-ingest-context-seeds').click();
  await page.getByRole('button', { name: 'Review' }).click();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Context Seed — Demo Context Seed').first()).toBeVisible();
  expect(fs.existsSync(path.join(ctx.paths.libraryRoot, 'knowledge-vault', 'research', 'Context-Seed-demo-seed.md'))).toBe(true);
});
