import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteExactText, atomicWriteText } from '../atomicWriteText.js';
import { readScript, scriptPath } from './scriptFiles.js';
import type { TestCase, TestCaseResult } from './types.js';

const OUTPUT_LIMIT = 1024 * 1024;

/** Run one explicitly reviewed node:test module without invoking a shell. */
export async function runJavaScriptCase(
  root: string,
  testCase: TestCase,
  reviewedSource: string,
  onChild?: (child: ChildProcess) => void,
  runId?: string,
): Promise<TestCaseResult> {
  const startedAt = new Date().toISOString();
  const started = Date.now();
  const result = (status: TestCaseResult['status'], message: string, stdout = '', stderr = ''): TestCaseResult => ({
    caseId: testCase.id, caseTitle: testCase.title, kind: testCase.kind, tier: testCase.tier,
    status, startedAt, endedAt: new Date().toISOString(), durationMs: Date.now() - started,
    ...(status === 'failed' ? { failureCategory: 'product_failure' as const } : {}),
    ...(status === 'error' ? { failureCategory: 'infra_failure' as const } : {}),
    summary: message, ...(status !== 'passed' ? { errorMessage: message } : {}),
    stdout, stderr, assertions: [], artifacts: [],
  });
  let file: string;
  try {
    if (!testCase.scriptFile) return result('error', 'No library script is configured.');
    if (testCase.scriptTestName !== undefined && (typeof testCase.scriptTestName !== 'string' ||
        !testCase.scriptTestName.trim() || testCase.scriptTestName.length > 200)) {
      return result('error', 'The test name filter is invalid.');
    }
    if (testCase.timeoutMs !== undefined && (!Number.isFinite(testCase.timeoutMs) ||
        testCase.timeoutMs <= 0 || testCase.timeoutMs > 2_147_483_647)) {
      return result('error', 'The test timeout is invalid.');
    }
    if (testCase.scriptFile.toLowerCase().endsWith('.ts')) {
      return result('error', 'Direct TypeScript execution is not supported by this runner.');
    }
    if (readScript(root, testCase.scriptFile) !== reviewedSource) {
      return result('error', 'The script changed after review. No script was run.');
    }
    const original = scriptPath(root, testCase.scriptFile);
    file = path.join(path.dirname(original), `.atf-reviewed-${crypto.randomUUID()}${path.extname(original)}`);
    atomicWriteExactText(file, reviewedSource, true);
  } catch (error) {
    return result('error', `Cannot read script: ${error instanceof Error ? error.message : String(error)}`);
  }

  return new Promise((resolve) => {
    const filter = testCase.scriptTestName;
    const args = ['--test', '--test-reporter=tap'];
    if (filter) args.push('--test-name-pattern', `^${filter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
    args.push(file);
    const child = spawn(process.execPath, args, {
      cwd: path.dirname(file),
      env: { ...process.env, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) },
      shell: false,
      windowsHide: true,
    });
    onChild?.(child);
    let stdout = '';
    let stderr = '';
    let overflow = false;
    let timedOut = false;
    let spawnError = '';
    const timeoutMs = testCase.timeoutMs ?? 120_000;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    const append = (current: string, chunk: Buffer): string => {
      const next = current + chunk.toString('utf8');
      if (next.length > OUTPUT_LIMIT) {
        overflow = true;
        child.kill();
        return next.slice(0, OUTPUT_LIMIT);
      }
      return next;
    };
    child.stdout?.on('data', (chunk: Buffer) => { stdout = append(stdout, chunk); });
    child.stderr?.on('data', (chunk: Buffer) => { stderr = append(stderr, chunk); });
    child.on('error', (error) => { spawnError = error.message; });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const finish = (output: TestCaseResult) => {
        try {
          fs.unlinkSync(file);
        } catch (error) {
          output.status = 'error';
          output.failureCategory = 'infra_failure';
          output.errorMessage = `Could not remove the reviewed script copy: ${error instanceof Error ? error.message : String(error)}`;
        }
        if (runId && (stdout || stderr)) {
          try {
            if (!/^RUN-[A-Z0-9-]+$/.test(runId)) throw new Error('Invalid run ID.');
            const prefix = `testing/runs/${runId}/artifacts/javascript-${crypto.randomUUID()}`;
            for (const [label, content] of [['stdout', stdout], ['stderr', stderr]] as const) {
              if (!content) continue;
              const relativePath = `${prefix}-${label}.log`;
              atomicWriteText(path.join(root, ...relativePath.split('/')), content);
              output.artifacts.push({ kind: 'log', label: `JavaScript ${label}`, relativePath });
            }
          } catch (error) {
            output.status = 'error';
            output.failureCategory = 'infra_failure';
            output.errorMessage = `Could not persist JavaScript logs: ${error instanceof Error ? error.message : String(error)}`;
          }
        }
        resolve(output);
      };
      if (spawnError || timedOut || overflow || signal) {
        const output = result('error', spawnError || (timedOut ? `Timed out after ${timeoutMs}ms.` : overflow ? 'Test output exceeded the limit.' : `Test process stopped (${signal}).`), stdout, stderr);
        if (timedOut) output.failureCategory = 'timeout';
        finish(output);
        return;
      }
      const count = (key: string) => {
        const matches = [...stdout.matchAll(new RegExp(`^# ${key} (\\d+)\\s*$`, 'gm'))];
        return matches.length === 1 ? Number(matches[0]![1]) : null;
      };
      const tests = count('tests');
      const passed = count('pass');
      const failed = count('fail');
      const skipped = count('skipped');
      const cancelled = count('cancelled');
      const todo = count('todo');
      const fileSubtest = `# Subtest: ${file.replace(/\\/g, '\\\\')}`;
      if (!stdout.startsWith('TAP version 13') || tests === null || passed === null || failed === null ||
          skipped === null || cancelled === null || todo === null || tests === 0 ||
          (tests === 1 && stdout.split(/\r?\n/).includes(fileSubtest))) {
        finish(result('error', 'The test runner did not report a complete test execution.', stdout, stderr));
      } else if (skipped || cancelled || todo) {
        finish(result('error', `Incomplete: ${skipped} skipped, ${cancelled} cancelled, ${todo} todo.`, stdout, stderr));
      } else if (failed > 0) {
        finish(result('failed', `${failed} test(s) failed.`, stdout, stderr));
      } else if (code !== 0 || passed !== tests) {
        finish(result('error', 'The test process or test counts were inconsistent.', stdout, stderr));
      } else {
        finish(result('passed', `${passed} test(s) passed.`, stdout, stderr));
      }
    });
  });
}
