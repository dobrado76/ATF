import { expect, type Page } from '@playwright/test';
import { gotoWorkforce } from './launch.js';

export type DeskSnapshot = {
  units: Array<{ id: string; title?: string }>;
  positions: Array<{ id: string; title?: string; unitId?: string; templateKey?: string }>;
  employees: Array<{
    id: string;
    title: string;
    actorKind?: string;
    reportsToEmployeeId?: string;
    standingAuthority?: string[];
    preferredProviderId?: string;
    preferredModelId?: string;
    status?: string;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    status?: string;
    parentTaskId?: string;
    assignment?: {
      lifecycle?: string;
      assigneeEmployeeId?: string;
      supervisorEmployeeId?: string;
      requesterEmployeeId?: string;
    };
  }>;
  events: Array<{ id: string; title: string; category?: string; actorEmployeeId?: string }>;
  gaps?: Array<{ id: string; title: string; observedNeed?: string; status?: string }>;
};

export type Desk = {
  snapshot: DeskSnapshot;
  ctoConversations?: Array<{ id: string; employeeId: string; title: string; origin: string }>;
};

export type WorkforceResult =
  | { ok: true; desk: Desk; message?: string; reply?: string }
  | { ok: false; message: string };

export async function workforceCommandRaw(page: Page, input: Record<string, unknown>): Promise<WorkforceResult> {
  return page.evaluate(async (command) => window.mmg.workforce.command(command), input) as Promise<WorkforceResult>;
}

export async function workforceCommand(page: Page, input: Record<string, unknown>): Promise<Desk> {
  const result = await workforceCommandRaw(page, input);
  if (!result.ok) throw new Error(result.message);
  return result.desk;
}

export async function workforceSnapshot(page: Page): Promise<Desk> {
  const result = await page.evaluate(async () => window.mmg.workforce.snapshot());
  if (!result.ok) throw new Error(result.message);
  return result.desk as Desk;
}

/** Staff a Chief of Staff who can delegate, plus a Software Engineer who reports to them. */
export async function seedCosToEngineerOrg(page: Page): Promise<{
  unitId: string;
  cosId: string;
  engineerId: string;
}> {
  let desk = await workforceCommand(page, { action: 'createUnit', title: 'Product Engineering' });
  const unitId = desk.snapshot.units.at(-1)?.id;
  if (!unitId) throw new Error('Unit was not created.');

  desk = await workforceCommand(page, { action: 'applyTemplate', templateKey: 'chief_of_staff', unitId });
  const cosPositionId = desk.snapshot.positions.find((item) => item.templateKey === 'chief_of_staff')?.id
    ?? desk.snapshot.positions.at(-1)?.id;
  desk = await workforceCommand(page, { action: 'applyTemplate', templateKey: 'software_engineer', unitId });
  const engineerPositionId = desk.snapshot.positions.find((item) => item.templateKey === 'software_engineer')?.id
    ?? desk.snapshot.positions.at(-1)?.id;

  desk = await workforceCommand(page, {
    action: 'createEmployee',
    title: 'Chief of Staff',
    actorKind: 'virtual',
    unitId,
    positionId: cosPositionId,
    preferredProviderId: 'copilot',
    allowedCapabilities: ['plan', 'delegate', 'review'],
    standingAuthority: ['manage_organization', 'delegate_task', 'prepare_draft'],
  });
  const cosId = desk.snapshot.employees.find((item) => item.title === 'Chief of Staff')?.id;
  if (!cosId) throw new Error('Chief of Staff was not hired.');

  desk = await workforceCommand(page, {
    action: 'createEmployee',
    title: 'Software Engineer',
    actorKind: 'virtual',
    unitId,
    positionId: engineerPositionId,
    reportsToEmployeeId: cosId,
    preferredProviderId: 'copilot',
    allowedCapabilities: ['code', 'tests', 'review'],
    standingAuthority: [],
  });
  const engineerId = desk.snapshot.employees.find((item) => item.title === 'Software Engineer')?.id;
  if (!engineerId) throw new Error('Software Engineer was not hired.');

  await refreshWorkforceUi(page);
  await openWorkspace(page);
  return { unitId, cosId, engineerId };
}

/** Force the Workforce React state to reload from main (IPC mutations do not always broadcast). */
export async function refreshWorkforceUi(page: Page): Promise<void> {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await gotoWorkforce(page);
  await expect(page.getByTestId('workforce-page')).toBeVisible({ timeout: 30_000 });
}

export async function openWorkspace(page: Page): Promise<void> {
  await gotoWorkforce(page);
  await expect(page.getByTestId('workforce-page')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('workforce-tab-workspace').click();
}

export async function openOrganization(page: Page): Promise<void> {
  await gotoWorkforce(page);
  await expect(page.getByTestId('workforce-page')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('workforce-tab-organization').click();
}

/** Open Institution and a section tab (Health, Capabilities, …). */
export async function openInstitutionSection(
  page: Page,
  section:
    | 'health'
    | 'capabilities'
    | 'assumptions'
    | 'preferences'
    | 'learning'
    | 'constitution'
    | 'assessment'
    | 'succession',
): Promise<void> {
  await gotoWorkforce(page);
  await expect(page.getByTestId('workforce-page')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('workforce-tab-institution').click();
  await page.getByTestId(`workforce-institution-tab-${section}`).click();
}

/** Open Work and a section tab (Overview, Approvals, Inbox, Attention, Requests). */
export async function openWorkSection(
  page: Page,
  section: 'overview' | 'approvals' | 'inbox' | 'attention' | 'requests',
): Promise<void> {
  await gotoWorkforce(page);
  await expect(page.getByTestId('workforce-page')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('workforce-tab-work').click();
  await page.getByTestId(`workforce-work-tab-${section}`).click();
}

/** Open Test & Autonomy and a section tab. */
export async function openDashboardSection(
  page: Page,
  section:
    | 'dashboard'
    | 'planning'
    | 'opportunities'
    | 'scenarios'
    | 'experiments'
    | 'external'
    | 'resilience'
    | 'lab'
    | 'benchmarks'
    | 'competency'
    | 'research'
    | 'resources'
    | 'improvement',
): Promise<void> {
  await gotoWorkforce(page);
  await expect(page.getByTestId('workforce-page')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('workforce-tab-dashboard').click();
  await page.getByTestId(`workforce-dashboard-tab-${section}`).click();
}

export async function selectEmployeeByTitle(page: Page, title: string): Promise<void> {
  const card = page.getByTestId('workforce-people').getByRole('button', { name: new RegExp(title, 'i') }).first();
  await expect(card).toBeVisible({ timeout: 20_000 });
  await card.click();
  await expect(page.getByTestId('workforce-thread')).toContainText(title);
}
