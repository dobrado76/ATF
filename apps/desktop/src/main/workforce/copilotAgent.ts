import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { COPILOT_MODEL_FALLBACK, type CopilotModelOption } from '../../shared/copilotModelFallback.js';
import { liveAllowed } from '../e2eSandbox.js';
import { demoLiveAiAllowed } from '../demoIsolation.js';

export type { CopilotModelOption };
export { COPILOT_MODEL_FALLBACK };

export type AgentRunResult =
  | { ok: true; text: string; sessionId?: string; durationMs?: number }
  | { ok: false; message: string };

/** Existing conversation modes persisted by ATF and safely mapped to Copilot. */
export type AgentChatMode = 'agent' | 'plan' | 'ask';

export function agentChatMode(value: unknown): AgentChatMode | undefined {
  return value === 'agent' || value === 'plan' || value === 'ask' ? value : undefined;
}

export function resolveAgentMode(input: { requested?: unknown; draft?: unknown; saved?: unknown }): AgentChatMode {
  return agentChatMode(input.requested) ?? agentChatMode(input.draft) ?? agentChatMode(input.saved) ?? 'agent';
}

export type StoredAgentSession = { sessionId: string; mode?: AgentChatMode };

export function resumeSessionId(saved: StoredAgentSession | undefined, requested: AgentChatMode): string | undefined {
  if (!saved?.sessionId) return undefined;
  return (saved.mode ?? 'ask') === requested ? saved.sessionId : undefined;
}

export function ctoCliMode(mode: AgentChatMode | undefined): 'ask' | 'plan' {
  return mode === 'plan' ? 'plan' : 'ask';
}

export function copilotModeArgs(mode: AgentChatMode | undefined): string[] {
  return ['--mode', mode === 'plan' ? 'plan' : mode === 'ask' ? 'interactive' : 'autopilot'];
}

const READ_ONLY_DENY_RULES = [
  'write',
  'shell(git push)',
  'shell(git push:*)',
  'shell(git reset)',
  'shell(git reset:*)',
  'shell(git clean)',
  'shell(git clean:*)',
  'shell(git checkout)',
  'shell(rm:*)',
  'shell(del:*)',
  'shell(Remove-Item:*)',
  'shell(Set-Content:*)',
  'shell(Add-Content:*)',
  'shell(Out-File:*)',
  'shell(New-Item:*)',
  'shell(mkdir:*)',
  'shell(npm install:*)',
  'shell(npm update:*)',
  'shell(npm config:*)',
  'shell(setx:*)',
] as const;

const EDIT_DENY_RULES = [
  'shell(git push)',
  'shell(git push:*)',
  'shell(git reset --hard:*)',
  'shell(git reset --hard)',
  'shell(git reset:*)',
  'shell(git clean)',
  'shell(git clean:*)',
  'shell(git checkout main)',
  'shell(git switch main)',
  'shell(git rebase main)',
  'shell(git merge main)',
  'shell(rm:*)',
  'shell(del:*)',
  'shell(Remove-Item:*)',
  'write(.env)',
  'write(.env:*)',
  'write(**/.env)',
  'write(**/.env:*)',
  'write(**/*secret*)',
  'write(**/*credential*)',
  'shell(setx:*)',
  'shell(npm config:*)',
] as const;

export function copilotPermissionArgs(editing: boolean): string[] {
  const args = editing
    ? [
        '--allow-tool=read',
        '--allow-tool=search',
        '--allow-tool=write',
        '--allow-tool=shell(git:*)',
        '--allow-tool=shell(npm:*)',
        '--allow-tool=shell(npx:*)',
        '--allow-tool=shell(node:*)',
      ]
    : ['--allow-tool=read', '--allow-tool=search'];
  for (const rule of editing ? EDIT_DENY_RULES : READ_ONLY_DENY_RULES) {
    args.push(`--deny-tool=${rule}`);
  }
  return args;
}

