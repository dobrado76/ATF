import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { useMcc } from './harness/launch.js';

let libraryRoot = '';
let page: Page;

const mcc = useMcc({
  prefix: 'marketing-onboarding',
  fixture: 'empty',
  prepare: (root) => {
    libraryRoot = root;
  },
});

test.beforeAll(() => {
  page = mcc.page;
});

test('creates the first IP collection and Campaign from an empty library', async () => {
  await page.evaluate(() => {
    window.location.hash = '#/campaigns';
  });

  await expect(page.getByLabel('New IP collection')).toBeVisible();
  await page.getByLabel('New IP collection').fill('Harborlight');
  await page.getByLabel('Campaign title').fill('First campaign');
  await page.getByRole('button', { name: 'Create IP & Campaign', exact: true }).click();

  await expect(page).toHaveURL(/#\/campaigns\/MMG-CAMP-/);
  await expect(page.getByRole('tab', { name: 'Strategy' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByLabel('Title').first()).toHaveValue('First campaign');
  expect(fs.existsSync(path.join(libraryRoot, 'ip', 'harborlight', 'ip.json'))).toBe(true);
  expect(
    fs.existsSync(
      path.join(
        libraryRoot,
        'ip',
        'harborlight',
        'campaigns',
        'first-campaign',
        'campaign.json',
      ),
    ),
  ).toBe(true);
});
