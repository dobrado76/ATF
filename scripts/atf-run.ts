/**
 * Headless CI runner for ATF deterministic tests (100% model-free per-push CI).
 * Usage:
 *   node --import tsx scripts/atf-run.ts --library <path> [--suite <suiteId> | --case <caseId> | --flow <flowId> [--row <index>]] [--tag <tag>] [--junit <report.xml>] [--markdown <report.md>]
 *   Pass --approve-library-scripts to consent to JavaScript case execution.
 *   Options accept --flag value or --flag=value. Unknown options and missing, empty, or option-like values exit 2.
 * Exit codes:
 *   0 = all selected required validation passed
 *   1 = product_failure (deterministic assertion or golden diff failed)
 *   2 = incomplete validation / infra / fixture / licence / timeout / config error
 */
import { spawn } from 'node:child_process';
import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { readScript } from '../packages/domain/src/testing/scriptFiles.ts';
import { runJavaScriptCase } from '../packages/domain/src/testing/javascriptRunner.ts';
import {
  aggregateNodeStatuses,
  buildFlowRowRerunCommand,
  buildRerunCommand,
  classifyNxProcessFailure,
  containedPath,
  cleanupDisposableWorkspace,
  computeRunDiffFromLastPass,
  applyDataRowToNxCase,
  expandDataRows,
  stampCaseIdentity,
  evaluateAssertionPack,
  evaluateJsonAssertions,
  executeNxHttpRpc,
  generateNxScrScript,
  getTestCase,
  getTestFlow,
  getTestSuite,
  getTestTarget,
  getRunVerdict,
  nxCaseFromFlowNode,
  listTestCases,
  listTestRuns,
  makeTestingId,
  nxBomEvidenceError,
  nxBomGoldenError,
  nxVerificationPlanError,
  prepareDisposableWorkspace,
  preserveFailureArtifacts,
  quarantineDirtyWorkspace,
  saveTestRun,
  summarizeResults,
  toJUnitXml,
  toMarkdownReport,
  writeReleaseNote,
  validateCompletionManifest,
  validateImportedNxScript,
  type FailureCategory,
  type StructuredModelSnapshot,
  type TestAssertionResult,
  type TestCase,
  type TestCaseResult,
  type TestRun,
  type TestSuite,
  type TestTarget,
} from '../packages/domain/src/testing/index.ts';

const USAGE =
  'Usage: node --import tsx scripts/atf-run.ts --library <path> [--suite <id> | --case <id> | --flow <id> [--row <index>]] [--tag <tag>] [--junit <file>] [--markdown <file>]\n'
  + 'Use --approve-library-scripts to consent to JavaScript case execution. Options accept "--flag value" or "--flag=value". Unknown options, missing or empty values exit 2.';

/** A rejected invocation or selection: nothing was run, exit 2. */
class CliConfigError extends Error {}

const VALUE_FLAGS = ['library', 'suite', 'case', 'tag', 'flow', 'row', 'junit', 'markdown'] as const;
type ValueFlag = (typeof VALUE_FLAGS)[number];
/** Accepted for compatibility; the runner is always model-free. */
const BOOLEAN_FLAGS = new Set(['deterministic-only', 'approve-library-scripts']);

function parseCliArgs(argv: readonly string[]): Partial<Record<ValueFlag | 'approve-library-scripts', string>> {
  const options: Partial<Record<ValueFlag | 'approve-library-scripts', string>> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (!token.startsWith('--') || token === '--') throw new CliConfigError(`Unexpected argument "${token}". No test was run.`);
    const eq = token.indexOf('=');
    const name = token.slice(2, eq >= 0 ? eq : undefined);
    const flag = `--${name}`;
    if (BOOLEAN_FLAGS.has(name)) {
      if (eq >= 0) throw new CliConfigError(`${flag} does not take a value. No test was run.`);
      if (name === 'approve-library-scripts') options[name] = 'true';
      continue;
    }
    if (!(VALUE_FLAGS as readonly string[]).includes(name)) throw new CliConfigError(`Unknown option ${flag}. No test was run.`);
    let value: string | undefined;
    if (eq >= 0) {
      value = token.slice(eq + 1);
    } else {
      value = argv[i + 1];
      if (value !== undefined && !value.startsWith('--')) i++;
      else value = undefined;
    }
    if (value === undefined) throw new CliConfigError(`${flag} requires a value. No test was run.`);
    if (!value.trim()) throw new CliConfigError(`${flag} requires a non-empty value. No test was run.`);
    if (value.startsWith('--')) throw new CliConfigError(`${flag} requires a value, not the option ${value}. No test was run.`);
    if (options[name as ValueFlag] !== undefined) throw new CliConfigError(`${flag} was given more than once. No test was run.`);
    options[name as ValueFlag] = value;
  }
  return options;
}

