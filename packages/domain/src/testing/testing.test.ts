import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeTestingAnalytics,
  deleteTestCase,
  deleteTestSuite,
  deleteTestTarget,
  evaluateJsonAssertions,
  listTestCases,
  listTestRuns,
  listTestSuites,
  listTestTargets,
  saveTestCase,
  saveTestRun,
  saveTestSuite,
  saveTestTarget,
  summarizeResults,
  toJUnitXml,
  toMarkdownReport,
  type TestRun,
} from './index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempRoot(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-testing-'));
  tempDirs.push(dir);
  return dir;
}

describe('testing domain store & validation', () => {
  it('creates, lists, updates, and deletes targets, cases, and suites', () => {
    const root = tempRoot();

    const badTarget = saveTestTarget(root, { name: 'Web', kind: 'web' });
    expect(badTarget.ok).toBe(false);

    const tgt = saveTestTarget(root, {
      name: 'Local Web App',
      kind: 'web',
      baseUrl: 'http://127.0.0.1:3000',
    });
    expect(tgt.ok).toBe(true);
    if (!tgt.ok) return;
    expect(listTestTargets(root)).toHaveLength(1);

    const tc = saveTestCase(root, {
      title: 'Health endpoint returns ok',
      folder: 'API / Smoke',
      kind: 'http_api',
      targetId: tgt.target.id,
      httpRequest: {
        method: 'GET',
        path: '/health',
        expectedStatus: 200,
        jsonAssertions: [{ path: 'status', op: 'equals', expected: 'ok' }],
      },
    });
    expect(tc.ok).toBe(true);
    if (!tc.ok) return;
    expect(tc.testCase.tier).toBe('algorithmic');
    expect(listTestCases(root)).toHaveLength(1);

    const suite = saveTestSuite(root, {
      name: 'Smoke Suite',
      targetId: tgt.target.id,
      caseIds: [tc.testCase.id, tc.testCase.id],
    });
    expect(suite.ok).toBe(true);
    if (!suite.ok) return;
    expect(suite.suite.caseIds).toEqual([tc.testCase.id]);
    expect(listTestSuites(root)).toHaveLength(1);

    expect(deleteTestSuite(root, suite.suite.id)).toBe(true);
    expect(deleteTestCase(root, tc.testCase.id)).toBe(true);
    expect(deleteTestTarget(root, tgt.target.id)).toBe(true);
    expect(listTestTargets(root)).toHaveLength(0);
  });

  it('blocks case deletion while a suite references it or a suite cannot be read', () => {
    const root = tempRoot();
    const tc = saveTestCase(root, { id: 'TC-GUARD', title: 'Guarded case', kind: 'cli', command: 'echo test' });
    if (!tc.ok) throw new Error(tc.errors.join(' '));
    const suite = saveTestSuite(root, { name: 'Guard suite', caseIds: [tc.testCase.id] });
    if (!suite.ok) throw new Error(suite.errors.join(' '));
    expect(deleteTestCase(root, tc.testCase.id)).toBe(false);
    expect(listTestCases(root)).toHaveLength(1);
    expect(deleteTestSuite(root, suite.suite.id)).toBe(true);
    const corrupt = path.join(root, 'testing', 'suites', 'broken.json');
    fs.writeFileSync(corrupt, '{invalid');
    expect(deleteTestCase(root, tc.testCase.id)).toBe(false);
    expect(listTestCases(root)).toHaveLength(1);
    fs.unlinkSync(corrupt);
    expect(deleteTestCase(root, tc.testCase.id)).toBe(true);
  });

  it('evaluates JSON dot-path assertions accurately', () => {
    const payload = { ok: true, data: { items: [{ id: 42, label: 'alpha-beta' }] }, count: 5 };
    const results = evaluateJsonAssertions(payload, [
      { path: 'ok', op: 'equals', expected: true },
      { path: 'data.items.0.id', op: 'equals', expected: 42 },
      { path: 'data.items.0.label', op: 'contains', expected: 'beta' },
      { path: 'data.items', op: 'not_empty' },
      { path: 'count', op: 'gt', expected: 3 },
      { path: 'count', op: 'lt', expected: 2 },
      { path: 'missing.field', op: 'exists' },
    ]);
    expect(results.map((r) => r.passed)).toEqual([true, true, true, true, true, false, false]);
  });

  it('exports JUnit XML, Markdown, and computes flake & 80/15/5 analytics', () => {
    const root = tempRoot();
    const makeRun = (id: string, startedAt: string, status1: 'passed' | 'failed'): TestRun => {
      const results = [
        {
          caseId: 'TC-1',
          caseTitle: 'Login flow',
          kind: 'playwright' as const,
          tier: 'algorithmic' as const,
          status: status1,
          startedAt,
          endedAt: startedAt,
          durationMs: 420,
          errorMessage: status1 === 'failed' ? 'Button not visible' : undefined,
          assertions: [{ label: 'Heading visible', passed: status1 === 'passed' }],
          artifacts: [],
        },
        {
          caseId: 'TC-2',
          caseTitle: 'Canvas drag',
          kind: 'computer_use' as const,
          tier: 'computer_use_local' as const,
          status: 'passed' as const,
          startedAt,
          endedAt: startedAt,
          durationMs: 1200,
          assertions: [],
          artifacts: [],
        },
      ];
      const { counts, tierBreakdown } = summarizeResults(results);
      return {
        id,
        suiteName: 'Core Regression',
        status: status1 === 'failed' ? 'failed' : 'passed',
        startedAt,
        endedAt: startedAt,
        durationMs: 1620,
        counts,
        tierBreakdown,
        estimatedTokens: 0,
        results,
      };
    };

    const r1 = makeRun('RUN-1', '2026-12-13T01:00:00.000Z', 'passed');
    const r2 = makeRun('RUN-2', '2026-12-13T02:00:00.000Z', 'failed');
    const r3 = makeRun('RUN-3', '2026-12-13T03:00:00.000Z', 'passed');
    saveTestRun(root, r1);
    saveTestRun(root, r2);
    saveTestRun(root, r3);

    const runs = listTestRuns(root);
    expect(runs.map((r) => r.id)).toEqual(['RUN-3', 'RUN-2', 'RUN-1']);

    const xml = toJUnitXml(r2);
    expect(xml).toContain('<testsuite name="Core Regression" tests="2" failures="1"');
    expect(xml).toContain('Button not visible');

    const md = toMarkdownReport(r2);
    expect(md).toContain('# Test Run — Core Regression');
    expect(md).toContain('| Login flow | playwright | algorithmic | failed |');

    const analytics = computeTestingAnalytics(runs);
    expect(analytics.totalRuns).toBe(3);
    expect(analytics.tierShare.algorithmicPct).toBe(50);
    expect(analytics.tierShare.computerUseLocalPct).toBe(50);
    expect(analytics.flakyCases).toHaveLength(1);
    expect(analytics.flakyCases[0]?.caseId).toBe('TC-1');
    expect(analytics.flakyCases[0]?.flakeScore).toBe(1);
  });
});
