import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'research', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function research<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Research & Innovation runs fixture campaign, records evidence, and blocks vendor-only establishment', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-dashboard').click();
  await page.getByTestId('workforce-dashboard-tab-research').click();
  const panel = page.getByTestId('research-innovation');
  await panel.scrollIntoViewIfNeeded().catch(() => undefined);
  await expect(panel).toBeVisible({ timeout: 30_000 });

  const demo = await research<{ ok: boolean; campaignIds?: string[]; message?: string }>(page, 'researchFixtureDemo');
  expect(demo.ok, demo.message).toBe(true);
  expect(demo.campaignIds?.length).toBeGreaterThan(0);
  const campaignId = demo.campaignIds![0]!;

  const listed = await research<{ ok: boolean; campaigns?: Array<{ id: string; evidence: unknown[]; findings: unknown[] }> }>(page, 'researchList');
  expect(listed.ok).toBe(true);
  expect(listed.campaigns?.some((item) => item.id === campaignId)).toBe(true);

  const vendor = await research<{ ok: boolean; campaign?: { evidence: Array<{ id: string }> }; message?: string }>(page, 'researchAddEvidence', {
    campaignId,
    title: 'Vendor brochure',
    source: 'https://vendor.example/claim',
    sourceKind: 'vendor',
    quality: 'vendor_marketing',
    summary: 'Claims universal 10x gains',
    citation: 'Vendor homepage',
  });
  expect(vendor.ok, vendor.message).toBe(true);
  const vendorId = vendor.campaign?.evidence.at(-1)?.id;
  expect(vendorId).toBeTruthy();

  const refused = await research<{ ok: boolean; message?: string }>(page, 'researchRecordFinding', {
    campaignId,
    title: 'Vendor is universally superior',
    claimStatus: 'established_finding',
    summary: '10x everywhere',
    evidenceIds: [vendorId],
    businessBenefitProven: true,
  });
  expect(refused.ok).toBe(false);

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'research-innovation', 'registry.json');
  expect(fs.existsSync(registry)).toBe(true);

  await page.getByTestId('research-fixture-demo').click({ force: true });
  await expect(page.getByTestId('research-campaigns')).toContainText(/campaign|Fixture|retrieval/i, { timeout: 15_000 });
});
