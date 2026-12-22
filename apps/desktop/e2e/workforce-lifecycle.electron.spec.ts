import { test, expect } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';
import {
  openWorkspace,
  refreshWorkforceUi,
  seedCosToEngineerOrg,
  selectEmployeeByTitle,
  workforceCommand,
  workforceCommandRaw,
  workforceSnapshot,
} from './harness/workforce.js';

let ctx: LaunchedApp;
let cosId = '';
let engineerId = '';
let secondEngineerId = '';

const mcc = useMcc({ prefix: 'workforce-lifecycle', fixture: 'workforce' });

test.beforeAll(async () => {
  ctx = mcc.ctx;
  await openWorkspace(ctx.page);
  const seeded = await seedCosToEngineerOrg(ctx.page);
  cosId = seeded.cosId;
  engineerId = seeded.engineerId;

  let desk = await workforceSnapshot(ctx.page);
  desk = await workforceCommand(ctx.page, {
    action: 'applyTemplate',
    templateKey: 'software_engineer',
    unitId: seeded.unitId,
  });
  const seat = desk.snapshot.positions.filter((item) => item.templateKey === 'software_engineer').at(-1)?.id;
  desk = await workforceCommand(ctx.page, {
    action: 'createEmployee',
    title: 'Second Engineer',
    actorKind: 'virtual',
    unitId: seeded.unitId,
    positionId: seat,
    reportsToEmployeeId: cosId,
    preferredProviderId: 'copilot',
    allowedCapabilities: ['code', 'tests'],
    standingAuthority: [],
  });
  secondEngineerId = desk.snapshot.employees.find((item) => item.title === 'Second Engineer')?.id ?? '';
});

test('pause, resume, and cancel update lifecycle and the assignment row (C5)', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;
  const title = `Lifecycle task ${Date.now()}`;
  let desk = await workforceCommand(page, {
    action: 'delegate',
    title,
    supervisorId: cosId,
    assigneeId: engineerId,
    acceptanceCriteria: 'Lifecycle transitions.',
  });
  const taskId = desk.snapshot.tasks.find((item) => item.title === title)!.id;

  desk = await workforceCommand(page, { action: 'intervene', kind: 'pause', taskId });
  expect(desk.snapshot.tasks.find((item) => item.id === taskId)?.assignment?.lifecycle).toBe('paused');

  await refreshWorkforceUi(page);
  await openWorkspace(page);
  await selectEmployeeByTitle(page, 'Software Engineer');
  await page.getByTestId('workforce-side-assignments').click();
  await expect(page.getByTestId(`workforce-assignment-${taskId}`)).toHaveAttribute('data-assignment-lifecycle', /Paused/i);

  desk = await workforceCommand(page, { action: 'intervene', kind: 'resume', taskId });
  expect(desk.snapshot.tasks.find((item) => item.id === taskId)?.assignment?.lifecycle).toBe('accepted');

  desk = await workforceCommand(page, { action: 'intervene', kind: 'cancel', taskId });
  expect(desk.snapshot.tasks.find((item) => item.id === taskId)?.assignment?.lifecycle).toBe('canceled');
});

test('reassign moves ownership between engineers (C6)', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;
  const title = `Reassign task ${Date.now()}`;
  let desk = await workforceCommand(page, {
    action: 'delegate',
    title,
    supervisorId: cosId,
    assigneeId: engineerId,
    acceptanceCriteria: 'Reassign.',
  });
  const taskId = desk.snapshot.tasks.find((item) => item.title === title)!.id;

  desk = await workforceCommand(page, {
    action: 'intervene',
    kind: 'reassign',
    taskId,
    assigneeEmployeeId: secondEngineerId,
  });
  expect(desk.snapshot.tasks.find((item) => item.id === taskId)?.assignment?.assigneeEmployeeId).toBe(secondEngineerId);

  await refreshWorkforceUi(page);
  await openWorkspace(page);
  await selectEmployeeByTitle(page, 'Software Engineer');
  await page.getByTestId('workforce-side-assignments').click();
  await expect(page.getByTestId('workforce-assignments')).not.toContainText(title);

  await selectEmployeeByTitle(page, 'Second Engineer');
  await page.getByTestId('workforce-side-assignments').click();
  await expect(page.getByTestId('workforce-assignments')).toContainText(title);
});

test('blocker and duplicate gap stay correlated (C7)', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;
  const title = `Blocked work ${Date.now()}`;
  let desk = await workforceCommand(page, {
    action: 'delegate',
    title,
    supervisorId: cosId,
    assigneeId: engineerId,
    acceptanceCriteria: 'Blocker.',
  });
  const taskId = desk.snapshot.tasks.find((item) => item.title === title)!.id;

  desk = await workforceCommand(page, {
    action: 'noteBlocker',
    taskId,
    employeeId: engineerId,
    title: 'Waiting on API key',
  });
  expect(desk.snapshot.tasks.find((item) => item.id === taskId)?.assignment?.lifecycle).toBe('blocked');

  const need = 'Need a skill that writes a release checklist from a fixture brief.';
  desk = await workforceCommand(page, {
    action: 'reportGap',
    title: 'Missing release checklist skill',
    observedNeed: need,
    reporterEmployeeId: engineerId,
    affectedAssignmentIds: [taskId],
  });
  const gapCount = desk.snapshot.gaps?.length ?? 0;
  expect(gapCount).toBeGreaterThan(0);
  const firstId = desk.snapshot.gaps?.[0]?.id;

  desk = await workforceCommand(page, {
    action: 'reportGap',
    title: 'Missing release checklist skill',
    observedNeed: need,
    reporterEmployeeId: engineerId,
    affectedAssignmentIds: [taskId],
  });
  expect(desk.snapshot.gaps?.length).toBe(gapCount);
  expect(desk.snapshot.gaps?.some((gap) => gap.id === firstId)).toBe(true);
});

test('delegation outside the reporting line creates no task (C8)', async () => {
  const page = ctx.page;
  const refused = await workforceCommandRaw(page, {
    action: 'delegate',
    title: 'Upward refuse',
    supervisorId: engineerId,
    assigneeId: cosId,
    acceptanceCriteria: 'Must not exist.',
  });
  expect(refused.ok).toBe(false);
  const desk = await workforceSnapshot(page);
  expect(desk.snapshot.tasks.some((item) => item.title === 'Upward refuse')).toBe(false);
});
