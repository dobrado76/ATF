import { createHash } from 'node:crypto';
import type { WorkforceSnapshot } from '../engine.js';
import {
  canHandleSoftwareWork,
  deriveWorkKindFromRequest,
  findActiveChiefOfStaff,
  findActiveSoftwareEngineer,
} from '../assignmentRouting.js';
import { isOpenWorkStatus, objectivesWithoutActiveWork, stalledProjects, strategicObjectives } from '../orgContext/queries.js';
import type { LibraryWorkRecord } from '../orgContext/types.js';
import type { AttentionAffected, AttentionMemory, AttentionObservation, AttentionSeverity } from './types.js';

export const DEFAULT_ASSIGNMENT_STALL_THRESHOLD_MS = 15 * 60 * 1000;

export type AttentionInputs = {
  now: string;
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'tasks' | 'events' | 'executions' | 'gaps'> & {
    positions?: WorkforceSnapshot['positions'];
  };
  /** Threshold in milliseconds before an undispatched accepted/queued assignment raises a stall blocker. */
  stallThresholdMs?: number;
  records: readonly LibraryWorkRecord[];
  recommendations?: ReadonlyArray<{ id: string; severity: string; category: string; title: string; reason: string; entityId?: string }>;
  workSpecs?: ReadonlyArray<{
    id: string;
    title: string;
    state: string;
    updatedAt: string;
    coordinatorEmployeeId?: string;
    usage: { costUsd: number };
    limits: { maxCostUsd: number };
    steps: ReadonlyArray<{ id: string; title: string; state: string; error?: string; employeeId?: string }>;
    approvals: ReadonlyArray<{ state: string; requestedAt: string }>;
  }>;
  integrity?: { findings: ReadonlyArray<{ id: string; kind: string; severity: string; sourceRef: string; relatedRef?: string; summary: string; remediationHint: string; status: string }> };
  models?: {
    entries: ReadonlyArray<{ id: string; displayName: string; providerModelId: string; availability: string }>;
    lifecycleEvents: ReadonlyArray<{ id: string; kind: string; modelId: string; summary: string; detectedAt: string; acknowledged?: boolean }>;
    outcomes: ReadonlyArray<{ recordedAt: string; reportedCostUsd?: number; estimatedCostUsd?: number }>;
  };
  decisions?: ReadonlyArray<{ id: string; problem: string; evidence: readonly string[]; updatedAt?: string }>;
  assumptions?: ReadonlyArray<{ id: string; statement: string; status: string; impactIfIncorrect: string; subjects: ReadonlyArray<{ kind: string; id: string }>; dependents: ReadonlyArray<{ kind: string; id: string }>; evidence: ReadonlyArray<{ ref: string }>; proposingEmployeeId?: string }>;
  memory: AttentionMemory;
};

export type AttentionDetector = {
  id: string;
  run: (input: AttentionInputs) => AttentionObservation[];
};

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export function attentionHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);
}

function affected(partial: Partial<AttentionAffected> = {}): AttentionAffected {
  const uniq = (list?: string[]) => [...new Set((list ?? []).filter(Boolean))];
  return { objectiveIds: uniq(partial.objectiveIds), projectIds: uniq(partial.projectIds), employeeIds: uniq(partial.employeeIds), taskIds: uniq(partial.taskIds) };
}

function obs(input: Omit<AttentionObservation, 'fingerprint' | 'affected' | 'kind'> & { kind?: AttentionObservation['kind']; affected?: Partial<AttentionAffected>; facts?: Record<string, string | number | boolean> }): AttentionObservation {
  const facts = input.facts ?? {};
  return {
    ...input,
    kind: input.kind ?? 'condition',
    affected: affected(input.affected),
    fingerprint: attentionHash({ type: input.type, severity: input.severity, facts }),
    facts,
  };
}

function isHighPriority(priority?: string): boolean {
  return priority === 'high' || priority === 'critical' || priority === 'urgent';
}

const OPEN_LIFECYCLE = new Set(['proposed', 'accepted', 'planned', 'delegated', 'executing', 'awaiting_review', 'revision_required', 'paused', 'blocked', 'awaiting_credentials', 'awaiting_approval']);

const STALL_WATCH_LIFECYCLE = new Set(['accepted', 'delegated', 'queued']);

const CLOSED_TASK_STATUS = new Set([
  'done',
  'completed',
  'canceled',
  'cancelled',
  'archived',
  'discarded',
  'rejected',
  'merged',
]);

const TERMINAL_ASSIGNMENT_LIFECYCLE = new Set(['completed', 'canceled']);

function isTaskClosedOrTerminal(
  task: { status?: string; assignment?: { lifecycle?: string } } | undefined,
): boolean {
  if (!task) return false;
  const st = (task.status ?? '').toLowerCase();
  if (CLOSED_TASK_STATUS.has(st)) return true;
  const life = (task.assignment?.lifecycle ?? '').toLowerCase();
  if (TERMINAL_ASSIGNMENT_LIFECYCLE.has(life)) return true;
  return false;
}

function isAssignmentResolved(
  taskId: string,
  snapshot: AttentionInputs['snapshot'],
  records: readonly LibraryWorkRecord[],
): boolean {
  const snapTask = snapshot.tasks.find((t) => t.id === taskId);
  if (isTaskClosedOrTerminal(snapTask)) return true;
  const rec = records.find((r) => r.id === taskId);
  if (rec && !isOpenWorkStatus(rec.status)) return true;
  const execs = snapshot.executions.filter((e) => e.assignmentTaskId === taskId);
  if (execs.length > 0 && execs[execs.length - 1]!.processState === 'completed') return true;
  return false;
}

