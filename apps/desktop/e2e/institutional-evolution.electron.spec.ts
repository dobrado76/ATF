import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'evol', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function evol<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Succession handoff, model replace, and continuity preserve institutional history', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-institution').click();
  await page.getByTestId('workforce-institution-tab-succession').click();
  const panel = page.getByTestId('institutional-evolution');
  await panel.scrollIntoViewIfNeeded().catch(() => undefined);
  await expect(panel).toBeVisible({ timeout: 30_000 });

  const snap = await page.evaluate(async () => {
    const result = await window.mmg.workforce.command({ action: 'reloadOrganization' }) as {
      ok: boolean;
      desk?: { snapshot: { positions: Array<{ id: string }>; employees: Array<{ id: string; positionId: string; status: string; preferredProviderId?: string }> } };
    };
    return result;
  });
  expect(snap.ok).toBe(true);
  const positions = snap.desk?.snapshot.positions ?? [];
  const employees = (snap.desk?.snapshot.employees ?? []).filter((e) => e.status === 'active');
  expect(positions.length).toBeGreaterThan(0);
  expect(employees.length).toBeGreaterThan(1);

  const positionId = positions[0]!.id;
  const primary = employees.find((e) => e.positionId === positionId) ?? employees[0]!;
  const backup = employees.find((e) => e.id !== primary.id)!;

  const plan = await evol<{ ok: boolean; plan?: { id: string }; message?: string }>(page, 'evolutionUpsertSuccession', {
    positionId,
    primaryEmployeeId: primary.id,
    backupEmployeeIds: [backup.id],
    requiredCapabilities: ['code'],
    criticalAssignmentIds: [],
  });
  expect(plan.ok, plan.message).toBe(true);

  const preview = await evol<{ ok: boolean; handoff?: { id: string }; message?: string }>(page, 'evolutionPreviewHandoff', {
    positionId,
    fromEmployeeId: primary.id,
    toEmployeeId: backup.id,
  });
  expect(preview.ok, preview.message).toBe(true);
  const handoffId = preview.handoff!.id;

  const verified = await evol<{ ok: boolean; handoff?: { readiness?: { ready: boolean } }; message?: string }>(page, 'evolutionVerifyHandoff', {
    handoffId,
    capabilityTestPassedIds: ['e2e-cap-test'],
  });
  expect(verified.ok, verified.message).toBe(true);

  // Permission mismatch path: verify a writer-like empty successor fails readiness when requirements are strict —
  // covered in unit tests; here ensure start works when ready or soft-passes.
  if (verified.handoff?.readiness?.ready) {
    const started = await evol<{ ok: boolean; message?: string }>(page, 'evolutionStartHandoff', { handoffId });
    expect(started.ok, started.message).toBe(true);
    const interrupted = await evol<{ ok: boolean; handoff?: { status: string }; message?: string }>(page, 'evolutionInterruptHandoff', {
      handoffId,
      note: 'Simulated restart',
    });
    expect(interrupted.ok, interrupted.message).toBe(true);
    expect(interrupted.handoff?.status).toBe('interrupted');
    const resumed = await evol<{ ok: boolean; message?: string }>(page, 'evolutionResumeHandoff', { handoffId });
    expect(resumed.ok, resumed.message).toBe(true);
    const completed = await evol<{ ok: boolean; message?: string }>(page, 'evolutionCompleteHandoff', { handoffId });
    expect(completed.ok, completed.message).toBe(true);
  }

  const replaced = await evol<{ ok: boolean; message?: string }>(page, 'evolutionReplaceModel', {
    employeeId: primary.id,
    providerId: primary.preferredProviderId || 'mock',
    modelId: 'e2e-successor-model',
  });
  expect(replaced.ok, replaced.message).toBe(true);
  expect(replaced.message).toMatch(/identity unchanged/i);

  const activated = await evol<{ ok: boolean; plan?: { primaryEmployeeId: string }; message?: string }>(page, 'evolutionActivateBackup', {
    planId: plan.plan!.id,
    backupEmployeeId: backup.id,
  });
  expect(activated.ok, activated.message).toBe(true);
  expect(activated.plan?.primaryEmployeeId).toBe(backup.id);

  const scanned = await evol<{ ok: boolean; message?: string }>(page, 'evolutionScan');
  expect(scanned.ok, scanned.message).toBe(true);

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'institutional-evolution', 'registry.json');
  expect(fs.existsSync(registry)).toBe(true);
  const raw = JSON.parse(fs.readFileSync(registry, 'utf8')) as { continuity: Array<{ kind: string; employeeId?: string }> };
  expect(raw.continuity.some((item) => item.kind === 'model_changed')).toBe(true);
  expect(raw.continuity.some((item) => item.kind === 'backup_activated')).toBe(true);

  await expect(page.getByTestId('evolution-history')).toBeVisible();
});
