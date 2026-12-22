import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { getTestCase, listTestCases, listTestRuns, listTestTargets, saveTestCase, saveTestRun } from '@mmg/domain/testing';
import { generateEntityId } from '@mmg/schemas';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
}));

const { libraryService } = await import('../libraryService.js');
const { workforceService, pruneOldTechnicalEvents } = await import('./workforceService.js');

const roots: string[] = [];

function openLibrary(): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-org-'));
  roots.push(root);
  initLibrary({ root, name: 'Org test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
}

afterEach(() => {
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

type Desk = {
  company: { id: string; title: string } | null;
  templates: Array<{ key: string; defaultUnitTitle?: string }>;
  standingAuthority: Array<{ id: string }>;
  workload: Array<{ employeeId: string; openAssignments: Array<{ id: string }> }>;
  snapshot: {
    units: Array<{ id: string; title: string }>;
    positions: Array<{ id: string; unitId: string; title?: string }>;
    employees: Array<{ id: string; title: string; name?: string; positionId?: string; reportsToEmployeeId?: string; preferredProviderId?: string; modelSelection?: 'fixed' | 'router'; instructionsDocumentId?: string; status: string }>;
    proposals: Array<{ id: string; title?: string; state: string; operations: Array<{ op: string }> }>;
    policies: Array<{ id: string; monthlyLimit?: number; allowPaidFallback?: boolean }>;
    teams: Array<{ id: string; members: Array<{ employeeId: string }> }>;
    tasks: Array<{ id: string }>;
  };
};

function call(input: Record<string, unknown>): Desk {
  const result = workforceService.command(input);
  if (!result.ok) throw new Error(result.message);
  return result.desk as Desk;
}

describe('workforce organization commands', () => {
  it('recovers an old accepted software assignment through Dispatch', async () => {
    openLibrary();
    const root = roots.at(-1)!;
    const desk = call({ action: 'reloadOrganization' });
    const engineer = desk.snapshot.employees.find((e) => e.title === 'Software Engineer')!;
    const operator = desk.snapshot.employees.find((e) => e.title === 'Computer Use Operator')!;
    const taskId = generateEntityId('TASK');
    const created = libraryService.create({
      entityType: 'task',
      record: {
        $schema: 'mmg://schemas/task/1.0.0', schemaVersion: '1.0.0', entityType: 'task',
        id: taskId, title: String.raw`Create a test for C:\Apps\Viewer.exe`, status: 'backlog',
        assignee: engineer.id,
        assignment: { assigneeEmployeeId: engineer.id, lifecycle: 'accepted', workKind: 'software' },
      },
    });
    expect(created.ok).toBe(true);
    const result = await workforceService.dispatch({ taskId, toolLoop: true });
    if (!result.ok) throw new Error(result.message);
    expect(result.message).toContain('Tests → Cases');
    expect(listTestCases(root).find((c) => c.id === `TC-${taskId}`)?.title).toContain('Viewer');
    expect(result.desk.snapshot.tasks.find((t) => t.id === taskId)?.assignment).toMatchObject({
      assigneeEmployeeId: operator.id,
      lifecycle: 'completed',
    });
    expect(result.desk.snapshot.executions).toHaveLength(0);
  });

  it('does not author a case using an engineer when no Test Desk author is active', async () => {
    openLibrary();
    const root = roots.at(-1)!;
    const desk = call({ action: 'reloadOrganization' });
    const engineer = desk.snapshot.employees.find((employee) => employee.title === 'Software Engineer')!;
    for (const employee of desk.snapshot.employees.filter((item) => item.title === 'Scripted Tester' || item.title === 'Computer Use Operator')) {
      call({ action: 'setStatus', employeeId: employee.id, status: 'disabled' });
    }
    const taskId = generateEntityId('TASK');
    const created = libraryService.create({
      entityType: 'task',
      record: {
        $schema: 'mmg://schemas/task/1.0.0', schemaVersion: '1.0.0', entityType: 'task',
        id: taskId, title: String.raw`Create a test for C:\Apps\Viewer.exe`, status: 'backlog',
        assignee: engineer.id,
        assignment: { assigneeEmployeeId: engineer.id, lifecycle: 'accepted', workKind: 'software' },
      },
    });
    if (!created.ok) throw new Error(created.message);
    const result = await workforceService.dispatch({ taskId });
    if (!result.ok) throw new Error(result.message);
    expect(result.message).toContain('no active Scripted Tester');
    expect(result.desk.snapshot.tasks.find((task) => task.id === taskId)?.assignment?.lifecycle).toBe('blocked');
    expect(listTestCases(root).some((item) => item.id === `TC-${taskId}`)).toBe(false);
  });

  it('dispatches a desktop case from the lead into Tests without running the app or a coding job', async () => {
    openLibrary();
    const root = roots.at(-1)!;
    const desk = call({ action: 'reloadOrganization' });
    const lead = desk.snapshot.employees.find((e) => e.title === 'Test Lead')!;
    const operator = desk.snapshot.employees.find((e) => e.title === 'Computer Use Operator')!;
    const engineer = desk.snapshot.employees.find((e) => e.title === 'Software Engineer')!;
    const input = {
      action: 'say', employeeId: lead.id, mode: 'agent',
      text: String.raw`add a test for MyFileExplorer.exe in C:\Apps With Spaces\MyFileExplorer`,
    };
    for (const mode of ['ask', 'plan']) {
      await workforceService.converse({ ...input, mode });
      expect(listTestTargets(root)).toHaveLength(0);
    }
    const count = listTestCases(root).length;
    const result = await workforceService.converse(input);
    if (!result.ok) throw new Error(result.message);
    expect(result.message).toContain('Tests → Cases');
    const task = result.desk.snapshot.tasks.find((t) => t.title === input.text)!;
    expect(task.assignment).toMatchObject({ lifecycle: 'completed', assigneeEmployeeId: operator.id, routedFromEmployeeId: lead.id });
    expect(result.desk.snapshot.tasks.some((t) => t.assignment?.assigneeEmployeeId === engineer.id && t.title.startsWith('Enable Test Desk'))).toBe(false);
    expect(result.desk.snapshot.executions).toHaveLength(0);
    const target = listTestTargets(root).find((t) => t.name === 'MyFileExplorer')!;
    expect(target.executablePath).toBe(String.raw`C:\Apps With Spaces\MyFileExplorer\MyFileExplorer.exe`);
    expect(listTestCases(root)).toContainEqual(expect.objectContaining({
      targetId: target.id, kind: 'computer_use', status: 'draft', charter: expect.objectContaining({ backend: 'native_desktop' }),
    }));
    await workforceService.dispatch({ taskId: task.id });
    expect(listTestCases(root)).toHaveLength(count + 1);
  });

  it('asks for a target instead of sending incomplete test requests to Engineering', async () => {
    openLibrary();
    const desk = call({ action: 'reloadOrganization' });
    const lead = desk.snapshot.employees.find((e) => e.title === 'Test Lead')!;
    const engineer = desk.snapshot.employees.find((e) => e.title === 'Software Engineer')!;
    const result = await workforceService.converse({
      action: 'say', employeeId: lead.id, mode: 'agent', text: 'create a test',
    });
    if (!result.ok) throw new Error(result.message);
    expect(result.message).toMatch(/specify an existing desktop or web target/i);
    const request = result.desk.snapshot.tasks.find((t) => t.title === 'create a test');
    expect(request?.assignment?.lifecycle).toBe('blocked');
    expect(result.desk.snapshot.tasks.some((t) => t.assignment?.assigneeEmployeeId === engineer.id && t.title.startsWith('Enable Test Desk:'))).toBe(false);
  });

  it('renames a case only from an explicit Test Lead Agent request', async () => {
    openLibrary();
    const root = roots.at(-1)!;
    const saved = saveTestCase(root, { id: 'TC-RENAME', title: 'Old name', kind: 'cli', command: 'echo unchanged' });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const desk = call({ action: 'reloadOrganization' });
    const lead = desk.snapshot.employees.find((employee) => employee.title === 'Test Lead')!;
    for (const mode of ['ask', 'plan']) {
      const denied = await workforceService.converse({ action: 'say', employeeId: lead.id, mode, text: 'rename case TC-RENAME to New name' });
      expect(denied.ok).toBe(true);
      expect(getTestCase(root, 'TC-RENAME')?.title).toBe('Old name');
    }
    const actorRequest = await workforceService.converse({ action: 'say', employeeId: lead.id, actorEmployeeId: lead.id, mode: 'agent', text: 'rename case TC-RENAME to New name' });
    expect(actorRequest.ok).toBe(true);
    if (actorRequest.ok) expect(actorRequest.message).toContain('Only the owner');
    expect(getTestCase(root, 'TC-RENAME')?.title).toBe('Old name');
    const result = await workforceService.converse({ action: 'say', employeeId: lead.id, mode: 'agent', text: 'rename case TC-RENAME to New name!' });
    if (!result.ok) throw new Error(result.message);
    expect(result.message).toContain('Renamed test case');
    expect(getTestCase(root, 'TC-RENAME')).toMatchObject({ title: 'New name!', command: 'echo unchanged', kind: 'cli' });
    const missing = await workforceService.converse({ action: 'say', employeeId: lead.id, mode: 'agent', text: 'rename case TC-MISSING to New name' });
    if (!missing.ok) throw new Error(missing.message);
    expect(missing.message).toContain('not found');
  });

  it('changes case priority only on an explicit owner Agent request', async () => {
    openLibrary();
    const root = roots.at(-1)!;
    const saved = saveTestCase(root, { id: 'TC-PRIORITY', title: 'Priority case', kind: 'cli', command: 'echo unchanged', priority: 'medium' });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const before = getTestCase(root, 'TC-PRIORITY')!;
    const desk = call({ action: 'reloadOrganization' });
    const lead = desk.snapshot.employees.find((employee) => employee.title === 'Test Lead')!;
    const text = 'set case TC-PRIORITY priority to high';
    for (const mode of ['ask', 'plan']) {
      const denied = await workforceService.converse({ action: 'say', employeeId: lead.id, mode, text });
      expect(denied.ok).toBe(true);
      if (denied.ok) expect(denied.message).toContain('Switch to Agent');
      expect(getTestCase(root, 'TC-PRIORITY')).toEqual(before);
    }
    const actorRequest = await workforceService.converse({ action: 'say', employeeId: lead.id, actorEmployeeId: lead.id, mode: 'agent', text });
    expect(actorRequest.ok).toBe(true);
    if (actorRequest.ok) expect(actorRequest.message).toContain('Only the owner');
    expect(getTestCase(root, 'TC-PRIORITY')).toEqual(before);
    const result = await workforceService.converse({ action: 'say', employeeId: lead.id, mode: 'agent', text });
    if (!result.ok) throw new Error(result.message);
    expect(result.message).toContain('priority to high');
    expect(getTestCase(root, 'TC-PRIORITY')).toEqual({ ...before, priority: 'high', updatedAt: expect.any(String) });
    const missing = await workforceService.converse({ action: 'say', employeeId: lead.id, mode: 'agent', text: 'set case TC-MISSING priority to low' });
    if (!missing.ok) throw new Error(missing.message);
    expect(missing.message).toContain('not found');
  });

  it('changes case descriptions only on an explicit owner Agent request', async () => {
    openLibrary();
    const root = roots.at(-1)!;
    const saved = saveTestCase(root, { id: 'TC-DESCRIPTION', title: 'Description case', kind: 'cli', command: 'echo unchanged', description: 'Old description' });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const before = getTestCase(root, 'TC-DESCRIPTION')!;
    const desk = call({ action: 'reloadOrganization' });
    const lead = desk.snapshot.employees.find((employee) => employee.title === 'Test Lead')!;
    const text = 'set case TC-DESCRIPTION description to "First line\nSecond line"';
    for (const mode of ['ask', 'plan']) {
      const denied = await workforceService.converse({ action: 'say', employeeId: lead.id, mode, text });
      expect(denied.ok).toBe(true);
      if (denied.ok) expect(denied.message).toContain('Switch to Agent');
      expect(getTestCase(root, 'TC-DESCRIPTION')).toEqual(before);
    }
    const actorRequest = await workforceService.converse({ action: 'say', employeeId: lead.id, actorEmployeeId: lead.id, mode: 'agent', text });
    expect(actorRequest.ok).toBe(true);
    if (actorRequest.ok) expect(actorRequest.message).toContain('Only the owner');
    expect(getTestCase(root, 'TC-DESCRIPTION')).toEqual(before);
    const result = await workforceService.converse({ action: 'say', employeeId: lead.id, mode: 'agent', text });
    if (!result.ok) throw new Error(result.message);
    expect(result.message).toContain('description');
    expect(getTestCase(root, 'TC-DESCRIPTION')).toEqual({ ...before, description: 'First line\nSecond line', updatedAt: expect.any(String) });
    const missing = await workforceService.converse({ action: 'say', employeeId: lead.id, mode: 'agent', text: 'set case TC-MISSING description to Missing' });
    if (!missing.ok) throw new Error(missing.message);
    expect(missing.message).toContain('not found');
  });

  it('hands a test run request to human review without executing it', async () => {
    openLibrary();
    const root = roots.at(-1)!;
    const saved = saveTestCase(root, { id: 'TC-REVIEW', title: 'Review case', kind: 'cli', command: 'echo should-not-run' });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const before = getTestCase(root, 'TC-REVIEW');
    const desk = call({ action: 'reloadOrganization' });
    const lead = desk.snapshot.employees.find((employee) => employee.title === 'Test Lead')!;
    for (const mode of ['ask', 'plan', 'agent']) {
      const result = await workforceService.converse({ action: 'say', employeeId: lead.id, mode, text: 'run case TC-REVIEW' });
      if (!result.ok) throw new Error(result.message);
      expect(result.message).toContain('No test was run');
      expect(result.desk.snapshot.events.some((event) => event.category === 'reply' && event.detail && JSON.parse(event.detail).testCaseReviewId === 'TC-REVIEW')).toBe(true);
      expect(listTestRuns(root)).toHaveLength(0);
      expect(getTestCase(root, 'TC-REVIEW')).toEqual(before);
    }
    const missing = await workforceService.converse({ action: 'say', employeeId: lead.id, mode: 'agent', text: 'run case TC-MISSING' });
    if (!missing.ok) throw new Error(missing.message);
    expect(missing.message).toContain('not found');
    expect(listTestRuns(root)).toHaveLength(0);
  });

  it('hands a deletion request to human review without deleting the case', async () => {
    openLibrary();
    const root = roots.at(-1)!;
    const saved = saveTestCase(root, { id: 'TC-DELETE', title: 'Review deletion', kind: 'cli', command: 'echo unchanged' });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const before = getTestCase(root, 'TC-DELETE');
    const desk = call({ action: 'reloadOrganization' });
    const lead = desk.snapshot.employees.find((employee) => employee.title === 'Test Lead')!;
    for (const mode of ['ask', 'plan', 'agent']) {
      const result = await workforceService.converse({ action: 'say', employeeId: lead.id, mode, text: 'delete case TC-DELETE' });
      if (!result.ok) throw new Error(result.message);
      expect(result.message).toContain('No test case was deleted');
      expect(result.desk.snapshot.events.some((event) => event.category === 'reply' && event.detail && JSON.parse(event.detail).testCaseDeleteReviewId === 'TC-DELETE')).toBe(true);
      expect(getTestCase(root, 'TC-DELETE')).toEqual(before);
    }
    const missing = await workforceService.converse({ action: 'say', employeeId: lead.id, mode: 'agent', text: 'delete case TC-MISSING' });
    if (!missing.ok) throw new Error(missing.message);
    expect(missing.message).toContain('not found');
    expect(getTestCase(root, 'TC-DELETE')).toEqual(before);
  });

  it('confirms a reproduced ATF failure only on an explicit owner Agent request', async () => {
    openLibrary();
    const root = roots.at(-1)!;
    const desk = call({ action: 'reloadOrganization' });
    const lead = desk.snapshot.employees.find((employee) => employee.title === 'Test Lead')!;
    for (const id of ['RUN-A', 'RUN-B']) {
      saveTestRun(root, {
        id, suiteName: 'ATF', status: 'failed', startedAt: '2026-01-01T00:00:00Z', durationMs: 1,
        buildMetadata: { commitSha: 'abc' },
        counts: { total: 1, passed: 0, failed: 1, skipped: 0, blocked: 0, error: 0 },
        tierBreakdown: { algorithmic: 1, computerUseLocal: 0, computerUseFrontier: 0 }, estimatedTokens: 0,
        results: [{ caseId: 'TC-FAIL', caseTitle: 'Runner failure', kind: 'cli', tier: 'algorithmic',
          status: 'failed', failureCategory: 'product_failure', errorMessage: 'Runner skipped an assertion', rerunCommand: 'npm test',
          startedAt: '2026-01-01T00:00:00Z', endedAt: '2026-01-01T00:00:01Z', durationMs: 1, assertions: [], artifacts: [] }],
      });
    }
    const tasksDir = path.join(root, 'tasks');
    const records = () => fs.readdirSync(tasksDir).filter((file) => file.endsWith('.json')).map((file) => JSON.parse(fs.readFileSync(path.join(tasksDir, file), 'utf8')) as { id: string; fields?: { loop?: string; causeConfirmed?: string } });
    const investigation = records().find((item) => item.fields?.loop === 'investigation')!;
    const text = `confirm failure ${investigation.id} as atf_defect because the runner skipped an assertion`;
    libraryService.applyExternalChanges();
    for (const mode of ['ask', 'plan']) {
      const denied = await workforceService.converse({ action: 'say', employeeId: lead.id, mode, text });
      expect(denied.ok).toBe(true);
      if (denied.ok) expect(denied.message).toContain('Switch to Agent');
      expect(records().find((item) => item.id === investigation.id)?.fields?.causeConfirmed).toBeUndefined();
    }
    const actorRequest = await workforceService.converse({ action: 'say', employeeId: lead.id, actorEmployeeId: lead.id, mode: 'agent', text });
    expect(actorRequest.ok).toBe(true);
    if (actorRequest.ok) expect(actorRequest.message).toContain('Only the owner');
    expect(records().find((item) => item.id === investigation.id)?.fields?.causeConfirmed).toBeUndefined();
    const result = await workforceService.converse({ action: 'say', employeeId: lead.id, mode: 'agent', text });
    if (!result.ok) throw new Error(result.message);
    expect(result.message).toContain('awaiting approval');
    expect(result.desk.snapshot.events.some((event) => event.title === result.message && event.category === 'reply' && event.actorEmployeeId === lead.id && event.correlationId)).toBe(true);
    expect(records().find((item) => item.id === investigation.id)?.fields?.causeConfirmed).toBe('atf_defect');
    expect(records().filter((item) => item.fields?.loop === 'repair')).toHaveLength(1);
    const repeated = await workforceService.converse({ action: 'say', employeeId: lead.id, mode: 'agent', text });
    expect(repeated.ok).toBe(true);
    if (repeated.ok) expect(repeated.message).toContain('already exists; check its current status');
    expect(records().filter((item) => item.fields?.loop === 'repair')).toHaveLength(1);
    const missing = await workforceService.converse({ action: 'say', employeeId: lead.id, mode: 'agent', text: 'confirm failure MMG-TASK-MISSING as atf_defect because evidence' });
    if (!missing.ok) throw new Error(missing.message);
    expect(missing.message).toContain('Open failure investigation not found');
    expect(missing.desk.snapshot.events.some((event) => event.title === missing.message && event.category === 'reply' && event.correlationId)).toBe(true);
  });

  it('exports and reloads the chart from workforce/organization.json', () => {
    openLibrary();
    const desk = call({ action: 'createUnit', title: 'Engineering' });
    const unitId = desk.snapshot.units[0]?.id ?? '';
    call({ action: 'applyTemplate', templateKey: 'software_engineer', unitId, staff: true });
    call({ action: 'exportOrganization' });
    const root = roots[roots.length - 1]!;
    const file = path.join(root, 'workforce', 'organization.json');
    expect(fs.existsSync(file)).toBe(true);
    const doc = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      organizationId: string;
      units: Array<Record<string, unknown>>;
      positions: Array<Record<string, unknown>>;
      employees: Array<Record<string, unknown>>;
    };
    expect(doc.units.some((item) => item.title === 'Engineering')).toBe(true);
    doc.units.push({ id: 'mgmt', title: 'Management' });
    doc.positions.push({
      id: 'cos-seat',
      title: 'Chief of Staff',
      unitId: 'mgmt',
      templateKey: 'chief_of_staff',
    });
    doc.employees.push({
      id: 'cos-person',
      title: 'Chief of Staff',
      positionId: 'cos-seat',
      standingAuthority: ['manage_organization', 'delegate_task', 'prepare_draft'],
    });
    fs.writeFileSync(file, JSON.stringify(doc, null, 2), 'utf8');

    const reloaded = call({ action: 'reloadOrganization' });
    expect(reloaded.snapshot.units.some((item) => item.title === 'Management')).toBe(true);
    const cos = reloaded.snapshot.employees.find((item) => item.title === 'Chief of Staff');
    expect(cos?.id).toMatch(/^MMG-EMP-/i);
    expect(cos?.status).toBe('active');
  });

  it('hires a Chief of Staff template with manage_organization authority', () => {
    openLibrary();
    const seated = call({ action: 'applyTemplate', templateKey: 'chief_of_staff', staff: true });
    const cos = seated.snapshot.employees.find((employee) => /chief of staff/i.test(employee.title));
    const cosId = cos?.id ?? '';
    expect(cos?.title).toMatch(/Chief of Staff/i);
    const detail = libraryService.get(cosId);
    const record = detail?.record as { standingAuthority?: string[] } | undefined;
    expect(record?.standingAuthority).toContain('manage_organization');
    expect(record?.standingAuthority).toContain('delegate_task');
  });

  it('saves reporting, provider, instructions, and deactivation directly', () => {
    openLibrary();
    const desk = call({ action: 'createUnit', title: 'Engineering' });
    const unitId = desk.snapshot.units[0]?.id ?? '';
    const beforeIds = new Set(desk.snapshot.employees.map((employee) => employee.id));
    const seated = call({ action: 'applyTemplate', templateKey: 'software_engineer', unitId, staff: true });
    const hired = seated.snapshot.employees.find((employee) => !beforeIds.has(employee.id));
    const employeeId = hired?.id ?? '';
    const person = (result: Desk) => result.snapshot.employees.find((employee) => employee.id === employeeId);
    expect(hired?.preferredProviderId).toBe('copilot');
    expect(hired?.modelSelection).toBe('router');
    expect(seated.snapshot.proposals.some((proposal) => proposal.operations[0]?.op === 'hire')).toBe(false);

    const provider = call({ action: 'updateEmployee', employeeId, preferredProviderId: 'openai' });
    expect(person(provider)?.preferredProviderId).toBe('openai');
    const instructions = call({ action: 'updateEmployee', employeeId, instructionsDocumentId: 'docs/role.md' });
    expect(person(instructions)?.instructionsDocumentId).toBe('docs/role.md');
    const disabled = call({ action: 'setStatus', employeeId, status: 'disabled' });
    expect(person(disabled)?.status).toBe('disabled');
    const direct = call({ action: 'reparent', employeeId, reportsToEmployeeId: null });
    expect(person(direct)?.reportsToEmployeeId).toBeUndefined();

    const paused = call({ action: 'setStatus', employeeId, status: 'paused' });
    expect(person(paused)?.status).toBe('paused');
    const renamed = call({ action: 'updateEmployee', employeeId, name: 'Avery', title: 'Software Engineer' });
    expect(person(renamed)?.title).toBe('Software Engineer');
    expect(person(renamed)?.name).toBe('Avery');
    const reloaded = workforceService.snapshot();
    if (!reloaded.ok) throw new Error(reloaded.message);
    expect((reloaded.desk as Desk).snapshot.employees.find((employee) => employee.id === employeeId)?.name).toBe('Avery');
  });

  it('deactivates soft-hides and permanently removes when work is clear', () => {
    openLibrary();
    const desk = call({ action: 'createUnit', title: 'Engineering' });
    const unitId = desk.snapshot.units[0]?.id ?? '';
    const engineer = call({ action: 'applyTemplate', templateKey: 'software_engineer', unitId, staff: true });
    const keepId = engineer.snapshot.employees[0]?.id ?? '';
    const position = call({ action: 'createPosition', title: 'Contractor A', unitId });
    const busySeat = position.snapshot.positions.find((item) => item.title === 'Contractor A')?.id ?? '';
    const busy = call({ action: 'createEmployee', positionId: busySeat, title: 'Busy hand', actorKind: 'virtual' });
    const busyId = busy.snapshot.employees.find((item) => item.title === 'Busy hand')?.id ?? '';
    const clearSeat = call({ action: 'createPosition', title: 'Contractor B', unitId });
    const clearPositionId = clearSeat.snapshot.positions.find((item) => item.title === 'Contractor B')?.id ?? '';
    const clear = call({ action: 'createEmployee', positionId: clearPositionId, title: 'Clear hand', actorKind: 'virtual' });
    const clearId = clear.snapshot.employees.find((item) => item.title === 'Clear hand')?.id ?? '';
    expect(busyId).toBeTruthy();
    expect(clearId).toBeTruthy();

    call({
      action: 'createAssignment',
      employeeId: busyId,
      title: 'Finish the brief',
    });
    const refused = workforceService.command({ action: 'removeEmployee', employeeId: busyId });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.message).toMatch(/Reassign or finish/i);
    expect(libraryService.get(busyId)).toBeTruthy();

    const deactivated = call({ action: 'setStatus', employeeId: keepId, status: 'disabled' });
    expect(deactivated.snapshot.employees.find((item) => item.id === keepId)?.status).toBe('disabled');
    expect(libraryService.get(keepId)).toBeTruthy();

    const removed = call({ action: 'removeEmployee', employeeId: clearId });
    expect(removed.snapshot.employees.some((item) => item.id === clearId)).toBe(false);
    expect(removed.snapshot.employees.some((item) => item.id === keepId)).toBe(true);
    expect(removed.snapshot.employees.some((item) => item.id === busyId)).toBe(true);
    expect(libraryService.get(clearId)).toBeNull();
  });

  it('drafts a budget increase, edits the proposal, and keeps reporting lines off team membership', () => {
    openLibrary();
    const created = call({ action: 'createUnit', title: 'Research' });
    const unitId = created.snapshot.units[0]?.id ?? '';
    const staffed = call({ action: 'applyTemplate', templateKey: 'research_analyst', unitId, staff: true });
    const employeeId = staffed.snapshot.employees[0]?.id ?? '';
    const budget = call({
      action: 'upsertBudgetPolicy',
      scope: 'employee',
      scopeId: employeeId,
      title: 'Analyst budget',
      monthlyLimit: 25,
      perExecutionLimit: 5,
      allowPaidFallback: true,
    });
    expect(budget.snapshot.policies[0]?.monthlyLimit).toBe(25);
    expect(budget.snapshot.policies[0]?.allowPaidFallback).toBe(true);
    const asked = call({
      action: 'upsertBudgetPolicy',
      actorEmployeeId: employeeId,
      scope: 'employee',
      scopeId: employeeId,
      title: 'Analyst budget',
      monthlyLimit: 40,
    });
    const proposal = asked.snapshot.proposals.find((item) => item.operations.some((operation) => operation.op === 'increase_budget'));
    expect(proposal?.state).toBe('draft');
    const edited = call({
      action: 'editProposal',
      proposalId: proposal?.id,
      title: 'Raise the analyst budget',
      benefit: 'Covers research runs',
      risks: 'Spend',
      costEstimate: 25,
    });
    expect(edited.snapshot.proposals.find((item) => item.id === proposal?.id)?.title).toBe('Raise the analyst budget');

    const objective = call({ action: 'objective', title: 'Survey the field', managerId: employeeId });
    const taskId = objective.snapshot.tasks.at(-1)?.id ?? '';
    const team = call({ action: 'createTeam', title: 'Survey team', objectiveTaskId: taskId, members: [] });
    const teamId = team.snapshot.teams[0]?.id ?? '';
    const member = call({ action: 'addTeamMember', teamId, employeeId, responsibility: 'author' });
    expect(member.snapshot.teams[0]?.members[0]?.employeeId).toBe(employeeId);
    expect(member.snapshot.employees[0]?.reportsToEmployeeId).toBeUndefined();
    const removed = call({ action: 'removeTeamMember', teamId, employeeId });
    expect(removed.snapshot.teams[0]?.members).toEqual([]);

    const snap = workforceService.snapshot();
    expect(snap.ok).toBe(true);
    if (!snap.ok) return;
    const loaded = snap.desk as Desk;
    expect(loaded.company?.title).toBe('My company');
    expect(loaded.templates.some((template) => template.key === 'cto' && template.defaultUnitTitle === 'Engineering')).toBe(true);
    expect(loaded.standingAuthority.some((item) => item.id === 'delegate_task')).toBe(true);
    expect(loaded.workload.find((item) => item.employeeId === employeeId)?.openAssignments.some((task) => task.id === taskId)).toBe(true);
    expect(fs.existsSync(path.join(libraryService.getRoot() ?? '', 'workforce', 'templates.json'))).toBe(true);
  });

  it('hires through a proposal, moves a position without changing the supervisor, and applies the hire', () => {
    openLibrary();
    const created = call({ action: 'createUnit', title: 'Editorial' });
    const unitId = created.snapshot.units[0]?.id ?? '';
    const other = call({ action: 'createUnit', title: 'Research' });
    const otherId = other.snapshot.units.find((unit) => unit.title === 'Research')?.id ?? '';
    const position = call({ action: 'createPosition', title: 'Editor', unitId });
    const positionId = position.snapshot.positions[0]?.id ?? '';
    const drafted = call({
      action: 'draftOrgProposal',
      title: 'Hire Ada',
      operations: [{ op: 'hire', title: 'Editor', name: 'Ada', unitId, positionId, actorKind: 'virtual' }],
    });
    const proposal = drafted.snapshot.proposals.at(-1);
    expect(proposal?.operations[0]?.op).toBe('hire');
    call({ action: 'transitionProposal', proposalId: proposal?.id, to: 'awaiting_approval' });
    call({ action: 'transitionProposal', proposalId: proposal?.id, to: 'approved', asOwner: true });
    const applied = call({ action: 'applyProposal', proposalId: proposal?.id });
    const ada = applied.snapshot.employees.find((employee) => employee.title === 'Editor');
    expect(ada?.status).toBe('active');
    const moved = call({
      action: 'updatePosition',
      positionId,
      unitId: otherId,
      title: 'Editor',
      status: 'active',
    });
    expect(moved.snapshot.positions.find((item) => item.id === positionId)?.unitId).toBe(otherId);
    const lead = moved.snapshot.employees.find((employee) => employee.title === 'Test Lead');
    expect(moved.snapshot.employees.find((employee) => employee.id === ada?.id)?.reportsToEmployeeId).toBe(lead?.id);
    const renamed = call({ action: 'updateEmployee', employeeId: ada?.id, name: 'Ada Lovelace' });
    const adaAfter = renamed.snapshot.employees.find((employee) => employee.id === ada?.id);
    expect(adaAfter?.title).toBe('Editor');
    expect(adaAfter?.name).toBe('Ada Lovelace');
  });

  it('prunes old technical agent_activity events beyond 100 while preserving all business events', () => {
    openLibrary();
    const orgId = libraryService.query({ entityType: 'company' })[0]?.id ?? '';
    expect(orgId).toBeTruthy();

    const techIds: string[] = [];
    const bizIds: string[] = [];
    libraryService.runBatch(() => {
      for (let i = 0; i < 120; i += 1) {
        const id = generateEntityId('WFEVT');
        techIds.push(id);
        const at = `2026-01-01T00:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}.000Z`;
        const created = libraryService.create({
          entityType: 'workforce_event',
          record: {
            $schema: 'mmg://schemas/workforce_event/1.0.0',
            schemaVersion: '1.0.0',
            id,
            entityType: 'workforce_event',
            organizationId: orgId,
            title: `Trace step ${i}`,
            category: 'agent_activity',
            at,
            createdAt: at,
            updatedAt: at,
            confidentiality: 'technical',
            severity: 'info',
          },
        });
        expect(created.ok, created.ok ? '' : created.message).toBe(true);
      }
      for (let i = 0; i < 3; i += 1) {
        const id = generateEntityId('WFEVT');
        bizIds.push(id);
        const at = `2025-01-01T00:00:0${i}.000Z`;
        const created = libraryService.create({
          entityType: 'workforce_event',
          record: {
            $schema: 'mmg://schemas/workforce_event/1.0.0',
            schemaVersion: '1.0.0',
            id,
            entityType: 'workforce_event',
            organizationId: orgId,
            title: `Decision ${i}`,
            category: 'decision',
            at,
            createdAt: at,
            updatedAt: at,
            confidentiality: 'business',
            severity: 'info',
          },
        });
        expect(created.ok, created.ok ? '' : created.message).toBe(true);
      }
    });

    const result = pruneOldTechnicalEvents(true);
    expect(result.pruned).toBe(20);

    const remaining = libraryService.getRecordsByTypeReadonly('workforce_event');
    const tech = remaining.filter((item) => item.record.confidentiality === 'technical');
    const biz = remaining.filter((item) => item.record.confidentiality !== 'technical');
    expect(tech.length).toBe(100);
    expect(biz.length).toBe(3);
    // Oldest technical events (0..19) were removed; newest (20..119) and all business events remain.
    expect(tech.some((item) => item.id === techIds[0])).toBe(false);
    expect(tech.some((item) => item.id === techIds[19])).toBe(false);
    expect(tech.some((item) => item.id === techIds[20])).toBe(true);
    expect(tech.some((item) => item.id === techIds[119])).toBe(true);
    for (const id of bizIds) {
      expect(biz.some((item) => item.id === id)).toBe(true);
    }
  }, 20_000);

  it('persists cleared optional employee fields across disk reload and organization.json resync', () => {
    openLibrary();
    const root = roots[roots.length - 1]!;
    const unitDesk = call({ action: 'createUnit', title: 'Scratch' });
    const employee = unitDesk.snapshot.employees.find((item) => item.title === 'Software Engineer');
    const bossId = unitDesk.snapshot.employees.find((item) => item.title === 'Test Lead')?.id ?? '';
    expect(employee).toBeTruthy();
    const employeeId = employee!.id;

    // Create a budget policy to attach to the employee.
    const budgetDesk = call({
      action: 'upsertBudgetPolicy',
      scope: 'employee',
      scopeId: employeeId,
      title: 'Engineer budget',
      monthlyLimit: 50,
    });
    const budgetPolicyId = budgetDesk.snapshot.policies.find((item) => item.id)?.id ?? '';
    expect(budgetPolicyId).toBeTruthy();

    // Populate all optional fields first.
    call({
      action: 'updateEmployee',
      employeeId,
      name: 'Quade',
      reportsToEmployeeId: bossId,
      preferredProviderId: 'provider-primary',
      fallbackProviderId: 'provider-fallback',
      preferredModelId: 'model-alpha',
      instructionsDocumentId: 'doc-instructions',
      executionPolicyId: 'exec-policy-1',
      budgetPolicyId,
      concurrencyLimit: 3,
      maxDelegationDepth: 2,
    });

    // Clear all optional fields.
    call({
      action: 'updateEmployee',
      employeeId,
      name: '',
      reportsToEmployeeId: null,
      preferredProviderId: null,
      fallbackProviderId: null,
      preferredModelId: null,
      instructionsDocumentId: null,
      executionPolicyId: null,
      budgetPolicyId: null,
      concurrencyLimit: null,
      maxDelegationDepth: null,
    });

    // Verify employee JSON omits cleared optional keys; the provider resets to Copilot.
    const empFile = path.join(root, 'workforce', 'employees', `${employeeId}.json`);
    const diskRecord = JSON.parse(fs.readFileSync(empFile, 'utf8')) as Record<string, unknown>;
    for (const key of [
      'name',
      'reportsToEmployeeId',
      'fallbackProviderId',
      'preferredModelId',
      'instructionsDocumentId',
      'executionPolicyId',
      'budgetPolicyId',
      'concurrencyLimit',
      'maxDelegationDepth',
    ]) {
      expect(diskRecord[key], `expected ${key} to be omitted from employee json`).toBeUndefined();
      expect(key in diskRecord, `expected ${key} not to be present in employee json`).toBe(false);
    }
    expect(diskRecord.preferredProviderId).toBe('copilot');

    // Export organization.json and verify it omits "name".
    call({ action: 'exportOrganization' });
    const orgFile = path.join(root, 'workforce', 'organization.json');
    const orgDoc = JSON.parse(fs.readFileSync(orgFile, 'utf8')) as {
      employees: Array<Record<string, unknown>>;
    };
    const orgEmp = orgDoc.employees.find((item) => item.id === employeeId);
    expect(orgEmp).toBeTruthy();
    expect('name' in orgEmp!).toBe(false);

    // Close and reopen library from disk, then reload organization.json.
    libraryService.close();
    const reopened = libraryService.open(root);
    if (!reopened.ok) throw new Error(reopened.error);

    const reloaded = call({ action: 'reloadOrganization' });
    const reloadedEmp = reloaded.snapshot.employees.find((item) => item.id === employeeId) as Record<string, unknown> | undefined;
    expect(reloadedEmp).toBeTruthy();
    expect(reloadedEmp?.name).toBeUndefined();
    const lead = reloaded.snapshot.employees.find((employee) => employee.title === 'Test Lead');
    expect(reloadedEmp?.reportsToEmployeeId).toBe(lead?.id);
    expect(reloadedEmp?.preferredProviderId).toBe('copilot');
    expect(reloadedEmp?.modelSelection).toBe('router');
    expect(reloadedEmp?.fallbackProviderId).toBeUndefined();
    expect(reloadedEmp?.preferredModelId).toBeUndefined();
    expect(reloadedEmp?.instructionsDocumentId).toBeUndefined();
    expect(reloadedEmp?.executionPolicyId).toBeUndefined();
    expect(reloadedEmp?.budgetPolicyId).toBeUndefined();
    expect(reloadedEmp?.concurrencyLimit).toBeUndefined();
    expect(reloadedEmp?.maxDelegationDepth).toBeUndefined();
  });

  it('persists empty employee.title across disk reload and organization.json resync while falling back to position title', () => {
    openLibrary();
    const root = roots[roots.length - 1]!;
    const unitDesk = call({ action: 'createUnit', title: 'Engineering' });
    const unitId = unitDesk.snapshot.units[0]?.id ?? '';
    const empDesk = call({ action: 'applyTemplate', templateKey: 'software_engineer', unitId, staff: true });
    const employee = empDesk.snapshot.employees[0]!;
    const position = empDesk.snapshot.positions.find((item) => item.id === employee.positionId)!;

    const updated = call({
      action: 'updateEmployee',
      employeeId: employee.id,
      title: '',
      // Clear the Softeng hire default so this case isolates empty-title → position-title fallback.
      name: '',
    });
    expect(updated.snapshot.employees.find((item) => item.id === employee.id)?.title).toBe('');
    expect(updated.snapshot.employees.find((item) => item.id === employee.id)?.name).toBeUndefined();

    const empFile = path.join(root, 'workforce', 'employees', `${employee.id}.json`);
    const diskRecord = JSON.parse(fs.readFileSync(empFile, 'utf8')) as { title?: unknown };
    expect(diskRecord.title).toBe('');

    call({ action: 'exportOrganization' });
    const orgFile = path.join(root, 'workforce', 'organization.json');
    const orgDoc = JSON.parse(fs.readFileSync(orgFile, 'utf8')) as {
      employees: Array<{ id?: string; title?: unknown }>;
    };
    expect(orgDoc.employees.find((item) => item.id === employee.id)?.title).toBe('');

    libraryService.close();
    const reopened = libraryService.open(root);
    if (!reopened.ok) throw new Error(reopened.error);

    const reloaded = call({ action: 'reloadOrganization' }) as Desk & {
      presence: Array<{ employeeId: string; title: string }>;
    };
    expect(reloaded.snapshot.employees.find((item) => item.id === employee.id)?.title).toBe('');
    expect(reloaded.presence.find((item) => item.employeeId === employee.id)?.title).toBe(position.title);
  });
});