const RESOLUTION_EVENT_RE = /completed|merged|discarded|rejected|canceled|cancelled|resolved/i;

const taskHealth: AttentionDetector = {
  id: 'task_health',
  run: ({ snapshot, records, now, stallThresholdMs }) => {
    const out: AttentionObservation[] = [];
    const nowMs = Date.parse(now);
    const threshold = typeof stallThresholdMs === 'number' && Number.isFinite(stallThresholdMs) && stallThresholdMs >= 0
      ? stallThresholdMs
      : DEFAULT_ASSIGNMENT_STALL_THRESHOLD_MS;
    const positions = snapshot.positions ?? [];

    for (const task of snapshot.tasks) {
      const life = task.assignment?.lifecycle;
      if (!life) continue;
      if (isTaskClosedOrTerminal(task)) continue;
      const assignee = task.assignment?.assigneeEmployeeId;
      const base = { subject: { kind: 'task', id: task.id, title: task.title }, affected: { projectIds: task.projectId ? [task.projectId] : [], employeeIds: assignee ? [assignee] : [], taskIds: [task.id] }, observedAt: now, detector: 'task_health' };
      if (life === 'blocked' || life === 'awaiting_credentials') {
        const reason = task.assignment?.blockedReason ?? (life === 'awaiting_credentials' ? 'Waiting for credentials.' : 'No reason recorded.');
        out.push(obs({
          ...base,
          type: 'task_blocked',
          correlationKey: `task:${task.id}:health`,
          title: `Blocked: ${task.title}`,
          summary: reason,
          severity: isHighPriority(task.priority) ? 'high' : 'medium',
          evidence: [{ kind: 'task', ref: task.id, note: `Assignment ${life}. ${reason}`, at: now }],
          resolutionCondition: 'The assignment is no longer blocked.',
          facts: { life, reason },
        }));
      } else if (life === 'failed') {
        if (isAssignmentResolved(task.id, snapshot, records)) continue;
        out.push(obs({
          ...base,
          type: 'task_failed',
          correlationKey: `task:${task.id}:health`,
          title: `Failed: ${task.title}`,
          summary: 'The assignment failed and has not been retried or closed.',
          severity: isHighPriority(task.priority) ? 'high' : 'medium',
          evidence: [{ kind: 'task', ref: task.id, note: 'Assignment failed.', at: now }],
          resolutionCondition: 'The assignment is retried, completed or canceled.',
          facts: { life },
        }));
      } else if (STALL_WATCH_LIFECYCLE.has(life)) {
        const hasExecution = snapshot.executions.some((exec) => exec.assignmentTaskId === task.id);
        if (hasExecution || isAssignmentResolved(task.id, snapshot, records)) continue;
        const acceptedAt =
          task.assignment?.acceptedAt
          ?? snapshot.events.find((ev) => ev.assignmentTaskId === task.id && (ev.category === 'objective_created' || ev.category === 'instruction'))?.at
          ?? snapshot.events.find((ev) => ev.category === 'objective_created' && ev.actorEmployeeId === assignee && ev.title.includes(task.title))?.at;
        const acceptedMs = acceptedAt ? Date.parse(acceptedAt) : Number.NaN;
        if (!Number.isFinite(acceptedMs) || !Number.isFinite(nowMs)) continue;
        const ageMs = nowMs - acceptedMs;
        if (ageMs < threshold) continue;

        const stalledMinutes = Math.max(1, Math.round(ageMs / 60_000));
        const ageBand =
          stalledMinutes >= 24 * 60 ? 'over_24h'
            : stalledMinutes >= 4 * 60 ? 'over_4h'
              : stalledMinutes >= 60 ? 'over_1h'
                : 'under_1h';
        const holder = assignee ? snapshot.employees.find((emp) => emp.id === assignee) : undefined;
        const holderLabel = holder ? (holder.name ? `${holder.name} · ${holder.title}` : holder.title) : 'Unassigned';
        const derivedKind = deriveWorkKindFromRequest(task.title, holder?.allowedCapabilities ?? [], task.assignment?.workKind);
        const capabilityMismatch = derivedKind === 'software' && !canHandleSoftwareWork(holder, positions);
        const suggestedTarget = capabilityMismatch
          ? findActiveSoftwareEngineer({ employees: snapshot.employees, positions }) ?? findActiveChiefOfStaff({ employees: snapshot.employees, positions })
          : undefined;
        const suggestedLabel = suggestedTarget
          ? (suggestedTarget.name ? `${suggestedTarget.name} · ${suggestedTarget.title}` : suggestedTarget.title)
          : '';
        const reason = capabilityMismatch
          ? `Accepted on ${holderLabel}, who lacks software engineering capability, and was never dispatched.${suggestedLabel ? ` Reroute to ${suggestedLabel}.` : ''}`
          : `Assignment has been ${life} on ${holderLabel} without dispatch past the stall threshold. Dispatch or reroute so the owner instruction is not lost.`;

        out.push(obs({
          ...base,
          type: 'assignment_stalled',
          correlationKey: `task:${task.id}:stalled`,
          title: `Stalled assignment: ${task.title}`,
          summary: reason,
          severity: 'high',
          evidence: [{ kind: 'task', ref: task.id, note: `Undispatched since ${acceptedAt} (${ageBand.replaceAll('_', ' ')}).`, at: now }],
          resolutionCondition: 'The assignment is dispatched, rerouted to a capable employee, completed, or canceled.',
          facts: {
            life,
            workKind: derivedKind,
            assignee: assignee ?? '',
            ageBand,
            capabilityMismatch,
            ...(suggestedTarget ? { suggestedEmployeeId: suggestedTarget.id, suggestedEmployeeLabel: suggestedLabel } : {}),
          },
        }));
      }
    }
    return out;
  },
};

