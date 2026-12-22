import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import { renameSyncWithRetry } from '@mmg/domain';

export type RunWorkspace = {
  taskId: string;
  worktree: string;
  branch: string;
  /** Clean HEAD commit on main that this worktree branched from. */
  base: string;
  sessionId?: string;
  /** Human assignment title — used for approve merge subjects when still on disk. */
  title?: string;
  /** Concise summary of what was implemented (used in merge commit body). */
  summary?: string;
  fixRounds?: number;
  /** Check names that failed on the previous round (for the next engineer commit subject). */
  lastFailedChecks?: string[];
  /** QA verification rounds that already failed and bounced back to the engineer on this branch. */
  qaFailedRounds?: number;
};

export type CheckResult = { name: string; ok: boolean; output: string; ms: number };

export type EngineerCommitContext = {
  title: string;
  /** Current fixRounds on the workspace when committing (already incremented before a fix re-dispatch). */
  fixRounds?: number;
  failedChecks?: string[];
  /** Feedback that triggered this turn (owner revision, follow-up, check-fix text, …). */
  feedback?: string;
};

export type ApproveCommitOptions = {
  summary?: string;
  files?: string[];
  stat?: string;
};

const BOT = ['-c', 'user.name=MMG Workforce', '-c', 'user.email=workforce@mmg.local'];
const SUBJECT_MAX = 100;
const BODY_MAX = 1200;
const BRANCH_PREFIX = 'wf/';
const DEFAULT_BRANCH_MAX = 55;

const DANGLING_STOP_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into',
  'of', 'on', 'or', 'the', 'to', 'via', 'with',
]);

const GENERIC_BRANCH_SLUGS = new Set([
  'work', 'task', 'test', 'update', 'fix', 'changes', 'change',
  'workforce-task', 'assignment', 'untitled', 'misc', 'todo', 'wip',
  'temp', 'general', 'follow-up', 'followup', 'new-task', 'quick-fix',
  'bug-fix', 'bugfix', 'cleanup',
]);

const ACTION_VERBS = new Set([
  'add', 'allow', 'avoid', 'block', 'build', 'clean', 'correct', 'create',
  'disable', 'eliminate', 'enable', 'ensure', 'fix', 'guard', 'handle',
  'hide', 'improve', 'keep', 'make', 'merge', 'move', 'patch', 'prevent',
  'refactor', 'remove', 'rename', 'repair', 'replace', 'resolve', 'restore',
  'show', 'split', 'stop', 'support', 'update', 'use',
]);

function clip(text: string, max: number): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= max) return cleaned;
  if (max <= 1) return '…';
  const limit = max - 1;
  let slice = cleaned.slice(0, limit);
  if (cleaned[limit] && !/\s/.test(cleaned[limit]!)) {
    const lastSpace = slice.lastIndexOf(' ');
    if (lastSpace >= Math.floor(limit * 0.4)) {
      slice = slice.slice(0, lastSpace);
    }
  }
  slice = slice.replace(/[\s,;:\-—–(]+$/u, '').trimEnd();
  return `${slice || cleaned.slice(0, limit).trimEnd()}…`;
}

