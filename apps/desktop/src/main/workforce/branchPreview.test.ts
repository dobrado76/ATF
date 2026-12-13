import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildPreviewLaunchSpec,
  branchPreviewMountPath,
  listActivePreviewTaskIds,
  parseViteDevOrigin,
  previewProfileDir,
  seedPreviewProfile,
  startBranchPreview,
  stopAllBranchPreviews,
} from './branchPreview';

function makeWorktree(dirs: string[], prefix = 'mmg-wt-test-'): string {
  const worktree = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(worktree);
  fs.mkdirSync(path.join(worktree, 'apps', 'desktop'), { recursive: true });
  fs.mkdirSync(path.join(worktree, 'node_modules', 'electron-vite', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(worktree, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js'), '// stub\n');
  return worktree;
}

function makeFakeChild(pid: number): ChildProcess & EventEmitter {
  const child = new EventEmitter() as ChildProcess & EventEmitter;
  Object.defineProperty(child, 'pid', { value: pid, configurable: true });
  Object.defineProperty(child, 'killed', { value: false, writable: true, configurable: true });
  Object.defineProperty(child, 'exitCode', { value: null, writable: true, configurable: true });
  child.stdout = new EventEmitter() as ChildProcess['stdout'];
  child.stderr = new EventEmitter() as ChildProcess['stderr'];
  child.kill = vi.fn(() => {
    (child as { killed: boolean }).killed = true;
    return true;
  }) as unknown as ChildProcess['kill'];
  return child;
}

describe('branchPreview', () => {
  const dirs: string[] = [];

  afterEach(() => {
    stopAllBranchPreviews();
    for (const dir of dirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('seeds an isolated userData profile pointing at the active library without telegram or library-access state', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-preview-test-'));
    dirs.push(dir);

    await seedPreviewProfile(dir, 'F:\\Sites-MMG\\MMG-Libraries\\demo');
    const settings = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')) as Record<string, unknown>;
    expect(settings.libraryRoot).toBe('F:\\Sites-MMG\\MMG-Libraries\\demo');
    expect(settings.librariesHome).toBeNull();
    expect(fs.existsSync(path.join(dir, 'telegram.json'))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'library-access.json'))).toBe(false);
  });

  it('builds a node electron-vite launch spec targeting the worktree with MMG_BRANCH_PREVIEW and NODE_OPTIONS heap cap', () => {
    const worktree = makeWorktree(dirs);
    const profileDir = previewProfileDir('MMG-TASK-123');
    const spec = buildPreviewLaunchSpec({
      worktree,
      branch: 'wf/add-delete-button',
      profileDir,
      baseEnv: { PATH: process.env.PATH, ELECTRON_RUN_AS_NODE: '1' },
    });
    expect(spec.ok).toBe(true);
    if (!spec.ok) return;
    expect(spec.command).toBe('node');
    expect(spec.cwd).toBe(path.join(worktree, 'apps', 'desktop'));
    expect(spec.args).toContain(`--user-data-dir=${profileDir}`);
    expect(spec.env.MMG_BRANCH_PREVIEW).toBe('wf/add-delete-button');
    expect(spec.env.ELECTRON_RUN_AS_NODE).toBeUndefined();
    expect(spec.env.NODE_OPTIONS).toBe('--max-old-space-size=2048');

    // Appends heap cap when NODE_OPTIONS has unrelated flags, and preserves an explicit heap cap.
    const withOtherFlag = buildPreviewLaunchSpec({
      worktree,
      branch: 'wf/other-flag',
      profileDir,
      baseEnv: { NODE_OPTIONS: '--enable-source-maps' },
    });
    expect(withOtherFlag.ok).toBe(true);
    if (withOtherFlag.ok) {
      expect(withOtherFlag.env.NODE_OPTIONS).toBe('--enable-source-maps --max-old-space-size=2048');
    }

    const withExplicitHeap = buildPreviewLaunchSpec({
      worktree,
      branch: 'wf/explicit-heap',
      profileDir,
      baseEnv: { NODE_OPTIONS: '--max-old-space-size=4096' },
    });
    expect(withExplicitHeap.ok).toBe(true);
    if (withExplicitHeap.ok) {
      expect(withExplicitHeap.env.NODE_OPTIONS).toBe('--max-old-space-size=4096');
    }
  });

  it('enforces max 1 active preview by stopping the prior preview tree before launching a new one and lowers priority', async () => {
    const wt1 = makeWorktree(dirs, 'mmg-wt-one-');
    const wt2 = makeWorktree(dirs, 'mmg-wt-two-');
    const child1 = makeFakeChild(41001);
    const child2 = makeFakeChild(41002);
    const spawned: ChildProcess[] = [child1, child2];
    const spawnMock = vi.fn(() => spawned.shift()!) as unknown as typeof import('node:child_process').spawn;
    const killMock = vi.fn((c: ChildProcess) => {
      (c as { killed: boolean }).killed = true;
    });
    const priorityMock = vi.fn();
    const onExit1 = vi.fn();

    const first = await startBranchPreview({
      taskId: 'TASK-A',
      worktree: wt1,
      branch: 'wf/branch-a',
      onExit: onExit1,
      deps: { spawn: spawnMock, killTree: killMock, setPriority: priorityMock, startupWaitMs: 10 },
    });
    expect(first.ok).toBe(true);
    expect(listActivePreviewTaskIds()).toEqual(['TASK-A']);
    expect(priorityMock).toHaveBeenCalledWith(41001, os.constants.priority.PRIORITY_BELOW_NORMAL);

    const second = await startBranchPreview({
      taskId: 'TASK-B',
      worktree: wt2,
      branch: 'wf/branch-b',
      deps: { spawn: spawnMock, killTree: killMock, setPriority: priorityMock, startupWaitMs: 10 },
    });
    expect(second.ok).toBe(true);
    expect(killMock).toHaveBeenCalledTimes(1);
    expect(killMock).toHaveBeenCalledWith(child1);
    expect(onExit1).toHaveBeenCalledTimes(1);
    expect(listActivePreviewTaskIds()).toEqual(['TASK-B']);
    expect(priorityMock).toHaveBeenCalledWith(41002, os.constants.priority.PRIORITY_BELOW_NORMAL);
  });

  it('rejects concurrent startBranchPreview calls while another preview is still mid-startup', async () => {
    const wt1 = makeWorktree(dirs, 'mmg-wt-lock1-');
    const wt2 = makeWorktree(dirs, 'mmg-wt-lock2-');
    const child1 = makeFakeChild(42001);
    const spawnMock = vi.fn(() => child1) as unknown as typeof import('node:child_process').spawn;
    const killMock = vi.fn();
    const priorityMock = vi.fn();

    const pendingFirst = startBranchPreview({
      taskId: 'TASK-LOCK-1',
      worktree: wt1,
      branch: 'wf/lock-1',
      deps: { spawn: spawnMock, killTree: killMock, setPriority: priorityMock, startupWaitMs: 80 },
    });

    // Yield one tick so pendingFirst enters startupInFlight.
    await new Promise((r) => setTimeout(r, 10));
    const concurrent = await startBranchPreview({
      taskId: 'TASK-LOCK-2',
      worktree: wt2,
      branch: 'wf/lock-2',
      deps: { spawn: spawnMock, killTree: killMock, setPriority: priorityMock, startupWaitMs: 10 },
    });
    expect(concurrent.ok).toBe(false);
    if (!concurrent.ok) {
      expect(concurrent.message).toMatch(/still starting up/i);
    }

    const resolvedFirst = await pendingFirst;
    expect(resolvedFirst.ok).toBe(true);
    expect(spawnMock).toHaveBeenCalledTimes(1);
  });

  it('fails cleanly when the worktree lacks linked electron-vite', () => {
    const worktree = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-wt-missing-'));
    dirs.push(worktree);
    fs.mkdirSync(path.join(worktree, 'apps', 'desktop'), { recursive: true });

    const spec = buildPreviewLaunchSpec({
      worktree,
      branch: 'wf/missing',
      profileDir: previewProfileDir('MMG-TASK-404'),
    });
    expect(spec.ok).toBe(false);
  });

  it('parses the Vite loopback origin from electron-vite console output for phone proxy', () => {
    expect(parseViteDevOrigin('dev server running at:\n  ➜  Local:   http://localhost:5174/\n')).toBe('http://localhost:5174');
    expect(parseViteDevOrigin('ELECTRON_RENDERER_URL=http://127.0.0.1:5180')).toBe('http://127.0.0.1:5180');
    expect(parseViteDevOrigin('no url here')).toBeNull();
    expect(branchPreviewMountPath('MMG-TASK-1')).toBe('/branch-preview/MMG-TASK-1/');
  });
});
