/**
 * Unit tests for live engineering phase tracking and exposure on
 * desk.engineering.phases and desk.presence[].phaseLabel.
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
const {
  workforceService,
  formatEngineeringPhaseLabel,
  __testEngineerQueue,
  __testLiveQaRuns,
  __testLiveRunPhases,
} = await import('./workforceService.js');
const { saveWorkspace } = await import('./engineerWorkspace.js');

const roots: string[] = [];
process.env.MMG_WORKFORCE_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-live-phase-state-'));

function openLibrary(): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-live-phase-'));
  roots.push(root);
  initLibrary({ root, name: 'Live engineering phase test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
}

afterEach(() => {
  __testEngineerQueue.clear();
  __testLiveQaRuns.clear();
  __testLiveRunPhases.clear();
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

type DeskSlice = {
  engineering: {
    running: string[];
    qaReviewing: string[];
    phases: Record<string, { phase: string; label: string; qaName?: string }>;
  };
  presence: Array<{
    employeeId: string;
    presence: string;
    note?: string;
    phase?: string;
    phaseLabel?: string;
    assignmentTaskId?: string;
  }>;
  snapshot: {
    employees: Array<{ id: string; name?: string; title?: string }>;
    tasks: Array<{ id: string; title: string; assignment?: { lifecycle?: string; assigneeEmployeeId?: string } }>;
  };
};

function deskNow(): DeskSlice {
  const snap = workforceService.snapshot();
  if (!snap.ok) throw new Error('snapshot failed');
  return snap.desk as unknown as DeskSlice;
}

function staffEngineeringDepartment(): { engineerId: string; qaId: string } {
  const unitRes = workforceService.command({ action: 'createUnit', title: 'Engineering' });
  if (!unitRes.ok) throw new Error(unitRes.message);
  const unitId = (unitRes.desk as { snapshot: { units: Array<{ id: string }> } }).snapshot.units[0]?.id ?? '';

  const engRes = workforceService.command({
    action: 'applyTemplate',
    templateKey: 'software_engineer',
    unitId,
    staff: true,
  });
  if (!engRes.ok) throw new Error(engRes.message);
  const engineerId = (engRes.desk as { snapshot: { employees: Array<{ id: string }> } }).snapshot.employees[0]?.id ?? '';

  const qaRes = workforceService.command({
    action: 'applyTemplate',
    templateKey: 'qa_engineer',
    unitId,
    staff: true,
  });
  if (!qaRes.ok) throw new Error(qaRes.message);
  const qaEmployees = (qaRes.desk as { snapshot: { employees: Array<{ id: string }> } }).snapshot.employees;
  const qaId = qaEmployees.find((emp) => emp.id !== engineerId)?.id ?? '';

  return { engineerId, qaId };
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

describe('live engineering phases on desk.engineering.phases and desk.presence', () => {
  it('formats all engineering phase labels cleanly', () => {
    expect(formatEngineeringPhaseLabel('coding')).toBe('Coding');
    expect(formatEngineeringPhaseLabel('committing')).toBe('Committing');
    expect(formatEngineeringPhaseLabel('checking')).toBe('Running checks');
    expect(formatEngineeringPhaseLabel('qa_reviewing', 'Quade')).toBe('QA reviewing · Quade');
    expect(formatEngineeringPhaseLabel('qa_reviewing')).toBe('QA reviewing');
    expect(formatEngineeringPhaseLabel('auto_merging')).toBe('Auto-merging');
  });

  it('transitions coding → committing → checking → qa_reviewing → auto_merging → cleared on awaiting_review', () => {
    openLibrary();
    const { engineerId, qaId } = staffEngineeringDepartment();
    const taskId = createTask(engineerId, 'Expose live phases');

    // 1. Coding
    __testLiveRunPhases.setLiveRun(taskId, true);
    __testLiveRunPhases.set(taskId, 'coding');
    let desk = deskNow();
    expect(desk.engineering.phases[taskId]).toEqual({ phase: 'coding', label: 'Coding' });
    let engPresence = desk.presence.find((row) => row.employeeId === engineerId);
    expect(engPresence?.presence).toBe('working');
    expect(engPresence?.phase).toBe('coding');
    expect(engPresence?.phaseLabel).toBe('Coding');

    // 2. Committing
    __testLiveRunPhases.set(taskId, 'committing');
    desk = deskNow();
    expect(desk.engineering.phases[taskId]).toEqual({ phase: 'committing', label: 'Committing' });
    engPresence = desk.presence.find((row) => row.employeeId === engineerId);
    expect(engPresence?.phase).toBe('committing');
    expect(engPresence?.phaseLabel).toBe('Committing');

    // 3. Running checks
    __testLiveRunPhases.set(taskId, 'checking');
    desk = deskNow();
    expect(desk.engineering.phases[taskId]).toEqual({ phase: 'checking', label: 'Running checks' });
    engPresence = desk.presence.find((row) => row.employeeId === engineerId);
    expect(engPresence?.presence).toBe('working');
    expect(engPresence?.phase).toBe('checking');
    expect(engPresence?.phaseLabel).toBe('Running checks');

    // 4. QA reviewing (Quade active, Softeng waiting on Quade)
    __testLiveRunPhases.setLiveRun(taskId, false);
    __testLiveQaRuns.set(taskId, {
      qaEmployeeId: qaId,
      qaName: 'Quade',
      taskTitle: 'Expose live phases',
    });
    __testLiveRunPhases.set(taskId, 'qa_reviewing', 'Quade');
    desk = deskNow();
    expect(desk.engineering.phases[taskId]).toEqual({
      phase: 'qa_reviewing',
      label: 'QA reviewing · Quade',
      qaName: 'Quade',
    });
    engPresence = desk.presence.find((row) => row.employeeId === engineerId);
    expect(engPresence?.presence).toBe('waiting_for_dependency');
    expect(engPresence?.phase).toBe('qa_reviewing');
    expect(engPresence?.phaseLabel).toBe('QA reviewing · Quade');
    let qaPresence = desk.presence.find((row) => row.employeeId === qaId);
    expect(qaPresence?.presence).toBe('working');
    expect(qaPresence?.phase).toBe('qa_reviewing');
    expect(qaPresence?.phaseLabel).toBe('QA reviewing');

    // 5. Auto-merging
    __testLiveRunPhases.set(taskId, 'auto_merging', 'Quade');
    desk = deskNow();
    expect(desk.engineering.phases[taskId]).toEqual({
      phase: 'auto_merging',
      label: 'Auto-merging',
      qaName: 'Quade',
    });
    engPresence = desk.presence.find((row) => row.employeeId === engineerId);
    expect(engPresence?.phase).toBe('auto_merging');
    expect(engPresence?.phaseLabel).toBe('Auto-merging');
    qaPresence = desk.presence.find((row) => row.employeeId === qaId);
    expect(qaPresence?.phase).toBe('auto_merging');
    expect(qaPresence?.phaseLabel).toBe('Auto-merging');

    // 6. Cleared cleanly on awaiting_review
    __testLiveQaRuns.delete(taskId);
    __testLiveRunPhases.delete(taskId);
    saveWorkspace({
      taskId,
      worktree: path.join(os.tmpdir(), `fake-wt-${taskId}`),
      branch: `wf/test-${taskId.slice(-6)}`,
      base: 'deadbeef',
      title: 'Expose live phases',
    });
    const imported = workforceService.command({
      action: 'importReview',
      taskId,
      note: 'Ready for owner approval',
    });
    if (!imported.ok) throw new Error(imported.message);

    desk = deskNow();
    expect(desk.engineering.phases[taskId]).toBeUndefined();
    engPresence = desk.presence.find((row) => row.employeeId === engineerId);
    expect(engPresence?.presence).toBe('awaiting_your_approval');
    expect(engPresence?.phase).toBeUndefined();
    expect(engPresence?.phaseLabel).toBeUndefined();
  });
});
