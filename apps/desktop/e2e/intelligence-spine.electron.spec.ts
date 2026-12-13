import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'spine', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function spine<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Unified intelligence spine overview, executive routing, and fixture lifecycle demo', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-work').click();
  await page.getByTestId('workforce-work-tab-overview').click();
  await expect(page.getByTestId('unified-operations')).toBeVisible({ timeout: 30_000 });

  const overview = await spine<{
    ok: boolean;
    overview?: {
      needsAttention: unknown[];
      performance: { note: string };
      unsupported: string[];
    };
    message?: string;
  }>(page, 'intelligenceOverview');
  expect(overview.ok, overview.message).toBe(true);
  expect(overview.overview?.performance.note).toMatch(/not a single opaque/i);
  expect(overview.overview?.unsupported.some((line) => /self-modification/i.test(line))).toBe(true);

  const executive = await spine<{
    ok: boolean;
    route?: { intent: string; suggestedPolicy: string };
    previewMarkdown?: string;
    message?: string;
  }>(page, 'intelligenceExecutive', {
    request: 'Find the most valuable thing we should work on next.',
  });
  expect(executive.ok, executive.message).toBe(true);
  expect(executive.route?.intent).toBe('next_valuable_work');
  expect(executive.route?.suggestedPolicy).toBe('plan_only');
  expect(executive.previewMarkdown || executive.message).toBeTruthy();

  const scanned = await spine<{ ok: boolean; scan?: { created: number }; message?: string }>(page, 'intelligenceScan');
  expect(scanned.ok, scanned.message).toBe(true);

  const demo = await spine<{
    ok: boolean;
    trail?: { status: string; links: Array<{ stage: string }> };
    message?: string;
  }>(page, 'intelligenceFixtureDemo');
  expect(demo.ok, demo.message).toBe(true);
  expect(demo.trail?.status).toBe('closed');
  const stages = new Set(demo.trail?.links.map((link) => link.stage) ?? []);
  for (const required of [
    'attention',
    'investigation',
    'proposal',
    'work_specification',
    'approval',
    'capability_resolution',
    'execution',
    'verification',
    'delivery',
    'organisational_learning',
  ]) {
    expect(stages.has(required), `missing ${required}`).toBe(true);
  }

  const learning = await spine<{ ok: boolean; ingested?: number; message?: string }>(page, 'intelligenceRecordLearning');
  expect(learning.ok, learning.message).toBe(true);

  const trailsFile = path.join(ctx.paths.libraryRoot, 'workforce', 'intelligence-spine', 'trails.json');
  expect(fs.existsSync(trailsFile)).toBe(true);

  await page.getByTestId('unified-executive-request').fill('Identify useful features MCC is currently missing.');
  await page.getByTestId('unified-executive-run').click({ force: true });
  await expect(page.getByTestId('unified-executive-notes')).toBeVisible({ timeout: 15_000 });
});
