import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

function libraryFile(libraryRoot: string, relativePath: string): string {
  const clean = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.includes('..')) throw new Error('Invalid library path.');
  const abs = path.resolve(libraryRoot, clean);
  const root = path.resolve(libraryRoot);
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (abs !== root && !abs.startsWith(rootWithSep)) throw new Error('Invalid library path.');
  return abs;
}
import {
  buildRerunCommand,
  computeRunDiffFromLastPass,
  computeTestingAnalytics,
  deleteTestCase,
  deleteTestRun,
  deleteTestSuite,
  deleteTestTarget,
  deleteUiObject,
  deleteVisualBaseline,
  evaluateJsonAssertions,
  getTestCase,
  getTestRun,
  getTestSuite,
  getTestTarget,
  getRunVerdict,
  getVisualBaseline,
  listTestCases,
  listTestRuns,
  listTestSuites,
  listTestTargets,
  listUiObjects,
  listVisualBaselines,
  makeTestingId,
  mergeUiMapMarkdown,
  applyDataRowToNxCase,
  expandDataRows,
  expandSuiteMatrix,
  applyJobToCase,
  proposeLocatorHeal,
  resolveLocatorHeal,
  saveTestCase,
  saveTestRun,
  saveTestSuite,
  saveTestTarget,
  saveUiObject,
  saveVisualBaselineMeta,
  stampCaseIdentity,
  summarizeResults,
  toJUnitXml,
  toMarkdownReport,
  writeReleaseNote,
  type LocatorStrategy,
  type TestAnalyticsSummary,
  type TestAssertionResult,
  type TestCase,
  type TestCaseResult,
  type TestRun,
  type TestSuite,
  type TestTarget,
  type UiObject,
} from '@mmg/domain/testing';
import { readScript } from '@mmg/domain/testing/scriptFiles';
import { runJavaScriptCase } from '@mmg/domain/testing/javascriptRunner';
import { saveHumanPage } from '@mmg/domain/wiki';
import { isManualReviewEligible, MANUAL_REVIEW_STATUSES, type ManualReviewStatus } from '../../shared/manualReview.js';
import { libraryService } from '../libraryService.js';
import { computerUseService } from '../workforce/computerUseService.js';
import { flowRunnerService } from './flowRunnerService.js';
import { listOpenWindows, testLaunchDesktopTarget } from './desktopTargetDriver.js';
import { runNxAdapterCase } from './nxAdapterService.js';
import {
  inspectWindowsUia,
  readWindowsUiaProperties,
  sampleFocusedUiaControl,
} from './windowsUiaDriver.js';

export type TestRunProgressListener = (run: TestRun) => void;

type ActiveRun = {
  run: TestRun;
  cancelled: boolean;
  activeChild?: ChildProcess;
  reviewedScripts?: Map<string, string>;
};

const activeRuns = new Map<string, ActiveRun>();
const progressListeners = new Set<TestRunProgressListener>();

function emitProgress(run: TestRun): void {
  const snapshot: TestRun = { ...run, results: [...run.results] };
  for (const listener of progressListeners) {
    try {
      listener(snapshot);
    } catch {
      // Ignore listener errors.
    }
  }
}

function requireRoot(): string {
  const root = libraryService.getRoot();
  if (!root) throw new Error('No library open.');
  return root;
}

function parseManualResultInput(raw: unknown): { runId: string; caseId: string; status: ManualReviewStatus; notes?: string } {
  if (!raw || typeof raw !== 'object') throw new Error('Manual result input must be an object.');
  const { runId, caseId, status, notes } = raw as Record<string, unknown>;
  if (typeof runId !== 'string' || !runId.trim()) throw new Error('Manual result requires a run ID.');
  if (typeof caseId !== 'string' || !caseId.trim()) throw new Error('Manual result requires a case ID.');
  if (typeof status !== 'string' || !(MANUAL_REVIEW_STATUSES as readonly string[]).includes(status)) {
    throw new Error(`Manual result status must be one of: ${MANUAL_REVIEW_STATUSES.join(', ')}.`);
  }
  if (notes !== undefined && typeof notes !== 'string') throw new Error('Manual result notes must be text.');
  return { runId, caseId, status: status as ManualReviewStatus, notes };
}

