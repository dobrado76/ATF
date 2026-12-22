import fs from 'node:fs';
import path from 'node:path';
import type {
  CaseFlakeSummary,
  TestAnalyticsSummary,
  TestAssertionResult,
  TestCaseResult,
  TestRun,
  TestRunCounts,
  TestRunStatus,
  TestRunTierBreakdown,
} from './types.js';

export function summarizeResults(results: readonly TestCaseResult[]): {
  counts: TestRunCounts;
  tierBreakdown: TestRunTierBreakdown;
} {
  const counts: TestRunCounts = {
    total: results.length,
    passed: 0,
    failed: 0,
    skipped: 0,
    blocked: 0,
    error: 0,
  };
  const tierBreakdown: TestRunTierBreakdown = {
    algorithmic: 0,
    computerUseLocal: 0,
    computerUseFrontier: 0,
  };
  for (const r of results) {
    if (r.status === 'passed') counts.passed += 1;
    else if (r.status === 'failed') counts.failed += 1;
    else if (r.status === 'skipped') counts.skipped += 1;
    else if (r.status === 'blocked') counts.blocked += 1;
    else counts.error += 1;

    if (r.tier === 'algorithmic') tierBreakdown.algorithmic += 1;
    else if (r.tier === 'computer_use_local') tierBreakdown.computerUseLocal += 1;
    else tierBreakdown.computerUseFrontier += 1;
  }
  return { counts, tierBreakdown };
}

export function getRunVerdict(counts: TestRunCounts, stopped = false): TestRunStatus {
  if (stopped) return 'stopped';
  const recorded = counts.passed + counts.failed + counts.skipped + counts.blocked + counts.error;
  if (counts.total === 0 || recorded !== counts.total || counts.skipped > 0 || counts.blocked > 0 || counts.error > 0) return 'error';
  return counts.failed > 0 ? 'failed' : 'passed';
}

/**
 * Worst-first status for one row built from several node results: error, then incomplete
 * (blocked, skipped), then failed. A row with no node results is an error.
 */