const deadlines: AttentionDetector = {
  id: 'deadlines',
  run: ({ records, now }) => {
    const at = Date.parse(now);
    const out: AttentionObservation[] = [];
    for (const record of records) {
      const raw = record.dueAt ?? record.endsAt;
      if (!raw || !isOpenWorkStatus(record.status)) continue;
      const due = Date.parse(raw);
      if (!Number.isFinite(due)) continue;
      const days = (due - at) / DAY;
      let severity: AttentionSeverity;
      let band: string;
      if (days < 0) {
        severity = isHighPriority(record.priority) ? 'critical' : 'high';
        band = 'overdue';
      } else if (days <= 3) {
        severity = isHighPriority(record.priority) ? 'high' : 'medium';
        band = '3d';
      } else if (days <= 14 && isHighPriority(record.priority)) {
        severity = 'low';
        band = '14d';
      } else continue;
      const overdue = band === 'overdue';
      out.push(obs({
        detector: 'deadlines',
        type: overdue ? 'task_overdue' : 'deadline_approaching',
        correlationKey: `deadline:${record.id}`,
        title: `${overdue ? 'Overdue' : 'Due soon'}: ${record.title}`,
        summary: overdue ? `Was due ${raw.slice(0, 10)} and is still ${record.status ?? 'open'}.` : `Due ${raw.slice(0, 10)} (${Math.max(0, Math.ceil(days))} day(s)).`,
        severity,
        subject: { kind: record.entityType, id: record.id, title: record.title },
        affected: { projectIds: [record.projectId ?? (record.entityType === 'project' ? record.id : '')], taskIds: record.entityType === 'task' ? [record.id] : [] },
        evidence: [{ kind: record.entityType, ref: record.path ?? record.id, note: `Due ${raw}`, at: now }],
        observedAt: now,
        proposalSeed: `deadline:${record.id}`,
        resolutionCondition: 'The work is completed, or its due date moves out of the warning window.',
        dueAt: raw,
        facts: { band, status: record.status ?? '' },
      }));
    }
    return out;
  },
};

const routing: AttentionDetector = {
  id: 'routing',
  run: ({ snapshot, workSpecs, now }) => {
    const since = Date.parse(now) - 7 * DAY;
    const out: AttentionObservation[] = [];
    const events = snapshot.events.filter((item) => item.category === 'assignment_routing' && Date.parse(item.at) >= since);
    const undelivered = (workSpecs ?? []).flatMap((spec) => spec.steps.filter((step) => step.state === 'blocked' && /did not reach its employee/i.test(step.error ?? '')).map((step) => ({ spec, step })));
    const count = events.length + undelivered.length;
    if (count >= 2) {
      out.push(obs({
        detector: 'routing',
        type: 'routing_failure',
        correlationKey: 'routing:organisation',
        title: 'Assignments are not reaching their employees',
        summary: `${count} routing failure(s) in the last 7 days.`,
        severity: count >= 4 ? 'high' : 'medium',
        subject: { kind: 'organisation', id: 'routing' },
        affected: { employeeIds: [...events.map((item) => item.actorEmployeeId ?? ''), ...undelivered.map((item) => item.step.employeeId ?? '')], taskIds: events.map((item) => item.assignmentTaskId ?? '') },
        evidence: [
          ...events.slice(-5).map((item) => ({ kind: 'workforce_event', ref: item.id, note: item.title, at: item.at })),
          ...undelivered.slice(0, 5).map((item) => ({ kind: 'work_spec', ref: `${item.spec.id}#${item.step.id}`, note: item.step.error, at: now })),
        ],
        observedAt: now,
        resolutionCondition: 'Fewer than two routing failures in the last 7 days.',
        facts: { count: Math.min(count, 10) },
      }));
    }
    return out;
  },
};

const ownership: AttentionDetector = {
  id: 'ownership',
  run: ({ records, snapshot, now }) => {
    const out: AttentionObservation[] = [];
    for (const project of records.filter((item) => item.entityType === 'project' && isOpenWorkStatus(item.status) && item.status !== 'paused')) {
      const open = records.filter((item) => item.entityType === 'task' && item.projectId === project.id && isOpenWorkStatus(item.status));
      if (!open.length) continue;
      const owned = snapshot.tasks.some((task) => task.projectId === project.id && task.assignment?.assigneeEmployeeId && OPEN_LIFECYCLE.has(task.assignment.lifecycle ?? ''));
      if (owned) continue;
      out.push(obs({
        detector: 'ownership',
        type: 'missing_owner',
        correlationKey: `project:${project.id}:owner`,
        title: `No owner: ${project.title}`,
        summary: `${open.length} open task(s) but nobody in the workforce holds work on this project.`,
        severity: isHighPriority(project.priority) ? 'medium' : 'low',
        subject: { kind: 'project', id: project.id, title: project.title },
        affected: { projectIds: [project.id], taskIds: open.slice(0, 10).map((item) => item.id) },
        evidence: [{ kind: 'project', ref: project.path ?? project.id, note: `${open.length} open task(s), no active assignment.`, at: now }],
        observedAt: now,
        resolutionCondition: 'An employee holds an active assignment on the project, or its open tasks close.',
        facts: { open: Math.min(open.length, 20) },
      }));
    }
    return out;
  },
};

