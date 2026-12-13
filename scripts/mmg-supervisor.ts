import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { classifyRepoChange, handleSupervisorRequest, type SupervisorMode } from '@mmg/domain/workforce';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stateDir = path.join(repoRoot, '.mmg');
const stateFile = path.join(stateDir, 'supervisor.json');
const eventLogFile = path.join(stateDir, 'supervisor-events.log');
const desktopRoot = path.join(repoRoot, 'apps', 'desktop');
const devBin = path.join(repoRoot, 'node_modules', 'electron-vite', 'bin', 'electron-vite.js');
const builtMain = path.join(desktopRoot, 'out', 'main', 'index.js');
const electronBin = path.join(
  repoRoot,
  'node_modules',
  'electron',
  'dist',
  process.platform === 'win32' ? 'electron.exe' : 'electron',
);
const token = crypto.randomBytes(24).toString('hex');
const smokeMode = process.argv.includes('--smoke');
const mode: SupervisorMode = smokeMode ? 'smoke' : 'development';

let ownedPid: number | null = null;
let child: ReturnType<typeof spawn> | null = null;
let phoneRendererTimer: ReturnType<typeof setTimeout> | null = null;
// Wait until electron-vite dev has completely finished its initial build & Electron boot
// before checking whether the production phone renderer bundle needs a background rebuild.
const PHONE_RENDERER_STARTUP_DELAY_MS = 90_000;
let restartRequired = false;
const restartPaths = new Set<string>();
let restarting = false;
let listenPort = 0;
let listening = false;
let shuttingDown = false;
let server: net.Server | null = null;
/** Child exits while we intend to stay up — keep the socket alive and respawn forever. */
let crashRetries = 0;
let lastChildExitAt: string | null = null;
let lastChildExitCode: number | null = null;
let lastChildStderr = '';
/** When electron-vite cannot even load, keep the phone server up from the last production build. */
let preferBuilt = false;
let recoverTimer: ReturnType<typeof setTimeout> | null = null;
let healthyTimer: ReturnType<typeof setTimeout> | null = null;
const HEALTHY_MS = 15_000;
/** Cap backoff so a month-away home still retries every few minutes. */
const MAX_BACKOFF_MS = 5 * 60_000;
const startedAt = new Date().toISOString();

function logEvent(line: string): void {
  const stamp = new Date().toISOString();
  const text = `[${stamp}] ${line}`;
  console.error(text);
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    fs.appendFileSync(eventLogFile, `${text}\n`, 'utf8');
  } catch {
    // Logging must never take down the supervisor.
  }
}

function writeState(port: number): void {
  fs.mkdirSync(stateDir, { recursive: true });
  const body = JSON.stringify({
    pid: process.pid,
    port,
    token,
    ownedPid,
    restartRequired,
    restartPaths: [...restartPaths].slice(0, 20),
    mode,
    ready: listening,
    childAlive: ownedPid !== null,
    crashRetries,
    lastChildExitAt,
    lastChildExitCode,
    startedAt,
    keepAlive: true,
  }, null, 2);
  fs.writeFileSync(stateFile, body, { mode: 0o600 });
}

function clearRecoverTimer(): void {
  if (recoverTimer) {
    clearTimeout(recoverTimer);
    recoverTimer = null;
  }
}

function clearHealthyTimer(): void {
  if (healthyTimer) {
    clearTimeout(healthyTimer);
    healthyTimer = null;
  }
}

function markChildHealthySoon(): void {
  clearHealthyTimer();
  healthyTimer = setTimeout(() => {
    healthyTimer = null;
    if (child && ownedPid) {
      if (crashRetries > 0) logEvent(`Development process stayed up ${HEALTHY_MS / 1000}s — crash counter reset.`);
      crashRetries = 0;
    }
    if (listenPort) writeState(listenPort);
  }, HEALTHY_MS);
}

