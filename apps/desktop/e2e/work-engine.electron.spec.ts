import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoRoute, gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

type Spec = {
  id: string;
  state: string;
  policy: string;
  revision: number;
  steps: Array<{ id: string; title: string; state: string; executor: string; purpose: string; taskId?: string; error?: string }>;
  approvals: Array<{ id: string; state: string; action: string; stepId?: string }>;
  acceptanceCriteria: Array<{ id: string; status: string }>;
  result?: { outcome: string; summary: string; unresolved: string[] };
};

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'work-engine', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function work<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

async function settle(page: Page, id: string, done: (spec: Spec) => boolean, timeout = 45_000): Promise<Spec> {
  const deadline = Date.now() + timeout;
  let last: Spec | undefined;
  while (Date.now() < deadline) {
    last = (await work<{ ok: boolean; spec?: Spec }>(page, 'workGet', id)).spec;
    if (last && done(last)) return last;
    await work(page, 'workAdvance', id);
    await page.waitForTimeout(750);
  }
  const brief = last && {
    state: last.state,
    steps: last.steps.map((step) => `${step.title}: ${step.state}${step.error ? ` (${step.error})` : ''}`),
    approvals: last.approvals.map((item) => `${item.action}: ${item.state}`),
  };
  throw new Error(`Work ${id} did not settle: ${JSON.stringify(brief)}`);
}

const specDir = () => path.join(ctx.paths.libraryRoot, 'workforce', 'work-specifications');

test('a natural-language request becomes a persisted, readable specification (submit + preview)', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);
  await seedCosToEngineerOrg(page);
  await page.getByTestId('workforce-tab-work').click();
  await page.getByTestId('workforce-work-tab-requests').click();
  await expect(page.getByTestId('work-engine-panel')).toBeVisible();

  await page.getByTestId('work-request-input').fill('Summarise how the reporting workflow could be simplified. Do not change anything yet.');
  await page.getByTestId('work-policy').selectOption('plan_only');
  await page.getByTestId('work-preview').click();
  await expect(page.getByTestId('work-preview-markdown')).toContainText('Acceptance criteria');
  expect(fs.existsSync(specDir()) ? fs.readdirSync(specDir()).filter((name) => name.endsWith('.json')).length : 0).toBe(0);

  await page.getByTestId('work-submit').click();
  await expect(page.getByTestId('work-spec-detail')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('work-spec-objective')).toContainText(/reporting workflow/i);

  const list = await work<{ ok: boolean; specs: Array<{ id: string; policy: string }> }>(page, 'workList');
  expect(list.ok).toBe(true);
  const created = list.specs.find((item) => item.policy === 'plan_only');
  expect(created).toBeTruthy();
  const json = path.join(specDir(), `${created!.id}.json`);
  expect(fs.existsSync(json)).toBe(true);
  expect(fs.existsSync(path.join(specDir(), `${created!.id}.md`))).toBe(true);
  const onDisk = JSON.parse(fs.readFileSync(json, 'utf8')) as Spec & { schema: string };
  expect(onDisk.schema).toBe('mcc.work-specification');

  const finished = await settle(page, created!.id, (spec) => ['delivered', 'failed', 'canceled'].includes(spec.state));
  expect(finished.state).toBe('delivered');
  expect(finished.steps.some((step) => step.purpose === 'apply' || step.purpose === 'deploy')).toBe(false);
  expect(finished.result).toBeTruthy();
  // The mock provider is not live evidence, so plan-only work is never reported as fully verified here.
  expect(finished.result!.outcome).not.toBe('failed');
});

test('supervised operations work waits for a scoped approval, then runs and confirms', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);
  await seedCosToEngineerOrg(page);

  const submitted = await work<{ ok: boolean; message?: string; spec?: Spec }>(page, 'workSubmit', {
    request: 'Archive the finished onboarding records and tidy up the team settings.',
    policy: 'supervised',
  });
  expect(submitted.ok, submitted.message).toBe(true);
  const id = submitted.spec!.id;

  const waiting = await settle(page, id, (spec) => spec.approvals.some((item) => item.state === 'pending') || ['delivered', 'failed', 'canceled'].includes(spec.state));
  const pending = waiting.approvals.filter((item) => item.state === 'pending');
  expect(pending.length).toBeGreaterThan(0);
  expect(waiting.state).toBe('awaiting_approval');

  await gotoRoute(page, `#/workforce?work=${encodeURIComponent(id)}`);
  await expect(page.getByTestId('work-approvals')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('work-approve').first().click();

  const after = await settle(page, id, (spec) => !spec.approvals.some((item) => item.state === 'pending') && spec.state !== 'executing');
  const decided = after.approvals.find((item) => item.id === pending[0].id);
  expect(decided?.state).toBe('consumed');
  // Retries of the approved step stay inside the one grant; nothing asks twice.
  expect(after.approvals.filter((item) => item.action === decided?.action)).toHaveLength(1);
  const change = after.steps.find((item) => item.id === decided?.stepId);
  expect(['done', 'failed', 'blocked']).toContain(change?.state);
  // The E2E sandbox has no live model, so the step may honestly fail; it is never reported verified without evidence.
  if (change?.state !== 'done') expect(after.result?.outcome ?? 'failed').not.toBe('verified');
});

test('an engineering step without a GitHub Copilot agent is blocked honestly, not reported done', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);
  await seedCosToEngineerOrg(page);
  const submitted = await work<{ ok: boolean; message?: string; spec?: Spec }>(page, 'workSubmit', {
    request: 'Add input validation to the export dialog so empty file names are rejected, with tests.',
    policy: 'supervised',
  });
  expect(submitted.ok, submitted.message).toBe(true);
  const id = submitted.spec!.id;
  const implement = submitted.spec!.steps.find((step) => step.executor === 'engineer_worktree');
  expect(implement).toBeTruthy();

  const halted = await settle(page, id, (spec) => {
    const step = spec.steps.find((item) => item.id === implement!.id);
    return step?.state === 'blocked' || step?.state === 'failed' || spec.approvals.some((item) => item.state === 'pending') || ['delivered', 'failed', 'canceled', 'blocked'].includes(spec.state);
  });
  const step = halted.steps.find((item) => item.id === implement!.id)!;
  expect(step.state).not.toBe('done');
  if (step.state === 'blocked') expect(step.error ?? '').toMatch(/GitHub Copilot/i);
  expect(halted.result?.outcome).not.toBe('verified');

  const cancel = await work<{ ok: boolean; spec?: Spec }>(page, 'workCancel', id);
  expect(cancel.ok).toBe(true);
  expect(cancel.spec?.state).toBe('canceled');
});
