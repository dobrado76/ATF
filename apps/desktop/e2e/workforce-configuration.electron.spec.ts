import { test, expect } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';
import {
  openWorkspace,
  seedCosToEngineerOrg,
  workforceCommand,
  workforceCommandRaw,
  workforceSnapshot,
} from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'workforce-configuration', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('preferred model persists after restart (C3)', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;
  await openWorkspace(page);
  const { engineerId } = await seedCosToEngineerOrg(page);

  await workforceCommand(page, {
    action: 'updateEmployee',
    employeeId: engineerId,
    preferredProviderId: 'copilot',
    preferredModelId: 'e2e-model-composer',
  });
  let desk = await workforceSnapshot(page);
  expect(desk.snapshot.employees.find((item) => item.id === engineerId)?.preferredModelId).toBe('e2e-model-composer');

  await ctx.relaunch();
  await openWorkspace(ctx.page);
  desk = await workforceSnapshot(ctx.page);
  expect(desk.snapshot.employees.find((item) => item.id === engineerId)?.preferredModelId).toBe('e2e-model-composer');
});

test('reparent changes reporting line and who may delegate (C4)', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await openWorkspace(page);
  let desk = await workforceSnapshot(page);
  let cos = desk.snapshot.employees.find((item) => item.title === 'Chief of Staff');
  let engineer = desk.snapshot.employees.find((item) => item.title === 'Software Engineer');
  if (!cos || !engineer) {
    const seeded = await seedCosToEngineerOrg(page);
    cos = { id: seeded.cosId, title: 'Chief of Staff' };
    engineer = { id: seeded.engineerId, title: 'Software Engineer' };
    desk = await workforceSnapshot(page);
  }
  const unitId = desk.snapshot.units[0]?.id;
  expect(unitId).toBeTruthy();

  desk = await workforceCommand(page, { action: 'applyTemplate', templateKey: 'operations_assistant', unitId });
  const pmSeat = desk.snapshot.positions.find((item) => item.templateKey === 'operations_assistant')?.id;
  desk = await workforceCommand(page, {
    action: 'createEmployee',
    title: 'Project Manager',
    actorKind: 'virtual',
    unitId,
    positionId: pmSeat,
    reportsToEmployeeId: cos!.id,
    preferredProviderId: 'copilot',
    allowedCapabilities: ['plan', 'delegate'],
    standingAuthority: ['delegate_task', 'prepare_draft'],
  });
  const pmId = desk.snapshot.employees.find((item) => item.title === 'Project Manager')?.id;
  expect(pmId).toBeTruthy();

  // Lift the PM out of Cos's chain so Cos is no longer an ancestor of the engineer.
  await workforceCommand(page, { action: 'reparent', employeeId: pmId, reportsToEmployeeId: '' });
  await workforceCommand(page, {
    action: 'reparent',
    employeeId: engineer!.id,
    reportsToEmployeeId: pmId,
  });
  desk = await workforceSnapshot(page);
  expect(desk.snapshot.employees.find((item) => item.id === engineer!.id)?.reportsToEmployeeId).toBe(pmId);
  expect(desk.snapshot.employees.find((item) => item.id === pmId)?.reportsToEmployeeId).toBeUndefined();

  const refused = await workforceCommandRaw(page, {
    action: 'delegate',
    title: 'Should fail from old manager',
    supervisorId: cos!.id,
    assigneeId: engineer!.id,
    acceptanceCriteria: 'x',
  });
  expect(refused.ok).toBe(false);
  expect(refused.ok === false && /does not report/i.test(refused.message)).toBe(true);
  desk = await workforceSnapshot(page);
  expect(desk.snapshot.tasks.some((item) => item.title === 'Should fail from old manager')).toBe(false);

  const accepted = await workforceCommand(page, {
    action: 'delegate',
    title: 'Delegated by new manager',
    supervisorId: pmId,
    assigneeId: engineer!.id,
    acceptanceCriteria: 'Routed after reparent.',
  });
  const task = accepted.snapshot.tasks.find((item) => item.title === 'Delegated by new manager');
  expect(task?.assignment?.assigneeEmployeeId).toBe(engineer!.id);
  expect(task?.assignment?.supervisorEmployeeId).toBe(pmId);
});
