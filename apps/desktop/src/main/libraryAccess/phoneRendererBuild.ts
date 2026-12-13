import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const PHONE_RENDERER_STAMP_FILE = '.mmg-build-stamp.json';

export type PhoneRendererBuildStamp = {
  builtAt: string;
  builtAtMs: number;
  newestSourceMtimeMs: number;
  reason?: string;
};

export type PhoneRendererStaleness = {
  stale: boolean;
  reason: 'missing' | 'stale' | 'fresh';
  rendererDir: string;
  builtAtMs: number | null;
  newestSourceMtimeMs: number;
  newestSourceFile: string | null;
};

export type PhoneRendererBuildRunner = (input: {
  repoRoot: string;
  desktopRoot: string;
  tempOutDir: string;
  stagedRendererDir: string;
}) => Promise<{ ok: true } | { ok: false; message: string }>;

export type RebuildPhoneRendererOptions = {
  reason?: string;
  buildRunner?: PhoneRendererBuildRunner;
  onLog?: (line: string) => void;
};

export type RebuildPhoneRendererResult =
  | {
    ok: true;
    rendererDir: string;
    durationMs: number;
    stamp: PhoneRendererBuildStamp;
  }
  | {
    ok: false;
    rendererDir: string;
    durationMs: number;
    message: string;
  };

const WATCHED_SOURCE_DIRS = [
  'apps/desktop/src/renderer',
  'packages/domain/src',
] as const;

const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'out']);

function isIgnoredSourceFile(name: string): boolean {
  return /\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(name);
}

/** True when any changed repo-relative path can affect the phone renderer bundle. */
export function touchesPhoneRenderer(files: readonly string[]): boolean {
  for (const raw of files) {
    const normalized = raw.replaceAll('\\', '/').replace(/^\.?\//, '');
    if (
      normalized.startsWith('apps/desktop/src/renderer/')
      || normalized.startsWith('packages/domain/src/')
    ) {
      if (!isIgnoredSourceFile(path.posix.basename(normalized))) {
        return true;
      }
    }
  }
  return false;
}

async function findNewestSourceMtime(repoRoot: string): Promise<{ mtimeMs: number; file: string | null }> {
  let newestMs = 0;
  let newestFile: string | null = null;

  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        if (isIgnoredSourceFile(entry.name)) continue;
        try {
          const stat = await fs.stat(full);
          if (stat.mtimeMs > newestMs) {
            newestMs = stat.mtimeMs;
            newestFile = path.relative(repoRoot, full).replaceAll('\\', '/');
          }
        } catch {
          // Ignore transient vanished files.
        }
      }
    }
  }

  for (const relDir of WATCHED_SOURCE_DIRS) {
    await walk(path.join(repoRoot, relDir));
  }
  return { mtimeMs: newestMs, file: newestFile };
}

async function readBuildStamp(rendererDir: string): Promise<PhoneRendererBuildStamp | null> {
  try {
    const raw = await fs.readFile(path.join(rendererDir, PHONE_RENDERER_STAMP_FILE), 'utf8');
    const parsed = JSON.parse(raw) as Partial<PhoneRendererBuildStamp>;
    if (typeof parsed.builtAtMs === 'number' && Number.isFinite(parsed.builtAtMs)) {
      return {
        builtAt: typeof parsed.builtAt === 'string' ? parsed.builtAt : new Date(parsed.builtAtMs).toISOString(),
        builtAtMs: parsed.builtAtMs,
        newestSourceMtimeMs: typeof parsed.newestSourceMtimeMs === 'number' ? parsed.newestSourceMtimeMs : parsed.builtAtMs,
        reason: typeof parsed.reason === 'string' ? parsed.reason : undefined,
      };
    }
  } catch {
    // Missing or malformed stamp — fall back to index.html mtime.
  }
  return null;
}

/**
 * Checks whether `apps/desktop/out/renderer` is missing or older than
 * `apps/desktop/src/renderer/` or `packages/domain/src/`.
 */
export async function checkPhoneRendererStaleness(repoRoot: string): Promise<PhoneRendererStaleness> {
  const rendererDir = path.join(repoRoot, 'apps', 'desktop', 'out', 'renderer');
  const indexHtml = path.join(rendererDir, 'index.html');
  const newest = await findNewestSourceMtime(repoRoot);

  let indexStat;
  try {
    indexStat = await fs.stat(indexHtml);
  } catch {
    return {
      stale: true,
      reason: 'missing',
      rendererDir,
      builtAtMs: null,
      newestSourceMtimeMs: newest.mtimeMs,
      newestSourceFile: newest.file,
    };
  }

  if (!indexStat.isFile()) {
    return {
      stale: true,
      reason: 'missing',
      rendererDir,
      builtAtMs: null,
      newestSourceMtimeMs: newest.mtimeMs,
      newestSourceFile: newest.file,
    };
  }

  const stamp = await readBuildStamp(rendererDir);
  const builtAtMs = stamp
    ? Math.max(stamp.builtAtMs, stamp.newestSourceMtimeMs)
    : indexStat.mtimeMs;

  const stale = newest.mtimeMs > builtAtMs;
  return {
    stale,
    reason: stale ? 'stale' : 'fresh',
    rendererDir,
    builtAtMs,
    newestSourceMtimeMs: newest.mtimeMs,
    newestSourceFile: newest.file,
  };
}

