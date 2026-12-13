import os from 'node:os';
import path from 'node:path';

/**
 * Determine whether Electron's `userData` path should be overridden to the
 * stable production/dev profile folder (`resolveStableUserData()`).
 *
 * Explicit `--user-data-dir` arguments (e.g. Playwright E2E sandboxes or custom
 * profiles) and `MMG_E2E_LIBRARY_ROOT` runs MUST NOT be redirected to the user's
 * live `%APPDATA%` profile — otherwise tests overwrite the user's real
 * `settings.json` and `library-access.json` with disposable temp library paths.
 */
export function explicitUserDataDirFromArgv(argv: readonly string[]): string | null {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? '';
    if (arg.startsWith('--user-data-dir=')) {
      const value = arg.slice('--user-data-dir='.length).trim();
      if (value) return value;
    } else if (arg === '--user-data-dir') {
      const next = (argv[i + 1] ?? '').trim();
      if (next && !next.startsWith('--')) return next;
    }
  }
  return null;
}

export function resolveStartupUserDataAction(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): { kind: 'keep-explicit'; dir: string } | { kind: 'e2e-fallback'; dir: string } | { kind: 'use-stable' } {
  const explicit = explicitUserDataDirFromArgv(argv);
  if (explicit) {
    return { kind: 'keep-explicit', dir: explicit };
  }
  if (env.MMG_E2E_LIBRARY_ROOT) {
    return {
      kind: 'e2e-fallback',
      dir: path.join(os.tmpdir(), `mmg-e2e-fallback-userdata-${process.pid}`),
    };
  }
  return { kind: 'use-stable' };
}
