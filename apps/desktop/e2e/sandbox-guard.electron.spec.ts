import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import { cleanupE2ePaths, createE2ePaths, e2eLaunchEnv, writeSandboxMarker, type E2ePaths } from './harness/env.js';
import { materializeFixture } from './harness/fixtures.js';
import { mainEntry, useMcc } from './harness/launch.js';

const electronBinary = createRequire(import.meta.url)('electron') as unknown as string;

/** Starts the built app outside Playwright so a refused start can be observed as an exit code. */
function launchRaw(paths: E2ePaths, token: string): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(electronBinary, [mainEntry, `--user-data-dir=${paths.userDataDir}`], {
      env: { ...e2eLaunchEnv(paths), MMG_E2E_SANDBOX_TOKEN: token },
    });
    let output = '';
    child.stdout.on('data', (chunk) => (output += String(chunk)));
    child.stderr.on('data', (chunk) => (output += String(chunk)));
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`App did not exit within 30 s. Output:\n${output}`));
    }, 30_000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

test.describe('sandbox refuses an unverified library', () => {
  test('exits with code 3 when the library has no marker', async () => {
    const paths = createE2ePaths('sandbox-nomarker');
    try {
      materializeFixture('empty', paths.libraryRoot);
      const result = await launchRaw(paths, paths.token);
      expect(result.code).toBe(3);
      expect(result.output).toContain('Refusing to start');
    } finally {
      cleanupE2ePaths(paths);
    }
  });

  test('exits with code 3 when the marker token does not match', async () => {
    const paths = createE2ePaths('sandbox-token');
    try {
      materializeFixture('empty', paths.libraryRoot);
      writeSandboxMarker(paths.libraryRoot, paths.token);
      const result = await launchRaw(paths, 'a-different-token');
      expect(result.code).toBe(3);
      expect(result.output).toContain('token does not match');
      expect(fs.existsSync(paths.libraryRoot)).toBe(true);
    } finally {
      cleanupE2ePaths(paths);
    }
  });
});

test.describe('sandbox blocks outbound network', () => {
  const mcc = useMcc({ prefix: 'sandbox-network', fixture: 'empty' });

  test('main-process fetch to a remote host is refused', async () => {
    const outcome = await mcc.ctx.app.evaluate(async () => {
      try {
        await fetch('https://example.com/');
        return 'reached';
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    });
    expect(outcome).toContain('E2E sandbox blocked an outbound request to example.com');
  });

  test('session request to a remote host is cancelled by the guard', async () => {
    const outcome = await mcc.ctx.app.evaluate(async ({ net }) => {
      try {
        await net.fetch('https://example.org/');
        return 'reached';
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    });
    expect(outcome).not.toBe('reached');
    await expect
      .poll(() => fs.readFileSync(mcc.ctx.logs.mainLog, 'utf8'))
      .toContain('E2E sandbox blocked an outbound request to example.org');
  });
});