export function buildElectronViteSpawnEnv(baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...baseEnv,
    ELECTRON_RUN_AS_NODE: '1',
  };
  delete env.ELECTRON_NO_ATTACH_CONSOLE;
  delete env.NODE_OPTIONS;
  return env;
}

export function createElectronViteBuildRunner(spawnFn: typeof spawn = spawn): PhoneRendererBuildRunner {
  return (input) => {
    const electronViteBin = path.join(input.repoRoot, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js');
    return new Promise((resolve) => {
      const proc = spawnFn(
        process.execPath,
        [electronViteBin, 'build', '--outDir', input.tempOutDir],
        {
          cwd: input.desktopRoot,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: buildElectronViteSpawnEnv(),
          windowsHide: true,
        },
      );
      let output = '';
      const append = (chunk: Buffer) => {
        output = (output + chunk.toString('utf8')).slice(-4000);
      };
      proc.stdout?.on('data', append);
      proc.stderr?.on('data', append);
      proc.on('error', (err) => {
        resolve({ ok: false, message: `Failed to start electron-vite build: ${err.message}` });
      });
      proc.on('exit', (code) => {
        if (code === 0) {
          resolve({ ok: true });
        } else {
          const tail = output.trim().split(/\r?\n/).slice(-6).join(' | ');
          resolve({
            ok: false,
            message: `electron-vite build exited with code ${code ?? 'unknown'}${tail ? `: ${tail}` : ''}`,
          });
        }
      });
    });
  };
}

const defaultElectronViteBuildRunner = createElectronViteBuildRunner();

function isRetryableFsLockError(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return code === 'EPERM' || code === 'EBUSY' || code === 'EACCES';
}

async function renameWithRetry(from: string, to: string, maxAttempts = 5): Promise<void> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await fs.rename(from, to);
      return;
    } catch (err) {
      lastErr = err;
      if (!isRetryableFsLockError(err) || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
    }
  }
  throw lastErr;
}

/**
 * Fallback for Windows when `out/renderer` has an open handle (EPERM/EBUSY) that blocks directory rename.
 * Copies assets/subdirectories first, then `index.html` and the build stamp last so live clients
 * never fetch an `index.html` referencing missing hashed assets.
 */
