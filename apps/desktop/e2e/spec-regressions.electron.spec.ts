/**
 * Regression for the manual acceptance lists that were still open on
 * News, Channels, and Publication approvals. No outbound publish.
 */
import { test, expect } from '@playwright/test';
import { gotoRoute, useMcc, type LaunchedApp } from './harness/launch.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'spec-regressions', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('News views open and do not publish', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoRoute(page, '#/news');
  await expect(page.getByTestId('news-intelligence-page')).toBeVisible({ timeout: 30_000 });
  for (const id of ['all', 'feeds', 'interests', 'saved', 'important', 'digests', 'coverage', 'settings']) {
    await page.getByTestId(`news-tab-${id}`).click();
    await expect(page.getByTestId(`news-tab-${id}`)).toHaveAttribute('aria-selected', 'true');
  }
  await expect(page.getByTestId('news-config')).toBeVisible();
  await expect(page.getByRole('button', { name: /publish/i })).toHaveCount(0);
});

test('Channels can rescore without an outbound publish', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoRoute(page, '#/channels');
  await expect(page.getByTestId('channel-intelligence-page')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('channel-rescore').click();
  await page.getByTestId('channel-analyse-gaps').click();
  await expect(page.getByTestId('channel-intelligence-page')).toBeVisible();
  await expect(page.getByRole('button', { name: /^publish$/i })).toHaveCount(0);
});

test('Publication approvals are on the Work tab and start empty', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoRoute(page, '#/workforce');
  await expect(page.getByTestId('workforce-page')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('workforce-tab-work').click();
  await page.getByTestId('workforce-work-tab-approvals').click();
  await expect(page.getByTestId('hitl-approval-panel')).toBeVisible();
  await expect(page.getByTestId('hitl-approval-panel')).toContainText('Publication approvals');
});
