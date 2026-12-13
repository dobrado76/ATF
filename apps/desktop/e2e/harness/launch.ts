import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { cleanupE2ePaths, createE2ePaths, e2eLaunchEnv, writeSandboxMarker, type E2ePaths } from './env.js';
import { materializeFixture, type FixtureKind } from './fixtures.js';
import { installE2eAuthLicence } from './installAuth.js';
import { attachLogsOnFailure, captureLaunch, createLaunchLogs, type LaunchLogs } from './logs.js';

const appDir = path.dirname(fileURLToPath(import.meta.url));
export const desktopRoot = path.join(appDir, '..', '..');
export const mainEntry = path.join(desktopRoot, 'out', 'main', 'index.js');

export type LaunchedApp = {
  app: ElectronApplication;
  page: Page;
  paths: E2ePaths;
  logs: LaunchLogs;
  close: () => Promise<void>;
  relaunch: () => Promise<Page>;
};

export type LaunchOptions = {
  prefix?: string;
  fixture?: FixtureKind;
  /** Runs after the fixture is copied and before the app starts. */
  prepare?: (libraryRoot: string) => void;
};

export async function launchMcc(options: LaunchOptions = {}): Promise<LaunchedApp> {
  if (!fs.existsSync(mainEntry)) {
    throw new Error(`Build the desktop app before E2E: missing ${mainEntry}. Run: npm run build -w @mmg/desktop`);
  }
  const prefix = options.prefix ?? 'ui';
  const paths = createE2ePaths(prefix);
  materializeFixture(options.fixture ?? 'workforce', paths.libraryRoot);
  writeSandboxMarker(paths.libraryRoot, paths.token);
  installE2eAuthLicence(paths.userDataDir);
  options.prepare?.(paths.libraryRoot);
  const logs = createLaunchLogs(path.join(paths.artifactDir, 'logs'));

  let app: ElectronApplication | undefined;
  let page: Page;
  let launches = 0;

  const start = async () => {
    launches += 1;
    app = await electron.launch({
      args: [mainEntry, `--user-data-dir=${paths.userDataDir}`],
      env: e2eLaunchEnv(paths),
    });
    page = await app.firstWindow();
    captureLaunch(logs, app, page, `${prefix}#${launches}`);
    await page.waitForLoadState('domcontentloaded');
    return page;
  };

  page = await start();

  return {
    get app() {
      if (!app) throw new Error('Electron app is not running.');
      return app;
    },
    get page() {
      return page;
    },
    paths,
    logs,
    async close() {
      await app?.close();
      app = undefined;
      cleanupE2ePaths(paths);
    },
    async relaunch() {
      await app?.close();
      page = await start();
      return page;
    },
  };
}

/**
 * Registers beforeAll / afterEach (logs on failure) / afterAll for one MCC instance per file.
 * Use inside a spec at top level: `const mcc = useMcc({ prefix: 'x' });` then `mcc.page`.
 */
export function useMcc(options: LaunchOptions = {}): { readonly ctx: LaunchedApp; readonly page: Page } {
  let ctx: LaunchedApp | undefined;
  test.beforeAll(async () => {
    ctx = await launchMcc(options);
  });
  // Playwright requires a destructuring pattern for the fixtures argument.
  // eslint-disable-next-line no-empty-pattern
  test.afterEach(async ({}, testInfo) => {
    await attachLogsOnFailure(ctx?.logs, testInfo);
  });
  test.afterAll(async () => {
    await ctx?.close();
  });
  return {
    get ctx() {
      if (!ctx) throw new Error('MCC was not launched (beforeAll failed).');
      return ctx;
    },
    get page() {
      if (!ctx) throw new Error('MCC was not launched (beforeAll failed).');
      return ctx.page;
    },
  };
}

export async function gotoWorkforce(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.location.hash = '#/workforce';
  });
}

export async function gotoRoute(page: Page, hash: string): Promise<void> {
  await page.evaluate((target) => {
    window.location.hash = target;
  }, hash);
}
