/**
 * Regression: owner Waiting for you / Verify / Softeng blocker must not treat a task as
 * owner-ready while live QA (`liveQaRuns` / desk.engineering.qaReviewing) is still active.
 */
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

const { libraryService } = await import('../libraryService.js');
const { workforceService, __testEngineerQueue, __testLiveQaRuns } = await import('./workforceService.js');
const { saveWorkspace } = await import('./engineerWorkspace.js');

const roots: string[] = [];
process.env.MMG_WORKFORCE_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-qa-owner-gate-state-'));

function openLibrary(): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-qa-owner-gate-'));
  roots.push(root);
  initLibrary({ root, name: 'QA owner review gate test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
}

afterEach(() => {
  __testEngineerQueue.clear();
  __testLiveQaRuns.clear();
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

type DeskSlice = {
  engineering: {
    qaReviewing: string[];
    blockedBy?: { taskId: string; reason: string };
  };
  presence: Array<{ employeeId: string; presence: string; note?: string }>;
  snapshot: {
    employees: Array<{ id: string }>;
    tasks: Array<{ id: string; assignment?: { lifecycle?: string; assigneeEmployeeId?: string } }>;
  };
};

function deskNow(): DeskSlice {
  const snap = workforceService.snapshot();
  if (!snap.ok) throw new Error('snapshot failed');
  return snap.desk as unknown as DeskSlice;
}

describe('QA owner review gate — no false Waiting for you while live QA', () => {
  it('awaiting_review + liveQaRuns → not in pendingReviews / Softeng Verify blocker; Approve rejected', async () => {
    openLibrary();
    const employeeId = staffEngineer();
    const taskA = createTask(employeeId, 'Task under QA');
    const taskB = createTask(employeeId, 'Next queued');
    attachReviewWorkspace(taskA, 'Task under QA');

    __testEngineerQueue.setBusy(true);
    __testEngineerQueue.enqueue({ taskId: taskB });

    // Simulate the race: lifecycle already awaiting_review while live QA marker remains.
    __testLiveQaRuns.set(taskA, {
      qaEmployeeId: 'qa-emp',
      qaName: 'Quade',
      taskTitle: 'Task under QA',
    });

    const deskWhileQa = deskNow();
    expect(deskWhileQa.engineering.qaReviewing).toContain(taskA);
    expect(workforceService.pendingReviews().map((item) => item.taskId)).not.toContain(taskA);
    expect(__testEngineerQueue.blockingTask(taskB)).toBeUndefined();
    expect(deskWhileQa.engineering.blockedBy).toBeUndefined();

    const softeng = deskWhileQa.presence.find((row) => row.employeeId === employeeId);
    expect(softeng?.presence).toBe('waiting_for_dependency');
    expect(softeng?.note ?? '').toMatch(/Waiting for QA/i);
    expect(softeng?.note ?? '').not.toMatch(/Waiting for your review/i);

    const approveWhileQa = await workforceService.approveRun({ taskId: taskA });
    expect(approveWhileQa.ok).toBe(false);
    if (!approveWhileQa.ok) {
      expect(approveWhileQa.message).toMatch(/QA verification is in progress/i);
    }

    // After live QA clears, owner Verify surfaces and Softeng can block on Waiting on Verify.
    __testLiveQaRuns.delete(taskA);
    const deskReady = deskNow();
    expect(deskReady.engineering.qaReviewing).not.toContain(taskA);
    expect(workforceService.pendingReviews().map((item) => item.taskId)).toContain(taskA);
    expect(__testEngineerQueue.blockingTask(taskB)?.id).toBe(taskA);
    expect(deskReady.engineering.blockedBy?.taskId).toBe(taskA);
    expect(deskReady.engineering.blockedBy?.reason ?? '').toMatch(/Waiting on Verify/i);

    const softengReady = deskReady.presence.find((row) => row.employeeId === employeeId);
    expect(softengReady?.presence).toBe('awaiting_your_approval');
  });
});
