import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
  shell: { openPath: async () => '' },
}));

const { libraryService } = await import('../libraryService.js');
const { workforceService } = await import('./workforceService.js');
const { chatAttachmentService } = await import('./chatAttachmentService.js');

const roots: string[] = [];
process.env.MMG_WORKFORCE_STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-worklog-prompt-state-'));

function openLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-worklog-prompt-'));
  roots.push(root);
  initLibrary({ root, name: 'WorkLog prompt test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
  return root;
}

afterEach(() => {
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function pngDataUrl(): string {
  const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  return `data:image/png;base64,${b64}`;
}

describe('Work Log originatingPrompt persistence and projection', () => {
  it('persists originatingPrompt with screenshot attachment on chat-created task and surfaces it in workLog()', () => {
    openLibrary();

    const unitRes = workforceService.command({ action: 'createUnit', title: 'Engineering' });
    if (!unitRes.ok) throw new Error(unitRes.message);
    const unitId = (unitRes.desk as { snapshot: { units: Array<{ id: string }> } }).snapshot.units[0]?.id ?? '';

    const seated = workforceService.command({
      action: 'applyTemplate',
      templateKey: 'software_engineer',
      unitId,
      staff: true,
    });
    if (!seated.ok) throw new Error(seated.message);
    const employeeId = (seated.desk as { snapshot: { employees: Array<{ id: string }> } }).snapshot.employees[0]?.id ?? '';

    const pasted = chatAttachmentService.stageClipboardImage({
      employeeId,
      conversationId: 'desk-eng',
      dataUrl: pngDataUrl(),
      name: 'header-glitch.png',
    });
    if (!pasted.ok) throw new Error(pasted.message);
    const attachmentId = pasted.draft.attachments[0]?.id ?? '';
    expect(attachmentId).toBeTruthy();

    const promptText = 'Please fix the misaligned vermilion header badge shown in this screenshot.';
    const sent = workforceService.command({
      action: 'say',
      employeeId,
      text: promptText,
      conversationId: 'desk-eng',
      attachmentIds: [attachmentId],
    });
    if (!sent.ok) throw new Error(sent.message);

    // Verify canonical task record persisted originatingPrompt
    const tasks = libraryService.getRecordsByTypeReadonly('task');
    expect(tasks).toHaveLength(1);
    const rawTask = tasks[0]!.record as {
      id: string;
      originatingPrompt?: { text: string; sentAt: string; employeeId?: string; attachments?: Array<{ id: string; name?: string }> };
    };
    expect(rawTask.originatingPrompt?.text).toBe(promptText);
    expect(rawTask.originatingPrompt?.employeeId).toBe(employeeId);
    expect(rawTask.originatingPrompt?.sentAt).toBeTruthy();
    expect(rawTask.originatingPrompt?.attachments).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: attachmentId, name: 'header-glitch.png' })]),
    );

    // Verify workLog() surfaces originatingPrompt, prompt_attachment, and full-text search
    const logRes = workforceService.workLog({ query: 'vermilion' });
    expect(logRes.ok).toBe(true);
    if (!logRes.ok) return;
    expect(logRes.result.entries).toHaveLength(1);
    const entry = logRes.result.entries[0]!;
    expect(entry.taskId).toBe(rawTask.id);
    expect(entry.originatingPrompt?.text).toBe(promptText);
    expect(entry.attachments).toContainEqual(
      expect.objectContaining({
        kind: 'prompt_attachment',
        ref: attachmentId,
      }),
    );
  });
});