let junitPath: string | undefined;
let markdownPath: string | undefined;
let resolvedRoot = '';
let approveLibraryScripts = false;
const runId = makeTestingId('RUN');
/** Set once execution starts so an unexpected failure can still persist the partial run. */
let activeRun: { suiteId?: string; suiteName: string; startedAt: string; t0: number; results: TestCaseResult[] } | undefined;

function writeOutput(file: string, content: string, label: string): void {
  const abs = path.resolve(file);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  console.log(`Wrote ${label} to ${abs}`);
}

function runLevelError(message: string, startedAt: string): TestCaseResult {
  return {
    caseId: 'ATF-RUN',
    caseTitle: 'ATF run setup and execution',
    kind: 'cli',
    tier: 'algorithmic',
    status: 'error',
    failureCategory: 'infra_failure',
    startedAt,
    endedAt: new Date().toISOString(),
    durationMs: 0,
    errorMessage: message,
    assertions: [],
    artifacts: [],
  };
}

/** Exit 2 for any rejected or crashed invocation, keeping whatever evidence can be written. */
function fatal(err: unknown): never {
  const config = err instanceof CliConfigError;
  const message = err instanceof Error ? err.message : String(err);
  console.error(config ? message : `ATF run aborted by an unexpected error: ${message}`);
  if (config) console.error(USAGE);
  try {
    const now = new Date().toISOString();
    const startedAt = activeRun?.startedAt ?? now;
    const results = [...(activeRun?.results ?? []), runLevelError(message, startedAt)];
    const { counts, tierBreakdown } = summarizeResults(results);
    const run: TestRun = {
      id: runId,
      suiteId: activeRun?.suiteId,
      suiteName: activeRun?.suiteName ?? 'Headless CI Run',
      status: 'error',
      buildMetadata: { runnerConfig: 'headless-deterministic-ci' },
      startedAt,
      endedAt: now,
      durationMs: activeRun ? Date.now() - activeRun.t0 : 0,
      counts,
      tierBreakdown,
      estimatedTokens: 0,
      results,
    };
    // A rejected selection runs nothing, so no run is saved; a crash keeps an 'error' run as evidence.
    if (!config && resolvedRoot) {
      saveTestRun(resolvedRoot, run);
      console.error(`Saved error run ${run.id}.`);
    }
    if (junitPath) writeOutput(junitPath, toJUnitXml(run), 'JUnit XML');
  } catch (recordErr) {
    console.error(`Could not record the aborted run: ${recordErr instanceof Error ? recordErr.message : String(recordErr)}`);
  }
  process.exit(2);
}

interface Selection {
  suite?: TestSuite;
  suiteId?: string;
  caseIdArg?: string;
  tagArg?: string;
  flowIdArg?: string;
  rowArg?: string;
  cases: TestCase[];
}

