import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary, reviewDraftConversationId } from '@mmg/domain';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
  shell: { openPath: async () => '' },
}));

vi.mock('./copilotAgent.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./copilotAgent.js')>()),
  locateCopilot: () => undefined,
}));

const { libraryService } = await import('../libraryService.js');
const { workforceService } = await import('./workforceService.js');
const { chatAttachmentService } = await import('./chatAttachmentService.js');
const { saveWorkspace } = await import('./engineerWorkspace.js');

const roots: string[] = [];
// Private run-state file: the shared temp dir is also used by parallel test files on Windows.
process.env.MMG_WORKFORCE_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-review-attach-state-'));

function openLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-review-attach-'));
  roots.push(root);
  initLibrary({ root, name: 'Review attach test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  return root;
}

afterEach(() => {
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function staffEngineer(): { employeeId: string; unitId: string } {
  // New libraries already seat a Software Engineer in the Engineering department.
  const current = workforceService.snapshot();
  if (!current.ok) throw new Error(current.message);
  const engineer = (current.desk as { snapshot: { employees: Array<{ id: string; title: string; unitId: string; status: string }> } })
    .snapshot.employees.find((item) => item.title === 'Software Engineer' && item.status === 'active');
  if (!engineer) throw new Error('The seeded Software Engineer is missing.');
  return { employeeId: engineer.id, unitId: engineer.unitId };
}

function pngDataUrl(): string {
  const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  return `data:image/png;base64,${b64}`;
}

function feedbackFromEvents(
  desk: { snapshot: { events: Array<{ title?: string; detail?: string; assignmentTaskId?: string }> } },
  taskId: string,
): string {
  const match = [...desk.snapshot.events].reverse().find((item) => {
    if (item.assignmentTaskId !== taskId || !item.detail) return false;
    try {
      const parsed = JSON.parse(item.detail) as { kind?: string; feedback?: string };
      return parsed.kind === 'owner_revision_feedback' && typeof parsed.feedback === 'string';
    } catch {
      return false;
    }
  });
  if (!match?.detail) return '';
  return (JSON.parse(match.detail) as { feedback: string }).feedback;
}

describe('requestChanges + Softeng mid-task attachments', () => {
  it('requestChanges accepts attachmentIds, puts manifest paths in engineer feedback, and clears the review draft', () => {
    openLibrary();
    const { employeeId } = staffEngineer();
    const created = workforceService.command({
      action: 'say',
      employeeId,
      text: 'Fix the Verify chips',
      conversationId: 'desk-softeng',
    });
    if (!created.ok) throw new Error(created.message);
    const taskId = (created.desk as {
      snapshot: { tasks: Array<{ id: string }> };
    }).snapshot.tasks[0]?.id ?? '';
    expect(taskId).toBeTruthy();

    saveWorkspace({
      taskId,
      worktree: path.join(os.tmpdir(), 'fake-wt'),
      branch: `wf/test-${taskId.slice(-6)}`,
      base: 'deadbeef',
      title: 'Fix the Verify chips',
    });

    const reviewed = workforceService.command({
      action: 'importReview',
      taskId,
      note: 'Checks passed in test harness',
    });
    if (!reviewed.ok) throw new Error(reviewed.message);

    const draftConversationId = reviewDraftConversationId(taskId);
    const staged = chatAttachmentService.stageClipboardImage({
      employeeId,
      conversationId: draftConversationId,
      dataUrl: pngDataUrl(),
      name: 'suggest-bug.png',
    });
    expect(staged.ok).toBe(true);
    if (!staged.ok) return;
    const attachmentId = staged.draft.attachments[0]?.id ?? '';
    const stagedPath = staged.draft.attachments[0]?.stagedPath ?? '';
    expect(attachmentId).toBeTruthy();

    const result = workforceService.requestChanges({
      taskId,
      comment: 'Tighten the padding on Suggest',
      attachmentIds: [attachmentId],
      conversationId: draftConversationId,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.message).toMatch(/attachment/i);

    const after = workforceService.snapshot();
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    const desk = after.desk as {
      snapshot: {
        tasks: Array<{ id: string; assignment?: { lifecycle?: string } }>;
        events: Array<{ title?: string; detail?: string; assignmentTaskId?: string }>;
      };
    };
    expect(desk.snapshot.tasks.find((item) => item.id === taskId)?.assignment?.lifecycle).toBe('revision_required');
    const feedback = feedbackFromEvents(desk, taskId);
    expect(feedback).toContain('Tighten the padding on Suggest');
    expect(feedback).toContain('suggest-bug.png');
    if (stagedPath) expect(feedback).toContain(stagedPath);

    const cleared = chatAttachmentService.getDraft({ employeeId, conversationId: draftConversationId });
    expect(cleared.ok).toBe(true);
    if (cleared.ok) expect(cleared.draft.attachments).toHaveLength(0);
  });

  it('Softeng mid-task say with attachments enqueues revision feedback instead of No provider was called', () => {
    openLibrary();
    const { employeeId } = staffEngineer();
    const created = workforceService.command({
      action: 'say',
      employeeId,
      text: 'Ship mid-task attach',
      conversationId: 'desk-softeng-2',
    });
    if (!created.ok) throw new Error(created.message);
    const taskId = (created.desk as { snapshot: { tasks: Array<{ id: string }> } }).snapshot.tasks[0]?.id ?? '';
    saveWorkspace({
      taskId,
      worktree: path.join(os.tmpdir(), 'fake-wt-2'),
      branch: `wf/mid-${taskId.slice(-6)}`,
      base: 'cafebabe',
      title: 'Ship mid-task attach',
    });
    const reviewed = workforceService.command({ action: 'importReview', taskId, note: 'ready' });
    if (!reviewed.ok) throw new Error(reviewed.message);

    const staged = chatAttachmentService.stageClipboardImage({
      employeeId,
      conversationId: 'desk-softeng-2',
      dataUrl: pngDataUrl(),
      name: 'mid-task.png',
    });
    expect(staged.ok).toBe(true);
    if (!staged.ok) return;
    const attachmentId = staged.draft.attachments[0]?.id ?? '';
    const stagedPath = staged.draft.attachments[0]?.stagedPath ?? '';

    const said = workforceService.command({
      action: 'say',
      employeeId,
      conversationId: 'desk-softeng-2',
      text: 'Here is the screenshot of the bug',
      attachmentIds: [attachmentId],
    });
    expect(said.ok).toBe(true);
    if (!said.ok) return;
    expect(said.message).not.toMatch(/No provider was called/i);
    expect(said.message).toMatch(/Sent to the engineer as revision feedback/i);

    const after = workforceService.snapshot();
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    const desk = after.desk as {
      snapshot: {
        tasks: Array<{ id: string; assignment?: { lifecycle?: string } }>;
        events: Array<{ title?: string; detail?: string; assignmentTaskId?: string }>;
      };
    };
    expect(desk.snapshot.tasks.find((item) => item.id === taskId)?.assignment?.lifecycle).toBe('revision_required');
    const feedback = feedbackFromEvents(desk, taskId);
    expect(feedback).toContain('Here is the screenshot of the bug');
    expect(feedback).toContain('mid-task.png');
    if (stagedPath) expect(feedback).toContain(stagedPath);
  });
});
