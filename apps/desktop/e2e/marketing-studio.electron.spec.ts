import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { useMcc } from './harness/launch.js';
import { addMarketingIdea, addMarketingProfile, addProjectBesideCampaign, firstCampaign, patchCampaign } from './sampleLibrary';

let campaignId = '';
let projectId = '';
let campaignTitle = '';
let libraryRoot = '';
let page: Page;

const mcc = useMcc({
  prefix: 'marketing-studio',
  fixture: 'sample',
  prepare: (root) => {
    const campaign = firstCampaign(root);
    campaignId = campaign.id;
    campaignTitle = campaign.title;
    libraryRoot = root;
    patchCampaign(campaign.file, { startsAt: '2026-10-01T00:00:00.000Z', endsAt: '2026-10-31T23:59:00.000Z' });
    addMarketingProfile(root, campaign.file, 'E2E voice profile');
    projectId = addProjectBesideCampaign(campaign.file, 'E2E launch project');
    addMarketingIdea(root, {
      title: 'E2E evergreen idea',
      content: 'An evergreen angle for the sample campaign.',
      campaignId: campaign.id,
      assetId: campaign.assetIds[0],
      channels: ['linkedin'],
      tags: ['evergreen'],
    });
  },
});

test.beforeAll(() => {
  page = mcc.page;
});

