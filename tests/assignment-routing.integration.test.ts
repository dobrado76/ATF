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
    employees: Array<{ id: string; title: string; reportsToEmployeeId?: string }>;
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

function seedCosToEngineer(): { cosId: string; engineerId: string } {
  let desk = call({ action: 'createUnit', title: 'Product Engineering' });
  const unitId = desk.snapshot.units.at(-1)!.id;
  desk = call({ action: 'applyTemplate', templateKey: 'chief_of_staff', unitId });
  const cosSeat = desk.snapshot.positions.find((item) => item.templateKey === 'chief_of_staff')!.id;
  desk = call({ action: 'applyTemplate', templateKey: 'software_engineer', unitId });
  const engineerSeat = desk.snapshot.positions.find((item) => item.templateKey === 'software_engineer')!.id;
  desk = call({
    action: 'createEmployee',
    title: 'Chief of Staff',
    actorKind: 'virtual',
    unitId,
    positionId: cosSeat,
    allowedCapabilities: ['plan', 'delegate', 'review'],
    standingAuthority: ['manage_organization', 'delegate_task', 'prepare_draft'],
  });
  const cosId = desk.snapshot.employees.find((item) => item.title === 'Chief of Staff')!.id;
  desk = call({
    action: 'createEmployee',
    title: 'Software Engineer',
    actorKind: 'virtual',
    unitId,
    positionId: engineerSeat,
    reportsToEmployeeId: cosId,
    allowedCapabilities: ['code', 'tests', 'review'],
    standingAuthority: [],
  });
  const engineerId = desk.snapshot.employees.find((item) => item.title === 'Software Engineer')!.id;
  return { cosId, engineerId };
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

describe('Chief of Staff → Software Engineer routing', () => {
  it('delivers to the engineer queue, persists, and completes only with evidence', () => {
    const root = openLibrary();
    const { cosId, engineerId } = seedCosToEngineer();
    const title = 'Implement subscriber summary panel';

    const desk = call({ action: 'delegate', title, supervisorId: cosId, assigneeId: engineerId, acceptanceCriteria: 'Renders fixture data.' });
    const task = desk.snapshot.tasks.find((item) => item.title === title);
    expect(task?.assignment).toMatchObject({
      assigneeEmployeeId: engineerId,
      supervisorEmployeeId: cosId,
      requesterEmployeeId: cosId,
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
    expect(queue(cosId)).not.toContain(task!.id);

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
    const { cosId, engineerId } = seedCosToEngineer();
    const refused = attempt({ action: 'delegate', title: 'Upward delegation', supervisorId: engineerId, assigneeId: cosId, acceptanceCriteria: 'x' });
    expect(refused.ok).toBe(false);
    expect(currentDesk().snapshot.tasks.some((item) => item.title === 'Upward delegation')).toBe(false);
  });
});
