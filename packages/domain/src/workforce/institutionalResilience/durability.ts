import { classifyFailure } from './classify.js';
import type {
  FailureDomain,
  RecoverableJob,
  ResilienceIncident,
  RetryClass,
} from './types.js';

/**
 * Model a durable checkpoint for Work Spec / assignment recovery.
 * Spec JSON + revision history is the checkpoint; this records institutional tracking.
 */
export function buildCheckpointRef(input: {
  workSpecId: string;
  revision: number;
  stepId?: string;
}): string {
  return input.stepId
    ? `${input.workSpecId}@r${input.revision}#${input.stepId}`
    : `${input.workSpecId}@r${input.revision}`;
}

export function openIncident(input: {
  id: string;
  domain: FailureDomain;
  title: string;
  summary: string;
  severity?: ResilienceIncident['severity'];
  relatedEntityIds?: string[];
  now: string;
  extraDiagnostics?: string[];
}): ResilienceIncident {
  const classified = classifyFailure(input.domain);
  return {
    id: input.id,
    domain: input.domain,
    title: input.title,
    summary: input.summary,
    severity: input.severity ?? (classified.restartInsufficient ? 'critical' : 'warning'),
    status: 'open',
    retryClass: classified.retryClass,
    relatedEntityIds: input.relatedEntityIds ?? [],
    detectedAt: input.now,
    updatedAt: input.now,
    diagnostics: [...classified.diagnostics, ...(input.extraDiagnostics ?? [])],
    recoveryActions: classified.recoveryActions,
    restartInsufficient: classified.restartInsufficient,
    history: [{ at: input.now, event: 'detected', note: input.domain }],
  };
}

export function createRecoverableJob(input: {
  id: string;
  kind: RecoverableJob['kind'];
  title: string;
  relatedIncidentIds?: string[];
  relatedEntityIds?: string[];
  checkpointRef?: string;
  idempotencyKey: string;
  now: string;
  leaseHolder?: string;
  leaseMinutes?: number;
}): RecoverableJob {
  const leaseUntil = input.leaseHolder
    ? new Date(Date.parse(input.now) + (input.leaseMinutes ?? 10) * 60_000).toISOString()
    : undefined;
  return {
    id: input.id,
    kind: input.kind,
    title: input.title,
    status: 'pending',
    relatedIncidentIds: input.relatedIncidentIds ?? [],
    relatedEntityIds: input.relatedEntityIds ?? [],
    ...(input.checkpointRef ? { checkpointRef: input.checkpointRef } : {}),
    idempotencyKey: input.idempotencyKey,
    ...(input.leaseHolder ? { leaseHolder: input.leaseHolder } : {}),
    ...(leaseUntil ? { leaseUntil } : {}),
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/**
 * Prevent duplicate execution after restart: same idempotency key → reuse job.
 */
export function upsertJobByIdempotency(
  jobs: RecoverableJob[],
  job: RecoverableJob,
): { jobs: RecoverableJob[]; created: boolean; existing?: RecoverableJob } {
  const existing = jobs.find((item) => item.idempotencyKey === job.idempotencyKey && item.status !== 'cancelled');
  if (existing) {
    return { jobs, created: false, existing };
  }
  return { jobs: [job, ...jobs].slice(0, 200), created: true };
}

export function markJobProgress(
  job: RecoverableJob,
  status: RecoverableJob['status'],
  now: string,
  error?: string,
): RecoverableJob {
  return {
    ...job,
    status,
    updatedAt: now,
    ...(error ? { lastError: error } : status === 'completed' ? { lastError: undefined } : {}),
  };
}

export function advanceIncident(
  incident: ResilienceIncident,
  status: ResilienceIncident['status'],
  now: string,
  note?: string,
): ResilienceIncident {
  return {
    ...incident,
    status,
    updatedAt: now,
    ...(status === 'recovered' ? { recoveredAt: now } : {}),
    history: [...incident.history, { at: now, event: status, ...(note ? { note } : {}) }].slice(-40),
  };
}

/** Map Work Engine step interruption into retry class without calling a model. */
export function classifyWorkInterruption(input: {
  stepExecutor: string;
  attempts: number;
  maxAttempts: number;
  actionClass?: 'safe' | 'moderate' | 'consequential' | 'restricted';
}): RetryClass {
  if (input.actionClass === 'consequential' || input.actionClass === 'restricted') {
    return 'reconcile_required';
  }
  if (input.stepExecutor === 'engineer_worktree' || input.stepExecutor === 'human') {
    return 'idempotent_resume';
  }
  if (input.attempts >= input.maxAttempts) return 'human_review_required';
  return 'safe_retry';
}
