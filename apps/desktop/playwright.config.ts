import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const resultsDir = path.join(root, '../../test-results/e2e');

/**
 * Electron E2E harness. Launches the built desktop app (out/main/index.js) via
 * Playwright's Electron support. Build first with `npm run build -w @mmg/desktop`.
 *
 * Isolation: every suite goes through e2e/harness (temp user-data, temp library with a
 * sandbox marker token). The app verifies the token, blocks outbound network and live
 * agents. See specs/iterations/ and docs/testing-ui.md.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.electron\.spec\.ts/,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  globalSetup: './e2e/harness/globalSetup.ts',
  globalTeardown: './e2e/harness/globalTeardown.ts',
  outputDir: path.join(resultsDir, 'artifacts'),
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: path.join(resultsDir, 'html') }],
    ['json', { outputFile: path.join(resultsDir, 'report.json') }],
    ['./e2e/harness/summaryReporter.ts'],
  ],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
});
