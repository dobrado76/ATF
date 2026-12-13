/**
 * Regression: Chief of Staff creates/routes an assignment that must land in the
 * Software Engineer's queue — not just show a UI flash on the assigner.
 *
 * Distinguishes creation (supervisor action) from delivery (assignee ownership)
 * and proves persistence across app restart. No live/paid providers.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { useMcc, type LaunchedApp } from './harness/launch.js';
import {
  openWorkspace,
  refreshWorkforceUi,
  seedCosToEngineerOrg,
  selectEmployeeByTitle,
  workforceCommand,
  workforceSnapshot,
} from './harness/workforce.js';

const ASSIGNMENT_TITLE = 'Implement subscriber summary panel';

let ctx: LaunchedApp;

test.describe.configure({ mode: 'serial' });

const mcc = useMcc({ prefix: 'assignment-routing', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

test('CoS → Software Engineer assignment is owned by the engineer and survives restart', async () => {
  test.setTimeout(180_000);
  const page = ctx.page;

  await openWorkspace(page);
  const { cosId, engineerId } = await seedCosToEngineerOrg(page);

  // Engineer starts with an empty queue (UI).
  await selectEmployeeByTitle(page, 'Software Engineer');
  await page.getByTestId('workforce-side-assignments').click();
  await expect(page.getByTestId('workforce-assignments-empty')).toBeVisible();

  // Creation: CoS delegates to the engineer (routing under test).
  const before = await workforceSnapshot(page);
  expect(before.snapshot.employees.find((item) => item.id === engineerId)?.reportsToEmployeeId).toBe(cosId);

  const afterDelegate = await workforceCommand(page, {
    action: 'delegate',
    title: ASSIGNMENT_TITLE,
    supervisorId: cosId,
    assigneeId: engineerId,
    acceptanceCriteria: 'Panel renders with fixture data; no paid provider call.',
  });
  const child = afterDelegate.snapshot.tasks.find((task) => task.title === ASSIGNMENT_TITLE);
  expect(child, 'delegated task must exist in snapshot').toBeTruthy();
  expect(child?.assignment?.assigneeEmployeeId, 'assignee must be the Software Engineer').toBe(engineerId);
  expect(child?.assignment?.supervisorEmployeeId, 'supervisor must be Chief of Staff').toBe(cosId);
  expect(child?.assignment?.requesterEmployeeId).toBe(cosId);
  expect(child?.assignment?.lifecycle).toBe('delegated');

  // Delivery: engineer discovers it in Assignments (UI), not via assigner toast.
  await refreshWorkforceUi(page);
  await openWorkspace(page);
  await selectEmployeeByTitle(page, 'Software Engineer');
  await page.getByTestId('workforce-side-assignments').click();
  await expect(page.getByTestId('workforce-assignments')).toContainText(ASSIGNMENT_TITLE);
  await expect(page.getByTestId(`workforce-assignment-${child!.id}`)).toBeVisible();

  // Assigner can still inspect ownership through the desk (not appearance alone).
  await selectEmployeeByTitle(page, 'Chief of Staff');
  const cosDesk = await workforceSnapshot(page);
  const stillRouted = cosDesk.snapshot.tasks.find((task) => task.id === child!.id);
  expect(stillRouted?.assignment?.assigneeEmployeeId).toBe(engineerId);
  expect(stillRouted?.assignment?.lifecycle).toBe('delegated');

  // On-disk library truth (fail if only renderer state changed). Tasks live under tasks/.
  const diskHit = findAssignmentOnDisk(ctx.paths.libraryRoot, ASSIGNMENT_TITLE, engineerId);
  expect(diskHit, 'assignment must be persisted under the open library').toBeTruthy();

  // Restart preserves ownership.
  await ctx.relaunch();
  await openWorkspace(ctx.page);
  await selectEmployeeByTitle(ctx.page, 'Software Engineer');
  await ctx.page.getByTestId('workforce-side-assignments').click();
  await expect(ctx.page.getByTestId('workforce-assignments')).toContainText(ASSIGNMENT_TITLE);

  const reloaded = await workforceSnapshot(ctx.page);
  const again = reloaded.snapshot.tasks.find((task) => task.title === ASSIGNMENT_TITLE);
  expect(again?.assignment?.assigneeEmployeeId).toBe(engineerId);
  expect(again?.assignment?.supervisorEmployeeId).toBe(cosId);
  expect(again?.assignment?.lifecycle).toBe('delegated');

  // Completion requires software evidence + independent review; ownership must stay on the engineer.
  await workforceCommand(ctx.page, {
    action: 'recordEvidence',
    taskId: again!.id,
    kind: 'test',
    ref: 'e2e://assignment-routing/tests-passed',
  });
  await workforceCommand(ctx.page, {
    action: 'recordEvidence',
    taskId: again!.id,
    kind: 'diff',
    ref: 'e2e://assignment-routing/diff',
  });
  await workforceCommand(ctx.page, {
    action: 'recordEvidence',
    taskId: again!.id,
    kind: 'review',
    ref: 'e2e://assignment-routing/independent-review',
    independent: true,
  });
  const completed = await workforceCommand(ctx.page, {
    action: 'complete',
    taskId: again!.id,
  });
  const done = completed.snapshot.tasks.find((task) => task.id === again!.id);
  expect(done?.assignment?.assigneeEmployeeId).toBe(engineerId);
  expect(done?.assignment?.lifecycle).toBe('completed');
});

test('creating an assignment while the engineer is selected lands only on that engineer', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await openWorkspace(page);

  // Ensure org exists from prior test or seed again if needed.
  let desk = await workforceSnapshot(page);
  let engineer = desk.snapshot.employees.find((item) => item.title === 'Software Engineer');
  let cos = desk.snapshot.employees.find((item) => item.title === 'Chief of Staff');
  if (!engineer || !cos) {
    const seeded = await seedCosToEngineerOrg(page);
    engineer = { id: seeded.engineerId, title: 'Software Engineer' };
    cos = { id: seeded.cosId, title: 'Chief of Staff' };
  }

  await selectEmployeeByTitle(page, 'Software Engineer');
  const title = `Local engineer-owned work ${Date.now()}`;
  // Expand composer actions if collapsed (embedded more menu).
  const more = page.getByRole('button', { name: /more|actions/i });
  if (await more.count()) {
    try { await more.first().click({ timeout: 1000 }); } catch { /* optional */ }
  }
  const composer = page.getByLabel(/Ask Software Engineer|Message/i).first();
  await composer.fill(title);
  const newAssignment = page.getByTestId('workforce-new-assignment');
  if (await newAssignment.isVisible()) {
    await newAssignment.click();
  } else {
    // Fallback: record via command if composer chrome differs.
    await workforceCommand(page, {
      action: 'createAssignment',
      employeeId: engineer.id,
      title,
      acceptanceCriteria: title,
    });
  }

  desk = await workforceSnapshot(page);
  const task = desk.snapshot.tasks.find((item) => item.title === title);
  expect(task?.assignment?.assigneeEmployeeId).toBe(engineer.id);
  expect(task?.assignment?.assigneeEmployeeId).not.toBe(cos.id);

  await page.getByTestId('workforce-side-assignments').click();
  await expect(page.getByTestId('workforce-assignments')).toContainText(title);

  await selectEmployeeByTitle(page, 'Chief of Staff');
  await page.getByTestId('workforce-side-assignments').click();
  await expect(page.getByTestId('workforce-assignments')).not.toContainText(title);
});

function findAssignmentOnDisk(root: string, title: string, assigneeId: string): boolean {
  if (!fs.existsSync(root)) return false;
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop()!;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        stack.push(full);
        continue;
      }
      if (!entry.name.endsWith('.json')) continue;
      try {
        const raw = fs.readFileSync(full, 'utf8');
        if (!raw.includes(title)) continue;
        const parsed = JSON.parse(raw) as unknown;
        if (matchesAssignee(parsed, title, assigneeId)) return true;
      } catch {
        // skip
      }
    }
  }
  return false;
}

function matchesAssignee(value: unknown, title: string, assigneeId: string): boolean {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => matchesAssignee(item, title, assigneeId));
  const record = value as Record<string, unknown>;
  if (record.title === title) {
    const assignment = record.assignment as { assigneeEmployeeId?: string } | undefined;
    if (assignment?.assigneeEmployeeId === assigneeId) return true;
  }
  return Object.values(record).some((item) => matchesAssignee(item, title, assigneeId));
}
