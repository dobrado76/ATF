import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {
  compareRgbaBuffers,
  compileTraceToFlow,
  deleteTestFlow,
  evaluateJsonAssertions,
  exportFlowToPlaywright,
  findStartNode,
  getTestFlow,
  getTestTarget,
  getVisualBaseline,
  interpolateTemplate,
  listTestFlows,
  makeTestingId,
  nextEdgesForNode,
  compileUiaRecordingToFlow,
  listUiObjects,
  expandDataRows,
  buildFlowRowRerunCommand,
  nxCaseFromFlowNode,
  planViewportPick,
  planWindowSelection,
  reportViewportPick,
  queryNxActiveSelection,
  executeNxHttpRpc,
  NX_COMMAND_CATALOG,
  saveTestFlow,
  saveVisualBaselineMeta,
  seedNxLaunchExamples,
  type TestFlow,
  type TestFlowNode,
  type TestFlowNodeResult,
  type TestFlowRun,
  type TestTarget,
} from '@mmg/domain/testing';
import { libraryService } from '../libraryService.js';
import { computerUseService } from '../workforce/computerUseService.js';
import { runNxAdapterCase } from './nxAdapterService.js';
import {
  capturePrimaryScreenPng,
  checkUnexpectedWindowsModal,
  dragScreenPoints,
  executeWindowsUiaAction,
  clickScreenPoint,
  readWindowsUiaProperties,
} from './windowsUiaDriver.js';

export type FlowProgressListener = (run: TestFlowRun) => void;

type ActiveFlowRun = {
  run: TestFlowRun;
  cancelled: boolean;
  activeChild?: ChildProcess;
};

type PlaywrightPageLike = {
  goto: (url: string, opts?: Record<string, unknown>) => Promise<unknown>;
  locator: (selector: string) => {
    click: (opts?: Record<string, unknown>) => Promise<void>;
    fill: (value: string, opts?: Record<string, unknown>) => Promise<void>;
    isVisible: () => Promise<boolean>;
    innerText: () => Promise<string>;
  };
  keyboard: { press: (key: string) => Promise<void> };
  screenshot: (opts?: Record<string, unknown>) => Promise<Buffer>;
  evaluate: <T>(fn: () => T) => Promise<T>;
};

type PlaywrightBrowserLike = {
  newContext: () => Promise<{ newPage: () => Promise<PlaywrightPageLike>; close: () => Promise<void> }>;
  close: () => Promise<void>;
};

const activeFlowRuns = new Map<string, ActiveFlowRun>();
const listeners = new Set<FlowProgressListener>();

