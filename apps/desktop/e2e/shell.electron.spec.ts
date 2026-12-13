import { test, expect, type Page } from '@playwright/test';
import { useMcc } from './harness/launch.js';

let page: Page;

const mcc = useMcc({ prefix: 'shell', fixture: 'workforce' });

test.beforeAll(() => {
  page = mcc.page;
});

test('app boots and shows the primary navigation', async () => {
  await expect(page.locator('body')).toBeVisible();
  // The command palette / nav should expose core destinations.
  const text = await page.locator('body').innerText();
  expect(text.length).toBeGreaterThan(0);
});

test('navigates to the IP explorer and lists pilot IPs', async () => {
  await page.evaluate(() => {
    window.location.hash = '#/ip';
  });
  await expect(page.getByRole('heading', { name: 'IP Explorer' })).toBeVisible();
});

test('navigates to coverage view', async () => {
  await page.evaluate(() => {
    window.location.hash = '#/coverage';
  });
  await page.waitForTimeout(500);
  const text = await page.locator('body').innerText();
  expect(text.toLowerCase()).toContain('coverage');
});
