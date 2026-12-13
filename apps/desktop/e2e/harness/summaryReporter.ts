import fs from 'node:fs';
import path from 'node:path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { classifyFailure, FAILURE_HINTS, firstErrorLine, type FailureClass } from './classify.js';
import { resultsRoot } from './env.js';
import { appendHistory } from './history.js';

export type SummaryTest = {
  id: string;
  title: string;
  file: string;
  tags: string[];
  status: TestResult['status'];
  durationMs: number;
  retry: number;
  classification?: FailureClass;
  hint?: string;
  error?: string;
  attachments: Array<{ name: string; path?: string }>;
};

export type Summary = {
  runId: string;
  startedAt: string;
  finishedAt: string;
  status: FullResult['status'];
  totals: { passed: number; failed: number; skipped: number; flaky: number; timedOut: number; interrupted: number };
  durationMs: number;
  byClassification: Partial<Record<FailureClass, number>>;
  tests: SummaryTest[];
};

function relativeFile(file: string): string {
  return path.relative(path.resolve(resultsRoot, '..', '..'), file).replaceAll('\\', '/');
}

function tagsFor(test: TestCase): string[] {
  const fromApi = (test as unknown as { tags?: string[] }).tags ?? [];
  const fromTitle = test.title.match(/@[\w-]+/g) ?? [];
  return [...new Set([...fromApi, ...fromTitle])];
}

export default class SummaryReporter implements Reporter {
  private started = new Date();
  private results = new Map<string, SummaryTest>();

  onTestEnd(test: TestCase, result: TestResult): void {
    const error = result.errors[0];
    const failed = result.status === 'failed' || result.status === 'timedOut' || result.status === 'interrupted';
    const classification = failed ? classifyFailure(error?.message ?? '', error?.stack ?? '') : undefined;
    this.results.set(test.id, {
      id: test.id,
      title: test.titlePath().slice(1).join(' › '),
      file: relativeFile(test.location.file),
      tags: tagsFor(test),
      status: result.status,
      durationMs: result.duration,
      retry: result.retry,
      ...(classification ? { classification, hint: FAILURE_HINTS[classification] } : {}),
      ...(failed && error ? { error: firstErrorLine(error.message ?? '') } : {}),
      attachments: result.attachments.map((item) => ({ name: item.name, ...(item.path ? { path: item.path } : {}) })),
    });
  }

  onEnd(result: FullResult): void {
    const tests = [...this.results.values()];
    const totals = { passed: 0, failed: 0, skipped: 0, flaky: 0, timedOut: 0, interrupted: 0 };
    const byClassification: Summary['byClassification'] = {};
    for (const item of tests) {
      if (item.status === 'passed') totals[item.retry > 0 ? 'flaky' : 'passed'] += 1;
      else if (item.status === 'skipped') totals.skipped += 1;
      else if (item.status === 'timedOut') totals.timedOut += 1;
      else if (item.status === 'interrupted') totals.interrupted += 1;
      else totals.failed += 1;
      if (item.classification) byClassification[item.classification] = (byClassification[item.classification] ?? 0) + 1;
    }
    const summary: Summary = {
      runId: process.env.MMG_E2E_RUN_ID ?? 'adhoc',
      startedAt: this.started.toISOString(),
      finishedAt: new Date().toISOString(),
      status: result.status,
      totals,
      durationMs: result.duration,
      byClassification,
      tests,
    };
    fs.mkdirSync(resultsRoot, { recursive: true });
    fs.writeFileSync(path.join(resultsRoot, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
    fs.writeFileSync(path.join(resultsRoot, 'summary.md'), renderSummaryMarkdown(summary), 'utf8');
    appendHistory(summary);
  }
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

export function renderSummaryMarkdown(summary: Summary): string {
  const failing = summary.tests.filter((item) => item.classification);
  const lines = [
    `# E2E summary — ${summary.runId}`,
    '',
    `Status: **${summary.status}** · ${summary.totals.passed} passed · ${summary.totals.failed + summary.totals.timedOut} failed · ${summary.totals.flaky} flaky · ${summary.totals.skipped} skipped · ${seconds(summary.durationMs)}`,
    '',
  ];
  if (failing.length) {
    lines.push('## Failures', '');
    for (const item of failing) {
      lines.push(`### ${item.title}`, '');
      lines.push(`- File: \`${item.file}\``);
      lines.push(`- Classification: **${item.classification}** — ${item.hint}`);
      if (item.error) lines.push(`- Error: \`${item.error.replaceAll('`', "'")}\``);
      for (const attachment of item.attachments.filter((entry) => entry.path)) {
        lines.push(`- ${attachment.name}: \`${attachment.path}\``);
      }
      lines.push('');
    }
  }
  lines.push('## All tests', '', '| Status | Duration | Test | Tags |', '| --- | --- | --- | --- |');
  for (const item of summary.tests) {
    lines.push(`| ${item.status}${item.classification ? ` (${item.classification})` : ''} | ${seconds(item.durationMs)} | ${item.title} | ${item.tags.join(' ')} |`);
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}
