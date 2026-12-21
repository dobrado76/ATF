import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { afterEach, expect, it } from 'vitest';
import { listTestRuns, saveTestCase, saveTestSuite } from './index.js';

let root = '';
afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = '';
});
function setup(): void { root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-cli-verdict-')); }
function cli(...args: string[]) {
  const script = path.resolve(import.meta.dirname, '../../../../scripts/atf-run.ts');
  return spawnSync(process.execPath, ['--import', 'tsx', script, '--library', root, ...args], { encoding: 'utf8' });
}
function addCase(input: Parameters<typeof saveTestCase>[1]): void {
  const saved = saveTestCase(root, input);
  if (!saved.ok) throw new Error(saved.errors.join(' '));
}

it('persists and reports an error for an empty selection', () => {
  setup();
  const xml = path.join(root, 'report.xml');
  const exit = cli('--tag', 'NO_MATCH', '--junit', xml);
  expect(exit.status).toBe(2);
  expect(listTestRuns(root)[0]).toMatchObject({ status: 'error', counts: { total: 0 } });
  expect(fs.readFileSync(xml, 'utf8')).toContain('tests="1" failures="0" errors="1"');
});

it('does not pass skipped-only or mixed selections and preserves skipped evidence', () => {
  setup();
  addCase({ id: 'TC-MANUAL', title: 'Manual', kind: 'manual' });
  addCase({ id: 'TC-PASS', title: 'Pass', kind: 'cli', command: 'echo pass' });
  const skipped = cli('--case', 'TC-MANUAL');
  expect(skipped.status).toBe(2);
  expect(listTestRuns(root)[0]).toMatchObject({ status: 'error', counts: { skipped: 1 } });
  const suite = saveTestSuite(root, { id: 'TS-MIXED', name: 'Mixed', caseIds: ['TC-MANUAL', 'TC-PASS'] });
  if (!suite.ok) throw new Error(suite.errors.join(' '));
  const mixed = cli('--suite', 'TS-MIXED', '--junit', path.join(root, 'mixed.xml'));
  expect(mixed.status).toBe(2);
  expect(listTestRuns(root).find((run) => run.suiteId === 'TS-MIXED')).toMatchObject({ status: 'error', counts: { passed: 1, skipped: 1 } });
  expect(fs.readFileSync(path.join(root, 'mixed.xml'), 'utf8')).toContain('<skipped ');
});

it('keeps a successful run green and a product failure at exit 1', () => {
  setup();
  addCase({ id: 'TC-PASS', title: 'Pass', kind: 'cli', command: 'echo pass' });
  addCase({ id: 'TC-FAIL', title: 'Fail', kind: 'cli', command: `${JSON.stringify(process.execPath)} -e "process.exit(1)"` });
  expect(cli('--case', 'TC-PASS').status).toBe(0);
  expect(cli('--case', 'TC-FAIL').status).toBe(1);
});

it('keeps failure evidence while incomplete validation takes exit-code precedence', () => {
  setup();
  addCase({ id: 'TC-FAIL', title: 'Fail', kind: 'cli', command: `${JSON.stringify(process.execPath)} -e "process.exit(1)"` });
  addCase({ id: 'TC-MANUAL', title: 'Manual', kind: 'manual' });
  const suite = saveTestSuite(root, { id: 'TS-FAIL-SKIP', name: 'Mixed', caseIds: ['TC-FAIL', 'TC-MANUAL'] });
  if (!suite.ok) throw new Error(suite.errors.join(' '));
  const exit = cli('--suite', suite.suite.id, '--junit', path.join(root, 'report.xml'));
  expect(exit.status).toBe(2);
  expect(listTestRuns(root)[0]).toMatchObject({ status: 'error', counts: { failed: 1, skipped: 1 } });
  expect(fs.readFileSync(path.join(root, 'report.xml'), 'utf8')).toContain('failures="1" errors="1" skipped="1"');
});

it('rejects suite flow references and CLI job matrices before execution', () => {
  setup();
  addCase({ id: 'TC-PASS', title: 'Pass', kind: 'cli', command: 'echo pass' });
  for (const extra of [{ flowIds: ['FLW-1'] }, { jobs: [{ id: 'JOB-1', name: 'Job', variables: {} }] }]) {
    const suite = saveTestSuite(root, { id: extra.flowIds ? 'TS-FLOW' : 'TS-JOBS', name: 'Unsupported', caseIds: ['TC-PASS'], ...extra });
    if (!suite.ok) throw new Error(suite.errors.join(' '));
    const output = cli('--suite', suite.suite.id);
    expect(output.status).toBe(2);
    expect(output.stderr).toMatch(/not supported/i);
  }
  expect(listTestRuns(root)).toHaveLength(0);
});

it('rejects suite filters that would label a subset as the complete suite', () => {
  setup();
  addCase({ id: 'TC-PASS', title: 'Pass', kind: 'cli', command: 'echo pass', tags: ['chosen'] });
  const suite = saveTestSuite(root, { id: 'TS-RELEASE', name: 'Release', purpose: 'release', caseIds: ['TC-PASS', 'TC-MISSING'] });
  if (!suite.ok) throw new Error(suite.errors.join(' '));
  for (const selector of [['--case', 'TC-PASS'], ['--tag', 'chosen'], ['--flow', 'FLW-1']]) {
    const output = cli('--suite', suite.suite.id, ...selector);
    expect(output.status).toBe(2);
    expect(output.stderr).toMatch(/combining --suite/i);
  }
  expect(listTestRuns(root)).toHaveLength(0);
  expect(fs.existsSync(path.join(root, 'testing', 'releases'))).toBe(false);
});
