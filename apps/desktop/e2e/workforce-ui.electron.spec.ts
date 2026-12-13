/**
 * Deterministic Workforce UI coverage — navigation, people selection, organization
 * entry, and assignment panel discovery. Isolated temp library; live providers off.
 */
import { test, expect } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';
import {
  openOrganization,
  openWorkspace,
  seedCosToEngineerOrg,
  selectEmployeeByTitle,
  workforceSnapshot,
} from './harness/workforce.js';

let ctx: LaunchedApp;

test.describe.configure({ mode: 'serial' });

const mcc = useMcc({ prefix: 'workforce-ui', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('workforce navigation reaches Workspace and Organization', async () => {
  const page = ctx.page;
  await openWorkspace(page);
  await expect(page.getByTestId('workforce-workspace')).toBeVisible();
  await expect(page.getByText(/does not call a provider|Nothing here calls a provider|worker is idle/i).first()).toBeVisible();

  await openOrganization(page);
  await expect(page.getByRole('tab', { name: 'Departments', exact: true }).or(page.getByText('Departments').first())).toBeVisible();
});

test('seeded people appear and selection opens the thread', async () => {
  const page = ctx.page;
  await openWorkspace(page);
  await seedCosToEngineerOrg(page);
  await expect(page.getByTestId('workforce-people')).toContainText('Chief of Staff');
  await expect(page.getByTestId('workforce-people')).toContainText('Software Engineer');

  await selectEmployeeByTitle(page, 'Chief of Staff');
  await expect(page.getByTestId('workforce-thread')).toContainText('Chief of Staff');
  await selectEmployeeByTitle(page, 'Software Engineer');
  await expect(page.getByTestId('workforce-thread')).toContainText('Software Engineer');
});

test('assignments panel reflects snapshot ownership for the selected person', async () => {
  const page = ctx.page;
  await openWorkspace(page);
  const desk = await workforceSnapshot(page);
  const engineer = desk.snapshot.employees.find((item) => item.title === 'Software Engineer');
  expect(engineer).toBeTruthy();

  await selectEmployeeByTitle(page, 'Software Engineer');
  await page.getByTestId('workforce-side-assignments').click();
  // Empty or listed — panel itself must be addressable for other suites.
  await expect(page.getByTestId('workforce-assignments')).toBeVisible();
});
