import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { app } from 'electron';
import { restartDecision, type RuntimeMode } from '@mmg/domain/workforce';

export type SupervisorStatus = {
  ok: boolean;
  mode: RuntimeMode;
  supervisorOwned: boolean;
  running: boolean;
  restartRequired: boolean;
  restartPaths: string[];
  canRestart: boolean;
  message: string;
};

type StateFile = {
  pid?: number;
  port?: number;
  token?: string;
  ownedPid?: number | null;
  restartRequired?: boolean;
  restartPaths?: string[];
};

export function repoRoot(): string {
  const seeds = [process.cwd(), app.getAppPath()];
  for (const seed of seeds) {
    let dir = path.resolve(seed);
    for (let depth = 0; depth < 6; depth += 1) {
      const pkgPath = path.join(dir, 'package.json');
      if (fs.existsSync(pkgPath)) {
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: string };
          if (pkg.name === 'business-control-centre' || pkg.name === 'mmg-control-centre') return dir;
        } catch {
          // Keep walking.
        }
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return path.resolve(process.cwd());
}

function readState(): StateFile | null {
  const file = path.join(repoRoot(), '.mmg', 'supervisor.json');
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as StateFile;
  } catch {
    return null;
  }
}

function pidAlive(pid: number | undefined): boolean {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function ask(state: StateFile, op: 'status' | 'restart'): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    if (!state.port || !state.token) {
      resolve({ ok: false, message: 'The supervisor state file is incomplete.' });
      return;
    }
    const socket = net.connect({ host: '127.0.0.1', port: state.port });
    const timer = setTimeout(() => {
      socket.destroy();
      resolve({ ok: false, message: 'The supervisor did not answer.' });
    }, 2000);
    let buffer = '';
    socket.on('connect', () => {
      socket.write(`${JSON.stringify({ token: state.token, op })}\n`);
    });
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const newline = buffer.indexOf('\n');
      if (newline < 0) return;
      clearTimeout(timer);
      try {
        resolve(JSON.parse(buffer.slice(0, newline)) as Record<string, unknown>);
      } catch {
        resolve({ ok: false, message: 'The supervisor returned an unreadable answer.' });
      }
      socket.end();
    });
    socket.on('error', () => {
      clearTimeout(timer);
      resolve({ ok: false, message: 'The supervisor is not accepting connections.' });
    });
  });
}

function mode(): RuntimeMode {
  return app.isPackaged ? 'installed' : 'development';
}

export async function supervisorStatus(): Promise<SupervisorStatus> {
  const runtime = mode();
  const state = readState();
  const running = pidAlive(state?.pid);
  const owned = process.env.MMG_SUPERVISOR === '1' && running;
  const decision = restartDecision({ mode: runtime, supervisorOwned: owned, approvedByHuman: true });
  if (!running || !state) {
    return {
      ok: true,
      mode: runtime,
      supervisorOwned: false,
      running: false,
      restartRequired: false,
      restartPaths: [],
      canRestart: false,
      message: runtime === 'installed'
        ? 'This is an installed build. The development supervisor is not in this process.'
        : 'The MCC supervisor is not running. Start this session with npm run supervisor when you want MCC to restart the development process.',
    };
  }
  const answer = await ask(state, 'status');
  const paths = Array.isArray(answer.restartPaths) ? answer.restartPaths.map(String).slice(0, 20) : [];
  return {
    ok: answer.ok !== false,
    mode: runtime,
    supervisorOwned: owned,
    running: true,
    restartRequired: answer.restartRequired === true,
    restartPaths: paths,
    canRestart: decision.ok,
    message: typeof answer.message === 'string' ? answer.message : 'The supervisor answered.',
  };
}

export async function supervisorRestart(): Promise<{ ok: boolean; message: string }> {
  const runtime = mode();
  const state = readState();
  const owned = process.env.MMG_SUPERVISOR === '1' && pidAlive(state?.pid);
  const decision = restartDecision({ mode: runtime, supervisorOwned: owned, approvedByHuman: true });
  if (!decision.ok) return decision;
  if (!state) return { ok: false, message: 'The supervisor state file is missing.' };
  const answer = await ask(state, 'restart');
  return {
    ok: answer.ok === true,
    message: typeof answer.message === 'string' ? answer.message : 'The supervisor did not confirm the restart.',
  };
}
