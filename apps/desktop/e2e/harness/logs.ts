import fs from 'node:fs';
import path from 'node:path';
import type { ElectronApplication, Page, TestInfo } from '@playwright/test';

export type LaunchLogs = {
  mainLog: string;
  rendererLog: string;
  tail: (lines?: number) => { main: string; renderer: string };
};

function append(file: string, text: string): void {
  try {
    fs.appendFileSync(file, text, 'utf8');
  } catch {
    // log capture must never fail a test
  }
}

function tailOf(file: string, lines: number): string {
  try {
    return fs.readFileSync(file, 'utf8').split(/\r?\n/).slice(-lines).join('\n');
  } catch {
    return '';
  }
}

export function createLaunchLogs(dir: string): LaunchLogs {
  fs.mkdirSync(dir, { recursive: true });
  const mainLog = path.join(dir, 'main.log');
  const rendererLog = path.join(dir, 'renderer.log');
  return {
    mainLog,
    rendererLog,
    tail: (lines = 80) => ({ main: tailOf(mainLog, lines), renderer: tailOf(rendererLog, lines) }),
  };
}

export function captureLaunch(logs: LaunchLogs, app: ElectronApplication, page: Page, label: string): void {
  const stamp = () => new Date().toISOString();
  append(logs.mainLog, `\n=== ${stamp()} launch ${label} ===\n`);
  const child = app.process();
  child.stdout?.on('data', (chunk: Buffer) => append(logs.mainLog, chunk.toString('utf8')));
  child.stderr?.on('data', (chunk: Buffer) => append(logs.mainLog, chunk.toString('utf8')));
  page.on('console', (message) => append(logs.rendererLog, `${stamp()} [${message.type()}] ${message.text()}\n`));
  page.on('pageerror', (error) => append(logs.rendererLog, `${stamp()} [pageerror] ${error.stack ?? error.message}\n`));
}

export async function attachLogsOnFailure(logs: LaunchLogs | undefined, testInfo: TestInfo): Promise<void> {
  if (!logs || testInfo.status === testInfo.expectedStatus) return;
  const { main, renderer } = logs.tail();
  if (main) await testInfo.attach('main-process.log (tail)', { body: main, contentType: 'text/plain' });
  if (renderer) await testInfo.attach('renderer-console.log (tail)', { body: renderer, contentType: 'text/plain' });
  await testInfo.attach('log-files', {
    body: `${logs.mainLog}\n${logs.rendererLog}\n`,
    contentType: 'text/plain',
  });
}