export type CopilotRunInput = {
  prompt: string;
  cwd: string;
  mode?: AgentChatMode;
  resume?: string;
  model?: string;
  editing?: boolean;
  repositoryRoot?: string;
  outputFormat?: 'json' | 'text';
  usageFile?: string;
};

export type CopilotUsage = {
  aiCredits?: number;
  premiumRequests?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheTokens?: number;
  reasoningTokens?: number;
};

export function readCopilotUsageFile(file: string | undefined): CopilotUsage | undefined {
  if (!file || !fs.existsSync(file)) return undefined;
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  const number = (...keys: string[]) => {
    for (const key of keys) {
      const value = raw[key];
      if (typeof value === 'number' && Number.isFinite(value)) return value;
    }
    return undefined;
  };
  return {
    ...(number('ai_credits', 'aiCredits') !== undefined ? { aiCredits: number('ai_credits', 'aiCredits') } : {}),
    ...(number('premium_requests', 'premiumRequests') !== undefined ? { premiumRequests: number('premium_requests', 'premiumRequests') } : {}),
    ...(number('input_tokens', 'inputTokens') !== undefined ? { inputTokens: number('input_tokens', 'inputTokens') } : {}),
    ...(number('output_tokens', 'outputTokens') !== undefined ? { outputTokens: number('output_tokens', 'outputTokens') } : {}),
    ...(number('cache_tokens', 'cacheTokens') !== undefined ? { cacheTokens: number('cache_tokens', 'cacheTokens') } : {}),
    ...(number('reasoning_tokens', 'reasoningTokens') !== undefined ? { reasoningTokens: number('reasoning_tokens', 'reasoningTokens') } : {}),
  };
}

export function copilotWorkspaceError(input: Pick<CopilotRunInput, 'cwd' | 'editing' | 'repositoryRoot'>): string | undefined {
  if (!input.editing) return undefined;
  if (!input.repositoryRoot) return 'GitHub Copilot editing runs require an explicit repository root so direct edits to main can be blocked.';
  const cwd = path.resolve(input.cwd).toLowerCase();
  const root = path.resolve(input.repositoryRoot).toLowerCase();
  if (cwd === root) {
    return 'GitHub Copilot editing runs are blocked at the main repository root. Dispatch the work to an isolated branch/worktree.';
  }
  return undefined;
}

export function copilotRunArgs(input: CopilotRunInput): string[] {
  const args = [
    '-p',
    input.prompt,
    '--output-format',
    input.outputFormat ?? 'json',
    '-C',
    input.cwd,
    '--trust-folder',
    ...copilotModeArgs(input.mode),
    ...copilotPermissionArgs(Boolean(input.editing)),
  ];
  if (input.resume) args.push('--resume', input.resume);
  const model = copilotModelArg(input.model);
  if (model) args.push('--model', model);
  if (input.usageFile) args.push('--usage-output-file', input.usageFile);
  return args;
}

export type CopilotEntry = { node: string; script?: string };

let cachedExecutable: { value: CopilotEntry | undefined; expiresAt: number } | null = null;
const EXECUTABLE_TTL_MS = 60_000;