const objectives: AttentionDetector = {
  id: 'objectives',
  run: ({ records, now, memory }) => {
    const campaigns = records.filter((item) => item.entityType === 'campaign');
    const projects = records.filter((item) => item.entityType === 'project');
    const tasks = records.filter((item) => item.entityType === 'task');
    const out: AttentionObservation[] = [];
    for (const objective of objectivesWithoutActiveWork({ campaigns, projects, tasks, goalGraph: [] })) {
      out.push(obs({
        detector: 'objectives',
        type: 'objective_idle',
        correlationKey: `objective:${objective.id}:idle`,
        title: `Idle objective: ${objective.title}`,
        summary: `No open work advances “${objective.objective}”.`,
        severity: 'medium',
        subject: { kind: 'campaign', id: objective.id, title: objective.title },
        affected: { objectiveIds: [objective.id] },
        evidence: [{ kind: 'campaign_objective', ref: objective.id, note: objective.objective, at: now }],
        observedAt: now,
        proposalSeed: `idle-objective:${objective.id}`,
        resolutionCondition: 'At least one open task advances the objective.',
      }));
    }
    if (memory.baselined) {
      for (const objective of strategicObjectives({ campaigns, goalGraph: [] })) {
        const hash = attentionHash(objective.objective);
        const previous = memory.objectives[objective.id];
        if (previous && previous !== hash) {
          out.push(obs({
            detector: 'objectives',
            type: 'objective_changed',
            kind: 'occurrence',
            correlationKey: `objective:${objective.id}:changed:${hash}`,
            title: `Objective changed: ${objective.title}`,
            summary: `The objective now reads “${objective.objective}”. Work planned against the old wording may need review.`,
            severity: 'medium',
            subject: { kind: 'campaign', id: objective.id, title: objective.title },
            affected: { objectiveIds: [objective.id], projectIds: campaigns.filter((item) => item.id === objective.id).map((item) => item.projectId ?? '') },
            evidence: [{ kind: 'campaign_objective', ref: objective.sourceRef, note: objective.objective, at: now }],
            observedAt: now,
            ttlHours: 72,
            requiresSemantic: true,
            resolutionCondition: 'Expires after 72 hours, or when acknowledged.',
          }));
        }
      }
    }
    return out;
  },
};

const projects: AttentionDetector = {
  id: 'projects',
  run: ({ records, now, memory }) => {
    const projectRecords = records.filter((item) => item.entityType === 'project');
    const tasks = records.filter((item) => item.entityType === 'task');
    const out: AttentionObservation[] = [];
    for (const project of stalledProjects(projectRecords, tasks)) {
      if (!isOpenWorkStatus(project.status) && project.status !== 'blocked' && project.status !== 'paused') continue;
      out.push(obs({
        detector: 'projects',
        type: 'stalled_project',
        correlationKey: `project:${project.id}:stalled`,
        title: `Stalled: ${project.title}`,
        summary: project.health === 'stalled' ? 'Project health is marked stalled.' : 'No open, unblocked work under this project.',
        severity: isHighPriority(project.priority) ? 'high' : 'medium',
        subject: { kind: 'project', id: project.id, title: project.title },
        affected: { projectIds: [project.id] },
        evidence: [{ kind: 'project', ref: project.path ?? project.id, note: project.health ?? project.status, at: now }],
        observedAt: now,
        proposalSeed: `stalled-project:${project.id}`,
        resolutionCondition: 'The project has open, unblocked work or is closed.',
        facts: { status: project.status ?? '', health: project.health ?? '' },
      }));
    }
    if (memory.baselined) {
      for (const project of projectRecords) {
        const previous = memory.projectStatuses[project.id];
        const done = project.status === 'completed' || project.status === 'done';
        if (done && previous && previous !== project.status) {
          out.push(obs({
            detector: 'projects',
            type: 'milestone_completed',
            kind: 'occurrence',
            correlationKey: `project:${project.id}:completed`,
            title: `Completed: ${project.title}`,
            summary: 'A project finished. Follow-up work (release, announcement, retrospective, dependent projects) may be due.',
            severity: 'low',
            subject: { kind: 'project', id: project.id, title: project.title },
            affected: { projectIds: [project.id] },
            evidence: [{ kind: 'project', ref: project.path ?? project.id, note: `${previous} → ${project.status}`, at: now }],
            observedAt: now,
            ttlHours: 7 * 24,
            proposalSeed: `follow-up:${project.id}`,
            resolutionCondition: 'Expires after 7 days, or when a follow-up is proposed.',
          }));
        }
      }
    }
    return out;
  },
};

const CONFLICT_KINDS = new Set(['contradiction', 'superseded_as_current', 'invalidated_assumption', 'duplicate_inconsistent_revision']);

