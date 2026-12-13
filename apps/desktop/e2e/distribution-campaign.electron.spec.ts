import { test, expect, type Page } from '@playwright/test';
import { useMcc } from './harness/launch.js';
import { firstCampaign } from './sampleLibrary';

let campaignId = '';
let page: Page;

test.setTimeout(120_000);

const mcc = useMcc({
  prefix: 'distribution-campaign',
  fixture: 'sample',
  prepare: (root) => {
    campaignId = firstCampaign(root).id;
  },
});

test.beforeAll(() => {
  page = mcc.page;
});

test('generates, reviews, approves, schedules, and verifies a mixed-provider campaign', async () => {
  await page.evaluate(() => {
    window.location.hash = '#/settings/integrations';
  });
  await page.getByLabel('Buffer API key').fill('e2e-only-key');
  await page.getByRole('button', { name: 'Verify & connect', exact: true }).click();
  await expect(page.getByText('Connected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Refresh destinations', exact: true }).click();
  await expect(page.getByLabel('Buffer account for Facebook')).toBeVisible();

  await mapBufferRow('Facebook', 'e2e-facebook-channel', 'E2E Facebook Page');
  await mapBufferRow('LinkedIn', 'e2e-linkedin-channel', 'E2E LinkedIn');

  await page.getByRole('button', { name: 'Add channel', exact: true }).click();
  const newRow = page.locator('.journal-remix-setup-row').last();
  await newRow.locator('input.journal-remix-setup-name').fill('Bluesky research');
  await newRow.locator('select.journal-remix-setup-pick').nth(0).selectOption('bluesky');
  await newRow.locator('select.journal-remix-setup-pick').nth(1).selectOption('bluesky');
  await newRow.getByPlaceholder('handle.bsky.social').fill('mmg.e2e.bsky.social');
  await newRow.getByPlaceholder('App password').fill('e2e-app-password');
  await newRow.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText(/Bluesky session confirmed|Credential saved|identity confirmed/i).first()).toBeVisible();

  await page.evaluate((id) => {
    window.location.hash = `#/campaigns/${id}`;
  }, campaignId);
  await page.getByRole('tab', { name: 'Content', exact: true }).click();
  await page.getByRole('button', { name: 'Prepare distribution campaign', exact: true }).click();
  const dialog = page.locator('.modal-dialog').filter({ hasText: 'Build package' });
  await expect(dialog).toBeVisible();
  const publication = dialog.locator('select').first();
  const publicationId = await publication.locator('option').nth(1).getAttribute('value');
  if (publicationId) await publication.selectOption(publicationId);
  await dialog.getByRole('button', { name: 'Build package', exact: true }).click();
  await expect(dialog.getByText(/facebook|linkedin|bluesky/i).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Create selected drafts', exact: true }).click();
  await expect(page.getByText(/Created \d+ draft promotions/i)).toBeVisible();
  await dialog.getByRole('button', { name: 'Approve campaign package', exact: true }).click();
  await expect(page.getByText(/Approved \d+ promotions/i)).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  const announcement = page.getByRole('button', { name: /Initial announcement:/ }).first();
  await expect(announcement).toBeVisible();
  await announcement.click();
  let editor = page.getByRole('dialog', { name: 'Edit Promotion' });
  await expect(editor.getByText(/Approval: approved|approved/i).first()).toBeVisible();
  if (await editor.getByRole('button', { name: /Schedule through buffer/i }).count()) {
    await editor.getByRole('button', { name: /Schedule through buffer/i }).click();
    await expect(editor.getByText(/Promotion scheduled through Buffer/i)).toBeVisible();
    await editor.getByRole('button', { name: 'Reconcile', exact: true }).click();
    await expect(editor.getByText(/reconciled/i)).toBeVisible();
  } else if (await editor.getByRole('button', { name: /Schedule while MCC is open/i }).count()) {
    await editor.getByRole('button', { name: /Schedule while MCC is open/i }).click();
    await expect(editor.getByText(/Scheduled locally/i)).toBeVisible();
  }
  await editor.getByRole('button', { name: 'Close', exact: true }).click();

  const second = page.getByRole('button', { name: /Initial announcement:/ }).nth(1);
  await second.click();
  editor = page.getByRole('dialog', { name: 'Edit Promotion' });
  const secondSchedule = editor.getByRole('button', { name: /Schedule through buffer|Schedule while MCC is open/i });
  if (await secondSchedule.count()) {
    await secondSchedule.click();
    await expect(editor.locator('.notice, .inline-error')).toBeVisible();
  }
  await expect(editor.getByRole('heading', { name: /buffer|bluesky/i })).toBeVisible();
  await editor.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('tab', { name: 'Overview', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Distribution exceptions' })).toBeVisible();

  async function mapBufferRow(label: string, channelId: string, usingLabel: string): Promise<void> {
    const account = page.getByLabel(`Buffer account for ${label}`);
    await expect(account).toBeVisible();
    await account.selectOption(channelId);
    await page.locator('.journal-remix-setup-row').filter({ has: account }).getByRole('button', { name: 'Use account', exact: true }).click();
    await expect(page.getByText(`Using ${usingLabel}`)).toBeVisible();
  }
});