function emit(run: TestFlowRun): void {
  const snapshot: TestFlowRun = {
    ...run,
    variables: { ...run.variables },
    nodeResults: { ...run.nodeResults },
    executionOrder: [...run.executionOrder],
  };
  for (const listener of listeners) {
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

async function runCliNode(
  node: TestFlowNode,
  target: TestTarget | undefined,
  vars: Record<string, unknown>,
  active: ActiveFlowRun,
): Promise<TestFlowNodeResult> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const cmd = interpolateTemplate(node.config.command ?? '', vars).trim();
  if (!cmd) {
    return {
      nodeId: node.id,
      nodeLabel: node.label,
      kind: node.kind,
      status: 'error',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: 'CLI command is empty.',
    };
  }
  const cwd = node.config.workingDirectory?.trim() || target?.workingDirectory?.trim() || process.cwd();
  const timeoutMs = node.config.timeoutMs ?? 60_000;

  return await new Promise<TestFlowNodeResult>((resolve) => {
    const child = spawn(cmd, { cwd, env: { ...process.env, ...(target?.env ?? {}) }, shell: true, windowsHide: true });
    active.activeChild = child;
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.stdout?.on('data', (c: Buffer) => { if (stdout.length < 16_000) stdout += c.toString('utf8'); });
    child.stderr?.on('data', (c: Buffer) => { if (stderr.length < 16_000) stderr += c.toString('utf8'); });

    child.on('close', (code) => {
      clearTimeout(timer);
      active.activeChild = undefined;
      const passed = !timedOut && !active.cancelled && code === 0;
      const output = { exitCode: code ?? -1, stdout: stdout.trim(), stderr: stderr.trim() };
      if (node.config.outputVar) vars[node.config.outputVar] = output;
      resolve({
        nodeId: node.id,
        nodeLabel: node.label,
        kind: node.kind,
        status: active.cancelled ? 'skipped' : timedOut ? 'error' : passed ? 'passed' : 'failed',
        startedAt,
        endedAt: new Date().toISOString(),
        durationMs: Date.now() - t0,
        summary: `Exit ${code ?? -1}`,
        errorMessage: passed ? undefined : stderr.trim() || `Exited with code ${code ?? -1}`,
        output,
      });
    });
  });
}

async function runHttpNode(
  node: TestFlowNode,
  vars: Record<string, unknown>,
): Promise<TestFlowNodeResult> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const method = node.config.method ?? 'GET';
  const url = interpolateTemplate(node.config.url ?? '', vars).trim();
  if (!url) {
    return {
      nodeId: node.id,
      nodeLabel: node.label,
      kind: node.kind,
      status: 'error',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: 'URL is empty.',
    };
  }
  try {
    const body = node.config.body ? interpolateTemplate(node.config.body, vars) : undefined;
    const res = await fetch(url, {
      method,
      headers: node.config.headers,
      body: method !== 'GET' ? body : undefined,
    });
    const text = await res.text();
    let json: unknown = undefined;
    try {
      json = JSON.parse(text);
    } catch {
      // Non-JSON response is fine.
    }
    const output = { status: res.status, ok: res.ok, text, json };
    if (node.config.outputVar) vars[node.config.outputVar] = output;
    const passed =
      typeof node.config.expectedStatus === 'number'
        ? res.status === node.config.expectedStatus
        : res.ok;
    return {
      nodeId: node.id,
      nodeLabel: node.label,
      kind: node.kind,
      status: passed ? 'passed' : 'failed',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      summary: `${method} ${url} → ${res.status}`,
      errorMessage: passed ? undefined : `Expected ${node.config.expectedStatus ?? '2xx'}, got ${res.status}`,
      output,
    };
  } catch (err) {
    return {
      nodeId: node.id,
      nodeLabel: node.label,
      kind: node.kind,
      status: 'error',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

async function runFlowiseBridgeNode(
  node: TestFlowNode,
  vars: Record<string, unknown>,
): Promise<TestFlowNodeResult> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  const endpoint = interpolateTemplate(node.config.endpointUrl ?? '', vars).trim();
  if (!endpoint) {
    return {
      nodeId: node.id,
      nodeLabel: node.label,
      kind: node.kind,
      status: 'error',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: 'Flowise / Webhook endpointUrl is required.',
    };
  }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (node.config.apiKey?.trim()) {
      headers.Authorization = `Bearer ${node.config.apiKey.trim()}`;
    }
    const payload = node.config.payloadTemplate?.trim()
      ? interpolateTemplate(node.config.payloadTemplate, vars)
      : JSON.stringify({
          question: interpolateTemplate(node.config.questionTemplate ?? '', vars),
          overrideConfig: { vars },
        });

    const res = await fetch(endpoint, { method: 'POST', headers, body: payload });
    const text = await res.text();
    let json: unknown = undefined;
    try {
      json = JSON.parse(text);
    } catch {
      // Plain text webhook response
    }
    const output = { status: res.status, text, json };
    if (node.config.outputVar) vars[node.config.outputVar] = output;
    return {
      nodeId: node.id,
      nodeLabel: node.label,
      kind: node.kind,
      status: res.ok ? 'passed' : 'failed',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      summary: `POST ${endpoint} → ${res.status}`,
      errorMessage: res.ok ? undefined : `Webhook returned ${res.status}`,
      output,
    };
  } catch (err) {
    return {
      nodeId: node.id,
      nodeLabel: node.label,
      kind: node.kind,
      status: 'error',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

async function runBrowserActionNode(
  node: TestFlowNode,
  vars: Record<string, unknown>,
  ensurePage: () => Promise<PlaywrightPageLike>,
): Promise<TestFlowNodeResult> {
  const startedAt = new Date().toISOString();
  const t0 = Date.now();
  try {
    const page = await ensurePage();
    const op = node.config.browserOp ?? 'navigate';
    const selector = interpolateTemplate(node.config.selector ?? '', vars);
    const val = interpolateTemplate(node.config.value ?? node.config.url ?? '', vars);

    if (op === 'navigate') {
      await page.goto(val, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    } else if (op === 'click') {
      await page.locator(selector).click({ timeout: 15_000 });
    } else if (op === 'fill') {
      await page.locator(selector).fill(val, { timeout: 15_000 });
    } else if (op === 'press') {
      await page.keyboard.press(val || 'Enter');
    } else if (op === 'assert_visible') {
      const visible = await page.locator(selector).isVisible();
      if (!visible) throw new Error(`Locator "${selector}" is not visible.`);
    } else if (op === 'assert_text') {
      const text = await page.locator(selector).innerText();
      const expected = interpolateTemplate(node.config.expectedText ?? val, vars);
      if (!text.includes(expected)) {
        throw new Error(`Expected "${selector}" to contain "${expected}", got "${text.slice(0, 120)}".`);
      }
    } else if (op === 'screenshot') {
      await page.screenshot();
    }

    return {
      nodeId: node.id,
      nodeLabel: node.label,
      kind: node.kind,
      status: 'passed',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      summary: `${op} ${selector || val}`.trim(),
    };
  } catch (err) {
    return {
      nodeId: node.id,
      nodeLabel: node.label,
      kind: node.kind,
      status: 'failed',
      startedAt,
      endedAt: new Date().toISOString(),
      durationMs: Date.now() - t0,
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

export const flowRunnerService = {
  onProgress(listener: FlowProgressListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  listFlows(): TestFlow[] {
    const root = libraryService.getRoot();
    return root ? listTestFlows(root) : [];
  },

  getFlow(id: string): TestFlow | undefined {
    const root = libraryService.getRoot();
    return root ? getTestFlow(root, id) : undefined;
  },

  saveFlow(input: Parameters<typeof saveTestFlow>[1]) {
    return saveTestFlow(requireRoot(), input);
  },

  deleteFlow(id: string): boolean {
    return deleteTestFlow(requireRoot(), id);
  },

  seedNxExamples(): { written: string[] } {
    return seedNxLaunchExamples(requireRoot());
  },

  exportPlaywright(flowId: string): string {
    const root = requireRoot();
    const flow = getTestFlow(root, flowId);
    if (!flow) throw new Error(`Unknown flow ${flowId}`);
    const target = flow.targetId ? getTestTarget(root, flow.targetId) : undefined;
    return exportFlowToPlaywright(flow, target);
  },

  stopRun(runId: string): boolean {
    const active = activeFlowRuns.get(runId);
    if (!active) return false;
    active.cancelled = true;
    active.activeChild?.kill();
    return true;
  },

  async runFlow(
    flowId: string,
    rowIndex?: number,
    startNodeId?: string,
    inputVars?: Record<string, string>,
  ): Promise<TestFlowRun> {
    const root = requireRoot();
    const flow = getTestFlow(root, flowId);
    if (!flow) throw new Error(`Unknown flow ${flowId}`);
    const expanded = expandDataRows(flow.dataColumns, flow.dataRows);
    const hasRows = Boolean(flow.dataRows?.length);
    if (hasRows && flow.dataRows!.length > 1 && rowIndex === undefined) {
      const rowResults: import('@mmg/domain/testing').TestFlowRowResult[] = [];
      let last!: TestFlowRun;
      for (const entry of expanded) {
        last = await flowRunnerService.runFlow(flowId, entry.index, startNodeId, inputVars);
        const failedNode = Object.values(last.nodeResults).find(
          (r) => r.status === 'failed' || r.status === 'error' || r.status === 'blocked',
        );
        rowResults.push({
          index: entry.index,
          label: entry.label,
          status: last.status,
          summary: failedNode?.errorMessage || failedNode?.summary || last.summary || last.status,
          rerunCommand: buildFlowRowRerunCommand(root, flow.id, entry.index),
        });
      }
      const failed = rowResults.find((r) => r.status !== 'passed');
      return {
        ...last,
        flowId: flow.id,
        flowName: flow.name,
        status: failed ? (failed.status === 'running' ? 'failed' : failed.status) : 'passed',
        summary: rowResults.map((r) => `${r.label}: ${r.status}`).join('; '),
        rowResults,
      };
    }
    const activeRow = hasRows ? expanded.find((r) => r.index === (rowIndex ?? 0)) : undefined;
    if (hasRows && !activeRow) throw new Error(`Flow "${flow.name}" has no data row ${rowIndex}.`);
    const target = flow.targetId ? getTestTarget(root, flow.targetId) : undefined;
    const start = findStartNode(flow);
    if (!start) throw new Error(`Flow "${flow.name}" has no Start node.`);

    const startedAt = new Date().toISOString();
    const t0 = Date.now();
    const vars: Record<string, unknown> = {
      ...(target?.baseUrl ? { baseUrl: target.baseUrl } : {}),
      ...flow.variables,
      ...(inputVars ?? {}),
      ...(activeRow?.row ?? {}),
    };

    const run: TestFlowRun = {
      id: makeTestingId('RUN'),
      flowId: flow.id,
      flowName: flow.name,
      status: 'running',
      startedAt,
      durationMs: 0,
      activeNodeId: start.id,
      variables: vars,
      nodeResults: {},
      executionOrder: [],
    };
    const active: ActiveFlowRun = { run, cancelled: false };
    activeFlowRuns.set(run.id, active);
    emit(run);

    let browser: PlaywrightBrowserLike | undefined;
    let page: PlaywrightPageLike | undefined;
    const ensurePage = async (): Promise<PlaywrightPageLike> => {
      if (page) return page;
      const mod = await import('@playwright/test');
      browser = (await mod.chromium.launch({ headless: true })) as unknown as PlaywrightBrowserLike;
      const ctx = await browser.newContext();
      page = await ctx.newPage();
      return page;
    };

    const byId = new Map(flow.nodes.map((n) => [n.id, n]));
    if (startNodeId && !byId.has(startNodeId)) {
      throw new Error(`Flow "${flow.name}" has no step ${startNodeId}.`);
    }
    const queue: string[] = [startNodeId && byId.has(startNodeId) ? startNodeId : start.id];
    const maxVisits = Math.max(50, flow.nodes.length * 4);
    let visits = 0;

    try {
      while (queue.length > 0 && !active.cancelled && visits < maxVisits) {
        const nodeId = queue.shift()!;
        const node = byId.get(nodeId);
        if (!node) continue;
        visits += 1;

        run.activeNodeId = node.id;
        run.executionOrder.push(node.id);
        run.nodeResults[node.id] = {
          nodeId: node.id,
          nodeLabel: node.label,
          kind: node.kind,
          status: 'running',
          startedAt: new Date().toISOString(),
          endedAt: new Date().toISOString(),
          durationMs: 0,
        };
        emit(run);

        let result: TestFlowNodeResult;
        let branchOutcome: boolean | undefined;

        const nodeStartIso = new Date().toISOString();
        const nodeT0 = Date.now();

        if (node.kind === 'start') {
          result = {
            nodeId: node.id,
            nodeLabel: node.label,
            kind: node.kind,
            status: 'passed',
            startedAt: nodeStartIso,
            endedAt: new Date().toISOString(),
            durationMs: 0,
            summary: 'Flow started',
          };
        } else if (node.kind === 'set_variable') {
          const name = node.config.varName?.trim();
          const val = interpolateTemplate(node.config.varValue ?? '', vars);
          if (name) vars[name] = val;
          result = {
            nodeId: node.id,
            nodeLabel: node.label,
            kind: node.kind,
            status: name ? 'passed' : 'error',
            startedAt: nodeStartIso,
            endedAt: new Date().toISOString(),
            durationMs: Date.now() - nodeT0,
            summary: name ? `${name} = ${val}` : 'Missing varName',
            errorMessage: name ? undefined : 'Variable name is required.',
          };
        } else if (node.kind === 'wait') {
          const ms = Math.max(0, Math.min(30_000, Number(node.config.waitMs) || 500));
          await new Promise((r) => setTimeout(r, ms));
          result = {
            nodeId: node.id,
            nodeLabel: node.label,
            kind: node.kind,
            status: 'passed',
            startedAt: nodeStartIso,
            endedAt: new Date().toISOString(),
            durationMs: Date.now() - nodeT0,
            summary: `Waited ${ms}ms`,
          };
        } else if (node.kind === 'http_request') {
          result = await runHttpNode(node, vars);
        } else if (node.kind === 'cli_command') {
          result = await runCliNode(node, target, vars, active);
        } else if (node.kind === 'browser_action') {
          result = await runBrowserActionNode(node, vars, ensurePage);
        } else if (node.kind === 'visual_diff') {
          try {
            const p = await ensurePage();
            const actualPng = await p.screenshot({ fullPage: false });
            const baselineId = (node.config.baselineId?.trim() || node.id).replace(/[^a-zA-Z0-9_-]/g, '');
            const existing = getVisualBaseline(root, baselineId);
            const baselinePngPath = path.join(root, 'testing', 'baselines', `${baselineId}.png`);
            if (!existing || !fs.existsSync(baselinePngPath)) {
              fs.mkdirSync(path.dirname(baselinePngPath), { recursive: true });
              fs.writeFileSync(baselinePngPath, actualPng);
              const meta = await sharp(actualPng).metadata();
              saveVisualBaselineMeta(root, {
                id: baselineId,
                name: node.label,
                screen: flow.name,
                imageRelativePath: `testing/baselines/${baselineId}.png`,
                width: meta.width ?? 1280,
                height: meta.height ?? 720,
                masks: [],
                approvedAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              });
              result = {
                nodeId: node.id,
                nodeLabel: node.label,
                kind: node.kind,
                status: 'passed',
                startedAt: nodeStartIso,
                endedAt: new Date().toISOString(),
                durationMs: Date.now() - nodeT0,
                summary: `Saved initial baseline "${baselineId}".`,
              };
            } else {
              const baseImg = await sharp(baselinePngPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
              const actImg = await sharp(actualPng)
                .resize(baseImg.info.width, baseImg.info.height)
                .ensureAlpha()
                .raw()
                .toBuffer();
              const cmp = compareRgbaBuffers(baseImg.data, actImg, baseImg.info.width, baseImg.info.height, {
                thresholdPct: node.config.thresholdPct ?? 0.5,
                masks: existing.masks,
              });
              if (!cmp.passed) {
                const diffPath = path.join(root, 'testing', 'baselines', `${baselineId}.diff.png`);
                await sharp(Buffer.from(cmp.diffRgba), {
                  raw: { width: baseImg.info.width, height: baseImg.info.height, channels: 4 },
                })
                  .png()
                  .toFile(diffPath);
              }
              result = {
                nodeId: node.id,
                nodeLabel: node.label,
                kind: node.kind,
                status: cmp.passed ? 'passed' : 'failed',
                startedAt: nodeStartIso,
                endedAt: new Date().toISOString(),
                durationMs: Date.now() - nodeT0,
                summary: `Visual diff: ${cmp.diffPct}% (budget <= ${cmp.thresholdPct}%)`,
                errorMessage: cmp.passed ? undefined : `Visual diff ${cmp.diffPct}% exceeded ${cmp.thresholdPct}%`,
              };
            }
          } catch (err) {
            result = {
              nodeId: node.id,
              nodeLabel: node.label,
              kind: node.kind,
              status: 'error',
              startedAt: nodeStartIso,
              endedAt: new Date().toISOString(),
              durationMs: Date.now() - nodeT0,
              errorMessage: err instanceof Error ? err.message : String(err),
            };
          }
        } else if (node.kind === 'a11y_audit') {
          try {
            const p = await ensurePage();
            const violations = await p.evaluate(() => {
              const issues: string[] = [];
              const doc = (globalThis as unknown as { document: { querySelectorAll: (s: string) => ArrayLike<Record<string, unknown>> } }).document;
              const buttons = Array.from(doc.querySelectorAll('button, a[href]'));
              for (const el of buttons) {
                const text = String(el.textContent ?? '').trim();
                const aria = typeof el.getAttribute === 'function' ? String((el.getAttribute as (k: string) => string | null)('aria-label') ?? '').trim() : '';
                const title = typeof el.getAttribute === 'function' ? String((el.getAttribute as (k: string) => string | null)('title') ?? '').trim() : '';
                if (!text && !aria && !title) issues.push('Button or link missing accessible name');
              }
              const imgs = Array.from(doc.querySelectorAll('img'));
              for (const img of imgs) {
                const alt = typeof img.getAttribute === 'function' ? (img.getAttribute as (k: string) => string | null)('alt') : null;
                if (alt === null) issues.push('Image missing alt attribute');
              }
              const inputs = Array.from(doc.querySelectorAll('input:not([type="hidden"]), select, textarea'));
              for (const inp of inputs) {
                const aria = typeof inp.getAttribute === 'function' ? String((inp.getAttribute as (k: string) => string | null)('aria-label') ?? '').trim() : '';
                const id = typeof inp.getAttribute === 'function' ? String((inp.getAttribute as (k: string) => string | null)('id') ?? '').trim() : '';
                const closestLabel = typeof inp.closest === 'function' ? (inp.closest as (s: string) => unknown)('label') : null;
                if (!aria && !closestLabel && !id) issues.push('Form control missing label or aria-label');
              }
              return issues;
            });
            const maxAllowed = node.config.maxViolations ?? 0;
            const passed = violations.length <= maxAllowed;
            if (node.config.outputVar) vars[node.config.outputVar] = { violations };
            result = {
              nodeId: node.id,
              nodeLabel: node.label,
              kind: node.kind,
              status: passed ? 'passed' : 'failed',
              startedAt: nodeStartIso,
              endedAt: new Date().toISOString(),
              durationMs: Date.now() - nodeT0,
              summary: `A11y audit: ${violations.length} violation(s) (max ${maxAllowed})`,
              errorMessage: passed ? undefined : violations.slice(0, 5).join('; '),
              output: violations,
            };
          } catch (err) {
            result = {
              nodeId: node.id,
              nodeLabel: node.label,
              kind: node.kind,
              status: 'error',
              startedAt: nodeStartIso,
              endedAt: new Date().toISOString(),
              durationMs: Date.now() - nodeT0,
              errorMessage: err instanceof Error ? err.message : String(err),
            };
          }
        } else if (node.kind === 'perf_budget') {
          const budgetMs = node.config.maxDurationMs ?? 2000;
          const elapsed = Date.now() - t0;
          const passed = elapsed <= budgetMs;
          result = {
            nodeId: node.id,
            nodeLabel: node.label,
            kind: node.kind,
            status: passed ? 'passed' : 'failed',
            startedAt: nodeStartIso,
            endedAt: new Date().toISOString(),
            durationMs: Date.now() - nodeT0,
            summary: `Elapsed ${elapsed}ms (budget <= ${budgetMs}ms)`,
            errorMessage: passed ? undefined : `Exceeded perf budget: ${elapsed}ms > ${budgetMs}ms`,
          };
        } else if (node.kind === 'windows_uia_action') {
          const modalWatch = await watchFlowModal(root, run.id, node, vars);
          if (modalWatch.blocked) {
            result = modalWatch.blocked;
          } else {
            const actRes = await executeWindowsUiaAction({
              windowTitlePattern: interpolateTemplate(node.config.windowTitlePattern ?? '', vars),
              locator: interpolateTemplate(node.config.uiaLocator ?? '', vars),
              action: node.config.uiaAction ?? 'invoke',
              value: node.config.uiaValue ? interpolateTemplate(node.config.uiaValue, vars) : undefined,
            });
            result = {
              nodeId: node.id,
              nodeLabel: node.label,
              kind: node.kind,
              status: actRes.ok ? 'passed' : 'failed',
              startedAt: nodeStartIso,
              endedAt: new Date().toISOString(),
              durationMs: Date.now() - nodeT0,
              summary: [modalWatch.note, actRes.message].filter(Boolean).join(' '),
              errorMessage: actRes.ok ? undefined : actRes.message,
              matchedControl: actRes.matchedControl,
              actual: modalWatch.dialogText,
            };
          }
        } else if (node.kind === 'windows_uia_checkpoint') {
          const modalWatch = await watchFlowModal(root, run.id, node, vars);
          if (modalWatch.blocked) {
            result = modalWatch.blocked;
          } else {
          const props = await readWindowsUiaProperties({
            windowTitlePattern: interpolateTemplate(node.config.windowTitlePattern ?? '', vars),
            locator: interpolateTemplate(node.config.uiaLocator ?? '', vars),
          });
          const ck = node.config.uiaCheckpointKind ?? 'exists';
          const expected = node.config.uiaExpected ?? node.config.uiaValue ?? '';
          let passed = false;
          let actual = '';
          if (ck === 'exists') {
            passed = props.exists;
            actual = props.exists ? 'present' : 'missing';
          } else if (ck === 'enabled') {
            passed = props.exists && props.isEnabled;
            actual = !props.exists ? 'missing' : props.isEnabled ? 'enabled' : 'disabled';
          } else if (ck === 'disabled') {
            passed = props.exists && !props.isEnabled;
            actual = !props.exists ? 'missing' : props.isEnabled ? 'enabled' : 'disabled';
          } else if (ck === 'name_equals') {
            passed = props.exists && props.name === expected;
            actual = props.name;
          } else if (ck === 'name_contains') {
            passed = props.exists && props.name.toLowerCase().includes(expected.toLowerCase());
            actual = props.name;
          } else if (ck === 'value_equals') {
            passed = props.exists && String(props.value ?? '') === expected;
            actual = String(props.value ?? '');
          } else if (ck === 'selected') {
            passed = props.exists && props.isSelected === true;
            actual = props.isSelected ? 'selected' : 'not selected';
          } else if (ck === 'closed') {
            passed = !props.exists;
            actual = props.exists ? 'still open' : 'closed';
          }
          const checkpointPassed = ck === 'closed' ? passed : props.ok && passed;
          result = {
            nodeId: node.id,
            nodeLabel: node.label,
            kind: node.kind,
            status: checkpointPassed ? 'passed' : 'failed',
            startedAt: nodeStartIso,
            endedAt: new Date().toISOString(),
            durationMs: Date.now() - nodeT0,
            summary: `${ck}: expected ${expected || ck}, actual ${actual}`,
            errorMessage: checkpointPassed ? undefined : props.message ?? `${ck} failed`,
            matchedControl: props.matchedControl,
            expected: expected || ck,
            actual,
          };
          }
        } else if (node.kind === 'subflow') {
          const childId = node.config.subflowId?.trim();
          if (!childId) {
            result = {
              nodeId: node.id,
              nodeLabel: node.label,
              kind: node.kind,
              status: 'error',
              startedAt: nodeStartIso,
              endedAt: new Date().toISOString(),
              durationMs: Date.now() - nodeT0,
              errorMessage: 'subflow node is missing subflowId.',
            };
          } else if (childId === flow.id) {
            result = {
              nodeId: node.id,
              nodeLabel: node.label,
              kind: node.kind,
              status: 'error',
              startedAt: nodeStartIso,
              endedAt: new Date().toISOString(),
              durationMs: Date.now() - nodeT0,
              errorMessage: 'A flow cannot invoke itself as a subflow.',
            };
          } else {
            const childRun = await flowRunnerService.runFlow(
              childId,
              undefined,
              undefined,
              readSubflowInputs(node.config.subflowInputsText, vars),
            );
            result = {
              nodeId: node.id,
              nodeLabel: node.label,
              kind: node.kind,
              status:
                childRun.status === 'passed'
                  ? 'passed'
                  : childRun.status === 'error'
                    ? 'error'
                    : childRun.status === 'blocked'
                      ? 'blocked'
                      : 'failed',
              startedAt: nodeStartIso,
              endedAt: new Date().toISOString(),
              durationMs: Date.now() - nodeT0,
              summary: `Subflow ${childRun.flowName}: ${childRun.status}`,
              errorMessage: childRun.status === 'passed' ? undefined : `Subflow ${childId} ${childRun.status}`,
            };
          }
        } else if (node.kind === 'nx_command') {
          const nxCase = nxCaseFromFlowNode(flow, node, vars);
          const nxRes = await runNxAdapterCase(root, run.id, nxCase, target);
          if (nxRes.modelSnapshot) vars.nxModel = nxRes.modelSnapshot;
          if (node.config.nxMode === 'http_rpc' && node.config.nxRpcUrl) {
            vars.nxRpcUrl = interpolateTemplate(node.config.nxRpcUrl, vars);
          }
          if (node.config.outputVar) vars[node.config.outputVar] = nxRes;
          const failedAssertion = nxRes.assertions.find((a) => !a.passed);
          result = {
            nodeId: node.id,
            nodeLabel: node.label,
            kind: node.kind,
            status: nxRes.status === 'passed' ? 'passed' : nxRes.status === 'error' ? 'error' : 'failed',
            startedAt: nodeStartIso,
            endedAt: new Date().toISOString(),
            durationMs: Date.now() - nodeT0,
            summary: nxRes.summary,
            errorMessage: nxRes.errorMessage,
            expected: failedAssertion?.expected,
            actual: failedAssertion?.actual,
          };
        } else if (node.kind === 'nx_viewport_pick') {
          const model = vars.nxModel as import('@mmg/domain/testing').StructuredModelSnapshot | undefined;
          if (!model?.entities) {
            result = {
              nodeId: node.id,
              nodeLabel: node.label,
              kind: node.kind,
              status: 'failed',
              startedAt: nodeStartIso,
              endedAt: new Date().toISOString(),
              durationMs: Date.now() - nodeT0,
              errorMessage: 'Viewport pick needs the model snapshot from the previous NX command.',
            };
          } else {
            const num = (value: number | undefined, fallback: number) =>
              typeof value === 'number' && Number.isFinite(value) ? value : fallback;
            const pickFilter = {
              memberType: interpolateTemplate(node.config.nxMemberType ?? '', vars) || undefined,
              openingId: interpolateTemplate(node.config.nxOpeningId ?? '', vars) || undefined,
              section: interpolateTemplate(node.config.nxSection ?? '', vars) || undefined,
            };
            const entityId = interpolateTemplate(node.config.nxEntityId ?? '', vars) || undefined;
            const transform = {
              worldMinX: num(node.config.nxWorldMinX, 0),
              worldMinY: num(node.config.nxWorldMinY, 0),
              worldMaxX: num(node.config.nxWorldMaxX, 1000),
              worldMaxY: num(node.config.nxWorldMaxY, 1000),
              viewportX: num(node.config.nxViewportX, 0),
              viewportY: num(node.config.nxViewportY, 0),
              viewportWidth: num(node.config.nxViewportWidth, 800),
              viewportHeight: num(node.config.nxViewportHeight, 600),
            };
            const windowMode = node.config.nxPickMode === 'window';
            const plan = windowMode
              ? planWindowSelection({
                  model,
                  entityId,
                  filter: pickFilter,
                  cornerA: { x: num(node.config.nxWorldX, 0), y: num(node.config.nxWorldY, 0) },
                  cornerB: { x: num(node.config.nxWorldX2, 0), y: num(node.config.nxWorldY2, 0) },
                  transform,
                })
              : planViewportPick({
                  model,
                  entityId,
                  filter: pickFilter,
                  point: { x: num(node.config.nxWorldX, 0), y: num(node.config.nxWorldY, 0) },
                  transform,
                });
            if (!plan.ok) {
              result = {
                nodeId: node.id,
                nodeLabel: node.label,
                kind: node.kind,
                status: 'failed',
                startedAt: nodeStartIso,
                endedAt: new Date().toISOString(),
                durationMs: Date.now() - nodeT0,
                errorMessage: plan.message,
              };
            } else if (!node.config.nxPerformClick) {
              const report = reportViewportPick({
                performClick: false,
                expectedEntityId: plan.entityId,
                screenX: plan.screenX,
                screenY: plan.screenY,
              });
              const windowNote =
                windowMode && 'screenX2' in plan
                  ? ` Window corners project to (${plan.screenX}, ${plan.screenY}) and (${plan.screenX2}, ${plan.screenY2}).`
                  : '';
              result = {
                nodeId: node.id,
                nodeLabel: node.label,
                kind: node.kind,
                status: report.status,
                startedAt: nodeStartIso,
                endedAt: new Date().toISOString(),
                durationMs: Date.now() - nodeT0,
                summary: `${report.summary ?? ''}${windowNote}`,
                expected: report.expected,
                actual: report.actual,
              };
            } else {
              const snapError = await sendNxSnap(node, vars, run.id);
              const gesture = snapError
                ? { ok: false as const, message: snapError }
                : windowMode && 'screenX2' in plan
                  ? await dragScreenPoints(plan.screenX, plan.screenY, plan.screenX2, plan.screenY2)
                  : await clickScreenPoint(plan.screenX, plan.screenY);
              if (!gesture.ok) {
                result = {
                  nodeId: node.id,
                  nodeLabel: node.label,
                  kind: node.kind,
                  status: 'error',
                  startedAt: nodeStartIso,
                  endedAt: new Date().toISOString(),
                  durationMs: Date.now() - nodeT0,
                  errorMessage: gesture.message,
                  expected: plan.entityId,
                };
              } else {
                const rpcUrl =
                  interpolateTemplate(node.config.nxRpcUrl ?? '', vars) ||
                  (typeof vars.nxRpcUrl === 'string' ? vars.nxRpcUrl : '');
                const queried = rpcUrl
                  ? await queryNxActiveSelection(rpcUrl)
                  : {
                      ok: false as const,
                      error:
                        'Actual pick needs an NX JSON-RPC endpoint (nxRpcUrl) to read the active drawing selection after the click.',
                    };
                if (queried.ok) vars.nxSelection = queried.entityIds;
                const report = reportViewportPick({
                  performClick: true,
                  expectedEntityId: plan.entityId,
                  screenX: plan.screenX,
                  screenY: plan.screenY,
                  freshSelectionIds: queried.ok ? queried.entityIds : undefined,
                  queryError: queried.ok ? undefined : queried.error,
                });
                result = {
                  nodeId: node.id,
                  nodeLabel: node.label,
                  kind: node.kind,
                  status: report.status,
                  startedAt: nodeStartIso,
                  endedAt: new Date().toISOString(),
                  durationMs: Date.now() - nodeT0,
                  summary: report.summary,
                  errorMessage: report.errorMessage,
                  expected: report.expected,
                  actual: report.actual,
                };
              }
            }
            if (result && node.config.nxCapturePlot && (result.status === 'passed' || result.status === 'failed')) {
              const plot = await capturePlotBaseline(root, flow, node, run.id);
              result = {
                ...result,
                status: result.status === 'passed' && plot.status === 'failed' ? 'failed' : result.status,
                summary: [result.summary, plot.summary].filter(Boolean).join(' '),
                errorMessage: result.errorMessage ?? plot.errorMessage,
                screenshotRelativePath: plot.screenshotRelativePath ?? result.screenshotRelativePath,
              };
            }
          }
        } else if (node.kind === 'flowise_bridge') {
          result = await runFlowiseBridgeNode(node, vars);
        } else if (node.kind === 'assertion' || node.kind === 'branch') {
          const [checked] = evaluateJsonAssertions(vars, [
            {
              path: node.config.varPath ?? '',
              op: node.config.op ?? 'exists',
              expected: node.config.expected !== undefined ? interpolateTemplate(node.config.expected, vars) : undefined,
            },
          ]);
          const passed = Boolean(checked?.passed);
          if (node.kind === 'branch') branchOutcome = passed;
          result = {
            nodeId: node.id,
            nodeLabel: node.label,
            kind: node.kind,
            status: node.kind === 'branch' ? 'passed' : passed ? 'passed' : 'failed',
            startedAt: nodeStartIso,
            endedAt: new Date().toISOString(),
            durationMs: Date.now() - nodeT0,
            summary:
              node.kind === 'branch'
                ? `Branch → ${passed ? 'true' : 'false'}`
                : `${checked?.label ?? 'Assertion'} (${passed ? 'pass' : `actual: ${checked?.actual ?? ''}`})`,
            errorMessage: node.kind === 'assertion' && !passed ? `Expected ${checked?.expected}, got ${checked?.actual}` : undefined,
          };
        } else {
          // computer_use_charter — always HITL-gated
          const res = await computerUseService.requestSession({
            backend: node.config.backend ?? 'browser_playwright',
            employeeName: 'Computer Use Operator',
            reason: interpolateTemplate(node.config.goal ?? node.label, vars),
            initialUrl: target?.baseUrl,
            headless: false,
            policy: {
              approvedByHuman: false,
              maxSteps: node.config.maxSteps ?? 20,
              maxDurationMs: 180_000,
              targetWindowTitlePattern: node.config.targetWindowTitlePattern || target?.windowTitlePattern,
            },
          });
          result = {
            nodeId: node.id,
            nodeLabel: node.label,
            kind: node.kind,
            status: res.ok ? 'blocked' : 'error',
            startedAt: nodeStartIso,
            endedAt: new Date().toISOString(),
            durationMs: Date.now() - nodeT0,
            summary: res.ok ? `Session ${res.session.id} waiting for Approve on live banner.` : undefined,
            errorMessage: res.ok ? undefined : res.message,
            computerUseSessionId: res.ok ? res.session.id : undefined,
          };
        }

        run.nodeResults[node.id] = result;
        run.durationMs = Date.now() - t0;
        emit(run);

        if (result.status === 'failed' || result.status === 'error' || result.status === 'blocked') {
          break;
        }

        const nextEdges = nextEdgesForNode(flow, node.id, branchOutcome);
        for (const edge of nextEdges) {
          queue.push(edge.target);
        }
      }

      const values = Object.values(run.nodeResults);
      run.activeNodeId = undefined;
      run.endedAt = new Date().toISOString();
      run.durationMs = Date.now() - t0;
      run.status = active.cancelled
        ? 'stopped'
        : values.some((r) => r.status === 'error')
          ? 'error'
          : values.some((r) => r.status === 'failed')
            ? 'failed'
            : values.some((r) => r.status === 'blocked')
              ? 'blocked'
              : 'passed';
      emit(run);
      return run;
    } finally {
      activeFlowRuns.delete(run.id);
      try {
        await browser?.close();
      } catch {
        // Ignore cleanup errors.
      }
    }
  },

  compileTraceToFlow(input: {
    name: string;
    targetId?: string;
    steps: import('@mmg/domain/testing').ComputerUseTraceStep[];
  }) {
    const root = requireRoot();
    const compiled = compileTraceToFlow(input);
    const saved = saveTestFlow(root, compiled.flow);
    return {
      ok: saved.ok,
      flow: saved.ok ? saved.flow : undefined,
      warnings: compiled.warnings,
      playwrightCode: compiled.playwrightCode,
      errors: saved.ok ? undefined : saved.errors,
    };
  },

  compileUiaRecording(input: {
    name: string;
    events: import('@mmg/domain/testing').UiaRecordedEvent[];
  }) {
    const root = requireRoot();
    const compiled = compileUiaRecordingToFlow({
      name: input.name,
      events: input.events,
      objects: listUiObjects(root),
    });
    const saved = saveTestFlow(root, compiled.flow);
    return {
      ok: saved.ok,
      flow: saved.ok ? saved.flow : undefined,
      warnings: compiled.warnings,
      errors: saved.ok ? undefined : saved.errors,
    };
  },
};

function readSubflowInputs(text: string | undefined, vars: Record<string, unknown>): Record<string, string> {
  const inputs: Record<string, string> = {};
  for (const line of (text ?? '').split('\n')) {
    const idx = line.indexOf('=');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    if (!key) continue;
    inputs[key] = interpolateTemplate(line.slice(idx + 1).trim(), vars);
  }
  return inputs;
}

async function saveStepPng(libraryRoot: string, runId: string, nodeId: string, suffix: string): Promise<string | undefined> {
  const shot = await capturePrimaryScreenPng();
  if (!shot.ok) return undefined;
  const relative = `testing/runs/${runId}/artifacts/${nodeId}-${suffix}.png`;
  const abs = path.join(libraryRoot, 'testing', 'runs', runId, 'artifacts', `${nodeId}-${suffix}.png`);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, shot.png);
  return relative;
}

async function watchFlowModal(
  libraryRoot: string,
  runId: string,
  node: TestFlowNode,
  vars: Record<string, unknown>,
): Promise<{ blocked?: TestFlowNodeResult; note?: string; dialogText?: string }> {
  const title = interpolateTemplate(node.config.expectedDialogTitle ?? '', vars).trim();
  const button = interpolateTemplate(node.config.expectedDialogButton ?? '', vars).trim();
  const modal = await checkUnexpectedWindowsModal({
    expectedDialog: title && button ? { titlePattern: title, clickButton: button } : undefined,
  });
  if (modal.blocked) {
    const screenshotRelativePath = await saveStepPng(libraryRoot, runId, node.id, 'modal');
    const now = new Date().toISOString();
    return {
      blocked: {
        nodeId: node.id,
        nodeLabel: node.label,
        kind: node.kind,
        status: 'error',
        startedAt: now,
        endedAt: now,
        durationMs: 0,
        errorMessage: `Blocked by unexpected modal "${modal.dialogTitle ?? 'Dialog'}": ${modal.dialogText ?? ''}`,
        actual: modal.dialogText,
        screenshotRelativePath,
      },
      dialogText: modal.dialogText,
    };
  }
  if (modal.handledExpected) {
    return {
      note: `Dismissed "${modal.dialogTitle ?? title}".`,
      dialogText: modal.dialogText,
    };
  }
  return {};
}

async function sendNxSnap(node: TestFlowNode, vars: Record<string, unknown>, runId: string): Promise<string | undefined> {
  const snap = node.config.nxSnap;
  if (!snap || snap === 'none') return undefined;
  if (!NX_COMMAND_CATALOG.some((entry) => entry.command === 'NX_SET_SNAP')) {
    return 'NX has no NX_SET_SNAP command; the snap was not applied.';
  }
  const rpcUrl =
    interpolateTemplate(node.config.nxRpcUrl ?? '', vars) || (typeof vars.nxRpcUrl === 'string' ? vars.nxRpcUrl : '');
  if (!rpcUrl) {
    return 'NX has no NX_SET_SNAP command; the snap was not applied.';
  }
  const sent = await executeNxHttpRpc(
    rpcUrl,
    {
      mode: 'http_rpc',
      rpcUrl,
      drawingFile: 'active',
      actions: [{ op: 'set_snap', command: 'NX_SET_SNAP', args: { mode: snap } }],
    },
    { runId, caseId: node.id, attemptId: node.id, workDir: os.tmpdir() },
  );
  if (!sent.ok) {
    return sent.error.includes('NX_SET_SNAP') ? sent.error : `NX has no NX_SET_SNAP command; the snap was not applied. ${sent.error}`;
  }
  return undefined;
}

async function capturePlotBaseline(
  libraryRoot: string,
  flow: TestFlow,
  node: TestFlowNode,
  runId: string,
): Promise<{ status: 'passed' | 'failed'; summary: string; errorMessage?: string; screenshotRelativePath?: string }> {
  const shot = await capturePrimaryScreenPng();
  if (!shot.ok) {
    return { status: 'failed', summary: shot.message, errorMessage: shot.message };
  }
  const screenshotRelativePath = `testing/runs/${runId}/artifacts/${node.id}-plot.png`;
  const shotAbs = path.join(libraryRoot, 'testing', 'runs', runId, 'artifacts', `${node.id}-plot.png`);
  fs.mkdirSync(path.dirname(shotAbs), { recursive: true });
  fs.writeFileSync(shotAbs, shot.png);
  const baselineId = `nx-plot-${flow.id}-${node.id}`.replace(/[^a-zA-Z0-9_-]/g, '');
  const baselinePngPath = path.join(libraryRoot, 'testing', 'baselines', `${baselineId}.png`);
  const existing = getVisualBaseline(libraryRoot, baselineId);
  if (!existing || !fs.existsSync(baselinePngPath)) {
    fs.mkdirSync(path.dirname(baselinePngPath), { recursive: true });
    fs.writeFileSync(baselinePngPath, shot.png);
    const meta = await sharp(shot.png).metadata();
    saveVisualBaselineMeta(libraryRoot, {
      id: baselineId,
      name: node.label,
      screen: flow.name,
      imageRelativePath: `testing/baselines/${baselineId}.png`,
      width: meta.width ?? 1280,
      height: meta.height ?? 720,
      masks: [],
      approvedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    return {
      status: 'passed',
      summary: `Saved plot baseline "${baselineId}". Approve overwrites it.`,
      screenshotRelativePath,
    };
  }
  const baseImg = await sharp(baselinePngPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const actImg = await sharp(shot.png).resize(baseImg.info.width, baseImg.info.height).ensureAlpha().raw().toBuffer();
  const cmp = compareRgbaBuffers(baseImg.data, actImg, baseImg.info.width, baseImg.info.height, {
    thresholdPct: 0.5,
    masks: existing.masks,
  });
  return {
    status: cmp.passed ? 'passed' : 'failed',
    summary: `Plot diff: ${cmp.diffPct}% (budget <= ${cmp.thresholdPct}%).`,
    errorMessage: cmp.passed ? undefined : `Plot diff ${cmp.diffPct}% exceeded ${cmp.thresholdPct}%`,
    screenshotRelativePath,
  };
}
