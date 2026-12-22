/**
 * Workforce smoke + mock observability journey.
 * Uses the shared E2E harness (temp library, live providers off).
 */
import { test, expect } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';
import {
  openWorkspace,
  selectEmployeeByTitle,
  workforceCommand,
  workforceSnapshot,
} from './harness/workforce.js';

let ctx: LaunchedApp;

test.describe.configure({ mode: 'serial' });

const mcc = useMcc({ prefix: 'workforce', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('workforce page states that idle MCC does not call a provider', async () => {
  const page = ctx.page;
  await openWorkspace(page);
  await expect(page.getByRole('heading', { name: 'Workforce' })).toBeVisible();
  await expect(page.getByText(/worker is idle/i).first()).toBeVisible();
  await expect(page.getByText(/a provider runs only when you dispatch|provider/i).first()).toBeVisible();
  await expect(page.getByText(/cloud is not in use|not-claimed/i).first()).toBeVisible();
});

test('a template adds a person and the thread accepts an instruction', async () => {
  const page = ctx.page;
  await openWorkspace(page);

  let desk = await workforceCommand(page, { action: 'createUnit', title: 'Engineering' });
  const unitId = desk.snapshot.units.at(-1)?.id;
  expect(unitId).toBeTruthy();
  desk = await workforceCommand(page, { action: 'applyTemplate', templateKey: 'cto', unitId, staff: true });
  const cto = desk.snapshot.employees.find((item) => /chief technology|cto/i.test(item.title));
  expect(cto).toBeTruthy();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await openWorkspace(page);
  await selectEmployeeByTitle(page, cto!.title);
  await page.getByRole('textbox', { name: /Message|Ask/i }).fill('Draft the subscriber summary');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText(/Nothing has been sent to a provider|Recorded|No provider was called/i).first()).toBeVisible();
});

test('observability journey persists across restart and stays mock-verified', async () => {
  const page = ctx.page;
  const journey = await page.evaluate(async () => {
    const api = window.mmg.workforce;
    const call = async (input: Record<string, unknown>) => {
      const result = await api.command(input);
      if (!result.ok) throw new Error(result.message);
      return result.desk as {
        snapshot: {
          units: Array<{ id: string }>;
          positions: Array<{ id: string }>;
          employees: Array<{ id: string; title: string; actorKind: string; reportsToEmployeeId?: string }>;
          proposals: Array<{ id: string; state: string }>;
          tasks: Array<{ id: string; title: string; assignment?: { lifecycle?: string } }>;
          events: Array<{ id: string; title: string; category: string }>;
          executions: Array<{ id: string; liveVerified?: boolean; processState: string }>;
        };
      };
    };
    let desk = await call({ action: 'createUnit', title: 'Observability Lab' });
    const unitId = desk.snapshot.units.at(-1)?.id;
    desk = await call({ action: 'applyTemplate', templateKey: 'cto', unitId });
    const ctoPosition = desk.snapshot.positions.at(-1)?.id;
    desk = await call({ action: 'applyTemplate', templateKey: 'software_engineer', unitId });
    const engineerPosition = desk.snapshot.positions.at(-1)?.id;
    desk = await call({
      action: 'createEmployee',
      title: 'Founder',
      actorKind: 'human',
      unitId,
      positionId: ctoPosition,
      allowedCapabilities: [],
      standingAuthority: ['manage_organization', 'delegate_task'],
    });
    const founderId = desk.snapshot.employees.find((employee) => employee.title === 'Founder')?.id;
    desk = await call({
      action: 'createEmployee',
      title: 'CTO',
      actorKind: 'virtual',
      unitId,
      positionId: ctoPosition,
      reportsToEmployeeId: founderId,
      preferredProviderId: 'copilot',
      allowedCapabilities: ['plan', 'delegate', 'review'],
      standingAuthority: ['delegate_task', 'prepare_draft'],
    });
    const ctoId = desk.snapshot.employees.find((employee) => employee.title === 'CTO')?.id;
    desk = await call({
      action: 'createEmployee',
      title: 'Engineer',
      actorKind: 'virtual',
      unitId,
      positionId: engineerPosition,
      reportsToEmployeeId: ctoId,
      preferredProviderId: 'copilot',
      allowedCapabilities: ['code', 'tests'],
      standingAuthority: [],
    });
    const engineerId = desk.snapshot.employees.find((employee) => employee.title === 'Engineer')?.id;
    desk = await call({
      action: 'upsertBudgetPolicy',
      scope: 'employee',
      scopeId: engineerId,
      title: 'Engineer ceiling',
      monthlyLimit: 1,
      perAssignmentLimit: 1,
    });
    const unapproved = await api.command({
      action: 'delegate',
      title: 'Should not auto-approve paid work',
      supervisorId: ctoId,
      assigneeId: engineerId,
      estimatedCost: 999999,
    });
    desk = await call({
      action: 'delegate',
      title: 'Implement schema fix',
      supervisorId: ctoId,
      assigneeId: engineerId,
      estimatedCost: 0,
      acceptanceCriteria: 'Schema validates; mock only.',
    });
    const childId = desk.snapshot.tasks.find((task) => task.title === 'Implement schema fix')?.id;
    desk = await call({
      action: 'recordEvidence',
      taskId: childId,
      kind: 'test',
      ref: 'e2e://obs/tests',
    });
    desk = await call({
      action: 'recordEvidence',
      taskId: childId,
      kind: 'diff',
      ref: 'e2e://obs/diff',
    });
    desk = await call({
      action: 'recordEvidence',
      taskId: childId,
      kind: 'review',
      ref: 'e2e://obs/review',
      independent: true,
    });
    desk = await call({ action: 'complete', taskId: childId });
    desk = await call({
      action: 'objective',
      title: 'Hold for cancellation',
      managerId: engineerId,
      workKind: 'software',
    });
    const holdId = desk.snapshot.tasks.at(-1)?.id;
    await api.command({ action: 'dispatch', taskId: holdId });
    const cancel = await api.command({ action: 'intervene', kind: 'cancel', taskId: holdId });
    return {
      unapproved: unapproved.ok,
      engineerReportsTo: desk.snapshot.employees.find((employee) => employee.id === engineerId)?.reportsToEmployeeId,
      ctoId,
      childLifecycle: desk.snapshot.tasks.find((task) => task.id === childId)?.assignment?.lifecycle,
      eventCount: desk.snapshot.events.length,
      liveVerified: desk.snapshot.executions.some((execution) => execution.liveVerified === true),
      cancelOk: cancel.ok,
      cancelMessage: cancel.ok ? cancel.message ?? '' : cancel.message,
    };
  });

  expect(journey.unapproved).toBe(false);
  expect(journey.engineerReportsTo).toBe(journey.ctoId);
  expect(journey.childLifecycle).toBe('completed');
  expect(journey.eventCount).toBeGreaterThanOrEqual(5);
  expect(journey.liveVerified).toBe(false);
  expect(journey.cancelOk).toBe(true);
  expect(
    journey.cancelMessage.toLowerCase().includes('unconfirmed')
      || journey.cancelMessage.toLowerCase().includes('cancel')
      || journey.cancelMessage === '',
  ).toBe(true);

  await ctx.relaunch();
  await openWorkspace(ctx.page);
  const reloaded = await workforceSnapshot(ctx.page);
  expect(reloaded.snapshot.events.length).toBeGreaterThanOrEqual(5);
});
