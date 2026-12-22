import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-eng-ws-userdata-'));

vi.mock('electron', () => ({
  app: { getPath: () => userData },
}));

import {
  applyToWorkingCopy,
  assertSafeWorkspaceRepo,
  createWorkspace,
  changeSummary,
  commitWork,
  landBranchOnLocalMain,
  landBranchOnMain,
  sumNumstat,
  pushMainToOrigin,
  readWorkspaces,
  removeWorkspace,
  restoreHeldMain,
  syncWorkspaceWithMain,
  type RunWorkspace,
} from './engineerWorkspace.js';

function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${(result.stderr || result.stdout || '').trim()}`);
  }
  return (result.stdout || '').trim();
}

function write(cwd: string, rel: string, body: string): void {
  const full = path.join(cwd, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, body, 'utf8');
}

describe('applyToWorkingCopy merge landing', () => {
  let repo: string;
  let workspace: RunWorkspace | undefined;

  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-eng-merge-'));
    git(repo, ['init']);
    // Hermetic: never inherit the developer's or CI runner's line-ending conversion.
    git(repo, ['config', 'core.autocrlf', 'false']);
    git(repo, ['config', 'user.name', 'Test']);
    git(repo, ['config', 'user.email', 'test@mmg.local']);
    write(repo, 'README.md', 'base\n');
    write(repo, 'src/app.ts', 'export const n = 1;\n');
    // node_modules stub so createWorkspace linkDependencies can run
    fs.mkdirSync(path.join(repo, 'node_modules'), { recursive: true });
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-m', 'init']);
  });

  afterEach(async () => {
    if (workspace) {
      await removeWorkspace(repo, workspace, true).catch(() => undefined);
      workspace = undefined;
    }
    fs.rmSync(repo, { recursive: true, force: true });
  });

  async function engineerEdit(file: string, body: string, message: string): Promise<RunWorkspace> {
    workspace = await createWorkspace(repo, `TASK-${Date.now()}`, 'test-merge');
    write(workspace.worktree, file, body);
    const changed = await commitWork(workspace, message);
    expect(changed).toBe(true);
    return workspace;
  }

  // Git worktree + junction linking can exceed the default 5s under a full suite.
  const mergeTimeoutMs = 30_000;

  it('creates a merge commit on a clean tree, branches directly off HEAD, and records the engineer tip as second parent', async () => {
    const headBefore = git(repo, ['rev-parse', 'HEAD']);
    const ws = await engineerEdit('src/app.ts', 'export const n = 2;\n', 'engineer: bump n');
    expect(ws.base).toBe(headBefore);
    const tip = git(repo, ['rev-parse', ws.branch]);

    const result = await applyToWorkingCopy(repo, ws);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.mode).toBe('merge-commit');
    expect(result.files).toContain('src/app.ts');
    expect(fs.readFileSync(path.join(repo, 'src/app.ts'), 'utf8')).toBe('export const n = 2;\n');

    const parents = git(repo, ['log', '-1', '--pretty=%P']).split(/\s+/).filter(Boolean);
    expect(parents).toHaveLength(2);
    expect(parents[0]).toBe(headBefore);
    expect(parents[1]).toBe(tip);
    const approveSubject = git(repo, ['log', '-1', '--pretty=%s']);
    const approveBody = git(repo, ['log', '-1', '--pretty=%b']);
    expect(approveSubject).toBe(`Merge ${ws.branch}: test-merge`);
    expect(approveSubject).not.toContain(ws.taskId);
    expect(approveBody).toContain('Changed files (1):');
    expect(approveBody).toContain('src/app.ts');
    expect(approveBody).toContain(`Task-Id: ${ws.taskId}`);
    expect(approveBody).toContain(`Branch: ${ws.branch}`);
    expect(git(repo, ['status', '--porcelain'])).toBe('');

    const sha = git(repo, ['rev-parse', 'HEAD']);
    const again = await applyToWorkingCopy(repo, ws);
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.alreadyOnMain).toBe(true);
    expect(again.files).toEqual([]);
    expect(git(repo, ['rev-parse', 'HEAD'])).toBe(sha);
  }, mergeTimeoutMs);

  it('sets aside uncommitted main edits, merges, and restores them', async () => {
    const ws = await engineerEdit('src/app.ts', 'export const n = 3;\n', 'engineer: bump n dirty');

    write(repo, 'NOTES.md', 'local only\n');
    expect(git(repo, ['status', '--porcelain'])).toMatch(/NOTES\.md/);

    const result = await applyToWorkingCopy(repo, ws);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.held).toBe(true);
    expect(result.alreadyOnMain).toBe(false);
    expect(fs.readFileSync(path.join(repo, 'src/app.ts'), 'utf8')).toBe('export const n = 3;\n');
    expect(fs.existsSync(path.join(repo, 'NOTES.md'))).toBe(false);
    expect(git(repo, ['status', '--porcelain'])).toBe('');

    const restored = await restoreHeldMain(repo);
    expect(restored.ok).toBe(true);
    expect(fs.readFileSync(path.join(repo, 'NOTES.md'), 'utf8')).toBe('local only\n');
    expect(fs.readFileSync(path.join(repo, 'src/app.ts'), 'utf8')).toBe('export const n = 3;\n');
    expect(git(repo, ['status', '--porcelain'])).toMatch(/NOTES\.md/);
  }, mergeTimeoutMs);

  it('refuses when main committed conflicting edits to the same lines and leaves main untouched', async () => {
    const ws = await engineerEdit('src/app.ts', 'export const n = 4;\n', 'engineer: bump n conflict');

    write(repo, 'src/app.ts', 'export const n = 99;\n');
    git(repo, ['add', 'src/app.ts']);
    git(repo, ['commit', '-m', 'main conflicting change']);
    const headBefore = git(repo, ['rev-parse', 'HEAD']);

    const result = await applyToWorkingCopy(repo, ws);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(/same lines|conflict|CONFLICT/i);
    expect(fs.readFileSync(path.join(repo, 'src/app.ts'), 'utf8')).toBe('export const n = 99;\n');
    expect(git(repo, ['rev-parse', 'HEAD'])).toBe(headBefore);
  }, mergeTimeoutMs);

  it('syncs a conflicted branch with latest main, then merges cleanly after resolution', async () => {
    const ws = await engineerEdit('src/app.ts', 'export const n = 4;\nexport const fromBranch = true;\n', 'engineer: add fromBranch');

    write(repo, 'src/app.ts', 'export const n = 99;\nexport const fromMain = true;\n');
    git(repo, ['add', 'src/app.ts']);
    git(repo, ['commit', '-m', 'main conflicting change']);

    const synced = await syncWorkspaceWithMain(repo, ws);
    expect(synced.ok).toBe(true);
    if (!synced.ok) return;
    expect(synced.status).toBe('conflicts');
    expect(synced.conflictedFiles).toEqual(['src/app.ts']);
    expect(fs.readFileSync(path.join(ws.worktree, 'src/app.ts'), 'utf8')).toContain('<<<<<<<');

    // Engineer resolves conflict markers keeping both sides.
    write(ws.worktree, 'src/app.ts', 'export const n = 99;\nexport const fromMain = true;\nexport const fromBranch = true;\n');
    const updatedWs = readWorkspaces()[ws.taskId]!;
    expect(updatedWs.base).toBe(synced.mainHead);
    expect(await commitWork(updatedWs, 'resolve conflict with main')).toBe(true);

    const applied = await applyToWorkingCopy(repo, updatedWs);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.mode).toBe('merge-commit');
    expect(fs.readFileSync(path.join(repo, 'src/app.ts'), 'utf8')).toContain('fromBranch = true');
    expect(fs.readFileSync(path.join(repo, 'src/app.ts'), 'utf8')).toContain('fromMain = true');
    expect(git(repo, ['status', '--porcelain'])).toBe('');
  }, mergeTimeoutMs);

  it('pushes main to a remote and commits dirty changes only when includeUncommitted is true', async () => {
    const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-eng-bare-'));
    try {
      git(repo, ['branch', '-M', 'main']);
      git(bare, ['init', '--bare']);
      git(repo, ['remote', 'add', 'origin', bare]);

      write(repo, 'REMOTE.md', 'dirty on main\n');
      const refused = await pushMainToOrigin(repo);
      expect(refused.ok).toBe(false);
      if (refused.ok) return;
      expect(refused.dirtyCount).toBe(1);

      const committedPush = await pushMainToOrigin(repo, {
        includeUncommitted: true,
        commitMessage: 'Owner remote push from Telegram',
      });
      expect(committedPush.ok).toBe(true);
      if (!committedPush.ok) return;
      expect(committedPush.committed).toBe(true);
      // --git-dir works even when safe.bareRepository=explicit is configured.
      expect(git(os.tmpdir(), ['--git-dir', bare, 'rev-parse', 'main'])).toBe(git(repo, ['rev-parse', 'HEAD']));
      expect(git(repo, ['status', '--porcelain'])).toBe('');
    } finally {
      fs.rmSync(bare, { recursive: true, force: true });
    }
  }, mergeTimeoutMs);

  it('sumNumstat adds insertions and deletions and ignores binary files', () => {
    expect(sumNumstat('3\t1\ta.ts\n10\t0\tb.ts\n-\t-\timage.png\n')).toBe(14);
    expect(sumNumstat('')).toBe(0);
  });

  it('landBranchOnLocalMain merges into local main with a 2-parent commit and never pushes', async () => {
    const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-eng-local-'));
    try {
      git(repo, ['branch', '-M', 'main']);
      git(bare, ['init', '--bare']);
      git(repo, ['remote', 'add', 'origin', bare]);
      const headBefore = git(repo, ['rev-parse', 'HEAD']);
      const ws = await engineerEdit('src/app.ts', 'export const n = 8;\n', 'engineer: bump n local');
      const summary = await changeSummary(ws);
      expect(summary.files).toEqual(['src/app.ts']);
      expect(summary.lineDelta).toBe(2);
      write(repo, 'NOTES.md', 'local only\n');

      const landed = await landBranchOnLocalMain(repo, ws, { title: 'qa auto-merge' });
      expect(landed.ok).toBe(true);
      if (!landed.ok) return;
      expect(landed.files).toContain('src/app.ts');
      expect(landed.message).toMatch(/Nothing was pushed/);
      const parents = git(repo, ['log', '-1', '--pretty=%P']).split(/\s+/).filter(Boolean);
      expect(parents).toHaveLength(2);
      expect(parents[0]).toBe(headBefore);
      expect(parents[1]).toBe(git(repo, ['rev-parse', ws.branch]));
      expect(fs.readFileSync(path.join(repo, 'src/app.ts'), 'utf8')).toBe('export const n = 8;\n');
      expect(fs.readFileSync(path.join(repo, 'NOTES.md'), 'utf8')).toBe('local only\n');
      // The bare remote never received main.
      expect(spawnSync('git', ['rev-parse', '--verify', 'main'], { cwd: bare, encoding: 'utf8' }).status).not.toBe(0);
    } finally {
      fs.rmSync(bare, { recursive: true, force: true });
    }
  }, mergeTimeoutMs);

  it('lands a dirty main, pushes the merge, and restores the uncommitted edits', async () => {
    const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-eng-land-'));
    try {
      git(repo, ['branch', '-M', 'main']);
      git(bare, ['init', '--bare']);
      git(repo, ['remote', 'add', 'origin', bare]);
      const ws = await engineerEdit('src/app.ts', 'export const n = 7;\n', 'engineer: bump n land');
      write(repo, 'NOTES.md', 'local only\n');

      const landed = await landBranchOnMain(repo, ws, { title: 'land remote' });
      expect(landed.ok).toBe(true);
      if (!landed.ok) return;
      expect(landed.pushMessage).toMatch(/Pushed main/i);
      expect(landed.files).toContain('src/app.ts');
      // --git-dir works even when safe.bareRepository=explicit is configured.
      expect(git(os.tmpdir(), ['--git-dir', bare, 'rev-parse', 'main'])).toBe(git(repo, ['rev-parse', 'HEAD']));
      expect(fs.readFileSync(path.join(repo, 'src/app.ts'), 'utf8')).toBe('export const n = 7;\n');
      expect(fs.readFileSync(path.join(repo, 'NOTES.md'), 'utf8')).toBe('local only\n');
      expect(git(repo, ['status', '--porcelain'])).toMatch(/NOTES\.md/);
    } finally {
      fs.rmSync(bare, { recursive: true, force: true });
    }
  }, mergeTimeoutMs);

  it('branches cleanly off HEAD even when main is dirty at dispatch, so no "Working copy at dispatch" commit enters history', async () => {
    const headBefore = git(repo, ['rev-parse', 'HEAD']);
    write(repo, 'UNTRACKED_LOCAL.md', 'my local scratchpad\n');
    expect(git(repo, ['status', '--porcelain'])).toMatch(/UNTRACKED_LOCAL\.md/);

    const ws = await engineerEdit('src/app.ts', 'export const n = 42;\n', 'Clean worktree edit');
    expect(ws.base).toBe(headBefore);
    expect(fs.existsSync(path.join(ws.worktree, 'UNTRACKED_LOCAL.md'))).toBe(false);

    const applied = await applyToWorkingCopy(repo, ws, { title: 'Clean worktree edit' });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.held).toBe(true);

    const restored = await restoreHeldMain(repo);
    expect(restored.ok).toBe(true);
    expect(fs.readFileSync(path.join(repo, 'UNTRACKED_LOCAL.md'), 'utf8')).toBe('my local scratchpad\n');

    const allSubjects = git(repo, ['log', '--format=%s']);
    expect(allSubjects).not.toMatch(/Working copy at dispatch/i);
  }, mergeTimeoutMs);

  it('disambiguates colliding branch names cleanly with -2 in git', async () => {
    const ws1 = await createWorkspace(repo, 'TASK-COLLIDE-1', 'Improve Jarvis voice session');
    let ws2: RunWorkspace | undefined;
    try {
      expect(ws1.branch).toBe('wf/improve-jarvis-voice-session');
      ws2 = await createWorkspace(repo, 'TASK-COLLIDE-2', 'Improve Jarvis voice session');
      expect(ws2.branch).toBe('wf/improve-jarvis-voice-session-2');
    } finally {
      if (ws2) await removeWorkspace(repo, ws2, true).catch(() => undefined);
      await removeWorkspace(repo, ws1, true).catch(() => undefined);
    }
  }, mergeTimeoutMs);

  it('pushMainToOrigin derives a file-based commit subject when includeUncommitted is true without a message', async () => {
    const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-eng-bare-fallback-'));
    try {
      git(repo, ['branch', '-M', 'main']);
      git(bare, ['init', '--bare']);
      git(repo, ['remote', 'add', 'origin', bare]);

      write(repo, 'apps/desktop/src/main/jarvis/voiceSession.ts', 'export const active = true;\n');
      const pushed = await pushMainToOrigin(repo, { includeUncommitted: true });
      expect(pushed.ok).toBe(true);
      if (!pushed.ok) return;
      expect(pushed.committed).toBe(true);
      const subject = git(repo, ['log', '-1', '--pretty=%s']);
      expect(subject).toBe('Update jarvis voice session (1 file)');
      expect(subject).not.toMatch(/Owner-directed checkpoint/i);
      const body = git(repo, ['log', '-1', '--pretty=%b']);
      expect(body).toContain('voiceSession.ts');
    } finally {
      fs.rmSync(bare, { recursive: true, force: true });
    }
  }, mergeTimeoutMs);

  it('refuses mutating git operations against non-temp repo paths while VITEST is set', async () => {
    const fakeWs: RunWorkspace = {
      taskId: 'TASK-GUARD-1',
      worktree: path.join(process.cwd(), 'fake-worktree'),
      branch: 'wf/should-never-be-created',
      base: 'HEAD',
    };

    expect(() => assertSafeWorkspaceRepo(process.cwd())).toThrow(/Refusing to mutate non-temp git repo during tests/);
    expect(() => assertSafeWorkspaceRepo(os.tmpdir())).toThrow(/Refusing to mutate non-temp git repo during tests/);
    expect(() => assertSafeWorkspaceRepo(repo)).not.toThrow();

    await expect(createWorkspace(process.cwd(), 'TASK-GUARD-1', 'Should never touch real repo')).rejects.toThrow(
      /Refusing to mutate non-temp git repo during tests/,
    );
    await expect(applyToWorkingCopy(process.cwd(), fakeWs)).rejects.toThrow(
      /Refusing to mutate non-temp git repo during tests/,
    );
    await expect(landBranchOnMain(process.cwd(), fakeWs)).rejects.toThrow(
      /Refusing to mutate non-temp git repo during tests/,
    );
    await expect(landBranchOnLocalMain(process.cwd(), fakeWs)).rejects.toThrow(
      /Refusing to mutate non-temp git repo during tests/,
    );
    await expect(syncWorkspaceWithMain(process.cwd(), fakeWs)).rejects.toThrow(
      /Refusing to mutate non-temp git repo during tests/,
    );
    await expect(removeWorkspace(process.cwd(), fakeWs, true)).rejects.toThrow(
      /Refusing to mutate non-temp git repo during tests/,
    );
    await expect(pushMainToOrigin(process.cwd())).rejects.toThrow(
      /Refusing to mutate non-temp git repo during tests/,
    );
    await expect(restoreHeldMain(process.cwd())).rejects.toThrow(
      /Refusing to mutate non-temp git repo during tests/,
    );
    await expect(commitWork(fakeWs, 'Should never commit')).rejects.toThrow(
      /Refusing to mutate non-temp git repo during tests/,
    );

    // Temp fixture repos inside os.tmpdir() continue to work normally.
    const safeWs = await createWorkspace(repo, 'TASK-GUARD-SAFE', 'Temp fixture repo works');
    try {
      expect(safeWs.branch).toBe('wf/temp-fixture-repo-works');
    } finally {
      await removeWorkspace(repo, safeWs, true);
    }
  }, mergeTimeoutMs);
});
