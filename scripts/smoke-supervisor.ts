/**
 * Mandatory CI smoke: desktop build (catches Vite/SSR barrel regressions) +
 * supervisor listen/status handshake + clean shutdown.
 *
 * Does not require AI provider credentials. Electron window spawn is skipped in
 * --smoke mode; the desktop build gate covers the class of failure that broke
 * `npm run supervisor` when main failed to bundle.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stateFile = path.join(repoRoot, '.mmg', 'supervisor.json');
const READY_MS = Number(process.env.MMG_SUPERVISOR_SMOKE_TIMEOUT_MS ?? 120_000);
const POLL_MS = 250;

type SupervisorState = {
  pid: number;
  port: number;
  token: string;
  mode?: string;
  ready?: boolean;
};

function run(command: string, args: string[], cwd = repoRoot): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: process.env,
    });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} exited with ${code}`));
    });
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForState(timeoutMs: number): Promise<SupervisorState> {
  const deadline = Date.now() + timeoutMs;
  let lastError = 'no state file';
  while (Date.now() < deadline) {
    try {
      if (fs.existsSync(stateFile)) {
        const raw = JSON.parse(fs.readFileSync(stateFile, 'utf8')) as SupervisorState;
        if (raw.port > 0 && raw.token && raw.pid) return raw;
        lastError = 'state incomplete';
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await sleep(POLL_MS);
  }
  throw new Error(`Timed out waiting for supervisor state (${lastError})`);
}

function statusHandshake(state: SupervisorState): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: '127.0.0.1', port: state.port }, () => {
      socket.write(`${JSON.stringify({ token: state.token, op: 'status' })}\n`);
    });
    let buffer = '';
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error('Status handshake timed out'));
    }, 10_000);
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const nl = buffer.indexOf('\n');
      if (nl < 0) return;
      clearTimeout(timer);
      try {
        resolve(JSON.parse(buffer.slice(0, nl)) as Record<string, unknown>);
      } catch (err) {
        reject(err);
      }
      socket.end();
    });
    socket.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function main(): Promise<void> {
  console.log('[smoke:supervisor] Building desktop (Vite/SSR gate)…');
  await run('npm', ['run', 'build', '-w', '@mmg/schemas']);
  await run('npm', ['run', 'build', '-w', '@mmg/domain']);
  await run('npm', ['run', 'build', '-w', '@mmg/desktop']);

  try {
    if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
  } catch {
    /* ignore */
  }

  console.log('[smoke:supervisor] Starting supervisor --smoke…');
  const child = spawn(
    process.execPath,
    [path.join(repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(repoRoot, 'scripts', 'mmg-supervisor.ts'), '--smoke'],
    {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, MMG_SUPERVISOR_SMOKE: '1' },
      windowsHide: true,
    },
  );

  let stdout = '';
  let stderr = '';
  child.stdout?.on('data', (c) => {
    const text = c.toString('utf8');
    stdout += text;
    process.stdout.write(text);
  });
  child.stderr?.on('data', (c) => {
    const text = c.toString('utf8');
    stderr += text;
    process.stderr.write(text);
  });

  let failed = false;
  try {
    const state = await waitForState(READY_MS);
    const result = await statusHandshake(state);
    if (!result.ok || result.ready !== true) {
      throw new Error(`Supervisor not ready: ${JSON.stringify(result)}`);
    }
    if (result.mode !== 'smoke') {
      throw new Error(`Expected smoke mode, got ${String(result.mode)}`);
    }
    console.log('[smoke:supervisor] Handshake OK — ready=true');
  } catch (err) {
    failed = true;
    console.error('[smoke:supervisor] FAILED:', err instanceof Error ? err.message : err);
    console.error('[smoke:supervisor] stdout tail:', stdout.slice(-2000));
    console.error('[smoke:supervisor] stderr tail:', stderr.slice(-2000));
  }

  if (child.pid) {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    } else {
      try {
        process.kill(child.pid, 'SIGTERM');
      } catch {
        /* ignore */
      }
    }
  }

  const exitDeadline = Date.now() + 8_000;
  while (child.exitCode === null && Date.now() < exitDeadline) {
    await sleep(100);
  }
  if (child.exitCode === null) {
    try {
      child.kill('SIGKILL');
    } catch {
      /* ignore */
    }
  }

  try {
    if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
  } catch {
    /* ignore */
  }

  if (failed) process.exit(1);
  console.log(
    JSON.stringify(
      {
        ok: true,
        smoke: 'supervisor',
        note: 'Desktop build + supervisor listen/status. Electron window covered by e2e/packaged smoke.',
      },
      null,
      2,
    ),
  );
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
