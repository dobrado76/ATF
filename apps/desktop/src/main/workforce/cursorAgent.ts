import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CURSOR_MODEL_FALLBACK, type CursorModelOption } from '../../shared/cursorModelFallback.js';
import { liveAllowed } from '../e2eSandbox.js';
import { demoLiveAiAllowed } from '../demoIsolation.js';

export type { CursorModelOption };
export { CURSOR_MODEL_FALLBACK };

export type AgentRunResult =
  | { ok: true; text: string; sessionId?: string; durationMs?: number }
  | { ok: false; message: string };

/** Composer modes. The CLI default is Agent: `--mode` only accepts `plan` and `ask`. */
export type AgentChatMode = 'agent' | 'plan' | 'ask';

export function agentChatMode(value: unknown): AgentChatMode | undefined {
  return value === 'agent' || value === 'plan' || value === 'ask' ? value : undefined;
}

/** Explicit send wins, then the saved composer draft, then the conversation record. Unset is Agent. */
export function resolveAgentMode(input: { requested?: unknown; draft?: unknown; saved?: unknown }): AgentChatMode {
  return agentChatMode(input.requested) ?? agentChatMode(input.draft) ?? agentChatMode(input.saved) ?? 'agent';
}

export type StoredAgentSession = { sessionId: string; mode?: AgentChatMode };

/** Resume only a session started in the same mode. Older files have no mode and were launched as Ask. */
export function resumeSessionId(saved: StoredAgentSession | undefined, requested: AgentChatMode): string | undefined {
  if (!saved?.sessionId) return undefined;
  return (saved.mode ?? 'ask') === requested ? saved.sessionId : undefined;
}

/** Flags for the Cursor CLI. Agent omits `--mode` because that flag cannot select Agent. */
export function cursorModeArgs(mode: AgentChatMode | undefined): string[] {
  if (mode === 'plan' || mode === 'ask') return ['--mode', mode];
  return [];
}

/**
 * Chief of Staff / CTO turns run against the main repo root and MUST stay
 * read-only at the CLI level — never editing `main` directly. Code changes
 * always go through Software Engineer assignments on an isolated `wf/*` branch.
 */
export function ctoCliMode(mode: AgentChatMode | undefined): 'ask' | 'plan' {
  return mode === 'plan' ? 'plan' : 'ask';
}

type AgentEntry = { node: string; script: string };

const VERSION_DIR = /^\d{4}\.\d{1,2}\.\d{1,2}(-\d{2}-\d{2}-\d{2})?-[a-f0-9]+$/;

function versionKey(name: string): string {
  const [year, month, day] = name.split('-')[0].split('.');
  return `${year}${month.padStart(2, '0')}${day.padStart(2, '0')}${name.slice(name.indexOf('-'))}`;
}

function installDirs(): string[] {
  const dirs: string[] = [];
  try {
    const where = spawnSync('where.exe', ['agent'], { encoding: 'utf8', windowsHide: true });
    for (const line of (where.stdout ?? '').split(/\r?\n/)) {
      if (line.trim()) dirs.push(path.dirname(line.trim()));
    }
  } catch {
    // Fall through to the default install location.
  }
  if (process.env.LOCALAPPDATA) dirs.push(path.join(process.env.LOCALAPPDATA, 'cursor-agent'));
  return [...new Set(dirs)];
}

let cachedAgentEntry: { value: AgentEntry | undefined; expiresAt: number } | null = null;
const AGENT_LOCATE_TTL_MS = 60_000;

/**
 * The Windows `agent` command is a PowerShell wrapper around a bundled node.exe.
 * Calling node.exe directly keeps the prompt as one argv entry with no shell quoting.
 * Cached briefly so `spawnSync('where.exe')` does not stall the main event loop.
 */
export function locateAgent(): AgentEntry | undefined {
  if (!liveAllowed() || !demoLiveAiAllowed()) return undefined;
  const now = Date.now();
  if (cachedAgentEntry && now < cachedAgentEntry.expiresAt) {
    return cachedAgentEntry.value;
  }
  let found: AgentEntry | undefined;
  for (const dir of installDirs()) {
    if (fs.existsSync(path.join(dir, 'node.exe')) && fs.existsSync(path.join(dir, 'index.js'))) {
      found = { node: path.join(dir, 'node.exe'), script: path.join(dir, 'index.js') };
      break;
    }
    const versions = path.join(dir, 'versions');
    if (!fs.existsSync(versions)) continue;
    const latest = fs.readdirSync(versions, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && VERSION_DIR.test(entry.name))
      .map((entry) => entry.name)
      .sort((a, b) => versionKey(b).localeCompare(versionKey(a)))[0];
    if (!latest) continue;
    const node = path.join(versions, latest, 'node.exe');
    const script = path.join(versions, latest, 'index.js');
    if (fs.existsSync(node) && fs.existsSync(script)) {
      found = { node, script };
      break;
    }
  }
  cachedAgentEntry = { value: found, expiresAt: now + AGENT_LOCATE_TTL_MS };
  return found;
}

function agentEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    CURSOR_INVOKED_AS: 'agent',
    NODE_COMPILE_CACHE: process.env.NODE_COMPILE_CACHE ?? path.join(process.env.LOCALAPPDATA ?? '', 'cursor-compile-cache'),
  };
}

let cachedCursorModels: { value: CursorModelOption[]; expiresAt: number } | null = null;
const CURSOR_MODELS_TTL_MS = 10 * 60_000;
let cursorModelsInflight: Promise<CursorModelOption[]> | null = null;

function parseCursorModelsOutput(stdout: string): CursorModelOption[] {
  const models: CursorModelOption[] = [];
  const seen = new Set<string>();
  for (const raw of stdout.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('Available') || line.startsWith('Tip:')) continue;
    const dash = line.indexOf(' - ');
    if (dash <= 0) continue;
    const id = line.slice(0, dash).trim();
    const label = line.slice(dash + 3).trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    models.push({ id, label: label || id });
  }
  return models;
}

