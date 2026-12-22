import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runJavaScriptCase } from './javascriptRunner.js';
import type { TestCase } from './types.js';

const roots: string[] = [];
function fixture(source: string): { root: string; testCase: TestCase } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-js-run-'));
  roots.push(root);
  fs.mkdirSync(path.join(root, 'testing', 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'testing', 'scripts', 'example.mjs'), source);
  return {
    root,
    testCase: {
      id: 'TC-TEST', title: 'Synthetic test', folder: 'Test', kind: 'javascript',
      tier: 'algorithmic', priority: 'medium', status: 'active', scriptFile: 'example.mjs',
      createdAt: '', updatedAt: '',
    },
  };
}
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('JavaScript node:test runner', () => {
  it('runs real tests and captures output', async () => {
    const source = `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('works', () => { console.log('captured'); assert.equal(2, 2); });`;
    const { root, testCase } = fixture(source);
    const run = await runJavaScriptCase(root, testCase, source);
    expect(run.status).toBe('passed');
    expect(run.stdout).toContain('captured');
    expect(run.summary).toContain('1 test(s) passed');
  });

  it.each([
    [`import { test } from 'node:test'; test('fails', () => { throw new Error('failure'); });`, 'failed'],
    [`import { test } from 'node:test'; test.skip('later', () => {});`, 'error'],
    [`export function notATest() {}`, 'error'],
    [`not valid javascript ???`, 'error'],
  ] as const)('does not pass failed or incomplete source: %s', async (source, status) => {
    const { root, testCase } = fixture(source);
    expect((await runJavaScriptCase(root, testCase, source)).status).toBe(status);
  });

  it('refuses changed source before spawning', async () => {
    const { root, testCase } = fixture('throw new Error("never execute")');
    const run = await runJavaScriptCase(root, testCase, 'reviewed content');
    expect(run.status).toBe('error');
    expect(run.errorMessage).toContain('changed after review');
    expect(run.stdout).toBe('');
  });

  it('runs the reviewed snapshot even if the original changes after spawn', async () => {
    const source = `import { test, beforeEach, afterEach } from 'node:test';
      import assert from 'node:assert/strict';
      let state = 0;
      beforeEach(() => { state = 1; });
      afterEach(() => { state = 0; });
      test('hooks', () => assert.equal(state, 1));`;
    const { root, testCase } = fixture(source);
    const run = await runJavaScriptCase(root, testCase, source, () => {
      fs.writeFileSync(path.join(root, 'testing', 'scripts', 'example.mjs'), 'throw new Error("changed")');
    }, 'RUN-SYNTHETIC');
    expect(run.status).toBe('passed');
    expect(run.artifacts).toHaveLength(1);
    expect(fs.readFileSync(path.join(root, ...run.artifacts[0]!.relativePath.split('/')), 'utf8')).toContain('# pass 1');
    expect(fs.readdirSync(path.join(root, 'testing', 'scripts'))).toEqual(['example.mjs']);
  });

  it('runs only an exact selected test name and refuses a missing selection', async () => {
    const source = `import { test } from 'node:test';
      test('selected [1]', () => {});
      test('other', () => { throw new Error('must not run'); });`;
    const { root, testCase } = fixture(source);
    const selected = await runJavaScriptCase(root, { ...testCase, scriptTestName: 'selected [1]' }, source);
    expect(selected.status).toBe('passed');
    expect(selected.stdout).not.toContain('must not run');
    const missing = await runJavaScriptCase(root, { ...testCase, scriptTestName: 'missing' }, source);
    expect(missing.status).toBe('error');
  });

  it('does not continue the test after a timeout', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-js-timeout-'));
    roots.push(root);
    const marker = path.join(root, 'late-marker');
    const started = path.join(root, 'started-marker');
    const source = `import { test } from 'node:test';
      import fs from 'node:fs';
      test('slow', async () => {
        fs.writeFileSync(${JSON.stringify(started)}, 'started');
        await new Promise(resolve => setTimeout(resolve, 5500));
        fs.writeFileSync(${JSON.stringify(marker)}, 'late');
      });`;
    fs.mkdirSync(path.join(root, 'testing', 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(root, 'testing', 'scripts', 'example.mjs'), source);
    const testCase: TestCase = {
      id: 'TC-TIMEOUT', title: 'Timeout', folder: 'Test', kind: 'javascript',
      tier: 'algorithmic', priority: 'medium', status: 'active', scriptFile: 'example.mjs',
      timeoutMs: 3000, createdAt: '', updatedAt: '',
    };
    const run = await runJavaScriptCase(root, testCase, source);
    expect(run.status).toBe('error');
    expect(run.failureCategory).toBe('timeout');
    expect(fs.existsSync(started)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 3500));
    expect(fs.existsSync(marker)).toBe(false);
  }, 20_000);
});
