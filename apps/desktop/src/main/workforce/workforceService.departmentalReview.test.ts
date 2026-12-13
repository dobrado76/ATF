/**
 * Non-dev departmental Approve / Suggest / Discard — no silent accept-delete;
 * Approve requires visible artifact; Softeng board parity via pendingReviews.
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
process.env.MMG_WORKFORCE_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-dept-review-state-'));

function openLibrary(): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-dept-review-'));
  roots.push(root);
  initLibrary({ root, name: 'Departmental review test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
}

afterEach(() => {
  __testEngineerQueue.clear();
  __testLiveQaRuns.clear();
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function staffMarketing(): string {
  const desk = workforceService.command({ action: 'createUnit', title: 'Marketing' });
  if (!desk.ok) throw new Error(desk.message);
  const unitId = (desk.desk as { snapshot: { units: Array<{ id: string }> } }).snapshot.units[0]?.id ?? '';
  const seated = workforceService.command({
    action: 'applyTemplate',
    templateKey: 'marketing_manager',
    unitId,
    staff: true,
  });
  if (!seated.ok) throw new Error(seated.message);
  return (seated.desk as { snapshot: { employees: Array<{ id: string }> } }).snapshot.employees[0]?.id ?? '';
}

function staffEngineer(): string {
  const desk = workforceService.command({ action: 'createUnit', title: 'Engineering' });
  if (!desk.ok) throw new Error(desk.message);
  const unitId = (desk.desk as { snapshot: { units: Array<{ id: string }> } }).snapshot.units[0]?.id ?? '';
  const seated = workforceService.command({
    action: 'applyTemplate',
    templateKey: 'software_engineer',
    unitId,
    staff: true,
  });
  if (!seated.ok) throw new Error(seated.message);
  return (seated.desk as { snapshot: { employees: Array<{ id: string }> } }).snapshot.employees[0]?.id ?? '';
}

function createAssignment(employeeId: string, title: string, workKind?: string): string {
  const res = workforceService.command({
    action: 'createAssignment',
    employeeId,
    title,
    acceptanceCriteria: `Deliver ${title}`,
    ...(workKind ? { workKind } : {}),
  });
  if (!res.ok) throw new Error(res.message);
  const tasks = (res.desk as { snapshot: { tasks: Array<{ id: string; title: string }> } }).snapshot.tasks;
  const created = [...tasks].reverse().find((t) => t.title === title);
  if (!created) throw new Error(`Task not created: ${title}`);
  return created.id;
}

describe('departmental Approve / Suggest / Discard', () => {
  it('Approve accepts departmental deliverable with visible artifact; does not require eng workspace', async () => {
    openLibrary();
    const marq = staffMarketing();
    const taskId = createAssignment(marq, 'PASD campaign brief', 'marketing');

    expect(workforceService.command({
      action: 'recordEvidence',
      taskId,
      kind: 'campaign',
      ref: 'campaigns/pasd-q1',
      note: 'Draft campaign',
    }).ok).toBe(true);
    expect(workforceService.command({
      action: 'importReview',
      taskId,
      note: 'Campaign draft ready',
    }).ok).toBe(true);

    const pending = workforceService.pendingReviews();
    expect(pending.map((item) => item.taskId)).toContain(taskId);
    expect(pending.find((item) => item.taskId === taskId)?.kind).toBe('departmental');

    const approved = await workforceService.approveRun({ taskId });
    expect(approved.ok).toBe(true);
    if (approved.ok) {
      expect(approved.message).toMatch(/departmental path/i);
      const life = (approved.desk as { snapshot: { tasks: Array<{ id: string; assignment?: { lifecycle?: string } }> } })
        .snapshot.tasks.find((t) => t.id === taskId)?.assignment?.lifecycle;
      expect(life).toBe('completed');
    }
  });

  it('Suggest works without engineering workspace for departmental seats', () => {
    openLibrary();
    const marq = staffMarketing();
    const taskId = createAssignment(marq, 'Channel plan', 'marketing');
    expect(workforceService.command({
      action: 'recordEvidence',
      taskId,
      kind: 'campaign',
      ref: 'campaigns/channel-plan',
    }).ok).toBe(true);
    expect(workforceService.command({
      action: 'importReview',
      taskId,
      note: 'Ready',
    }).ok).toBe(true);

    const suggested = workforceService.requestChanges({
      taskId,
      comment: 'Tighten the CTA copy.',
    });
    expect(suggested.ok).toBe(true);
    if (suggested.ok) {
      expect(suggested.message).toMatch(/revision/i);
      const life = (suggested.desk as { snapshot: { tasks: Array<{ id: string; assignment?: { lifecycle?: string } }> } })
        .snapshot.tasks.find((t) => t.id === taskId)?.assignment?.lifecycle;
      expect(life).toBe('revision_required');
    }
  });

  it('Softeng awaiting_review with live branch appears on pendingReviews (Owner board)', () => {
    openLibrary();
    const eng = staffEngineer();
    const taskId = createAssignment(eng, 'Ship Softeng board parity', 'software');
    saveWorkspace({
      taskId,
      worktree: path.join(os.tmpdir(), `fake-wt-${taskId}`),
      branch: `wf/test-${taskId.slice(-6)}`,
      base: 'deadbeef',
      title: 'Ship Softeng board parity',
    });
    expect(workforceService.command({
      action: 'importReview',
      taskId,
      note: 'Checks passed',
    }).ok).toBe(true);

    const pending = workforceService.pendingReviews();
    expect(pending.map((item) => item.taskId)).toContain(taskId);
    expect(pending.find((item) => item.taskId === taskId)?.kind).toBe('engineering');
  });
});
