/**
 * Workforce Work Log — pure, browser-safe read-only projection over canonical
 * workforce tasks, executions, decisions, events, and activity-journal records.
 *
 * Owner: this module (`@mmg/domain/workforce/workLog`). No second database is
 * maintained; desktop `workforceService.workLog()` loads canonical records and
 * delegates filtering, stats, pagination, and export formatting here.
 */
import type {
  AssignmentLifecycle,
  ChatAttachmentRef,
  Employee,
  EmployeeStatus,
  OrgUnit,
  OriginatingPromptSnapshot,
  Position,
  WorkKind,
  WorkforceEvent,
  WorkforceExecution,
  WorkforceTask,
} from './engine.js';

export type { ChatAttachmentRef, OriginatingPromptSnapshot } from './engine.js';
import type { DecisionRecord } from './decisionRecords.js';
import { employeeLabel } from './labels.js';
import { getQaEvidenceStatus } from './qaGate.js';
import { getQaLoopStatus } from './qaAutoApproval.js';
import {
  collectAllWorkLogMilestones,
  isWorkLogCategory,
  type ManualMilestoneCategory,
  type ManualMilestoneInput,
  type ManualMilestoneRecord,
  type ProjectedMilestone,
  type WorkLogCategory,
  type WorkLogCategoryFilter,
  type WorkLogMilestoneSources,
} from './workLogMilestones.js';

export type {
  ManualMilestoneCategory,
  ManualMilestoneInput,
  ManualMilestoneRecord,
  WorkLogCategory,
  WorkLogCategoryFilter,
  WorkLogMilestoneSources,
} from './workLogMilestones.js';

export type WorkLogOutcome =
  | 'auto_approved'
  | 'approved'
  | 'completed'
  | 'discarded'
  | 'failed'
  | 'open';

export type WorkLogOutcomeFilter = 'all' | WorkLogOutcome;

export type WorkLogDatePreset = '7d' | '30d' | '90d' | '1y' | 'all' | 'custom';

export type WorkLogTaskInput = WorkforceTask & {
  description?: string;
  createdAt?: string;
  updatedAt?: string;
  completedAt?: string;
  startAt?: string;
  dueAt?: string;
  tags?: string[];
};

export type WorkLogExecutionInput = WorkforceExecution & {
  createdAt?: string;
  updatedAt?: string;
};

export type WorkLogActivityJournalEntry = {
  id: string;
  at: string;
  kind?: string;
  title?: string;
  summary?: string;
  actor?: string;
  taskId?: string;
  workSpecId?: string;
  deliverableId?: string;
  refs?: string[];
};

/**
 * Normalizes a canonical `ActivityJournalEntry` (from `workforce/activity-journal.json`,
 * using `type`, `description`/`outcome`, `actorId`, `relatedRefs`, `evidenceRefs`) or a
 * pre-normalized record into a `WorkLogActivityJournalEntry`.
 */
export function normalizeActivityJournalEntry(
  raw: Record<string, unknown>,
): WorkLogActivityJournalEntry | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const at = typeof raw.at === 'string' ? raw.at.trim() : '';
  if (!id || !at) return null;

  const stringArray = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((s) => s.trim()) : [];

  const refs = uniqueStrings([
    ...stringArray(raw.relatedRefs),
    ...stringArray(raw.evidenceRefs),
    ...stringArray(raw.refs),
  ]);

  const kind =
    (typeof raw.type === 'string' && raw.type.trim()) ||
    (typeof raw.kind === 'string' && raw.kind.trim()) ||
    undefined;
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : undefined;
  const summary =
    (typeof raw.outcome === 'string' && raw.outcome.trim()) ||
    (typeof raw.description === 'string' && raw.description.trim()) ||
    (typeof raw.summary === 'string' && raw.summary.trim()) ||
    undefined;
  const actor =
    (typeof raw.actorId === 'string' && raw.actorId.trim()) ||
    (typeof raw.actor === 'string' && raw.actor.trim()) ||
    undefined;
  const taskId =
    (typeof raw.taskId === 'string' && raw.taskId.trim()) ||
    refs.find((ref) => /^MMG-TASK-/i.test(ref)) ||
    undefined;
  const workSpecId = typeof raw.workSpecId === 'string' && raw.workSpecId.trim() ? raw.workSpecId.trim() : undefined;
  const deliverableId =
    typeof raw.deliverableId === 'string' && raw.deliverableId.trim() ? raw.deliverableId.trim() : undefined;

  return {
    id,
    at,
    ...(kind ? { kind } : {}),
    ...(title ? { title } : {}),
    ...(summary ? { summary } : {}),
    ...(actor ? { actor } : {}),
    ...(taskId ? { taskId } : {}),
    ...(workSpecId ? { workSpecId } : {}),
    ...(deliverableId ? { deliverableId } : {}),
    ...(refs.length > 0 ? { refs } : {}),
  };
}

export type WorkLogSourceSnapshot = {
  units: readonly OrgUnit[];
  positions: readonly Position[];
  employees: readonly Employee[];
  tasks: readonly WorkLogTaskInput[];
  executions: readonly WorkLogExecutionInput[];
  events: readonly WorkforceEvent[];
  decisions?: readonly DecisionRecord[];
  activityJournal?: readonly WorkLogActivityJournalEntry[];
  /** Curated read-only sources for company-wide milestones. */
  milestones?: WorkLogMilestoneSources;
  /** Reference clock ISO string for relative date presets (defaults to current time). */
  now?: string;
};

export type WorkLogFilters = {
  query?: string;
  employeeId?: string;
  unitId?: string;
  workKind?: WorkKind | 'all';
  outcome?: WorkLogOutcomeFilter;
  category?: WorkLogCategoryFilter;
  milestonesOnly?: boolean;
  datePreset?: WorkLogDatePreset;
  from?: string;
  to?: string;
  sort?: 'newest' | 'oldest';
  offset?: number;
  limit?: number;
};

export type WorkLogExecutionItem = {
  id: string;
  title: string;
  employeeId: string;
  employeeLabel: string;
  providerId: string;
  modelId?: string;
  processState: string;
  liveVerified: boolean;
  localMs?: number;
  tokens?: number;
  cost?: number;
  at?: string;
  evidenceRefs: string[];
};

export type WorkLogExecutionSummary = {
  count: number;
  providers: string[];
  models: string[];
  totalLocalMs: number;
  totalTokens: number;
  reportedCost: number;
  estimatedCost: number;
  liveVerified: boolean;
  latestState?: string;
  items: WorkLogExecutionItem[];
};

export type WorkLogQaSummary = {
  status: 'auto_merged' | 'passed' | 'iterating' | 'escalated' | 'bypassed' | 'verifying' | 'none';
  rounds: number;
  maxRounds?: number;
  qaEmployeeId?: string;
  qaEmployeeLabel?: string;
  verdictSummary?: string;
  escalationReasons: string[];
  verifiedCriteria: string[];
  subjectiveOrUnverifiedCriteria: string[];
};

export type WorkLogDecisionSummary = {
  id: string;
  at: string;
  actorLabel?: string;
  recommendation: string;
  outcome?: string;
  evidence: string[];
  source: 'decision_record' | 'event';
};

export type WorkLogGitSummary = {
  branch?: string;
  commits: string[];
  merged: boolean;
  pushed: boolean;
  changedFiles: string[];
};

export type WorkLogAttachmentRef = {
  kind: 'input' | 'output' | 'artifact' | 'deliverable' | 'evidence' | 'prompt_attachment';
  ref: string;
  label?: string;
  note?: string;
};