function joinUrl(baseUrl: string | undefined, reqPath: string): string {
  const trimmed = reqPath.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const base = (baseUrl ?? '').replace(/\/+$/, '');
  const rel = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${base}${rel}`;
}

async function runHttpApiCase(
  tc: TestCase,
  target: TestTarget | undefined,
): Promise<TestCaseResult> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const req = tc.httpRequest;
  if (!req) {
    return {
      caseId: tc.id,
      caseTitle: tc.title,
      kind: tc.kind,
      tier: tc.tier,
      status: 'error',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: 'HTTP API case is missing httpRequest configuration.',
      assertions: [],
      artifacts: [],
    };
  }

  const url = joinUrl(target?.baseUrl, req.path);
  const timeoutMs = tc.timeoutMs ?? 15_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: req.method,
      headers: req.headers,
      body: req.method !== 'GET' && req.method !== 'HEAD' ? req.body : undefined,
      signal: controller.signal,
    });
    const text = await response.text();
    const durationMs = Date.now() - t0;
    const assertions: TestAssertionResult[] = [];

    if (typeof req.expectedStatus === 'number') {
      assertions.push({
        label: `HTTP status == ${req.expectedStatus}`,
        passed: response.status === req.expectedStatus,
        expected: String(req.expectedStatus),
        actual: String(response.status),
      });
    } else {
      assertions.push({
        label: 'HTTP status is 2xx',
        passed: response.status >= 200 && response.status < 300,
        expected: '2xx',
        actual: String(response.status),
      });
    }

    if (typeof req.maxLatencyMs === 'number' && req.maxLatencyMs > 0) {
      assertions.push({
        label: `Latency <= ${req.maxLatencyMs}ms`,
        passed: durationMs <= req.maxLatencyMs,
        expected: `<= ${req.maxLatencyMs}ms`,
        actual: `${durationMs}ms`,
      });
    }

    if (req.bodyContains && req.bodyContains.trim()) {
      assertions.push({
        label: `Body contains "${req.bodyContains}"`,
        passed: text.includes(req.bodyContains),
        expected: req.bodyContains,
        actual: text.slice(0, 200),
      });
    }

    if (req.jsonAssertions && req.jsonAssertions.length > 0) {
      try {
        const parsed = JSON.parse(text) as unknown;
        assertions.push(...evaluateJsonAssertions(parsed, req.jsonAssertions));
      } catch {
        assertions.push({
          label: 'Response body is valid JSON',
          passed: false,
          expected: 'valid JSON',
          actual: text.slice(0, 200),
        });
      }
    }

    const allPassed = assertions.every((a) => a.passed);
    const failedLabels = assertions.filter((a) => !a.passed).map((a) => a.label);
    return {
      caseId: tc.id,
      caseTitle: tc.title,
      kind: tc.kind,
      tier: tc.tier,
      status: allPassed ? 'passed' : 'failed',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs,
      summary: `${req.method} ${url} → ${response.status} (${durationMs}ms)`,
      stdout: text.slice(0, 8000),
      errorMessage: allPassed ? undefined : `Failed: ${failedLabels.join('; ')}`,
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
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      summary: `${req.method} ${url}`,
      errorMessage: err instanceof Error ? err.message : String(err),
      assertions: [],
      artifacts: [],
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runCommandCase(
  libraryRoot: string,
  tc: TestCase,
  target: TestTarget | undefined,
  active: ActiveRun,
): Promise<TestCaseResult> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const command = tc.command?.trim();
  if (!command) {
    return {
      caseId: tc.id,
      caseTitle: tc.title,
      kind: tc.kind,
      tier: tc.tier,
      status: 'error',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: 'Command is required.',
      assertions: [],
      artifacts: [],
    };
  }

  const cwd = tc.workingDirectory?.trim() || target?.workingDirectory?.trim() || process.cwd();
  const timeoutMs = tc.timeoutMs ?? 120_000;
  const env = {
    ...process.env,
    ...(target?.env ?? {}),
    ATF_LIBRARY_ROOT: libraryRoot,
    ATF_WORKSPACE_ROOT: process.env.ATF_WORKSPACE_ROOT?.trim() || process.cwd(),
  };

  return await new Promise<TestCaseResult>((resolve) => {
    const child = spawn(command, {
      cwd,
      env,
      shell: true,
      windowsHide: true,
    });
    active.activeChild = child;

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < 32_000) stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < 32_000) stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      active.activeChild = undefined;
      resolve({
        caseId: tc.id,
        caseTitle: tc.title,
        kind: tc.kind,
        tier: tc.tier,
        status: 'error',
        startedAt,
        endedAt: new Date().toISOString(),
        durationMs: Date.now() - t0,
        stdout,
        stderr,
        errorMessage: err.message,
        assertions: [],
        artifacts: [],
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      active.activeChild = undefined;
      const durationMs = Date.now() - t0;
      const passed = !timedOut && !active.cancelled && code === 0;
      const status = active.cancelled
        ? 'skipped'
        : timedOut
          ? 'error'
          : passed
            ? 'passed'
            : 'failed';
      resolve({
        caseId: tc.id,
        caseTitle: tc.title,
        kind: tc.kind,
        tier: tc.tier,
        status,
        startedAt,
        endedAt: new Date().toISOString(),
        durationMs,
        summary: timedOut
          ? `Timed out after ${timeoutMs}ms`
          : active.cancelled
            ? 'Stopped by user'
            : `Exit code ${code ?? -1} (${durationMs}ms)`,
        stdout,
        stderr,
        errorMessage: passed
          ? undefined
          : timedOut
            ? `Command timed out after ${timeoutMs}ms`
            : active.cancelled
              ? 'Run stopped by user'
              : `Command exited with code ${code ?? -1}`,
        assertions: [
          {
            label: 'Exit code == 0',
            passed,
            expected: '0',
            actual: timedOut ? 'timeout' : String(code ?? -1),
          },
        ],
        artifacts: [],
      });
    });
  });
}

async function runComputerUseCase(
  tc: TestCase,
  target: TestTarget | undefined,
): Promise<TestCaseResult> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const charter = tc.charter;
  const backend = charter?.backend ?? (target?.kind === 'windows_desktop' ? 'native_desktop' : 'browser_playwright');
  const res = await computerUseService.requestSession({
    backend,
    employeeName: 'Computer Use Operator',
    reason: charter?.goal || tc.title,
    initialUrl: charter?.initialUrl || target?.baseUrl,
    headless: false,
    policy: {
      approvedByHuman: false,
      maxSteps: charter?.maxSteps ?? 25,
      maxDurationMs: charter?.maxDurationMs ?? 180_000,
      targetWindowTitlePattern: charter?.targetWindowTitlePattern || target?.windowTitlePattern,
    },
  });

  if (!res.ok) {
    return {
      caseId: tc.id,
      caseTitle: tc.title,
      kind: tc.kind,
      tier: tc.tier,
      status: 'error',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: res.message,
      assertions: [],
      artifacts: [],
    };
  }

  return {
    caseId: tc.id,
    caseTitle: tc.title,
    kind: tc.kind,
    tier: tc.tier,
    status: 'blocked',
    startedAt,
    endedAt: new Date().toISOString(),
    durationMs: Date.now() - t0,
    summary: `Session ${res.session.id} waiting for Approve on the live banner.`,
    computerUseSessionId: res.session.id,
    assertions: [],
    artifacts: [],
  };
}

async function executeSingleCase(
  root: string,
  runId: string,
  tc: TestCase,
  target: TestTarget | undefined,
  active: ActiveRun,
): Promise<TestCaseResult> {
  if (tc.kind === 'http_api') return runHttpApiCase(tc, target);
  if (tc.kind === 'javascript') {
    const source = active.reviewedScripts?.get(tc.id);
    if (source === undefined) throw new Error('JavaScript source was not reviewed.');
    const result = await runJavaScriptCase(root, tc, source, (child) => { active.activeChild = child; }, runId);
    active.activeChild = undefined;
    result.rerunCommand = `${buildRerunCommand(root, { caseId: tc.id })} --approve-library-scripts`;
    return result;
  }
  if (tc.kind === 'nx_adapter') {
    const rows = expandDataRows(tc.dataColumns, tc.dataRows);
    if (rows.length === 1 && Object.keys(rows[0]!.row).length === 0) {
      return runNxAdapterCase(root, runId, tc, target);
    }
    const combined: TestCaseResult[] = [];
    for (const entry of rows) {
      combined.push(await runNxAdapterCase(root, runId, applyDataRowToNxCase(tc, entry.row, entry.label), target));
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
  if (tc.kind === 'cli' || tc.kind === 'vitest' || tc.kind === 'playwright') {
    return runCommandCase(root, tc, target, active);
  }
  if (tc.kind === 'computer_use') return runComputerUseCase(tc, target);
  if (tc.kind === 'flow' && tc.flowId) {
    const flowRun = await flowRunnerService.runFlow(tc.flowId);
    const failedNode = Object.values(flowRun.nodeResults).find((r) => r.status === 'failed' || r.status === 'error');
    return {
      caseId: tc.id,
      caseTitle: tc.title,
      kind: tc.kind,
      tier: tc.tier,
      status:
        flowRun.status === 'passed'
          ? 'passed'
          : flowRun.status === 'blocked'
            ? 'blocked'
            : flowRun.status === 'stopped'
              ? 'skipped'
              : flowRun.status === 'error'
                ? 'error'
                : 'failed',
      startedAt: flowRun.startedAt,
      endedAt: flowRun.endedAt ?? new Date().toISOString(),
      durationMs: flowRun.durationMs,
      summary: `Flow "${flowRun.flowName}" (${flowRun.executionOrder.length} nodes) → ${flowRun.status}`,
      errorMessage: failedNode?.errorMessage,
      assertions: Object.values(flowRun.nodeResults).map((r) => ({
        label: `[${r.kind}] ${r.nodeLabel}`,
        passed: r.status === 'passed',
        actual: r.summary ?? r.errorMessage ?? r.status,
      })),
      artifacts: [],
    };
  }
  const now = new Date().toISOString();
  return {
    caseId: tc.id,
    caseTitle: tc.title,
    kind: tc.kind,
    tier: tc.tier,
    status: 'blocked',
    startedAt: now,
    endedAt: now,
    durationMs: 0,
    summary:
      tc.kind === 'manual'
        ? 'Manual verification required — record Pass or Fail on this run.'
        : 'Visual flow execution lands in Phase 2.',
    assertions: [],
    artifacts: [],
  };
}

export const testRunnerService = {
  onRunProgress(listener: TestRunProgressListener): () => void {
    progressListeners.add(listener);
    return () => progressListeners.delete(listener);
  },

  listTargets(): TestTarget[] {
    const root = libraryService.getRoot();
    return root ? listTestTargets(root) : [];
  },

  saveTarget(input: Parameters<typeof saveTestTarget>[1]) {
    return saveTestTarget(requireRoot(), input);
  },

  deleteTarget(id: string): boolean {
    return deleteTestTarget(requireRoot(), id);
  },

  async healthCheckTarget(id: string): Promise<{ ok: boolean; status?: number; latencyMs: number; message: string }> {
    const target = getTestTarget(requireRoot(), id);
    if (!target) return { ok: false, latencyMs: 0, message: 'Target not found.' };
    const url = target.healthCheckUrl || target.baseUrl;
    if (!url) return { ok: false, latencyMs: 0, message: 'Target has no URL to probe.' };
    const t0 = Date.now();
    try {
      const res = await fetch(url, { method: 'GET' });
      const latencyMs = Date.now() - t0;
      return {
        ok: res.ok,
        status: res.status,
        latencyMs,
        message: `${res.status} ${res.statusText} (${latencyMs}ms)`,
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - t0,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  },

  listCases(): TestCase[] {
    const root = libraryService.getRoot();
    return root ? listTestCases(root) : [];
  },

  saveCase(input: Parameters<typeof saveTestCase>[1]) {
    return saveTestCase(requireRoot(), input);
  },

  deleteCase(id: string): boolean {
    return deleteTestCase(requireRoot(), id);
  },

  listSuites(): TestSuite[] {
    const root = libraryService.getRoot();
    return root ? listTestSuites(root) : [];
  },

  saveSuite(input: Parameters<typeof saveTestSuite>[1]) {
    return saveTestSuite(requireRoot(), input);
  },

  deleteSuite(id: string): boolean {
    return deleteTestSuite(requireRoot(), id);
  },

  listBaselines(): ReturnType<typeof listVisualBaselines> {
    const root = libraryService.getRoot();
    return root ? listVisualBaselines(root) : [];
  },

  deleteBaseline(id: string): { ok: boolean } {
    const root = requireRoot();
    return { ok: deleteVisualBaseline(root, id) };
  },

  quarantineCase(caseId: string, quarantined: boolean): TestCase | null {
    const root = requireRoot();
    const existing = getTestCase(root, caseId);
    if (!existing) return null;
    const tags = new Set(existing.tags ?? []);
    if (quarantined) tags.add('quarantined');
    else tags.delete('quarantined');
    const { createdAt: _c, updatedAt: _u, ...rest } = existing;
    const saved = saveTestCase(root, {
      ...rest,
      status: quarantined ? 'draft' : 'active',
      tags: Array.from(tags),
    });
    return saved.ok ? saved.testCase : null;
  },

  listRuns(limit = 50): TestRun[] {
    const root = libraryService.getRoot();
    return root ? listTestRuns(root, limit) : [];
  },

  getRun(runId: string): TestRun | undefined {
    const root = libraryService.getRoot();
    return root ? getTestRun(root, runId) : undefined;
  },

  deleteRun(runId: string): boolean {
    return deleteTestRun(requireRoot(), runId);
  },

  getAnalytics(): TestAnalyticsSummary {
    const root = libraryService.getRoot();
    const runs = root ? listTestRuns(root, 30) : [];
    return computeTestingAnalytics(runs);
  },

  exportRunJUnit(runId: string): string {
    const run = getTestRun(requireRoot(), runId);
    if (!run) throw new Error(`Unknown run ${runId}`);
    return toJUnitXml(run);
  },

  exportRunMarkdown(runId: string): string {
    const run = getTestRun(requireRoot(), runId);
    if (!run) throw new Error(`Unknown run ${runId}`);
    return toMarkdownReport(run);
  },

  listObjects(): UiObject[] {
    const root = libraryService.getRoot();
    return root ? listUiObjects(root) : [];
  },

  saveObject(input: Parameters<typeof saveUiObject>[1]) {
    return saveUiObject(requireRoot(), input);
  },

  deleteObject(id: string): boolean {
    return deleteUiObject(requireRoot(), id);
  },

  proposeObjectHeal(input: { objectId: string; proposedStrategy: LocatorStrategy; proposedValue: string; reason: string }) {
    return proposeLocatorHeal(requireRoot(), input.objectId, input);
  },

  resolveObjectHeal(input: { objectId: string; proposalId: string; decision: 'accepted' | 'rejected' }) {
    return resolveLocatorHeal(requireRoot(), input.objectId, input.proposalId, input.decision);
  },

  syncObjectsToUiMap(): { ok: boolean; count: number; message: string } {
    const root = requireRoot();
    const vaultRoot = path.join(root, 'knowledge-vault');
    const uiMapPath = path.join(vaultRoot, 'software', 'ui-map.md');
    const objects = listUiObjects(root);
    const existing = fs.existsSync(uiMapPath)
      ? fs.readFileSync(uiMapPath, 'utf8')
      : '---\ntitle: "UI map"\nscope: organization\nstatus: approved\n---\n\n# UI map\n';
    const merged = mergeUiMapMarkdown(existing, objects);
    const saved = saveHumanPage(root, vaultRoot, 'software/ui-map.md', merged);
    if (!saved.ok) return { ok: false, count: objects.length, message: saved.message };
    return { ok: true, count: objects.length, message: `Synced ${objects.length} UI objects into software/ui-map.md.` };
  },

  spyWindowsUia(input?: { windowTitlePattern?: string; maxElements?: number }) {
    return inspectWindowsUia(input);
  },

  readUiaProperties(input: { windowTitlePattern?: string; locator: string }) {
    return readWindowsUiaProperties(input);
  },

  sampleFocusedUia() {
    return sampleFocusedUiaControl();
  },

  listOpenWindows() {
    return listOpenWindows();
  },

  testLaunchTarget(input: Parameters<typeof testLaunchDesktopTarget>[0]) {
    return testLaunchDesktopTarget(input);
  },

  recordManualResult(rawInput: unknown): TestRun {
    const input = parseManualResultInput(rawInput);
    const root = requireRoot();
    if (activeRuns.has(input.runId)) throw new Error(`Run ${input.runId} is still executing. Wait for it to finish before recording a manual result.`);
    const run = getTestRun(root, input.runId);
    if (!run) throw new Error(`Unknown run ${input.runId}`);
    const blockedIdx = run.results.findIndex((r) => r.caseId === input.caseId && r.status === 'blocked');
    const idx = blockedIdx >= 0 ? blockedIdx : run.results.findIndex((r) => r.caseId === input.caseId);
    if (idx < 0) throw new Error(`Case ${input.caseId} not found in run ${input.runId}`);
    const existing = run.results[idx]!;
    if (!isManualReviewEligible(run, existing)) {
      throw new Error(
        `Case ${input.caseId} in run ${input.runId} is not awaiting manual review (result ${existing.status}, run ${run.status}). Only blocked results on a finished run can be marked.`,
      );
    }
    const notes = input.notes?.trim();
    run.results[idx] = {
      ...existing,
      status: input.status,
      failureCategory: input.status === 'failed' ? 'product_failure' : undefined,
      endedAt: new Date().toISOString(),
      summary: notes || `Marked ${input.status} by reviewer`,
      errorMessage: input.status === 'failed' ? notes || 'Marked failed by reviewer' : undefined,
    };
    const { counts, tierBreakdown } = summarizeResults(run.results);
    // Keep a declared total larger than the recorded results so a historical incomplete run stays incomplete.
    run.counts = { ...counts, total: Math.max(counts.total, run.counts?.total ?? 0) };
    run.tierBreakdown = tierBreakdown;
    run.status = getRunVerdict(run.counts, run.status === 'stopped');
    saveTestRun(root, run);
    const suite = run.suiteId ? getTestSuite(root, run.suiteId) : undefined;
    if (suite?.purpose === 'release' || fs.existsSync(path.join(root, 'testing', 'releases', `${run.id}.json`))) {
      writeReleaseNote(root, run);
    }
    emitProgress(run);
    return run;
  },

  approveGolden(input: { runId: string; artifactRelativePath: string; goldenRelativePath: string; approvedBy: string }): TestRun {
    const root = requireRoot();
    const run = getTestRun(root, input.runId);
    if (!run) throw new Error(`Unknown run ${input.runId}`);
    const src = libraryFile(root, input.artifactRelativePath);
    const dest = libraryFile(root, path.join('testing', 'fixtures', input.goldenRelativePath));
    if (!fs.existsSync(src)) throw new Error('Artifact file is missing.');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    run.approvals = [
      ...(run.approvals ?? []),
      {
        at: new Date().toISOString(),
        by: input.approvedBy.trim() || 'tester',
        kind: 'golden',
        goldenRelativePath: input.goldenRelativePath.replace(/\\/g, '/'),
        artifactRelativePath: input.artifactRelativePath.replace(/\\/g, '/'),
      },
    ];
    saveTestRun(root, run);
    return run;
  },

  approvePlot(input: { baselineId: string; sourceRelativePath: string; approvedBy: string; runId?: string }): { ok: true } {
    const root = requireRoot();
    const baseline = getVisualBaseline(root, input.baselineId);
    if (!baseline) throw new Error(`Unknown plot baseline ${input.baselineId}`);
    const src = libraryFile(root, input.sourceRelativePath);
    const dest = libraryFile(root, baseline.imageRelativePath);
    if (!fs.existsSync(src)) throw new Error('Plot capture is missing.');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    saveVisualBaselineMeta(root, {
      ...baseline,
      approvedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    if (input.runId) {
      const run = getTestRun(root, input.runId);
      if (run) {
        run.approvals = [
          ...(run.approvals ?? []),
          {
            at: new Date().toISOString(),
            by: input.approvedBy.trim() || 'tester',
            kind: 'plot',
            baselineId: input.baselineId,
            artifactRelativePath: input.sourceRelativePath.replace(/\\/g, '/'),
          },
        ];
        saveTestRun(root, run);
      }
    }
    return { ok: true };
  },

  stopRun(runId: string): boolean {
    const active = activeRuns.get(runId);
    if (!active) return false;
    active.cancelled = true;
    active.activeChild?.kill();
    return true;
  },

  async runCases(input: {
    suiteId?: string;
    suiteName?: string;
    targetId?: string;
    caseIds: string[];
    stopOnFailure?: boolean;
    reviewedCommand?: { libraryRoot: string; testCase: TestCase; target?: TestTarget };
    reviewedScripts?: { libraryRoot: string; suite?: TestSuite; entries: Array<{ testCase: TestCase; source: string }> };
  }): Promise<TestRun> {
    const root = requireRoot();
    const requestedCaseIds = Array.isArray(input.caseIds) ? input.caseIds : [];
    const suite = input.suiteId ? getTestSuite(root, input.suiteId) : undefined;
    if (input.suiteId && !suite) throw new Error(`Test suite ${input.suiteId} was not found. No test was run.`);
    if (suite && requestedCaseIds.length) {
      throw new Error('Combining a suite with explicit case IDs is ambiguous. Run the suite or the cases, not both. No test was run.');
    }
    if (suite?.flowIds?.length) throw new Error('Suite flow references are not supported by the case runner. No test was run.');
    const caseIds = suite ? suite.caseIds : requestedCaseIds;
    const cases: TestCase[] = [];
    const missing: string[] = [];
    for (const id of caseIds) {
      const testCase = getTestCase(root, id);
      if (testCase) cases.push(testCase);
      else missing.push(id);
    }
    if (missing.length) throw new Error(`Test cases not found: ${missing.join(', ')}. No test was run.`);
    const scriptCases = cases.filter((item) => item.kind === 'javascript');
    let reviewedScripts: Map<string, string> | undefined;
    if (scriptCases.length) {
      const review = input.reviewedScripts;
      if (!review || path.resolve(review.libraryRoot) !== path.resolve(root) ||
          !Array.isArray(review.entries) || review.entries.length !== scriptCases.length ||
          !isDeepStrictEqual(review.suite, suite)) {
        throw new Error('Review every JavaScript script before running. No test was run.');
      }
      reviewedScripts = new Map();
      for (const testCase of scriptCases) {
        const entry = review.entries.find((item) => item?.testCase?.id === testCase.id);
        if (!entry || !isDeepStrictEqual(entry.testCase, testCase) || typeof entry.source !== 'string' ||
            !testCase.scriptFile || readScript(root, testCase.scriptFile) !== entry.source) {
          throw new Error('A reviewed script or case changed. Review it again. No test was run.');
        }
        reviewedScripts.set(testCase.id, entry.source);
      }
    }
    let reviewedTarget: TestTarget | undefined;
    if (input.reviewedCommand) {
      const reviewed = input.reviewedCommand;
      const current = cases[0];
      if (input.suiteId || cases.length !== 1 || !current || !['cli', 'vitest', 'playwright'].includes(current.kind)
        || path.resolve(reviewed.libraryRoot) !== path.resolve(root) || !isDeepStrictEqual(current, reviewed.testCase)
        || input.targetId !== current.targetId) {
        throw new Error('The reviewed case or library changed. Refresh and review it again. No test was run.');
      }
      reviewedTarget = current.targetId ? getTestTarget(root, current.targetId) : undefined;
      if ((current.targetId && !reviewedTarget) || !isDeepStrictEqual(reviewedTarget, reviewed.target)) {
        throw new Error('The reviewed target changed or is missing. Refresh and review it again. No test was run.');
      }
    }
    const matrix = expandSuiteMatrix(cases, suite?.jobs);

    const startedAt = new Date().toISOString();
    const t0 = Date.now();
    const run: TestRun = {
      id: makeTestingId('RUN'),
      suiteId: suite?.id,
      suiteName: suite?.name ?? input.suiteName ?? (cases.length === 1 ? cases[0]!.title : 'Ad-hoc Run'),
      targetId: suite?.targetId ?? input.targetId,
      status: 'running',
      startedAt,
      durationMs: 0,
      counts: { total: matrix.length, passed: 0, failed: 0, skipped: 0, blocked: 0, error: 0 },
      tierBreakdown: { algorithmic: 0, computerUseLocal: 0, computerUseFrontier: 0 },
      estimatedTokens: 0,
      results: [],
    };

    const active: ActiveRun = { run, cancelled: false, reviewedScripts };
    activeRuns.set(run.id, active);
    saveTestRun(root, run);
    emitProgress(run);

    let executionError: string | undefined;
    try {
      for (const entry of matrix) {
        const tc = entry.job ? applyJobToCase(entry.testCase, entry.job) : entry.testCase;
        if (active.cancelled || executionError) {
          const now = new Date().toISOString();
          run.results.push({
            caseId: tc.id,
            caseTitle: tc.title,
            kind: tc.kind,
            tier: tc.tier,
            status: 'skipped',
            startedAt: now,
            endedAt: now,
            durationMs: 0,
            summary: executionError
              ? 'Not run: the run was aborted after an unexpected execution error.'
              : 'Skipped because run was stopped.',
            ...(entry.job ? { jobName: entry.job.name } : {}),
            assertions: [],
            artifacts: [],
          });
          continue;
        }

        const caseStartedAt = new Date().toISOString();
        let result: TestCaseResult;
        try {
          const targetId = tc.targetId ?? suite?.targetId ?? input.targetId;
          const target = input.reviewedCommand ? reviewedTarget : targetId ? getTestTarget(root, targetId) : undefined;
          result = stampCaseIdentity(await executeSingleCase(root, run.id, tc, target, active), tc);
        } catch (err) {
          executionError = err instanceof Error ? err.message : String(err);
          result = stampCaseIdentity({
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
        if (entry.job) result.jobName = entry.job.name;
        if (!result.rerunCommand) {
          result.rerunCommand = buildRerunCommand(root, { caseId: tc.id });
        }
        run.results.push(result);

        const summary = summarizeResults(run.results);
        run.counts = { ...summary.counts, total: matrix.length };
        run.tierBreakdown = summary.tierBreakdown;
        run.durationMs = Date.now() - t0;
        saveTestRun(root, run);
        emitProgress(run);

        if ((suite?.stopOnFailure || input.stopOnFailure) && (result.status === 'failed' || result.status === 'error')) {
          active.cancelled = true;
        }
      }

      const finalSummary = summarizeResults(run.results);
      run.counts = finalSummary.counts;
      run.tierBreakdown = finalSummary.tierBreakdown;
      run.endedAt = new Date().toISOString();
      run.durationMs = Date.now() - t0;
      run.rerunCommand = buildRerunCommand(root, {
        suiteId: suite?.id,
        caseId: !suite && cases.length === 1 ? cases[0]?.id : undefined,
      });
      if (scriptCases.length) run.rerunCommand += ' --approve-library-scripts';
      run.diffFromLastPass = computeRunDiffFromLastPass(run, listTestRuns(root, 30));
      const reportTarget = run.targetId ? getTestTarget(root, run.targetId) : undefined;
      run.buildMetadata = {
        ...run.buildMetadata,
        profileName: reportTarget?.profileName,
        templateName: reportTarget?.templateName,
        runnerConfig: run.buildMetadata?.runnerConfig ?? 'desktop',
      };
      run.status = executionError ? 'error' : getRunVerdict(run.counts, active.cancelled);
      saveTestRun(root, run);
      if (suite?.purpose === 'release') writeReleaseNote(root, run);
      emitProgress(run);
      return run;
    } catch (err) {
      // Failures inside a case are recorded by the per-case catch, so this is a run-level
      // (selection bookkeeping or finalisation) failure. Never leave the run 'running' or green.
      const message = err instanceof Error ? err.message : String(err);
      const now = new Date().toISOString();
      for (const entry of matrix.slice(run.results.length)) {
        const tc = entry.job ? applyJobToCase(entry.testCase, entry.job) : entry.testCase;
        run.results.push({
          caseId: tc.id,
          caseTitle: tc.title,
          kind: tc.kind,
          tier: tc.tier,
          status: 'skipped',
          startedAt: now,
          endedAt: now,
          durationMs: 0,
          summary: 'Not run: the run was aborted after an unexpected run-level error.',
          ...(entry.job ? { jobName: entry.job.name } : {}),
          assertions: [],
          artifacts: [],
        });
      }
      run.results.push({
        caseId: 'ATF-RUN',
        caseTitle: 'ATF run setup and finalisation',
        kind: 'cli',
        tier: 'algorithmic',
        status: 'error',
        failureCategory: 'infra_failure',
        startedAt: run.startedAt,
        endedAt: now,
        durationMs: Date.now() - t0,
        errorMessage: `Unexpected run error: ${message}`,
        assertions: [],
        artifacts: [],
      });
      const summary = summarizeResults(run.results);
      run.counts = { ...summary.counts, total: Math.max(summary.counts.total, matrix.length) };
      run.tierBreakdown = summary.tierBreakdown;
      run.status = 'error';
      run.endedAt = now;
      run.durationMs = Date.now() - t0;
      try {
        saveTestRun(root, run);
        emitProgress(run);
      } catch (persistErr) {
        const persistMessage = persistErr instanceof Error ? persistErr.message : String(persistErr);
        console.error(`Run ${run.id} failed (${message}) and its error status could not be saved: ${persistMessage}`);
      }
      throw err;
    } finally {
      activeRuns.delete(run.id);
    }
  },
};