const knowledge: AttentionDetector = {
  id: 'knowledge',
  run: ({ integrity, decisions, now }) => {
    const out: AttentionObservation[] = [];
    const open = (integrity?.findings ?? []).filter((item) => item.status === 'open');
    for (const finding of open.filter((item) => CONFLICT_KINDS.has(item.kind))) {
      out.push(obs({
        detector: 'knowledge',
        type: 'knowledge_conflict',
        correlationKey: `knowledge:${finding.sourceRef}:${finding.kind}`,
        title: `${finding.kind === 'invalidated_assumption' ? 'Assumption invalidated' : 'Conflicting knowledge'}: ${finding.sourceRef}`,
        summary: finding.summary,
        severity: finding.severity === 'critical' ? 'high' : finding.severity === 'warning' ? 'medium' : 'low',
        subject: { kind: 'knowledge', id: finding.sourceRef },
        evidence: [{ kind: 'integrity_finding', ref: finding.id, note: `${finding.summary} ${finding.remediationHint}`.trim(), at: now }, ...(finding.relatedRef ? [{ kind: 'source', ref: finding.relatedRef, at: now }] : [])],
        observedAt: now,
        requiresSemantic: finding.kind === 'contradiction' || finding.kind === 'invalidated_assumption',
        resolutionCondition: 'Knowledge Integrity no longer reports the finding as open.',
        facts: { kind: finding.kind, severity: finding.severity },
      }));
    }
    for (const decision of decisions ?? []) {
      const hits = open.filter((finding) => decision.evidence.some((ref) => ref && (ref.includes(finding.sourceRef) || finding.sourceRef.includes(ref))));
      if (!hits.length) continue;
      out.push(obs({
        detector: 'knowledge',
        type: 'decision_premise_changed',
        correlationKey: `decision:${decision.id}:premise`,
        title: `Decision may rest on changed evidence: ${decision.problem.slice(0, 80) || decision.id}`,
        summary: `${hits.length} source(s) this decision cites are now flagged (${[...new Set(hits.map((item) => item.kind.replaceAll('_', ' ')))].join(', ')}).`,
        severity: hits.some((item) => CONFLICT_KINDS.has(item.kind)) ? 'high' : 'medium',
        subject: { kind: 'decision', id: decision.id, title: decision.problem.slice(0, 80) },
        evidence: [{ kind: 'decision', ref: `workforce/decisions/${decision.id}.json`, at: now }, ...hits.slice(0, 4).map((item) => ({ kind: 'integrity_finding', ref: item.id, note: item.summary, at: now }))],
        observedAt: now,
        requiresSemantic: true,
        resolutionCondition: 'The cited sources are no longer flagged, or the decision is revisited.',
        facts: { findings: hits.map((item) => item.id).sort().join(',') },
      }));
    }
    return out;
  },
};

const people: AttentionDetector = {
  id: 'people',
  run: ({ snapshot, records, now }) => {
    const out: AttentionObservation[] = [];
    for (const employee of snapshot.employees.filter((item) => item.status === 'active')) {
      const failedTasks = snapshot.tasks.filter(
        (task) =>
          task.assignment?.assigneeEmployeeId === employee.id
          && task.assignment.lifecycle === 'failed'
          && !isAssignmentResolved(task.id, snapshot, records),
      );
      const empRuns = snapshot.executions.filter((run) => run.employeeId === employee.id);
      let lastSuccessIdx = -1;
      for (let idx = empRuns.length - 1; idx >= 0; idx -= 1) {
        if (empRuns[idx]!.processState === 'completed') {
          lastSuccessIdx = idx;
          break;
        }
      }
      const trailingRuns = lastSuccessIdx >= 0 ? empRuns.slice(lastSuccessIdx + 1) : empRuns;
      const failedRuns = trailingRuns.filter(
        (run) =>
          run.processState === 'failed'
          && (!run.assignmentTaskId || !isAssignmentResolved(run.assignmentTaskId, snapshot, records)),
      );
      const total = failedTasks.length + failedRuns.length;
      if (total < 3) continue;
      out.push(obs({
        detector: 'people',
        type: 'employee_failures',
        correlationKey: `employee:${employee.id}:failures`,
        title: `Repeated failures: ${employee.name ?? employee.title}`,
        summary: `${failedTasks.length} failed assignment(s) and ${failedRuns.length} failed run(s). The provider, skills or instructions may be wrong for this work.`,
        severity: total >= 6 ? 'high' : 'medium',
        subject: { kind: 'employee', id: employee.id, title: employee.name ?? employee.title },
        affected: { employeeIds: [employee.id], taskIds: failedTasks.map((item) => item.id) },
        evidence: [...failedTasks.slice(0, 4).map((item) => ({ kind: 'task', ref: item.id, note: item.title, at: now })), ...failedRuns.slice(-3).map((item) => ({ kind: 'execution', ref: item.id, note: item.providerId, at: now }))],
        observedAt: now,
        resolutionCondition: 'Fewer than three failed assignments or runs remain open for this employee.',
        facts: { band: total >= 6 ? 'many' : 'some' },
      }));
    }
    return out;
  },
};