async function copyReplaceRendererDir(stagedRendererDir: string, rendererDir: string): Promise<void> {
  await fs.mkdir(rendererDir, { recursive: true });
  const entries = await fs.readdir(stagedRendererDir, { withFileTypes: true });
  const deferred = new Set(['index.html', PHONE_RENDERER_STAMP_FILE]);

  for (const entry of entries) {
    if (deferred.has(entry.name)) continue;
    await fs.cp(
      path.join(stagedRendererDir, entry.name),
      path.join(rendererDir, entry.name),
      { recursive: true, force: true },
    );
  }
  for (const name of deferred) {
    const src = path.join(stagedRendererDir, name);
    if (await pathExists(src)) {
      await fs.cp(src, path.join(rendererDir, name), { force: true });
    }
  }
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

const inFlightByRepo = new Map<string, Promise<RebuildPhoneRendererResult>>();

/**
 * Rebuilds `apps/desktop/out/renderer` into a staging directory and atomically swaps it
 * into place so the live phone server never serves half-written files or 404s mid-build.
 * If the build fails, the previous `out/renderer` directory is left untouched.
 */
export async function rebuildPhoneRenderer(
  repoRoot: string,
  opts: RebuildPhoneRendererOptions = {},
): Promise<RebuildPhoneRendererResult> {
  const key = path.resolve(repoRoot);
  const existing = inFlightByRepo.get(key);
  if (existing) {
    return existing;
  }

  const run = performRebuild(key, opts).finally(() => {
    if (inFlightByRepo.get(key) === run) {
      inFlightByRepo.delete(key);
    }
  });
  inFlightByRepo.set(key, run);
  return run;
}

async function performRebuild(
  repoRoot: string,
  opts: RebuildPhoneRendererOptions,
): Promise<RebuildPhoneRendererResult> {
  const startedMs = Date.now();
  const desktopRoot = path.join(repoRoot, 'apps', 'desktop');
  const outRoot = path.join(desktopRoot, 'out');
  const rendererDir = path.join(outRoot, 'renderer');
  const suffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const tempOutDir = path.join(outRoot, `.phone-build-${suffix}`);
  const stagedRendererDir = path.join(tempOutDir, 'renderer');
  const backupRendererDir = path.join(outRoot, `.renderer-prev-${suffix}`);
  const runner = opts.buildRunner ?? defaultElectronViteBuildRunner;

  opts.onLog?.(`Rebuilding phone renderer bundle (${opts.reason ?? 'stale'})…`);

  try {
    await fs.mkdir(outRoot, { recursive: true });
    const newestBefore = await findNewestSourceMtime(repoRoot);

    let buildResult: { ok: true } | { ok: false; message: string };
    try {
      buildResult = await runner({ repoRoot, desktopRoot, tempOutDir, stagedRendererDir });
    } catch (err) {
      buildResult = { ok: false, message: err instanceof Error ? err.message : String(err) };
    }

    if (!buildResult.ok) {
      const durationMs = Date.now() - startedMs;
      opts.onLog?.(`Phone renderer rebuild failed (${durationMs}ms): ${buildResult.message}`);
      return { ok: false, rendererDir, durationMs, message: buildResult.message };
    }

    const stagedIndex = path.join(stagedRendererDir, 'index.html');
    if (!(await pathExists(stagedIndex))) {
      const durationMs = Date.now() - startedMs;
      const message = 'Phone renderer build completed without producing index.html.';
      opts.onLog?.(`Phone renderer rebuild failed (${durationMs}ms): ${message}`);
      return { ok: false, rendererDir, durationMs, message };
    }

    const builtAtMs = Date.now();
    const stamp: PhoneRendererBuildStamp = {
      builtAt: new Date(builtAtMs).toISOString(),
      builtAtMs,
      newestSourceMtimeMs: Math.max(newestBefore.mtimeMs, builtAtMs),
      reason: opts.reason,
    };
    await fs.writeFile(
      path.join(stagedRendererDir, PHONE_RENDERER_STAMP_FILE),
      JSON.stringify(stamp, null, 2),
      'utf8',
    );

    // Atomic swap: move old out/renderer aside, move staged renderer into place, then delete backup.
    // On Windows, transient EPERM/EBUSY can block directory rename; retry briefly and fall back to
    // copy-replace (assets first, then index.html) if rename remains blocked.
    const hadPrevious = await pathExists(rendererDir);
    if (hadPrevious) {
      let renamedPrevious = false;
      try {
        await renameWithRetry(rendererDir, backupRendererDir);
        renamedPrevious = true;
      } catch (renamePrevErr) {
        if (!isRetryableFsLockError(renamePrevErr)) throw renamePrevErr;
        opts.onLog?.('Directory rename blocked by file lock; falling back to copy-replace for out/renderer.');
        await copyReplaceRendererDir(stagedRendererDir, rendererDir);
      }

      if (renamedPrevious) {
        try {
          await renameWithRetry(stagedRendererDir, rendererDir);
        } catch (swapErr) {
          if (isRetryableFsLockError(swapErr)) {
            opts.onLog?.('Staged rename blocked by file lock; falling back to copy-replace for out/renderer.');
            await copyReplaceRendererDir(stagedRendererDir, rendererDir);
          } else {
            // Restore previous bundle so the phone server stays healthy.
            try {
              await renameWithRetry(backupRendererDir, rendererDir);
            } catch {
              // Best-effort rollback.
            }
            throw swapErr;
          }
        }
        await fs.rm(backupRendererDir, { recursive: true, force: true }).catch(() => {});
      }
    } else {
      try {
        await renameWithRetry(stagedRendererDir, rendererDir);
      } catch (swapErr) {
        if (!isRetryableFsLockError(swapErr)) throw swapErr;
        opts.onLog?.('Staged rename blocked by file lock; falling back to copy-replace for out/renderer.');
        await copyReplaceRendererDir(stagedRendererDir, rendererDir);
      }
    }

    const durationMs = Date.now() - startedMs;
    opts.onLog?.(`Phone renderer bundle rebuilt in ${(durationMs / 1000).toFixed(1)}s.`);
    return { ok: true, rendererDir, durationMs, stamp };
  } catch (err) {
    const durationMs = Date.now() - startedMs;
    const message = err instanceof Error ? err.message : String(err);
    opts.onLog?.(`Phone renderer rebuild failed (${durationMs}ms): ${message}`);
    return { ok: false, rendererDir, durationMs, message };
  } finally {
    await fs.rm(tempOutDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Checks staleness and rebuilds `apps/desktop/out/renderer` only when missing or stale.
 */
export async function ensureFreshPhoneRenderer(
  repoRoot: string,
  opts: RebuildPhoneRendererOptions = {},
): Promise<{ rebuilt: false; staleness: PhoneRendererStaleness } | { rebuilt: true; staleness: PhoneRendererStaleness; result: RebuildPhoneRendererResult }> {
  const staleness = await checkPhoneRendererStaleness(repoRoot);
  if (!staleness.stale) {
    return { rebuilt: false, staleness };
  }
  const reason = opts.reason ?? (staleness.reason === 'missing' ? 'missing out/renderer' : `stale (${staleness.newestSourceFile ?? 'source updated'})`);
  const result = await rebuildPhoneRenderer(repoRoot, { ...opts, reason });
  return { rebuilt: true, staleness, result };
}