export type WorkLogTimelineKind =
  | 'instruction'
  | 'execution'
  | 'qa'
  | 'decision'
  | 'completion'
  | 'status'
  | 'reply'
  | 'journal'
  | 'event';

export type WorkLogTimelineItem = {
  id: string;
  at?: string;
  kind: WorkLogTimelineKind;
  title: string;
  detail?: string;
  actorLabel?: string;
  severity?: 'info' | 'attention' | 'exception';
};

export type WorkLogEntry = {
  taskId: string;
  category: WorkLogCategory;
  isMilestone: boolean;
  sourceLabel?: string;
  entityRef?: string;
  manualMilestoneId?: string;
  title: string;
  description?: string;
  acceptanceCriteria?: string;
  originatingPrompt?: OriginatingPromptSnapshot;
  status: string;
  lifecycle: AssignmentLifecycle;
  outcome: WorkLogOutcome;
  outcomeLabel: string;
  workKind: WorkKind;
  priority?: string;
  projectId?: string;
  workSpecId?: string;
  workStepId?: string;
  assigneeEmployeeId?: string;
  assigneeLabel: string;
  assigneeStatus: EmployeeStatus | 'former' | 'unassigned';
  requesterEmployeeId?: string;
  requesterLabel?: string;
  supervisorEmployeeId?: string;
  supervisorLabel?: string;
  unitId?: string;
  unitTitle: string;
  startedAt?: string;
  activityAt?: string;
  completedAt?: string;
  summary?: string;
  executions: WorkLogExecutionSummary;
  qa: WorkLogQaSummary;
  decisions: WorkLogDecisionSummary[];
  git: WorkLogGitSummary;
  attachments: WorkLogAttachmentRef[];
  deliverableIds: string[];
  timeline: WorkLogTimelineItem[];
};

export type WorkLogDepartmentStat = {
  unitId: string;
  unitTitle: string;
  total: number;
  completed: number;
  discarded: number;
  failed: number;
  open: number;
};

export type WorkLogEmployeeStat = {
  employeeId: string;
  employeeLabel: string;
  employeeStatus: EmployeeStatus | 'former' | 'unassigned';
  unitId?: string;
  unitTitle: string;
  total: number;
  completed: number;
  discarded: number;
  failed: number;
  open: number;
};

export type WorkLogStats = {
  total: number;
  milestones: number;
  byCategory: Record<WorkLogCategory, number>;
  completed: number;
  approved: number;
  autoApproved: number;
  markedCompleted: number;
  discarded: number;
  failed: number;
  open: number;
  liveVerifiedCount: number;
  totalExecutions: number;
  byDepartment: WorkLogDepartmentStat[];
  byEmployee: WorkLogEmployeeStat[];
};

export type WorkLogFacets = {
  employees: Array<{
    id: string;
    label: string;
    status: EmployeeStatus | 'former';
    unitId?: string;
  }>;
  departments: Array<{
    id: string;
    title: string;
  }>;
  workKinds: WorkKind[];
};

export type WorkLogQueryResult = {
  entries: WorkLogEntry[];
  totalMatched: number;
  totalAll: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  stats: WorkLogStats;
  facets: WorkLogFacets;
  appliedFilters: {
    query: string;
    employeeId: string;
    unitId: string;
    workKind: WorkKind | 'all';
    outcome: WorkLogOutcomeFilter;
    category: WorkLogCategoryFilter;
    milestonesOnly: boolean;
    datePreset: WorkLogDatePreset;
    from?: string;
    to?: string;
    sort: 'newest' | 'oldest';
  };
};

const OUTCOME_LABELS: Record<WorkLogOutcome, string> = {
  auto_approved: 'QA Auto-approved',
  approved: 'Approved & Merged',
  completed: 'Completed',
  discarded: 'Discarded',
  failed: 'Failed',
  open: 'Open',
};

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseIsoMs(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : undefined;
}

function parseBoundaryMs(value: string | undefined, endOfDay: boolean): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return Date.parse(endOfDay ? `${trimmed}T23:59:59.999Z` : `${trimmed}T00:00:00.000Z`);
  }
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : undefined;
}

function resolveDateRange(
  preset: WorkLogDatePreset,
  from: string | undefined,
  to: string | undefined,
  nowIso: string,
): { fromMs?: number; toMs?: number; fromIso?: string; toIso?: string } {
  const nowMs = parseIsoMs(nowIso) ?? Date.now();
  if (preset === 'all') return {};
  if (preset === 'custom') {
    const fromMs = parseBoundaryMs(from, false);
    const toMs = parseBoundaryMs(to, true);
    return {
      ...(fromMs !== undefined ? { fromMs, fromIso: from?.trim() } : {}),
      ...(toMs !== undefined ? { toMs, toIso: to?.trim() } : {}),
    };
  }
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : preset === '90d' ? 90 : 365;
  const fromMs = nowMs - days * DAY_MS;
  return {
    fromMs,
    toMs: nowMs,
    fromIso: new Date(fromMs).toISOString().slice(0, 10),
    toIso: new Date(nowMs).toISOString().slice(0, 10),
  };
}

function formatPerson(
  employeeId: string | undefined,
  employeesById: Map<string, Employee>,
  positionsById: Map<string, Position>,
): { label: string; status: EmployeeStatus | 'former' | 'unassigned'; unitId?: string } {
  if (!employeeId) {
    return { label: 'Unassigned', status: 'unassigned' };
  }
  const employee = employeesById.get(employeeId);
  if (!employee) {
    return { label: `${employeeId} (former)`, status: 'former' };
  }
  const positionTitle = positionsById.get(employee.positionId)?.title;
  const base = employeeLabel(employee, positionTitle);
  if (employee.status === 'disabled') {
    return { label: `${base} (disabled)`, status: 'disabled', unitId: employee.unitId };
  }
  if (employee.status === 'paused') {
    return { label: `${base} (paused)`, status: 'paused', unitId: employee.unitId };
  }
  return { label: base, status: 'active', unitId: employee.unitId };
}