const costs: AttentionDetector = {
  id: 'costs',
  run: ({ models, workSpecs, now }) => {
    const out: AttentionObservation[] = [];
    const at = Date.parse(now);
    const cost = (item: { reportedCostUsd?: number; estimatedCostUsd?: number }) => item.reportedCostUsd ?? item.estimatedCostUsd ?? 0;
    const outcomes = models?.outcomes ?? [];
    const lastDay = outcomes.filter((item) => at - Date.parse(item.recordedAt) <= DAY).reduce((sum, item) => sum + cost(item), 0);
    const prior = outcomes.filter((item) => { const age = at - Date.parse(item.recordedAt); return age > DAY && age <= 8 * DAY; });
    const dailyMean = prior.reduce((sum, item) => sum + cost(item), 0) / 7;
    if (lastDay >= 1 && lastDay > 3 * dailyMean) {
      out.push(obs({
        detector: 'costs',
        type: 'cost_anomaly',
        correlationKey: 'cost:daily',
        title: 'Unusual model spend',
        summary: `$${lastDay.toFixed(2)} in the last 24 hours against a 7-day daily mean of $${dailyMean.toFixed(2)}.`,
        severity: lastDay > 10 * Math.max(dailyMean, 0.1) ? 'high' : 'medium',
        subject: { kind: 'organisation', id: 'spend' },
        evidence: [{ kind: 'model_outcomes', ref: 'workforce/model-intelligence.json', note: `24h $${lastDay.toFixed(2)}, mean $${dailyMean.toFixed(2)}/day`, at: now }],
        observedAt: now,
        resolutionCondition: 'Spend in the last 24 hours returns below three times the 7-day mean.',
        facts: { band: Math.round(Math.log2(lastDay + 1)) },
      }));
    }
    for (const spec of workSpecs ?? []) {
      if (['delivered', 'failed', 'canceled'].includes(spec.state)) continue;
      if (spec.limits.maxCostUsd <= 0 || spec.usage.costUsd < 0.9 * spec.limits.maxCostUsd) continue;
      out.push(obs({
        detector: 'costs',
        type: 'cost_anomaly',
        correlationKey: `work:${spec.id}:budget`,
        title: `Near its cost limit: ${spec.title}`,
        summary: `$${spec.usage.costUsd.toFixed(2)} of $${spec.limits.maxCostUsd.toFixed(2)} spent.`,
        severity: 'low',
        subject: { kind: 'work_spec', id: spec.id, title: spec.title },
        affected: { employeeIds: spec.coordinatorEmployeeId ? [spec.coordinatorEmployeeId] : [] },
        evidence: [{ kind: 'work_spec', ref: `workforce/work-specifications/${spec.id}.json`, at: now }],
        observedAt: now,
        resolutionCondition: 'The work finishes or its limit is raised.',
      }));
    }
    return out;
  },
};

const models: AttentionDetector = {
  id: 'models',
  run: ({ models: registry, snapshot, now }) => {
    const out: AttentionObservation[] = [];
    if (!registry) return out;
    for (const entry of registry.entries.filter((item) => ['temporarily_unavailable', 'deprecated', 'retired'].includes(item.availability))) {
      const users = snapshot.employees.filter((employee) => employee.status === 'active' && employee.preferredModelId && (employee.preferredModelId === entry.providerModelId || employee.preferredModelId === entry.id));
      if (!users.length) continue;
      out.push(obs({
        detector: 'models',
        type: 'model_unavailable',
        correlationKey: `model:${entry.id}:availability`,
        title: `Model ${entry.availability.replaceAll('_', ' ')}: ${entry.displayName}`,
        summary: `${users.length} employee(s) prefer this model: ${users.map((item) => item.name ?? item.title).join(', ')}.`,
        severity: entry.availability === 'temporarily_unavailable' ? 'medium' : 'high',
        subject: { kind: 'model', id: entry.id, title: entry.displayName },
        affected: { employeeIds: users.map((item) => item.id) },
        evidence: [{ kind: 'model_registry', ref: entry.id, note: entry.availability, at: now }],
        observedAt: now,
        resolutionCondition: 'The model is callable again, or no active employee prefers it.',
        facts: { availability: entry.availability, users: users.length },
      }));
    }
    for (const event of registry.lifecycleEvents.filter((item) => !item.acknowledged && (item.kind === 'new_model' || item.kind === 'capability_change'))) {
      out.push(obs({
        detector: 'models',
        type: 'capability_available',
        kind: 'occurrence',
        correlationKey: `model-event:${event.id}`,
        title: `New capability: ${event.summary.slice(0, 90)}`,
        summary: event.summary,
        severity: 'info',
        subject: { kind: 'model', id: event.modelId },
        evidence: [{ kind: 'model_lifecycle', ref: event.id, note: event.summary, at: event.detectedAt }],
        observedAt: now,
        ttlHours: 14 * 24,
        requiresSemantic: true,
        resolutionCondition: 'Expires after 14 days, or when acknowledged.',
      }));
    }
    return out;
  },
};

