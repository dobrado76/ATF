import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'ires', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function res<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

test('Resilience fault demo recovers without crashing live process or losing policy guards', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await seedCosToEngineerOrg(page);
  await gotoWorkforce(page);
  await page.getByTestId('workforce-tab-dashboard').click();
  await page.getByTestId('workforce-dashboard-tab-resilience').click();
  const panel = page.getByTestId('resilience-recovery');
  await panel.scrollIntoViewIfNeeded().catch(() => undefined);
  await expect(panel).toBeVisible({ timeout: 30_000 });

  const demo = await res<{
    ok: boolean;
    store?: {
      policy: {
        faultInjectionLiveForbidden: true;
        restartDoesNotHealCorruption: true;
        silentDeleteForbidden: true;
        cachesNotAuthoritative: true;
      };
      incidents: Array<{ domain: string; retryClass: string }>;
      jobs: Array<{ idempotencyKey: string }>;
      deploymentPlans: Array<{ recoveryMode: boolean }>;
      integrityFindings: Array<{ silentDeleteForbidden: true }>;
    };
    message?: string;
  }>(page, 'resilienceFaultDemo');
  expect(demo.ok, demo.message).toBe(true);
  expect(demo.store?.policy.faultInjectionLiveForbidden).toBe(true);
  expect(demo.store?.policy.restartDoesNotHealCorruption).toBe(true);
  expect(demo.store?.incidents.length).toBeGreaterThan(0);
  expect(demo.store?.deploymentPlans.some((p) => p.recoveryMode)).toBe(true);
  expect(demo.store?.integrityFindings.every((f) => f.silentDeleteForbidden)).toBe(true);

  const enqueue = await res<{ ok: boolean; message?: string }>(page, 'resilienceEnqueueWork', {
    workSpecId: 'WSPEC-e2e',
    revision: 1,
    stepId: 'step-1',
  });
  expect(enqueue.ok, enqueue.message).toBe(true);
  const again = await res<{ ok: boolean; message?: string }>(page, 'resilienceEnqueueWork', {
    workSpecId: 'WSPEC-e2e',
    revision: 1,
    stepId: 'step-1',
  });
  expect(again.ok, again.message).toBe(true);
  expect(again.message).toMatch(/reused|duplicate/i);

  const deny = await res<{ ok: boolean; message?: string }>(page, 'resilienceProviderFailover', {
    fromProviderId: 'openai',
    candidateProviderId: 'shadow',
    candidateAuthorised: false,
  });
  expect(deny.ok).toBe(false);

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'institutional-resilience', 'registry.json');
  expect(fs.existsSync(registry)).toBe(true);

  await page.getByTestId('resilience-fault-demo').click({ force: true });
  await expect(page.getByTestId('resilience-incidents')).toBeVisible({ timeout: 15_000 });
});
