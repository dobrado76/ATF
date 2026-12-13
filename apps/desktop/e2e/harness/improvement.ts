import type { HistoryEntry } from './history.js';

export type CandidateKind = 'persistent' | 'new' | 'flaky' | 'slow';

export type ImprovementCandidate = {
  title: string;
  observedNeed: string;
  evidence: Array<{ kind: string; ref: string; note?: string }>;
  testRequirements: string[];
  priority: 'high' | 'medium' | 'low';
  correlationKey: string;
  kind: CandidateKind;
  testId: string;
};

type RunPoint = {
  runId: string;
  at: string;
  status: string;
  durationMs: number;
  title: string;
  file: string;
  signature?: string;
  classification?: string;
  error?: string;
};

function failed(status: string): boolean {
  return status === 'failed' || status === 'timedOut' || status === 'interrupted';
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

function pointsFor(entries: readonly HistoryEntry[]): Map<string, RunPoint[]> {
  const order: string[] = [];
  for (const entry of entries) if (!order.includes(entry.runId)) order.push(entry.runId);
  const grouped = new Map<string, Map<string, RunPoint>>();
  for (const entry of entries) {
    const runs = grouped.get(entry.testId) ?? new Map<string, RunPoint>();
    runs.set(entry.runId, {
      runId: entry.runId,
      at: entry.at,
      status: entry.status,
      durationMs: entry.durationMs,
      title: entry.title,
      file: entry.file,
      signature: entry.signature,
      classification: entry.classification,
      error: entry.error,
    });
    grouped.set(entry.testId, runs);
  }
  const out = new Map<string, RunPoint[]>();
  for (const [testId, runs] of grouped) {
    out.set(testId, order.filter((id) => runs.has(id)).map((id) => runs.get(id)!));
  }
  return out;
}

function candidate(point: RunPoint, kind: CandidateKind, need: string, priority: ImprovementCandidate['priority']): ImprovementCandidate {
  return {
    kind,
    title: point.title || point.testId,
    testId: point.file ? `${point.file} :: ${point.title}` : point.testId,
    observedNeed: need,
    evidence: [{
      kind: 'e2e-history',
      ref: point.runId,
      note: [point.classification, point.error].filter(Boolean).join(': ') || point.status,
    }],
    testRequirements: ['Re-run the named E2E test', 'Confirm the candidate before anyone files a library gap'],
    priority,
    correlationKey: point.signature || `${kind}:${point.testId}`,
  };
}

/** Classify history into reviewable candidates. Does not write files. */
export function analyseHistory(entries: readonly HistoryEntry[]): ImprovementCandidate[] {
  const found: ImprovementCandidate[] = [];
  for (const runs of pointsFor(entries).values()) {
    const latest = runs.at(-1);
    if (!latest) continue;
    const recent = runs.slice(-3);
    const window = runs.slice(-5);
    const failCount = recent.filter((run) => failed(run.status)).length;
    const previous = runs.length >= 2 ? runs[runs.length - 2] : undefined;
    let failureKind: CandidateKind | undefined;
    if (failed(latest.status) && failCount >= 2) failureKind = 'persistent';
    else if (failed(latest.status) && (previous == null || !failed(previous.status))) failureKind = 'new';
    else if (window.some((run) => failed(run.status)) && window.some((run) => run.status === 'passed')) failureKind = 'flaky';

    if (failureKind === 'persistent') {
      found.push(candidate(latest, 'persistent', `${latest.title} failed in ${failCount} of the last ${recent.length} runs.`, 'high'));
    } else if (failureKind === 'new') {
      found.push(candidate(latest, 'new', `${latest.title} failed in the latest run after a pass or a first sighting.`, 'high'));
    } else if (failureKind === 'flaky') {
      found.push(candidate(latest, 'flaky', `${latest.title} mixed pass and fail across the last ${window.length} runs.`, 'medium'));
    }

    const passing = runs.slice(0, -1).filter((run) => run.status === 'passed').slice(-5);
    if (passing.length && latest.durationMs > 5_000) {
      const typical = median(passing.map((run) => run.durationMs));
      if (typical > 0 && latest.durationMs > typical * 2) {
        found.push(candidate(latest, 'slow', `${latest.title} took ${latest.durationMs} ms, more than twice its recent passing median (${Math.round(typical)} ms).`, 'low'));
      }
    }
  }
  return found;
}

export function renderCandidatesMarkdown(candidates: readonly ImprovementCandidate[]): string {
  const lines = ['# E2E improvement candidates', ''];
  if (!candidates.length) {
    lines.push('No persistent, new, flaky, or slow candidates.', '');
    return lines.join('\n');
  }
  for (const kind of ['persistent', 'new', 'flaky', 'slow'] as const) {
    const group = candidates.filter((item) => item.kind === kind);
    if (!group.length) continue;
    lines.push(`## ${kind}`, '');
    for (const item of group) {
      lines.push(`### ${item.title}`, '');
      lines.push(`- Need: ${item.observedNeed}`);
      lines.push(`- Priority: ${item.priority}`);
      lines.push(`- Correlation: \`${item.correlationKey}\``);
      lines.push(`- Test: \`${item.testId}\``);
      lines.push('');
    }
  }
  return lines.join('\n');
}
