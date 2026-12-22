import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runJavaScriptCase } from './javascriptRunner.js';
import type { TestCase } from './types.js';

const roots: string[] = [];
function fixture(source: string, name = 'example.mjs'): { root: string; testCase: TestCase } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-js-run-'));
  roots.push(root);
  fs.mkdirSync(path.join(root, 'testing', 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(root, 'testing', 'scripts', name), source);
  return {
    root,
    testCase: {
      id: 'TC-TEST', title: 'Synthetic test', folder: 'Test', kind: 'javascript',
      tier: 'algorithmic', priority: 'medium', status: 'active', scriptFile: name,
      createdAt: '', updatedAt: '',
    },
  };
}
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('JavaScript node:test runner', () => {
  it('refuses imported TestComplete scripts before spawning a process', async () => {
    const source = 'throw new Error("must not execute")';
    const { root, testCase } = fixture(source, 'TC-1234abcd-Main.js');
    let spawned = false;
    const run = await runJavaScriptCase(root, testCase, source, () => { spawned = true; });
    expect(run.status).toBe('error');
    expect(run.errorMessage).toContain('cannot run as Node tests');
    expect(spawned).toBe(false);
    expect(fs.readdirSync(path.join(root, 'testing', 'scripts'))).toEqual(['TC-1234abcd-Main.js']);
  });

  it('runs real tests and captures output', async () => {
    const source = `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('works', () => { console.log('captured'); assert.equal(2, 2); });`;
    const { root, testCase } = fixture(source);
    const run = await runJavaScriptCase(root, testCase, source);
    expect(run.status).toBe('passed');
    expect(run.stdout).toContain('captured');
    expect(run.summary).toContain('1 test(s) passed');
  });

  it('runs a reviewed TypeScript test as an isolated ES module', async () => {
    const source = `import { test } from 'node:test';
      import assert from 'node:assert/strict';
      const value: number = 42;
      test('typed', () => assert.equal(value, 42));`;
    const { root, testCase } = fixture(source, 'example.ts');
    const run = await runJavaScriptCase(root, testCase, source);
    expect(run.status).toBe('passed');
    expect(run.summary).toContain('1 test(s) passed');
    expect(fs.readdirSync(path.join(root, 'testing', 'scripts'))).toEqual(['example.ts']);
  });

  it('does not execute TypeScript with syntax errors or changed source', async () => {
    const source = `import { test } from 'node:test'; test('invalid', () => { const x: = 1; });`;
    const { root, testCase } = fixture(source, 'invalid.ts');
    let spawned = false;
    const invalid = await runJavaScriptCase(root, testCase, source, () => { spawned = true; });
    expect(invalid.status).toBe('error');
    expect(invalid.errorMessage).toContain('TypeScript syntax error');
    const changed = await runJavaScriptCase(root, testCase, 'different');
    expect(changed.errorMessage).toContain('changed after review');
    expect(spawned).toBe(false);
    expect(fs.readdirSync(path.join(root, 'testing', 'scripts'))).toEqual(['invalid.ts']);
  });

  it('runs only the selected exported TypeScript function', async () => {
    const source = `export async function selected(): Promise<void> { console.log('selected routine'); }
      export function other(): void { throw new Error('must not run'); }`;
    const { root, testCase } = fixture(source, 'routine.ts');
    const run = await runJavaScriptCase(root, { ...testCase, scriptExportName: 'selected' }, source);
    expect(run.status).toBe('passed');
    expect(run.stdout).toContain('selected routine');
    expect(run.stdout).not.toContain('must not run');
    expect(fs.readdirSync(path.join(root, 'testing', 'scripts'))).toEqual(['routine.ts']);
  });

  it.each([
    ['missing', 'failed'],
    ['fails', 'failed'],
    ['returnsFalse', 'failed'],
  ] as const)('does not pass the exported function %s', async (name, status) => {
    const source = `export function fails() { throw new Error('failure'); }
      export async function returnsFalse() { return false; }`;
    const { root, testCase } = fixture(source);
    const run = await runJavaScriptCase(root, { ...testCase, scriptExportName: name }, source);
    expect(run.status).toBe(status);
    expect(fs.readdirSync(path.join(root, 'testing', 'scripts'))).toEqual(['example.mjs']);
  });

  it('rejects combining an exported function with a test-name filter', async () => {
    const source = 'export function chosen() {}';
    const { root, testCase } = fixture(source);
    const run = await runJavaScriptCase(root, { ...testCase, scriptExportName: 'chosen', scriptTestName: 'test' }, source);
    expect(run.status).toBe('error');
    expect(fs.readdirSync(path.join(root, 'testing', 'scripts'))).toEqual(['example.mjs']);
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

  it('terminates the test process and its descendants after a timeout', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-js-timeout-'));
    roots.push(root);
    const marker = path.join(root, 'late-marker');
    const started = path.join(root, 'started-marker');
    const descendant = `if (process.platform !== 'win32') process.on('SIGTERM', () => {});
      setTimeout(() => require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'late'), 5500);`;
    const source = `import { test } from 'node:test';
      import fs from 'node:fs';
      import { spawn } from 'node:child_process';
      if (process.platform !== 'win32') process.on('SIGTERM', () => {});
      test('slow', async () => {
        spawn(process.execPath, ['-e', ${JSON.stringify(descendant)}], { stdio: 'ignore' });
        fs.writeFileSync(${JSON.stringify(started)}, 'started');
        await new Promise(resolve => setTimeout(resolve, 10000));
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
