import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initLibrary } from '@mmg/domain';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
  BrowserWindow: { getAllWindows: () => [] },
  safeStorage: { isEncryptionAvailable: () => false, encryptString: (value: string) => Buffer.from(value) },
}));

const { libraryService } = await import('../libraryService.js');
const {
  createCtoConversation,
  deleteCtoConversation,
  ensureEmployeeConversations,
  listCtoConversations,
  renameCtoConversation,
} = await import('./conversations.js');

const roots: string[] = [];

function openLibrary(): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-conv-'));
  roots.push(root);
  initLibrary({ root, name: 'Conversation test' });
  const opened = libraryService.open(root);
  if (!opened.ok) throw new Error(opened.error);
}

afterEach(() => {
  libraryService.close();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('cto conversations', () => {
  it('renames a conversation and refuses deleting the last one', () => {
    openLibrary();
    const first = createCtoConversation('emp-1', 'Desk', 'desktop');
    expect(listCtoConversations()).toHaveLength(1);
    const renamed = renameCtoConversation(first.id, 'Strategy');
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) return;
    expect(renamed.conversation.title).toBe('Strategy');
    expect(deleteCtoConversation(first.id).ok).toBe(false);

    const second = createCtoConversation('emp-1', 'Telegram', 'telegram');
    const deleted = deleteCtoConversation(first.id);
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(deleted.remaining.map((item) => item.id)).toEqual([second.id]);
    expect(listCtoConversations().map((item) => item.title)).toEqual(['Telegram']);
  });

  it('ensures every active employee has a default Desk conversation without duplicating existing ones', () => {
    openLibrary();
    const existing = createCtoConversation('emp-1', 'Custom', 'desktop');
    const all = ensureEmployeeConversations(['emp-1', 'emp-2', 'emp-3']);
    expect(all.filter((c) => c.employeeId === 'emp-1').map((c) => c.id)).toEqual([existing.id]);
    expect(all.filter((c) => c.employeeId === 'emp-2').map((c) => c.title)).toEqual(['Desk']);
    expect(all.filter((c) => c.employeeId === 'emp-3').map((c) => c.title)).toEqual(['Desk']);
    // Second call is idempotent.
    expect(ensureEmployeeConversations(['emp-1', 'emp-2', 'emp-3'])).toHaveLength(3);
  });
});
