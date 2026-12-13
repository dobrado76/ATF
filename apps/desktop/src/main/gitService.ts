import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { libraryService } from './libraryService.js';

const execFileAsync = promisify(execFile);

export interface GitRepoStatus {
  repoPath: string;
  relativePath: string;
  branch: string;
  ahead: number;
  behind: number;
  changes: Array<{ status: string; file: string; conflicted: boolean }>;
  clean: boolean;
  error?: string;
}

/** Only read-only porcelain commands are ever executed. No mutating verbs are allowlisted. */
const SAFE_SUBCOMMANDS = new Set(['status', 'rev-parse', 'diff', 'log', 'branch']);

async function git(repoPath: string, args: string[]): Promise<string> {
  const sub = args[0];
  if (!sub || !SAFE_SUBCOMMANDS.has(sub)) {
    throw new Error(`Refused non-read-only git command: ${sub ?? '(none)'}`);
  }
  const { stdout } = await execFileAsync('git', ['-C', repoPath, ...args], {
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout;
}

function findRepos(root: string): string[] {
  const repos: string[] = [];
  if (fs.existsSync(path.join(root, '.git'))) repos.push(root);
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return repos;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const candidate = path.join(root, entry.name);
    if (fs.existsSync(path.join(candidate, '.git'))) repos.push(candidate);
  }
  return repos;
}

function parsePorcelain(root: string, out: string): GitRepoStatus {
  const lines = out.split('\n').filter(Boolean);
  let branch = 'unknown';
  let ahead = 0;
  let behind = 0;
  const changes: GitRepoStatus['changes'] = [];
  for (const line of lines) {
    if (line.startsWith('##')) {
      const header = line.slice(2).trim();
      branch = header.split('...')[0]?.split(' ')[0] ?? branch;
      const aheadMatch = /ahead (\d+)/.exec(header);
      const behindMatch = /behind (\d+)/.exec(header);
      if (aheadMatch) ahead = Number(aheadMatch[1]);
      if (behindMatch) behind = Number(behindMatch[1]);
      continue;
    }
    const status = line.slice(0, 2);
    const file = line.slice(3);
    changes.push({ status, file, conflicted: status.includes('U') || status === 'DD' || status === 'AA' });
  }
  return {
    repoPath: root,
    relativePath: path.basename(root),
    branch,
    ahead,
    behind,
    changes,
    clean: changes.length === 0,
  };
}

class GitService {
  async listStatus(): Promise<GitRepoStatus[]> {
    const root = libraryService.assertOpen();
    const repos = findRepos(root);
    const results: GitRepoStatus[] = [];
    for (const repo of repos) {
      try {
        const out = await git(repo, ['status', '--porcelain=v1', '--branch']);
        const status = parsePorcelain(repo, out);
        status.relativePath = path.relative(root, repo) || path.basename(repo);
        results.push(status);
      } catch (err) {
        results.push({
          repoPath: repo,
          relativePath: path.relative(root, repo) || path.basename(repo),
          branch: 'unknown',
          ahead: 0,
          behind: 0,
          changes: [],
          clean: true,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return results;
  }

  /** Read-only unified diff for a single file (or whole repo when file omitted). */
  async diff(repoPath: string, file?: string): Promise<{ ok: boolean; diff?: string; message?: string }> {
    let resolved: string;
    try {
      resolved = libraryService.resolveAuthorisedPath(repoPath);
    } catch {
      return { ok: false, message: 'Repository is outside the authorised library root' };
    }
    try {
      const args = ['diff', '--no-color'];
      if (file) args.push('--', file);
      const out = await git(resolved, args);
      return { ok: true, diff: out || '(no unstaged changes)' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Files excluded from indexing because they are conflicted (never index a conflicted file). */
  async conflictedFiles(): Promise<string[]> {
    const statuses = await this.listStatus();
    const out: string[] = [];
    for (const s of statuses) {
      for (const c of s.changes) {
        if (c.conflicted) out.push(path.join(s.relativePath, c.file));
      }
    }
    return out;
  }
}

export const gitService = new GitService();