function clipMultiline(text: string, max: number): string {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (cleaned.length <= max) return cleaned;
  if (max <= 1) return '…';
  return `${cleaned.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Extracts 1–2 concise prose lines from an engineer summary or acceptance criteria
 * for commit bodies, stripping markdown boilerplate and code blocks.
 */
export function extractConciseSummary(text: string | undefined, maxLines = 2, maxChars = 280): string {
  if (!text?.trim()) return '';
  const kept: string[] = [];
  let inFence = false;
  let total = 0;
  for (const rawLine of text.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !trimmed || /^[-=_*]{3,}$/.test(trimmed)) continue;
    const cleaned = trimmed
      .replace(/^#+\s*/, '')
      .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
      .replace(/^\[[ xX]\]\s+/, '')
      .replace(/^(?:Owner|Goal|Summary|Acceptance\s*Criteria)\s*:\s*/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned || cleaned.length < 3) continue;
    const remaining = maxChars - total - (kept.length ? 1 : 0);
    if (remaining <= 10) break;
    const line = clip(cleaned, Math.min(remaining, 180));
    kept.push(line);
    total += line.length + (kept.length > 1 ? 1 : 0);
    if (kept.length >= maxLines) break;
  }
  return kept.join('\n');
}

function stripNoisyLeadingTags(raw: string): string {
  let text = raw.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 6; i += 1) {
    const before = text;
    // Always strip redundant priority markers (P0, [P1], P2:, P1 -, …).
    const withoutPriority = text.replace(/^(?:\[\s*P[0-3]\s*\]|P[0-3])(?:\s*[:\-—–]|\s+)\s*/i, '').trim();
    if (withoutPriority && withoutPriority !== text) {
      text = withoutPriority;
      continue;
    }
    // Always strip generic ticket/work-item labels when followed by content.
    const withoutTicket = text
      .replace(/^(?:task|ticket|issue|assignment|story|chore|todo|wip|mmg-task-[a-z0-9]+)\s*[:\-—–]\s*/i, '')
      .trim();
    if (withoutTicket && withoutTicket !== text) {
      text = withoutTicket;
      continue;
    }
    // Strip category tags like Bug:/Feat:/Feature:/Hotfix: when enough meaningful words remain.
    const catMatch = text.match(/^(?:bug|feat|feature|hotfix)\s*[:\-—–]\s*(.+)$/i);
    if (catMatch?.[1]) {
      const rest = catMatch[1].trim();
      const restWords = rest.toLowerCase().replace(/['’]/g, '').match(/[a-z0-9]+/g) ?? [];
      if (restWords.length >= 2) {
        text = rest;
        continue;
      }
    }
    // Strip Fix: only when redundant (remainder already begins with an action verb).
    const fixMatch = text.match(/^fix\s*[:\-—–]\s*(.+)$/i);
    if (fixMatch?.[1]) {
      const rest = fixMatch[1].trim();
      const firstWord = (rest.toLowerCase().replace(/['’]/g, '').match(/[a-z0-9]+/) ?? [])[0];
      if (firstWord && ACTION_VERBS.has(firstWord)) {
        text = rest;
        continue;
      }
    }
    if (text === before) break;
  }
  return text;
}

function tokenizeWords(text: string): string[] {
  return text.toLowerCase().replace(/['’]/g, '').match(/[a-z0-9]+/g) ?? [];
}

function wordsToBranchSlug(words: string[], maxLen: number): string {
  if (!words.length || maxLen <= 0) return '';
  const kept: string[] = [];
  let length = 0;
  let truncated = false;
  for (const word of words) {
    const nextLen = length === 0 ? word.length : length + 1 + word.length;
    if (nextLen <= maxLen) {
      kept.push(word);
      length = nextLen;
    } else {
      truncated = true;
      break;
    }
  }
  if (!kept.length) {
    return words[0]!.slice(0, maxLen);
  }
  if (truncated) {
    while (kept.length > 2 && DANGLING_STOP_WORDS.has(kept[kept.length - 1]!)) {
      kept.pop();
    }
  }
  return kept.join('-');
}

function normalizeBranchName(raw: string): string {
  return raw
    .trim()
    .replace(/^[*+]\s+/, '')
    .replace(/^refs\/heads\//, '')
    .trim()
    .toLowerCase();
}

/**
 * Builds a clean, human-readable `wf/<slug>` branch name broken on whole-word boundaries,
 * with zero random hash suffix when unique and `-2`, `-3`, … disambiguation only on collision.
 */
export function buildMeaningfulBranchName(
  title: string,
  existingBranches: Iterable<string> = [],
  options?: { criteria?: string; taskId?: string; maxLength?: number },
): string {
  const maxLength = Math.max(20, options?.maxLength ?? DEFAULT_BRANCH_MAX);
  const maxSlugLen = Math.max(8, maxLength - BRANCH_PREFIX.length);

  const cleanedTitle = stripNoisyLeadingTags(title);
  let baseSlug = wordsToBranchSlug(tokenizeWords(cleanedTitle), maxSlugLen);

  if (!baseSlug || baseSlug.length < 2 || GENERIC_BRANCH_SLUGS.has(baseSlug)) {
    const criteriaLine = extractConciseSummary(options?.criteria, 1, 200);
    const cleanedCriteria = stripNoisyLeadingTags(criteriaLine);
    const criteriaSlug = wordsToBranchSlug(tokenizeWords(cleanedCriteria), maxSlugLen);
    if (criteriaSlug && criteriaSlug.length >= 2 && !GENERIC_BRANCH_SLUGS.has(criteriaSlug)) {
      baseSlug = criteriaSlug;
    } else if (!baseSlug) {
      baseSlug = 'work';
    }
  }

  const existing = new Set<string>();
  for (const branch of existingBranches) {
    const normalized = normalizeBranchName(branch);
    if (normalized) existing.add(normalized);
  }

  const primary = `${BRANCH_PREFIX}${baseSlug}`;
  if (!existing.has(primary.toLowerCase())) {
    return primary;
  }

  const baseWords = baseSlug.split('-').filter(Boolean);
  for (let n = 2; n < 10_000; n += 1) {
    const suffix = `-${n}`;
    const trimmed = wordsToBranchSlug(baseWords, Math.max(4, maxSlugLen - suffix.length)) || 'work';
    const candidate = `${BRANCH_PREFIX}${trimmed}${suffix}`;
    if (!existing.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  const shortTask = (options?.taskId ?? '').replace(/[^a-z0-9]/gi, '').slice(-4).toLowerCase() || 'alt';
  const fallbackTrimmed = wordsToBranchSlug(baseWords, Math.max(4, maxSlugLen - shortTask.length - 1)) || 'work';
  return `${BRANCH_PREFIX}${fallbackTrimmed}-${shortTask}`;
}

function isCheckFixFeedback(feedback: string): boolean {
  return /MMG ran the checks on your work and they failed/i.test(feedback);
}

function parseFailedChecksFromFeedback(feedback: string): string[] {
  const names: string[] = [];
  for (const line of feedback.split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z][^:\n]{0,80}):\s*$/);
    if (match?.[1]) names.push(match[1].trim());
  }
  return names;
}

function revisionReasonFromFeedback(feedback: string): string {
  const lines = feedback.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return 'follow-up';
  const head = lines[0]!;
  if (/^The owner reviewed your work/i.test(head)) return lines[1] || 'owner feedback';
  if (/^Follow-up from the owner/i.test(head)) return lines[1] || 'owner follow-up';
  if (/^Your supervisor reviewed/i.test(head)) return lines[1] || 'supervisor retry';
  if (/^The owner interrupted you/i.test(head)) return lines[1] || 'owner interrupt';
  if (/Business Control Centre restarted/i.test(head)) return 'resume after restart';
  if (/^Continue the assignment/i.test(head)) return 'continue';
  return clip(head, 60);
}

function formatSubjectWithSuffix(title: string, suffix: string): string {
  const combined = `${title} ${suffix}`;
  if (combined.length <= SUBJECT_MAX) return combined;
  const budget = SUBJECT_MAX - suffix.length - 1;
  if (budget >= 20) {
    return `${clip(title, budget)} ${suffix}`;
  }
  return clip(combined, SUBJECT_MAX);
}

/**
 * Builds a scannable engineer commit subject that still leads with the assignment title
 * and distinguishes fix / revision rounds. Breaks on whole word boundaries.
 */
export function buildEngineerCommitSubject(ctx: EngineerCommitContext): string {
  const title = ctx.title.replace(/\s+/g, ' ').trim() || 'workforce task';
  const feedback = ctx.feedback?.trim();
  const rounds = ctx.fixRounds ?? 0;
  const failed = (ctx.failedChecks?.filter(Boolean) ?? []).length
    ? ctx.failedChecks!.filter(Boolean)
    : feedback && isCheckFixFeedback(feedback)
      ? parseFailedChecksFromFeedback(feedback)
      : [];

  if (rounds > 0 || (feedback && isCheckFixFeedback(feedback))) {
    const n = rounds > 0 ? rounds : 1;
    const checks = failed.length ? failed.join(', ') : 'checks';
    return formatSubjectWithSuffix(title, `(fix ${n}: ${checks})`);
  }

  if (feedback) {
    return formatSubjectWithSuffix(title, `(revision: ${revisionReasonFromFeedback(feedback)})`);
  }

  return clip(title, SUBJECT_MAX);
}

export function buildEngineerCommitBody(options?: { summary?: string; criteria?: string; stat?: string }): string {
  const parts: string[] = [];
  const goal = extractConciseSummary(options?.summary) || extractConciseSummary(options?.criteria);
  if (goal) parts.push(goal);
  const stat = options?.stat?.trim();
  if (stat) parts.push(stat);
  if (!parts.length) return '';
  return clipMultiline(parts.join('\n\n'), BODY_MAX);
}

/**
 * Builds a clean, structured merge commit message:
 * - Subject: `Merge <branch>: <concise task title>` (no raw task ID clutter)
 * - Body: task title, optional concise summary, changed files count + `--stat`,
 *   and clean git trailers (`Task-Id`, `Branch`) at the bottom.
 */
export function buildApproveCommitMessage(
  title: string,
  taskId: string,
  branch: string,
  options?: ApproveCommitOptions,
): string {
  const label = title.replace(/\s+/g, ' ').trim() || 'workforce task';
  const prefix = `Merge ${branch}: `;
  const subjectTitleBudget = Math.max(20, SUBJECT_MAX - prefix.length);
  const subject = `${prefix}${clip(label, subjectTitleBudget)}`;

  const sections: string[] = [];
  const summaryLines = [`Task: ${label}`];
  const conciseSummary = extractConciseSummary(options?.summary);
  if (conciseSummary) {
    summaryLines.push(`Summary: ${conciseSummary.replace(/\n+/g, ' ')}`);
  }
  sections.push(summaryLines.join('\n'));

  const files = options?.files?.filter(Boolean) ?? [];
  const stat = options?.stat?.trim();
  if (files.length || stat) {
    const changeLines: string[] = [];
    if (files.length) {
      changeLines.push(`Changed files (${files.length}):`);
    }
    if (stat) {
      changeLines.push(clipMultiline(stat, BODY_MAX));
    } else if (files.length) {
      changeLines.push(files.slice(0, 20).map((f) => ` ${f}`).join('\n'));
    }
    sections.push(changeLines.join('\n'));
  }

  sections.push(`Task-Id: ${taskId}\nBranch: ${branch}`);
  return `${subject}\n\n${sections.join('\n\n')}`;
}

const BOILERPLATE_PATH_PREFIXES = [
  'apps/desktop/src/main/',
  'apps/desktop/src/renderer/modules/',
  'apps/desktop/src/renderer/phone/',
  'apps/desktop/src/renderer/components/',
  'apps/desktop/src/renderer/',
  'apps/desktop/src/preload/',
  'apps/desktop/src/shared/',
  'apps/desktop/src/',
  'apps/desktop/',
  'packages/domain/src/',
  'packages/schemas/src/',
  'packages/',
  'src/',
];

function stripBoilerplatePrefix(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  for (const prefix of BOILERPLATE_PATH_PREFIXES) {
    if (normalized.startsWith(prefix)) {
      return normalized.slice(prefix.length);
    }
  }
  return normalized;
}

function humanizeSegment(segment: string): string {
  return segment
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[-_.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function describeSingleFile(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized.includes('/')) {
    return normalized;
  }
  const stripped = stripBoilerplatePrefix(normalized);
  const parts = stripped.split('/').filter(Boolean);
  const fileName = parts[parts.length - 1] ?? normalized;
  const stem = fileName.replace(/\.(?:tsx?|jsx?|mjs|cjs|css|scss|json|md|yml|yaml)$/i, '');
  const dir = parts.length >= 2 ? parts[parts.length - 2] : undefined;

  const words: string[] = [];
  if (dir && !['src', 'lib', 'dist', 'out'].includes(dir.toLowerCase())) {
    words.push(...humanizeSegment(dir).split(' ').filter(Boolean));
  }
  if (stem && !['index', 'main'].includes(stem.toLowerCase())) {
    for (const w of humanizeSegment(stem).split(' ').filter(Boolean)) {
      if (words[words.length - 1] !== w) words.push(w);
    }
  }
  return words.join(' ') || fileName;
}

function areaForFile(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized.includes('/')) return normalized;
  const stripped = stripBoilerplatePrefix(normalized);
  const parts = stripped.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return humanizeSegment(parts[0]!) || parts[0]!;
  }
  return describeSingleFile(normalized);
}

/**
 * Derives a meaningful commit subject from changed file paths when `pushMainToOrigin`
 * commits uncommitted changes without an explicit owner commit message.
 */
export function buildPushFallbackCommitMessage(changedFiles: string[]): string {
  const files = changedFiles.map((f) => f.trim()).filter(Boolean);
  const count = files.length;
  if (count === 0) return 'Update repository files';
  if (count === 1) {
    return clip(`Update ${describeSingleFile(files[0]!)} (1 file)`, SUBJECT_MAX);
  }
  const areas: string[] = [];
  for (const file of files) {
    const area = areaForFile(file);
    if (area && !areas.includes(area)) areas.push(area);
  }
  let target: string;
  if (areas.length === 1) {
    target = areas[0]!;
  } else if (areas.length === 2) {
    target = `${areas[0]} and ${areas[1]}`;
  } else if (areas.length === 3) {
    target = `${areas[0]}, ${areas[1]}, and ${areas[2]}`;
  } else {
    target = `${areas[0]}, ${areas[1]}, and ${areas.length - 2} other areas`;
  }
  return clip(`Update ${target} (${count} files)`, SUBJECT_MAX);
}

function stateRoot(): string {
  return process.env.MMG_WORKFORCE_STATE_DIR ?? app.getPath('userData');
}

function stateFile(): string {
  return path.join(stateRoot(), 'workforce-runs.json');
}

export function readWorkspaces(): Record<string, RunWorkspace> {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), 'utf8')) as Record<string, RunWorkspace>;
  } catch {
    return {};
  }
}

export function saveWorkspace(run: RunWorkspace | { taskId: string; remove: true }): void {
  const all = readWorkspaces();
  if ('remove' in run) delete all[run.taskId];
  else all[run.taskId] = run;
  const file = stateFile();
  const temp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(all, null, 2), 'utf8');
  // On Windows the replace can fail transiently (EPERM/EBUSY) while another reader, scanner or process
  // briefly holds the target open. Retry briefly instead of losing the update.
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (let attempt = 0; ; attempt += 1) {
    try {
      renameSyncWithRetry(temp, file);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 8 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) {
        fs.rmSync(temp, { force: true });
        throw error;
      }
      Atomics.wait(pause, 0, 0, 25 * (attempt + 1));
    }
  }
}

export function run(
  command: string,
  args: string[],
  options: { cwd: string; env?: NodeJS.ProcessEnv; timeoutMs?: number },
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: options.cwd, env: options.env ?? process.env, windowsHide: true });
    let stdout = '';
    let stderr = '';
    const timer = options.timeoutMs ? setTimeout(() => child.kill(), options.timeoutMs) : undefined;
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8'); });
    child.on('error', (error) => {
      if (timer) clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: `${stderr}${error.message}` });
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

async function git(cwd: string, args: string[], env?: NodeJS.ProcessEnv): Promise<string> {
  const result = await run('git', args, { cwd, env });
  if (result.code !== 0) throw new Error(`git ${args[0]} failed: ${(result.stderr || result.stdout).trim().split('\n').slice(-4).join('\n')}`);
  return result.stdout;
}

async function listLocalBranches(repo: string): Promise<string[]> {
  const res = await run('git', ['branch', '--list', '--format=%(refname:short)'], { cwd: repo });
  if (res.code !== 0) return [];
  return res.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

/**
 * The worktree has no install of its own. Each package links to the main install,
 * and the workspace packages link to the worktree's own sources so its edits typecheck.
 */
function linkDependencies(repo: string, worktree: string): void {
  const source = path.join(repo, 'node_modules');
  const target = path.join(worktree, 'node_modules');
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.name === '@mmg') {
      fs.mkdirSync(to, { recursive: true });
      for (const pkg of fs.readdirSync(from)) {
        const relative = path.relative(repo, fs.realpathSync(path.join(from, pkg)));
        fs.symlinkSync(path.join(worktree, relative), path.join(to, pkg), 'junction');
      }
    } else if (entry.isFile()) {
      fs.copyFileSync(from, to);
    } else {
      fs.symlinkSync(from, to, 'junction');
    }
  }
  for (const group of ['apps', 'packages']) {
    const dir = path.join(repo, group);
    if (!fs.existsSync(dir)) continue;
    for (const ws of fs.readdirSync(dir)) {
      const nested = path.join(dir, ws, 'node_modules');
      const mirror = path.join(worktree, group, ws, 'node_modules');
      if (fs.existsSync(nested) && fs.existsSync(path.dirname(mirror)) && !fs.existsSync(mirror)) {
        fs.symlinkSync(nested, mirror, 'junction');
      }
    }
  }
}

/** Removes only the links. The shared install they point at stays as it is. */
function unlinkDependencies(worktree: string): void {
  const remove = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const item = path.join(dir, entry.name);
      if (fs.lstatSync(item).isSymbolicLink()) fs.rmSync(item);
      else if (entry.isDirectory()) remove(item);
      else fs.rmSync(item, { force: true });
    }
    fs.rmdirSync(dir);
  };
  remove(path.join(worktree, 'node_modules'));
  for (const group of ['apps', 'packages']) {
    const dir = path.join(worktree, group);
    if (!fs.existsSync(dir)) continue;
    for (const ws of fs.readdirSync(dir)) {
      const nested = path.join(dir, ws, 'node_modules');
      if (fs.existsSync(nested) && fs.lstatSync(nested).isSymbolicLink()) fs.rmSync(nested);
    }
  }
}

/**
 * Refuses mutating git operations against any non-temp repository while running under Vitest,
 * making it structurally impossible for unit tests to create, merge, or delete branches/worktrees
 * in the real workspace repository.
 */
export function assertSafeWorkspaceRepo(repoRoot: string): void {
  if (!process.env.VITEST) return;
  const resolvedRepo = path.resolve(repoRoot);
  const resolvedTmp = path.resolve(os.tmpdir());
  const norm = (p: string) => (process.platform === 'win32' ? p.toLowerCase() : p);
  const isStrictlyInside = (parent: string, child: string): boolean => {
    const rel = path.relative(norm(parent), norm(child));
    return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
  };

  let safe = false;
  try {
    const realTmp = fs.realpathSync(resolvedTmp);
    if (fs.existsSync(resolvedRepo)) {
      const realRepo = fs.realpathSync(resolvedRepo);
      safe = isStrictlyInside(realTmp, realRepo);
    } else {
      safe = isStrictlyInside(resolvedTmp, resolvedRepo) || isStrictlyInside(realTmp, resolvedRepo);
    }
  } catch {
    safe = isStrictlyInside(resolvedTmp, resolvedRepo);
  }

  if (!safe) {
    throw new Error(
      `Refusing to mutate non-temp git repo during tests: ${resolvedRepo} (must be inside ${resolvedTmp})`,
    );
  }
}

export async function createWorkspace(
  repo: string,
  taskId: string,
  title: string,
  options?: { criteria?: string },
): Promise<RunWorkspace> {
  assertSafeWorkspaceRepo(repo);
  const base = (await git(repo, ['rev-parse', 'HEAD'])).trim();
  const existingBranches = await listLocalBranches(repo);
  const branch = buildMeaningfulBranchName(title, existingBranches, {
    criteria: options?.criteria,
    taskId,
  });
  const worktree = path.join(stateRoot(), 'worktrees', taskId);
  fs.mkdirSync(path.dirname(worktree), { recursive: true });
  await git(repo, ['worktree', 'add', '-b', branch, worktree, base]);
  linkDependencies(repo, worktree);
  const workspace: RunWorkspace = { taskId, worktree, branch, base, title, fixRounds: 0 };
  saveWorkspace(workspace);
  return workspace;
}

/** Commits whatever the engineer changed. Returns false when nothing changed since the base. */
export async function commitWork(
  workspace: RunWorkspace,
  message: string,
  options?: { summary?: string; criteria?: string },
): Promise<boolean> {
  assertSafeWorkspaceRepo(workspace.worktree);
  await git(workspace.worktree, ['add', '-A']);
  const staged = await run('git', ['diff', '--cached', '--quiet'], { cwd: workspace.worktree });
  if (staged.code !== 0) {
    const stat = (await run('git', ['diff', '--cached', '--stat'], { cwd: workspace.worktree })).stdout.trim();
    const body = buildEngineerCommitBody({
      summary: options?.summary,
      criteria: options?.criteria,
      stat,
    });
    const args = [...BOT, 'commit', '-m', message];
    if (body) {
      args.push('-m', body);
    }
    await git(workspace.worktree, args);
  }
  const changed = await run('git', ['diff', '--quiet', workspace.base, 'HEAD'], { cwd: workspace.worktree });
  return changed.code !== 0;
}

/** Sums added + removed lines from `git diff --numstat` output (binary files count as zero). */
export function sumNumstat(numstat: string): number {
  let total = 0;
  for (const line of numstat.split(/\r?\n/)) {
    const [added, removed] = line.split('\t');
    const a = Number(added);
    const r = Number(removed);
    if (Number.isFinite(a)) total += a;
    if (Number.isFinite(r)) total += r;
  }
  return total;
}

export async function changeSummary(workspace: RunWorkspace): Promise<{ files: string[]; stat: string; lineDelta: number }> {
  const names = await git(workspace.worktree, ['diff', '--name-only', workspace.base, 'HEAD']);
  const stat = await git(workspace.worktree, ['diff', '--stat', workspace.base, 'HEAD']);
  const numstat = await git(workspace.worktree, ['diff', '--numstat', workspace.base, 'HEAD']);
  return { files: names.split(/\r?\n/).filter(Boolean), stat: stat.trim(), lineDelta: sumNumstat(numstat) };
}

export async function workspacePatch(repo: string, workspace: RunWorkspace): Promise<string> {
  return git(repo, ['diff', '--binary', workspace.base, workspace.branch]);
}

const CHECKS: Array<{ name: string; args: (base: string) => string[] }> = [
  { name: 'Schemas build', args: () => ['node_modules/typescript/bin/tsc', '-b', 'packages/schemas/tsconfig.json', '--pretty', 'false'] },
  { name: 'Desktop typecheck', args: () => ['node_modules/typescript/bin/tsc', '-p', 'apps/desktop/tsconfig.json', '--noEmit', '--pretty', 'false'] },
  { name: 'Domain typecheck', args: () => ['node_modules/typescript/bin/tsc', '-p', 'packages/domain/tsconfig.json', '--noEmit', '--pretty', 'false'] },
  { name: 'Architecture conformance', args: () => ['node_modules/vitest/vitest.mjs', 'run', 'tests/architecture-conformance.test.ts'] },
  { name: 'Tests for changed files', args: (base) => ['node_modules/vitest/vitest.mjs', 'run', '--changed', base, '--passWithNoTests'] },
];

export async function runChecks(workspace: RunWorkspace): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const check of CHECKS) {
    const started = Date.now();
    const result = await run('node', check.args(workspace.base), { cwd: workspace.worktree, timeoutMs: 15 * 60_000 });
    const output = `${result.stdout}\n${result.stderr}`.trim().split(/\r?\n/).slice(-60).join('\n');
    results.push({ name: check.name, ok: result.code === 0, output, ms: Date.now() - started });
  }
  return results;
}

export type ApplyToWorkingCopyResult =
  | { ok: true; files: string[]; mode: 'merge-commit'; held: boolean; alreadyOnMain: boolean }
  | { ok: false; message: string };

async function workingTreeDirty(repo: string): Promise<string[]> {
  const status = await run('git', ['status', '--porcelain'], { cwd: repo });
  return status.stdout.split(/\r?\n/).filter((line) => line.trim());
}

/** Stash uncommitted main so a merge commit can land on a clean HEAD. */
async function holdDirtyMain(repo: string): Promise<{ ok: true; held: boolean } | { ok: false; message: string }> {
  const dirty = await workingTreeDirty(repo);
  if (!dirty.length) return { ok: true, held: false };
  const stash = await run(
    'git',
    ['stash', 'push', '--include-untracked', '-m', 'BCC: set aside uncommitted main for approve'],
    { cwd: repo },
  );
  const out = `${stash.stdout}\n${stash.stderr}`.trim();
  if (stash.code !== 0 || !/Saved working directory/i.test(out)) {
    return {
      ok: false,
      message: `Could not set aside ${dirty.length} uncommitted change(s) on main: ${out.split('\n').slice(-4).join(' ')}`,
    };
  }
  const still = await workingTreeDirty(repo);
  if (still.length) {
    await run('git', ['stash', 'pop'], { cwd: repo });
    return {
      ok: false,
      message: `Main still has ${still.length} uncommitted change(s) after setting them aside. Nothing was merged.`,
    };
  }
  return { ok: true, held: true };
}

/** Restore the stash created by {@link holdDirtyMain}. Pops only the latest stash entry. */
export async function restoreHeldMain(repo: string): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  assertSafeWorkspaceRepo(repo);
  const pop = await run('git', ['stash', 'pop'], { cwd: repo });
  if (pop.code !== 0) {
    const detail = `${pop.stderr}\n${pop.stdout}`.trim().split('\n').slice(-6).join(' ');
    return {
      ok: false,
      message: `Your uncommitted edits could not be restored on top of the merge. They are still in git stash. ${detail}`,
    };
  }
  return { ok: true, message: 'Uncommitted edits on main were restored.' };
}

/**
 * Lands the engineer branch as a real 2-parent git merge commit on HEAD.
 *
 * Uncommitted edits on main are stashed first and left for the caller to restore
 * after the push (`held`). They are restored immediately when the merge itself fails.
 * A branch whose changes are already in HEAD returns `alreadyOnMain` without a new commit.
 */
export async function applyToWorkingCopy(
  repo: string,
  workspace: RunWorkspace,
  options?: { title?: string; summary?: string },
): Promise<ApplyToWorkingCopyResult> {
  assertSafeWorkspaceRepo(repo);
  const held = await holdDirtyMain(repo);
  if (!held.ok) return held;
  const restoreOnFailure = async (): Promise<void> => {
    if (held.held) await restoreHeldMain(repo);
  };
  try {
    const tip = (await git(repo, ['rev-parse', workspace.branch])).trim();
    const delta = (await git(repo, ['diff', '--name-only', workspace.base, tip])).split(/\r?\n/).filter(Boolean);
    if (!delta.length) {
      await restoreOnFailure();
      return { ok: false, message: 'The branch has no changes to apply.' };
    }

    const ours = (await git(repo, ['rev-parse', 'HEAD'])).trim();
    const mergeTree = await run(
      'git',
      ['merge-tree', '--write-tree', `--merge-base=${workspace.base}`, ours, tip],
      { cwd: repo },
    );
    const mergeOut = `${mergeTree.stdout}\n${mergeTree.stderr}`.trim();
    if (mergeTree.code !== 0) {
      await restoreOnFailure();
      return {
        ok: false,
        message: `Main changed the same lines since this work started, so nothing was merged.\n${mergeOut.split(/\r?\n/).slice(0, 8).join('\n')}`,
      };
    }
    const mergedTree = mergeOut.split(/\r?\n/).map((line) => line.trim()).find((line) => /^[0-9a-f]{40,}$/i.test(line));
    if (!mergedTree) {
      await restoreOnFailure();
      return { ok: false, message: 'Merge produced no tree; nothing was merged.' };
    }

    const files = (await git(repo, ['diff', '--name-only', ours, mergedTree])).split(/\r?\n/).filter(Boolean);
    if (!files.length) {
      return { ok: true, files: [], mode: 'merge-commit', held: held.held, alreadyOnMain: true };
    }

    const stat = (await git(repo, ['diff', '--stat', ours, mergedTree])).trim();
    const title = options?.title ?? workspace.title ?? 'workforce task';
    const summary = options?.summary ?? workspace.summary;
    const message = buildApproveCommitMessage(title, workspace.taskId, workspace.branch, {
      summary,
      files,
      stat,
    });
    const mergeCommit = (
      await git(repo, [...BOT, 'commit-tree', mergedTree, '-p', ours, '-p', tip, '-m', message])
    ).trim();
    await git(repo, ['reset', '--hard', mergeCommit]);
    return { ok: true, files, mode: 'merge-commit', held: held.held, alreadyOnMain: false };
  } catch (error) {
    await restoreOnFailure().catch(() => undefined);
    return { ok: false, message: error instanceof Error ? error.message : 'Merge failed.' };
  }
}

export type LandBranchResult =
  | { ok: true; files: string[]; pushMessage: string; alreadyOnMain: boolean; commitSha?: string }
  | { ok: false; message: string };

/**
 * Merge the engineer branch onto local main, push `origin/main`, then restore
 * any uncommitted edits that were set aside. Push happens while the tree is clean.
 * A failed push leaves the review open so Approve can be tapped again.
 */
export async function landBranchOnMain(
  repo: string,
  workspace: RunWorkspace,
  options?: { title?: string; summary?: string; remote?: string },
): Promise<LandBranchResult> {
  assertSafeWorkspaceRepo(repo);
  const applyOpts = options?.title || options?.summary
    ? { title: options.title, summary: options.summary }
    : undefined;
  const applied = await applyToWorkingCopy(repo, workspace, applyOpts);
  if (!applied.ok) return applied;
  let commitSha: string | undefined;
  try {
    commitSha = (await git(repo, ['rev-parse', 'HEAD'])).trim();
  } catch {
    commitSha = undefined;
  }

  let pushOk = false;
  let pushMessage = '';
  try {
    const pushed = await pushMainToOrigin(repo, options?.remote ? { remote: options.remote } : undefined);
    pushOk = pushed.ok;
    pushMessage = pushed.ok
      ? pushed.message
      : `Merged into local main. Push to origin failed: ${pushed.message} Tap Approve & merge again to push.`;
  } catch (error) {
    pushMessage = `Merged into local main. Push to origin failed: ${error instanceof Error ? error.message : 'unknown error'} Tap Approve & merge again to push.`;
  } finally {
    if (applied.held) {
      const restored = await restoreHeldMain(repo);
      if (!restored.ok) pushMessage = `${pushMessage} ${restored.message}`.trim();
    }
  }
  if (!pushOk) return { ok: false, message: pushMessage };
  return { ok: true, files: applied.files, alreadyOnMain: applied.alreadyOnMain, pushMessage, commitSha };
}

export type LandLocalResult =
  | { ok: true; files: string[]; alreadyOnMain: boolean; message: string; commitSha?: string }
  | { ok: false; message: string };

/**
 * QA auto-merge: lands the branch on LOCAL `main` only (same clean-main 2-parent merge commit as Approve),
 * restores any uncommitted edits that were set aside, and never contacts a remote.
 * This function must stay free of `git push` — the QA-autonomous tier is not allowed to publish.
 */
export async function landBranchOnLocalMain(
  repo: string,
  workspace: RunWorkspace,
  options?: { title?: string; summary?: string },
): Promise<LandLocalResult> {
  assertSafeWorkspaceRepo(repo);
  const applyOpts = options?.title || options?.summary
    ? { title: options.title, summary: options.summary }
    : undefined;
  const applied = await applyToWorkingCopy(repo, workspace, applyOpts);
  if (!applied.ok) return applied;
  let commitSha: string | undefined;
  try {
    commitSha = (await git(repo, ['rev-parse', 'HEAD'])).trim();
  } catch {
    commitSha = undefined;
  }
  let message = applied.files.length
    ? `Merged ${applied.files.length} file(s) into local main. Nothing was pushed.`
    : 'Already on local main. Nothing was pushed.';
  if (applied.held) {
    const restored = await restoreHeldMain(repo);
    if (!restored.ok) message = `${message} ${restored.message}`.trim();
  }
  return { ok: true, files: applied.files, alreadyOnMain: applied.alreadyOnMain, message, commitSha };
}

export type SyncWithMainResult =
  | { ok: true; status: 'merged_clean' | 'conflicts'; conflictedFiles: string[]; mainHead: string }
  | { ok: false; message: string };

/**
 * Merges latest `main` (`HEAD`) into the isolated engineer worktree so the engineer
 * can resolve any conflicts against newer commits without the user touching git.
 * `main` itself is never modified.
 */
export async function syncWorkspaceWithMain(repo: string, workspace: RunWorkspace): Promise<SyncWithMainResult> {
  assertSafeWorkspaceRepo(repo);
  assertSafeWorkspaceRepo(workspace.worktree);
  const mainHead = (await git(repo, ['rev-parse', 'HEAD'])).trim();
  // Commit any uncommitted edits in the worktree first so merge starts from a clean worktree index.
  await git(workspace.worktree, ['add', '-A']);
  const staged = await run('git', ['diff', '--cached', '--quiet'], { cwd: workspace.worktree });
  if (staged.code !== 0) {
    await git(workspace.worktree, [...BOT, 'commit', '-m', 'Checkpoint before syncing with main']);
  }

  const merge = await run(
    'git',
    [...BOT, 'merge', '--no-commit', '--no-ff', mainHead],
    { cwd: workspace.worktree },
  );
  if (merge.code === 0) {
    const mergeStaged = await run('git', ['diff', '--cached', '--quiet'], { cwd: workspace.worktree });
    if (mergeStaged.code !== 0 || fs.existsSync(path.join(workspace.worktree, '.git', 'MERGE_HEAD'))) {
      await git(workspace.worktree, [...BOT, 'commit', '-m', 'Sync with latest main']);
    }
    saveWorkspace({ ...workspace, base: mainHead, fixRounds: 0, lastFailedChecks: undefined });
    return { ok: true, status: 'merged_clean', conflictedFiles: [], mainHead };
  }

  const unmerged = await run('git', ['diff', '--name-only', '--diff-filter=U'], { cwd: workspace.worktree });
  const conflictedFiles = unmerged.stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!conflictedFiles.length) {
    await run('git', ['merge', '--abort'], { cwd: workspace.worktree });
    return {
      ok: false,
      message: `Could not sync branch with latest main: ${(merge.stderr || merge.stdout).trim().split('\n').slice(-4).join('\n')}`,
    };
  }
  saveWorkspace({ ...workspace, base: mainHead, fixRounds: 0, lastFailedChecks: undefined });
  return { ok: true, status: 'conflicts', conflictedFiles, mainHead };
}

export async function removeWorkspace(repo: string, workspace: RunWorkspace, deleteBranch: boolean): Promise<void> {
  assertSafeWorkspaceRepo(repo);
  try {
    unlinkDependencies(workspace.worktree);
  } catch {
    // The worktree may already be gone.
  }
  await run('git', ['worktree', 'remove', '--force', workspace.worktree], { cwd: repo });
  await run('git', ['worktree', 'prune'], { cwd: repo });
  if (deleteBranch) await run('git', ['branch', '-D', workspace.branch], { cwd: repo });
  saveWorkspace({ taskId: workspace.taskId, remove: true });
}

export type PushMainResult =
  | { ok: true; branch: string; commitSha: string; committed: boolean; message: string }
  | { ok: false; dirtyCount?: number; message: string };

/**
 * Pushes local `main` to `origin/main` when explicitly instructed by the owner
 * (via Chief of Staff or Telegram `/push`). Refuses dirty working trees unless
 * `includeUncommitted` is explicitly true, in which case it stages and commits
 * first so the owner is never stranded away from home.
 */
export async function pushMainToOrigin(
  repo: string,
  options?: { includeUncommitted?: boolean; commitMessage?: string; remote?: string },
): Promise<PushMainResult> {
  assertSafeWorkspaceRepo(repo);
  const remote = options?.remote?.trim() || 'origin';
  const branchRes = await run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repo });
  if (branchRes.code !== 0) {
    return { ok: false, message: `Could not read git branch: ${(branchRes.stderr || branchRes.stdout).trim()}` };
  }
  const branch = branchRes.stdout.trim();
  if (branch !== 'main') {
    return { ok: false, message: `Home repository is on branch “${branch}”, not main. Switch to main before pushing.` };
  }

  const status = await run('git', ['status', '--porcelain'], { cwd: repo });
  const dirtyLines = status.stdout.split(/\r?\n/).filter((line) => line.trim());
  let committed = false;
  if (dirtyLines.length) {
    if (!options?.includeUncommitted) {
      return {
        ok: false,
        dirtyCount: dirtyLines.length,
        message: `Main has ${dirtyLines.length} uncommitted change(s). Use /push <commit message> (or tell the Chief of Staff to commit and push) to commit them and push to ${remote}/main.`,
      };
    }
    const addRes = await run('git', ['add', '-A'], { cwd: repo });
    if (addRes.code !== 0) {
      return { ok: false, message: `git add failed: ${(addRes.stderr || addRes.stdout).trim()}` };
    }
    const stagedNamesRes = await run('git', ['diff', '--cached', '--name-only'], { cwd: repo });
    const stagedFiles = stagedNamesRes.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const stat = (await run('git', ['diff', '--cached', '--stat'], { cwd: repo })).stdout.trim();
    const msg = options.commitMessage?.trim() || buildPushFallbackCommitMessage(stagedFiles);
    const commitArgs = [...BOT, 'commit', '-m', msg];
    if (stat) {
      commitArgs.push('-m', clipMultiline(stat, BODY_MAX));
    }
    const commitRes = await run('git', commitArgs, { cwd: repo });
    if (commitRes.code !== 0) {
      return { ok: false, message: `git commit failed: ${(commitRes.stderr || commitRes.stdout).trim()}` };
    }
    committed = true;
  }

  const pushRes = await run('git', ['push', remote, 'main'], { cwd: repo });
  if (pushRes.code !== 0) {
    return {
      ok: false,
      message: `git push ${remote} main failed: ${(pushRes.stderr || pushRes.stdout).trim().split('\n').slice(-6).join('\n')}`,
    };
  }
  const sha = (await git(repo, ['rev-parse', '--short', 'HEAD'])).trim();
  return {
    ok: true,
    branch,
    commitSha: sha,
    committed,
    message: committed
      ? `Committed ${dirtyLines.length} change(s) and pushed main (${sha}) to ${remote}/main.`
      : `Pushed main (${sha}) to ${remote}/main.`,
  };
}