function tryParseJson(raw: string | undefined): Record<string, unknown> | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return undefined;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function uniqueStrings(values: readonly (string | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const clean = value?.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function isBranchRef(ref: string): boolean {
  return /^(wf\/|feature\/|fix\/|chore\/|main$|master$)/.test(ref);
}

function isCommitRef(ref: string): boolean {
  return /^[0-9a-f]{7,40}$/i.test(ref);
}

function isDeliverableRef(ref: string): boolean {
  return /^MMG-DELIV-/i.test(ref) || /^deliverables?\//i.test(ref);
}

function classifyOutcome(input: {
  task: WorkLogTaskInput;
  lifecycle: AssignmentLifecycle;
  qaStatus: WorkLogQaSummary['status'];
  taskEvents: readonly WorkforceEvent[];
  taskDecisions: readonly DecisionRecord[];
}): WorkLogOutcome {
  const { task, lifecycle, qaStatus, taskEvents, taskDecisions } = input;
  if (lifecycle === 'canceled' || task.status === 'cancelled' || task.status === 'rejected') {
    return 'discarded';
  }
  if (lifecycle === 'failed') {
    return 'failed';
  }
  if (lifecycle === 'completed' || task.status === 'completed') {
    const hasQaAutoMergeEvent = taskEvents.some((ev) => {
      const detail = tryParseJson(ev.detail);
      if (detail?.kind === 'qa_auto_merge') return true;
      return /^QA-approved\s*&\s*merged/i.test(ev.title);
    });
    const hasQaAutoMergeDecision = taskDecisions.some(
      (dec) => /QA Engineer .* approved and merged/i.test(dec.outcome ?? '') || /^QA-approved by /i.test(dec.recommendation),
    );
    if (qaStatus === 'auto_merged' || hasQaAutoMergeEvent || hasQaAutoMergeDecision) {
      return 'auto_approved';
    }
    const hasOwnerApprovalDecision = taskDecisions.some(
      (dec) => dec.id === `dec-approved-${task.id}` || /owner approved|approved and merged/i.test(dec.outcome ?? dec.recommendation),
    );
    const hasOwnerApprovalEvent = taskEvents.some(
      (ev) => ev.category === 'decision' && /owner approved|approved & merged|approved and merged|merged into/i.test(ev.title),
    );
    if (hasOwnerApprovalDecision || hasOwnerApprovalEvent) {
      return 'approved';
    }
    return 'completed';
  }
  return 'open';
}

function eventToTimelineKind(ev: WorkforceEvent): WorkLogTimelineKind {
  if (ev.category === 'instruction') return 'instruction';
  if (ev.category === 'reply') return 'reply';
  if (ev.category === 'completion') return 'completion';
  if (ev.category === 'status' || ev.category === 'blocker') return 'status';
  if (ev.category === 'decision') {
    if (/^QA\b|QA-approved|QA iterating|Escalated to Owner/i.test(ev.title)) return 'qa';
    return 'decision';
  }
  return 'event';
}

const BACKFILL_WINDOW_MS = 15 * 60 * 1000;

function parsePromptAttachmentsFromDetail(detail: string | undefined): ChatAttachmentRef[] {
  const parsed = tryParseJson(detail);
  const rawList = parsed?.attachments;
  if (!Array.isArray(rawList)) return [];
  const out: ChatAttachmentRef[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    if (!id) continue;
    out.push({
      id,
      ...(typeof row.name === 'string' && row.name.trim() ? { name: row.name.trim() } : {}),
      ...(typeof row.kind === 'string' && row.kind.trim() ? { kind: row.kind.trim() } : {}),
      ...(typeof row.mimeType === 'string' && row.mimeType.trim() ? { mimeType: row.mimeType.trim() } : {}),
      ...(typeof row.byteSize === 'number' && Number.isFinite(row.byteSize) ? { byteSize: row.byteSize } : {}),
      ...(typeof row.stagedPath === 'string' && row.stagedPath.trim() ? { stagedPath: row.stagedPath.trim() } : {}),
      ...(typeof row.libraryRelativePath === 'string' && row.libraryRelativePath.trim()
        ? { libraryRelativePath: row.libraryRelativePath.trim() }
        : {}),
    });
  }
  return out;
}

function instructionEventToPrompt(ev: WorkforceEvent): OriginatingPromptSnapshot {
  const attachments = parsePromptAttachmentsFromDetail(ev.detail);
  return {
    text: ev.title,
    sentAt: ev.at,
    ...(ev.actorEmployeeId ? { employeeId: ev.actorEmployeeId } : {}),
    ...(attachments.length > 0 ? { attachments } : {}),
  };
}

/**
 * Best-effort read-only backfill for existing tasks created before `originatingPrompt`
 * was persisted. Never mutates canonical files.
 */
function backfillOriginatingPrompt(
  task: WorkLogTaskInput,
  taskEvents: readonly WorkforceEvent[],
  allEvents: readonly WorkforceEvent[],
): OriginatingPromptSnapshot | undefined {
  // 1. Direct unambiguous match: an instruction event explicitly linked to this task.
  const directInstruction = taskEvents.find((ev) => ev.category === 'instruction' && ev.title.trim().length > 0);
  if (directInstruction) {
    return instructionEventToPrompt(directInstruction);
  }

  // 2. Delegated task match: find the conversation (correlationId) on the task's creation event
  //    and match the immediately preceding owner instruction in that conversation.
  const creationEvent = taskEvents.find(
    (ev) => (ev.category === 'objective_created' || ev.category === 'delegation') && Boolean(ev.correlationId),
  );
  const conversationId = creationEvent?.correlationId;
  const creationMs = parseIsoMs(creationEvent?.at ?? task.createdAt ?? task.assignment?.acceptedAt);
  if (!conversationId || creationMs === undefined) return undefined;

  const candidates = allEvents
    .filter((ev) => {
      if (ev.category !== 'instruction') return false;
      if (ev.correlationId !== conversationId) return false;
      if (!ev.title.trim()) return false;
      // Skip instructions explicitly bound to a different task
      if (ev.assignmentTaskId && ev.assignmentTaskId !== task.id) return false;
      const ms = parseIsoMs(ev.at);
      if (ms === undefined) return false;
      return ms <= creationMs && creationMs - ms <= BACKFILL_WINDOW_MS;
    })
    .sort((a, b) => (parseIsoMs(a.at) ?? 0) - (parseIsoMs(b.at) ?? 0));

  const latest = candidates[candidates.length - 1];
  return latest ? instructionEventToPrompt(latest) : undefined;
}

function projectTask(
  task: WorkLogTaskInput,
  ctx: {
    employeesById: Map<string, Employee>;
    positionsById: Map<string, Position>;
    unitsById: Map<string, OrgUnit>;
    executionsByTask: Map<string, WorkLogExecutionInput[]>;
    eventsByTask: Map<string, WorkforceEvent[]>;
    decisionsByTask: Map<string, DecisionRecord[]>;
    journalByTask: Map<string, WorkLogActivityJournalEntry[]>;
    journalByWorkSpec: Map<string, WorkLogActivityJournalEntry[]>;
    allEvents: readonly WorkforceEvent[];
  },
): WorkLogEntry {
  const assignment = task.assignment ?? {};
  const lifecycle: AssignmentLifecycle = assignment.lifecycle ?? (task.status === 'completed' ? 'completed' : task.status === 'cancelled' ? 'canceled' : 'proposed');
  const workKind: WorkKind = assignment.workKind ?? 'general';

  const assignee = formatPerson(assignment.assigneeEmployeeId, ctx.employeesById, ctx.positionsById);
  const requester = assignment.requesterEmployeeId
    ? formatPerson(assignment.requesterEmployeeId, ctx.employeesById, ctx.positionsById)
    : undefined;
  const supervisor = assignment.supervisorEmployeeId
    ? formatPerson(assignment.supervisorEmployeeId, ctx.employeesById, ctx.positionsById)
    : undefined;

  const taskEvents = [...(ctx.eventsByTask.get(task.id) ?? [])].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  const taskExecutions = [...(ctx.executionsByTask.get(task.id) ?? [])].sort((a, b) =>
    (a.createdAt ?? a.updatedAt ?? '').localeCompare(b.createdAt ?? b.updatedAt ?? ''),
  );
  const taskDecisions = [...(ctx.decisionsByTask.get(task.id) ?? [])].sort((a, b) =>
    (a.updatedAt ?? a.createdAt ?? '').localeCompare(b.updatedAt ?? b.createdAt ?? ''),
  );
  const journalItems = [
    ...(ctx.journalByTask.get(task.id) ?? []),
    ...(assignment.workSpecId ? (ctx.journalByWorkSpec.get(assignment.workSpecId) ?? []) : []),
  ].filter((item, idx, arr) => arr.findIndex((row) => row.id === item.id) === idx);

  // Resolve department/unit from assignee, or fall back to an event's unitId
  const unitId = assignee.unitId ?? taskEvents.find((ev) => ev.unitId)?.unitId;
  const unitTitle = unitId ? (ctx.unitsById.get(unitId)?.title ?? unitId) : 'Unassigned';

  // Executions summary
  let totalLocalMs = 0;
  let totalTokens = 0;
  let reportedCost = 0;
  let estimatedCost = 0;
  let liveVerified = false;
  const execItems: WorkLogExecutionItem[] = taskExecutions.map((exec) => {
    const usage = exec.usage;
    if (typeof usage?.localMs === 'number') totalLocalMs += usage.localMs;
    if (typeof usage?.tokens === 'number') totalTokens += usage.tokens;
    if (typeof usage?.reportedCost === 'number') reportedCost += usage.reportedCost;
    if (typeof usage?.estimatedCost === 'number') estimatedCost += usage.estimatedCost;
    if (exec.liveVerified) liveVerified = true;
    const person = formatPerson(exec.employeeId, ctx.employeesById, ctx.positionsById);
    return {
      id: exec.id,
      title: exec.title,
      employeeId: exec.employeeId,
      employeeLabel: person.label,
      providerId: exec.providerId,
      ...(exec.modelId ? { modelId: exec.modelId } : {}),
      processState: exec.processState,
      liveVerified: exec.liveVerified === true,
      ...(typeof usage?.localMs === 'number' ? { localMs: usage.localMs } : {}),
      ...(typeof usage?.tokens === 'number' ? { tokens: usage.tokens } : {}),
      ...(typeof (usage?.reportedCost ?? usage?.estimatedCost) === 'number'
        ? { cost: usage?.reportedCost ?? usage?.estimatedCost }
        : {}),
      ...(exec.updatedAt ?? exec.createdAt ? { at: exec.updatedAt ?? exec.createdAt } : {}),
      evidenceRefs: [...(exec.evidenceRefs ?? [])],
    };
  });

  const executions: WorkLogExecutionSummary = {
    count: taskExecutions.length,
    providers: uniqueStrings(taskExecutions.map((item) => item.providerId)),
    models: uniqueStrings(taskExecutions.map((item) => item.modelId)),
    totalLocalMs,
    totalTokens,
    reportedCost,
    estimatedCost,
    liveVerified,
    latestState: taskExecutions[taskExecutions.length - 1]?.processState,
    items: execItems,
  };

  // QA summary from evidence + events
  const evidence = assignment.evidence ?? [];
  const qaLoop = getQaLoopStatus(evidence);
  const qaPass = getQaEvidenceStatus(evidence);
  const qaEvents = taskEvents.filter(
    (ev) =>
      ev.category === 'decision' &&
      (/^QA\b|QA-approved|QA iterating|Escalated to Owner/i.test(ev.title) ||
        tryParseJson(ev.detail)?.kind === 'qa_auto_merge'),
  );
  const qaAutoMergeDetail = qaEvents
    .map((ev) => tryParseJson(ev.detail))
    .find((detail) => detail?.kind === 'qa_auto_merge');
  const qaIteratingCount = qaEvents.filter((ev) => /QA iterating/i.test(ev.title)).length;

  let qaStatus: WorkLogQaSummary['status'] = 'none';
  if (qaLoop?.state === 'auto_merged' || qaAutoMergeDetail) qaStatus = 'auto_merged';
  else if (qaLoop?.state === 'escalated') qaStatus = 'escalated';
  else if (qaLoop?.state === 'iterating') qaStatus = 'iterating';
  else if (qaLoop?.state === 'verifying') qaStatus = 'verifying';
  else if (qaPass.state === 'passed') qaStatus = 'passed';
  else if (qaPass.state === 'bypassed') qaStatus = 'bypassed';
  else if (qaEvents.some((ev) => /^QA-approved/i.test(ev.title))) qaStatus = 'auto_merged';
  else if (qaEvents.some((ev) => /^Escalated to Owner/i.test(ev.title))) qaStatus = 'escalated';
  else if (qaIteratingCount > 0) qaStatus = 'iterating';

  const qaEmployeeId =
    (typeof qaAutoMergeDetail?.qaEmployeeId === 'string' ? qaAutoMergeDetail.qaEmployeeId : undefined) ??
    (qaPass.state === 'passed' && qaPass.ref && qaPass.ref !== 'qa_bypass' ? qaPass.ref : undefined) ??
    qaEvents[qaEvents.length - 1]?.actorEmployeeId;
  const qaEmployeeLabel =
    (typeof qaAutoMergeDetail?.qaName === 'string' ? qaAutoMergeDetail.qaName : undefined) ??
    (qaEmployeeId ? formatPerson(qaEmployeeId, ctx.employeesById, ctx.positionsById).label : undefined);
  const verdictSummary =
    (typeof qaAutoMergeDetail?.qaSummary === 'string' ? qaAutoMergeDetail.qaSummary : undefined) ??
    qaLoop?.detail ??
    (qaPass.state === 'passed' || qaPass.state === 'bypassed' ? qaPass.note : undefined) ??
    qaEvents[qaEvents.length - 1]?.title;

  const qa: WorkLogQaSummary = {
    status: qaStatus,
    rounds: qaLoop?.round ?? (qaIteratingCount > 0 ? qaIteratingCount + (qaStatus === 'auto_merged' || qaStatus === 'passed' ? 1 : 0) : qaStatus !== 'none' && qaStatus !== 'bypassed' ? 1 : 0),
    ...(qaLoop?.maxRounds ? { maxRounds: qaLoop.maxRounds } : {}),
    ...(qaEmployeeId ? { qaEmployeeId } : {}),
    ...(qaEmployeeLabel ? { qaEmployeeLabel } : {}),
    ...(verdictSummary ? { verdictSummary } : {}),
    escalationReasons: qaLoop?.reason ? [qaLoop.reason] : [],
    verifiedCriteria: [...(qaLoop?.verifiedCriteria ?? [])],
    subjectiveOrUnverifiedCriteria: [...(qaLoop?.subjectiveOrUnverifiedCriteria ?? [])],
  };

  // Outcome classification
  const outcome = classifyOutcome({
    task,
    lifecycle,
    qaStatus,
    taskEvents,
    taskDecisions,
  });

  // Decisions list (canonical decision records + decision events)
  const decisions: WorkLogDecisionSummary[] = taskDecisions.map((dec) => ({
    id: dec.id,
    at: dec.updatedAt ?? dec.createdAt,
    ...(dec.employeeId ? { actorLabel: formatPerson(dec.employeeId, ctx.employeesById, ctx.positionsById).label } : {}),
    recommendation: dec.recommendation,
    ...(dec.outcome ? { outcome: dec.outcome } : {}),
    evidence: [...dec.evidence],
    source: 'decision_record',
  }));
  for (const ev of taskEvents) {
    if (ev.category !== 'decision') continue;
    decisions.push({
      id: ev.id,
      at: ev.at,
      ...(ev.actorEmployeeId ? { actorLabel: formatPerson(ev.actorEmployeeId, ctx.employeesById, ctx.positionsById).label } : {}),
      recommendation: ev.title,
      ...(ev.description ? { outcome: ev.description } : {}),
      evidence: [...(ev.evidenceRefs ?? [])],
      source: 'event',
    });
  }
  decisions.sort((a, b) => a.at.localeCompare(b.at));

  // Git / branch / merge metadata
  const allRefs = uniqueStrings([
    ...(assignment.outputRefs ?? []),
    ...taskExecutions.flatMap((exec) => exec.evidenceRefs ?? []),
    ...evidence.filter((item) => ['branch', 'git_branch', 'commit', 'git_commit', 'merge'].includes(item.kind)).map((item) => item.ref),
  ]);
  const branch =
    evidence.find((item) => item.kind === 'branch' || item.kind === 'git_branch')?.ref ??
    allRefs.find(isBranchRef);
  const commits = uniqueStrings([
    ...evidence.filter((item) => item.kind === 'commit' || item.kind === 'git_commit').map((item) => item.ref),
    ...allRefs.filter(isCommitRef),
  ]);
  const changedFiles = uniqueStrings([
    ...(Array.isArray(qaAutoMergeDetail?.files) ? qaAutoMergeDetail.files.filter((f): f is string => typeof f === 'string') : []),
    ...taskDecisions.flatMap((dec) =>
      dec.evidence
        .filter((line) => line.startsWith('Changed: '))
        .map((line) => line.slice('Changed: '.length).trim()),
    ),
  ]);
  const merged = outcome === 'approved' || outcome === 'auto_approved';
  const pushed = qaAutoMergeDetail?.pushed === true;
  const git: WorkLogGitSummary = {
    ...(branch ? { branch } : {}),
    commits,
    merged,
    pushed,
    changedFiles,
  };

  // Originating owner prompt (persisted on task, or read-only backfill from conversation history)
  const originatingPrompt = task.originatingPrompt ?? backfillOriginatingPrompt(task, taskEvents, ctx.allEvents);

  // Attachments & deliverables
  const attachments: WorkLogAttachmentRef[] = [];
  const seenAttach = new Set<string>();
  const pushAttach = (kind: WorkLogAttachmentRef['kind'], ref: string, note?: string, label?: string) => {
    const clean = ref.trim();
    if (!clean) return;
    const key = `${kind}:${clean}`;
    if (seenAttach.has(key)) return;
    seenAttach.add(key);
    attachments.push({ kind, ref: clean, ...(label ? { label } : {}), ...(note ? { note } : {}) });
  };
  for (const att of originatingPrompt?.attachments ?? []) {
    pushAttach('prompt_attachment', att.id, att.name, att.name);
  }
  for (const ref of assignment.inputRefs ?? []) pushAttach('input', ref);
  for (const ref of assignment.outputRefs ?? []) {
    if (isBranchRef(ref)) continue;
    pushAttach(isDeliverableRef(ref) ? 'deliverable' : 'output', ref);
  }
  for (const ev of taskEvents) {
    for (const ref of ev.artifactRefs ?? []) {
      pushAttach(isDeliverableRef(ref) ? 'deliverable' : 'artifact', ref);
    }
  }
  for (const item of evidence) {
    if (item.kind === 'qa_loop' || item.kind === 'qa_pass' || item.kind === 'qa_bypass' || item.kind === 'flag') continue;
    if (['branch', 'git_branch', 'commit', 'git_commit'].includes(item.kind)) continue;
    pushAttach(isDeliverableRef(item.ref) ? 'deliverable' : 'evidence', item.ref, item.note);
  }
  for (const item of journalItems) {
    if (item.deliverableId) pushAttach('deliverable', item.deliverableId, item.title);
    for (const ref of item.refs ?? []) {
      if (isDeliverableRef(ref)) pushAttach('deliverable', ref);
    }
  }

  const deliverableIds = uniqueStrings([
    ...attachments.filter((item) => item.kind === 'deliverable').map((item) => item.ref),
    ...journalItems.map((item) => item.deliverableId),
  ]);

  // Chronological timeline (business events + executions + decision records + journal)
  const timeline: WorkLogTimelineItem[] = [];
  for (const ev of taskEvents) {
    if (ev.confidentiality === 'technical' && ev.category === 'agent_activity') continue;
    const parsedDetail = tryParseJson(ev.detail);
    const detailText =
      ev.description ??
      (parsedDetail
        ? typeof parsedDetail.qaSummary === 'string'
          ? parsedDetail.qaSummary
          : typeof parsedDetail.output === 'string'
            ? parsedDetail.output
            : undefined
        : ev.detail);
    timeline.push({
      id: ev.id,
      at: ev.at,
      kind: eventToTimelineKind(ev),
      title: ev.title,
      ...(detailText ? { detail: detailText } : {}),
      ...(ev.actorEmployeeId ? { actorLabel: formatPerson(ev.actorEmployeeId, ctx.employeesById, ctx.positionsById).label } : {}),
      ...(ev.severity ? { severity: ev.severity } : {}),
    });
  }
  for (const exec of execItems) {
    const parts = [
      exec.providerId + (exec.modelId ? ` (${exec.modelId})` : ''),
      `state: ${exec.processState}`,
      exec.liveVerified ? 'live-verified' : undefined,
      typeof exec.localMs === 'number' ? `${Math.round(exec.localMs / 1000)}s` : undefined,
    ].filter(Boolean);
    timeline.push({
      id: `exec-${exec.id}`,
      ...(exec.at ? { at: exec.at } : {}),
      kind: 'execution',
      title: exec.title || `Execution ${exec.id}`,
      detail: parts.join(' · '),
      actorLabel: exec.employeeLabel,
    });
  }
  for (const dec of taskDecisions) {
    timeline.push({
      id: `dec-${dec.id}`,
      at: dec.updatedAt ?? dec.createdAt,
      kind: 'decision',
      title: dec.outcome ?? dec.recommendation,
      detail: dec.outcome && dec.recommendation !== dec.outcome ? dec.recommendation : undefined,
      ...(dec.employeeId ? { actorLabel: formatPerson(dec.employeeId, ctx.employeesById, ctx.positionsById).label } : {}),
    });
  }
  for (const entry of journalItems) {
    timeline.push({
      id: `journal-${entry.id}`,
      at: entry.at,
      kind: 'journal',
      title: entry.title ?? entry.kind ?? 'Activity journal entry',
      ...(entry.summary ? { detail: entry.summary } : {}),
      ...(entry.actor ? { actorLabel: entry.actor } : {}),
    });
  }
  timeline.sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));

  // Timestamps
  const candidateTimes = [
    task.createdAt,
    task.startAt,
    assignment.acceptedAt,
    task.updatedAt,
    task.completedAt,
    ...taskExecutions.map((item) => item.createdAt),
    ...taskExecutions.map((item) => item.updatedAt),
    ...taskEvents.map((item) => item.at),
    ...taskDecisions.map((item) => item.createdAt),
    ...taskDecisions.map((item) => item.updatedAt),
    ...journalItems.map((item) => item.at),
  ]
    .map((iso) => ({ iso, ms: parseIsoMs(iso) }))
    .filter((item): item is { iso: string; ms: number } => Boolean(item.iso && item.ms !== undefined))
    .sort((a, b) => a.ms - b.ms);

  const startedAt = candidateTimes[0]?.iso;
  const completedAt =
    task.completedAt ??
    (outcome === 'approved' || outcome === 'auto_approved' || outcome === 'completed' || outcome === 'discarded'
      ? candidateTimes[candidateTimes.length - 1]?.iso
      : undefined);
  const activityAt = completedAt ?? candidateTimes[candidateTimes.length - 1]?.iso ?? startedAt;

  // Concise summary for list row & export
  const summary =
    taskDecisions[taskDecisions.length - 1]?.outcome ??
    taskDecisions[taskDecisions.length - 1]?.recommendation ??
    qa.verdictSummary ??
    assignment.blockedReason ??
    taskEvents[taskEvents.length - 1]?.title ??
    task.description;

  return {
    taskId: task.id,
    category: 'task',
    isMilestone: false,
    title: task.title,
    ...(task.description ? { description: task.description } : {}),
    ...(assignment.acceptanceCriteria ? { acceptanceCriteria: assignment.acceptanceCriteria } : {}),
    ...(originatingPrompt ? { originatingPrompt } : {}),
    status: task.status,
    lifecycle,
    outcome,
    outcomeLabel: OUTCOME_LABELS[outcome],
    workKind,
    ...(task.priority ? { priority: task.priority } : {}),
    ...(task.projectId ? { projectId: task.projectId } : {}),
    ...(assignment.workSpecId ? { workSpecId: assignment.workSpecId } : {}),
    ...(assignment.workStepId ? { workStepId: assignment.workStepId } : {}),
    ...(assignment.assigneeEmployeeId ? { assigneeEmployeeId: assignment.assigneeEmployeeId } : {}),
    assigneeLabel: assignee.label,
    assigneeStatus: assignee.status,
    ...(assignment.requesterEmployeeId ? { requesterEmployeeId: assignment.requesterEmployeeId } : {}),
    ...(requester ? { requesterLabel: requester.label } : {}),
    ...(assignment.supervisorEmployeeId ? { supervisorEmployeeId: assignment.supervisorEmployeeId } : {}),
    ...(supervisor ? { supervisorLabel: supervisor.label } : {}),
    ...(unitId ? { unitId } : {}),
    unitTitle,
    ...(startedAt ? { startedAt } : {}),
    ...(activityAt ? { activityAt } : {}),
    ...(completedAt ? { completedAt } : {}),
    ...(summary ? { summary } : {}),
    executions,
    qa,
    decisions,
    git,
    attachments,
    deliverableIds,
    timeline,
  };
}