function select(): Selection {
  const options = parseCliArgs(process.argv.slice(2));
  approveLibraryScripts = options['approve-library-scripts'] === 'true';
  junitPath = options.junit;
  markdownPath = options.markdown;
  const libraryRoot = options.library ?? process.env.MMG_LIBRARY_ROOT;
  if (!libraryRoot?.trim()) throw new CliConfigError('--library <path> (or MMG_LIBRARY_ROOT) is required. No test was run.');
  resolvedRoot = path.resolve(libraryRoot);

  const { suite: suiteId, case: caseIdArg, tag: tagArg, flow: flowIdArg, row: rowArg } = options;
  if (suiteId && (caseIdArg || tagArg || flowIdArg)) {
    throw new CliConfigError('Combining --suite with --case, --tag, or --flow is not supported. No test was run.');
  }
  if (flowIdArg && (caseIdArg || tagArg)) {
    throw new CliConfigError('Combining --flow with --case or --tag is not supported. No test was run.');
  }
  if (rowArg !== undefined && !flowIdArg) throw new CliConfigError('--row is only valid with --flow. No test was run.');
  if (rowArg !== undefined && !/^\d+$/.test(rowArg)) throw new CliConfigError(`--row must be a non-negative integer, got "${rowArg}". No test was run.`);
  if (flowIdArg) return { flowIdArg, rowArg, cases: [] };

  const suite = suiteId ? getTestSuite(resolvedRoot, suiteId) : undefined;
  if (suiteId && !suite) throw new CliConfigError(`Suite ${suiteId} not found in ${resolvedRoot}. No test was run.`);
  if (suite?.flowIds?.length) {
    throw new CliConfigError('Suite flow references are not supported by the headless case runner. No test was run.');
  }
  if (suite?.jobs?.length) {
    throw new CliConfigError('Suite job matrices are not supported by the headless case runner. No test was run.');
  }

  let cases: TestCase[] = [];
  if (caseIdArg) {
    const single = getTestCase(resolvedRoot, caseIdArg);
    if (!single) throw new CliConfigError(`Case ${caseIdArg} not found in ${resolvedRoot}. No test was run.`);
    cases = [single];
  } else if (suite) {
    const missing: string[] = [];
    for (const id of suite.caseIds) {
      const testCase = getTestCase(resolvedRoot, id);
      if (testCase) cases.push(testCase);
      else missing.push(id);
    }
    if (missing.length) {
      throw new CliConfigError(`Suite ${suite.id} references missing cases: ${missing.join(', ')}. No test was run.`);
    }
  } else {
    cases = listTestCases(resolvedRoot).filter((c) => c.status === 'active');
  }
  if (tagArg) cases = cases.filter((c) => (c.tags ?? []).includes(tagArg));
  return { suite, suiteId, caseIdArg, tagArg, cases };
}

/** Save, report, and exit with the execution-contract code for a finished run. */
function finishRun(run: TestRun, release: boolean): never {
  saveTestRun(resolvedRoot, run);
  if (release) {
    const note = writeReleaseNote(resolvedRoot, run);
    console.log(`Wrote release note to ${note}`);
  }
  const md = toMarkdownReport(run);
  console.log('\n' + md);
  if (junitPath) writeOutput(junitPath, toJUnitXml(run), 'JUnit XML');
  if (markdownPath) writeOutput(markdownPath, md, 'Markdown report');
  const hasInfraError = run.results.some((r) => r.failureCategory && r.failureCategory !== 'product_failure');
  if (run.status === 'passed') process.exit(0);
  process.exit(run.status === 'error' || hasInfraError ? 2 : 1);
}

