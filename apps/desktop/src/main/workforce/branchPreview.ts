import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BRANCH_PREVIEW_MOUNT_PREFIX,
  branchPreviewMountPath,
  matchBranchPreviewRequest,
  rewriteProxiedPreviewText,
} from '../../shared/branchPreviewPaths.js';

export {
  BRANCH_PREVIEW_MOUNT_PREFIX,
  branchPreviewMountPath,
  matchBranchPreviewRequest,
  rewriteProxiedPreviewText,
} from '../../shared/branchPreviewPaths.js';

type ActivePreview = {
  taskId: string;
  branch: string;
  worktree: string;
  profileDir: string;
  child: ChildProcess;
  startedAt: string;
  /** Vite (or other) origin serving the worktree renderer — set once detected. */
  rendererOrigin: string | null;
  onExit?: () => void;
  killTree: (child: ChildProcess) => void;
};

export type StartBranchPreviewDeps = {
  spawn?: typeof spawn;
  killTree?: (child: ChildProcess) => void;
  setPriority?: (pid: number, priority: number) => void;
  startupWaitMs?: number;
};

const DEFAULT_PREVIEW_HEAP_MB = 2048;
const activePreviews = new Map<string, ActivePreview>();
let startupInFlight: { taskId: string; branch: string } | null = null;

export function previewProfileDir(taskId: string): string {
  const safeId = taskId.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 64) || 'preview';
  return path.join(os.tmpdir(), 'mmg-branch-preview', safeId);
}

/**
 * Seeds a disposable Electron userData directory so the preview window opens directly
 * on the active library without touching the user's real %APPDATA% profile or starting
 * Telegram / Library Access listeners.
 */
export async function seedPreviewProfile(profileDir: string, libraryRoot?: string | null): Promise<void> {
  await fs.promises.mkdir(profileDir, { recursive: true });
  const settingsPath = path.join(profileDir, 'settings.json');
  const tempPath = `${settingsPath}.${process.pid}.tmp`;
  const nextSettings: Record<string, unknown> = libraryRoot
    ? { libraryRoot, librariesHome: null }
    : {};
  await fs.promises.writeFile(tempPath, JSON.stringify(nextSettings, null, 2), 'utf8');
  await fs.promises.rename(tempPath, settingsPath);
}

export function buildPreviewLaunchSpec(input: {
  worktree: string;
  branch: string;
  profileDir: string;
  baseEnv?: NodeJS.ProcessEnv;
}): { ok: true; command: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv } | { ok: false; message: string } {
  const desktopDir = path.join(input.worktree, 'apps', 'desktop');
  const electronViteBin = path.join(input.worktree, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js');
  if (!fs.existsSync(desktopDir)) {
    return { ok: false, message: `Worktree desktop folder not found: ${desktopDir}` };
  }
  if (!fs.existsSync(electronViteBin)) {
    return { ok: false, message: 'Preview dependencies are missing in this worktree (electron-vite not linked).' };
  }
  const env: NodeJS.ProcessEnv = { ...(input.baseEnv ?? process.env), MMG_BRANCH_PREVIEW: input.branch };
  delete env.ELECTRON_RUN_AS_NODE;
  const existingNodeOptions = (env.NODE_OPTIONS ?? '').trim();
  if (!/--max-old-space-size(?:=|\s+)/i.test(existingNodeOptions)) {
    env.NODE_OPTIONS = existingNodeOptions
      ? `${existingNodeOptions} --max-old-space-size=${DEFAULT_PREVIEW_HEAP_MB}`
      : `--max-old-space-size=${DEFAULT_PREVIEW_HEAP_MB}`;
  }
  return {
    ok: true,
    command: 'node',
    args: [electronViteBin, 'dev', '--', `--user-data-dir=${input.profileDir}`],
    cwd: desktopDir,
    env,
  };
}

function killPreviewTree(child: ChildProcess): void {
  if (!child.pid) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    /* already exited */
  }
}

