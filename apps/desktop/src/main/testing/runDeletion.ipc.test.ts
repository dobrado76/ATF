import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/contracts.js';

const state = vi.hoisted(() => ({ root: '', handlers: new Map<string, (...args: unknown[]) => unknown>() }));
vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir(), isPackaged: false, getVersion: () => '0.0.0-test' },
  BrowserWindow: { getAllWindows: () => [] },
  clipboard: {}, dialog: {}, shell: {}, safeStorage: { isEncryptionAvailable: () => false },
  ipcMain: { handle: (channel: string, handler: (...args: unknown[]) => unknown) => state.handlers.set(channel, handler), on: vi.fn() },
}));
vi.mock('../libraryService.js', () => ({ libraryService: { getRoot: () => state.root } }));
vi.mock('../libraryAccess/router.js', () => ({ installLibraryIpcRouter: vi.fn() }));

const { registerIpcHandlers } = await import('../ipc.js');
registerIpcHandlers(() => null);

function fixture(): string {
  state.root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-ipc-delete-'));
  const runs = path.join(state.root, 'testing', 'runs');
  for (const id of ['RUN-A', 'RUN-B']) {
    const dir = path.join(runs, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify({ id }));
    fs.writeFileSync(path.join(dir, 'evidence.txt'), `evidence ${id}`);
  }
  return runs;
}

afterEach(() => {
  if (state.root) fs.rmSync(state.root, { recursive: true, force: true });
  state.root = '';
});

describe('test run deletion IPC', () => {
  it.each([undefined, null, '', '!!!', 'RUN-/A', 'run-a', 'RUN-A ', 'RUN-C', { toString: () => 'RUN-A' }])('rejects invalid IPC value %j without deleting history', (id) => {
    const runs = fixture();
    const handler = state.handlers.get(IPC.testingDeleteRun);
    expect(handler).toBeDefined();
    expect(handler?.({}, id)).toBe(false);
    for (const name of ['RUN-A', 'RUN-B']) {
      expect(fs.readFileSync(path.join(runs, name, 'evidence.txt'), 'utf8')).toBe(`evidence ${name}`);
    }
  });

  it('deletes only the requested valid run through IPC', () => {
    const runs = fixture();
    const handler = state.handlers.get(IPC.testingDeleteRun);
    expect(handler?.({}, 'RUN-A')).toBe(true);
    expect(fs.existsSync(path.join(runs, 'RUN-A'))).toBe(false);
    expect(fs.readFileSync(path.join(runs, 'RUN-B', 'evidence.txt'), 'utf8')).toBe('evidence RUN-B');
  });
});
