import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { atomicWriteExactText, atomicWriteText } from '../atomicWriteText.js';
import { readScript, scriptPath } from './scriptFiles.js';
import { isTestCompleteImportedScriptName } from './scriptName.js';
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
  const createdFiles: string[] = [];
  const cleanup = (): string[] => {
    const errors: string[] = [];
    for (const created of createdFiles) {
      try {
        fs.unlinkSync(created);
      } catch (error) {
        errors.push(`${created}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return errors;
  };
  try {
    if (!testCase.scriptFile) return result('error', 'No library script is configured.');
    if (isTestCompleteImportedScriptName(testCase.scriptFile)) {
      return result('error', 'Imported TestComplete scripts cannot run as Node tests; use the restricted TestComplete mock runner.');
    }
    if (testCase.scriptTestName !== undefined && (typeof testCase.scriptTestName !== 'string' ||
        !testCase.scriptTestName.trim() || testCase.scriptTestName.length > 200)) {
      return result('error', 'The test name filter is invalid.');
    }
    if (testCase.scriptExportName !== undefined && (typeof testCase.scriptExportName !== 'string' ||
        !testCase.scriptExportName.trim() || testCase.scriptExportName.length > 200)) {
      return result('error', 'The exported function name is invalid.');
    }
    if (testCase.scriptExportName && testCase.scriptTestName) {
      return result('error', 'Select either a test name or an exported function, not both.');
    }
    if (testCase.timeoutMs !== undefined && (!Number.isFinite(testCase.timeoutMs) ||
        testCase.timeoutMs <= 0 || testCase.timeoutMs > 2_147_483_647)) {
      return result('error', 'The test timeout is invalid.');
    }
    if (readScript(root, testCase.scriptFile) !== reviewedSource) {
      return result('error', 'The script changed after review. No script was run.');
    }
    const isTypeScript = testCase.scriptFile.toLowerCase().endsWith('.ts');
    let executable = reviewedSource;
    if (isTypeScript) {
      const compiled = ts.transpileModule(reviewedSource, {
        fileName: testCase.scriptFile,
        reportDiagnostics: true,
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, isolatedModules: true },
      });
      const errors = compiled.diagnostics?.filter((item) => item.category === ts.DiagnosticCategory.Error) ?? [];
      if (errors.length) {
        return result('error', `TypeScript syntax error: ${errors.map((item) => ts.flattenDiagnosticMessageText(item.messageText, '\n')).join('; ')}`);
      }
      executable = compiled.outputText;
    }
    const original = scriptPath(root, testCase.scriptFile);
    file = path.join(path.dirname(original), `.atf-reviewed-${crypto.randomUUID()}${isTypeScript ? '.mjs' : path.extname(original)}`);
    atomicWriteExactText(file, executable, true);
    createdFiles.push(file);
    if (testCase.scriptExportName) {
      const wrapper = path.join(path.dirname(original), `.atf-routine-${crypto.randomUUID()}.mjs`);
      const source = `import { test } from 'node:test';
test('selected exported function', async () => {
  const module = await import(${JSON.stringify(pathToFileURL(file).href)});
  const fn = module[${JSON.stringify(testCase.scriptExportName)}];
  if (typeof fn !== 'function') throw new Error('Selected export is not a function.');
  if (await fn() === false) throw new Error('Selected export returned false.');
});
`;
      atomicWriteExactText(wrapper, source, true);
      createdFiles.push(wrapper);
      file = wrapper;
    }
  } catch (error) {
    const errors = cleanup();
    return result('error', `Cannot prepare script: ${error instanceof Error ? error.message : String(error)}${errors.length ? `; cleanup failed: ${errors.join('; ')}` : ''}`);
  }

  return new Promise((resolve) => {
    const filter = testCase.scriptTestName;
    const args = ['--test', '--test-reporter=tap'];
    if (filter) args.push('--test-name-pattern', `^${filter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
    args.push(file);
    let child: ChildProcess;
    try {
      child = spawn(process.execPath, args, {
        cwd: path.dirname(file),
        env: { ...process.env, ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) },
        shell: false,
        windowsHide: true,
        detached: process.platform !== 'win32',
      });
    } catch (error) {
      const errors = cleanup();
      resolve(result('error', `Could not launch test process: ${String(error)}${errors.length ? `; cleanup failed: ${errors.join('; ')}` : ''}`));
      return;
    }
    let stdout = '';
    let stderr = '';
    let overflow = false;
    let timedOut = false;
    let spawnError = '';
    let stopping = false;
    let stopComplete = false;
    let terminationError = '';
    let closed: { code: number | null; signal: NodeJS.Signals | null } | undefined;
    let hardTimer: NodeJS.Timeout | undefined;
    let escalationTimer: NodeJS.Timeout | undefined;
    let finished = false;
    const timeoutMs = testCase.timeoutMs ?? 120_000;
    const timer = setTimeout(() => { timedOut = true; stopTree(); }, timeoutMs);
    const finish = (output: TestCaseResult) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (hardTimer) clearTimeout(hardTimer);
      if (escalationTimer) clearTimeout(escalationTimer);
      const errors = cleanup();
      if (errors.length) {
        output.status = 'error';
        output.failureCategory = 'infra_failure';
        output.errorMessage = `Could not remove temporary script files: ${errors.join('; ')}`;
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
    const stopped = () => {
      if (!closed || !stopComplete) return;
      const reason = spawnError || (timedOut ? `Timed out after ${timeoutMs}ms.` : 'Test output exceeded the limit.');
      const output = result('error', `${reason}${terminationError ? ` Process cleanup: ${terminationError}` : ''}`, stdout, stderr);
      if (timedOut && !terminationError) output.failureCategory = 'timeout';
      finish(output);
    };
    function stopTree() {
      if (stopping) return;
      stopping = true;
      hardTimer = setTimeout(() => {
        child.stdout?.destroy();
        child.stderr?.destroy();
        child.unref();
        finish(result('error', 'Process-tree termination did not complete within 5 seconds.', stdout, stderr));
      }, 5000);
      if (!child.pid) {
        terminationError = 'Process ID unavailable.';
        stopComplete = true;
        stopped();
      } else if (process.platform === 'win32') {
        const taskkill = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe');
        const killer = spawn(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        killer.unref();
        killer.on('error', (error) => { terminationError = error.message; child.kill(); });
        killer.on('close', (code) => {
          if (code !== 0) {
            terminationError = `taskkill exited ${String(code)}.`;
            if (!closed) child.kill();
          }
          stopComplete = true;
          stopped();
        });
      } else {
        const pid = child.pid;
        const signalGroup = (signal: NodeJS.Signals) => {
          try {
            process.kill(-pid, signal);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ESRCH') terminationError = String(error);
          }
        };
        signalGroup('SIGTERM');
        escalationTimer = setTimeout(() => {
          signalGroup('SIGKILL');
          stopComplete = true;
          stopped();
        }, 500);
      }
    }
    const append = (current: string, chunk: Buffer): string => {
      const next = current + chunk.toString('utf8');
      if (next.length > OUTPUT_LIMIT) {
        overflow = true;
        stopTree();
        return next.slice(0, OUTPUT_LIMIT);
      }
      return next;
    };
    child.stdout?.on('data', (chunk: Buffer) => { stdout = append(stdout, chunk); });
    child.stderr?.on('data', (chunk: Buffer) => { stderr = append(stderr, chunk); });
    child.on('error', (error) => { spawnError = error.message; });
    child.on('close', (code, signal) => {
      closed = { code, signal };
      if (stopping) { stopped(); return; }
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
      } else if (testCase.scriptExportName && tests !== 1) {
        finish(result('error', 'The exported function registered additional tests; the selection was not isolated.', stdout, stderr));
      } else if (code !== 0 || passed !== tests) {
        finish(result('error', 'The test process or test counts were inconsistent.', stdout, stderr));
      } else {
        finish(result('passed', `${passed} test(s) passed.`, stdout, stderr));
      }
    });
    try {
      onChild?.(child);
    } catch (error) {
      spawnError = `Could not register test process: ${String(error)}`;
      stopTree();
    }
  });
}
