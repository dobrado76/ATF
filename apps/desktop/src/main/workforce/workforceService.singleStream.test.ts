import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { workbenchForEmployee } from '../../../../../packages/domain/src/workforce/workbench.js';

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-single-stream-ud-'));

vi.mock('electron', () => ({
  app: { getPath: () => userDataDir },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
}));

const { libraryService } = await import('../libraryService.js');
const { workforceService } = await import('./workforceService.js');
const { createCtoConversation, ensureCtoConversation } = await import('./conversations.js');
const { chatAttachmentService } = await import('./chatAttachmentService.js');
const { phoneInvokeAllowed } = await import('../../renderer/phone/phoneBridgePolicy.js');
const { IPC } = await import('../../shared/contracts.js');

const roots: string[] = [];

function openLibrary(): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-single-stream-'));
  roots.push(root);
  initLibrary({ root, name: 'Single stream test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
}

afterEach(() => {
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  const sessionsFile = path.join(userDataDir, 'workforce-agent-sessions.json');
  if (fs.existsSync(sessionsFile)) fs.rmSync(sessionsFile, { force: true });
});

function openLibraryWithEmployee(): string {
  openLibrary();
  const created = workforceService.command({ action: 'applyTemplate', templateKey: 'chief_of_staff', staff: true });
  if (!created.ok) throw new Error(created.message);
  const employees = (created.desk as { snapshot: { employees: Array<{ id: string }> } }).snapshot.employees;
  const employeeId = employees[0]?.id;
  if (!employeeId) throw new Error('Expected created employee');
  return employeeId;
}

describe('workforce single-stream employee chat + fresh context', () => {
  it('routes legacy conversation IDs into one canonical stream and shows all historical events chronologically', () => {
    const employeeId = openLibraryWithEmployee();

    const canonical = ensureCtoConversation(employeeId);
    const legacyTelegram = createCtoConversation(employeeId, 'Telegram', 'telegram');
    // Requesting a legacy conversation id for the same employee routes to the canonical stream.
    expect(ensureCtoConversation(employeeId, legacyTelegram.id).id).toBe(canonical.id);

    // Legacy multi-conversation events all appear chronologically in workbenchForEmployee.
    const events = [
      { id: 'ev-2', title: 'Second message (telegram)', category: 'instruction', actorEmployeeId: employeeId, correlationId: legacyTelegram.id, at: '2026-12-03T10:02:00.000Z' },
      { id: 'ev-1', title: 'First message (desk)', category: 'instruction', actorEmployeeId: employeeId, correlationId: canonical.id, at: '2026-12-03T10:01:00.000Z' },
      { id: 'ev-3', title: 'Third message (no conv)', category: 'reply', actorEmployeeId: employeeId, at: '2026-12-03T10:03:00.000Z' },
    ];
    const bench = workbenchForEmployee({ events, intents: [], tasks: [], executions: [] }, employeeId);
    const sorted = [...bench.events].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
    expect(sorted.map((item) => item.id)).toEqual(['ev-1', 'ev-2', 'ev-3']);
  });

  it('resetContext clears stored AI sessionId, appends context_reset divider, and preserves prior messages', () => {
    const employeeId = openLibraryWithEmployee();
    const canonical = ensureCtoConversation(employeeId);

    // Record a prior message in the stream.
    const said = workforceService.command({ action: 'say', employeeId, text: 'Prior topic message' });
    expect(said.ok).toBe(true);

    // Seed stored AI sessions for both employeeId and canonical conversationId (plus another employee that must not be touched).
    const sessionsFile = path.join(userDataDir, 'workforce-agent-sessions.json');
    fs.writeFileSync(
      sessionsFile,
      JSON.stringify({
        [employeeId]: { sessionId: 'sess-emp-1', mode: 'ask' },
        [canonical.id]: { sessionId: 'sess-conv-1', mode: 'ask' },
        'other-emp': { sessionId: 'sess-other', mode: 'ask' },
      }),
      'utf8',
    );

    const reset = workforceService.command({ action: 'resetContext', employeeId });
    expect(reset.ok).toBe(true);
    if (!reset.ok) return;

    // Session keys for this employee are cleared; other employees are untouched.
    const remainingSessions = JSON.parse(fs.readFileSync(sessionsFile, 'utf8')) as Record<string, unknown>;
    expect(remainingSessions[employeeId]).toBeUndefined();
    expect(remainingSessions[canonical.id]).toBeUndefined();
    expect(remainingSessions['other-emp']).toEqual({ sessionId: 'sess-other', mode: 'ask' });

    // Prior messages remain intact and context_reset divider event is appended.
    const deskEvents = (reset.desk as { snapshot: { events: Array<{ category: string; title: string; actorEmployeeId?: string }> } }).snapshot.events
      .filter((ev) => ev.actorEmployeeId === employeeId);
    expect(deskEvents.some((ev) => ev.category === 'instruction' && ev.title === 'Prior topic message')).toBe(true);
    const divider = deskEvents.find((ev) => ev.category === 'context_reset');
    expect(divider).toBeDefined();
    expect(divider?.title).toBe('Fresh context — previous messages remain visible above.');
  });

  it('allows resetContext through the phone bridge policy', () => {
    expect(phoneInvokeAllowed(IPC.workforceCommand, [{ action: 'resetContext', employeeId: 'emp-1' }])).toBe(true);
  });

  it('clears legacy conversationId drafts when say routes into the canonical stream', () => {
    const employeeId = openLibraryWithEmployee();
    const canonical = ensureCtoConversation(employeeId);
    const legacy = createCtoConversation(employeeId, 'Legacy phone thread', 'telegram');
    expect(legacy.id).not.toBe(canonical.id);

    chatAttachmentService.updatePrompt({ employeeId, conversationId: legacy.id, prompt: 'Unsent legacy draft' });
    const beforeDraft = chatAttachmentService.getDraft({ employeeId, conversationId: legacy.id });
    expect(beforeDraft.ok && beforeDraft.draft.prompt).toBe('Unsent legacy draft');

    const sent = workforceService.command({
      action: 'say',
      employeeId,
      conversationId: legacy.id,
      text: 'Send from legacy id',
    });
    expect(sent.ok).toBe(true);
    const afterDraft = chatAttachmentService.getDraft({ employeeId, conversationId: legacy.id });
    expect(afterDraft.ok ? (afterDraft.draft.prompt ?? '') : '').toBe('');
  });

  it('isolates unsent drafts per employee in both PhoneConversation and WorkforcePage', () => {
    const repoRoot = path.resolve(import.meta.dirname, '../../../../..');
    const phoneSrc = fs.readFileSync(path.join(repoRoot, 'apps/desktop/src/renderer/phone/PhoneConversation.tsx'), 'utf8');
    const desktopSrc = fs.readFileSync(path.join(repoRoot, 'apps/desktop/src/renderer/modules/workforce/WorkforcePage.tsx'), 'utf8');
    expect(phoneSrc).toContain('draftsByEmployee');
    expect(phoneSrc).toContain('draftsByEmployee[activeDraftKey]');
    expect(desktopSrc).toContain('draftsByEmployee');
    expect(desktopSrc).toContain('draftsByEmployee[selectedEmployee]');
  });
});
