import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoRoute, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'cpkg', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function packages<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

function ensureWorkExecutionSkill(libraryRoot: string) {
  const skillDir = path.join(libraryRoot, 'workforce', 'skills', 'work-execution');
  fs.mkdirSync(path.join(skillDir, '1.0.0'), { recursive: true });
  const record = {
    id: 'work-execution',
    title: 'Work Execution',
    description: 'Universal Work Engine skill',
    status: 'active',
    enabled: true,
    currentVersion: '1.0.0',
    tags: ['work'],
  };
  fs.writeFileSync(path.join(skillDir, 'record.json'), `${JSON.stringify(record, null, 2)}\n`);
  fs.writeFileSync(
    path.join(skillDir, '1.0.0', 'SKILL.md'),
    `---\nname: work-execution\ndescription: Universal Work Engine skill\n---\n\nExecute Work Specifications.\n`,
  );
}

test('Capability Packages install Software Development, map roles, and prepare Work Engine workflows', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  ensureWorkExecutionSkill(ctx.paths.libraryRoot);
  await seedCosToEngineerOrg(page);
  await gotoRoute(page, '#/skills');
  await expect(page.getByRole('tab', { name: /Capability packages/i })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('tab', { name: /Capability packages/i }).click();
  await expect(page.getByTestId('capability-packages')).toBeVisible();

  const listed = await packages<{
    ok: boolean;
    packages: Array<{ slug: string; title: string }>;
    message?: string;
  }>(page, 'capabilityPackagesList');
  expect(listed.ok, listed.message).toBe(true);
  expect(listed.packages.some((item) => item.slug === 'software-development')).toBe(true);

  await page.locator('[data-testid="capability-package-item"][data-slug="software-development"]').click();
  await expect(page.getByTestId('capability-package-detail')).toHaveAttribute('data-slug', 'software-development');
  await expect(page.getByTestId('capability-package-deps')).toContainText(/work-execution|code_editing/i);
  await expect(page.getByTestId('capability-package-will-not')).toContainText(/Will not create employees|scripts|permissions/i);

  const inspected = await packages<{
    ok: boolean;
    plan: { roleMappings: Array<{ roleKey: string; employeeId?: string; status: string }>; readiness: { ready: boolean } };
  }>(page, 'capabilityPackagesInspect', { packageId: 'software-development' });
  expect(inspected.ok).toBe(true);
  expect(inspected.plan.roleMappings.some((item) => item.roleKey === 'implementer' && item.employeeId)).toBe(true);

  const installed = await packages<{ ok: boolean; status: string; message?: string }>(page, 'capabilityPackagesInstall', {
    packageId: 'software-development',
    approve: true,
    roleMappings: inspected.plan.roleMappings,
  });
  expect(installed.ok, installed.message).toBe(true);
  expect(installed.status).toMatch(/installed|pending_validation/);

  await page.locator('[data-testid="capability-package-item"][data-slug="research-publication"]').click();
  await page.locator('[data-testid="capability-package-item"][data-slug="software-development"]').click();
  await expect(page.locator('[data-testid="capability-package-item"][data-slug="software-development"]')).toHaveAttribute('data-installed', 'true');

  const workflow = await packages<{
    ok: boolean;
    request: string;
    policy: string;
    workKind: string;
    message?: string;
  }>(page, 'capabilityPackagesMaterialiseWorkflow', {
    packageId: 'software-development',
    workflowId: 'wf-software-feature',
  });
  expect(workflow.ok, workflow.message).toBe(true);
  expect(workflow.workKind).toBe('software');
  expect(workflow.policy).toBe('supervised');
  expect(workflow.request).toMatch(/software/i);

  const refused = await packages<{ ok: boolean }>(page, 'capabilityPackagesInstall', {
    packageId: 'software-development',
    approve: false,
  });
  expect(refused.ok).toBe(false);

  const impact = await packages<{
    ok: boolean;
    impact: { sharedSkillsRetained: string[] };
  }>(page, 'capabilityPackagesUninstallImpact', { packageId: 'software-development' });
  expect(impact.ok).toBe(true);
  expect(impact.impact.sharedSkillsRetained).toContain('work-execution');

  const registry = path.join(ctx.paths.libraryRoot, 'workforce', 'capability-packages', 'installed.json');
  expect(fs.existsSync(registry)).toBe(true);
  const stored = JSON.parse(fs.readFileSync(registry, 'utf8')) as { installs: Array<{ slug: string }> };
  expect(stored.installs.some((item) => item.slug === 'software-development')).toBe(true);

  const uninstalled = await packages<{ ok: boolean; message?: string }>(page, 'capabilityPackagesUninstall', {
    packageId: 'software-development',
    confirm: true,
  });
  expect(uninstalled.ok, uninstalled.message).toBe(true);
  expect(fs.existsSync(path.join(ctx.paths.libraryRoot, 'workforce', 'skills', 'work-execution', 'record.json'))).toBe(true);
});
