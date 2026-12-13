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
const mcc = useMcc({ prefix: 'workforce-skills-projects', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('skill assignment appears on the employee (C9)', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;
  await openWorkspace(page);
  const { engineerId } = await seedCosToEngineerOrg(page);

  const created = await page.evaluate(async () => {
    return window.mmg.skills.create({
      id: 'e2e-release-note',
      markdown: `---
name: e2e-release-note
description: Write a short release note from supplied facts.
---

# Release note

Use only the facts the owner supplies.
`,
    });
  });
  expect(created.ok).toBe(true);

  const record = created.ok ? (created.record as { id?: string; currentVersion?: string; version?: string }) : {};
  const skillId = record.id ?? 'e2e-release-note';
  const version = record.currentVersion ?? record.version ?? '1.0.0';

  const assigned = await page.evaluate(async (input) => {
    return window.mmg.skills.assign({
      skillId: input.skillId,
      version: input.version,
      target: 'employee',
      targetId: input.engineerId,
    });
  }, { skillId, version, engineerId });
  expect(assigned.ok).toBe(true);

  const effective = await page.evaluate(async (id) => window.mmg.skills.effective({ employeeId: id }), engineerId);
  expect(effective.ok).toBe(true);
  if (effective.ok) {
    const skills = effective.skills as Array<{ id?: string; skillId?: string }>;
    expect(skills.some((item) => item.id === skillId || item.skillId === skillId)).toBe(true);
  }

  const listed = await page.evaluate(async () => window.mmg.skills.assignments());
  expect(listed.ok).toBe(true);
  if (listed.ok) {
    const rows = listed.assignments as Array<{ skillId?: string; targetId?: string }>;
    expect(rows.some((item) => item.skillId === skillId && item.targetId === engineerId)).toBe(true);
  }
});

test('assignment row opens the task page (C10)', async () => {
  test.setTimeout(90_000);
  const page = ctx.page;
  await openWorkspace(page);
  let desk = await workforceSnapshot(page);
  let cos = desk.snapshot.employees.find((item) => item.title === 'Chief of Staff');
  let engineer = desk.snapshot.employees.find((item) => item.title === 'Software Engineer');
  if (!cos || !engineer) {
    const seeded = await seedCosToEngineerOrg(page);
    cos = { id: seeded.cosId, title: 'Chief of Staff' };
    engineer = { id: seeded.engineerId, title: 'Software Engineer' };
  }

  const title = `Linked task ${Date.now()}`;
  desk = await workforceCommand(page, {
    action: 'delegate',
    title,
    supervisorId: cos!.id,
    assigneeId: engineer!.id,
    acceptanceCriteria: 'Open from Assignments.',
  });
  const taskId = desk.snapshot.tasks.find((item) => item.title === title)!.id;

  await refreshWorkforceUi(page);
  await openWorkspace(page);
  await selectEmployeeByTitle(page, 'Software Engineer');
  await page.getByTestId('workforce-side-assignments').click();
  await page.getByTestId(`workforce-assignment-${taskId}`).getByRole('link', { name: title }).click();
  await expect(page).toHaveURL(new RegExp(`#/tasks/${taskId}`));
});