function lowerPreviewPriority(
  pid: number | undefined,
  setPriorityFn: (pid: number, priority: number) => void = os.setPriority,
): void {
  if (!pid) return;
  try {
    const belowNormal = os.constants?.priority?.PRIORITY_BELOW_NORMAL ?? 10;
    setPriorityFn(pid, belowNormal);
  } catch {
    /* unsupported platform or process already exited */
  }
}

/** Pull the first loopback Vite/dev-server origin from electron-vite / Vite console output. */
export function parseViteDevOrigin(chunk: string): string | null {
  const match = chunk.match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d+/i);
  if (!match) return null;
  return match[0].replace(/\/+$/, '');
}

export function listActivePreviewTaskIds(): string[] {
  return [...activePreviews.keys()];
}

/** Task ids whose worktree renderer origin is known (phone proxy can serve). */
export function listPhoneReadyPreviewTaskIds(): string[] {
  return [...activePreviews.entries()]
    .filter(([, entry]) => Boolean(entry.rendererOrigin))
    .map(([taskId]) => taskId);
}

export function isPreviewRunning(taskId: string): boolean {
  return activePreviews.has(taskId);
}

export function getPreviewRendererOrigin(taskId: string): string | null {
  return activePreviews.get(taskId)?.rendererOrigin ?? null;
}

export type BranchPreviewPhoneInfo = {
  taskId: string;
  ready: boolean;
  path: string;
  origin: string | null;
};

export function getBranchPreviewPhoneInfo(taskId: string): BranchPreviewPhoneInfo | null {
  const entry = activePreviews.get(taskId);
  if (!entry) return null;
  const mount = branchPreviewMountPath(taskId);
  return {
    taskId,
    ready: Boolean(entry.rendererOrigin),
    path: mount,
    origin: entry.rendererOrigin,
  };
}

export function listBranchPreviewPhoneInfo(): Record<string, { ready: boolean; path: string }> {
  const out: Record<string, { ready: boolean; path: string }> = {};
  for (const taskId of activePreviews.keys()) {
    const info = getBranchPreviewPhoneInfo(taskId);
    if (!info) continue;
    out[taskId] = { ready: info.ready, path: info.path };
  }
  return out;
}

function noteRendererOrigin(entry: ActivePreview, chunk: string, onReady?: () => void): void {
  if (entry.rendererOrigin) return;
  const origin = parseViteDevOrigin(chunk);
  if (!origin) return;
  entry.rendererOrigin = origin;
  onReady?.();
}

