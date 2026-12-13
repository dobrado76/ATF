import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), getAppPath: () => process.cwd() },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
  shell: { openPath: async () => '' },
}));

vi.mock('./cursorAgent.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./cursorAgent.js')>();
  return {
    ...actual,
    locateAgent: () => ({
      command: 'agent',
      source: 'test-mock',
      detail: 'Mocked Cursor agent for deterministic queue-order tests',
    }),
  };
});

vi.mock('./engineerWorkspace.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./engineerWorkspace.js')>();
  return {
    ...actual,
    createWorkspace: vi.fn(async (_repo: string, taskId: string, title: string) => {
      const ws = {
        taskId,
        worktree: path.join(os.tmpdir(), `fake-wt-${taskId}`),
        branch: `wf/test-${taskId.slice(-6)}`,
        base: 'deadbeef',
        title,
        fixRounds: 0,
      };
      actual.saveWorkspace(ws);
      return ws;
    }),
    removeWorkspace: vi.fn(async (_repo: string, workspace: { taskId: string }) => {
      actual.saveWorkspace({ taskId: workspace.taskId, remove: true });
    }),
  };
});

const { libraryService } = await import('../libraryService.js');
const { workforceService, __testEngineerQueue, __testPendingCtoTurns } = await import('./workforceService.js');
const { saveWorkspace } = await import('./engineerWorkspace.js');

const roots: string[] = [];
// Private run-state file so parallel test files on Windows do not collide.
process.env.MMG_WORKFORCE_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-queue-order-state-'));

function openLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-queue-order-'));
  roots.push(root);
  initLibrary({ root, name: 'Queue order test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  return root;
}

afterEach(() => {
  __testEngineerQueue.clear();
  __testPendingCtoTurns.resetRecovered();
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function staffCtoAndEngineer(): { ctoId: string; engineerId: string } {
  const unitRes = workforceService.command({ action: 'createUnit', title: 'Engineering' });
  if (!unitRes.ok) throw new Error(unitRes.message);
  const unitId = (unitRes.desk as { snapshot: { units: Array<{ id: string }> } }).snapshot.units[0]?.id ?? '';

  const ctoRes = workforceService.command({ action: 'applyTemplate', templateKey: 'cto', unitId, staff: true });
  if (!ctoRes.ok) throw new Error(ctoRes.message);
  const ctoId = (ctoRes.desk as { snapshot: { employees: Array<{ id: string }> } }).snapshot.employees[0]?.id ?? '';

  const engRes = workforceService.command({ action: 'applyTemplate', templateKey: 'software_engineer', unitId, staff: true });
  if (!engRes.ok) throw new Error(engRes.message);
  const employees = (engRes.desk as { snapshot: { employees: Array<{ id: string }> } }).snapshot.employees;
  const engineerId = employees.find((e) => e.id !== ctoId)?.id ?? '';

  return { ctoId, engineerId };
}

function createTask(employeeId: string, title: string): string {
  const res = workforceService.command({
    action: 'createAssignment',
    employeeId,
    title,
    acceptanceCriteria: `Deliver ${title}`,
  });
  if (!res.ok) throw new Error(res.message);
  const tasks = (res.desk as { snapshot: { tasks: Array<{ id: string; title: string }> } }).snapshot.tasks;
  const created = [...tasks].reverse().find((t) => t.title === title);
  if (!created) throw new Error(`Task not created: ${title}`);
  return created.id;
}

function attachReviewWorkspace(taskId: string, title: string): void {
  saveWorkspace({
    taskId,
    worktree: path.join(os.tmpdir(), `fake-wt-${taskId}`),
    branch: `wf/test-${taskId.slice(-6)}`,
    base: 'deadbeef',
    title,
  });
  const reviewed = workforceService.command({
    action: 'importReview',
    taskId,
    note: 'Checks passed in test harness',
  });
  if (!reviewed.ok) throw new Error(reviewed.message);
}

describe('Assignment queueOrder as single source of truth for engineer execution', () => {
  it('reorderAssignments moving C to the top re-sorts engineerQueue, desk projection, and nextEligibleJob to pick C over B', async () => {
    openLibrary();
    const { engineerId } = staffCtoAndEngineer();
    const taskA = createTask(engineerId, 'Task A');
    const taskB = createTask(engineerId, 'Task B');
    const taskC = createTask(engineerId, 'Task C');
    attachReviewWorkspace(taskA, 'Task A');

    // Hold pumpEngineer so we can inspect queue order and next-job selection deterministically.
    __testEngineerQueue.setBusy(true);
    __testEngineerQueue.enqueue({ taskId: taskB });
    __testEngineerQueue.enqueue({ taskId: taskC });

    expect(__testEngineerQueue.getQueue().map((j) => j.taskId)).toEqual([taskB, taskC]);

    // Owner drags C to the top of the active band ([A, C, B]).
    const reordered = workforceService.command({
      action: 'reorderAssignments',
      employeeId: engineerId,
      orderedTaskIds: [taskA, taskC, taskB],
    });
    expect(reordered.ok).toBe(true);
    if (!reordered.ok) return;

    // 1. In-memory engineerQueue is immediately re-synced to [C, B].
    expect(__testEngineerQueue.getQueue().map((j) => j.taskId)).toEqual([taskC, taskB]);

    // 2. desk() queued / queuedJobs / blockedBy reflect [C, B] with C next.
    const desk = reordered.desk as {
      engineering: {
        queued: string[];
        queuedJobs: Array<{ taskId: string }>;
        blockedBy?: { taskId: string; reason: string };
      };
      snapshot: { tasks: Array<{ id: string; assignment?: { queueOrder?: number } }> };
    };
    expect(desk.engineering.queued).toEqual([taskC, taskB]);
    expect(desk.engineering.queuedJobs.map((j) => j.taskId)).toEqual([taskC, taskB]);
    expect(desk.engineering.blockedBy?.taskId).toBe(taskA);
    expect(desk.engineering.blockedBy?.reason).toContain('Task C');

    // Persisted queueOrder is A: 0, C: 1, B: 2.
    expect(desk.snapshot.tasks.find((t) => t.id === taskA)?.assignment?.queueOrder).toBe(0);
    expect(desk.snapshot.tasks.find((t) => t.id === taskC)?.assignment?.queueOrder).toBe(1);
    expect(desk.snapshot.tasks.find((t) => t.id === taskB)?.assignment?.queueOrder).toBe(2);

    // 3. Once A is cleared (approved/completed), pumpEngineer's next eligible job is C, NOT B.
    const cleared = await workforceService.discardRun({ taskId: taskA, outcome: 'completed' });
    expect(cleared.ok).toBe(true);
    expect(__testEngineerQueue.nextEligibleJob()?.taskId).toBe(taskC);
  });

  it('dragging an accepted task above a paused task sets its queueOrder lowest among non-executing runnable items', async () => {
    openLibrary();
    const { engineerId } = staffCtoAndEngineer();
    const taskA = createTask(engineerId, 'Task A');
    const taskPaused = createTask(engineerId, 'Task Paused');
    const taskB = createTask(engineerId, 'Task B');
    const taskC = createTask(engineerId, 'Task C');
    attachReviewWorkspace(taskA, 'Task A');

    // Pause taskPaused while B and C are queued behind A.
    const paused = workforceService.command({ action: 'intervene', taskId: taskPaused, kind: 'pause' });
    expect(paused.ok).toBe(true);

    __testEngineerQueue.setBusy(true);
    __testEngineerQueue.enqueue({ taskId: taskB });
    __testEngineerQueue.enqueue({ taskId: taskC });

    // Drag C to the top of the active band above paused & B.
    const reordered = workforceService.command({
      action: 'reorderAssignments',
      employeeId: engineerId,
      orderedTaskIds: [taskC, taskA, taskPaused, taskB],
    });
    expect(reordered.ok).toBe(true);
    if (!reordered.ok) return;

    const tasks = (reordered.desk as {
      snapshot: { tasks: Array<{ id: string; assignment?: { queueOrder?: number } }> };
    }).snapshot.tasks;
    const orderOf = (id: string) => tasks.find((t) => t.id === id)?.assignment?.queueOrder;
    expect(orderOf(taskC)).toBe(0);
    expect(orderOf(taskB)).toBeGreaterThan(orderOf(taskC)!);

    await workforceService.discardRun({ taskId: taskA, outcome: 'completed' });
    expect(__testEngineerQueue.nextEligibleJob()?.taskId).toBe(taskC);
  });

  it('reorderQueue persists queueOrder so desk() and nextEligibleJob() honor Queue Inspector up/down arrows', () => {
    openLibrary();
    const { engineerId } = staffCtoAndEngineer();
    const taskB = createTask(engineerId, 'Task B');
    const taskC = createTask(engineerId, 'Task C');

    __testEngineerQueue.setBusy(true);
    __testEngineerQueue.enqueue({ taskId: taskB });
    __testEngineerQueue.enqueue({ taskId: taskC });

    const moved = workforceService.command({
      action: 'reorderQueue',
      taskId: taskC,
      direction: 'up',
    });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;

    const desk = moved.desk as { engineering: { queued: string[] } };
    expect(desk.engineering.queued).toEqual([taskC, taskB]);
    expect(__testEngineerQueue.getQueue().map((j) => j.taskId)).toEqual([taskC, taskB]);
    expect(__testEngineerQueue.nextEligibleJob()?.taskId).toBe(taskC);
  });

  it('recoverAfterRestart preserves [C, B] execution order from persisted queueOrder', () => {
    const root = openLibrary();
    const { ctoId, engineerId } = staffCtoAndEngineer();
    const taskB = createTask(engineerId, 'Task B');
    const taskC = createTask(engineerId, 'Task C');

    // Reorder C ahead of B and persist queueOrder ([C: 0, B: 1]) while snapshot.tasks stays [B, C].
    const reordered = workforceService.command({
      action: 'reorderAssignments',
      employeeId: engineerId,
      orderedTaskIds: [taskC, taskB],
    });
    expect(reordered.ok).toBe(true);

    // Mark both tasks as CTO-delegated on disk (simulating queued delegated work across a BCC restart).
    const tasksDir = path.join(root, 'tasks');
    for (const file of fs.readdirSync(tasksDir)) {
      if (!file.endsWith('.json')) continue;
      const filePath = path.join(tasksDir, file);
      const record = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
        id: string;
        assignment?: { lifecycle?: string; supervisorEmployeeId?: string };
      };
      if (record.id === taskB || record.id === taskC) {
        record.assignment = {
          ...record.assignment,
          lifecycle: 'delegated',
          supervisorEmployeeId: ctoId,
        };
        fs.writeFileSync(filePath, JSON.stringify(record, null, 2), 'utf8');
      }
    }

    // Reopen library to reload tasks from disk and simulate a fresh process restart.
    libraryService.close();
    const reopened = libraryService.open(root);
    expect(reopened.ok).toBe(true);

    __testEngineerQueue.clear();
    __testEngineerQueue.setBusy(true);
    __testPendingCtoTurns.resetRecovered();

    const snap = workforceService.snapshot();
    expect(snap.ok).toBe(true);
    if (!snap.ok) return;

    // recoverAfterRestart must have enqueued C before B based on persisted queueOrder.
    expect(__testEngineerQueue.getQueue().map((j) => j.taskId)).toEqual([taskC, taskB]);
    expect(__testEngineerQueue.nextEligibleJob()?.taskId).toBe(taskC);
    const desk = snap.desk as { engineering: { queued: string[] } };
    expect(desk.engineering.queued).toEqual([taskC, taskB]);
  });
});