function projectMilestone(
  ms: ProjectedMilestone,
  ctx: {
    employeesById: Map<string, Employee>;
    positionsById: Map<string, Position>;
    unitsById: Map<string, OrgUnit>;
  },
): WorkLogEntry {
  const actor = ms.actorEmployeeId
    ? formatPerson(ms.actorEmployeeId, ctx.employeesById, ctx.positionsById)
    : undefined;
  const unitId = ms.unitId ?? actor?.unitId;
  const unitTitle = unitId ? (ctx.unitsById.get(unitId)?.title ?? unitId) : 'Company-wide';
  const assigneeLabel = ms.actorLabel ?? actor?.label ?? 'Company-wide';
  const assigneeStatus: EmployeeStatus | 'former' | 'unassigned' = actor?.status ?? 'unassigned';

  return {
    taskId: ms.id,
    category: ms.category,
    isMilestone: true,
    sourceLabel: ms.sourceLabel,
    ...(ms.entityRef ? { entityRef: ms.entityRef } : {}),
    ...(ms.manualMilestoneId ? { manualMilestoneId: ms.manualMilestoneId } : {}),
    title: ms.title,
    status: 'completed',
    lifecycle: 'completed',
    outcome: 'completed',
    outcomeLabel: ms.outcomeLabel,
    workKind: 'general',
    ...(ms.projectId ? { projectId: ms.projectId } : {}),
    ...(ms.actorEmployeeId ? { assigneeEmployeeId: ms.actorEmployeeId } : {}),
    assigneeLabel,
    assigneeStatus,
    ...(unitId ? { unitId } : {}),
    unitTitle,
    startedAt: ms.at,
    activityAt: ms.at,
    completedAt: ms.at,
    ...(ms.summary ? { summary: ms.summary } : {}),
    executions: {
      count: 0,
      providers: [],
      models: [],
      totalLocalMs: 0,
      totalTokens: 0,
      reportedCost: 0,
      estimatedCost: 0,
      liveVerified: false,
      items: [],
    },
    qa: {
      status: 'none',
      rounds: 0,
      escalationReasons: [],
      verifiedCriteria: [],
      subjectiveOrUnverifiedCriteria: [],
    },
    decisions: [],
    git: {
      commits: [],
      merged: false,
      pushed: false,
      changedFiles: [],
    },
    attachments: ms.entityRef ? [{ kind: 'evidence', ref: ms.entityRef, label: ms.sourceLabel }] : [],
    deliverableIds: [],
    timeline: [
      {
        id: `ms-tl-${ms.id}`,
        at: ms.at,
        kind: 'completion',
        title: ms.title,
        ...(ms.summary ? { detail: ms.summary } : {}),
        actorLabel: assigneeLabel,
      },
    ],
  };
}

