/**
 * Strict Branch Preview isolation tests:
 * When MMG_BRANCH_PREVIEW is set, workforceService recovery, engineer queueing/pumping,
 * pending CTO turn resumption, background ticks, and filesystem watchers MUST be hard no-ops.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BrowserWindow } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';

const hoisted = await vi.hoisted(async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const stateDir = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'mmg-preview-iso-'));
  process.env.MMG_WORKFORCE_STATE_DIR = stateDir;
  return {
    stateDir,
    runCopilot: vi.fn(async () => ({
      ok: true as const,
      text: 'Should never be called in preview mode.',
      sessionId: 'sess-never',
    })),
  };
});

vi.mock('electron', () => ({
  app: { getPath: () => hoisted.stateDir, getAppPath: () => process.cwd(), isPackaged: false },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
}));

vi.mock('./copilotAgent.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./copilotAgent.js')>()),
  locateCopilot: () => ({ node: 'node', script: 'agent.js' }),
  runCopilot: () => hoisted.runCopilot(),
}));

const { libraryService } = await import('../libraryService.js');
const { workforceService, __testEngineerQueue, __testPendingCtoTurns } = await import('./workforceService.js');
const { ensureCtoConversation } = await import('./conversations.js');
const { clearAllPendingCtoTurns, getPendingCtoTurn, writePendingCtoTurn } = await import('./pendingCtoTurns.js');
const { libraryWatcher } = await import('../watcher.js');
const { documentsRootsWatcher } = await import('../documentsWatcher.js');
const { wikiVaultWatcher } = await import('../wikiVaultWatcher.js');

const roots: string[] = [];
const originalPreviewEnv = process.env.MMG_BRANCH_PREVIEW;

function openLibraryWithStaff(): { root: string; employeeId: string; conversationId: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-preview-iso-lib-'));
  roots.push(root);
  initLibrary({ root, name: 'Preview isolation test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  const created = workforceService.command({ action: 'applyTemplate', templateKey: 'chief_of_staff', staff: true });
  if (!created.ok) throw new Error(created.message);
  const employees = (created.desk as { snapshot: { employees: Array<{ id: string }> } }).snapshot.employees;
  const employeeId = employees[0]!.id;
  const conversationId = ensureCtoConversation(employeeId).id;
  return { root, employeeId, conversationId };
}

beforeEach(() => {
  process.env.MMG_WORKFORCE_STATE_DIR = hoisted.stateDir;
  delete process.env.MMG_BRANCH_PREVIEW;
  clearAllPendingCtoTurns();
  __testEngineerQueue.clear();
  __testPendingCtoTurns.resetRecovered();
  hoisted.runCopilot.mockClear();
});

afterEach(() => {
  if (originalPreviewEnv === undefined) delete process.env.MMG_BRANCH_PREVIEW;
  else process.env.MMG_BRANCH_PREVIEW = originalPreviewEnv;
  libraryWatcher.stop();
  documentsRootsWatcher.stop();
  wikiVaultWatcher.stop();
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  clearAllPendingCtoTurns();
  __testEngineerQueue.clear();
  __testPendingCtoTurns.resetRecovered();
});

describe('MMG_BRANCH_PREVIEW strict isolation', () => {
  it('skips recoverAfterRestart, pending CTO resume, enqueueEngineer, and backgroundTick with 0 agent spawns and 0 lifecycle mutations', async () => {
    const { root, employeeId, conversationId } = openLibraryWithStaff();

    // Persist a pending CTO turn before enabling preview mode.
    writePendingCtoTurn({
      kind: 'converse',
      conversationId,
      employeeId,
      message: 'The owner says:\nDo not resume me in preview mode',
      mode: 'ask',
      libraryRoot: root,
    });

    process.env.MMG_BRANCH_PREVIEW = 'wf/preview-only-branch';
    __testPendingCtoTurns.resetRecovered();

    const snap = workforceService.snapshot();
    expect(snap.ok).toBe(true);

    __testPendingCtoTurns.resumeNow();
    __testEngineerQueue.enqueue({ taskId: 'TASK-PREVIEW-1' });
    __testEngineerQueue.enqueueFront({ taskId: 'TASK-PREVIEW-2' });
    const tick = workforceService.backgroundTick();

    expect(tick).toEqual({ providerCalls: 0 });
    expect(__testEngineerQueue.getQueue()).toEqual([]);
    expect(__testPendingCtoTurns.activeConversationIds()).toEqual([]);
    expect(__testPendingCtoTurns.resumingConversationIds()).toEqual([]);
    expect(hoisted.runCopilot).not.toHaveBeenCalled();

    // Pending CTO turn file remains completely untouched.
    expect(getPendingCtoTurn(conversationId)?.message).toContain('Do not resume me in preview mode');

    // Nested preview launch from inside a preview window is refused.
    const nested = await workforceService.previewBranch({ taskId: 'TASK-PREVIEW-1' });
    expect(nested.ok).toBe(false);
  });

  it('refuses to start libraryWatcher, documentsRootsWatcher, and wikiVaultWatcher when MMG_BRANCH_PREVIEW is set', () => {
    openLibraryWithStaff();
    process.env.MMG_BRANCH_PREVIEW = 'wf/preview-no-watchers';

    const watchSpy = vi.spyOn(fs, 'watch');
    const fakeWin = { webContents: { send: vi.fn() } } as unknown as BrowserWindow;

    libraryWatcher.start(fakeWin);
    documentsRootsWatcher.start(fakeWin);
    wikiVaultWatcher.start(fakeWin);

    expect(watchSpy).not.toHaveBeenCalled();
    watchSpy.mockRestore();
  });
});
