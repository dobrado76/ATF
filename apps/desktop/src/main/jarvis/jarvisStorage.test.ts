import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';
import { JARVIS_OWNER_PRINCIPAL_ID } from '@mmg/domain/jarvis';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (value: string) => Buffer.from(value),
  },
}));

const { libraryService } = await import('../libraryService.js');
const { jarvisStorage } = await import('./jarvisStorage.js');

const roots: string[] = [];

function openLibrary(): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-jarvis-'));
  roots.push(root);
  initLibrary({ root, name: 'Jarvis storage test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
}

afterEach(() => {
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('jarvisStorage', () => {
  it('persists owner threads under workforce/jarvis without employeeId', () => {
    openLibrary();
    const thread = jarvisStorage.ensureThread({ title: 'Desk' });
    expect(thread.principalId).toBe(JARVIS_OWNER_PRINCIPAL_ID);
    expect((thread as { employeeId?: string }).employeeId).toBeUndefined();

    jarvisStorage.appendMessages(thread.id, [
      jarvisStorage.makeMessage('user', 'Summarise Attention'),
      jarvisStorage.makeMessage('assistant', 'Three open items.'),
    ]);

    const listed = jarvisStorage.listThreads();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(thread.id);

    const loaded = jarvisStorage.getThread(thread.id);
    expect(loaded?.messages.map((m) => m.role)).toEqual(['user', 'assistant']);

    const jarvisDir = path.join(libraryService.getRoot()!, 'workforce', 'jarvis');
    expect(fs.existsSync(path.join(jarvisDir, 'threads.json'))).toBe(true);
    expect(fs.existsSync(path.join(jarvisDir, 'messages', `${thread.id}.json`))).toBe(true);

    const index = JSON.parse(fs.readFileSync(path.join(jarvisDir, 'threads.json'), 'utf8')) as {
      threads: Array<{ principalId: string; employeeId?: string }>;
    };
    expect(index.threads[0]?.principalId).toBe(JARVIS_OWNER_PRINCIPAL_ID);
    expect(index.threads[0]?.employeeId).toBeUndefined();
  });

  it('persists Jarvis personas in canonical workforce/jarvis/personas.json with CRUD and fallback', () => {
    openLibrary();
    const initial = jarvisStorage.getPersonaStore();
    expect(initial.schema).toBe('mcc.jarvis-personas');
    expect(initial.activePersonaId).toBe('default-jarvis');
    expect(initial.personas.length).toBeGreaterThanOrEqual(4);

    const personasPath = path.join(libraryService.getRoot()!, 'workforce', 'jarvis', 'personas.json');
    expect(fs.existsSync(personasPath)).toBe(true);

    const { persona: created } = jarvisStorage.createPersona({
      name: 'Board Prep',
      description: 'Sharp board meeting rehearsal',
      systemPrompt: 'Challenge weak claims and ask tough board-level questions.',
      voice: 'echo',
      temperature: 0.6,
    });
    expect(created.isBuiltIn).toBe(false);
    expect(created.voice).toBe('echo');
    expect(created.temperature).toBe(0.6);

    jarvisStorage.setActivePersona(created.id);
    expect(jarvisStorage.getActivePersona().id).toBe(created.id);

    const { persona: updated } = jarvisStorage.updatePersona({
      id: created.id,
      systemPrompt: 'Focus on unit economics and risk.',
    });
    expect(updated.systemPrompt).toBe('Focus on unit economics and risk.');

    const { persona: duplicated } = jarvisStorage.duplicatePersona(created.id);
    expect(duplicated.name).toBe('Board Prep (Copy)');
    expect(duplicated.isBuiltIn).toBe(false);

    // Built-in personas can be edited and reset, but not deleted
    jarvisStorage.updatePersona({ id: 'default-jarvis', systemPrompt: 'Customised default prompt.' });
    expect(jarvisStorage.getPersonaStore().personas.find((p) => p.id === 'default-jarvis')?.systemPrompt).toBe(
      'Customised default prompt.',
    );
    const { persona: reset } = jarvisStorage.resetBuiltInPersona('default-jarvis');
    expect(reset.systemPrompt).not.toBe('Customised default prompt.');
    expect(() => jarvisStorage.deletePersona('default-jarvis')).toThrow(/Built-in personas cannot be deleted/i);

    // Deleting the active custom persona falls back to default-jarvis
    const deleted = jarvisStorage.deletePersona(created.id);
    expect(deleted.removed).toBe(true);
    expect(deleted.store.activePersonaId).toBe('default-jarvis');
    expect(jarvisStorage.getActivePersona().id).toBe('default-jarvis');
  });
});