function matchesOutcomeFilter(entry: WorkLogEntry, filter: WorkLogOutcomeFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'completed') {
    return entry.outcome === 'completed' || entry.outcome === 'approved' || entry.outcome === 'auto_approved';
  }
  return entry.outcome === filter;
}

function matchesSearchQuery(entry: WorkLogEntry, query: string): boolean {
  if (!query) return true;
  const needles = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (needles.length === 0) return true;
  const haystack = [
    entry.taskId,
    entry.category,
    entry.sourceLabel,
    entry.entityRef,
    entry.title,
    entry.description,
    entry.acceptanceCriteria,
    entry.originatingPrompt?.text,
    ...(entry.originatingPrompt?.attachments?.map((att) => att.name) ?? []),
    entry.summary,
    entry.assigneeLabel,
    entry.assigneeEmployeeId,
    entry.unitTitle,
    entry.workKind,
    entry.outcomeLabel,
    entry.git.branch,
    ...entry.git.changedFiles,
    ...entry.decisions.flatMap((d) => [d.recommendation, d.outcome]),
    entry.qa.verdictSummary,
    ...entry.executions.providers,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return needles.every((needle) => haystack.includes(needle));
}

function computeStats(entries: readonly WorkLogEntry[]): WorkLogStats {
  let milestones = 0;
  const byCategory: Record<WorkLogCategory, number> = {
    task: 0,
    organization: 0,
    publishing: 0,
    project: 0,
    deal: 0,
    milestone: 0,
  };
  let approved = 0;
  let autoApproved = 0;
  let markedCompleted = 0;
  let discarded = 0;
  let failed = 0;
  let open = 0;
  let liveVerifiedCount = 0;
  let totalExecutions = 0;

  const deptMap = new Map<string, WorkLogDepartmentStat>();
  const empMap = new Map<string, WorkLogEmployeeStat>();

  for (const entry of entries) {
    byCategory[entry.category] = (byCategory[entry.category] ?? 0) + 1;
    if (entry.isMilestone) milestones += 1;
    if (entry.outcome === 'approved') approved += 1;
    else if (entry.outcome === 'auto_approved') autoApproved += 1;
    else if (entry.outcome === 'completed') markedCompleted += 1;
    else if (entry.outcome === 'discarded') discarded += 1;
    else if (entry.outcome === 'failed') failed += 1;
    else open += 1;

    if (entry.executions.liveVerified) liveVerifiedCount += 1;
    totalExecutions += entry.executions.count;

    const isCompleted = entry.outcome === 'approved' || entry.outcome === 'auto_approved' || entry.outcome === 'completed';

    const deptKey = entry.unitId ?? 'unassigned';
    const dept = deptMap.get(deptKey) ?? {
      unitId: deptKey,
      unitTitle: entry.unitTitle,
      total: 0,
      completed: 0,
      discarded: 0,
      failed: 0,
      open: 0,
    };
    dept.total += 1;
    if (isCompleted) dept.completed += 1;
    else if (entry.outcome === 'discarded') dept.discarded += 1;
    else if (entry.outcome === 'failed') dept.failed += 1;
    else dept.open += 1;
    deptMap.set(deptKey, dept);

    const empKey = entry.assigneeEmployeeId ?? 'unassigned';
    const emp = empMap.get(empKey) ?? {
      employeeId: empKey,
      employeeLabel: entry.assigneeLabel,
      employeeStatus: entry.assigneeStatus,
      ...(entry.unitId ? { unitId: entry.unitId } : {}),
      unitTitle: entry.unitTitle,
      total: 0,
      completed: 0,
      discarded: 0,
      failed: 0,
      open: 0,
    };
    emp.total += 1;
    if (isCompleted) emp.completed += 1;
    else if (entry.outcome === 'discarded') emp.discarded += 1;
    else if (entry.outcome === 'failed') emp.failed += 1;
    else emp.open += 1;
    empMap.set(empKey, emp);
  }

  return {
    total: entries.length,
    milestones,
    byCategory,
    completed: approved + autoApproved + markedCompleted,
    approved,
    autoApproved,
    markedCompleted,
    discarded,
    failed,
    open,
    liveVerifiedCount,
    totalExecutions,
    byDepartment: [...deptMap.values()].sort((a, b) => b.total - a.total || a.unitTitle.localeCompare(b.unitTitle)),
    byEmployee: [...empMap.values()].sort((a, b) => b.total - a.total || a.employeeLabel.localeCompare(b.employeeLabel)),
  };
}

export function queryWorkLog(
  snapshot: WorkLogSourceSnapshot,
  filters: WorkLogFilters = {},
): WorkLogQueryResult {
  const employeesById = new Map(snapshot.employees.map((item) => [item.id, item]));
  const positionsById = new Map(snapshot.positions.map((item) => [item.id, item]));
  const unitsById = new Map(snapshot.units.map((item) => [item.id, item]));

  const executionsByTask = new Map<string, WorkLogExecutionInput[]>();
  for (const exec of snapshot.executions) {
    const list = executionsByTask.get(exec.assignmentTaskId) ?? [];
    list.push(exec);
    executionsByTask.set(exec.assignmentTaskId, list);
  }

  const eventsByTask = new Map<string, WorkforceEvent[]>();
  for (const ev of snapshot.events) {
    if (!ev.assignmentTaskId) continue;
    const list = eventsByTask.get(ev.assignmentTaskId) ?? [];
    list.push(ev);
    eventsByTask.set(ev.assignmentTaskId, list);
  }

  const decisionsByTask = new Map<string, DecisionRecord[]>();
  const taskIds = new Set(snapshot.tasks.filter((t) => Boolean(t.assignment)).map((t) => t.id));
  for (const dec of snapshot.decisions ?? []) {
    // Match by dec-approved-<taskId> or any taskId mentioned in id/problem/evidence
    let matchedTaskId: string | undefined;
    for (const tid of taskIds) {
      if (
        dec.id.includes(tid) ||
        dec.problem.includes(tid) ||
        dec.evidence.some((line) => line.includes(tid))
      ) {
        matchedTaskId = tid;
        break;
      }
    }
    if (!matchedTaskId) continue;
    const list = decisionsByTask.get(matchedTaskId) ?? [];
    list.push(dec);
    decisionsByTask.set(matchedTaskId, list);
  }

  const journalByTask = new Map<string, WorkLogActivityJournalEntry[]>();
  const journalByWorkSpec = new Map<string, WorkLogActivityJournalEntry[]>();
  for (const entry of snapshot.activityJournal ?? []) {
    if (entry.taskId) {
      const list = journalByTask.get(entry.taskId) ?? [];
      list.push(entry);
      journalByTask.set(entry.taskId, list);
    }
    if (entry.workSpecId) {
      const list = journalByWorkSpec.get(entry.workSpecId) ?? [];
      list.push(entry);
      journalByWorkSpec.set(entry.workSpecId, list);
    }
  }

  const assignmentTasks = snapshot.tasks.filter((task) => Boolean(task.assignment));
  const taskEntries = assignmentTasks.map((task) =>
    projectTask(task, {
      employeesById,
      positionsById,
      unitsById,
      executionsByTask,
      eventsByTask,
      decisionsByTask,
      journalByTask,
      journalByWorkSpec,
      allEvents: snapshot.events,
    }),
  );

  const milestoneEntries = collectAllWorkLogMilestones({
    events: snapshot.events,
    units: snapshot.units,
    positions: snapshot.positions,
    employees: snapshot.employees,
    sources: snapshot.milestones,
    now: snapshot.now,
  }).map((ms) =>
    projectMilestone(ms, {
      employeesById,
      positionsById,
      unitsById,
    }),
  );

  const allEntries = [...taskEntries, ...milestoneEntries];

  // Build facets from all historical entries + known active employees/units
  const empFacetMap = new Map<string, WorkLogFacets['employees'][number]>();
  for (const emp of snapshot.employees) {
    const formatted = formatPerson(emp.id, employeesById, positionsById);
    empFacetMap.set(emp.id, {
      id: emp.id,
      label: formatted.label,
      status: emp.status,
      unitId: emp.unitId,
    });
  }
  for (const entry of allEntries) {
    if (entry.assigneeEmployeeId && !empFacetMap.has(entry.assigneeEmployeeId)) {
      empFacetMap.set(entry.assigneeEmployeeId, {
        id: entry.assigneeEmployeeId,
        label: entry.assigneeLabel,
        status: entry.assigneeStatus === 'unassigned' ? 'former' : entry.assigneeStatus,
        ...(entry.unitId ? { unitId: entry.unitId } : {}),
      });
    }
  }
  const deptFacetMap = new Map<string, { id: string; title: string }>();
  for (const unit of snapshot.units) {
    deptFacetMap.set(unit.id, { id: unit.id, title: unit.title });
  }
  for (const entry of allEntries) {
    if (entry.unitId && !deptFacetMap.has(entry.unitId)) {
      deptFacetMap.set(entry.unitId, { id: entry.unitId, title: entry.unitTitle });
    }
  }
  const workKindSet = new Set<WorkKind>();
  for (const entry of allEntries) workKindSet.add(entry.workKind);

  const facets: WorkLogFacets = {
    employees: [...empFacetMap.values()].sort((a, b) => a.label.localeCompare(b.label)),
    departments: [...deptFacetMap.values()].sort((a, b) => a.title.localeCompare(b.title)),
    workKinds: [...workKindSet].sort(),
  };

  // Normalize filters
  const query = (filters.query ?? '').trim();
  const employeeId = filters.employeeId && filters.employeeId !== 'all' ? filters.employeeId : 'all';
  const unitId = filters.unitId && filters.unitId !== 'all' ? filters.unitId : 'all';
  const workKind: WorkKind | 'all' = filters.workKind && filters.workKind !== 'all' ? filters.workKind : 'all';
  const outcome: WorkLogOutcomeFilter = filters.outcome ?? 'all';
  const category: WorkLogCategoryFilter =
    filters.category && filters.category !== 'all' && isWorkLogCategory(filters.category)
      ? filters.category
      : 'all';
  const milestonesOnly = filters.milestonesOnly === true;
  const datePreset: WorkLogDatePreset = filters.datePreset ?? 'all';
  const sort: 'newest' | 'oldest' = filters.sort === 'oldest' ? 'oldest' : 'newest';
  const nowIso = snapshot.now ?? new Date().toISOString();
  const range = resolveDateRange(datePreset, filters.from, filters.to, nowIso);

  const filtered = allEntries.filter((entry) => {
    if (milestonesOnly && !entry.isMilestone) return false;
    if (category !== 'all' && entry.category !== category) return false;
    if (employeeId !== 'all' && entry.assigneeEmployeeId !== employeeId) return false;
    if (unitId !== 'all' && entry.unitId !== unitId) return false;
    if (workKind !== 'all' && entry.workKind !== workKind) return false;
    if (!matchesOutcomeFilter(entry, outcome)) return false;
    if (!matchesSearchQuery(entry, query)) return false;

    if (range.fromMs !== undefined || range.toMs !== undefined) {
      const entryMs = parseIsoMs(entry.activityAt ?? entry.startedAt);
      if (entryMs === undefined) return false;
      if (range.fromMs !== undefined && entryMs < range.fromMs) return false;
      if (range.toMs !== undefined && entryMs > range.toMs) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    const aMs = parseIsoMs(a.activityAt ?? a.startedAt) ?? 0;
    const bMs = parseIsoMs(b.activityAt ?? b.startedAt) ?? 0;
    if (aMs !== bMs) return sort === 'newest' ? bMs - aMs : aMs - bMs;
    return a.taskId.localeCompare(b.taskId);
  });

  const stats = computeStats(filtered);

  const offset = Math.max(0, Math.floor(filters.offset ?? 0));
  const limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(filters.limit ?? DEFAULT_LIMIT)));
  const page = filtered.slice(offset, offset + limit);

  return {
    entries: page,
    totalMatched: filtered.length,
    totalAll: allEntries.length,
    offset,
    limit,
    hasMore: offset + page.length < filtered.length,
    stats,
    facets,
    appliedFilters: {
      query,
      employeeId,
      unitId,
      workKind,
      outcome,
      category,
      milestonesOnly,
      datePreset,
      ...(range.fromIso ? { from: range.fromIso } : {}),
      ...(range.toIso ? { to: range.toIso } : {}),
      sort,
    },
  };
}

