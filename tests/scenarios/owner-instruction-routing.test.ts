import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary, validateRecord } from '@mmg/domain';
import {
  DEFAULT_ASSIGNMENT_STALL_THRESHOLD_MS,
  detectAttentionSignals,
  verifyInstructionAntiLoss,
  type WorkforceSnapshot,
} from '@mmg/domain/workforce';
import { openAssignmentsFor, type DeskTaskRow, type LibraryTaskRow } from '../../apps/desktop/src/renderer/modules/workforce/assignmentQueue';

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
  engineering: {
    running: string[];
    queued: string[];
    taskAttachments?: Record<string, Array<{ id: string; name: string; kind: string }>>;
  };
};

const roots: string[] = [];

function openLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-owner-routing-'));
  roots.push(root);
  initLibrary({ root, name: 'Owner instruction routing test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  return root;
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

function libraryTasks(root: string): LibraryTaskRow[] {
  const dir = path.join(root, 'tasks');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as LibraryTaskRow['record'] & { id: string })
    .map((record) => ({ id: record.id, record }));
}

/**
 * A new library already seeds the default chart (Test Lead, Software Engineer, QA Engineer and the Test Desk),
 * and every employee is aligned to report to the Test Lead. Add a Chief of Staff and a non-engineering Desk on top.
 * Without an engineer, the seeded Software Engineer is paused so no active Software Engineer remains.
 */
function seedOrg(opts: { includeEngineer?: boolean } = {}): { cosId: string; knoratorId: string; engineerId?: string } {
  const { includeEngineer = true } = opts;
  const seeded = workforceService.snapshot();
  if (!seeded.ok) throw new Error(seeded.message);
  const seededSnapshot = (seeded.desk as unknown as Desk).snapshot;
  const seededEngineerSeat = seededSnapshot.positions.find((p) => p.templateKey === 'software_engineer')!.id;
  const seededEngineerId = seededSnapshot.employees.find((e) => e.positionId === seededEngineerSeat)!.id;

  let desk = call({ action: 'createUnit', title: 'Office of the Chief of Staff' }).desk;
  const mgmtUnit = desk.snapshot.units.at(-1)!.id;
  desk = call({ action: 'createUnit', title: 'Research' }).desk;
  const resUnit = desk.snapshot.units.at(-1)!.id;

  desk = call({ action: 'applyTemplate', templateKey: 'chief_of_staff', unitId: mgmtUnit }).desk;
  const cosPos = desk.snapshot.positions.find((p) => p.templateKey === 'chief_of_staff' && p.unitId === mgmtUnit)!.id;
  desk = call({
    action: 'createEmployee',
    name: 'Cosner',
    title: 'Chief of Staff',
    actorKind: 'virtual',
    unitId: mgmtUnit,
    positionId: cosPos,
    allowedCapabilities: ['plan', 'delegate', 'review'],
    standingAuthority: ['manage_organization', 'delegate_task', 'prepare_draft'],
  }).desk;
  const cosId = desk.snapshot.employees.find((e) => e.name === 'Cosner')!.id;

  desk = call({ action: 'applyTemplate', templateKey: 'knowledge_curator', unitId: resUnit }).desk;
  const knorPos = desk.snapshot.positions.find((p) => p.templateKey === 'knowledge_curator' && p.unitId === resUnit)!.id;
  desk = call({
    action: 'createEmployee',
    name: 'Knorator',
    title: 'Wiki Manager',
    actorKind: 'virtual',
    unitId: resUnit,
    positionId: knorPos,
    reportsToEmployeeId: cosId,
    allowedCapabilities: ['research', 'knowledge'],
    standingAuthority: [],
  }).desk;
  const knoratorId = desk.snapshot.employees.find((e) => e.name === 'Knorator')!.id;

  if (!includeEngineer) {
    desk = call({ action: 'setStatus', employeeId: seededEngineerId, status: 'paused' }).desk;
  }
  const engineer = desk.snapshot.employees.find((e) => e.id === seededEngineerId)!;
  expect(engineer.status).toBe(includeEngineer ? 'active' : 'paused');

  return { cosId, knoratorId, engineerId: includeEngineer ? seededEngineerId : undefined };
}

afterEach(() => {
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('Owner instruction routing, stall guard, and anti-loss invariant', () => {
  it('routes an attachment-bearing UI instruction from Knorator Desk to the Software Engineer queue', () => {
    const root = openLibrary();
    const { knoratorId, engineerId } = seedOrg({ includeEngineer: true });

    // Stage a screenshot attachment on disk under workforce/chat-attachments/staged/<id>/
    const attId = 'catt_1bc7dde5bc202897';
    const stagedDir = path.join(root, 'workforce', 'chat-attachments', 'staged', attId);
    fs.mkdirSync(stagedDir, { recursive: true });
    fs.writeFileSync(path.join(stagedDir, 'screenshot.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));

    const result = call({
      action: 'say',
      employeeId: knoratorId,
      text: 'Make the sidebar more compact, truncate employee title to a single line with tooltip, make departments collapsible, and make the sidebar width resizable',
      attachmentIds: [attId],
    });

    expect(result.message).toMatch(/Routed to Software Engineer because/i);

    const routedTask = result.desk.snapshot.tasks.find((t) => t.title.includes('sidebar more compact'));
    expect(routedTask).toBeDefined();
    expect(routedTask?.assignment?.workKind).toBe('software');
    expect(routedTask?.assignment?.assigneeEmployeeId).toBe(engineerId);
    expect(routedTask?.assignment?.routedFromEmployeeId).toBe(knoratorId);
    expect(routedTask?.assignment?.routedReason).toBeTruthy();
    expect(routedTask?.assignment?.inputRefs).toContain(attId);

    // Attachment is resolved and visible in the Engineering queue metadata
    const attachedMeta = result.desk.engineering.taskAttachments?.[routedTask!.id] ?? [];
    expect(attachedMeta.some((att) => att.id === attId && att.name === 'screenshot.jpg')).toBe(true);

    // Queue check: appears on Software Engineer queue, NOT on Knorator queue
    const seQueue = openAssignmentsFor({
      employeeId: engineerId!,
      libraryTasks: libraryTasks(root),
      deskTasks: result.desk.snapshot.tasks as DeskTaskRow[],
      engineering: { running: [], queued: [] },
    });
    const knorQueue = openAssignmentsFor({
      employeeId: knoratorId,
      libraryTasks: libraryTasks(root),
      deskTasks: result.desk.snapshot.tasks as DeskTaskRow[],
      engineering: { running: [], queued: [] },
    });
    expect(seQueue.map((item) => item.id)).toContain(routedTask!.id);
    expect(knorQueue.map((item) => item.id)).not.toContain(routedTask!.id);

    // Anti-loss invariant: every instruction event links to a task or logged decision
    const antiLoss = verifyInstructionAntiLoss(result.desk.snapshot.events, result.desk.snapshot.tasks);
    expect(antiLoss.ok).toBe(true);
    expect(antiLoss.violations).toEqual([]);
  }, 30_000);

  it('never lets a non-capable employee hold software work when no Software Engineer is active, raising a Chief of Staff blocker', () => {
    openLibrary();
    const { cosId, knoratorId } = seedOrg({ includeEngineer: false });

    const result = call({
      action: 'say',
      employeeId: knoratorId,
      text: 'Fix the sidebar CSS bug and add a unit test',
    });

    expect(result.message).toMatch(/Routed to .*Chief of Staff.*blocker because/i);
    // Knorator must NOT hold a software assignment
    expect(result.desk.snapshot.tasks.filter((t) => t.assignment?.assigneeEmployeeId === knoratorId)).toHaveLength(0);
    // Chief of Staff blocker event recorded
    const blocker = result.desk.snapshot.events.find(
      (ev) => ev.category === 'blocker' && ev.actorEmployeeId === cosId,
    );
    expect(blocker).toBeDefined();
    // Anti-loss invariant holds via logged decision
    const antiLoss = verifyInstructionAntiLoss(result.desk.snapshot.events, result.desk.snapshot.tasks);
    expect(antiLoss.ok).toBe(true);
  }, 30_000);

  it('createAssignment derives workKind from request and routes software tasks to Software Engineer with reason', () => {
    openLibrary();
    const { knoratorId, engineerId } = seedOrg({ includeEngineer: true });

    const result = call({
      action: 'createAssignment',
      employeeId: knoratorId,
      title: 'Refactor sidebar panel component and add vitest coverage',
      acceptanceCriteria: 'Panel is resizable and tests pass.',
      inputRefs: ['catt_demo_01'],
    });

    expect(result.message).toMatch(/Routed to Software Engineer because/i);
    const task = result.desk.snapshot.tasks.at(-1);
    expect(task?.assignment?.workKind).toBe('software');
    expect(task?.assignment?.assigneeEmployeeId).toBe(engineerId);
    expect(task?.assignment?.routedFromEmployeeId).toBe(knoratorId);
    expect(task?.assignment?.routedReason).toBeTruthy();
    expect(task?.assignment?.inputRefs).toContain('catt_demo_01');
  }, 30_000);

  it('raises an assignment_stalled attention blocker past threshold and supports one-click reroute', () => {
    openLibrary();
    const { knoratorId, engineerId } = seedOrg({ includeEngineer: true });

    // Create a non-software research task first, then simulate an old undispatched accepted software task
    const created = call({
      action: 'createAssignment',
      employeeId: knoratorId,
      title: 'Audit wiki index notes',
    });
    const task = created.desk.snapshot.tasks.at(-1)!;
    const acceptedAt = '2026-12-03T10:00:00.000Z';
    const stalledNow = '2026-12-03T10:25:00.000Z'; // 25 minutes > 15-minute default threshold

    const stalledSnapshot: WorkforceSnapshot = {
      ...created.desk.snapshot,
      tasks: created.desk.snapshot.tasks.map((t) =>
        t.id === task.id
          ? {
              ...t,
              title: 'Fix compact sidebar layout',
              assignment: {
                ...t.assignment,
                lifecycle: 'accepted',
                assigneeEmployeeId: knoratorId,
                acceptedAt,
              },
            }
          : t,
      ),
    };

    const detected = detectAttentionSignals({
      now: stalledNow,
      snapshot: stalledSnapshot,
      records: [],
      memory: { objectives: {}, projectStatuses: {}, baselined: false },
      stallThresholdMs: DEFAULT_ASSIGNMENT_STALL_THRESHOLD_MS,
    });

    const stallObs = detected.observations.find(
      (obs) => obs.type === 'assignment_stalled' && obs.subject.id === task.id,
    );
    expect(stallObs).toBeDefined();
    expect(stallObs?.severity).toBe('high');
    expect(stallObs?.summary).toMatch(/never dispatched|without dispatch/i);
    expect(stallObs?.facts?.suggestedEmployeeId).toBe(engineerId);
    expect(stallObs?.facts?.ageBand).toBe('under_1h');

    // Fingerprint must stay stable across rescans within the same coarse age band
    const detectedLater = detectAttentionSignals({
      now: '2026-12-03T10:30:00.000Z',
      snapshot: stalledSnapshot,
      records: [],
      memory: { objectives: {}, projectStatuses: {}, baselined: false },
      stallThresholdMs: DEFAULT_ASSIGNMENT_STALL_THRESHOLD_MS,
    });
    const stallObsLater = detectedLater.observations.find(
      (obs) => obs.type === 'assignment_stalled' && obs.subject.id === task.id,
    );
    expect(stallObsLater?.fingerprint).toBe(stallObs?.fingerprint);

    // One-click reroute via workforceService.command
    const rerouted = call({
      action: 'rerouteAssignment',
      taskId: task.id,
      targetEmployeeId: engineerId,
    });
    expect(rerouted.message).toMatch(/Routed to Software Engineer because/i);
    const updatedTask = rerouted.desk.snapshot.tasks.find((t) => t.id === task.id);
    expect(updatedTask?.assignment?.assigneeEmployeeId).toBe(engineerId);
    expect(updatedTask?.assignment?.routedFromEmployeeId).toBe(knoratorId);

    // Rerouting a software task already on the Software Engineer without picking another employee must refuse (never silently reset acceptedAt)
    const engSoftwareTask = call({
      action: 'createAssignment',
      employeeId: engineerId,
      title: 'Fix sidebar resize glitch',
    }).desk.snapshot.tasks.at(-1)!;
    const sameAssigneeAttempt = workforceService.command({
      action: 'rerouteAssignment',
      taskId: engSoftwareTask.id,
    });
    expect(sameAssigneeAttempt.ok).toBe(false);
    if (!sameAssigneeAttempt.ok) {
      expect(sameAssigneeAttempt.message).toMatch(/Already assigned to/i);
    }
  }, 30_000);

  it('keeps non-engineering instructions on non-engineering Desks and supports one-click reroute of non-software stalled tasks', () => {
    openLibrary();
    const { cosId, knoratorId, engineerId } = seedOrg({ includeEngineer: true });

    for (const prompt of [
      'Archive the old wiki page',
      'Write a blog post in a compact style',
      'Update the wiki page header',
    ]) {
      const res = call({ action: 'say', employeeId: knoratorId, text: prompt });
      expect(res.message).not.toMatch(/Routed to Software Engineer/i);
      const assignedToEng = res.desk.snapshot.tasks.filter(
        (t) => t.title === prompt && t.assignment?.assigneeEmployeeId === engineerId,
      );
      expect(assignedToEng).toHaveLength(0);
    }

    // One-click reroute on a non-software stalled task picks a valid fallback employee (e.g. Chief of Staff).
    // A research-capable peer would be preferred, so pause the seeded Product Librarian to exercise the fallback.
    const seeded = workforceService.snapshot();
    if (!seeded.ok) throw new Error(seeded.message);
    const snapshot = (seeded.desk as unknown as Desk).snapshot;
    const librarianSeat = snapshot.positions.find((p) => p.templateKey === 'knowledge_curator' && p.id !== snapshot.employees.find((e) => e.id === knoratorId)!.positionId)!.id;
    const librarianId = snapshot.employees.find((e) => e.positionId === librarianSeat)!.id;
    call({ action: 'setStatus', employeeId: librarianId, status: 'paused' });
    const researchTask = call({
      action: 'createAssignment',
      employeeId: knoratorId,
      title: 'Survey competitor documentation',
    }).desk.snapshot.tasks.at(-1)!;
    const reroutedNonSw = call({
      action: 'rerouteAssignment',
      taskId: researchTask.id,
    });
    expect(reroutedNonSw.message).toMatch(/Routed to/i);
    const moved = reroutedNonSw.desk.snapshot.tasks.find((t) => t.id === researchTask.id);
    expect(moved?.assignment?.assigneeEmployeeId).toBe(cosId);
  }, 30_000);

  it('saves valid creative tasks linked to their instruction events for image, video, and presentation prompts', () => {
    const prompts = [
      'Review this image and summarize it',
      'Edit this video clip and cut a 60-second highlight reel',
      'Prepare a Q3 board presentation slide deck',
    ];

    for (const prompt of prompts) {
      openLibrary();
      const { knoratorId } = seedOrg({ includeEngineer: true });

      const res = call({ action: 'say', employeeId: knoratorId, text: prompt });
      const task = res.desk.snapshot.tasks.find((t) => t.title === prompt);
      expect(task).toBeDefined();
      expect(task?.assignment?.workKind).toBe('creative');

      const detail = libraryService.get(task!.id);
      expect(detail).toBeTruthy();
      expect(validateRecord(detail!.record).ok).toBe(true);

      const instructionEvent = res.desk.snapshot.events.find(
        (ev) => ev.category === 'instruction' && ev.assignmentTaskId === task!.id,
      );
      expect(instructionEvent).toBeDefined();
      expect(verifyInstructionAntiLoss(res.desk.snapshot.events, res.desk.snapshot.tasks).ok).toBe(true);
    }
  }, 30_000);

  it('leaves no orphaned workforce_event when task schema validation fails', () => {
    openLibrary();
    const { knoratorId } = seedOrg({ includeEngineer: true });

    const beforeEvents = libraryService.query({ entityType: 'workforce_event' }).length;
    const beforeTasks = libraryService.query({ entityType: 'task' }).length;

    const failed = workforceService.command({
      action: 'upsertWorkTask',
      specId: 'WS-TEST-1',
      stepId: 'step-1',
      assigneeId: knoratorId,
      title: 'Task with invalid projectId',
      workKind: 'creative',
      projectId: 'NOT-A-VALID-ENTITY-ID',
    });

    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.message).toMatch(/Task validation failed/i);
    }
    expect(libraryService.query({ entityType: 'workforce_event' }).length).toBe(beforeEvents);
    expect(libraryService.query({ entityType: 'task' }).length).toBe(beforeTasks);
  }, 30_000);
});
