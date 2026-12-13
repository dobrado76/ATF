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
const { workforceService, __testEngineerQueue } = await import('./workforceService.js');
const { saveWorkspace } = await import('./engineerWorkspace.js');

const roots: string[] = [];
// Private run-state file: the shared temp dir is also used by parallel test files on Windows.
process.env.MMG_WORKFORCE_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-suggest-queue-state-'));

function openLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-suggest-queue-'));
  roots.push(root);
  initLibrary({ root, name: 'Suggest queue test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  return root;
}

afterEach(() => {
  __testEngineerQueue.clear();
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function staffEngineer(): string {
  const desk = workforceService.command({ action: 'createUnit', title: 'Engineering' });
  if (!desk.ok) throw new Error(desk.message);
  const unitId = (desk.desk as { snapshot: { units: Array<{ id: string }> } }).snapshot.units[0]?.id ?? '';
  const seated = workforceService.command({ action: 'applyTemplate', templateKey: 'software_engineer', unitId, staff: true });
  if (!seated.ok) throw new Error(seated.message);
  return (seated.desk as { snapshot: { employees: Array<{ id: string }> } }).snapshot.employees[0]?.id ?? '';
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

describe('Suggest / requestChanges queue priority and revision gate', () => {
  it('(a) queue [B, C] blocked by A awaiting_review -> requestChanges(A) puts A at front with feedback and keeps B/C blocked', () => {
    openLibrary();
    const employeeId = staffEngineer();
    const taskA = createTask(employeeId, 'Task A');
    const taskB = createTask(employeeId, 'Task B');
    const taskC = createTask(employeeId, 'Task C');
    attachReviewWorkspace(taskA, 'Task A');

    // Hold pumpEngineer so we can inspect queue ordering deterministically without spawning an agent.
    __testEngineerQueue.setBusy(true);
    __testEngineerQueue.enqueue({ taskId: taskB });
    __testEngineerQueue.enqueue({ taskId: taskC });

    // While A is awaiting_review, neither B nor C is eligible.
    expect(__testEngineerQueue.nextEligibleJob()).toBeUndefined();
    expect(__testEngineerQueue.blockingTask(taskB)?.id).toBe(taskA);

    const res = workforceService.requestChanges({
      taskId: taskA,
      comment: 'Keep Softeng on Task A and fix the edge case',
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.message).toBe('Sent back for revision on the same branch.');
    }

    const queue = __testEngineerQueue.getQueue();
    expect(queue.map((j) => j.taskId)).toEqual([taskA, taskB, taskC]);
    expect(queue[0]?.feedback).toContain('Keep Softeng on Task A and fix the edge case');

    // Only A is eligible to run; B and C remain blocked by A in revision_required.
    expect(__testEngineerQueue.nextEligibleJob()?.taskId).toBe(taskA);
    expect(__testEngineerQueue.blockingTask(taskB)?.id).toBe(taskA);
    expect(__testEngineerQueue.blockingTask(taskC)?.id).toBe(taskA);
  });

  it('(b) A already queued without feedback -> requestChanges(A) updates feedback and moves A to front', () => {
    openLibrary();
    const employeeId = staffEngineer();
    const taskA = createTask(employeeId, 'Task A');
    const taskB = createTask(employeeId, 'Task B');
    attachReviewWorkspace(taskA, 'Task A');

    __testEngineerQueue.setBusy(true);
    __testEngineerQueue.enqueue({ taskId: taskB });
    __testEngineerQueue.enqueue({ taskId: taskA }); // stale job without feedback at back

    expect(__testEngineerQueue.getQueue()).toEqual([{ taskId: taskB }, { taskId: taskA }]);

    const res = workforceService.requestChanges({
      taskId: taskA,
      comment: 'Apply updated owner feedback',
    });
    expect(res.ok).toBe(true);

    const queue = __testEngineerQueue.getQueue();
    expect(queue.map((j) => j.taskId)).toEqual([taskA, taskB]);
    expect(queue[0]?.feedback).toContain('Apply updated owner feedback');
  });

  it('(c) B does not start while A is in revision_required or awaiting_review, and unblocks after A is completed/canceled', async () => {
    openLibrary();
    const employeeId = staffEngineer();
    const taskA = createTask(employeeId, 'Task A');
    const taskB = createTask(employeeId, 'Task B');
    attachReviewWorkspace(taskA, 'Task A');

    __testEngineerQueue.setBusy(true);
    __testEngineerQueue.enqueue({ taskId: taskB });

    // Blocked while A is awaiting_review
    expect(__testEngineerQueue.nextEligibleJob()).toBeUndefined();

    // Still blocked when A moves to revision_required and is actively queued ahead of B
    const revised = workforceService.requestChanges({
      taskId: taskA,
      comment: 'Revise branch before moving on',
    });
    expect(revised.ok).toBe(true);
    expect(__testEngineerQueue.blockingTask(taskB)?.id).toBe(taskA);

    // If A is idle (not queued or running), B is NOT silently blocked by idle revision_required A.
    __testEngineerQueue.clear();
    __testEngineerQueue.setBusy(true);
    __testEngineerQueue.enqueue({ taskId: taskB });
    expect(__testEngineerQueue.blockingTask(taskB)).toBeUndefined();
    expect(__testEngineerQueue.nextEligibleJob()?.taskId).toBe(taskB);

    // Once A is discarded (canceled) and its worktree removed, B remains eligible.
    const discarded = await workforceService.discardRun({ taskId: taskA, outcome: 'canceled' });
    expect(discarded.ok).toBe(true);
    expect(__testEngineerQueue.blockingTask(taskB)).toBeUndefined();
    expect(__testEngineerQueue.nextEligibleJob()?.taskId).toBe(taskB);
  });

  it('(d) deadlock test: 2+ revision_required tasks with workspaces do not mutually block each other', () => {
    openLibrary();
    const employeeId = staffEngineer();
    const taskA = createTask(employeeId, 'Task A');
    const taskB = createTask(employeeId, 'Task B');
    attachReviewWorkspace(taskA, 'Task A');
    attachReviewWorkspace(taskB, 'Task B');

    __testEngineerQueue.setBusy(true);
    expect(workforceService.requestChanges({ taskId: taskA, comment: 'Revise A' }).ok).toBe(true);
    expect(workforceService.requestChanges({ taskId: taskB, comment: 'Revise B' }).ok).toBe(true);

    // Both A and B are revision_required with workspaces; queue is [B, A].
    // The front task (B) must be immediately eligible (no mutual deadlock).
    expect(__testEngineerQueue.blockingTask(taskB)).toBeUndefined();
    expect(__testEngineerQueue.nextEligibleJob()?.taskId).toBe(taskB);

    // Even if only A is queued while B sits idle in revision_required, A is immediately eligible.
    __testEngineerQueue.clear();
    __testEngineerQueue.setBusy(true);
    __testEngineerQueue.enqueueFront({ taskId: taskA });
    expect(__testEngineerQueue.blockingTask(taskA)).toBeUndefined();
    expect(__testEngineerQueue.nextEligibleJob()?.taskId).toBe(taskA);
  });

  it('(e) visibility test: awaiting_review + queued task exposes desk.engineering.blockedBy and non-idle presence', () => {
    openLibrary();
    const employeeId = staffEngineer();
    const taskA = createTask(employeeId, 'Task A');
    const taskB = createTask(employeeId, 'Task B');
    attachReviewWorkspace(taskA, 'Task A');

    __testEngineerQueue.setBusy(true);
    __testEngineerQueue.enqueue({ taskId: taskB });

    const snap = workforceService.snapshot();
    expect(snap.ok).toBe(true);
    const desk = (snap as {
      ok: true;
      desk: {
        engineering: {
          blockedBy?: { taskId: string; title: string; lifecycle: string; reason: string };
        };
        presence: Array<{ employeeId: string; presence: string; note?: string; sessionLine?: string }>;
      };
    }).desk;

    expect(desk.engineering.blockedBy).toBeDefined();
    expect(desk.engineering.blockedBy?.taskId).toBe(taskA);
    expect(desk.engineering.blockedBy?.title).toBe('Task A');
    expect(desk.engineering.blockedBy?.lifecycle).toBe('awaiting_review');
    expect(desk.engineering.blockedBy?.reason).toContain('Task A');
    expect(desk.engineering.blockedBy?.reason).toContain('Task B');

    const empPresence = desk.presence.find((p) => p.employeeId === employeeId);
    expect(empPresence).toBeDefined();
    expect(empPresence?.presence).toBe('awaiting_your_approval');
    expect(empPresence?.presence).not.toBe('completed');
    expect(empPresence?.presence).not.toBe('idle');
    expect(empPresence?.note).toContain('Task A');
    expect(empPresence?.sessionLine).toContain('Task A');
  });
});