export function formatWorkLogMarkdown(
  result: WorkLogQueryResult,
  options: { organizationName?: string; generatedAt?: string } = {},
): string {
  const lines: string[] = [];
  const org = options.organizationName ? ` — ${options.organizationName}` : '';
  lines.push(`# Workforce Work Log${org}`);
  lines.push('');
  if (options.generatedAt) {
    lines.push(`Exported: ${options.generatedAt}`);
  }
  const f = result.appliedFilters;
  const activeFilters = [
    f.datePreset !== 'all' ? `Date: ${f.datePreset}${f.from || f.to ? ` (${f.from ?? '…'} to ${f.to ?? '…'})` : ''}` : 'Date: All time',
    f.milestonesOnly ? 'View: Milestones only' : null,
    f.category !== 'all' ? `Category: ${f.category}` : null,
    f.outcome !== 'all' ? `Outcome: ${f.outcome}` : null,
    f.unitId !== 'all' ? `Department: ${result.facets.departments.find((d) => d.id === f.unitId)?.title ?? f.unitId}` : null,
    f.employeeId !== 'all' ? `Employee: ${result.facets.employees.find((e) => e.id === f.employeeId)?.label ?? f.employeeId}` : null,
    f.workKind !== 'all' ? `Kind: ${f.workKind}` : null,
    f.query ? `Search: "${f.query}"` : null,
  ].filter(Boolean);
  lines.push(`Filters: ${activeFilters.join(' · ')}`);
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push(`- **Total matched:** ${result.stats.total} (Milestones: ${result.stats.milestones})`);
  lines.push(`- **Completed:** ${result.stats.completed} (Approved & merged: ${result.stats.approved}, QA auto-approved: ${result.stats.autoApproved}, Marked completed: ${result.stats.markedCompleted})`);
  lines.push(`- **Discarded:** ${result.stats.discarded}`);
  lines.push(`- **Failed:** ${result.stats.failed}`);
  lines.push(`- **Open:** ${result.stats.open}`);
  lines.push(`- **Executions:** ${result.stats.totalExecutions} (${result.stats.liveVerifiedCount} task(s) live-verified)`);
  lines.push('');

  if (result.stats.byDepartment.length > 0) {
    lines.push('### By Department');
    lines.push('');
    lines.push('| Department | Total | Completed | Discarded | Failed | Open |');
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: |');
    for (const dept of result.stats.byDepartment) {
      lines.push(`| ${dept.unitTitle} | ${dept.total} | ${dept.completed} | ${dept.discarded} | ${dept.failed} | ${dept.open} |`);
    }
    lines.push('');
  }

  lines.push(`## Entries (${result.entries.length} of ${result.totalMatched})`);
  lines.push('');
  for (const entry of result.entries) {
    const dateLabel = entry.activityAt ? entry.activityAt.slice(0, 10) : 'undated';
    lines.push(`### ${entry.title} (\`${entry.taskId}\`)`);
    lines.push('');
    lines.push(
      `- **Category:** ${entry.category}${entry.sourceLabel ? ` (${entry.sourceLabel})` : ''} · **Outcome:** ${entry.outcomeLabel} · **Date:** ${dateLabel} · **Employee:** ${entry.assigneeLabel} · **Department:** ${entry.unitTitle}${entry.isMilestone ? '' : ` · **Kind:** ${entry.workKind}`}${entry.entityRef ? ` · **Ref:** \`${entry.entityRef}\`` : ''}`,
    );
    if (entry.executions.count > 0) {
      lines.push(
        `- **Executions:** ${entry.executions.count} (${entry.executions.providers.join(', ') || 'provider unknown'})${entry.executions.liveVerified ? ' · Live-verified' : ''}`,
      );
    }
    if (entry.qa.status !== 'none') {
      lines.push(
        `- **QA:** ${entry.qa.status}${entry.qa.rounds ? ` (${entry.qa.rounds}${entry.qa.maxRounds ? `/${entry.qa.maxRounds}` : ''} round(s))` : ''}${entry.qa.verdictSummary ? ` — ${entry.qa.verdictSummary}` : ''}`,
      );
    }
    if (entry.git.branch || entry.git.changedFiles.length > 0) {
      lines.push(
        `- **Git:** ${entry.git.branch ? `branch \`${entry.git.branch}\`` : ''}${entry.git.merged ? ' · merged' : ''}${entry.git.changedFiles.length ? ` · ${entry.git.changedFiles.length} file(s)` : ''}`,
      );
    }
    if (entry.originatingPrompt?.text) {
      lines.push(`- **Original request:** ${entry.originatingPrompt.text.replace(/\s+/g, ' ').trim()}`);
    }
    if (entry.summary) {
      lines.push(`- **Summary:** ${entry.summary}`);
    }
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

export function formatWorkLogJson(
  result: WorkLogQueryResult,
  options: { organizationName?: string; generatedAt?: string } = {},
): string {
  return `${JSON.stringify(
    {
      schema: 'mcc.workforce-work-log-export',
      version: '1.0.0',
      ...(options.organizationName ? { organizationName: options.organizationName } : {}),
      ...(options.generatedAt ? { generatedAt: options.generatedAt } : {}),
      appliedFilters: result.appliedFilters,
      totalMatched: result.totalMatched,
      stats: result.stats,
      entries: result.entries,
    },
    null,
    2,
  )}\n`;
}
