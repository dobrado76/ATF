import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { listPlanningProposals, listWorkSpecifications, type AttentionItem } from '@mmg/domain/workforce';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), isPackaged: false },
  BrowserWindow: { getAllWindows: () => [] },
  Notification: Object.assign(function Notification() {}, { isSupported: () => false }),
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
}));

const { libraryService } = await import('../libraryService.js');
const { workforceService } = await import('./workforceService.js');
const { attentionService } = await import('./attentionService.js');

const roots: string[] = [];

function openLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-attention-'));
  roots.push(root);
  initLibrary({ root, name: 'Attention test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  return root;
}

afterEach(() => {
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

type Snap = { employees: Array<{ id: string; title: string }>; tasks: Array<{ id: string; title: string; assignment?: { lifecycle?: string } }> };

function command(input: Record<string, unknown>): Snap {
  const result = workforceService.command(input);
  if (!result.ok) throw new Error(result.message);
  return (result.desk as unknown as { snapshot: Snap }).snapshot;
}

function items(input: { employeeId?: string; includeClosed?: boolean } = {}): AttentionItem[] {
  const result = attentionService.list(input);
  if (!result.ok) throw new Error(result.message);
  return result.items;
}

function scan(): { created: number; resolved: number; message: string } {
  const result = attentionService.scan();
  if (!result.ok) throw new Error(result.message);
  return result;
}

function logLines(root: string): number {
  const file = path.join(root, 'workforce', 'attention', 'observations.jsonl');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length : 0;
}

// New libraries are seeded with a Test Desk organization, so find seats by title, not position.
function chiefOfStaffId(snapshot: Snap): string {
  const cos = snapshot.employees.find((entry) => /chief of staff/i.test(entry.title));
  if (!cos) throw new Error('Chief of Staff was not staffed.');
  return cos.id;
}

function seedBlockedAssignment(): { cosId: string; taskId: string } {
  const cosId = chiefOfStaffId(command({ action: 'applyTemplate', templateKey: 'chief_of_staff', staff: true }));
  const assigned = command({ action: 'objective', title: 'Prepare the quarterly report', managerId: cosId, acceptanceCriteria: 'Report filed.' });
  const taskId = assigned.tasks.at(-1)!.id;
  command({ action: 'noteBlocker', taskId, employeeId: cosId, title: 'Waiting for finance figures' });
  return { cosId, taskId };
}

describe('attention service', () => {
  it('turns a blocked assignment into one item with evidence, without repeating on rescans', () => {
    const root = openLibrary();
    const { taskId } = seedBlockedAssignment();
    scan();
    const first = items().filter((item) => item.correlationKey === `task:${taskId}:health`);
    expect(first).toHaveLength(1);
    expect(first[0]!.evidence.some((entry) => entry.ref === taskId)).toBe(true);
    expect(first[0]!.scoreReasons.length).toBeGreaterThan(1);
    expect(fs.existsSync(path.join(root, 'workforce', 'attention', 'items.json'))).toBe(true);

    const total = items().length;
    const lines = logLines(root);
    for (let index = 0; index < 5; index += 1) expect(scan().created).toBe(0);
    expect(items()).toHaveLength(total);
    expect(logLines(root)).toBe(lines);
  });

  it('raises a reviewable planning proposal once and links it to the item', () => {
    const root = openLibrary();
    const { taskId } = seedBlockedAssignment();
    scan();
    const item = items().find((entry) => entry.correlationKey === `task:${taskId}:health`)!;
    const proposed = attentionService.propose({ itemId: item.id });
    expect(proposed.ok, proposed.ok ? '' : proposed.message).toBe(true);
    if (!proposed.ok) return;
    const proposals = listPlanningProposals(root);
    expect(proposals).toHaveLength(1);
    expect(proposals[0]!.state).toBe('proposed');
    expect(proposed.item.links.planningProposalId).toBe(proposals[0]!.id);
    expect(proposed.item.state).toBe('actioned');

    const again = attentionService.propose({ itemId: item.id });
    expect(again.ok).toBe(true);
    expect(listPlanningProposals(root)).toHaveLength(1);
  });

  it('detects resolution when the underlying condition clears', () => {
    openLibrary();
    const { taskId } = seedBlockedAssignment();
    scan();
    command({ action: 'intervene', kind: 'resume', taskId });
    const result = scan();
    expect(result.resolved).toBeGreaterThanOrEqual(1);
    const item = items({ includeClosed: true }).find((entry) => entry.correlationKey === `task:${taskId}:health`)!;
    expect(item.state).toBe('resolved');
    expect(item.resolution).toBeTruthy();
    expect(items().some((entry) => entry.correlationKey === `task:${taskId}:health`)).toBe(false);
  });

  it('assigns an overdue library task to an employee through the existing objective command', async () => {
    openLibrary();
    const cosId = chiefOfStaffId(command({ action: 'applyTemplate', templateKey: 'chief_of_staff', staff: true }));
    const created = libraryService.create({ entityType: 'task', record: { title: 'Renew the domain', status: 'backlog', priority: 'high', dueAt: '2020-01-01T00:00:00.000Z' } });
    expect(created.ok).toBe(true);
    scan();
    const overdue = items().find((entry) => entry.type === 'task_overdue');
    expect(overdue, JSON.stringify(items().map((entry) => entry.correlationKey))).toBeTruthy();
    const assigned = attentionService.assign({ itemId: overdue!.id, employeeId: cosId });
    expect(assigned.ok, assigned.ok ? '' : assigned.message).toBe(true);
    if (!assigned.ok) return;
    const snap = workforceService.snapshot();
    const tasks = snap.ok ? (snap.desk as unknown as { snapshot: Snap }).snapshot.tasks : [];
    expect(tasks.find((task) => task.id === assigned.taskId)?.title).toMatch(/\[Attention\] /);
    expect(assigned.item.links.taskId).toBe(assigned.taskId);
    expect(attentionService.assign({ itemId: overdue!.id, employeeId: cosId }).ok).toBe(false);
  });

  it('keeps items and actions across a restart and replays to the same state', () => {
    const root = openLibrary();
    const { taskId } = seedBlockedAssignment();
    scan();
    const item = items().find((entry) => entry.correlationKey === `task:${taskId}:health`)!;
    expect(attentionService.act({ itemId: item.id, action: 'snooze', until: new Date(Date.now() + 3_600_000).toISOString() }).ok).toBe(true);
    const before = items().length;

    libraryService.close();
    const reopened = libraryService.open(root);
    expect(reopened.ok).toBe(true);
    scan();
    const after = items();
    expect(after).toHaveLength(before);
    expect(after.find((entry) => entry.id === item.id)?.state).toBe('snoozed');

    const replay = attentionService.verifyReplay();
    expect(replay.ok && replay.matches, replay.ok ? replay.message : replay.message).toBe(true);
  });

  it('refuses analysis that would exceed the budget without creating work', async () => {
    const root = openLibrary();
    const { taskId } = seedBlockedAssignment();
    expect(attentionService.setPreferences({ analysisMonthlyBudgetUsd: 0 }).ok).toBe(true);
    scan();
    const item = items().find((entry) => entry.correlationKey === `task:${taskId}:health`)!;
    const result = await attentionService.analyse({ itemId: item.id });
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.message).toMatch(/budget/i);
    expect(listWorkSpecifications(root)).toHaveLength(0);
  });

  it('scopes items and actions for an employee without management authority', () => {
    openLibrary();
    const { taskId } = seedBlockedAssignment();
    const engineer = command({ action: 'applyTemplate', templateKey: 'software_engineer', staff: true }).employees.find((entry) => entry.title === 'Software Engineer')!;
    scan();
    const visible = items({ employeeId: engineer.id });
    expect(visible.some((entry) => entry.correlationKey === `task:${taskId}:health`)).toBe(false);
    const item = items().find((entry) => entry.correlationKey === `task:${taskId}:health`)!;
    expect(attentionService.act({ itemId: item.id, action: 'dismiss', employeeId: engineer.id }).ok).toBe(false);
    expect(attentionService.propose({ itemId: item.id, employeeId: engineer.id }).ok).toBe(false);
  });
});
