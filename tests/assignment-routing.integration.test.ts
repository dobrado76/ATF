import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { openAssignmentsFor, type DeskTaskRow, type LibraryTaskRow } from '../apps/desktop/src/renderer/modules/workforce/assignmentQueue';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), getAppPath: () => path.resolve('apps/desktop'), isPackaged: false },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
}));

const { libraryService } = await import('../apps/desktop/src/main/libraryService');
const { workforceService } = await import('../apps/desktop/src/main/workforce/workforceService');

type Task = DeskTaskRow & {
  assignment?: DeskTaskRow['assignment'] & { supervisorEmployeeId?: string; requesterEmployeeId?: string };
};
type Desk = {
  snapshot: {
    units: Array<{ id: string }>;
    positions: Array<{ id: string; templateKey?: string }>;
    employees: Array<{ id: string; title: string; positionId?: string; reportsToEmployeeId?: string }>;
    tasks: Task[];
  };
};

const roots: string[] = [];
const idle = { running: [], queued: [] };

function openLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-routing-'));
  roots.push(root);
  initLibrary({ root, name: 'Routing test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  return root;
}

function call(input: Record<string, unknown>): Desk {
  const result = workforceService.command(input);
  if (!result.ok) throw new Error(result.message);
  return result.desk as Desk;
}

function currentDesk(): Desk {
  const result = workforceService.snapshot();
  if (!result.ok) throw new Error(result.message);
  return result.desk as Desk;
}

function attempt(input: Record<string, unknown>): { ok: boolean; message?: string } {
  const result = workforceService.command(input);
  return result.ok ? { ok: true } : { ok: false, message: result.message };
}

/**
 * A new library seeds Management (Test Lead) and Engineering (Software Engineer). Opening or syncing the
 * library aligns every employee to report to the Test Lead, so that is the delegation line under test.
 */
function seededLeadAndEngineer(): { leadId: string; engineerId: string } {
  const desk = currentDesk();
  const seat = (templateKey: string) => desk.snapshot.positions.find((item) => item.templateKey === templateKey)!.id;
  const lead = desk.snapshot.employees.find((item) => item.positionId === seat('test_lead'))!;
  const engineer = desk.snapshot.employees.find((item) => item.positionId === seat('software_engineer'))!;
  expect(engineer.reportsToEmployeeId).toBe(lead.id);
  return { leadId: lead.id, engineerId: engineer.id };
}

function libraryTasks(root: string): LibraryTaskRow[] {
  const dir = path.join(root, 'tasks');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as LibraryTaskRow['record'] & { id: string })
    .map((record) => ({ id: record.id, record }));
}

afterEach(() => {
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('Test Lead → Software Engineer routing', () => {
  it('delivers to the engineer queue, persists, and completes only with evidence', () => {
    const root = openLibrary();
    const { leadId, engineerId } = seededLeadAndEngineer();
    const title = 'Implement subscriber summary panel';

    const desk = call({ action: 'delegate', title, supervisorId: leadId, assigneeId: engineerId, acceptanceCriteria: 'Renders fixture data.' });
    const task = desk.snapshot.tasks.find((item) => item.title === title);
    expect(task?.assignment).toMatchObject({
      assigneeEmployeeId: engineerId,
      supervisorEmployeeId: leadId,
      requesterEmployeeId: leadId,
      lifecycle: 'delegated',
    });

    const onDisk = libraryTasks(root).find((item) => item.id === task!.id);
    expect(onDisk?.record.assignment?.assigneeEmployeeId).toBe(engineerId);

    const queue = (employeeId: string) => openAssignmentsFor({
      employeeId,
      libraryTasks: libraryTasks(root),
      deskTasks: currentDesk().snapshot.tasks,
      engineering: idle,
    }).map((item) => item.id);
    expect(queue(engineerId)).toContain(task!.id);
    expect(queue(leadId)).not.toContain(task!.id);

    libraryService.close();
    const reopened = libraryService.open(root);
    if (!reopened.ok) throw new Error(reopened.error);
    expect(queue(engineerId)).toContain(task!.id);

    expect(attempt({ action: 'complete', taskId: task!.id }).ok).toBe(false);
    call({ action: 'recordEvidence', taskId: task!.id, kind: 'test', ref: 'test://passed' });
    call({ action: 'recordEvidence', taskId: task!.id, kind: 'diff', ref: 'test://diff' });
    expect(attempt({ action: 'complete', taskId: task!.id }).ok).toBe(false);
    call({ action: 'recordEvidence', taskId: task!.id, kind: 'review', ref: 'test://review', independent: true });
    const done = call({ action: 'complete', taskId: task!.id }).snapshot.tasks.find((item) => item.id === task!.id);
    expect(done?.assignment).toMatchObject({ assigneeEmployeeId: engineerId, lifecycle: 'completed' });
    expect(queue(engineerId)).not.toContain(task!.id);
  }, 30_000);

  it('refuses delegation outside the reporting line', () => {
    openLibrary();
    const { leadId, engineerId } = seededLeadAndEngineer();
    const refused = attempt({ action: 'delegate', title: 'Upward delegation', supervisorId: engineerId, assigneeId: leadId, acceptanceCriteria: 'x' });
    expect(refused.ok).toBe(false);
    expect(currentDesk().snapshot.tasks.some((item) => item.title === 'Upward delegation')).toBe(false);
  });
});