function scheduleCrashRecover(exitCode: number | null): void {
  if (shuttingDown || smokeMode) return;
  clearRecoverTimer();
  crashRetries += 1;
  lastChildExitAt = new Date().toISOString();
  lastChildExitCode = exitCode;
  if (listenPort) writeState(listenPort);
  const delay = Math.min(MAX_BACKOFF_MS, 1_000 * 2 ** Math.min(crashRetries - 1, 8));
  logEvent(
    `Development process exited (code ${exitCode}). Respawn in ${Math.round(delay / 1000)}s ` +
      `(attempt ${crashRetries}; supervisor keeps listening).`,
  );
  recoverTimer = setTimeout(() => {
    recoverTimer = null;
    if (shuttingDown || child) return;
    startDev();
  }, delay);
}

function noteChange(relativePath: string): void {
  if (smokeMode) return;
  if (classifyRepoChange(relativePath) !== 'restart') return;
  restartRequired = true;
  restartPaths.add(relativePath);
  if (restartPaths.size > 20) {
    const [first] = restartPaths;
    if (first) restartPaths.delete(first);
  }
  if (listenPort) writeState(listenPort);
}

function watchDir(relativeDir: string): void {
  const absolute = path.join(repoRoot, relativeDir);
  if (!fs.existsSync(absolute)) return;
  fs.watch(absolute, { recursive: true }, (_event, filename) => {
    if (!filename) return;
    noteChange(path.join(relativeDir, filename.toString()).replaceAll('\\', '/'));
  });
}

function stopOwned(pid: number): Promise<void> {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
      killer.on('exit', () => resolve());
      killer.on('error', () => resolve());
      return;
    }
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // The process has already exited.
    }
    resolve();
  });
}

function toolchainBroken(stderr: string): boolean {
  return /ERR_MODULE_NOT_FOUND|Cannot find package|failed to load config/i.test(stderr);
}

function spawnChild(command: string, args: string[], label: string): void {
  clearRecoverTimer();
  lastChildStderr = '';
  child = spawn(command, args, {
    cwd: desktopRoot,
    stdio: ['inherit', 'inherit', 'pipe'],
    env: { ...process.env, MMG_SUPERVISOR: '1' },
    windowsHide: false,
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8');
    lastChildStderr = (lastChildStderr + text).slice(-6000);
    process.stderr.write(text);
  });
  ownedPid = child.pid ?? null;
  logEvent(`Started ${label} (pid ${ownedPid ?? 'unknown'}).`);
  if (listenPort) writeState(listenPort);
  markChildHealthySoon();
  const proc = child;
  proc.on('exit', (code) => {
    if (child !== proc) return;
    child = null;
    ownedPid = null;
    clearHealthyTimer();
    if (listenPort) writeState(listenPort);
    if (shuttingDown) return;
    if (restarting) return;
    // A broken dev toolchain must not take the phone server down for the day.
    if (!preferBuilt && toolchainBroken(lastChildStderr) && fs.existsSync(builtMain) && fs.existsSync(electronBin)) {
      preferBuilt = true;
      logEvent('Dev toolchain cannot start. Switching to the last built app so the phone server stays up.');
      startBuilt();
      return;
    }
    // Keep-alive: any child exit (window close OR crash) respawns.
    // Only SIGINT/SIGTERM on this supervisor process ends the home session.
    scheduleCrashRecover(code);
  });
}

function startBuilt(): void {
  if (!fs.existsSync(electronBin) || !fs.existsSync(builtMain)) {
    logEvent('No built Electron app to fall back to.');
    scheduleCrashRecover(null);
    return;
  }
  spawnChild(electronBin, [builtMain], 'built Electron');
}

function startDev(): void {
  if (preferBuilt) {
    startBuilt();
    return;
  }
  if (!fs.existsSync(devBin)) {
    if (fs.existsSync(builtMain) && fs.existsSync(electronBin)) {
      preferBuilt = true;
      logEvent('electron-vite is missing. Starting the last built app.');
      startBuilt();
      return;
    }
    logEvent('electron-vite is not installed — cannot start the development process yet.');
    scheduleCrashRecover(null);
    return;
  }
  spawnChild(process.execPath, [devBin, 'dev'], 'electron-vite dev');
}

