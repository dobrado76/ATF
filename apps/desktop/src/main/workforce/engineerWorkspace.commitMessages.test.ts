import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-eng-commit-msg-userdata-'));

vi.mock('electron', () => ({
  app: { getPath: () => userData },
}));

import {
  applyToWorkingCopy,
  buildApproveCommitMessage,
  buildEngineerCommitSubject,
  buildMeaningfulBranchName,
  buildPushFallbackCommitMessage,
  createWorkspace,
  commitWork,
  removeWorkspace,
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

describe('buildMeaningfulBranchName', () => {
  it('builds a clean wf/<slug> with zero random hash suffix when unique', () => {
    const branch = buildMeaningfulBranchName('Add permanent Remove for workforce employees');
    expect(branch).toBe('wf/add-permanent-remove-for-workforce-employees');
    expect(branch.length).toBeLessThanOrEqual(55);
  });

  it('breaks on whole-word boundaries and never truncates mid-word or leaves dangling prepositions', () => {
    const branch = buildMeaningfulBranchName(
      'Meaningful git branch names + rich commit/merge/push messages in engineer Workspace',
    );
    expect(branch).toBe('wf/meaningful-git-branch-names-rich-commit-merge-push');
    expect(branch.length).toBeLessThanOrEqual(55);
    expect(branch).not.toMatch(/messag$|eliminat$|never-d$/);

    const longWordBoundary = buildMeaningfulBranchName(
      'P1 Fix: eliminate never-ending duplicate notifications in sidebar',
    );
    expect(longWordBoundary).toBe('wf/eliminate-never-ending-duplicate-notifications');
    expect(longWordBoundary.length).toBeLessThanOrEqual(55);
  });

  it('strips noisy leading tags like P0/P1/Task:/redundant Fix: while keeping meaningful action words', () => {
    expect(buildMeaningfulBranchName('P0 Update Jarvis voice session')).toBe('wf/update-jarvis-voice-session');
    expect(buildMeaningfulBranchName('[P1] Task: Add dark theme tokens')).toBe('wf/add-dark-theme-tokens');
    expect(buildMeaningfulBranchName('Fix: prevent duplicate toast alerts')).toBe('wf/prevent-duplicate-toast-alerts');
    // Keeps Fix when the remainder has no action verb of its own.
    expect(buildMeaningfulBranchName('Fix: broken voice session')).toBe('wf/fix-broken-voice-session');
  });

  it('disambiguates collisions with -2, -3 without random hashes', () => {
    const first = buildMeaningfulBranchName('Update Jarvis voice settings', []);
    expect(first).toBe('wf/update-jarvis-voice-settings');

    const second = buildMeaningfulBranchName('Update Jarvis voice settings', [first]);
    expect(second).toBe('wf/update-jarvis-voice-settings-2');

    const third = buildMeaningfulBranchName('Update Jarvis voice settings', [first, `* ${second}`]);
    expect(third).toBe('wf/update-jarvis-voice-settings-3');
  });

  it('derives keywords from acceptance criteria when title is empty or generic', () => {
    const fromEmpty = buildMeaningfulBranchName('', [], {
      criteria: 'Owner: Ensure calendar sync retries gracefully after transient timeout',
    });
    expect(fromEmpty).toBe('wf/ensure-calendar-sync-retries-gracefully-after');

    const fromGeneric = buildMeaningfulBranchName('Fix', [], {
      criteria: '- Preserve unsaved modal edits when dragging outside backdrop',
    });
    expect(fromGeneric).toBe('wf/preserve-unsaved-modal-edits-when-dragging-outside');
  });
});

describe('buildEngineerCommitSubject', () => {
  const title = 'Add permanent Remove for workforce employees';

  it('uses the bare title on first landing', () => {
    expect(buildEngineerCommitSubject({ title })).toBe(title);
  });

  it('clips long titles on whole-word boundaries', () => {
    const longTitle = 'Refactor the entire workforce dispatch scheduler to preserve priority ordering across concurrent departments and retries';
    const subject = buildEngineerCommitSubject({ title: longTitle });
    expect(subject.length).toBeLessThanOrEqual(100);
    expect(subject.endsWith('…')).toBe(true);
    // Should end with a complete word before the ellipsis.
    expect(subject).not.toMatch(/\bdepartme…|\bconcurre…|\bretr…/);
  });

  it('distinguishes check-fix rounds with failed check names', () => {
    expect(buildEngineerCommitSubject({
      title,
      fixRounds: 1,
      failedChecks: ['Desktop typecheck', 'Domain typecheck'],
    })).toBe(`${title} (fix 1: Desktop typecheck, Domain typecheck)`);
  });

  it('distinguishes owner / supervisor revisions with a short reason', () => {
    expect(buildEngineerCommitSubject({
      title,
      feedback: 'The owner reviewed your work and asks for these changes:\nKeep the button icon-only',
    })).toBe(`${title} (revision: Keep the button icon-only)`);

    expect(buildEngineerCommitSubject({
      title,
      feedback: 'Your supervisor reviewed the failed attempt and asks for this:\nNarrow the scope\nMore detail',
    })).toBe(`${title} (revision: Narrow the scope)`);
  });

  it('parses failed checks from check-fix feedback when metadata is missing', () => {
    expect(buildEngineerCommitSubject({
      title,
      feedback: 'MMG ran the checks on your work and they failed. Fix every error below, then finish with your summary again.\n\nDesktop typecheck:\nerror TS2304\n\nTests for changed files:\nFAIL',
    })).toMatch(/\(fix 1: Desktop typecheck, Tests for changed files\)/);
  });
});

describe('buildApproveCommitMessage', () => {
  it('produces a clean merge subject without task id clutter and a structured body with trailers', () => {
    const message = buildApproveCommitMessage(
      'Add permanent Remove for workforce employees',
      'MMG-TASK-ABC123',
      'wf/add-permanent-remove-for-workforce-employees',
      {
        summary: 'Added permanent removal flow and updated confirmation modal.',
        files: ['src/app.ts', 'src/modal.tsx'],
        stat: ' src/app.ts   | 10 ++++++++++\n src/modal.tsx | 4 ++--\n 2 files changed, 12 insertions(+), 2 deletions(-)',
      },
    );
    const [subject, ...rest] = message.split('\n');
    const body = rest.join('\n');

    expect(subject).toMatch(/^Merge wf\/add-permanent-remove-for-workforce-employees: Add permanent Remove/);
    expect(subject).not.toContain('MMG-TASK-ABC123');
    expect(body).toContain('Task: Add permanent Remove for workforce employees');
    expect(body).toContain('Summary: Added permanent removal flow and updated confirmation modal.');
    expect(body).toContain('Changed files (2):');
    expect(body).toContain('src/app.ts');
    expect(body).toContain('Task-Id: MMG-TASK-ABC123');
    expect(body).toContain('Branch: wf/add-permanent-remove-for-workforce-employees');
  });
});

describe('buildPushFallbackCommitMessage', () => {
  it('derives a meaningful subject from changed file paths', () => {
    expect(buildPushFallbackCommitMessage(['apps/desktop/src/main/jarvis/voiceSession.ts']))
      .toBe('Update jarvis voice session (1 file)');
    expect(buildPushFallbackCommitMessage([
      'apps/desktop/src/main/workforce/engineerWorkspace.ts',
      'apps/desktop/src/main/workforce/workforceService.ts',
    ])).toBe('Update workforce (2 files)');
    expect(buildPushFallbackCommitMessage([
      'apps/desktop/src/main/jarvis/voiceSession.ts',
      'apps/desktop/src/main/workforce/engineerWorkspace.ts',
    ])).toBe('Update jarvis and workforce (2 files)');
    expect(buildPushFallbackCommitMessage(['README.md'])).toBe('Update README.md (1 file)');
  });
});

describe('iteration-aware git commits', () => {
  let repo: string;
  let workspace: RunWorkspace | undefined;
  const title = 'Add permanent Remove for workforce employees';
  const timeoutMs = 30_000;

  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-eng-commit-msg-'));
    git(repo, ['init']);
    git(repo, ['config', 'user.name', 'Test']);
    git(repo, ['config', 'user.email', 'test@mmg.local']);
    write(repo, 'README.md', 'base\n');
    write(repo, 'src/app.ts', 'export const n = 1;\n');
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

  it('produces distinct subjects across two commit rounds, structured bodies, and clean merge commit with trailers', async () => {
    workspace = await createWorkspace(repo, 'TASK-COMMITMSG01', title);
    expect(workspace.title).toBe(title);
    expect(workspace.branch).toBe('wf/add-permanent-remove-for-workforce-employees');

    write(workspace.worktree, 'src/app.ts', 'export const n = 2;\n');
    const landing = buildEngineerCommitSubject({ title });
    expect(await commitWork(workspace, landing, {
      summary: 'Implemented permanent employee removal in workspace.',
    })).toBe(true);

    write(workspace.worktree, 'src/app.ts', 'export const n = 3;\n');
    const fix = buildEngineerCommitSubject({
      title,
      fixRounds: 1,
      failedChecks: ['Desktop typecheck'],
      feedback: 'MMG ran the checks on your work and they failed. Fix every error below, then finish with your summary again.\n\nDesktop typecheck:\nboom',
    });
    expect(await commitWork(workspace, fix, {
      summary: 'Fixed Desktop typecheck error in app.ts.',
    })).toBe(true);

    const subjects = git(workspace.worktree, ['log', '--format=%s', `${workspace.base}..HEAD`])
      .split(/\r?\n/)
      .filter(Boolean);
    expect(subjects).toHaveLength(2);
    expect(subjects[1]).toBe(title);
    expect(subjects[0]).toBe(`${title} (fix 1: Desktop typecheck)`);
    expect(subjects[0]).not.toBe(subjects[1]);

    const body = git(workspace.worktree, ['log', '-1', '--format=%b']);
    expect(body).toContain('Fixed Desktop typecheck error in app.ts.');
    expect(body).toMatch(/src\/app\.ts/);

    const applied = await applyToWorkingCopy(repo, workspace, {
      title,
      summary: 'Implemented permanent employee removal and fixed typecheck.',
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    const approveSubject = git(repo, ['log', '-1', '--pretty=%s']);
    const approveBody = git(repo, ['log', '-1', '--pretty=%b']);
    expect(approveSubject).toContain(`Merge ${workspace.branch}:`);
    expect(approveSubject).not.toContain(workspace.taskId);
    expect(approveBody).toContain(`Task: ${title}`);
    expect(approveBody).toContain('Summary: Implemented permanent employee removal and fixed typecheck.');
    expect(approveBody).toContain('Changed files (1):');
    expect(approveBody).toContain('src/app.ts');
    expect(approveBody).toContain(`Task-Id: ${workspace.taskId}`);
    expect(approveBody).toContain(`Branch: ${workspace.branch}`);
    expect(git(repo, ['log', '-1', '--pretty=%an']).toLowerCase()).toContain('workforce');
  }, timeoutMs);
});
