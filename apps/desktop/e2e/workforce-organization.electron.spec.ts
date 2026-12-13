import { test, expect, type Page } from '@playwright/test';
import { useMcc } from './harness/launch.js';

let page: Page;

const mcc = useMcc({ prefix: 'workforce-organization', fixture: 'workforce' });

test.beforeAll(() => {
  page = mcc.page;
});

async function launch() {
  page = await mcc.ctx.relaunch();
}

async function openOrganization() {
  await page.evaluate(() => {
    window.location.hash = '#/workforce';
  });
  await expect(page.getByRole('heading', { name: 'Workforce' })).toBeVisible();
  await page.getByRole('tab', { name: 'Organization', exact: true }).click();
}

test('organization tab creates a department, hires directly, saves a name, and keeps it after restart', async () => {
  test.setTimeout(120_000);
  await openOrganization();
  await page.getByRole('checkbox', { name: 'Show closed' }).check();
  await page.getByRole('checkbox', { name: 'Show closed' }).uncheck();

  await page.getByRole('tab', { name: 'Department', exact: true }).click();
  await page.getByPlaceholder('Engineering').fill('Editorial');
  await page.getByRole('button', { name: 'Add department' }).click();
  await expect(page.getByText('Editorial').first()).toBeVisible();

  await page.getByRole('tab', { name: 'Position', exact: true }).click();
  await page.getByPlaceholder('Software Engineer').fill('Editor');
  await page.getByRole('combobox', { name: /^Department/ }).selectOption({ label: 'Editorial' });
  await page.getByRole('button', { name: 'Add vacant position' }).click();
  await expect(page.getByText('Editor').first()).toBeVisible();

  await page.getByRole('tab', { name: 'Hire', exact: true }).click();
  await page.getByPlaceholder('Display name (optional)').fill('Ada');
  await page.getByRole('combobox', { name: /^Position/ }).selectOption({ label: 'Editor · Editorial' });
  await page.getByRole('button', { name: 'Hire', exact: true }).click();
  await page.getByRole('tab', { name: 'Departments', exact: true }).click();
  await expect(page.locator('.org-graph-card', { hasText: 'Ada' })).toBeVisible();

  await page.locator('.org-graph-card', { hasText: 'Ada' }).click();
  await page.getByLabel(/Display name/).fill('Ada Lovelace');
  await expect(page.getByText('Ada Lovelace').first()).toBeVisible();

  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('tab', { name: 'Hire', exact: true }).click();
  await page.getByPlaceholder('Display name (optional)').fill('Bea');
  await page.getByRole('combobox', { name: /^Position/ }).selectOption({ label: 'Editor · Editorial' });
  await page.getByRole('button', { name: 'Hire', exact: true }).click();
  await page.getByRole('tab', { name: 'Departments', exact: true }).click();
  await expect(page.locator('.org-graph-card', { hasText: 'Bea' })).toBeVisible();

  await page.getByRole('tab', { name: 'Reporting', exact: true }).click();
  await page.evaluate(() => {
    const source = [...document.querySelectorAll('.org-graph-card')].find((card) => card.textContent?.includes('Bea'));
    if (!source) throw new Error('Bea was not on the reporting chart.');
    source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: new DataTransfer() }));
  });
  await page.evaluate(() => {
    const target = [...document.querySelectorAll('.org-graph-card')].find((card) => card.textContent?.includes('Ada Lovelace'));
    if (!target) throw new Error('Ada was not on the reporting chart.');
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: new DataTransfer() }));
  });
  await page.getByRole('tab', { name: 'Directory', exact: true }).click();
  await page.getByPlaceholder('Search people and roles').fill('Ada');
  await page.locator('.workforce-org-directory').getByRole('button', { name: /Ada Lovelace/ }).click();
  await page.getByRole('button', { name: 'Open in Workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Organization' })).toHaveAttribute(
    'title',
    'Talk to people here. Create departments, roles, and hires under Organization.',
  );

  await launch();
  await openOrganization();
  const persisted = await page.evaluate(async () => {
    const result = await window.mmg.workforce.snapshot();
    if (!result.ok) return { ok: false as const, message: result.message };
    const desk = result.desk as {
      snapshot: {
        employees: Array<{ name?: string; title: string; reportsToEmployeeId?: string; id: string }>;
        units: Array<{ title: string }>;
      };
    };
    const ada = desk.snapshot.employees.find((employee) => employee.name === 'Ada Lovelace');
    const bea = desk.snapshot.employees.find((employee) => employee.name === 'Bea');
    return {
      ok: true as const,
      editorial: desk.snapshot.units.some((unit) => unit.title === 'Editorial'),
      ada: Boolean(ada),
      beaReportsToAda: bea?.reportsToEmployeeId === ada?.id,
    };
  });
  expect(persisted.ok).toBe(true);
  if (!persisted.ok) return;
  expect(persisted.editorial).toBe(true);
  expect(persisted.ada).toBe(true);
  expect(persisted.beaReportsToAda).toBe(true);
});
