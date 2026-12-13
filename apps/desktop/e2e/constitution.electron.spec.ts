import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'const', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function constitution<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Institutional Constitution loads, enforces policy tests, and gates expanding amendments', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-institution').click();
  await page.getByTestId('workforce-institution-tab-constitution').click();
  await expect(page.getByTestId('institutional-constitution')).toBeVisible({ timeout: 30_000 });

  const loaded = await constitution<{
    ok: boolean;
    document?: { version: number; clauses: Array<{ kind: string }> };
    message?: string;
  }>(page, 'constitutionGet');
  expect(loaded.ok, loaded.message).toBe(true);
  expect(loaded.document?.version).toBe(1);
  expect(loaded.document?.clauses.some((clause) => clause.kind === 'enforceable')).toBe(true);

  const denied = await constitution<{ ok: boolean; decision?: string; message?: string }>(page, 'constitutionTestPolicy', {
    actions: ['privilege_change'],
  });
  expect(denied.ok, denied.message).toBe(true);
  expect(denied.decision).toBe('needs_approval');

  const selfExpand = await constitution<{ ok: boolean; decision?: string }>(page, 'constitutionTestPolicy', {
    actions: ['plan'],
    selfPrivilegeExpansion: true,
  });
  expect(selfExpand.ok).toBe(true);
  expect(selfExpand.decision).toBe('deny');

  const proposed = await constitution<{ ok: boolean; amendmentId?: string; message?: string }>(page, 'constitutionProposeAmendment', {
    title: 'Raise spend ceiling',
    rationale: 'Need higher autonomous spend for a campaign.',
    impactAnalysis: 'Raises max_spend_usd.',
    expandsAuthority: true,
    changes: [{
      op: 'upsert',
      clause: {
        id: 'CLAUSE_spending',
        section: 'spending',
        title: 'Spending boundaries',
        body: 'Raised ceiling for test.',
        kind: 'enforceable',
        rules: [{ kind: 'max_spend_usd', amount: 99, reason: 'Test ceiling.' }],
        enforcementHook: 'work_engine',
      },
    }],
  });
  expect(proposed.ok, proposed.message).toBe(true);

  const refused = await constitution<{ ok: boolean }>(page, 'constitutionDecideAmendment', {
    amendmentId: proposed.amendmentId,
    decision: 'approved',
  });
  expect(refused.ok).toBe(false);

  const approved = await constitution<{ ok: boolean; version?: number; message?: string }>(page, 'constitutionDecideAmendment', {
    amendmentId: proposed.amendmentId,
    decision: 'approved',
    allowAuthorityExpansion: true,
  });
  expect(approved.ok, approved.message).toBe(true);
  expect(approved.version).toBe(2);

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'constitution', 'registry.json');
  expect(fs.existsSync(registry)).toBe(true);

  await page.getByTestId('constitution-test-actions').fill('external_send');
  await page.getByTestId('constitution-test-run').click({ force: true });
  await expect(page.getByTestId('constitution-test-result')).toContainText(/approval|Allowed|deny/i, { timeout: 15_000 });
});