/**
 * Models the installed Cursor agent CLI can run (`agent --list-models`).
 * Cached briefly so Organization / phone editors stay responsive.
 */
export async function listCursorModels(): Promise<CursorModelOption[]> {
  const now = Date.now();
  if (cachedCursorModels && now < cachedCursorModels.expiresAt) return cachedCursorModels.value;
  if (cursorModelsInflight) return cursorModelsInflight;

  cursorModelsInflight = new Promise<CursorModelOption[]>((resolve) => {
    const entry = locateAgent();
    if (!entry) {
      resolve(CURSOR_MODEL_FALLBACK);
      return;
    }
    const child = spawn(entry.node, [entry.script, '--list-models'], {
      cwd: process.env.USERPROFILE || process.cwd(),
      windowsHide: true,
      env: agentEnv(),
    });
    let stdout = '';
    let settled = false;
    const finish = (models: CursorModelOption[]) => {
      if (settled) return;
      settled = true;
      const value = models.length > 0 ? models : CURSOR_MODEL_FALLBACK;
      cachedCursorModels = { value, expiresAt: Date.now() + CURSOR_MODELS_TTL_MS };
      resolve(value);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish(CURSOR_MODEL_FALLBACK);
    }, 12_000);
    child.stdout?.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8'); });
    child.on('error', () => {
      clearTimeout(timer);
      finish(CURSOR_MODEL_FALLBACK);
    });
    child.on('close', () => {
      clearTimeout(timer);
      finish(parseCursorModelsOutput(stdout));
    });
  }).finally(() => {
    cursorModelsInflight = null;
  });

  return cursorModelsInflight;
}

/** Normalise employee preferredModelId for CLI `--model` (empty / auto → omit flag). */
export function cursorModelArg(preferredModelId: string | undefined | null): string | undefined {
  const trimmed = typeof preferredModelId === 'string' ? preferredModelId.trim() : '';
  if (!trimmed || trimmed === 'auto') return undefined;
  return trimmed;
}

export type AgentStream = {
  child: ChildProcess;
  done: Promise<{ code: number | null; stderr: string }>;
};

/** An editing run: every NDJSON line from `--output-format stream-json` goes to `onLine`. */
export function startAgentStream(input: {
  prompt: string;
  cwd: string;
  resume?: string;
  model?: string;
  onLine: (line: string) => void;
}): AgentStream | { error: string } {
  const entry = locateAgent();
  if (!entry) return { error: 'The Cursor agent command is not installed. Install it, then run `agent login` once.' };
  const args = [entry.script, '-p', '--force', '--output-format', 'stream-json', '--trust', '--workspace', input.cwd];
  if (input.resume) args.push('--resume', input.resume);
  if (input.model) args.push('--model', input.model);
  args.push(input.prompt);
  const child = spawn(entry.node, args, { cwd: input.cwd, windowsHide: true, env: agentEnv() });
  let pending = '';
  let stderr = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    pending += chunk.toString('utf8');
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? '';
    for (const line of lines) if (line.trim()) input.onLine(line);
  });
  child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-8000); });
  const done = new Promise<{ code: number | null; stderr: string }>((resolve) => {
    child.on('error', (error) => resolve({ code: -1, stderr: error.message }));
    child.on('close', (code) => {
      if (pending.trim()) input.onLine(pending);
      resolve({ code, stderr });
    });
  });
  return { child, done };
}

/** Ends the agent and every process it started. */
export function killTree(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null) return;
  spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
}

export function runAgent(input: {
  prompt: string;
  cwd: string;
  mode?: AgentChatMode;
  resume?: string;
  model?: string;
  timeoutMs?: number;
  onChild?: (child: ChildProcess) => void;
}): Promise<AgentRunResult> {
  const entry = locateAgent();
  if (!entry) {
    return Promise.resolve({ ok: false, message: 'The Cursor agent command is not installed. Install it, then run `agent login` once.' });
  }
  const args = [entry.script, '-p', '--output-format', 'json', '--trust', '--workspace', input.cwd];
  args.push(...cursorModeArgs(input.mode));
  if (input.resume) args.push('--resume', input.resume);
  if (input.model) args.push('--model', input.model);
  args.push(input.prompt);

  return new Promise((resolve) => {
    const child = spawn(entry.node, args, { cwd: input.cwd, windowsHide: true, env: agentEnv() });
    input.onChild?.(child);
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => child.kill(), input.timeoutMs ?? 10 * 60_000);
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8'); });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ ok: false, message: `The Cursor agent did not start: ${error.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const line = stdout.trim().split(/\r?\n/).reverse().find((item) => item.trim().startsWith('{'));
      if (line) {
        try {
          const parsed = JSON.parse(line) as { is_error?: boolean; result?: string; session_id?: string; duration_ms?: number };
          if (!parsed.is_error && typeof parsed.result === 'string') {
            resolve({ ok: true, text: parsed.result.trim(), sessionId: parsed.session_id, durationMs: parsed.duration_ms });
            return;
          }
          if (parsed.result) {
            resolve({ ok: false, message: parsed.result });
            return;
          }
        } catch {
          // Report the raw output below.
        }
      }
      const detail = (stderr.trim() || stdout.trim()).split(/\r?\n/).slice(-6).join('\n');
      const hint = /log ?in|auth|unauthori/i.test(detail) ? ' Run `agent login` in a terminal once.' : '';
      resolve({ ok: false, message: `The Cursor agent stopped (exit ${code ?? 'killed'}).${hint}${detail ? `\n${detail}` : ''}` });
    });
  });
}