function joinUrl(baseUrl: string | undefined, reqPath: string): string {
  const trimmed = reqPath.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `${(baseUrl ?? '').replace(/\/+$/, '')}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
}

async function runNxCaseCli(tc: TestCase, target: TestTarget | undefined): Promise<TestCaseResult> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const attemptId = makeTestingId('ATT');
  const rerunCommand = buildRerunCommand(resolvedRoot, { caseId: tc.id });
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
      durationMs: 0,
      errorMessage: 'nx_adapter case missing nxSpec.',
      assertions: [],
      artifacts: [],
    };
  }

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

  const verificationError = nxVerificationPlanError(tc) ?? nxBomGoldenError(tc, resolvedRoot);
  if (verificationError) {
    return {
      caseId: tc.id, caseTitle: tc.title, kind: tc.kind, tier: tc.tier,
      status: 'error', failureCategory: 'fixture_error', attemptId, rerunCommand, startedAt,
      endedAt: new Date().toISOString(), durationMs: Date.now() - t0,
      errorMessage: verificationError, assertions: [], artifacts: [],
    };
  }

  const fixtureSpec = tc.fixtureSpec ?? { seedFiles: [spec.drawingFile], quarantineOnTimeout: true };
  const prep = prepareDisposableWorkspace(resolvedRoot, runId, tc.id, attemptId, fixtureSpec);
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
        errorMessage: 'Missing rpcUrl or target.baseUrl for NX HTTP RPC.',
        assertions: [],
        artifacts: [],
      };
    }
    const res = await executeNxHttpRpc(rpcUrl, spec, {
      runId,
      caseId: tc.id,
      attemptId,
      workDir: workspace.workDir,
    });
    if (!res.ok) {
      const quarantined =
        res.category === 'timeout' && fixtureSpec.quarantineOnTimeout !== false
          ? quarantineDirtyWorkspace(workspace, resolvedRoot, res.error)
          : undefined;
      const artifacts = quarantined ? [] : preserveFailureArtifacts(workspace, resolvedRoot);
      if (!quarantined) cleanupDisposableWorkspace(workspace);
      return {
        caseId: tc.id,
        caseTitle: tc.title,
        kind: tc.kind,
        tier: tc.tier,
        status: 'error',
        failureCategory: res.category,
        attemptId,
        rerunCommand,
        quarantinedWorkspacePath: quarantined?.relativePath,
        startedAt,
        endedAt: new Date().toISOString(),
        durationMs: Date.now() - t0,
        errorMessage: res.error,
        assertions: [],
        artifacts,
      };
    }
    model = res.model;
  } else {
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
        errorMessage: 'Missing executablePath for NX .scr batch mode.',
        assertions: [],
        artifacts: [],
      };
    }
    const scrPath = path.join(workspace.workDir, `run-${attemptId}.scr`);
    fs.writeFileSync(
      scrPath,
      generateNxScrScript(spec, {
        runId,
        caseId: tc.id,
        attemptId,
        workDir: workspace.workDir,
        manifestFile,
        modelDumpFile,
      }),
      'utf8',
    );
    const timeoutMs = spec.timeoutMs ?? tc.timeoutMs ?? 120_000;
    const outcome = await new Promise<{ exitCode: number | null; timedOut: boolean; spawnError?: string }>((resolve) => {
      let timedOut = false;
      const child = spawn(exe, [path.join(workspace.workDir, spec.drawingFile), '/b', scrPath], {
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
      child.stdout?.on('data', (c: Buffer) => { stdout += c.toString('utf8'); });
      child.stderr?.on('data', (c: Buffer) => { stderr += c.toString('utf8'); });
      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({ exitCode: null, timedOut, spawnError: err.message });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ exitCode: code, timedOut });
      });
    });

    if (outcome.spawnError || outcome.timedOut || outcome.exitCode !== 0) {
      const cat: FailureCategory = outcome.spawnError
        ? 'infra_failure'
        : classifyNxProcessFailure(outcome.exitCode, stdout, stderr, outcome.timedOut);
      const reason = outcome.spawnError
        ? outcome.spawnError
        : outcome.timedOut
          ? `Timed out after ${timeoutMs}ms (workspace quarantined)`
          : `Exit code ${outcome.exitCode ?? -1}`;
      const quarantined =
        outcome.timedOut && fixtureSpec.quarantineOnTimeout !== false
          ? quarantineDirtyWorkspace(workspace, resolvedRoot, reason)
          : undefined;
      const artifacts = quarantined ? [] : preserveFailureArtifacts(workspace, resolvedRoot);
      if (!quarantined) cleanupDisposableWorkspace(workspace);
      return {
        caseId: tc.id,
        caseTitle: tc.title,
        kind: tc.kind,
        tier: tc.tier,
        status: 'error',
        failureCategory: cat,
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

    const mCheck = validateCompletionManifest(containedPath(workspace.workDir, manifestFile), {
      runId,
      caseId: tc.id,
      attemptId,
    });
    if (!mCheck.ok) {
      const artifacts = preserveFailureArtifacts(workspace, resolvedRoot);
      cleanupDisposableWorkspace(workspace);
      return {
        caseId: tc.id,
        caseTitle: tc.title,
        kind: tc.kind,
        tier: tc.tier,
        status: 'error',
        failureCategory: mCheck.category,
        attemptId,
        rerunCommand,
        startedAt,
        endedAt: new Date().toISOString(),
        durationMs: Date.now() - t0,
        errorMessage: mCheck.error,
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
    const artifacts = preserveFailureArtifacts(workspace, resolvedRoot, fixtureSpec.captureOutputs ?? []);
    cleanupDisposableWorkspace(workspace);
    return {
      caseId: tc.id, caseTitle: tc.title, kind: tc.kind, tier: tc.tier,
      status: 'error', failureCategory: 'infra_failure', attemptId, rerunCommand, startedAt,
      endedAt: new Date().toISOString(), durationMs: Date.now() - t0,
      errorMessage: bomError, assertions: [], artifacts,
    };
  }
  const assertions = tc.assertionPack
    ? evaluateAssertionPack(tc.assertionPack, { model, libraryRoot: resolvedRoot, workDir: workspace.workDir })
    : [];
  const passed = assertions.length > 0 && assertions.every((a) => a.passed);
  const artifacts = passed ? [] : preserveFailureArtifacts(workspace, resolvedRoot, fixtureSpec.captureOutputs ?? []);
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
    summary: passed ? `NX (${spec.mode}) passed` : assertions.filter((a) => !a.passed).map((a) => a.label).join('; '),
    errorMessage: assertions.length === 0 ? 'NX execution produced no usable assertions.' : passed
      ? undefined
      : assertions.filter((a) => !a.passed).map((a) => `${a.label}: expected ${a.expected ?? '?'}, got ${a.actual ?? '?'}`).join('; '),
    assertions,
    artifacts,
  };
}

async function runCase(tc: TestCase, target: TestTarget | undefined): Promise<TestCaseResult> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const rerunCommand = buildRerunCommand(resolvedRoot, { caseId: tc.id });

  if (tc.kind === 'javascript') {
    if (!approveLibraryScripts || !tc.scriptFile) {
      return {
        caseId: tc.id, caseTitle: tc.title, kind: tc.kind, tier: tc.tier,
        status: 'error', failureCategory: 'infra_failure', rerunCommand,
        startedAt, endedAt: new Date().toISOString(), durationMs: Date.now() - t0,
        errorMessage: 'JavaScript execution requires --approve-library-scripts and a configured script file.',
        assertions: [], artifacts: [],
      };
    }
    try {
      const source = readScript(resolvedRoot, tc.scriptFile);
      return {
        ...await runJavaScriptCase(resolvedRoot, tc, source, undefined, runId),
        rerunCommand: `${rerunCommand} --approve-library-scripts`,
      };
    } catch (error) {
      return {
        caseId: tc.id, caseTitle: tc.title, kind: tc.kind, tier: tc.tier,
        status: 'error', failureCategory: 'fixture_error', rerunCommand,
        startedAt, endedAt: new Date().toISOString(), durationMs: Date.now() - t0,
        errorMessage: error instanceof Error ? error.message : String(error), assertions: [], artifacts: [],
      };
    }
  }

  if (tc.kind === 'nx_adapter') {
    const rows = expandDataRows(tc.dataColumns, tc.dataRows);
    if (rows.length === 1 && Object.keys(rows[0]!.row).length === 0) {
      return runNxCaseCli(tc, target);
    }
    const combined: TestCaseResult[] = [];
    for (const entry of rows) {
      combined.push(await runNxCaseCli(applyDataRowToNxCase(tc, entry.row, entry.label), target));
    }
    const failedIndex = combined.findIndex((r) => r.status !== 'passed');
    const failed = failedIndex >= 0 ? combined[failedIndex] : undefined;
    const last = combined[combined.length - 1]!;
    return {
      ...last,
      caseId: tc.id,
      caseTitle: tc.title,
      status: failed ? failed.status : 'passed',
      failureCategory: failed?.failureCategory,
      ...(failedIndex >= 0 && rows[failedIndex]?.label ? { dataRow: rows[failedIndex].label } : {}),
      summary: combined.map((r, i) => `${rows[i]?.label}: ${r.status}`).join('; '),
      errorMessage: failed?.errorMessage,
      assertions: combined.flatMap((r) => r.assertions),
      artifacts: combined.flatMap((r) => r.artifacts),
    };
  }

  if (tc.kind === 'http_api' && tc.httpRequest) {
    const req = tc.httpRequest;
    const url = joinUrl(target?.baseUrl, req.path);
    try {
      const res = await fetch(url, {
        method: req.method,
        headers: req.headers,
        body: req.method !== 'GET' && req.method !== 'HEAD' ? req.body : undefined,
      });
      const text = await res.text();
      const durationMs = Date.now() - t0;
      const assertions: TestAssertionResult[] = [
        {
          label: `HTTP status == ${req.expectedStatus ?? '2xx'}`,
          passed: typeof req.expectedStatus === 'number' ? res.status === req.expectedStatus : res.status >= 200 && res.status < 300,
          expected: String(req.expectedStatus ?? '2xx'),
          actual: String(res.status),
        },
      ];
      if (req.jsonAssertions?.length) {
        assertions.push(...evaluateJsonAssertions(JSON.parse(text), req.jsonAssertions));
      }
      const passed = assertions.every((a) => a.passed);
      return {
        caseId: tc.id,
        caseTitle: tc.title,
        kind: tc.kind,
        tier: tc.tier,
        status: passed ? 'passed' : 'failed',
        failureCategory: passed ? undefined : 'product_failure',
        rerunCommand,
        startedAt,
        endedAt: new Date().toISOString(),
        durationMs,
        summary: `${req.method} ${url} -> ${res.status}`,
        errorMessage: passed ? undefined : assertions.filter((a) => !a.passed).map((a) => a.label).join('; '),
        assertions,
        artifacts: [],
      };
    } catch (err) {
      return {
        caseId: tc.id,
        caseTitle: tc.title,
        kind: tc.kind,
        tier: tc.tier,
        status: 'error',
        failureCategory: 'infra_failure',
        rerunCommand,
        startedAt,
        endedAt: new Date().toISOString(),
        durationMs: Date.now() - t0,
        errorMessage: err instanceof Error ? err.message : String(err),
        assertions: [],
        artifacts: [],
      };
    }
  }

  if ((tc.kind === 'cli' || tc.kind === 'vitest' || tc.kind === 'playwright') && tc.command) {
    return await new Promise<TestCaseResult>((resolve) => {
      let timedOut = false;
      const timeoutMs = tc.timeoutMs ?? 120_000;
      const child = spawn(tc.command!, {
        cwd: tc.workingDirectory || target?.workingDirectory || process.cwd(),
        env: {
          ...process.env,
          ...(target?.env ?? {}),
          ATF_LIBRARY_ROOT: resolvedRoot,
          ATF_WORKSPACE_ROOT: process.env.ATF_WORKSPACE_ROOT?.trim() || process.cwd(),
        },
        shell: true,
      });
      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }, timeoutMs);
      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', (c: Buffer) => { stdout += c.toString('utf8'); });
      child.stderr?.on('data', (c: Buffer) => { stderr += c.toString('utf8'); });
      child.on('close', (code) => {
        clearTimeout(timer);
        const passed = !timedOut && code === 0;
        resolve({
          caseId: tc.id,
          caseTitle: tc.title,
          kind: tc.kind,
          tier: tc.tier,
          status: passed ? 'passed' : timedOut ? 'error' : 'failed',
          failureCategory: passed ? undefined : timedOut ? 'timeout' : 'product_failure',
          rerunCommand,
          startedAt,
          endedAt: new Date().toISOString(),
          durationMs: Date.now() - t0,
          stdout: stdout.slice(0, 16_000),
          stderr: stderr.slice(0, 16_000),
          errorMessage: passed ? undefined : timedOut ? `Timed out after ${timeoutMs}ms` : `Exit code ${code ?? -1}`,
          assertions: [{ label: 'Exit code == 0', passed, expected: '0', actual: String(code ?? -1) }],
          artifacts: [],
        });
      });
    });
  }

  // Per-push CI is strictly 100% deterministic (zero model calls / HITL Vision skipped)
  return {
    caseId: tc.id,
    caseTitle: tc.title,
    kind: tc.kind,
    tier: tc.tier,
    status: 'skipped',
    rerunCommand,
    startedAt,
    endedAt: new Date().toISOString(),
    durationMs: 0,
    summary: `Skipped in model-free CI (${tc.kind} requires desktop HITL).`,
    assertions: [],
    artifacts: [],
  };
}

async function runFlowEngineeringCli(flowId: string, rowText: string | undefined): Promise<never> {
  const flow = getTestFlow(resolvedRoot, flowId);
  if (!flow) throw new CliConfigError(`Flow ${flowId} not found in ${resolvedRoot}. No test was run.`);
  const rows = expandDataRows(flow.dataColumns, flow.dataRows);
  const selected = rowText !== undefined ? rows.filter((r) => r.index === Number(rowText)) : rows;
  if (rowText !== undefined && selected.length === 0) throw new CliConfigError(`Flow ${flowId} has no data row ${rowText}. No test was run.`);
  const target = flow.targetId ? getTestTarget(resolvedRoot, flow.targetId) : undefined;
  const uiSkipped = flow.nodes.filter((n) => n.kind === 'windows_uia_action' || n.kind === 'windows_uia_checkpoint' || n.kind === 'nx_viewport_pick' || n.kind === 'computer_use_charter').length;
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const results: TestCaseResult[] = [];
  activeRun = { suiteName: `NX command sweep: ${flow.name}`, startedAt, t0, results };
  const nxNodes = flow.nodes.filter((n) => n.kind === 'nx_command');
  for (const entry of selected) {
    const variables = { ...flow.variables, ...entry.row };
    const rerunCommand = buildFlowRowRerunCommand(resolvedRoot, flow.id, entry.index);
    if (nxNodes.length === 0) {
      results.push({
        caseId: `${flow.id}#${entry.index}`,
        caseTitle: `${flow.name} [${entry.label}]`,
        kind: 'nx_adapter',
        tier: 'algorithmic',
        status: 'error',
        failureCategory: 'fixture_error',
        rerunCommand,
        startedAt,
        endedAt: new Date().toISOString(),
        durationMs: 0,
        errorMessage: 'Flow has no ENDUROCADD NX command to replay.',
        assertions: [],
        artifacts: [],
      });
      continue;
    }
    const nodeResults: TestCaseResult[] = [];
    for (const node of nxNodes) {
      nodeResults.push(await runNxCaseCli(nxCaseFromFlowNode(flow, node, variables), target));
    }
    const status = aggregateNodeStatuses(nodeResults.map((r) => r.status));
    const worst = nodeResults.find((r) => r.status === status);
    const last = nodeResults[nodeResults.length - 1]!;
    results.push({
      ...last,
      caseId: `${flow.id}#${entry.index}`,
      caseTitle: `NX command sweep: ${flow.name} [${entry.label}]`,
      status,
      failureCategory: status === 'passed' ? undefined : worst?.failureCategory,
      rerunCommand,
      summary: [
        'NX command sweep: NX command nodes only. Does not run UIA, viewport picks, branches, or subflows.',
        nodeResults.map((r) => r.summary || r.status).join('; '),
        uiSkipped ? `${uiSkipped} desktop step(s) not included` : '',
      ].filter(Boolean).join(' '),
      errorMessage: status === 'passed' ? undefined : worst?.errorMessage ?? worst?.summary,
      assertions: nodeResults.flatMap((r) => r.assertions),
      artifacts: nodeResults.flatMap((r) => r.artifacts),
    });
    console.log(`[NX command sweep ${status.toUpperCase()}] ${flow.name} [${entry.label}]`);
  }
  const { counts, tierBreakdown } = summarizeResults(results);
  const run: TestRun = {
    id: runId,
    suiteName: `NX command sweep: ${flow.name}`,
    status: getRunVerdict(counts),
    buildMetadata: { runnerConfig: 'nx-command-sweep' },
    rerunCommand: buildFlowRowRerunCommand(resolvedRoot, flow.id, selected[0]?.index ?? 0),
    startedAt,
    endedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    counts,
    tierBreakdown,
    estimatedTokens: 0,
    results,
  };
  return finishRun(run, false);
}