export function locateCopilot(): CopilotEntry | undefined {
  const now = Date.now();
  if (cachedExecutable && now < cachedExecutable.expiresAt) return cachedExecutable.value;
  let executable: CopilotEntry | undefined;
  const where = spawnSync('where.exe', ['copilot.cmd', 'copilot.exe'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  for (const raw of (where.stdout ?? '').split(/\r?\n/)) {
    const candidate = raw.trim();
    if (!candidate || !fs.existsSync(candidate)) continue;
    if (candidate.toLowerCase().endsWith('.exe')) {
      executable = { node: candidate };
      break;
    }
    if (candidate.toLowerCase().endsWith('.cmd')) {
      const npmLoader = path.join(path.dirname(candidate), 'node_modules', '@github', 'copilot', 'npm-loader.js');
      const node = spawnSync('where.exe', ['node.exe'], { encoding: 'utf8', windowsHide: true }).stdout
        ?.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
      if (node && fs.existsSync(node) && fs.existsSync(npmLoader)) {
        executable = { node, script: npmLoader };
        break;
      }
    }
  }
  cachedExecutable = { value: executable, expiresAt: now + EXECUTABLE_TTL_MS };
  return executable;
}

function runGuard(): string | undefined {
  if (!liveAllowed()) return 'GitHub Copilot runs are disabled by the live-execution sandbox.';
  if (!demoLiveAiAllowed()) return 'GitHub Copilot runs are disabled in the isolated demo environment.';
  return undefined;
}

let cachedModels: { value: CopilotModelOption[]; expiresAt: number } | null = null;
const MODEL_TTL_MS = 10 * 60_000;
let modelsInflight: Promise<CopilotModelOption[]> | null = null;
let copilotAuthVerified = false;

export function copilotAuthenticationVerified(): boolean {
  return copilotAuthVerified;
}

export function parseCopilotModelsOutput(output: string): CopilotModelOption[] {
  const match = output.match(/\[possible values:\s*([^\]]+)\]/i);
  if (!match?.[1]) return [];
  const models: CopilotModelOption[] = [];
  const seen = new Set<string>();
  for (const raw of match[1].split(',')) {
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    models.push({
      id,
      label: id === 'auto'
        ? 'Auto (Copilot chooses)'
        : id.replace(/[-_.]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()),
    });
  }
  return models;
}

export async function listCopilotModels(): Promise<CopilotModelOption[]> {
  const now = Date.now();
  if (cachedModels && now < cachedModels.expiresAt) return cachedModels.value;
  if (modelsInflight) return modelsInflight;
  const entry = locateCopilot();
  if (!entry) return [...COPILOT_MODEL_FALLBACK];
  modelsInflight = new Promise<CopilotModelOption[]>((resolve) => {
    const child = spawn(entry.node, [...(entry.script ? [entry.script] : []), '--model'], { windowsHide: true });
    let output = '';
    const finish = () => {
      const listed = parseCopilotModelsOutput(output);
      const value = listed.length ? listed : [...COPILOT_MODEL_FALLBACK];
      cachedModels = { value, expiresAt: Date.now() + MODEL_TTL_MS };
      resolve(value);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish();
    }, 8_000);
    child.stdout?.on('data', (chunk: Buffer) => { output += chunk.toString('utf8'); });
    child.stderr?.on('data', (chunk: Buffer) => { output += chunk.toString('utf8'); });
    child.on('error', () => {
      clearTimeout(timer);
      finish();
    });
    child.on('close', () => {
      clearTimeout(timer);
      finish();
    });
  }).finally(() => {
    modelsInflight = null;
  });
  return modelsInflight;
}

export function copilotModelArg(preferredModelId: string | undefined | null): string | undefined {
  const trimmed = typeof preferredModelId === 'string' ? preferredModelId.trim() : '';
  if (!trimmed || trimmed === 'auto') return undefined;
  return trimmed;
}

type ParsedCopilotOutput = { text?: string; sessionId?: string; durationMs?: number; isError?: boolean; error?: string };

function textValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  if (Array.isArray(value)) {
    const text = value
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && typeof (item as { text?: unknown }).text === 'string') {
          return (item as { text: string }).text;
        }
        return '';
      })
      .join('')
      .trim();
    return text || undefined;
  }
  return undefined;
}

export function parseCopilotJsonOutput(stdout: string): ParsedCopilotOutput {
  const parsed: ParsedCopilotOutput = {};
  for (const raw of stdout.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith('{')) continue;
    try {
      const item = JSON.parse(line) as Record<string, unknown>;
      const session = item.session as Record<string, unknown> | undefined;
      const sessionId = item.session_id ?? item.sessionId ?? session?.id;
      if (typeof sessionId === 'string') parsed.sessionId = sessionId;
      const duration = item.duration_ms ?? item.durationMs;
      if (typeof duration === 'number') parsed.durationMs = duration;
      const message = item.message as Record<string, unknown> | undefined;
      const text = textValue(item.result)
        ?? textValue(item.text)
        ?? textValue(item.content)
        ?? textValue(message?.content);
      if (text) parsed.text = text;
      if (item.is_error === true || item.type === 'error') {
        parsed.isError = true;
        parsed.error = text ?? (typeof item.error === 'string' ? item.error : 'GitHub Copilot reported an error.');
      }
    } catch {
      // Ignore banner/status lines; the CLI may prepend non-JSON diagnostics.
    }
  }
  return parsed;
}

