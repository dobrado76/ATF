import type { WorkforceSnapshot } from '../engine.js';
import type { PlanningProposal } from '../planning/types.js';
import type { CapabilityRunSummary } from '../capability/types.js';
import type { ImprovementObservation } from './types.js';

export type E2eHistoryLike = {
  testId: string;
  title: string;
  status: string;
  signature?: string;
  classification?: string;
  error?: string;
  at: string;
  runId: string;
  durationMs?: number;
};

export function observeCapabilityRuns(runs: readonly CapabilityRunSummary[], limit = 5): ImprovementObservation[] {
  const out: ImprovementObservation[] = [];
  for (const run of runs.slice(0, limit)) {
    for (const result of run.results.filter((item) => item.outcome === 'failed' || item.outcome === 'blocked')) {
      out.push({
        id: `obs-cap-${run.id}-${result.checkId}`,
        source: 'capability_run',
        title: `Capability check ${result.outcome}: ${result.checkId}`,
        detail: result.failureReason ?? `${result.templateKey} / ${result.checkId}`,
        evidence: [
          { kind: 'capability_run', ref: run.id, note: result.checkId, at: run.finishedAt ?? run.startedAt },
        ],
        at: run.finishedAt ?? run.startedAt,
      });
    }
  }
  return out;
}

export function observeAssignmentOutcomes(snapshot: Pick<WorkforceSnapshot, 'tasks' | 'events'>): ImprovementObservation[] {
  const out: ImprovementObservation[] = [];
  for (const task of snapshot.tasks) {
    const life = task.assignment?.lifecycle;
    if (life === 'failed' || life === 'blocked' || life === 'revision_required') {
      out.push({
        id: `obs-task-${task.id}`,
        source: 'assignment',
        title: `Assignment ${life}: ${task.title}`,
        detail: task.assignment?.blockedReason ?? task.assignment?.acceptanceCriteria ?? task.title,
        evidence: [{ kind: 'workforce_task', ref: task.id, note: life }],
        at: new Date().toISOString(),
      });
    }
  }
  for (const event of snapshot.events.filter((item) => item.category === 'blocker' || item.severity === 'exception').slice(-12)) {
    out.push({
      id: `obs-evt-${event.id}`,
      source: 'assignment',
      title: event.title,
      detail: event.description ?? event.title,
      evidence: [{ kind: 'workforce_event', ref: event.id, note: event.category, at: event.at }],
      at: event.at,
    });
  }
  return out;
}

export function observePlanningHistory(proposals: readonly PlanningProposal[]): ImprovementObservation[] {
  return proposals
    .filter((item) => item.state === 'rejected' || item.state === 'failed')
    .slice(0, 20)
    .map((item) => ({
      id: `obs-plan-${item.id}`,
      source: 'planning' as const,
      title: `Planning ${item.state}: ${item.title}`,
      detail: item.rejectionReason ?? item.problemOrOpportunity,
      evidence: [{ kind: 'planning_proposal', ref: item.id, note: item.fingerprint }],
      at: item.updatedAt,
    }));
}

export function observeE2eHistory(entries: readonly E2eHistoryLike[], limit = 30): ImprovementObservation[] {
  return entries
    .filter((item) => item.status === 'failed' || item.status === 'timedOut')
    .slice(-limit)
    .map((item) => ({
      id: `obs-e2e-${item.signature ?? item.testId}-${item.runId}`,
      source: 'e2e_history' as const,
      title: `E2E failure: ${item.title}`,
      detail: item.error ?? item.classification ?? item.status,
      evidence: [
        { kind: 'e2e_history', ref: item.signature ?? item.testId, note: item.classification, at: item.at },
      ],
      at: item.at,
    }));
}

export function collectImprovementObservations(input: {
  runs?: readonly CapabilityRunSummary[];
  snapshot?: Pick<WorkforceSnapshot, 'tasks' | 'events'>;
  planning?: readonly PlanningProposal[];
  e2eHistory?: readonly E2eHistoryLike[];
  humanNotes?: Array<{ id: string; title: string; detail: string; at?: string }>;
}): ImprovementObservation[] {
  const out: ImprovementObservation[] = [
    ...observeCapabilityRuns(input.runs ?? []),
    ...(input.snapshot ? observeAssignmentOutcomes(input.snapshot) : []),
    ...observePlanningHistory(input.planning ?? []),
    ...observeE2eHistory(input.e2eHistory ?? []),
    ...(input.humanNotes ?? []).map((note) => ({
      id: note.id,
      source: 'human_feedback' as const,
      title: note.title,
      detail: note.detail,
      evidence: [{ kind: 'human_feedback', ref: note.id, note: note.detail }],
      at: note.at ?? new Date().toISOString(),
    })),
  ];
  const seen = new Set<string>();
  return out.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}
