export type ChangeEffect = 'restart' | 'reload' | 'none';
export type RuntimeMode = 'development' | 'installed';

const RESTART_FILES = new Set([
  'package.json',
  'apps/desktop/package.json',
  'apps/desktop/electron.vite.config.ts',
]);

export function classifyRepoChange(relativePath: string): ChangeEffect {
  const normalized = relativePath.trim().replaceAll('\\', '/').replace(/^\.\//, '');
  if (!normalized || normalized.includes('..')) return 'none';
  if (RESTART_FILES.has(normalized)) return 'restart';
  if (normalized.startsWith('apps/desktop/src/main/') || normalized.startsWith('apps/desktop/src/preload/')) return 'restart';
  if (normalized.startsWith('apps/desktop/src/renderer/')) return 'reload';
  return 'none';
}

export function restartDecision(input: {
  mode: RuntimeMode;
  supervisorOwned: boolean;
  approvedByHuman: boolean;
}): { ok: true; action: 'restart-development' } | { ok: false; message: string } {
  if (!input.approvedByHuman) {
    return { ok: false, message: 'A restart waits for your approval. An employee cannot restart MCC.' };
  }
  if (input.mode === 'installed') {
    return {
      ok: false,
      message: 'This is an installed build. The development supervisor does not replace it. An approved installer remains a separate step.',
    };
  }
  if (!input.supervisorOwned) {
    return {
      ok: false,
      message: 'This window was not started by the MCC supervisor. Start it with npm run supervisor, then approve the restart from here.',
    };
  }
  return { ok: true, action: 'restart-development' };
}

/** Approving applied main-process work restarts a supervisor-owned development process. An employee still cannot restart on its own. */
export function restartAfterApproval(input: {
  filesNeedRestart: boolean;
  mode: RuntimeMode;
  supervisorOwned: boolean;
}): { restart: boolean; message: string } {
  if (!input.filesNeedRestart) {
    return { restart: false, message: 'Screen changes reload by themselves.' };
  }
  const decision = restartDecision({
    mode: input.mode,
    supervisorOwned: input.supervisorOwned,
    approvedByHuman: true,
  });
  if (!decision.ok) return { restart: false, message: decision.message };
  return {
    restart: true,
    message: 'Main-process changes are loading. This development process is restarting.',
  };
}

export type SupervisorMode = 'development' | 'smoke';

export type SupervisorRequestResult = {
  ok: boolean;
  message: string;
  restart: boolean;
  /** Explicit readiness — process alive alone is not enough for CI smoke. */
  ready?: boolean;
  mode?: SupervisorMode;
  restartRequired?: boolean;
  restartPaths?: string[];
  ownedPid?: number | null;
  supervisorPid?: number;
};

/** Fixed operations only. There is no shell command in this request. */
export function handleSupervisorRequest(input: {
  raw: unknown;
  token: string;
  restartRequired: boolean;
  restartPaths: readonly string[];
  ownedPid: number | null;
  supervisorPid: number;
  /** When true, the listener is up and accepting status (smoke or full). */
  listening?: boolean;
  mode?: SupervisorMode;
}): SupervisorRequestResult {
  const body = input.raw && typeof input.raw === 'object' ? input.raw as Record<string, unknown> : undefined;
  if (!body || body.token !== input.token) {
    return { ok: false, message: 'The supervisor rejected the request.', restart: false, ready: false };
  }
  const mode = input.mode ?? 'development';
  const ready = Boolean(input.listening);
  const status = {
    ready,
    mode,
    restartRequired: input.restartRequired,
    restartPaths: [...input.restartPaths],
    ownedPid: input.ownedPid,
    supervisorPid: input.supervisorPid,
  };
  if (body.op === 'status') {
    return {
      ok: true,
      restart: false,
      ...status,
      message: !ready
        ? 'The supervisor is not ready.'
        : mode === 'smoke'
          ? 'The supervisor smoke listener is ready.'
          : input.ownedPid
            ? 'The supervisor is running the development process.'
            : 'The supervisor is running. The development process is stopped.',
    };
  }
  if (body.op === 'restart') {
    if (mode === 'smoke') {
      return { ok: false, message: 'Smoke mode does not restart a development process.', restart: false, ...status };
    }
    // ownedPid may be null after a crash — still restart so the durable parent can respawn.
    return {
      ok: true,
      message: input.ownedPid
        ? 'Restarting the development process.'
        : 'Starting the development process again.',
      restart: true,
      ...status,
    };
  }
  return { ok: false, message: 'The supervisor does not accept that operation.', restart: false, ready: false };
}
