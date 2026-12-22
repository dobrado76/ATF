/**
 * Deterministic Cosner converse resume-after-restart.
 * Scripted GitHub Copilot agent — no paid inference.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { saveTestCase } from '@mmg/domain/testing';
import { generateEntityId } from '@mmg/schemas';

type ScriptedAgentResult =
  | { ok: true; text: string; sessionId: string }
  | { ok: false; message: string };

const hoisted = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const stateDir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'mmg-cto-resume-'));
  process.env.MMG_WORKFORCE_STATE_DIR = stateDir;
  return {
    stateDir,
    workspaces: {} as Record<string, { taskId: string; worktree: string; branch: string; base: string; title?: string; fixRounds?: number }>,
    runCopilot: vi.fn(async (_input: { prompt: string }): Promise<ScriptedAgentResult> => ({
      ok: true,
      text: 'Resumed Cosner reply after BCC restart.',
      sessionId: 'sess-resume-1',
    })),
  };
});

vi.mock('electron', () => ({
  app: { getPath: () => hoisted.stateDir, getAppPath: () => process.cwd() },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
}));

vi.mock('../supervisorClient.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../supervisorClient.js')>()),
  supervisorRestart: vi.fn(async () => undefined),
  supervisorStatus: vi.fn(async () => ({
    ok: true,
    mode: 'dev',
    supervisorOwned: false,
    canRestart: false,
    message: 'No supervisor in tests.',
  })),
}));

vi.mock('./copilotAgent.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./copilotAgent.js')>()),
  locateCopilot: () => ({ node: 'node', script: 'agent.js' }),
  startCopilotStream: vi.fn(() => ({ error: 'Mocked engineer disabled in ctoResume test' })),
  runCopilot: (input: { prompt: string }) => hoisted.runCopilot(input),
}));

vi.mock('./engineerWorkspace.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./engineerWorkspace.js')>()),
  readWorkspaces: vi.fn(() => ({ ...hoisted.workspaces })),
  saveWorkspace: vi.fn((run: { taskId: string; remove?: true; worktree?: string; branch?: string; base?: string; title?: string; fixRounds?: number }) => {
    if ('remove' in run && run.remove) {
      delete hoisted.workspaces[run.taskId];
    } else if (run.worktree && run.branch && run.base) {
      hoisted.workspaces[run.taskId] = {
        taskId: run.taskId,
        worktree: run.worktree,
        branch: run.branch,
        base: run.base,
        title: run.title,
        fixRounds: run.fixRounds,
      };
    }
  }),
  createWorkspace: vi.fn(async (_repo: string, taskId: string, title: string) => {
    const ws = {
      taskId,
      worktree: path.join(hoisted.stateDir, 'worktrees', taskId),
      branch: `wf/mock-${taskId.toLowerCase()}`,
      base: '0000000000000000000000000000000000000000',
      title,
      fixRounds: 0,
    };
    hoisted.workspaces[taskId] = ws;
    return ws;
  }),
  removeWorkspace: vi.fn(async (_repo: string, workspace: { taskId: string }) => {
    delete hoisted.workspaces[workspace.taskId];
  }),
  commitWork: vi.fn(async () => false),
  changeSummary: vi.fn(async () => ({ files: [], stat: '', lineDelta: 0 })),
  runChecks: vi.fn(async () => []),
  applyToWorkingCopy: vi.fn(async () => ({
    ok: true as const,
    files: [],
    mode: 'merge-commit' as const,
    held: false,
    alreadyOnMain: false,
  })),
  landBranchOnMain: vi.fn(async () => ({
    ok: true as const,
    files: [],
    pushMessage: '',
    alreadyOnMain: false,
  })),
  landBranchOnLocalMain: vi.fn(async () => ({
    ok: true as const,
    files: [],
    alreadyOnMain: false,
    message: '',
  })),
  syncWorkspaceWithMain: vi.fn(async () => ({
    ok: true as const,
    status: 'merged_clean' as const,
    conflictedFiles: [],
    mainHead: '0000000000000000000000000000000000000000',
  })),
  pushMainToOrigin: vi.fn(async () => ({
    ok: true as const,
    branch: 'main',
    commitSha: '0000000',
    committed: false,
    message: '',
  })),
  restoreHeldMain: vi.fn(async () => ({ ok: true as const, message: '' })),
}));

const { libraryService } = await import('../libraryService.js');
const { workforceService, __testEngineerQueue, __testPendingCtoTurns } = await import('./workforceService.js');
const { ensureCtoConversation } = await import('./conversations.js');
const {
  clearAllPendingCtoTurns,
  ctoTurnResumePrompt,
  getPendingCtoTurn,
  writePendingCtoTurn,
} = await import('./pendingCtoTurns.js');

const roots: string[] = [];

function openLibraryWithCosner(): { root: string; employeeId: string; conversationId: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-cto-resume-lib-'));
  roots.push(root);
  initLibrary({ root, name: 'CTO resume test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  const created = workforceService.command({ action: 'applyTemplate', templateKey: 'chief_of_staff', staff: true });
  if (!created.ok) throw new Error(created.message);
  const employees = (created.desk as { snapshot: { employees: Array<{ id: string }> } }).snapshot.employees;
  const employeeId = employees[0]?.id;
  if (!employeeId) throw new Error('Expected Cosner employee');
  const conversationId = ensureCtoConversation(employeeId).id;
  return { root, employeeId, conversationId };
}

function deskEvents(conversationId: string): Array<{ category: string; title: string; correlationId?: string }> {
  const snap = workforceService.snapshot();
  if (!snap.ok) return [];
  const desk = snap.desk as {
    snapshot: { events: Array<{ category: string; title: string; correlationId?: string }> };
  };
  return desk.snapshot.events.filter((item) => item.correlationId === conversationId);
}

beforeEach(() => {
  process.env.MMG_WORKFORCE_STATE_DIR = hoisted.stateDir;
  for (const key of Object.keys(hoisted.workspaces)) delete hoisted.workspaces[key];
  // Hold the background engineer queue so Cosner assignment fences do not trigger
  // asynchronous engineer/reportToCto loops during converse-resume tests.
  __testEngineerQueue.clear();
  __testEngineerQueue.setBusy(true);
  clearAllPendingCtoTurns();
  __testPendingCtoTurns.resetRecovered();
  hoisted.runCopilot.mockClear();
  hoisted.runCopilot.mockImplementation(async (_input: { prompt: string }): Promise<ScriptedAgentResult> => ({
    ok: true,
    text: 'Resumed Cosner reply after BCC restart.',
    sessionId: 'sess-resume-1',
  }));
});

afterEach(() => {
  __testEngineerQueue.clear();
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  clearAllPendingCtoTurns();
  __testPendingCtoTurns.resetRecovered();
});

describe('workforce Cosner converse resume after BCC restart', () => {
  it('lets the Test Lead delegate an ATF capability to Engineering without executive authority', async () => {
    const { root } = openLibraryWithCosner();
    const saved = saveTestCase(root, { id: 'TC-LEAD', title: 'Inspect this case', kind: 'cli', command: 'echo inspection' });
    if (!saved.ok) throw new Error(saved.errors.join(' '));
    const snapshot = workforceService.snapshot();
    expect(snapshot.ok).toBe(true);
    if (!snapshot.ok) throw new Error(snapshot.message);
    const employees = snapshot.desk.snapshot.employees;
    const lead = employees.find((employee) => employee.title === 'Test Lead');
    const engineer = employees.find((employee) => employee.title === 'Software Engineer');
    expect(lead).toBeDefined();
    expect(engineer).toBeDefined();
    if (!lead || !engineer) throw new Error('Expected Test Lead and Software Engineer');

    hoisted.runCopilot.mockImplementation(async ({ prompt }): Promise<ScriptedAgentResult> => {
      expect(prompt).toContain('You are the Test Lead for ATF');
      expect(prompt).toContain('Current testing inventory and recent run summaries');
      expect(prompt).toContain('echo inspection');
      expect(prompt).not.toContain('HAVE FULL EXECUTIVE AUTHORITY');
      return {
        ok: true,
        text: ['```assignment', 'Title: Add a desktop automation modality', 'Assignee: Software Engineer', 'Verify the capability with regression tests.', '```'].join('\n'),
        sessionId: 'test-lead-delegation',
      };
    });
    const result = await workforceService.converse({
      action: 'say',
      employeeId: lead.id,
      text: 'Implement a new desktop automation modality for ATF and inspect TC-LEAD.',
      mode: 'agent',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.desk.snapshot.tasks).toContainEqual(expect.objectContaining({
      title: 'Add a desktop automation modality',
      assignment: expect.objectContaining({ assigneeEmployeeId: engineer.id, supervisorEmployeeId: lead.id }),
    }));
  });

  it('dispatches an assigned Test Lead task into an Engineering assignment', async () => {
    openLibraryWithCosner();
    const snapshot = workforceService.snapshot();
    if (!snapshot.ok) throw new Error(snapshot.message);
    const lead = snapshot.desk.snapshot.employees.find((employee) => employee.title === 'Test Lead');
    const engineer = snapshot.desk.snapshot.employees.find((employee) => employee.title === 'Software Engineer');
    if (!lead || !engineer) throw new Error('Expected Test Lead and Software Engineer');
    const taskId = generateEntityId('TASK');
    const created = libraryService.create({
      entityType: 'task',
      record: {
        $schema: 'mmg://schemas/task/1.0.0', schemaVersion: '1.0.0', entityType: 'task',
        id: taskId, title: 'Improve desktop automation capability', status: 'backlog',
        assignee: lead.id,
        assignment: { assigneeEmployeeId: lead.id, lifecycle: 'accepted', workKind: 'general' },
      },
    });
    if (!created.ok) throw new Error(created.message);
    hoisted.runCopilot.mockImplementation(async ({ prompt }): Promise<ScriptedAgentResult> => {
      expect(prompt).toContain('You are the Test Lead for ATF');
      return {
        ok: true,
        text: ['```assignment', 'Title: Implement a desktop automation driver', 'Assignee: Software Engineer', 'Add focused regression tests.', '```'].join('\n'),
        sessionId: 'test-lead-assignment',
      };
    });
    const result = await workforceService.dispatch({ taskId });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);
    expect(result.desk.snapshot.tasks).toContainEqual(expect.objectContaining({
      title: 'Implement a desktop automation driver',
      parentTaskId: taskId,
      assignment: expect.objectContaining({ assigneeEmployeeId: engineer.id, supervisorEmployeeId: lead.id }),
    }));
  });

  it('persists a pending turn while converse is in flight and clears it when the reply lands', async () => {
    const { root, employeeId, conversationId } = openLibraryWithCosner();

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    hoisted.runCopilot.mockImplementation(async (_input: { prompt: string }) => {
      await gate;
      return { ok: true as const, text: 'Live Cosner reply.', sessionId: 'sess-live' };
    });

    const conversePromise = workforceService.converse({
      action: 'say',
      employeeId,
      conversationId,
      text: 'Please finish the resume work.',
      mode: 'ask',
    });

    await vi.waitFor(() => {
      expect(getPendingCtoTurn(conversationId)?.libraryRoot).toBe(root);
      expect(getPendingCtoTurn(conversationId)?.message).toContain('Please finish the resume work.');
    });

    release();
    const result = await conversePromise;
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.reply).toContain('Live Cosner reply.');
    expect(getPendingCtoTurn(conversationId)).toBeUndefined();
  });

  it('auto-resumes a stranded pending turn on snapshot without inventing a second owner instruction', async () => {
    const { root, employeeId, conversationId } = openLibraryWithCosner();
    const ownerMessage = 'The owner says:\nOwner instruction before restart';

    writePendingCtoTurn({
      kind: 'converse',
      conversationId,
      employeeId,
      message: ownerMessage,
      mode: 'ask',
      libraryRoot: root,
      originatingPrompt: {
        text: 'Owner instruction before restart',
        sentAt: new Date().toISOString(),
        employeeId,
      },
    });

    __testPendingCtoTurns.resetRecovered();
    const snap = workforceService.snapshot();
    expect(snap.ok).toBe(true);

    await vi.waitFor(() => {
      expect(hoisted.runCopilot).toHaveBeenCalled();
    });

    const firstCall = hoisted.runCopilot.mock.calls[0]?.[0] as { prompt?: string } | undefined;
    const resumePrompt = String(firstCall?.prompt ?? '');
    expect(resumePrompt).toContain(ctoTurnResumePrompt(ownerMessage));
    expect(resumePrompt).toContain('Owner instruction before restart');

    await vi.waitFor(() => {
      expect(getPendingCtoTurn(conversationId)).toBeUndefined();
    });

    const events = deskEvents(conversationId);
    expect(events.filter((item) => item.category === 'instruction')).toHaveLength(0);
    expect(events.some((item) => item.category === 'status' && /Automatically resuming/i.test(item.title))).toBe(true);
    expect(events.some((item) => item.category === 'reply' && /Resumed Cosner reply/i.test(item.title))).toBe(true);
  });

  it('keeps pending and retries after a transient GitHub Copilot failure instead of voiding the owner prompt', async () => {
    const { root, employeeId, conversationId } = openLibraryWithCosner();
    const softeng = workforceService.command({ action: 'applyTemplate', templateKey: 'software_engineer', staff: true });
    expect(softeng.ok).toBe(true);
    const ownerMessage = 'The owner says:\nFinish the Softeng assignment fence';

    writePendingCtoTurn({
      kind: 'converse',
      conversationId,
      employeeId,
      message: ownerMessage,
      mode: 'ask',
      libraryRoot: root,
      originatingPrompt: {
        text: 'Finish the Softeng assignment fence',
        sentAt: new Date().toISOString(),
        employeeId,
      },
    });

    hoisted.runCopilot
      .mockImplementationOnce(async (): Promise<ScriptedAgentResult> => ({
        ok: false,
        message: 'GitHub Copilot CLI unavailable.',
      }))
      .mockImplementation(async (): Promise<ScriptedAgentResult> => ({
        ok: true,
        text: [
          'Here is the Softeng work.',
          '```assignment',
          'Title: Resume fence must land',
          'AcceptanceCriteria: Softeng task created from resumed Cosner reply.',
          'Assignee: Softeng',
          '```',
        ].join('\n'),
        sessionId: 'sess-resume-retry',
      }));

    __testPendingCtoTurns.resetRecovered();
    __testPendingCtoTurns.resumeNow();

    await vi.waitFor(() => {
      expect(hoisted.runCopilot).toHaveBeenCalledTimes(1);
    });
    expect(getPendingCtoTurn(conversationId)?.message).toBe(ownerMessage);

    const midEvents = deskEvents(conversationId);
    expect(midEvents.some((item) => item.category === 'blocker')).toBe(false);
    expect(midEvents.filter((item) => item.category === 'instruction')).toHaveLength(0);

    __testPendingCtoTurns.clearResumeCooldown(conversationId);
    __testPendingCtoTurns.resumeNow();

    await vi.waitFor(() => {
      expect(getPendingCtoTurn(conversationId)).toBeUndefined();
    });

    const events = deskEvents(conversationId);
    expect(events.filter((item) => item.category === 'status' && /Automatically resuming/i.test(item.title))).toHaveLength(1);
    expect(events.some((item) => item.category === 'reply' && /Softeng work/i.test(item.title))).toBe(true);

    const snap = workforceService.snapshot();
    expect(snap.ok).toBe(true);
    if (!snap.ok) return;
    const tasks = (snap.desk as { snapshot: { tasks: Array<{ title: string; originatingPrompt?: { text: string } }> } })
      .snapshot.tasks;
    const created = tasks.find((task) => task.title === 'Resume fence must land');
    expect(created).toBeDefined();
    expect(created?.originatingPrompt?.text).toBe('Finish the Softeng assignment fence');
  });

  it('resumes an incomplete clientRequestId turn and still lands Softeng assignment fences', async () => {
    const { employeeId, conversationId } = openLibraryWithCosner();
    const softeng = workforceService.command({ action: 'applyTemplate', templateKey: 'software_engineer', staff: true });
    expect(softeng.ok).toBe(true);

    const clientRequestId = 'outbox_incomplete_1';
    const ownerText = 'Let’s do it — Model Router + queueable Send';

    // Persist instruction, then throw before recordCtoReply so the turn stays unsettled.
    hoisted.runCopilot.mockImplementation(async () => {
      throw new Error('GitHub Copilot child killed mid-turn');
    });
    const first = await workforceService.converse({
      action: 'say',
      employeeId,
      conversationId,
      text: ownerText,
      clientRequestId,
      mode: 'ask',
    });
    expect(first.ok).toBe(false);
    expect(getPendingCtoTurn(conversationId)?.message).toContain(ownerText);

    const mid = deskEvents(conversationId);
    expect(mid.some((item) => item.category === 'instruction')).toBe(true);
    expect(mid.some((item) => item.category === 'reply')).toBe(false);

    // Prevent background snapshot-resume from racing the explicit clientRequestId retry.
    __testPendingCtoTurns.clearResumeCooldown(conversationId);
    __testPendingCtoTurns.resetRecovered();

    hoisted.runCopilot.mockImplementation(async (): Promise<ScriptedAgentResult> => ({
      ok: true,
      text: [
        'Starting Softeng on that work.',
        '```assignment',
        'Title: Restore Cosner Softeng delivery',
        'AcceptanceCriteria: Softeng task exists after incomplete clientRequestId resume.',
        'Assignee: Softeng',
        '```',
      ].join('\n'),
      sessionId: 'sess-incomplete-resume',
    }));

    const retry = await workforceService.converse({
      action: 'say',
      employeeId,
      conversationId,
      text: ownerText,
      clientRequestId,
      mode: 'ask',
    });
    expect(retry.ok).toBe(true);
    expect(getPendingCtoTurn(conversationId)).toBeUndefined();

    const snap = workforceService.snapshot();
    expect(snap.ok).toBe(true);
    if (!snap.ok) return;
    const tasks = (snap.desk as { snapshot: { tasks: Array<{ title: string }> } }).snapshot.tasks;
    expect(tasks.some((task) => task.title === 'Restore Cosner Softeng delivery')).toBe(true);
    // Explicit resume returns the Softeng handoff; a pure ACK is only valid once Softeng already exists.
    if (retry.ok && retry.message === 'Already recorded.') {
      expect(tasks.some((task) => task.title === 'Restore Cosner Softeng delivery')).toBe(true);
    } else if (retry.ok) {
      expect(retry.reply ?? retry.message ?? '').toMatch(/Softeng|assignment|Restore Cosner/i);
    }

    // Settled retry is a pure ACK — no second Softeng task.
    hoisted.runCopilot.mockClear();
    const ack = await workforceService.converse({
      action: 'say',
      employeeId,
      conversationId,
      text: ownerText,
      clientRequestId,
      mode: 'ask',
    });
    expect(ack.ok).toBe(true);
    if (ack.ok) expect(ack.message).toMatch(/Already recorded/i);
    expect(hoisted.runCopilot).not.toHaveBeenCalled();
    const after = workforceService.snapshot();
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    const softengTasks = (after.desk as { snapshot: { tasks: Array<{ title: string }> } })
      .snapshot.tasks.filter((task) => task.title === 'Restore Cosner Softeng delivery');
    expect(softengTasks).toHaveLength(1);
  });

  it('does not re-ask GitHub Copilot when a reply already settled after the pending turn started', async () => {
    const { root, employeeId, conversationId } = openLibraryWithCosner();
    const startedAt = new Date(Date.now() - 60_000).toISOString();

    const live = await workforceService.converse({
      action: 'say',
      employeeId,
      conversationId,
      text: 'Follow-up that completes',
      mode: 'ask',
    });
    expect(live.ok).toBe(true);

    writePendingCtoTurn({
      kind: 'converse',
      conversationId,
      employeeId,
      message: 'The owner says:\nStale pending',
      mode: 'ask',
      libraryRoot: root,
      startedAt,
    });

    hoisted.runCopilot.mockClear();
    __testPendingCtoTurns.resetRecovered();
    __testPendingCtoTurns.resumeNow();

    await vi.waitFor(() => {
      expect(getPendingCtoTurn(conversationId)).toBeUndefined();
    });
    expect(hoisted.runCopilot).not.toHaveBeenCalled();
  });
});