function shutdown(code: number): void {
  if (shuttingDown) return;
  shuttingDown = true;
  listening = false;
  clearRecoverTimer();
  clearHealthyTimer();
  clearPhoneRendererTimer();
  logEvent(`Supervisor shutting down (code ${code}).`);
  const pid = ownedPid ?? child?.pid ?? null;
  const finish = () => {
    try {
      server?.close();
    } catch {
      // The listener is already closed.
    }
    try {
      fs.unlinkSync(stateFile);
    } catch {
      // The state file is already gone.
    }
    process.exit(code);
  };
  if (!pid) {
    finish();
    return;
  }
  const timer = setTimeout(finish, 4000);
  void stopOwned(pid).then(() => {
    clearTimeout(timer);
    finish();
  });
}

function clearPhoneRendererTimer(): void {
  if (phoneRendererTimer) {
    clearTimeout(phoneRendererTimer);
    phoneRendererTimer = null;
  }
}

/**
 * Defer the background phone-renderer staleness check until after electron-vite dev
 * has finished booting Electron + Chromium's Network Service. Running a full 30s
 * production `electron-vite build` concurrently with dev startup starves Chromium on
 * Windows and can crash the network service on first launch.
 */
function ensurePhoneRendererSoon(_reason: string): void {
  // ATF is desktop-only — no Phone renderer rebuild.
}

async function restartDev(): Promise<void> {
  if (smokeMode || restarting) return;
  restarting = true;
  clearRecoverTimer();
  clearPhoneRendererTimer();
  crashRetries = 0;
  const pid = ownedPid;
  if (pid) await stopOwned(pid);
  ownedPid = null;
  child = null;
  restartRequired = false;
  restartPaths.clear();
  preferBuilt = false;
  if (listenPort) writeState(listenPort);
  logEvent('Restart requested — starting the development process.');
  ensurePhoneRendererSoon('supervisor restart');
  startDev();
  restarting = false;
}

function listen(): void {
  server = net.createServer((socket) => {
    let buffer = '';
    socket.on('error', () => {
      // Ignore client disconnects / Windows ECONNRESET after reading a response.
      socket.destroy();
    });
    socket.setTimeout(5000, () => {
      socket.destroy();
    });
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      if (buffer.length > 8192) {
        socket.end(`${JSON.stringify({ ok: false, message: 'The supervisor rejected the request.', ready: false })}\n`);
        return;
      }
      const newline = buffer.indexOf('\n');
      if (newline < 0) return;
      const line = buffer.slice(0, newline);
      let raw: unknown;
      try {
        raw = JSON.parse(line);
      } catch {
        raw = undefined;
      }
      const result = handleSupervisorRequest({
        raw,
        token,
        restartRequired,
        restartPaths: [...restartPaths],
        ownedPid,
        supervisorPid: process.pid,
        listening,
        mode,
      });
      socket.end(`${JSON.stringify(result)}\n`);
      if (result.restart) {
        setTimeout(() => {
          void restartDev();
        }, 400);
      }
    });
  });
  server.on('error', (err) => {
    logEvent(`Listener error: ${err.message}`);
  });
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    listenPort = address && typeof address === 'object' ? address.port : 0;
    listening = true;
    writeState(listenPort);
    if (!smokeMode) {
      watchDir('apps/desktop/src/main');
      watchDir('apps/desktop/src/preload');
      fs.watch(path.join(repoRoot, 'apps', 'desktop', 'electron.vite.config.ts'), () => {
        noteChange('apps/desktop/electron.vite.config.ts');
      });
      ensurePhoneRendererSoon('supervisor startup');
      startDev();
    }
    logEvent(
      smokeMode
        ? `Smoke ready on 127.0.0.1:${listenPort}`
        : `Keep-alive supervisor listening on 127.0.0.1:${listenPort} (child respawns until you stop this process)`,
    );
  });
  const stop = () => shutdown(0);
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('SIGBREAK', stop);
}

const entry = process.argv[1] ?? '';
if (entry.endsWith('mmg-supervisor.ts') || entry.endsWith('mmg-supervisor.js')) {
  if (process.argv.includes('--check')) {
    const sample = handleSupervisorRequest({
      raw: { token, op: 'status' },
      token,
      restartRequired: false,
      restartPaths: [],
      ownedPid: null,
      supervisorPid: process.pid,
      listening: true,
      mode: 'smoke',
    });
    if (!sample.ok || sample.restart || !sample.ready) process.exit(1);
    console.log('supervisor-check-ok');
  } else {
    listen();
  }
}
