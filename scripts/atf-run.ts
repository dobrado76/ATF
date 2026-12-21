/**
 * Headless CI runner for ATF deterministic tests (100% model-free per-push CI).
 * Usage:
 *   node --import tsx scripts/atf-run.ts --library <path> [--suite <suiteId>] [--case <caseId>] [--tag <tag>] [--flow <flowId> --row <index>] [--junit <report.xml>] [--markdown <report.md>]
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
import {
  buildFlowRowRerunCommand,
  buildRerunCommand,
  classifyNxProcessFailure,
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
  prepareDisposableWorkspace,
  preserveFailureArtifacts,
  quarantineDirtyWorkspace,
  saveTestRun,
  summarizeResults,
  toJUnitXml,
  toMarkdownReport,
  writeReleaseNote,
  validateCompletionManifest,
  type FailureCategory,
  type StructuredModelSnapshot,
  type TestAssertionResult,
  type TestCase,
  type TestCaseResult,
  type TestRun,
  type TestTarget,
} from '../packages/domain/src/testing/index.ts';

function argValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

const libraryRoot = argValue('--library') ?? process.env.MMG_LIBRARY_ROOT;
if (!libraryRoot) {
  console.error(
    'Usage: node --import tsx scripts/atf-run.ts --library <path> [--suite <id>] [--case <id>] [--tag <tag>] [--flow <id> [--row <index>]] [--junit <file>] [--markdown <file>]',
  );
  process.exit(2);
}

const suiteId = argValue('--suite');
const caseIdArg = argValue('--case');
const tagArg = argValue('--tag');
const flowIdArg = argValue('--flow');
const rowArg = argValue('--row');
const junitPath = argValue('--junit');
const markdownPath = argValue('--markdown');
const resolvedRoot = path.resolve(libraryRoot);
const runId = makeTestingId('RUN');

if (suiteId && (caseIdArg || tagArg || flowIdArg)) {
  console.error('Combining --suite with --case, --tag, or --flow is not supported. No test was run.');
  process.exit(2);
}
const suite = suiteId ? getTestSuite(resolvedRoot, suiteId) : undefined;
if (suiteId && !suite) {
  console.error(`Suite ${suiteId} not found in ${resolvedRoot}`);
  process.exit(2);
}
if (!flowIdArg && !caseIdArg && suite?.flowIds?.length) {
  console.error('Suite flow references are not supported by the headless case runner. No test was run.');
  process.exit(2);
}
if (!flowIdArg && !caseIdArg && suite?.jobs?.length) {
  console.error('Suite job matrices are not supported by the headless case runner. No test was run.');
  process.exit(2);
}

let cases: TestCase[] = [];
if (caseIdArg) {
  const single = getTestCase(resolvedRoot, caseIdArg);
  if (!single) {
    console.error(`Case ${caseIdArg} not found in ${resolvedRoot}`);
    process.exit(2);
  }
  cases = [single];
} else if (suite) {
  const missing: string[] = [];
  for (const id of suite.caseIds) {
    const testCase = getTestCase(resolvedRoot, id);
    if (testCase) cases.push(testCase);
    else missing.push(id);
  }
  if (missing.length) {
    console.error(`Suite ${suite.id} references missing cases: ${missing.join(', ')}. No test was run.`);
    process.exit(2);
  }
} else {
  cases = listTestCases(resolvedRoot).filter((c) => c.status === 'active');
}

if (tagArg) {
  cases = cases.filter((c) => (c.tags ?? []).includes(tagArg));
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

    const mCheck = validateCompletionManifest(path.join(workspace.workDir, manifestFile), {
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
    const dumpPath = path.join(workspace.workDir, modelDumpFile);
    if (fs.existsSync(dumpPath)) {
      model = JSON.parse(fs.readFileSync(dumpPath, 'utf8')) as StructuredModelSnapshot;
    }
  }

  const assertions = tc.assertionPack
    ? evaluateAssertionPack(tc.assertionPack, { model, libraryRoot: resolvedRoot, workDir: workspace.workDir })
    : [{ label: 'NX scenario completed', passed: true }];
  const passed = assertions.every((a) => a.passed);
  const artifacts = passed ? [] : preserveFailureArtifacts(workspace, resolvedRoot, fixtureSpec.captureOutputs ?? []);
  cleanupDisposableWorkspace(workspace);

  return {
    caseId: tc.id,
    caseTitle: tc.title,
    kind: tc.kind,
    tier: tc.tier,
    status: passed ? 'passed' : 'failed',
    failureCategory: passed ? undefined : 'product_failure',
    attemptId,
    rerunCommand,
    startedAt,
    endedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    summary: passed ? `NX (${spec.mode}) passed` : assertions.filter((a) => !a.passed).map((a) => a.label).join('; '),
    errorMessage: passed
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

async function runFlowEngineeringCli(flowId: string, rowText: string | undefined): Promise<void> {
  const flow = getTestFlow(resolvedRoot, flowId);
  if (!flow) {
    console.error(`Flow ${flowId} not found in ${resolvedRoot}`);
    process.exit(2);
  }
  const rows = expandDataRows(flow.dataColumns, flow.dataRows);
  const selected = rowText !== undefined ? rows.filter((r) => r.index === Number(rowText)) : rows;
  if (rowText !== undefined && selected.length === 0) {
    console.error(`Flow ${flowId} has no data row ${rowText}`);
    process.exit(2);
  }
  const target = flow.targetId ? getTestTarget(resolvedRoot, flow.targetId) : undefined;
  const uiSkipped = flow.nodes.filter((n) => n.kind === 'windows_uia_action' || n.kind === 'windows_uia_checkpoint' || n.kind === 'nx_viewport_pick' || n.kind === 'computer_use_charter').length;
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const results: TestCaseResult[] = [];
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
    const failed = nodeResults.find((r) => r.status !== 'passed' && r.status !== 'skipped');
    const last = nodeResults[nodeResults.length - 1]!;
    results.push({
      ...last,
      caseId: `${flow.id}#${entry.index}`,
      caseTitle: `NX command sweep: ${flow.name} [${entry.label}]`,
      status: failed ? failed.status : 'passed',
      failureCategory: failed?.failureCategory,
      rerunCommand,
      summary: [
        'NX command sweep: NX command nodes only. Does not run UIA, viewport picks, branches, or subflows.',
        nodeResults.map((r) => r.summary || r.status).join('; '),
        uiSkipped ? `${uiSkipped} desktop step(s) not included` : '',
      ].filter(Boolean).join(' '),
      errorMessage: failed?.errorMessage,
      assertions: nodeResults.flatMap((r) => r.assertions),
      artifacts: nodeResults.flatMap((r) => r.artifacts),
    });
    console.log(`[NX command sweep ${(failed ?? last).status.toUpperCase()}] ${flow.name} [${entry.label}]`);
  }
  const { counts, tierBreakdown } = summarizeResults(results);
  const hasInfraError = results.some((r) => r.failureCategory && r.failureCategory !== 'product_failure');
  const run: TestRun = {
    id: runId,
    suiteName: `NX command sweep: ${flow.name}`,
    status: counts.error > 0 ? 'error' : counts.failed > 0 ? 'failed' : 'passed',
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
  saveTestRun(resolvedRoot, run);
  console.log('\n' + toMarkdownReport(run));
  if (run.status === 'passed') process.exit(0);
  process.exit(hasInfraError ? 2 : 1);
}

async function main() {
  if (flowIdArg) {
    await runFlowEngineeringCli(flowIdArg, rowArg);
    return;
  }
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const results: TestCaseResult[] = [];
  for (const tc of cases) {
    const targetId = tc.targetId ?? suite?.targetId;
    const target = targetId ? getTestTarget(resolvedRoot, targetId) : undefined;
    const res = stampCaseIdentity(await runCase(tc, target), tc);
    results.push(res);
    console.log(
      `[${res.status.toUpperCase()}${res.failureCategory ? `:${res.failureCategory}` : ''}] ${tc.title} (${res.durationMs}ms)`,
    );
  }

  const { counts, tierBreakdown } = summarizeResults(results);
  const previousRuns = listTestRuns(resolvedRoot, 30);
  const hasInfraError = results.some(
    (r) =>
      r.failureCategory &&
      r.failureCategory !== 'product_failure',
  );
  const run: TestRun = {
    id: runId,
    suiteId: suite?.id,
    suiteName: suite?.name ?? (caseIdArg ? `Case ${caseIdArg}` : 'Headless CI Run'),
    targetId: suite?.targetId,
    status: getRunVerdict(counts),
    buildMetadata: {
      commitSha: process.env.GITHUB_SHA || process.env.GIT_COMMIT,
      productVersion: process.env.ATF_PRODUCT_VERSION,
      hostVersion: process.env.ATF_HOST_VERSION,
      runnerConfig: 'headless-deterministic-ci',
      profileName: (suite?.targetId ? getTestTarget(resolvedRoot, suite.targetId) : undefined)?.profileName,
      templateName: (suite?.targetId ? getTestTarget(resolvedRoot, suite.targetId) : undefined)?.templateName,
    },
    rerunCommand: buildRerunCommand(resolvedRoot, { suiteId, caseId: caseIdArg, tag: tagArg }),
    startedAt,
    endedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    counts,
    tierBreakdown,
    estimatedTokens: 0,
    results,
  };
  run.diffFromLastPass = computeRunDiffFromLastPass(run, previousRuns);

  saveTestRun(resolvedRoot, run);
  if (suite?.purpose === 'release') {
    const note = writeReleaseNote(resolvedRoot, run);
    console.log(`Wrote release note to ${note}`);
  }
  const md = toMarkdownReport(run);
  console.log('\n' + md);
  if (junitPath) {
    const abs = path.resolve(junitPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, toJUnitXml(run), 'utf8');
    console.log(`Wrote JUnit XML to ${abs}`);
  }
  if (markdownPath) {
    const abs = path.resolve(markdownPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, md, 'utf8');
    console.log(`Wrote Markdown report to ${abs}`);
  }

  if (run.status === 'passed') process.exit(0);
  process.exit(run.status === 'error' || hasInfraError ? 2 : 1);
}

void main();
