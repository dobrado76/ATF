import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const harnessDir = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(harnessDir, '..', '..', '..', '..');
export const resultsRoot = path.join(repoRoot, 'test-results', 'e2e');
export const runsRoot = path.join(resultsRoot, 'runs');

/** Must match `SANDBOX_MARKER` in apps/desktop/src/main/e2eSandbox.ts. */
export const SANDBOX_MARKER = '.mmg-e2e-sandbox.json';

/** Secondary check only: the app trusts the marker token, not the path. */
const FORBIDDEN_LIBRARY_MARKERS = ['meaningfulness-ecosystem', 'MMG IP Library', 'MMG-Libraries'];

export type E2ePaths = {
  userDataDir: string;
  libraryRoot: string;
  artifactDir: string;
  token: string;
};

/** One folder per `playwright test` invocation, set by globalSetup. */
export function currentRunDir(): string {
  const id = process.env.MMG_E2E_RUN_ID ?? 'adhoc';
  const dir = path.join(runsRoot, id);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function assertSafeE2eLibraryRoot(libraryRoot: string): void {
  const normalised = path.resolve(libraryRoot).replaceAll('\\', '/').toLowerCase();
  const tmp = path.resolve(os.tmpdir()).replaceAll('\\', '/').toLowerCase();
  if (!normalised.startsWith(tmp) && process.env.MMG_E2E_ALLOW_NON_TEMP_LIBRARY !== '1') {
    throw new Error(
      `E2E refused library root outside the temp folder: ${libraryRoot}. Use launchMcc, or set MMG_E2E_ALLOW_NON_TEMP_LIBRARY=1 for an explicit disposable fixture.`,
    );
  }
  for (const marker of FORBIDDEN_LIBRARY_MARKERS) {
    if (normalised.includes(marker.toLowerCase())) {
      throw new Error(`E2E refused a production-like library root (${marker}): ${libraryRoot}`);
    }
  }
  if (process.env.MMG_WORKFORCE_LIVE === '1' && process.env.MMG_E2E_ALLOW_LIVE !== '1') {
    throw new Error('E2E refused MMG_WORKFORCE_LIVE=1. Paid/live providers stay off unless MMG_E2E_ALLOW_LIVE=1.');
  }
}

export function writeSandboxMarker(libraryRoot: string, token: string): void {
  fs.writeFileSync(
    path.join(libraryRoot, SANDBOX_MARKER),
    `${JSON.stringify({ token, createdAt: new Date().toISOString(), purpose: 'MCC E2E disposable library' }, null, 2)}\n`,
    'utf8',
  );
}

export function createE2ePaths(prefix: string): E2ePaths {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `mmg-e2e-${prefix}-user-`));
  const libraryRoot = fs.mkdtempSync(path.join(os.tmpdir(), `mmg-e2e-${prefix}-library-`));
  const artifactDir = path.join(currentRunDir(), prefix);
  fs.mkdirSync(artifactDir, { recursive: true });
  assertSafeE2eLibraryRoot(libraryRoot);
  return { userDataDir, libraryRoot, artifactDir, token: crypto.randomUUID() };
}

export function cleanupE2ePaths(paths: E2ePaths): void {
  if (process.env.MMG_E2E_KEEP_TEMP === '1') return;
  for (const dir of [paths.userDataDir, paths.libraryRoot]) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // best-effort
    }
  }
}

/** Env for Electron launches: isolated library + sandbox token + mocks; live providers off. */
export function e2eLaunchEnv(paths: Pick<E2ePaths, 'libraryRoot' | 'token'>): NodeJS.ProcessEnv {
  assertSafeE2eLibraryRoot(paths.libraryRoot);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    MMG_E2E_LIBRARY_ROOT: paths.libraryRoot,
    MMG_E2E_SANDBOX_TOKEN: paths.token,
    MMG_INSTALL_AUTH_SYNTHETIC: 'mmg-e2e-install-auth',
    MMG_WORKFORCE_LIVE: '0',
    MMG_E2E_AI_MOCK: '1',
    MMG_E2E_BUFFER_MOCK: '1',
    MMG_E2E_DIRECT_MOCK: '1',
  };
  for (const key of Object.keys(env)) {
    if (/(_API_KEY|_ACCESS_TOKEN|_BOT_TOKEN|_SECRET)$/.test(key)) delete env[key];
  }
  if (process.env.MMG_E2E_ALLOW_LIVE !== '1') delete env.MMG_E2E_ALLOW_LIVE;
  return env;
}
