import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import type { WorkforceSnapshot } from '@mmg/domain/workforce';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), getAppPath: () => path.resolve('apps/desktop'), isPackaged: false },
  BrowserWindow: { getAllWindows: () => [] },
  Notification: { isSupported: () => false },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
  shell: { openPath: vi.fn() },
}));

const { libraryService } = await import('../../apps/desktop/src/main/libraryService');
const { workforceService } = await import('../../apps/desktop/src/main/workforce/workforceService');

type Desk = {
  snapshot: WorkforceSnapshot;
};

const roots: string[] = [];

function openLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-amend-assignment-'));
  roots.push(root);
  initLibrary({ root, name: 'Amend assignment scenario' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  return root;
}

function setupEmployee(): { root: string; employeeId: string; desk: Desk } {
  const root = openLibrary();
  const unitRes = call({ action: 'createUnit', name: 'Engineering', kind: 'department' });
  const unitId = unitRes.desk.snapshot.units[0]!.id;
  const posRes = call({
    action: 'createPosition',
    title: 'Software Engineer',
    unitId,
    requiredCapabilities: ['code_edit', 'software'],
  });
  const positionId = posRes.desk.snapshot.positions[0]!.id;
  const empRes = call({
    action: 'createEmployee',
    title: 'Software Engineer',
    name: 'Dev',
    positionId,
  });
  const employeeId = empRes.desk.snapshot.employees[0]!.id;
  return { root, employeeId, desk: empRes.desk };
}

function getDesk(): Desk {
  const result = workforceService.snapshot();
  if (!result.ok) throw new Error(result.message);
  return result.desk as unknown as Desk;
}

function call(input: Record<string, unknown>): { desk: Desk; message?: string; focusEmployeeId?: string } {
  const result = workforceService.command(input);
  if (!result.ok) throw new Error(result.message);
  return {
    desk: result.desk as unknown as Desk,
    message: result.message,
    focusEmployeeId: result.focusEmployeeId,
  };
}

afterEach(() => {
  libraryService.close();
  while (roots.length) {
    const dir = roots.pop();
    if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Scenario: Amend pending assignments in place (I62)', () => {
  it('amends a delegated assignment "Add button X" → "Add button Y" in place with same task ID, event logged, and no duplicate', () => {
    const { employeeId } = setupEmployee();

    const created = call({
      action: 'createAssignment',
      employeeId,
      title: 'Add button X',
      criteria: 'Button X is visible',
    });

    const taskBefore = created.desk.snapshot.tasks.find((t) => t.title === 'Add button X');
    expect(taskBefore).toBeDefined();
    const originalId = taskBefore!.id;
    const countBefore = created.desk.snapshot.tasks.length;

    const amended = call({
      action: 'amendAssignment',
      taskId: originalId,
      title: 'Add button Y',
      criteria: 'Button Y is visible',
    });

    expect(amended.desk.snapshot.tasks.length).toBe(countBefore);
    const taskAfter = amended.desk.snapshot.tasks.find((t) => t.id === originalId);
    expect(taskAfter).toBeDefined();
    expect(taskAfter!.title).toBe('Add button Y');
    expect(taskAfter!.assignment?.acceptanceCriteria).toBe('Button Y is visible');
    expect(amended.desk.snapshot.tasks.filter((t) => t.title.includes('Add button'))).toHaveLength(1);

    const amendEvents = amended.desk.snapshot.events.filter(
      (ev) => ev.category === 'assignment_amended' && ev.assignmentTaskId === originalId,
    );
    expect(amendEvents.length).toBeGreaterThanOrEqual(1);
    const latest = amendEvents[amendEvents.length - 1]!;
    expect(latest.title).toContain('Add button X');
    expect(latest.title).toContain('Add button Y');
    expect(JSON.parse(latest.detail ?? '{}')).toMatchObject({
      kind: 'assignment_amended',
      taskId: originalId,
      beforeTitle: 'Add button X',
      afterTitle: 'Add button Y',
    });
  });

  it('amends a pending assignment from chat using "amend <title> to <new text>" without creating a duplicate', () => {
    const { employeeId } = setupEmployee();

    const created = call({
      action: 'createAssignment',
      employeeId,
      title: 'Add button X',
    });
    const originalId = created.desk.snapshot.tasks.find((t) => t.title === 'Add button X')!.id;
    const countBefore = created.desk.snapshot.tasks.length;

    const chatted = call({
      action: 'say',
      employeeId,
      text: 'amend Add button X to Add button Y',
    });

    expect(chatted.desk.snapshot.tasks.length).toBe(countBefore);
    const taskAfter = chatted.desk.snapshot.tasks.find((t) => t.id === originalId);
    expect(taskAfter?.title).toBe('Add button Y');
    expect(chatted.message).toContain('Add button Y');
    expect(chatted.message).toContain(originalId);
    expect(
      chatted.desk.snapshot.events.some(
        (ev) => ev.category === 'assignment_amended' && ev.assignmentTaskId === originalId,
      ),
    ).toBe(true);
  });

  it('refuses amendment while running and offers "Stop and amend"', () => {
    const { root, employeeId } = setupEmployee();

    const created = call({
      action: 'createAssignment',
      employeeId,
      title: 'Add button X',
    });
    const task = created.desk.snapshot.tasks.find((t) => t.title === 'Add button X')!;

    // Mark task as executing on disk to simulate a running job
    const taskFile = path.join(root, 'tasks', `${task.id}.json`);
    const rec = JSON.parse(fs.readFileSync(taskFile, 'utf8')) as Record<string, unknown>;
    const assignment = (rec.assignment ?? {}) as Record<string, unknown>;
    fs.writeFileSync(
      taskFile,
      JSON.stringify({ ...rec, status: 'in_progress', assignment: { ...assignment, lifecycle: 'executing' } }, null, 2),
      'utf8',
    );
    libraryService.open(root);

    const refused = workforceService.command({
      action: 'amendAssignment',
      taskId: task.id,
      title: 'Add button Y',
    });

    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe('task_running');
      expect(refused.offerStopAndAmend).toBe(true);
      expect(refused.message).toMatch(/Stop and amend/i);
    }

    const after = getDesk();
    expect(after.snapshot.tasks.find((t) => t.id === task.id)?.title).toBe('Add button X');

    // Follow-up via "Stop and amend" pauses the running task and queues a follow_up intent without rewriting the running title
    const stopped = call({
      action: 'stopAndAmend',
      taskId: task.id,
      title: 'Add button Y',
    });
    const afterStopTask = stopped.desk.snapshot.tasks.find((t) => t.id === task.id);
    expect(afterStopTask?.title).toBe('Add button X');
    expect(afterStopTask?.assignment?.lifecycle).toBe('paused');
    const followUp = stopped.desk.snapshot.intents.find(
      (intent) => intent.kind === 'follow_up' && intent.assignmentTaskId === task.id && intent.text === 'Add button Y',
    );
    expect(followUp).toBeDefined();
    expect(followUp?.state).toBe('pending');
  });

  it('routes chat "amend <title> to <new text>" through workforceService.converse() for a delegating employee without invoking a provider', async () => {
    openLibrary();
    const unitRes = call({ action: 'createUnit', name: 'Executive', kind: 'department' });
    const unitId = unitRes.desk.snapshot.units[0]!.id;
    const posRes = call({
      action: 'createPosition',
      title: 'Chief of Staff',
      unitId,
      requiredCapabilities: ['delegation', 'coordination'],
    });
    const positionId = posRes.desk.snapshot.positions[0]!.id;
    const empRes = call({
      action: 'createEmployee',
      title: 'Chief of Staff',
      name: 'Cosner',
      positionId,
      allowedCapabilities: ['delegation', 'coordination'],
    });
    const cosId = empRes.desk.snapshot.employees[0]!.id;

    const created = call({
      action: 'createAssignment',
      employeeId: cosId,
      title: 'Prepare Q4 board summary',
    });
    const originalId = created.desk.snapshot.tasks.find((t) => t.title === 'Prepare Q4 board summary')!.id;
    const countBefore = created.desk.snapshot.tasks.length;

    const conversed = await workforceService.converse({
      action: 'say',
      employeeId: cosId,
      text: 'amend Prepare Q4 board summary to Prepare Q4 board deck',
    });

    expect(conversed.ok).toBe(true);
    if (!conversed.ok) return;
    const deskAfter = conversed.desk as unknown as Desk;
    expect(deskAfter.snapshot.tasks.length).toBe(countBefore);
    expect(deskAfter.snapshot.tasks.find((t) => t.id === originalId)?.title).toBe('Prepare Q4 board deck');
    expect(
      deskAfter.snapshot.events.some(
        (ev) => ev.category === 'assignment_amended' && ev.assignmentTaskId === originalId,
      ),
    ).toBe(true);
  });

  it('refuses amendment after completion or discard', () => {
    const { root, employeeId } = setupEmployee();

    const created = call({
      action: 'createAssignment',
      employeeId,
      title: 'Add button X',
    });
    const task = created.desk.snapshot.tasks.find((t) => t.title === 'Add button X')!;

    const taskFile = path.join(root, 'tasks', `${task.id}.json`);
    const rec = JSON.parse(fs.readFileSync(taskFile, 'utf8')) as Record<string, unknown>;
    const assignment = (rec.assignment ?? {}) as Record<string, unknown>;
    fs.writeFileSync(
      taskFile,
      JSON.stringify({ ...rec, status: 'done', assignment: { ...assignment, lifecycle: 'completed' } }, null, 2),
      'utf8',
    );
    libraryService.open(root);

    const refused = workforceService.command({
      action: 'amendAssignment',
      taskId: task.id,
      title: 'Add button Y',
    });

    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe('task_terminal');
      expect(refused.message).toMatch(/new assignment/i);
    }
  });
});