export type CopilotStream = {
  child: ChildProcess;
  done: Promise<{ code: number | null; stderr: string }>;
};

export function startCopilotStream(input: CopilotRunInput & {
  onLine: (line: string) => void;
}): CopilotStream | { error: string } {
  const guard = runGuard() ?? copilotWorkspaceError(input);
  if (guard) return { error: guard };
  const entry = locateCopilot();
  if (!entry) return { error: 'The GitHub Copilot CLI is not installed. Install `copilot`, then run `copilot login` once.' };
  const args = copilotRunArgs({ ...input, outputFormat: 'json', editing: input.editing ?? true });
  const child = spawn(entry.node, [...(entry.script ? [entry.script] : []), ...args], { cwd: input.cwd, windowsHide: true });
  let pending = '';
  let stderr = '';
  child.stdout?.on('data', (chunk: Buffer) => {
    pending += chunk.toString('utf8');
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? '';
    for (const line of lines) if (line.trim()) input.onLine(line);
  });
  child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-12_000); });
  const done = new Promise<{ code: number | null; stderr: string }>((resolve) => {
    child.on('error', (error) => resolve({ code: -1, stderr: error.message }));
    child.on('close', (code) => {
      if (pending.trim()) input.onLine(pending);
      if (code === 0) copilotAuthVerified = true;
      resolve({ code, stderr });
    });
  });
  return { child, done };
}

export function killTree(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null) return;
  spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
}

export function runCopilot(input: CopilotRunInput & {
  timeoutMs?: number;
  onChild?: (child: ChildProcess) => void;
}): Promise<AgentRunResult> {
  const guard = runGuard() ?? copilotWorkspaceError(input);
  if (guard) return Promise.resolve({ ok: false, message: guard });
  const entry = locateCopilot();
  if (!entry) {
    return Promise.resolve({ ok: false, message: 'The GitHub Copilot CLI is not installed. Install `copilot`, then run `copilot login` once.' });
  }
  const args = copilotRunArgs({ ...input, outputFormat: input.outputFormat ?? 'json' });
  return new Promise((resolve) => {
    const child = spawn(entry.node, [...(entry.script ? [entry.script] : []), ...args], { cwd: input.cwd, windowsHide: true });
    input.onChild?.(child);
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => killTree(child), input.timeoutMs ?? 10 * 60_000);
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8'); });
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ ok: false, message: `GitHub Copilot CLI did not start: ${error.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (input.outputFormat === 'text' && code === 0 && stdout.trim()) {
        resolve({ ok: true, text: stdout.trim() });
        return;
      }
      const parsed = parseCopilotJsonOutput(stdout);
      if (code === 0 && parsed.text && !parsed.isError) {
        copilotAuthVerified = true;
        resolve({
          ok: true,
          text: parsed.text,
          ...(parsed.sessionId ? { sessionId: parsed.sessionId } : {}),
          ...(typeof parsed.durationMs === 'number' ? { durationMs: parsed.durationMs } : {}),
        });
        return;
      }
      const detail = (parsed.error || stderr.trim() || stdout.trim()).split(/\r?\n/).slice(-8).join('\n');
      const authHint = /auth|log ?in|unauthori|forbidden|credential/i.test(detail)
        ? ' Run `copilot login` in a terminal once, then retry.'
        : '';
      resolve({
        ok: false,
        message: `GitHub Copilot CLI stopped (exit ${code ?? 'killed'}).${authHint}${detail ? `\n${detail}` : ''}`,
      });
    });
  });
}
