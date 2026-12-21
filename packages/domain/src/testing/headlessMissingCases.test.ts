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
