import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'preferences', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function preferences<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Preference Explorer records, distinguishes inferred vs explicit, and explains fit', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);
  await seedCosToEngineerOrg(page);

  await page.getByTestId('workforce-tab-institution').click();
  await page.getByTestId('workforce-institution-tab-preferences').click();
  await expect(page.getByTestId('preference-explorer')).toBeVisible();

  const explicit = await preferences<{
    ok: boolean;
    preference: { id: string; classification: string; status: string; statement: string };
    message?: string;
  }>(page, 'preferencesUpsert', {
    statement: 'Prefer local-first library JSON over hosted databases for canonical MCC data.',
    classification: 'explicit',
    sourceKind: 'explicit_instruction',
    category: 'architecture',
    strength: 'binding',
    shareWithEmployees: false,
  });
  expect(explicit.ok, explicit.message).toBe(true);
  expect(explicit.preference.classification).toBe('explicit');
  expect(explicit.preference.status).toBe('confirmed');

  const inferred = await preferences<{
    ok: boolean;
    preference: { id: string; classification: string; status: string };
    created: boolean;
  }>(page, 'preferencesUpsert', {
    statement: 'Avoid paid cloud embeddings when local retrieval is sufficient for the library.',
    classification: 'inferred',
    sourceKind: 'decision',
    category: 'cost',
    strength: 'moderate',
    evidence: [{ kind: 'decision', ref: 'dec-cost-1', at: new Date().toISOString(), note: 'Chose local retrieval twice.' }],
  });
  expect(inferred.ok).toBe(true);
  expect(inferred.created).toBe(true);
  expect(inferred.preference.classification).toBe('inferred');
  expect(inferred.preference.status).toBe('proposed');

  await page.getByTestId('preference-filter-inferred').click();
  const inferredRow = page.locator(`[data-testid="preference-item"][data-id="${inferred.preference.id}"]`);
  await expect(inferredRow).toBeVisible({ timeout: 15_000 });
  await inferredRow.click();
  await expect(page.getByTestId('preference-detail')).toHaveAttribute('data-id', inferred.preference.id);
  await expect(page.getByTestId('preference-evidence')).toContainText(/dec-cost-1|decision/i);

  const confirmed = await preferences<{ ok: boolean; preference: { classification: string; status: string } }>(page, 'preferencesConfirm', {
    preferenceId: inferred.preference.id,
  });
  expect(confirmed.ok).toBe(true);
  expect(confirmed.preference.classification).toBe('explicit');
  expect(confirmed.preference.status).toBe('confirmed');

  await page.getByTestId('preference-filter-confirmed').click();
  await expect(page.locator(`[data-testid="preference-item"][data-id="${explicit.preference.id}"]`)).toBeVisible();

  await page.getByTestId('preference-proposal').fill('Keep canonical records as human-readable JSON on disk; do not introduce a hosted database.');
  await page.getByTestId('preference-advisor-brief').click();
  await expect(page.getByTestId('preference-brief')).toContainText(/User intent & preferences|Explicit|hypothesis/i);
  await expect(page.getByTestId('preference-fit')).toContainText(/Aligns with explicit preference|challenge|circumstances/i);

  const registryPath = path.join(ctx.paths.libraryRoot, 'workforce', 'preferences', 'registry.json');
  expect(fs.existsSync(registryPath)).toBe(true);
  const stored = JSON.parse(fs.readFileSync(registryPath, 'utf8')) as {
    preferences: Array<{ id: string; status: string; classification: string }>;
  };
  expect(stored.preferences.some((item) => item.id === explicit.preference.id && item.classification === 'explicit')).toBe(true);
});

test('Corrections stay authoritative; rejected prefs are not re-derived; latent needs need evidence', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);

  await page.getByTestId('workforce-tab-institution').click();
  await page.getByTestId('workforce-institution-tab-preferences').click();
  await expect(page.getByTestId('preference-explorer')).toBeVisible();

  const created = await preferences<{
    ok: boolean;
    preference: { id: string; statement: string };
    message?: string;
  }>(page, 'preferencesUpsert', {
    statement: 'Always prefer the cheapest cloud vendor regardless of privacy.',
    classification: 'inferred',
    sourceKind: 'workflow_pattern',
    category: 'cost',
  });
  expect(created.ok, created.message).toBe(true);

  const overridden = await preferences<{
    ok: boolean;
    preference: { id: string; classification: string; statement: string };
  }>(page, 'preferencesOverride', {
    preferenceId: created.preference.id,
    statement: 'Prefer privacy-preserving local tools; cloud is allowed only when benefits clearly outweigh risk.',
    note: 'Principal correction.',
  });
  expect(overridden.ok).toBe(true);
  expect(overridden.preference.classification).toBe('explicit');
  expect(overridden.preference.statement).toMatch(/privacy-preserving/i);

  const rejected = await preferences<{ ok: boolean }>(page, 'preferencesSetStatus', {
    preferenceId: overridden.preference.id,
    status: 'rejected',
    note: 'Not a standing policy after all.',
  });
  expect(rejected.ok).toBe(true);

  const reintroduce = await preferences<{
    ok: boolean;
    created: boolean;
    preference: { status: string };
  }>(page, 'preferencesUpsert', {
    statement: 'Prefer privacy-preserving local tools; cloud is allowed only when benefits clearly outweigh risk.',
    classification: 'inferred',
    sourceKind: 'decision',
  });
  expect(reintroduce.ok).toBe(true);
  expect(reintroduce.created).toBe(false);
  expect(reintroduce.preference.status).toBe('rejected');

  const privatePref = await preferences<{ ok: boolean; preference: { id: string } }>(page, 'preferencesUpsert', {
    statement: 'Keep personal family scheduling details out of workforce prompts.',
    classification: 'explicit',
    sourceKind: 'explicit_instruction',
    category: 'privacy',
    shareWithEmployees: false,
  });
  expect(privatePref.ok).toBe(true);

  const ownerBrief = await preferences<{
    ok: boolean;
    brief: { confirmed: Array<{ id: string }>; inferredCandidates: unknown[] };
    context: string;
  }>(page, 'preferencesBrief', { audience: 'advisor' });
  expect(ownerBrief.ok).toBe(true);
  expect(ownerBrief.context).toMatch(/hypothes/i);

  const employeeBrief = await preferences<{
    ok: boolean;
    brief: { confirmed: Array<{ id: string }> };
    context: string;
  }>(page, 'preferencesBrief', { audience: 'employee', allowedProjectIds: ['proj-unrelated'] });
  expect(employeeBrief.ok).toBe(true);
  expect(employeeBrief.brief.confirmed.every((item) => item.id !== privatePref.preference.id)).toBe(true);

  const derived = await preferences<{
    ok: boolean;
    candidates: number;
    created: number;
    latent: number;
    message?: string;
  }>(page, 'preferencesDerive');
  expect(derived.ok, derived.message).toBe(true);

  await page.getByTestId('preference-latent-needs').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('preference-latent-needs')).toBeVisible();
});