export function aggregateNodeStatuses(statuses: readonly TestCaseResult['status'][]): TestCaseResult['status'] {
  if (statuses.length === 0) return 'error';
  for (const status of ['error', 'blocked', 'skipped', 'failed'] as const) {
    if (statuses.includes(status)) return status;
  }
  return 'passed';
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Export a TestRun in standard JUnit XML for CI systems (GitHub Actions, Jenkins, GitLab, Azure DevOps). */
/**
 * True when a run did not complete all required validation: stopped, still active, empty, declared
 * more cases than it recorded, contains skipped/blocked rows, or is an error without an error row.
 */
export function isRunIncomplete(run: TestRun): boolean {
  const actual = summarizeResults(run.results).counts;
  return run.status === 'stopped' || run.status === 'running' || run.status === 'queued'
    || run.counts.total !== actual.total || actual.total === 0 || actual.skipped > 0 || actual.blocked > 0
    || (run.status === 'error' && actual.error === 0);
}

export function toJUnitXml(run: TestRun): string {
  const actual = summarizeResults(run.results).counts;
  const incomplete = isRunIncomplete(run);
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuite name="${xmlEscape(run.suiteName)}" tests="${actual.total + Number(incomplete)}" failures="${actual.failed}" errors="${actual.error + Number(incomplete)}" skipped="${actual.skipped + actual.blocked}" time="${(run.durationMs / 1000).toFixed(3)}" timestamp="${xmlEscape(run.startedAt)}">`,
  ];
  if (incomplete) {
    lines.push('  <testcase classname="ATF" name="Required validation completeness" time="0.000">');
    lines.push('    <error message="Required validation did not complete">The run was empty, interrupted, incomplete, or contained skipped or blocked required cases.</error>');
    lines.push('  </testcase>');
  }
  for (const r of run.results) {
    lines.push(
      `  <testcase classname="${xmlEscape(r.kind)}" name="${xmlEscape(r.caseTitle)}" time="${(r.durationMs / 1000).toFixed(3)}">`,
    );
    if (r.status === 'failed') {
      const msg = r.errorMessage || r.summary || 'Test failed';
      const detail = r.assertions
        .filter((a) => !a.passed)
        .map((a) => `${a.label} (expected: ${a.expected ?? ''}, actual: ${a.actual ?? ''})`)
        .join('\n');
      lines.push(`    <failure message="${xmlEscape(msg)}">${xmlEscape(detail || r.stderr || msg)}</failure>`);
    } else if (r.status === 'error') {
      const msg = r.errorMessage || 'Execution error';
      lines.push(`    <error message="${xmlEscape(msg)}">${xmlEscape(r.stderr || msg)}</error>`);
    } else if (r.status === 'skipped' || r.status === 'blocked') {
      lines.push(`    <skipped message="${xmlEscape(r.summary || r.status)}" />`);
    }
    if (r.stdout) lines.push(`    <system-out>${xmlEscape(r.stdout)}</system-out>`);
    if (r.stderr) lines.push(`    <system-err>${xmlEscape(r.stderr)}</system-err>`);
    lines.push('  </testcase>');
  }
  lines.push('</testsuite>');
  return `${lines.join('\n')}\n`;
}

export function buildRerunCommand(
  libraryRoot: string,
  options?: { suiteId?: string; caseId?: string; tag?: string },
): string {
  const parts = ['node --import tsx scripts/atf-run.ts', `--library "${libraryRoot}"`];
  if (options?.suiteId) parts.push(`--suite ${options.suiteId}`);
  if (options?.caseId) parts.push(`--case ${options.caseId}`);
  if (options?.tag) parts.push(`--tag ${options.tag}`);
  return parts.join(' ');
}

/** Rerun one data row as an NX command sweep. CLI does not run the flow graph. */
export function buildFlowRowRerunCommand(libraryRoot: string, flowId: string, rowIndex: number): string {
  return `node --import tsx scripts/atf-run.ts --library "${libraryRoot}" --flow ${flowId} --row ${rowIndex}`;
}

export function computeRunDiffFromLastPass(
  currentRun: TestRun,
  previousRuns: readonly TestRun[],
): import('./types.js').RunDiffSummary | undefined {
  const prior = previousRuns
    .filter((r) => r.id !== currentRun.id && r.suiteId === currentRun.suiteId && r.status === 'passed')
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  if (!prior) return undefined;

  const priorMap = new Map(prior.results.map((r) => [r.caseId, r.status]));
  const newlyFailing: string[] = [];
  const newlyPassing: string[] = [];
  const stillFailing: string[] = [];

  for (const r of currentRun.results) {
    const prev = priorMap.get(r.caseId);
    const curFailed = r.status === 'failed' || r.status === 'error';
    const prevFailed = prev === 'failed' || prev === 'error';
    if (curFailed && !prevFailed) newlyFailing.push(r.caseId);
    else if (!curFailed && prevFailed) newlyPassing.push(r.caseId);
    else if (curFailed && prevFailed) stillFailing.push(r.caseId);
  }
  return {
    comparedRunId: prior.id,
    newlyFailing,
    newlyPassing,
    stillFailing,
  };
}

export function groupFailureSignatures(
  run: TestRun,
): Array<{ signature: string; category: string; count: number; caseIds: string[] }> {
  const groups = new Map<string, { signature: string; category: string; caseIds: string[] }>();
  for (const r of run.results) {
    if (r.status !== 'failed' && r.status !== 'error') continue;
    const cat = r.failureCategory ?? 'product_failure';
    const rawMsg = (r.errorMessage || r.summary || 'Unknown failure')
      .replace(/\b[0-9a-f]{8,}\b/gi, '<id>')
      .replace(/\d+(\.\d+)?ms\b/g, '<ms>')
      .slice(0, 120);
    const key = `${cat}::${rawMsg}`;
    const existing = groups.get(key) ?? { signature: rawMsg, category: cat, caseIds: [] };
    existing.caseIds.push(r.caseId);
    groups.set(key, existing);
  }
  return Array.from(groups.values())
    .map((g) => ({ ...g, count: g.caseIds.length }))
    .sort((a, b) => b.count - a.count);
}

/** Export a concise human-readable Markdown report for a TestRun. */
export function toMarkdownReport(run: TestRun): string {
  const lines: string[] = [
    `# Test Run — ${run.suiteName}`,
    '',
    `- **Run ID:** \`${run.id}\``,
    `- **Status:** ${run.status.toUpperCase()}`,
    `- **Started:** ${run.startedAt}`,
    `- **Duration:** ${(run.durationMs / 1000).toFixed(2)}s`,
    `- **Counts:** ${run.counts.passed} passed · ${run.counts.failed} failed · ${run.counts.error} error · ${run.counts.blocked} blocked · ${run.counts.skipped} skipped (${run.counts.total} total)`,
    `- **Tier split (80/15/5):** ${run.tierBreakdown.algorithmic} algorithmic · ${run.tierBreakdown.computerUseLocal} local CU · ${run.tierBreakdown.computerUseFrontier} frontier CU`,
  ];
  if (isRunIncomplete(run)) {
    lines.push(
      '- **Completeness:** INCOMPLETE — required validation did not complete (the run was empty, interrupted, incomplete, or contained skipped or blocked required cases).',
    );
  }
  if (run.buildMetadata?.commitSha || run.buildMetadata?.productVersion) {
    lines.push(
      `- **Build:** ${[run.buildMetadata.productVersion, run.buildMetadata.hostVersion, run.buildMetadata.commitSha].filter(Boolean).join(' · ')}`,
    );
  }
  if (run.buildMetadata?.profileName || run.buildMetadata?.templateName) {
    lines.push(
      `- **Profile / template:** ${[run.buildMetadata.profileName, run.buildMetadata.templateName].filter(Boolean).join(' · ')}`,
    );
  }
  if (run.rerunCommand) {
    lines.push(`- **Rerun:** \`${run.rerunCommand}\``);
  }
  if (run.diffFromLastPass) {
    lines.push(
      `- **Diff vs last pass (\`${run.diffFromLastPass.comparedRunId}\`):** ${run.diffFromLastPass.newlyFailing.length} newly failing · ${run.diffFromLastPass.newlyPassing.length} newly passing`,
    );
  }
  lines.push(
    '',
    '| Case | Kind | Tier | Status | Category | Time | Notes |',
    '|------|------|------|--------|----------|------|-------|',
  );
  for (const r of run.results) {
    const note = (r.errorMessage || r.summary || '').replace(/\|/g, '\\|').slice(0, 120);
    lines.push(
      `| ${r.caseTitle.replace(/\|/g, '\\|')} | ${r.kind} | ${r.tier} | ${r.status} | ${r.failureCategory ?? '—'} | ${r.durationMs}ms | ${note} |`,
    );
  }
  return `${lines.join('\n')}\n`;
}

