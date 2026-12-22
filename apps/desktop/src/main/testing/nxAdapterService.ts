/**
 * Main-process & CLI execution service for ENDUROCADD NX tests.
 * Supports both:
 *  - Mode B (scr_batch): IntelliCAD native .scr CLI batch with run-specific completion manifest & dirty-session quarantine
 *  - Mode A (http_rpc): Local loopback HTTP JSON-RPC bridge
 * Evaluates the shared AssertionPack (domain rules + canonicalised golden checkpoints) identically across modes.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildRerunCommand,
  classifyNxProcessFailure,
  containedPath,
  flippedAssertionLabels,
  cleanupDisposableWorkspace,
  evaluateAssertionPack,
  executeNxHttpRpc,
  generateNxScrScript,
  makeTestingId,
  nxBomEvidenceError,
  nxBomGoldenError,
  nxVerificationPlanError,
  validateImportedNxScript,
  prepareDisposableWorkspace,
  preserveFailureArtifacts,
  quarantineDirtyWorkspace,
  validateCompletionManifest,
  type FailureCategory,
  type StructuredModelSnapshot,
  type TestAssertionResult,
  type TestCase,
  type TestCaseResult,
  type TestTarget,
} from '@mmg/domain/testing';

async function executeNxAdapterCase(
  libraryRoot: string,
  runId: string,
  tc: TestCase,
  target: TestTarget | undefined,
): Promise<TestCaseResult> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const attemptId = makeTestingId('ATT');
  const rerunCommand = buildRerunCommand(libraryRoot, { caseId: tc.id });
  const spec = tc.nxSpec;

  if (!spec) {
    return {
      caseId: tc.id,
      caseTitle: tc.title,
      kind: tc.kind,
      tier: tc.tier,
      status: 'error',
      failureCategory: 'fixture_error',
      attemptId,
      rerunCommand,
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: 'nx_adapter test case is missing nxSpec configuration.',
      assertions: [],
      artifacts: [],
    };
  }

  if (spec.importedScript !== undefined) {
    try {
      validateImportedNxScript(spec);
    } catch (error) {
      return {
        caseId: tc.id, caseTitle: tc.title, kind: tc.kind, tier: tc.tier,
        status: 'error', failureCategory: 'fixture_error', attemptId, rerunCommand, startedAt,
        endedAt: new Date().toISOString(), durationMs: Date.now() - t0,
        errorMessage: error instanceof Error ? error.message : String(error), assertions: [], artifacts: [],
      };
    }
  }

  const verificationError = nxVerificationPlanError(tc) ?? nxBomGoldenError(tc, libraryRoot);
  if (verificationError) {
    return {
      caseId: tc.id, caseTitle: tc.title, kind: tc.kind, tier: tc.tier,
      status: 'error', failureCategory: 'fixture_error', attemptId, rerunCommand, startedAt,
      endedAt: new Date().toISOString(), durationMs: Date.now() - t0,
      errorMessage: verificationError, assertions: [], artifacts: [],
    };
  }

  const fixtureSpec = tc.fixtureSpec ?? {
    seedFiles: [spec.drawingFile],
    quarantineOnTimeout: true,
  };
  const prep = prepareDisposableWorkspace(libraryRoot, runId, tc.id, attemptId, fixtureSpec);
  if (!prep.ok) {
    return {
      caseId: tc.id,
      caseTitle: tc.title,
      kind: tc.kind,
      tier: tc.tier,
      status: 'error',
      failureCategory: 'fixture_error',
      attemptId,
      rerunCommand,
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: prep.error,
      assertions: [],
      artifacts: [],
    };
  }

  const workspace = prep.workspace;
  const modelDumpFile = spec.modelDumpFile ?? 'model-dump.json';
  const manifestFile = `completion-${attemptId}.json`;

  try {
    let model: StructuredModelSnapshot | undefined;
    let stdout = '';
    let stderr = '';

    if (spec.mode === 'http_rpc') {
      const rpcUrl = spec.rpcUrl || target?.baseUrl;
      if (!rpcUrl) {
        cleanupDisposableWorkspace(workspace);
        return {
          caseId: tc.id,
          caseTitle: tc.title,
          kind: tc.kind,
          tier: tc.tier,
          status: 'error',
          failureCategory: 'infra_failure',
          attemptId,
          rerunCommand,
          startedAt,
          endedAt: new Date().toISOString(),
          durationMs: Date.now() - t0,
          errorMessage: 'NX HTTP JSON-RPC mode requires nxSpec.rpcUrl or target.baseUrl.',
          assertions: [],
          artifacts: [],
        };
      }
      const rpcRes = await executeNxHttpRpc(rpcUrl, spec, {
        runId,
        caseId: tc.id,
        attemptId,
        workDir: workspace.workDir,
      });
      if (!rpcRes.ok) {
        const quarantined =
          rpcRes.category === 'timeout' && fixtureSpec.quarantineOnTimeout !== false
            ? quarantineDirtyWorkspace(workspace, libraryRoot, rpcRes.error)
            : undefined;
        const artifacts = quarantined ? [] : preserveFailureArtifacts(workspace, libraryRoot);
        if (!quarantined) cleanupDisposableWorkspace(workspace);
        return {
          caseId: tc.id,
          caseTitle: tc.title,
          kind: tc.kind,
          tier: tc.tier,
          status: 'error',
          failureCategory: rpcRes.category,
          attemptId,
          rerunCommand,
          quarantinedWorkspacePath: quarantined?.relativePath,
          startedAt,
          endedAt: new Date().toISOString(),
          durationMs: Date.now() - t0,
          errorMessage: rpcRes.error,
          assertions: [],
          artifacts,
        };
      }
      model = rpcRes.model;
    } else {
      // Mode B: IntelliCAD / ENDUROCADD NX native .scr batch
      const exe = spec.executablePath || target?.executablePath;
      if (!exe) {
        cleanupDisposableWorkspace(workspace);
        return {
          caseId: tc.id,
          caseTitle: tc.title,
          kind: tc.kind,
          tier: tc.tier,
          status: 'error',
          failureCategory: 'infra_failure',
          attemptId,
          rerunCommand,
          startedAt,
          endedAt: new Date().toISOString(),
          durationMs: Date.now() - t0,
          errorMessage: 'NX .scr batch mode requires nxSpec.executablePath or target.executablePath.',
          assertions: [],
          artifacts: [],
        };
      }
      const scrContent = generateNxScrScript(spec, {
        runId,
        caseId: tc.id,
        attemptId,
        workDir: workspace.workDir,
        manifestFile,
        modelDumpFile,
      });
      const scrPath = path.join(workspace.workDir, `run-${attemptId}.scr`);
      fs.writeFileSync(scrPath, scrContent, 'utf8');

      const timeoutMs = spec.timeoutMs ?? tc.timeoutMs ?? 120_000;
      const drawingPath = path.join(workspace.workDir, spec.drawingFile);
      const execOutcome = await new Promise<{ exitCode: number | null; timedOut: boolean; spawnError?: string }>(
        (resolve) => {
          let timedOut = false;
          const child = spawn(exe, [drawingPath, '/b', scrPath], {
            cwd: workspace.workDir,
            env: {
              ...process.env,
              ...(target?.env ?? {}),
              ATF_RUN_ID: runId,
              ATF_CASE_ID: tc.id,
              ATF_ATTEMPT_ID: attemptId,
              ATF_MANIFEST_PATH: path.join(workspace.workDir, manifestFile),
              ATF_MODEL_DUMP_PATH: path.join(workspace.workDir, modelDumpFile),
            },
          });
          const timer = setTimeout(() => {
            timedOut = true;
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
          }, timeoutMs);
          child.stdout?.on('data', (d: Buffer) => {
            stdout += d.toString('utf8');
          });
          child.stderr?.on('data', (d: Buffer) => {
            stderr += d.toString('utf8');
          });
          child.on('error', (err) => {
            clearTimeout(timer);
            resolve({ exitCode: null, timedOut, spawnError: err.message });
          });
          child.on('close', (code) => {
            clearTimeout(timer);
            resolve({ exitCode: code, timedOut });
          });
        },
      );

      if (execOutcome.spawnError || execOutcome.timedOut || execOutcome.exitCode !== 0) {
        const category: FailureCategory = execOutcome.spawnError
          ? 'infra_failure'
          : classifyNxProcessFailure(execOutcome.exitCode, stdout, stderr, execOutcome.timedOut);
        const reason = execOutcome.spawnError
          ? `Failed to launch NX executable: ${execOutcome.spawnError}`
          : execOutcome.timedOut
            ? `NX .scr execution timed out after ${timeoutMs}ms; session & working copy quarantined.`
            : `NX process exited with code ${execOutcome.exitCode ?? -1}`;
        const quarantined =
          execOutcome.timedOut && fixtureSpec.quarantineOnTimeout !== false
            ? quarantineDirtyWorkspace(workspace, libraryRoot, reason)
            : undefined;
        const artifacts = quarantined ? [] : preserveFailureArtifacts(workspace, libraryRoot);
        if (!quarantined) cleanupDisposableWorkspace(workspace);
        return {
          caseId: tc.id,
          caseTitle: tc.title,
          kind: tc.kind,
          tier: tc.tier,
          status: 'error',
          failureCategory: category,
          attemptId,
          rerunCommand,
          quarantinedWorkspacePath: quarantined?.relativePath,
          startedAt,
          endedAt: new Date().toISOString(),
          durationMs: Date.now() - t0,
          stdout: stdout.slice(0, 16_000),
          stderr: stderr.slice(0, 16_000),
          errorMessage: reason,
          assertions: [],
          artifacts,
        };
      }

      const manifestCheck = validateCompletionManifest(containedPath(workspace.workDir, manifestFile), {
        runId,
        caseId: tc.id,
        attemptId,
      });
      if (!manifestCheck.ok) {
        const artifacts = preserveFailureArtifacts(workspace, libraryRoot);
        cleanupDisposableWorkspace(workspace);
        return {
          caseId: tc.id,
          caseTitle: tc.title,
          kind: tc.kind,
          tier: tc.tier,
          status: 'error',
          failureCategory: manifestCheck.category,
          attemptId,
          rerunCommand,
          startedAt,
          endedAt: new Date().toISOString(),
          durationMs: Date.now() - t0,
          stdout: stdout.slice(0, 16_000),
          stderr: stderr.slice(0, 16_000),
          errorMessage: manifestCheck.error,
          assertions: [],
          artifacts,
        };
      }

      const dumpPath = containedPath(workspace.workDir, modelDumpFile);
      if (fs.existsSync(dumpPath)) {
        model = JSON.parse(fs.readFileSync(dumpPath, 'utf8')) as StructuredModelSnapshot;
      }
    }

    const bomError = nxBomEvidenceError(tc, workspace.workDir);
    if (bomError) {
      const artifacts = preserveFailureArtifacts(workspace, libraryRoot, fixtureSpec.captureOutputs ?? []);
      cleanupDisposableWorkspace(workspace);
      return {
        caseId: tc.id, caseTitle: tc.title, kind: tc.kind, tier: tc.tier,
        status: 'error', failureCategory: 'infra_failure', attemptId, rerunCommand, startedAt,
        endedAt: new Date().toISOString(), durationMs: Date.now() - t0,
        errorMessage: bomError, assertions: [], artifacts,
      };
    }

    const assertions: TestAssertionResult[] = tc.assertionPack
      ? evaluateAssertionPack(tc.assertionPack, {
          model,
          libraryRoot,
          workDir: workspace.workDir,
        })
      : [];

    const passed = assertions.length > 0 && assertions.every((a) => a.passed);
    const artifacts = passed ? [] : preserveFailureArtifacts(workspace, libraryRoot, fixtureSpec.captureOutputs ?? []);
    cleanupDisposableWorkspace(workspace);

    return {
      caseId: tc.id,
      caseTitle: tc.title,
      kind: tc.kind,
      tier: tc.tier,
      status: passed ? 'passed' : assertions.length ? 'failed' : 'error',
      failureCategory: passed ? undefined : assertions.length ? 'product_failure' : 'fixture_error',
      attemptId,
      rerunCommand,
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      stdout: stdout ? stdout.slice(0, 16_000) : undefined,
      stderr: stderr ? stderr.slice(0, 16_000) : undefined,
      summary: passed
        ? `NX (${spec.mode}) passed ${assertions.length} assertion(s)`
        : assertions
            .filter((a) => !a.passed)
            .map((a) => `${a.label}: expected ${a.expected ?? '?'}, got ${a.actual ?? '?'}`)
            .join('; '),
      errorMessage: assertions.length === 0 ? 'NX execution produced no usable assertions.' : passed
        ? undefined
        : assertions
            .filter((a) => !a.passed)
            .map((a) => `${a.label} (expected ${a.expected ?? '?'}, got ${a.actual ?? '?'})`)
            .join('; '),
      assertions,
      artifacts,
      modelSnapshot: model,
    };
  } catch (err) {
    const errors = [err instanceof Error ? err.message : String(err)];
    let artifacts: TestCaseResult['artifacts'] = [];
    try {
      artifacts = preserveFailureArtifacts(workspace, libraryRoot);
    } catch (error) {
      errors.push(`Artifact preservation failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    try {
      cleanupDisposableWorkspace(workspace);
    } catch (error) {
      errors.push(`Workspace cleanup failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    return {
      caseId: tc.id,
      caseTitle: tc.title,
      kind: tc.kind,
      tier: tc.tier,
      status: 'error',
      failureCategory: 'infra_failure',
      attemptId,
      rerunCommand,
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: errors.join('; '),
      assertions: [],
      artifacts,
    };
  }
}

function withRetryLabel(result: TestCaseResult): TestCaseResult {
  return {
    ...result,
    summary: `retry 1 of 1. ${result.summary ?? ''}`.trim(),
    errorMessage: result.errorMessage ? `retry 1 of 1. ${result.errorMessage}` : result.errorMessage,
  };
}

/** One retry after a hung command, then an optional second executable. */
export async function runNxAdapterCase(
  libraryRoot: string,
  runId: string,
  tc: TestCase,
  target: TestTarget | undefined,
): Promise<TestCaseResult> {
  let result = await executeNxAdapterCase(libraryRoot, runId, tc, target);
  if (result.failureCategory === 'timeout') {
    const second = await executeNxAdapterCase(libraryRoot, runId, tc, target);
    result = withRetryLabel(second);
    if (result.failureCategory === 'timeout') return result;
  }
  const alternate = target?.alternateExecutablePath?.trim();
  if (!target || !alternate || !tc.nxSpec || alternate === (tc.nxSpec.executablePath || target.executablePath)) return result;
  const altTarget: TestTarget = { ...target, executablePath: alternate, alternateExecutablePath: undefined };
  const altCase: TestCase = {
    ...tc,
    nxSpec: { ...tc.nxSpec, executablePath: alternate },
  };
  const compared = await runNxAdapterCase(libraryRoot, runId, altCase, altTarget);
  const flipped = flippedAssertionLabels(result.assertions, compared.assertions);
  return {
    ...result,
    summary: `${result.summary ?? ''} Two builds. Flipped assertions: ${flipped.length ? flipped.join(', ') : 'none'}.`.trim(),
  };
}
