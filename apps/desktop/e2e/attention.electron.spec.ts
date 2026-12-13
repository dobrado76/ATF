import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoRoute, gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg, workforceCommand } from './harness/workforce.js';

type Item = { id: string; correlationKey: string; state: string; links: { planningProposalId?: string }; evidence: Array<{ ref: string }> };

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'attention', fixture: 'workforce' });
let blockedTaskId = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function attention<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

async function listItems(page: Page, includeClosed = false): Promise<Item[]> {
  return (await attention<{ ok: boolean; items: Item[] }>(page, 'attentionList', { includeClosed })).items ?? [];
}

const attentionDir = () => path.join(ctx.paths.libraryRoot, 'workforce', 'attention');

test('a blocked assignment becomes one actionable item that can be proposed, dismissed, reopened and resolved', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);
  const { engineerId } = await seedCosToEngineerOrg(page);
  const desk = await workforceCommand(page, { action: 'objective', title: 'Publish the release notes', managerId: engineerId, acceptanceCriteria: 'Notes are live.' });
  blockedTaskId = desk.snapshot.tasks.at(-1)!.id;
  await workforceCommand(page, { action: 'noteBlocker', taskId: blockedTaskId, employeeId: engineerId, title: 'Waiting for the changelog' });

  await page.getByTestId('workforce-tab-work').click();
  await page.getByTestId('workforce-work-tab-attention').click();
  await expect(page.getByTestId('attention-panel')).toBeVisible();
  await page.getByTestId('attention-scan').click();
  const key = `task:${blockedTaskId}:health`;
  const row = page.locator(`[data-testid="attention-item"][data-key="${key}"]`);
  await expect(row).toHaveCount(1, { timeout: 15_000 });

  const before = (await listItems(page)).length;
  const logFile = path.join(attentionDir(), 'observations.jsonl');
  const linesBefore = fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).length;
  for (let index = 0; index < 3; index += 1) await attention(page, 'attentionScan');
  expect((await listItems(page)).length).toBe(before);
  expect(fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).length).toBe(linesBefore);
  await expect(row).toHaveCount(1);

  await row.click();
  const detail = page.getByTestId('attention-detail');
  await expect(detail).toHaveAttribute('data-key', key);
  await expect(page.getByTestId('attention-evidence')).toContainText(blockedTaskId);
  await expect(page.getByTestId('attention-reasons').locator('li').first()).toBeVisible();
  await expect(page.getByTestId('attention-recommendation')).toContainText('Recommended');

  await page.getByTestId('attention-propose').click();
  await expect(page.getByTestId('attention-links')).toContainText('Proposal', { timeout: 10_000 });
  const proposed = (await listItems(page)).find((item) => item.correlationKey === key)!;
  expect(proposed.state).toBe('actioned');
  const proposalsDir = path.join(ctx.paths.libraryRoot, 'workforce', 'planning-proposals');
  expect(fs.readdirSync(proposalsDir).some((name) => name.startsWith(proposed.links.planningProposalId!))).toBe(true);

  await page.getByTestId('attention-dismiss').click();
  await expect(row).toHaveCount(0);
  await page.getByTestId('attention-show-closed').check();
  await row.click();
  await page.getByTestId('attention-reopen').click();
  await expect(row).toHaveAttribute('data-state', 'open');
  await page.getByTestId('attention-show-closed').uncheck();

  await workforceCommand(page, { action: 'intervene', kind: 'resume', taskId: blockedTaskId });
  const scanned = await attention<{ ok: boolean; resolved: number }>(page, 'attentionScan');
  expect(scanned.ok).toBe(true);
  await expect(row).toHaveCount(0, { timeout: 10_000 });
  const resolved = (await listItems(page, true)).find((item) => item.correlationKey === key)!;
  expect(resolved.state).toBe('resolved');

  await workforceCommand(page, { action: 'noteBlocker', taskId: blockedTaskId, employeeId: engineerId, title: 'Waiting for the changelog again' });
  await attention(page, 'attentionScan');
  const recurred = (await listItems(page, true)).filter((item) => item.correlationKey === key);
  expect(recurred).toHaveLength(1);
  expect(recurred[0]!.id).toBe(resolved.id);
});

test('items, decisions and preferences survive a restart and show on the dashboard', async () => {
  test.setTimeout(120_000);
  let page = ctx.page;
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-work').click();
  await page.getByTestId('workforce-work-tab-attention').click();
  const key = `task:${blockedTaskId}:health`;
  const item = (await listItems(page)).find((entry) => entry.correlationKey === key)!;
  expect(item).toBeTruthy();
  await attention(page, 'attentionAct', { itemId: item.id, action: 'watch' });
  const saved = await attention<{ ok: boolean }>(page, 'attentionSetPreferences', { cooldownHours: 6 });
  expect(saved.ok).toBe(true);
  const keys = (await listItems(page)).map((entry) => entry.correlationKey).sort();

  page = await ctx.relaunch();
  await gotoWorkforce(page);
  await attention(page, 'attentionScan');
  const after = await listItems(page);
  expect(after.map((entry) => entry.correlationKey).sort()).toEqual(keys);
  expect(after.find((entry) => entry.correlationKey === key)?.state).toBe('watching');
  const prefs = await attention<{ ok: boolean; preferences: { cooldownHours: number } }>(page, 'attentionList');
  expect(prefs.preferences.cooldownHours).toBe(6);
  expect(JSON.parse(fs.readFileSync(path.join(attentionDir(), 'items.json'), 'utf8')).schema).toBe('mcc.attention');

  await attention(page, 'attentionAct', { itemId: item.id, action: 'acknowledge' });
  await gotoRoute(page, '#/');
  await expect(page.getByTestId('dash-attention')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('dash-attention').getByRole('button', { name: 'Review' }).first().click();
  await expect(page.getByTestId('attention-panel')).toBeVisible();
  await expect(page.getByTestId('attention-detail')).toBeVisible();
});
