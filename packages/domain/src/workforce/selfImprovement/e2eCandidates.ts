import type { E2eHistoryLike } from './observe.js';

export type E2eImprovementCandidate = {
  kind: 'persistent_failure' | 'new_failure' | 'flaky' | 'slow';
  title: string;
  observedNeed: string;
  evidence: Array<{ kind: string; ref: string; note?: string }>;
  testRequirements: string[];
  priority: 'critical' | 'high' | 'medium' | 'low';
  correlationKey: string;
};

type RunStatus = { runId: string; status: string; durationMs: number; signature?: string; title: string; testId: string; error?: string };

/** Pure analysis over E2E history — never writes into a library. */
export function buildE2eImprovementCandidates(entries: readonly E2eHistoryLike[], latestRunId?: string): E2eImprovementCandidate[] {
  const byTest = new Map<string, RunStatus[]>();
  const runOrder: string[] = [];
  for (const entry of entries) {
    if (!runOrder.includes(entry.runId)) runOrder.push(entry.runId);
    const list = byTest.get(entry.testId) ?? [];
    list.push({
      runId: entry.runId,
      status: entry.status,
      durationMs: entry.durationMs ?? 0,
      signature: entry.signature,
      title: entry.title,
      testId: entry.testId,
      error: entry.error,
    });
    byTest.set(entry.testId, list);
  }
  const latest = latestRunId ?? runOrder.at(-1);
  if (!latest) return [];
  const out: E2eImprovementCandidate[] = [];

  for (const [, runs] of byTest) {
    const latestRow = [...runs].reverse().find((item) => item.runId === latest);
    if (!latestRow || latestRow.status === 'passed' || latestRow.status === 'skipped') continue;
    const priorRuns = uniqueRuns(runs).filter((item) => item.runId !== latest).slice(-5);
    const last3 = uniqueRuns(runs).slice(-3);
    const failedRecent = last3.filter((item) => item.status === 'failed' || item.status === 'timedOut');
    const signature = latestRow.signature ?? latestRow.testId;

    if (failedRecent.length >= 2 && last3.some((item) => item.runId === latest)) {
      out.push(candidate('persistent_failure', latestRow, signature, 'high'));
      continue;
    }
    const previous = priorRuns.at(-1);
    if (previous && previous.status === 'passed') {
      out.push(candidate('new_failure', latestRow, signature, 'medium'));
      continue;
    }
    const window = uniqueRuns(runs).slice(-5);
    const mixed = window.some((item) => item.status === 'passed') && window.some((item) => item.status === 'failed' || item.status === 'timedOut');
    if (mixed) {
      out.push(candidate('flaky', latestRow, signature, 'medium'));
      continue;
    }
  }

  for (const [, runs] of byTest) {
    const latestRow = [...runs].reverse().find((item) => item.runId === latest && item.status === 'passed');
    if (!latestRow || latestRow.durationMs <= 5000) continue;
    const passing = uniqueRuns(runs).filter((item) => item.status === 'passed').slice(-5);
    if (passing.length < 2) continue;
    const median = medianOf(passing.map((item) => item.durationMs));
    if (latestRow.durationMs > median * 2) {
      out.push({
        kind: 'slow',
        title: `Slow test: ${latestRow.title}`,
        observedNeed: `Latest duration ${latestRow.durationMs}ms exceeds 2× median ${Math.round(median)}ms.`,
        evidence: [{ kind: 'e2e_history', ref: latestRow.testId, note: `duration:${latestRow.durationMs}` }],
        testRequirements: ['Profile the slow path', 'Keep the assertion unchanged'],
        priority: 'low',
        correlationKey: latestRow.signature ?? latestRow.testId,
      });
    }
  }
  return out;
}

function uniqueRuns(runs: readonly RunStatus[]): RunStatus[] {
  const seen = new Set<string>();
  const out: RunStatus[] = [];
  for (const run of runs) {
    if (seen.has(run.runId)) continue;
    seen.add(run.runId);
    out.push(run);
  }
  return out;
}

function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function candidate(kind: E2eImprovementCandidate['kind'], row: RunStatus, signature: string, priority: E2eImprovementCandidate['priority']): E2eImprovementCandidate {
  return {
    kind,
    title: `${kind.replaceAll('_', ' ')}: ${row.title}`,
    observedNeed: row.error ?? `Test ${row.testId} ${row.status}.`,
    evidence: [{ kind: 'e2e_history', ref: signature, note: row.status }],
    testRequirements: ['Reproduce under the Electron harness', 'Do not weaken the assertion to pass'],
    priority,
    correlationKey: signature,
  };
}
