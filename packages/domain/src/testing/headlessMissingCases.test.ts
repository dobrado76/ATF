import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { listTestRuns, saveTestCase, saveTestSuite } from './index.js';

let root = '';
afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = '';
});

it('rejects a headless suite with missing cases before executing any case', () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-cli-guard-'));
  const saved = saveTestCase(root, { id: 'TC-AVAILABLE', title: 'Available', kind: 'cli', command: 'echo should-not-run' });
  if (!saved.ok) throw new Error(saved.errors.join(' '));
  const suite = saveTestSuite(root, { id: 'TS-GUARD', name: 'Guarded', caseIds: ['TC-AVAILABLE', 'TC-MISSING'] });
  if (!suite.ok) throw new Error(suite.errors.join(' '));
  const script = path.resolve(import.meta.dirname, '../../../../scripts/atf-run.ts');
  const result = spawnSync(process.execPath, ['--import', 'tsx', script, '--library', root, '--suite', 'TS-GUARD'], { encoding: 'utf8' });
  expect(result.status).toBe(2);
  expect(result.stderr).toContain('TC-MISSING');
  expect(listTestRuns(root)).toHaveLength(0);
});

it('requires explicit script approval and persists logs for approved headless runs', () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-cli-js-'));
  fs.mkdirSync(path.join(root, 'testing', 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'testing', 'scripts', 'case.mjs'),
    `import { test } from 'node:test'; test('passes', () => { console.log('evidence'); });`);
  const saved = saveTestCase(root, { id: 'TC-JS', title: 'JavaScript', kind: 'javascript', scriptFile: 'case.mjs' });
  if (!saved.ok) throw new Error(saved.errors.join(' '));
  const script = path.resolve(import.meta.dirname, '../../../../scripts/atf-run.ts');
  const args = ['--import', 'tsx', script, '--library', root, '--case', 'TC-JS'];
  const rejected = spawnSync(process.execPath, args, { encoding: 'utf8' });
  expect(rejected.status).toBe(2);
  expect(listTestRuns(root)[0]?.results[0]?.errorMessage).toContain('--approve-library-scripts');
  const accepted = spawnSync(process.execPath, [...args, '--approve-library-scripts'], { encoding: 'utf8' });
  expect(accepted.status).toBe(0);
  const run = listTestRuns(root).find((item) => item.status === 'passed');
  expect(run?.rerunCommand).toContain('--approve-library-scripts');
  const log = run?.results[0]?.artifacts.find((item) => item.kind === 'log');
  expect(log && fs.readFileSync(path.join(root, ...log.relativePath.split('/')), 'utf8')).toContain('evidence');
  fs.writeFileSync(path.join(root, 'testing', 'scripts', 'case.mjs'),
    `import { test } from 'node:test'; test('fails', () => { throw new Error('failure'); });`);
  expect(spawnSync(process.execPath, [...args, '--approve-library-scripts'], { encoding: 'utf8' }).status).toBe(1);
  fs.writeFileSync(path.join(root, 'testing', 'scripts', 'case.mjs'),
    `import { test } from 'node:test'; test.skip('skipped', () => {});`);
  expect(spawnSync(process.execPath, [...args, '--approve-library-scripts'], { encoding: 'utf8' }).status).toBe(2);
});
