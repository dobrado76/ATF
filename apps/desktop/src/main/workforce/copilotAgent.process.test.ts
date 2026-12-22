import { beforeEach, describe, expect, it, vi } from 'vitest';

const spawnSync = vi.hoisted(() => vi.fn());

vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  spawnSync,
}));

import { killTree } from './copilotAgent.js';

describe('GitHub Copilot process cancellation', () => {
  beforeEach(() => spawnSync.mockClear());

  it('terminates the complete Windows process tree for a live child', () => {
    killTree({ pid: 421, exitCode: null } as never);
    expect(spawnSync).toHaveBeenCalledWith(
      'taskkill',
      ['/PID', '421', '/T', '/F'],
      { windowsHide: true },
    );
  });

  it('does not issue a second kill for an already-exited child', () => {
    killTree({ pid: 421, exitCode: 0 } as never);
    expect(spawnSync).not.toHaveBeenCalled();
  });
});