test('plans and reviews a Promotion across linked Studio records and calendar', async () => {
  await page.evaluate((id) => {
    window.location.hash = `#/campaigns/${id}`;
  }, campaignId);

  await expect(page.getByLabel('Title').first()).toHaveValue(campaignTitle);
  const objective = page.getByLabel('Objective');
  await expect(objective).toBeVisible();
  await objective.fill('E2E strategy objective for offline planning.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(/#\/campaigns$/);

  const campaignRow = page.getByRole('row', {
    name: `Open Campaign ${campaignTitle}`,
  });
  await campaignRow.getByText(campaignTitle, { exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#\\/campaigns\\/${campaignId}$`));
  await expect(page.getByLabel('Objective')).toBeVisible();

  await page.getByRole('tab', { name: 'Overview', exact: true }).click();
  await expect(page).toHaveURL(/#\/campaigns$/);
  await page.getByRole('tab', { name: 'Strategy', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#\\/campaigns\\/${campaignId}$`));
  await expect(page.getByLabel('Objective')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Campaign operations' })).toBeVisible();
  await expect(page.getByLabel('Campaign profile')).toBeVisible();

  await page.evaluate((id) => {
    window.location.hash = `#/campaigns/${id}`;
  }, campaignId);
  await page.getByRole('tab', { name: 'Content', exact: true }).click();

  await page.getByRole('button', { name: 'Ideas', exact: true }).click();
  await page.getByLabel('Idea tag').fill('evergreen');
  const ideaRow = page.getByRole('row').filter({
    has: page.getByRole('button', { name: 'Create Promotion', exact: true }),
  }).first();
  await expect(ideaRow).toBeVisible();
  await ideaRow.getByRole('button', { name: 'Create Promotion', exact: true }).click();
  let dialog = page.getByRole('dialog', { name: 'Edit Promotion' });
  await expect(dialog.getByText(/Source Idea:/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
  await page.getByRole('tab', { name: 'Content', exact: true }).click();
  await expect(page.getByLabel('Idea tag')).toHaveValue('evergreen');
  await page.getByRole('button', { name: 'Profiles', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Profiles', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Promotions', exact: true }).click();

  await page.getByRole('button', { name: 'Compose with AI', exact: true }).click();
  const composer = page.getByRole('dialog', { name: 'AI Campaign Composer' });
  await expect(composer.getByText(/Profile:/)).toBeVisible();
  await composer.getByRole('button', { name: 'Review disclosure', exact: true }).click();
  await expect(composer.getByText(/Provider runs locally/i)).toBeVisible();
  await composer.getByText('Exact disclosed records and paths', { exact: true }).click();
  await expect(composer.getByRole('code').filter({ hasText: campaignId }).first()).toBeVisible();
  await composer.getByRole('button', { name: 'Generate strategy & content', exact: true }).click();
  await expect(composer.getByRole('heading', { name: 'Proposed Campaign strategy' })).toBeVisible();
  await composer.getByRole('button', { name: 'Apply strategy to Campaign', exact: true }).click();
  const firstVariant = composer.locator('.composer-variant').first();
  await firstVariant.getByRole('button', { name: 'Accept', exact: true }).click();
  await firstVariant.getByRole('button', { name: 'Create draft Promotion', exact: true }).click();
  await expect(firstVariant.getByText('applied', { exact: true })).toBeVisible();
  await composer.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('button', { name: 'New Promotion', exact: true }).click();

  dialog = page.getByRole('dialog', { name: 'New Promotion' });
  await dialog.getByLabel('Title').fill('E2E reviewed Promotion');
  await dialog.getByLabel('Post body').fill('Grounded fixture copy prepared without AI.');
  await dialog.getByLabel('Schedule').fill('2026-10-15T09:30');
  await dialog.getByRole('button', { name: 'Create Promotion', exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'E2E reviewed Promotion', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Edit Promotion' });
  await dialog.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(dialog.getByText('Approval: approved', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('tab', { name: 'Strategy', exact: true }).click();
  await page.getByRole('combobox', { name: 'Project', exact: true }).selectOption(projectId);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).toHaveURL(/#\/campaigns$/);
  await page.evaluate((id) => {
    window.location.hash = `#/projects/${id}`;
  }, projectId);
  await expect(page.getByRole('heading', { name: 'Linked Campaigns' })).toBeVisible();
  await expect(page.getByRole('link', { name: campaignTitle, exact: true })).toBeVisible();

  await page.evaluate((id) => {
    window.location.hash = `#/campaigns/${id}`;
  }, campaignId);
  await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
  await expect(page.getByLabel('Calendar event types')).toBeVisible();
  const scheduled = page.getByRole('button', { name: 'Scheduled: E2E reviewed Promotion' });
  for (let step = 0; step < 12 && !(await scheduled.isVisible()); step += 1) {
    await page.getByRole('button', { name: 'Previous month', exact: true }).click();
  }
  await expect(
    page.getByRole('button', { name: `Campaigns: ${campaignTitle}` }).first(),
  ).toBeVisible();
  await expect(scheduled).toBeVisible();

  await page.getByRole('tab', { name: 'Insights', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Deterministic insights' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Interpretation limits' })).toBeVisible();
  await page.getByRole('button', { name: 'Analyze with AI', exact: true }).click();
  const analysisDisclosure = page.getByRole('dialog', {
    name: 'Review AI disclosure',
  });
  await expect(analysisDisclosure.getByText(/Publishing state cannot be changed/)).toBeVisible();
  await analysisDisclosure
    .getByRole('button', { name: 'Continue with analysis', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'AI analysis proposal' })).toBeVisible();
  await page.getByRole('button', { name: 'Accept & save report', exact: true }).click();
  await expect(
    page.getByText('Marketing analysis accepted and saved as a canonical report.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Accepted analysis reports' }),
  ).toBeVisible();
  const savedAnalysis = fs
    .readdirSync(path.join(libraryRoot, 'reports'))
    .filter((file) => file.endsWith('.json'))
    .map((file) =>
      JSON.parse(
        fs.readFileSync(path.join(libraryRoot, 'reports', file), 'utf8'),
      ) as { reportType?: string },
    )
    .some((report) => report.reportType === 'marketing_effectiveness');
  expect(savedAnalysis).toBe(true);

  await page.getByRole('tab', { name: 'Performance', exact: true }).click();
  await page.getByRole('button', { name: 'Import web observations', exact: true }).click();
  const webImport = page.getByRole('dialog', { name: 'Import web observations' });
  await webImport.getByLabel('Provider label').fill('E2E analytics export');
  await webImport.getByLabel('Dataset ID').fill('e2e-september');
  await webImport.getByLabel('Observation JSON').fill(
    JSON.stringify([
      {
        recordId: 'e2e-visit-1',
        metricKey: 'visits',
        metricTitle: 'Website visits',
        unit: 'count',
        outcomeKind: 'visit',
        value: 18,
        effectiveAt: '2026-09-17T00:00:00.000Z',
        utm: {
          source: 'bluesky',
          medium: 'social',
          campaign: 'connections-launch',
          content: 'meaning-between-us',
        },
      },
    ]),
  );
  await webImport.getByRole('button', { name: 'Import observations', exact: true }).click();
  await expect(page.getByText('Website visits', { exact: true }).last()).toBeVisible();
  await expect(page.getByText('Visits observed', { exact: true })).toBeVisible();

  await page.getByRole('tab', { name: 'Overview', exact: true }).click();
  const currentCampaignRow = page.getByRole('row', {
    name: `Open Campaign ${campaignTitle}`,
  });
  await currentCampaignRow.getByRole('button', { name: 'Archive', exact: true }).click();
  await expect(currentCampaignRow).toBeHidden();

  const campaignStatus = page.getByLabel('Campaign status');
  await campaignStatus.selectOption('archived');
  await expect(
    page.getByRole('row', { name: `Open Campaign ${campaignTitle}` }),
  ).toBeVisible();

  await page.evaluate(() => {
    window.location.hash = '#/projects';
  });
  await expect(page).toHaveURL(/#\/projects$/);
  await page.evaluate(() => {
    window.location.hash = '#/campaigns';
  });
  await expect(page.getByLabel('Campaign status')).toHaveValue('archived');
  await expect(
    page.getByRole('row', { name: `Open Campaign ${campaignTitle}` }),
  ).toBeVisible();
});
