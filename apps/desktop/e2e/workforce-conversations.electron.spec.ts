import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { useMcc, type LaunchedApp } from './harness/launch.js';
import {
  openWorkspace,
  refreshWorkforceUi,
  seedCosToEngineerOrg,
  selectEmployeeByTitle,
  workforceCommand,
  workforceSnapshot,
} from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'workforce-conversations', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('CTO conversation create, rename, restart, and delete (C1)', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await openWorkspace(page);
  const { cosId } = await seedCosToEngineerOrg(page);

  const created = await workforceCommand(page, {
    action: 'createConversation',
    employeeId: cosId,
    origin: 'desktop',
    title: 'E2E planning thread',
  });
  const conversation = created.ctoConversations?.find((item) => item.title === 'E2E planning thread');
  expect(conversation?.employeeId).toBe(cosId);

  await workforceCommand(page, {
    action: 'renameConversation',
    conversationId: conversation!.id,
    title: 'Renamed planning thread',
  });

  const diskList = path.join(ctx.paths.libraryRoot, 'workforce', 'cto-conversations.json');
  expect(fs.existsSync(diskList)).toBe(true);
  expect(fs.readFileSync(diskList, 'utf8')).toContain('Renamed planning thread');

  await ctx.relaunch();
  await openWorkspace(ctx.page);
  await selectEmployeeByTitle(ctx.page, 'Chief of Staff');
  await expect(ctx.page.getByLabel('Choose conversation')).toContainText('Renamed planning thread');

  const afterRestart = await workforceSnapshot(ctx.page);
  const kept = afterRestart.ctoConversations?.find((item) => item.id === conversation!.id);
  expect(kept?.title).toBe('Renamed planning thread');

  // Need a second conversation so delete is allowed (UI and service keep at least one).
  await workforceCommand(ctx.page, {
    action: 'createConversation',
    employeeId: cosId,
    origin: 'desktop',
    title: 'Spare thread',
  });
  await workforceCommand(ctx.page, {
    action: 'deleteConversation',
    conversationId: conversation!.id,
  });
  const afterDelete = await workforceSnapshot(ctx.page);
  expect(afterDelete.ctoConversations?.some((item) => item.id === conversation!.id)).toBe(false);
  expect(fs.readFileSync(diskList, 'utf8')).not.toContain('Renamed planning thread');
});

test('say to a non-delegating engineer records ownership without a provider (C2)', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;
  await openWorkspace(page);
  let desk = await workforceSnapshot(page);
  let engineer = desk.snapshot.employees.find((item) => item.title === 'Software Engineer');
  if (!engineer) {
    await seedCosToEngineerOrg(page);
    desk = await workforceSnapshot(page);
    engineer = desk.snapshot.employees.find((item) => item.title === 'Software Engineer');
  }
  expect(engineer).toBeTruthy();

  const title = `Engineer-owned instruction ${Date.now()}`;
  const after = await workforceCommand(page, {
    action: 'say',
    employeeId: engineer!.id,
    text: title,
  });
  const task = after.snapshot.tasks.find((item) => item.title === title);
  expect(task?.assignment?.assigneeEmployeeId).toBe(engineer!.id);
  expect(task?.assignment?.lifecycle).toBe('accepted');
  expect(after.snapshot.events.some((item) => /Nothing has been sent to a provider|No provider was called/i.test(item.title))).toBe(true);

  await refreshWorkforceUi(page);
  await openWorkspace(page);
  await selectEmployeeByTitle(page, 'Software Engineer');
  await page.getByTestId('workforce-side-assignments').click();
  await expect(page.getByTestId('workforce-assignments')).toContainText(title);
});