export function flippedAssertionLabels(first: readonly TestAssertionResult[], second: readonly TestAssertionResult[]): string[] {
  return first
    .filter((assertion) => {
      const other = second.find((item) => item.label === assertion.label);
      return Boolean(other && other.passed !== assertion.passed);
    })
    .map((assertion) => assertion.label);
}

/** Write testing/releases/<runId>.json for a suite marked release. */
export function writeReleaseNote(libraryRoot: string, run: TestRun): string {
  const dir = path.join(libraryRoot, 'testing', 'releases');
  fs.mkdirSync(dir, { recursive: true });
  const junitRelative = `testing/releases/${run.id}.junit.xml`;
  fs.writeFileSync(path.join(libraryRoot, junitRelative), toJUnitXml(run), 'utf8');
  const note = {
    runId: run.id,
    suiteId: run.suiteId,
    suiteName: run.suiteName,
    status: run.status,
    junitPath: junitRelative,
    artifactPaths: run.results.flatMap((result) => result.artifacts.map((artifact) => artifact.relativePath)),
    writtenAt: new Date().toISOString(),
  };
  const relative = `testing/releases/${run.id}.json`;
  fs.writeFileSync(path.join(libraryRoot, relative), `${JSON.stringify(note, null, 2)}\n`, 'utf8');
  return relative;
}

/** Compute pass-rate, 80/15/5 tier share, and per-case flake scores from recent runs. */
export function computeTestingAnalytics(runs: readonly TestRun[], windowSize = 20): TestAnalyticsSummary {
  const recent = [...runs]
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, windowSize);

  let totalExecuted = 0;
  let totalPassed = 0;
  let alg = 0;
  let cuLocal = 0;
  let cuFrontier = 0;

  const historyByCase = new Map<string, { title: string; outcomes: Array<'passed' | 'failed'> }>();

  // Walk oldest → newest so oscillation order is chronological.
  for (const run of [...recent].reverse()) {
    alg += run.tierBreakdown.algorithmic;
    cuLocal += run.tierBreakdown.computerUseLocal;
    cuFrontier += run.tierBreakdown.computerUseFrontier;
    for (const r of run.results) {
      if (r.status === 'passed' || r.status === 'failed' || r.status === 'error') {
        totalExecuted += 1;
        if (r.status === 'passed') totalPassed += 1;
        const entry = historyByCase.get(r.caseId) ?? { title: r.caseTitle, outcomes: [] };
        entry.title = r.caseTitle;
        entry.outcomes.push(r.status === 'passed' ? 'passed' : 'failed');
        historyByCase.set(r.caseId, entry);
      }
    }
  }

  const tierTotal = alg + cuLocal + cuFrontier;
  const flakyCases: CaseFlakeSummary[] = [];
  for (const [caseId, entry] of historyByCase.entries()) {
    if (entry.outcomes.length < 2) continue;
    let oscillations = 0;
    let passCount = 0;
    let failCount = 0;
    for (let i = 0; i < entry.outcomes.length; i += 1) {
      if (entry.outcomes[i] === 'passed') passCount += 1;
      else failCount += 1;
      if (i > 0 && entry.outcomes[i] !== entry.outcomes[i - 1]) oscillations += 1;
    }
    if (oscillations === 0) continue;
    flakyCases.push({
      caseId,
      caseTitle: entry.title,
      runsConsidered: entry.outcomes.length,
      passCount,
      failCount,
      oscillations,
      flakeScore: Number((oscillations / (entry.outcomes.length - 1)).toFixed(2)),
    });
  }
  flakyCases.sort((a, b) => b.flakeScore - a.flakeScore || b.oscillations - a.oscillations);

  return {
    totalRuns: runs.length,
    recentPassRate: totalExecuted > 0 ? Math.round((totalPassed / totalExecuted) * 100) : 0,
    tierShare: {
      algorithmicPct: tierTotal > 0 ? Math.round((alg / tierTotal) * 100) : 0,
      computerUseLocalPct: tierTotal > 0 ? Math.round((cuLocal / tierTotal) * 100) : 0,
      computerUseFrontierPct: tierTotal > 0 ? Math.round((cuFrontier / tierTotal) * 100) : 0,
    },
    flakyCases,
  };
}