function normaliseTitle(title: string): string {
  return title.toLowerCase().replace(/\b\d{1,4}([-/.]\d{1,2}){0,2}\b/g, ' ').replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const repetition: AttentionDetector = {
  id: 'repetition',
  run: ({ records, now }) => {
    const groups = new Map<string, LibraryWorkRecord[]>();
    for (const task of records.filter((item) => item.entityType === 'task')) {
      const key = normaliseTitle(task.title);
      if (key.split(' ').length < 2) continue;
      groups.set(key, [...(groups.get(key) ?? []), task]);
    }
    const out: AttentionObservation[] = [];
    for (const [key, tasks] of groups) {
      if (tasks.length < 3) continue;
      out.push(obs({
        detector: 'repetition',
        type: 'repeated_manual_work',
        correlationKey: `repeat:${key}`,
        title: `Repeated work: “${tasks[0]!.title}”`,
        summary: `${tasks.length} tasks look the same. A checklist, skill or automation may remove the repetition.`,
        severity: 'low',
        subject: { kind: 'pattern', id: key },
        affected: { projectIds: tasks.map((item) => item.projectId ?? ''), taskIds: tasks.map((item) => item.id) },
        evidence: tasks.slice(0, 5).map((item) => ({ kind: 'task', ref: item.path ?? item.id, note: item.title, at: now })),
        observedAt: now,
        proposalSeed: `repeat:${key}`,
        resolutionCondition: 'Fewer than three matching tasks remain.',
        facts: { band: tasks.length >= 6 ? 'many' : 'some' },
      }));
    }
    return out;
  },
};

const work: AttentionDetector = {
  id: 'work',
  run: ({ workSpecs, now }) => {
    const out: AttentionObservation[] = [];
    const specs = workSpecs ?? [];
    for (const spec of specs) {
      const stale = spec.state === 'awaiting_approval' && spec.approvals.some((item) => item.state === 'pending' && Date.parse(now) - Date.parse(item.requestedAt) > DAY);
      if (spec.state !== 'blocked' && spec.state !== 'failed' && !stale) continue;
      if (spec.state === 'failed') {
        const normTitle = normaliseTitle(spec.title);
        const specMs = Date.parse(spec.updatedAt);
        const superseded = normTitle.length > 0 && specs.some(
          (other) =>
            other.id !== spec.id
            && other.state === 'delivered'
            && normaliseTitle(other.title) === normTitle
            && Number.isFinite(Date.parse(other.updatedAt))
            && (!Number.isFinite(specMs) || Date.parse(other.updatedAt) > specMs),
        );
        if (superseded) continue;
      }
      const step = spec.steps.find((item) => item.state === 'blocked' || item.state === 'failed');
      out.push(obs({
        detector: 'work',
        type: 'work_stuck',
        correlationKey: `work:${spec.id}:state`,
        title: `${stale ? 'Waiting for your approval' : spec.state === 'failed' ? 'Work failed' : 'Work blocked'}: ${spec.title}`,
        summary: stale ? 'An approval has been pending for more than a day.' : step?.error ?? `The work is ${spec.state}.`,
        severity: stale ? 'medium' : spec.state === 'failed' ? 'high' : 'medium',
        subject: { kind: 'work_spec', id: spec.id, title: spec.title },
        affected: { employeeIds: [spec.coordinatorEmployeeId ?? '', step?.employeeId ?? ''] },
        evidence: [{ kind: 'work_spec', ref: `workforce/work-specifications/${spec.id}.json`, note: step ? `${step.title}: ${step.state}` : spec.state, at: now }],
        observedAt: now,
        resolutionCondition: 'The work is delivered, canceled or moving again.',
        facts: { state: spec.state, stale, step: step?.id ?? '' },
      }));
    }
    return out;
  },
};

const gaps: AttentionDetector = {
  id: 'gaps',
  run: ({ snapshot, records, now }) => {
    const out: AttentionObservation[] = [];
    for (const gap of snapshot.gaps.filter((item) => item.status === 'identified' || item.status === 'assessed')) {
      out.push(obs({
        detector: 'gaps',
        type: 'capability_gap',
        correlationKey: `gap:${gap.id}`,
        title: `Capability gap: ${gap.title}`,
        summary: gap.observedNeed,
        severity: (gap.affectedAssignmentIds?.length ?? 0) > 0 ? 'medium' : 'low',
        subject: { kind: 'capability_gap', id: gap.id, title: gap.title },
        affected: { taskIds: gap.affectedAssignmentIds ?? [] },
        evidence: [{ kind: 'capability_gap', ref: gap.id, note: gap.observedNeed, at: now }],
        observedAt: now,
        proposalSeed: `gap:${gap.id}`,
        resolutionCondition: 'The gap is proposed, implemented or closed.',
        facts: { status: gap.status },
      }));
    }
    for (const event of snapshot.events.filter((item) => item.category === 'blocker' && Date.parse(now) - Date.parse(item.at) <= 7 * DAY)) {
      const eventMs = Date.parse(event.at);
      if (event.assignmentTaskId) {
        if (isAssignmentResolved(event.assignmentTaskId, snapshot, records)) continue;
        const laterResolvedEvent = snapshot.events.some(
          (ev) =>
            ev.id !== event.id
            && ev.assignmentTaskId === event.assignmentTaskId
            && Date.parse(ev.at) > eventMs
            && (RESOLUTION_EVENT_RE.test(ev.category) || RESOLUTION_EVENT_RE.test(ev.title)),
        );
        if (laterResolvedEvent) continue;
      } else if (event.actorEmployeeId) {
        const hasOpenBlockedOrFailed = snapshot.tasks.some(
          (t) =>
            t.assignment?.assigneeEmployeeId === event.actorEmployeeId
            && (t.assignment?.lifecycle === 'blocked' || t.assignment?.lifecycle === 'failed' || t.assignment?.lifecycle === 'awaiting_credentials')
            && !isTaskClosedOrTerminal(t),
        );
        if (!hasOpenBlockedOrFailed) {
          const empExecs = snapshot.executions.filter((e) => e.employeeId === event.actorEmployeeId);
          const latestExecSucceeded = empExecs.length > 0 && empExecs[empExecs.length - 1]!.processState === 'completed';
          const laterEmployeeSuccess = snapshot.events.some(
            (ev) =>
              ev.id !== event.id
              && ev.actorEmployeeId === event.actorEmployeeId
              && Date.parse(ev.at) > eventMs
              && RESOLUTION_EVENT_RE.test(ev.category),
          );
          if (latestExecSucceeded || laterEmployeeSuccess) continue;
        }
      }
      out.push(obs({
        detector: 'gaps',
        type: 'blocker_event',
        kind: 'condition',
        correlationKey: `blocker:${event.title.toLowerCase()}`,
        title: `Blocker reported: ${event.title}`,
        summary: event.description ?? event.title,
        severity: event.severity === 'exception' ? 'high' : 'medium',
        subject: { kind: 'workforce_event', id: event.id, title: event.title },
        affected: { employeeIds: [event.actorEmployeeId ?? ''], projectIds: [event.projectId ?? ''], taskIds: [event.assignmentTaskId ?? ''] },
        evidence: [{ kind: 'workforce_event', ref: event.id, note: event.title, at: event.at }],
        observedAt: now,
        proposalSeed: `blocker:${event.title.toLowerCase()}`,
        resolutionCondition: 'The underlying assignment resolves, a newer run succeeds, or 7 days pass.',
      }));
    }
    return out;
  },
};

const SEVERITY_FROM_REC: Record<string, AttentionSeverity> = { critical: 'high', urgent: 'medium', attention: 'low', info: 'info' };

/** Existing deterministic library recommendations become one signal source instead of a parallel alert list. */
const library: AttentionDetector = {
  id: 'library',
  run: ({ recommendations, now }) => (recommendations ?? [])
    .filter((item) => item.category !== 'coverage' && !item.id.startsWith('overdue:'))
    .map((item) => obs({
      detector: 'library',
      type: 'library_signal',
      correlationKey: `rec:${item.id}`,
      title: item.title,
      summary: item.reason,
      severity: SEVERITY_FROM_REC[item.severity] ?? 'low',
      subject: { kind: item.entityId ? 'entity' : 'library', id: item.entityId ?? item.id },
      affected: { taskIds: item.entityId?.includes('-TASK-') ? [item.entityId] : [] },
      evidence: [{ kind: 'library_rule', ref: item.id, note: item.reason, at: now }],
      observedAt: now,
      resolutionCondition: 'The library rule no longer reports it.',
      facts: { category: item.category, severity: item.severity },
    })),
};


const assumptions: AttentionDetector = {
  id: 'assumptions',
  run: ({ assumptions: rows, now }) => {
    const out: AttentionObservation[] = [];
    for (const item of rows ?? []) {
      if (item.status !== 'contradicted') continue;
      if (!(item.impactIfIncorrect === 'high' || item.impactIfIncorrect === 'critical')) continue;
      const subjectIds = [...item.subjects, ...item.dependents];
      out.push(obs({
        detector: 'assumptions',
        type: 'assumption_invalidated',
        kind: 'condition',
        correlationKey: `assumption:${item.id}:invalidated`,
        title: `Assumption invalidated: ${item.statement.slice(0, 80)}`,
        summary: item.statement,
        severity: item.impactIfIncorrect === 'critical' ? 'critical' : 'high',
        subject: { kind: 'other', id: item.id, title: item.statement.slice(0, 60) },
        affected: {
          taskIds: subjectIds.filter((ref) => ref.kind === 'task' || ref.kind === 'work_spec').map((ref) => ref.id),
          projectIds: subjectIds.filter((ref) => ref.kind === 'project').map((ref) => ref.id),
          objectiveIds: subjectIds.filter((ref) => ref.kind === 'objective').map((ref) => ref.id),
          employeeIds: item.proposingEmployeeId ? [item.proposingEmployeeId] : [],
        },
        evidence: [{ kind: 'assumption', ref: item.id, note: item.statement.slice(0, 160), at: now }, ...item.evidence.slice(0, 3).map((entry) => ({ kind: 'evidence', ref: entry.ref, at: now }))],
        observedAt: now,
        proposalSeed: `assumption:${item.id}`,
        resolutionCondition: 'The assumption is no longer contradicted (supported, superseded, or resolved).',
        requiresSemantic: false,
        facts: { impact: item.impactIfIncorrect, status: item.status },
      }));
    }
    return out;
  },
};

export const DEFAULT_ATTENTION_DETECTORS: readonly AttentionDetector[] = [
  taskHealth, deadlines, routing, ownership, objectives, projects, knowledge, assumptions, people, costs, models, repetition, work, gaps, library,
];

export function detectAttentionSignals(
  input: AttentionInputs,
  detectors: readonly AttentionDetector[] = DEFAULT_ATTENTION_DETECTORS,
): { observations: AttentionObservation[]; ran: string[]; failed: Array<{ detector: string; message: string }>; memory: AttentionMemory } {
  const observations: AttentionObservation[] = [];
  const ran: string[] = [];
  const failed: Array<{ detector: string; message: string }> = [];
  for (const detector of detectors) {
    try {
      observations.push(...detector.run(input));
      ran.push(detector.id);
    } catch (error) {
      failed.push({ detector: detector.id, message: error instanceof Error ? error.message : String(error) });
    }
  }
  const memory: AttentionMemory = {
    baselined: true,
    objectives: Object.fromEntries(strategicObjectives({ campaigns: input.records.filter((item) => item.entityType === 'campaign'), goalGraph: [] }).map((item) => [item.id, attentionHash(item.objective)])),
    projectStatuses: Object.fromEntries(input.records.filter((item) => item.entityType === 'project').map((item) => [item.id, item.status ?? ''])),
  };
  return { observations, ran, failed, memory };
}