export async function startBranchPreview(input: {
  taskId: string;
  worktree: string;
  branch: string;
  libraryRoot?: string | null;
  onExit?: () => void;
  onPhoneReady?: () => void;
  deps?: StartBranchPreviewDeps;
}): Promise<{ ok: true; alreadyRunning?: boolean; phoneReady: boolean; phonePath: string; message: string } | { ok: false; message: string }> {
  if (startupInFlight) {
    return {
      ok: false,
      message: `Branch preview for ${startupInFlight.branch} is still starting up. Wait a moment and try again.`,
    };
  }

  const existing = activePreviews.get(input.taskId);
  if (existing && !existing.child.killed && existing.child.exitCode === null) {
    const phonePath = branchPreviewMountPath(input.taskId);
    return {
      ok: true,
      alreadyRunning: true,
      phoneReady: Boolean(existing.rendererOrigin),
      phonePath,
      message: existing.rendererOrigin
        ? `Preview is already running for ${input.branch}. Open on this phone uses ${phonePath}#/phone.`
        : `Preview is already launching for ${input.branch}.`,
    };
  }
  activePreviews.delete(input.taskId);

  if (!fs.existsSync(input.worktree)) {
    return { ok: false, message: 'This task no longer has a worktree on disk.' };
  }

  startupInFlight = { taskId: input.taskId, branch: input.branch };
  try {
    // Enforce at most ONE active branch preview at a time to prevent CPU/RAM starvation.
    if (activePreviews.size > 0) {
      stopAllBranchPreviews();
    }

    const profileDir = previewProfileDir(input.taskId);
    await seedPreviewProfile(profileDir, input.libraryRoot);
    const spec = buildPreviewLaunchSpec({
      worktree: input.worktree,
      branch: input.branch,
      profileDir,
    });
    if (!spec.ok) return spec;

    const spawnFn = input.deps?.spawn ?? spawn;
    const killTreeFn = input.deps?.killTree ?? killPreviewTree;
    const setPriorityFn = input.deps?.setPriority ?? os.setPriority;
    const startupWaitMs = input.deps?.startupWaitMs ?? 800;

    const child = spawnFn(spec.command, spec.args, {
      cwd: spec.cwd,
      env: spec.env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    lowerPreviewPriority(child.pid, setPriorityFn);
    console.info(
      `[mmg:preview] Spawned preview pid=${child.pid ?? 'unknown'} task=${input.taskId} branch=${input.branch} cmd=${spec.command} ${spec.args.join(' ')}`,
    );

    let recentStderr = '';
    const entry: ActivePreview = {
      taskId: input.taskId,
      branch: input.branch,
      worktree: input.worktree,
      profileDir,
      child,
      startedAt: new Date().toISOString(),
      rendererOrigin: null,
      onExit: input.onExit,
      killTree: killTreeFn,
    };

    const onChunk = (buf: Buffer) => {
      const text = buf.toString('utf8');
      recentStderr = (recentStderr + text).slice(-1500);
      noteRendererOrigin(entry, text, () => {
        input.onPhoneReady?.();
      });
    };
    child.stdout?.on('data', onChunk);
    child.stderr?.on('data', onChunk);

    activePreviews.set(input.taskId, entry);

    child.once('exit', (code, signal) => {
      console.info(
        `[mmg:preview] Preview exited pid=${child.pid ?? 'unknown'} task=${input.taskId} branch=${input.branch} code=${code ?? 'null'} signal=${signal ?? 'null'}`,
      );
      if (activePreviews.get(input.taskId) === entry) {
        activePreviews.delete(input.taskId);
        input.onExit?.();
      }
    });

    // Catch immediate startup failures (missing node/electron-vite/syntax error) before reporting success.
    const startupError = await new Promise<string | null>((resolve) => {
      let settled = false;
      const finish = (err: string | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(err);
      };
      const timer = setTimeout(() => finish(null), startupWaitMs);
      child.once('error', (error) => finish(`Could not launch preview: ${error.message}`));
      child.once('exit', (code) => {
        const detail = recentStderr.trim().split('\n').slice(-3).join(' ').trim();
        finish(`Preview exited immediately (code ${code ?? 'unknown'})${detail ? `: ${detail}` : '.'}`);
      });
    });

    if (startupError) {
      activePreviews.delete(input.taskId);
      input.onExit?.();
      return { ok: false, message: startupError };
    }

    const phonePath = branchPreviewMountPath(input.taskId);
    return {
      ok: true,
      phoneReady: Boolean(entry.rendererOrigin),
      phonePath,
      message: entry.rendererOrigin
        ? `Preview ready for ${input.branch}. Open on this phone uses ${phonePath}#/phone.`
        : `Launching preview for ${input.branch}. Desktop window opens shortly; Open on this phone appears when the branch UI is ready.`,
    };
  } finally {
    startupInFlight = null;
  }
}

export function stopBranchPreview(taskId: string): { ok: true; stopped: boolean; message: string } {
  const entry = activePreviews.get(taskId);
  if (!entry) return { ok: true, stopped: false, message: 'No preview is running for this branch.' };
  activePreviews.delete(taskId);
  console.info(
    `[mmg:preview] Stopping preview pid=${entry.child.pid ?? 'unknown'} task=${entry.taskId} branch=${entry.branch}`,
  );
  entry.killTree(entry.child);
  entry.onExit?.();
  return { ok: true, stopped: true, message: `Stopped preview for ${entry.branch}.` };
}

export function stopAllBranchPreviews(): void {
  for (const [taskId, entry] of [...activePreviews.entries()]) {
    activePreviews.delete(taskId);
    console.info(
      `[mmg:preview] Stopping preview pid=${entry.child.pid ?? 'unknown'} task=${entry.taskId} branch=${entry.branch}`,
    );
    entry.killTree(entry.child);
    entry.onExit?.();
  }
}