async function main(): Promise<never> {
  const selection = select();
  if (selection.flowIdArg) return runFlowEngineeringCli(selection.flowIdArg, selection.rowArg);
  const { suite, suiteId, caseIdArg, tagArg, cases } = selection;
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const results: TestCaseResult[] = [];
  const suiteName = suite?.name ?? (caseIdArg ? `Case ${caseIdArg}` : 'Headless CI Run');
  activeRun = { suiteId: suite?.id, suiteName, startedAt, t0, results };
  let executionError: string | undefined;
  for (const tc of cases) {
    if (executionError) {
      const now = new Date().toISOString();
      results.push(stampCaseIdentity({
        caseId: tc.id,
        caseTitle: tc.title,
        kind: tc.kind,
        tier: tc.tier,
        status: 'skipped',
        startedAt: now,
        endedAt: now,
        durationMs: 0,
        summary: 'Not run: the run was aborted after an unexpected execution error.',
        assertions: [],
        artifacts: [],
      }, tc));
      continue;
    }
    const caseStartedAt = new Date().toISOString();
    let res: TestCaseResult;
    try {
      const targetId = tc.targetId ?? suite?.targetId;
      const target = targetId ? getTestTarget(resolvedRoot, targetId) : undefined;
      res = stampCaseIdentity(await runCase(tc, target), tc);
    } catch (err) {
      executionError = err instanceof Error ? err.message : String(err);
      res = stampCaseIdentity({
        caseId: tc.id,
        caseTitle: tc.title,
        kind: tc.kind,
        tier: tc.tier,
        status: 'error',
        failureCategory: 'infra_failure',
        startedAt: caseStartedAt,
        endedAt: new Date().toISOString(),
        durationMs: Date.now() - Date.parse(caseStartedAt),
        errorMessage: `Unexpected execution error: ${executionError}`,
        assertions: [],
        artifacts: [],
      }, tc);
    }
    results.push(res);
    console.log(
      `[${res.status.toUpperCase()}${res.failureCategory ? `:${res.failureCategory}` : ''}] ${tc.title} (${res.durationMs}ms)`,
    );
  }

  const { counts, tierBreakdown } = summarizeResults(results);
  const previousRuns = listTestRuns(resolvedRoot, 30);
  const suiteTarget = suite?.targetId ? getTestTarget(resolvedRoot, suite.targetId) : undefined;
  const run: TestRun = {
    id: runId,
    suiteId: suite?.id,
    suiteName,
    targetId: suite?.targetId,
    status: executionError ? 'error' : getRunVerdict(counts),
    buildMetadata: {
      commitSha: process.env.GITHUB_SHA || process.env.GIT_COMMIT,
      productVersion: process.env.ATF_PRODUCT_VERSION,
      hostVersion: process.env.ATF_HOST_VERSION,
      runnerConfig: 'headless-deterministic-ci',
      profileName: suiteTarget?.profileName,
      templateName: suiteTarget?.templateName,
    },
    rerunCommand: buildRerunCommand(resolvedRoot, { suiteId, caseId: caseIdArg, tag: tagArg })
      + (cases.some((item) => item.kind === 'javascript') ? ' --approve-library-scripts' : ''),
    startedAt,
    endedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    counts,
    tierBreakdown,
    estimatedTokens: 0,
    results,
  };
  run.diffFromLastPass = computeRunDiffFromLastPass(run, previousRuns);
  return finishRun(run, suite?.purpose === 'release');
}

main().catch(fatal);
