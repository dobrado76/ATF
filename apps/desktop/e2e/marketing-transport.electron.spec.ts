import { test, expect, type Page } from '@playwright/test';
import { useMcc } from './harness/launch.js';
import { firstCampaign } from './sampleLibrary';

let campaignId = '';
let page: Page;

const mcc = useMcc({
  prefix: 'marketing-transport',
  fixture: 'sample',
  prepare: (root) => {
    campaignId = firstCampaign(root).id;
  },
});

test.beforeAll(() => {
  page = mcc.page;
});

test('connects, publishes, reconciles, measures, and cancels through the mock transport', async () => {
  await page.evaluate(() => {
    window.location.hash = '#/settings/integrations';
  });
  await page.getByLabel('Buffer API key').fill('e2e-only-key');
  await page.getByRole('button', { name: 'Verify & connect', exact: true }).click();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Refresh destinations', exact: true }).click();
  const linkedInAccount = page.getByLabel('Buffer account for LinkedIn');
  await expect(linkedInAccount).toBeVisible();
  await linkedInAccount.selectOption('e2e-linkedin-channel');
  await page.locator('.journal-remix-setup-row').filter({ has: linkedInAccount }).getByRole('button', { name: 'Use account', exact: true }).click();
  await expect(page.getByText('Using E2E LinkedIn')).toBeVisible();

  await page.evaluate((id) => {
    window.location.hash = `#/campaigns/${id}`;
  }, campaignId);
  await page.getByRole('tab', { name: 'Content', exact: true }).click();
  await page.getByRole('button', { name: 'New Promotion', exact: true }).click();
  let dialog = page.getByRole('dialog', { name: 'New Promotion' });
  await dialog.getByLabel('Title').fill('Mock transport Promotion');
  await dialog.getByLabel('Destination').selectOption('linkedin');
  await dialog.getByLabel('Post body').fill('Transport E2E body.');
  await dialog.getByLabel('Target URL').fill('https://example.com/transport');
  await dialog.getByLabel('source', { exact: true }).fill('linkedin');
  await dialog.getByLabel('campaign', { exact: true }).fill('transport-e2e');
  await dialog.getByLabel('Schedule').fill('2027-10-15T09:30');
  await dialog.getByRole('button', { name: 'Create Promotion', exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Mock transport Promotion', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Edit Promotion' });
  await dialog.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click();
  await dialog.getByRole('button', { name: /Schedule through buffer/i }).click();
  await expect(dialog.getByText('Promotion scheduled through Buffer.', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('tab', { name: 'Performance', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh Buffer metrics', exact: true }).click();
  await expect(page.getByText('Buffer impressions', { exact: true }).first()).toBeVisible();
  const promotionMetric = page.getByRole('row').filter({
    has: page.getByRole('button', { name: 'Mock transport Promotion', exact: true }),
  });
  await expect(promotionMetric.getByRole('cell', { name: '120', exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Content', exact: true }).click();
  await page.getByRole('button', { name: 'Mock transport Promotion', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Edit Promotion' });
  await dialog.getByRole('button', { name: 'Reconcile', exact: true }).click();
  await expect(dialog.getByText(/reconciled/i)).toBeVisible();
  page.once('dialog', (confirmation) => confirmation.accept());
  await dialog.getByRole('button', { name: /Cancel post/i }).click();
  await expect(dialog.getByText('Buffer post cancelled.', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Delivery: cancelled', { exact: true })).toBeVisible();
});
