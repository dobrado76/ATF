import { planningFingerprint } from '../planning/qualityGate.js';
import type { PlanningCandidate } from '../planning/types.js';
import {
  ATTENTION_SCHEMA,
  ATTENTION_SCHEMA_VERSION,
  type AttentionActionKind,
  type AttentionAnalysis,
  type AttentionCycleContext,
  type AttentionCycleResult,
  type AttentionEvidence,
  type AttentionItem,
  type AttentionLogEntry,
  type AttentionObservation,
  type AttentionPreferences,
  type AttentionPrincipal,
  type AttentionPriority,
  type AttentionResponse,
  type AttentionSeverity,
  type AttentionStore,
} from './types.js';

const HOUR = 60 * 60 * 1000;

export const SEVERITY_RANK: Record<AttentionSeverity, number> = { info: 0, low: 1, medium: 2, high: 3, critical: 4 };
const PRIORITY_RANK: Record<AttentionPriority, number> = { low: 0, medium: 1, high: 2, critical: 3 };
const SEVERITY_BASE: Record<AttentionSeverity, number> = { info: 5, low: 15, medium: 35, high: 55, critical: 75 };

/** What ignoring the signal costs, independent of how often it fires. */
const INACTION: Record<string, number> = {
  task_overdue: 12, task_blocked: 10, task_failed: 8, assignment_stalled: 12, work_stuck: 8, routing_failure: 10, decision_premise_changed: 10,
  knowledge_conflict: 6, model_unavailable: 8, employee_failures: 6, cost_anomaly: 8, stalled_project: 6, missing_owner: 5,
  objective_idle: 6, objective_changed: 4, deadline_approaching: 4, capability_gap: 3, blocker_event: 6,
  repeated_manual_work: 2, milestone_completed: 2, capability_available: 0, library_signal: 0, assumption_invalidated: 10,
};

const DEFAULT_RESPONSE: Record<string, AttentionResponse> = {
  task_blocked: 'task_proposal', task_failed: 'task_proposal', task_overdue: 'task_proposal', assignment_stalled: 'human_escalation', deadline_approaching: 'watch',
  routing_failure: 'task_proposal', missing_owner: 'task_proposal', objective_idle: 'task_proposal', objective_changed: 'decision_review',
  stalled_project: 'task_proposal', knowledge_conflict: 'investigate_knowledge', decision_premise_changed: 'decision_review',
  employee_failures: 'task_proposal', cost_anomaly: 'inform', model_unavailable: 'task_proposal', capability_available: 'inform',
  repeated_manual_work: 'product_proposal', milestone_completed: 'task_proposal', work_stuck: 'task_proposal',
  capability_gap: 'product_proposal', blocker_event: 'task_proposal', library_signal: 'inform', assumption_invalidated: 'decision_review',
};

/** Estimated cost of the response itself, so cheap fixes outrank expensive ones of equal value. */
const RESPONSE_COST: Record<AttentionResponse, number> = {
  inform: 0, watch: 0, investigate_knowledge: 4, task_proposal: 2, product_proposal: 6, decision_review: 5, human_escalation: 1,
};

const OPEN_PROPOSAL = new Set(['draft', 'under_review', 'proposed', 'approved', 'executing']);
const ACTIVE_STATES = new Set(['open', 'acknowledged', 'watching', 'snoozed', 'actioned']);

export function defaultAttentionPreferences(): AttentionPreferences {
  return {
    mutedTypes: [],
    minSeverity: 'low',
    typeWeights: {},
    focusProjectIds: [],
    escalateChiefOfStaffAt: 55,
    escalateAdvisorForDecisions: true,
    escalateHumanAt: 85,
    notifyMinPriority: 'high',
    desktopNotices: true,
    maxNewItemsPerCycle: 12,
    cooldownHours: 24,
    analysisMode: 'on_demand',
    autoAnalyseMinScore: 70,
    maxAnalysesPerDay: 3,
    analysisMaxCostUsd: 0.25,
    analysisMonthlyBudgetUsd: 5,
  };
}

export function normaliseAttentionPreferences(raw: Partial<AttentionPreferences> | undefined): AttentionPreferences {
  const base = defaultAttentionPreferences();
  if (!raw || typeof raw !== 'object') return base;
  const num = (value: unknown, fallback: number, min: number, max: number) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);
  return {
    mutedTypes: Array.isArray(raw.mutedTypes) ? raw.mutedTypes.map(String) : base.mutedTypes,
    minSeverity: raw.minSeverity && raw.minSeverity in SEVERITY_RANK ? raw.minSeverity : base.minSeverity,
    typeWeights: raw.typeWeights && typeof raw.typeWeights === 'object' ? Object.fromEntries(Object.entries(raw.typeWeights).map(([key, value]) => [key, num(value, 1, 0, 3)])) : base.typeWeights,
    focusProjectIds: Array.isArray(raw.focusProjectIds) ? raw.focusProjectIds.map(String) : base.focusProjectIds,
    escalateChiefOfStaffAt: num(raw.escalateChiefOfStaffAt, base.escalateChiefOfStaffAt, 0, 100),
    escalateAdvisorForDecisions: typeof raw.escalateAdvisorForDecisions === 'boolean' ? raw.escalateAdvisorForDecisions : base.escalateAdvisorForDecisions,
    escalateHumanAt: num(raw.escalateHumanAt, base.escalateHumanAt, 0, 101),
    notifyMinPriority: raw.notifyMinPriority && raw.notifyMinPriority in PRIORITY_RANK ? raw.notifyMinPriority : base.notifyMinPriority,
    desktopNotices: typeof raw.desktopNotices === 'boolean' ? raw.desktopNotices : base.desktopNotices,
    maxNewItemsPerCycle: Math.round(num(raw.maxNewItemsPerCycle, base.maxNewItemsPerCycle, 1, 100)),
    cooldownHours: num(raw.cooldownHours, base.cooldownHours, 0, 24 * 30),
    analysisMode: raw.analysisMode === 'policy_authorised' ? 'policy_authorised' : 'on_demand',
    autoAnalyseMinScore: num(raw.autoAnalyseMinScore, base.autoAnalyseMinScore, 0, 100),
    maxAnalysesPerDay: Math.round(num(raw.maxAnalysesPerDay, base.maxAnalysesPerDay, 0, 50)),
    analysisMaxCostUsd: num(raw.analysisMaxCostUsd, base.analysisMaxCostUsd, 0, 20),
    analysisMonthlyBudgetUsd: num(raw.analysisMonthlyBudgetUsd, base.analysisMonthlyBudgetUsd, 0, 500),
  };
}

export function emptyAttentionStore(now: string): AttentionStore {
  return {
    schema: ATTENTION_SCHEMA,
    schemaVersion: ATTENTION_SCHEMA_VERSION,
    updatedAt: now,
    cycles: 0,
    items: [],
    analyses: [],
    memory: { objectives: {}, projectStatuses: {}, baselined: false },
  };
}

function maxSeverity(list: readonly AttentionSeverity[]): AttentionSeverity {
  return list.reduce<AttentionSeverity>((best, item) => (SEVERITY_RANK[item] > SEVERITY_RANK[best] ? item : best), 'info');
}

function mergeEvidence(current: readonly AttentionEvidence[], incoming: readonly AttentionEvidence[]): AttentionEvidence[] {
  const out = [...current];
  for (const item of incoming) {
    const at = out.findIndex((existing) => existing.kind === item.kind && existing.ref === item.ref);
    if (at >= 0) out[at] = { ...out[at]!, note: item.note ?? out[at]!.note };
    else out.push(item);
  }
  return out.slice(-12);
}

function withHistory(item: AttentionItem, at: string, actor: string, event: string, note?: string): AttentionItem {
  return { ...item, history: [...item.history, { at, actor, event, ...(note ? { note } : {}) }].slice(-50) };
}

function correlate(observations: readonly AttentionObservation[]): AttentionObservation[] {
  const groups = new Map<string, AttentionObservation[]>();
  for (const item of observations) groups.set(item.correlationKey, [...(groups.get(item.correlationKey) ?? []), item]);
  return [...groups.values()].map((group) => {
    if (group.length === 1) return group[0]!;
    const lead = [...group].sort((left, right) => SEVERITY_RANK[right.severity] - SEVERITY_RANK[left.severity])[0]!;
    const union = (pick: (item: AttentionObservation) => string[]) => [...new Set(group.flatMap(pick))];
    return {
      ...lead,
      severity: maxSeverity(group.map((item) => item.severity)),
      fingerprint: group.map((item) => item.fingerprint).sort().join('+'),
      evidence: group.flatMap((item) => item.evidence).slice(0, 12),
      affected: {
        objectiveIds: union((item) => item.affected.objectiveIds),
        projectIds: union((item) => item.affected.projectIds),
        employeeIds: union((item) => item.affected.employeeIds),
        taskIds: union((item) => item.affected.taskIds),
      },
      summary: group.length > 1 ? `${lead.summary} (+${group.length - 1} correlated signal${group.length > 2 ? 's' : ''})` : lead.summary,
    };
  });
}

/** Relevance and priority. Frequency contributes little on purpose. */
export function assessAttention(item: AttentionItem, ctx: Pick<AttentionCycleContext, 'now' | 'prefs' | 'objectives' | 'projectPriority' | 'capacity' | 'proposals'>): Pick<AttentionItem, 'score' | 'scoreReasons' | 'priority' | 'urgency' | 'impact' | 'response' | 'escalateTo' | 'handledBy'> {
  const reasons: string[] = [];
  let score = SEVERITY_BASE[item.severity];
  reasons.push(`${item.severity} severity (+${SEVERITY_BASE[item.severity]})`);

  const objective = ctx.objectives.find((entry) => item.affected.objectiveIds.includes(entry.id) || entry.projectIds.some((id) => item.affected.projectIds.includes(id)));
  if (objective) {
    score += 15;
    reasons.push(`Affects strategic objective “${objective.title}” (+15)`);
  }
  const critical = item.affected.projectIds.find((id) => ['high', 'critical', 'urgent'].includes(ctx.projectPriority?.[id] ?? ''));
  if (critical) {
    score += 8;
    reasons.push(`Project ${critical} is ${ctx.projectPriority?.[critical]} priority (+8)`);
  }
  if (item.affected.projectIds.some((id) => ctx.prefs.focusProjectIds.includes(id))) {
    score += 10;
    reasons.push('In one of your focus projects (+10)');
  }
  const inaction = INACTION[item.type] ?? 3;
  if (inaction) {
    score += inaction;
    reasons.push(`Cost of inaction for ${item.type.replaceAll('_', ' ')} (+${inaction})`);
  }
  if (item.dueAt) {
    const days = (Date.parse(item.dueAt) - Date.parse(ctx.now)) / (24 * HOUR);
    if (Number.isFinite(days) && days <= 3) {
      const add = days < 0 ? 10 : 5;
      score += add;
      reasons.push(days < 0 ? `Already past due (+${add})` : `Due within 3 days (+${add})`);
    }
  }
  if (item.affected.employeeIds.length > 1) {
    const add = Math.min(10, 3 * item.affected.employeeIds.length);
    score += add;
    reasons.push(`Affects ${item.affected.employeeIds.length} employees (+${add})`);
  }
  if (item.occurrences > 1) {
    const add = Math.min(6, Math.round(2 * Math.log2(item.occurrences)));
    if (add) {
      score += add;
      reasons.push(`Changed ${item.occurrences} times (+${add}, capped)`);
    }
  }

  let response: AttentionResponse = DEFAULT_RESPONSE[item.type] ?? 'inform';
  if (item.type === 'deadline_approaching' && SEVERITY_RANK[item.severity] >= SEVERITY_RANK.medium) response = 'task_proposal';
  if (item.type === 'cost_anomaly' && SEVERITY_RANK[item.severity] >= SEVERITY_RANK.high) response = 'human_escalation';
  if (item.type === 'work_stuck' && /approval/i.test(item.title)) response = 'human_escalation';

  const opportunity = response === 'product_proposal' || item.type === 'repeated_manual_work' || item.type === 'milestone_completed' || item.type === 'capability_available';
  const load = ctx.capacity.activeEmployees ? ctx.capacity.openAssignments / ctx.capacity.activeEmployees : Infinity;
  if (opportunity && load > 3) {
    score -= 10;
    reasons.push(`Workforce is loaded (${ctx.capacity.openAssignments} open assignments for ${ctx.capacity.activeEmployees} employees): opportunities wait (−10)`);
  }
  if (!ctx.capacity.activeEmployees && response !== 'inform' && response !== 'watch') {
    response = 'human_escalation';
    reasons.push('No active employee can take this on');
  }

  const cost = RESPONSE_COST[response] + (item.requiresSemantic ? 3 : 0);
  if (cost) {
    score -= cost;
    reasons.push(`Estimated intervention cost (−${cost})`);
  }
  score = Math.round(score * (ctx.prefs.typeWeights[item.type] ?? 1));
  if ((ctx.prefs.typeWeights[item.type] ?? 1) !== 1) reasons.push(`Your weight for this type ×${ctx.prefs.typeWeights[item.type]}`);

  let handledBy: string | undefined;
  if (item.proposalSeed) {
    const fingerprint = planningFingerprint(item.proposalSeed);
    const proposal = ctx.proposals.find((entry) => entry.fingerprint === fingerprint && OPEN_PROPOSAL.has(entry.state))
      ?? ctx.proposals.find((entry) => entry.fingerprint === fingerprint && entry.state === 'rejected');
    if (proposal?.state === 'rejected') {
      handledBy = `You rejected planning proposal ${proposal.id}${proposal.rejectionReason ? `: ${proposal.rejectionReason}` : ''}`;
      score -= 20;
      reasons.push('A matching proposal was rejected before (−20); MCC will not propose it again');
      if (response === 'task_proposal' || response === 'product_proposal') response = 'watch';
    } else if (proposal) {
      handledBy = `Planning proposal ${proposal.id} (${proposal.state})`;
      score -= 25;
      reasons.push(`Already being handled by planning proposal ${proposal.id} (−25)`);
      response = 'watch';
    }
  }
  if (!handledBy && item.links.planningProposalId) handledBy = `Planning proposal ${item.links.planningProposalId}`;
  if (!handledBy && item.links.taskId) handledBy = `Assignment ${item.links.taskId}`;
  if (!handledBy && item.links.workSpecId) handledBy = `Work ${item.links.workSpecId}`;

  score = Math.max(0, Math.min(100, score));
  if (score >= ctx.prefs.escalateHumanAt && response !== 'watch') response = 'human_escalation';
  const priority: AttentionPriority = score >= 75 ? 'critical' : score >= 55 ? 'high' : score >= 30 ? 'medium' : 'low';
  const urgency: AttentionItem['urgency'] = priority === 'critical' ? 'immediate' : priority === 'high' ? 'this_week' : priority === 'medium' ? 'soon' : 'whenever';
  let escalateTo: AttentionItem['escalateTo'];
  if (response === 'human_escalation') escalateTo = 'human';
  else if (response === 'decision_review' && ctx.prefs.escalateAdvisorForDecisions) escalateTo = 'advisor';
  else if (score >= ctx.prefs.escalateChiefOfStaffAt && response !== 'watch' && response !== 'inform') escalateTo = 'chief_of_staff';
  const impact = objective
    ? `Threatens progress on “${objective.title}”.`
    : item.affected.projectIds.length
      ? `Affects ${item.affected.projectIds.length} project(s).`
      : item.affected.employeeIds.length
        ? `Affects ${item.affected.employeeIds.length} employee(s).`
        : 'Organisation-wide operational signal.';
  return { score, scoreReasons: reasons, priority, urgency, impact, response, escalateTo, handledBy };
}

function newItem(observation: AttentionObservation, ctx: AttentionCycleContext): AttentionItem {
  const base: AttentionItem = {
    id: ctx.newId(),
    correlationKey: observation.correlationKey,
    detector: observation.detector,
    type: observation.type,
    kind: observation.kind,
    title: observation.title,
    summary: observation.summary,
    state: 'open',
    severity: observation.severity,
    priority: 'low',
    score: 0,
    scoreReasons: [],
    urgency: 'whenever',
    impact: '',
    response: 'inform',
    subject: observation.subject,
    affected: observation.affected,
    evidence: observation.evidence,
    fingerprint: observation.fingerprint,
    ...(observation.proposalSeed ? { proposalSeed: observation.proposalSeed } : {}),
    resolutionCondition: observation.resolutionCondition,
    requiresSemantic: observation.requiresSemantic === true,
    ...(observation.dueAt ? { dueAt: observation.dueAt } : {}),
    firstSeenAt: ctx.now,
    lastSeenAt: ctx.now,
    lastChangedAt: ctx.now,
    occurrences: 1,
    recurrences: 0,
    ...(observation.kind === 'occurrence' ? { expiresAt: new Date(Date.parse(ctx.now) + (observation.ttlHours ?? 72) * HOUR).toISOString() } : {}),
    links: {},
    history: [{ at: ctx.now, actor: 'attention-engine', event: 'detected', note: observation.summary }],
  };
  return { ...base, ...assessAttention(base, ctx) };
}

function refresh(item: AttentionItem, observation: AttentionObservation, ctx: AttentionCycleContext): AttentionItem {
  return {
    ...item,
    title: observation.title,
    summary: observation.summary,
    severity: observation.severity,
    type: observation.type,
    subject: observation.subject,
    affected: observation.affected,
    evidence: mergeEvidence(item.evidence, observation.evidence),
    fingerprint: observation.fingerprint,
    ...(observation.dueAt ? { dueAt: observation.dueAt } : {}),
    requiresSemantic: observation.requiresSemantic === true,
    lastSeenAt: ctx.now,
    lastChangedAt: ctx.now,
    occurrences: item.occurrences + 1,
    ...(observation.kind === 'occurrence' ? { expiresAt: new Date(Date.parse(ctx.now) + (observation.ttlHours ?? 72) * HOUR).toISOString() } : {}),
  };
}

/**
 * Event → deterministic filtering → correlation → relevance → priority → response.
 * Never calls a model. Idempotent for unchanged inputs.
 */
export function runAttentionCycle(store: AttentionStore, observations: readonly AttentionObservation[], ctx: AttentionCycleContext): AttentionCycleResult {
  const prefs = ctx.prefs;
  const log: AttentionLogEntry[] = [];
  const created: AttentionItem[] = [];
  const changed: AttentionItem[] = [];
  const reopened: AttentionItem[] = [];
  const resolved: AttentionItem[] = [];
  const notify: AttentionItem[] = [];
  const shouldNotify = (item: AttentionItem) => PRIORITY_RANK[item.priority] >= PRIORITY_RANK[prefs.notifyMinPriority];

  const filtered = observations.filter((item) => !prefs.mutedTypes.includes(item.type) && SEVERITY_RANK[item.severity] >= SEVERITY_RANK[prefs.minSeverity]);
  const groups = correlate(filtered);
  const present = new Set(groups.map((item) => item.correlationKey));
  const byKey = new Map(store.items.map((item) => [item.correlationKey, item]));
  const items = new Map(store.items.map((item) => [item.id, item]));
  let deferred = 0;
  let admitted = 0;

  const ordered = [...groups].sort((left, right) => SEVERITY_RANK[right.severity] - SEVERITY_RANK[left.severity] || left.correlationKey.localeCompare(right.correlationKey));
  for (const observation of ordered) {
    const existing = byKey.get(observation.correlationKey);
    const materialChange = !existing || existing.fingerprint !== observation.fingerprint;
    if (materialChange) log.push({ t: 'obs', cycle: ctx.cycleId, obs: observation });

    if (!existing) {
      if (admitted >= prefs.maxNewItemsPerCycle) {
        deferred += 1;
        continue;
      }
      admitted += 1;
      const item = newItem(observation, ctx);
      items.set(item.id, item);
      created.push(item);
      if (shouldNotify(item)) notify.push(item);
      continue;
    }

    if (existing.state === 'resolved') {
      const withinCooldown = existing.resolvedAt !== undefined && Date.parse(ctx.now) - Date.parse(existing.resolvedAt) < prefs.cooldownHours * HOUR;
      let item = refresh(existing, observation, ctx);
      item = { ...item, state: 'open', recurrences: existing.recurrences + 1, resolvedAt: undefined, resolution: undefined, snoozedUntil: undefined, dismissedAtSeverity: undefined };
      item = { ...item, ...assessAttention(item, ctx) };
      item = withHistory(item, ctx.now, 'attention-engine', 'recurred', withinCooldown ? 'Recurred within the cooldown window; not re-announced.' : 'Recurred after it had resolved.');
      items.set(item.id, item);
      reopened.push(item);
      if (!withinCooldown && shouldNotify(item)) notify.push(item);
      continue;
    }

    if (!materialChange) {
      items.set(existing.id, { ...existing, lastSeenAt: ctx.now });
      continue;
    }

    let item = refresh(existing, observation, ctx);
    const before = existing.priority;
    item = { ...item, ...assessAttention(item, ctx) };
    if (existing.state === 'dismissed') {
      const rank = SEVERITY_RANK[existing.dismissedAtSeverity ?? existing.severity];
      if (SEVERITY_RANK[item.severity] > rank) {
        item = withHistory({ ...item, state: 'open', dismissedAtSeverity: undefined }, ctx.now, 'attention-engine', 'escalated', `Severity rose to ${item.severity} after you dismissed it.`);
        reopened.push(item);
        if (shouldNotify(item)) notify.push(item);
      }
    } else {
      item = withHistory(item, ctx.now, 'attention-engine', 'changed', observation.summary);
      if (item.state === 'open' && PRIORITY_RANK[item.priority] > PRIORITY_RANK[before] && shouldNotify(item)) notify.push(item);
    }
    items.set(item.id, item);
    changed.push(item);
  }

  const nowMs = Date.parse(ctx.now);
  for (const [id, item] of items) {
    if (item.state === 'resolved') continue;
    let next = item;
    if (item.state === 'snoozed' && item.snoozedUntil && Date.parse(item.snoozedUntil) <= nowMs) {
      next = withHistory({ ...next, state: 'open', snoozedUntil: undefined }, ctx.now, 'attention-engine', 'snooze_ended');
    }
    const absent = (item.kind === 'condition' || item.type === 'blocker_event') && ctx.ranDetectors.includes(item.detector) && !present.has(item.correlationKey);
    const expired = item.kind === 'occurrence' && item.expiresAt !== undefined && Date.parse(item.expiresAt) <= nowMs;
    if (absent || expired) {
      next = withHistory({ ...next, state: 'resolved', resolvedAt: ctx.now, resolution: absent ? `Condition no longer observed: ${item.resolutionCondition}` : 'Expired without further reports.' }, ctx.now, 'attention-engine', 'resolved', absent ? item.resolutionCondition : 'Expired.');
      resolved.push(next);
    } else if (next !== item) {
      changed.push(next);
    } else if (ACTIVE_STATES.has(item.state)) {
      const reassessed = { ...item, ...assessAttention(item, ctx) };
      if (reassessed.score !== item.score || reassessed.response !== item.response || reassessed.handledBy !== item.handledBy) next = reassessed;
    }
    items.set(id, next);
  }

  const touched = created.length + changed.length + reopened.length + resolved.length + log.length > 0;
  if (touched) log.push({ t: 'cycle', id: ctx.cycleId, at: ctx.now, ran: [...ctx.ranDetectors], present: [...present].sort() });
  return {
    store: { ...store, items: [...items.values()], cycles: store.cycles + 1, lastCycleAt: ctx.now, updatedAt: touched ? ctx.now : store.updatedAt },
    created,
    changed,
    reopened,
    resolved,
    notify,
    deferred,
    log,
  };
}

export function isManager(principal: AttentionPrincipal): boolean {
  return principal.kind === 'owner' || Boolean(principal.standingAuthority?.some((item) => item === 'manage_organization' || item === 'delegate_task'));
}

/** Scope boundaries: employees see only what concerns them or their authorised projects. */
export function attentionVisibleTo(item: AttentionItem, principal: AttentionPrincipal): boolean {
  if (isManager(principal)) return true;
  if (principal.kind !== 'employee') return false;
  if (item.affected.employeeIds.includes(principal.employeeId)) return true;
  const projects = new Set([...(principal.allowedProjectIds ?? []), ...(principal.knowledgeScope?.projectIds ?? [])]);
  if (item.affected.projectIds.some((id) => projects.has(id))) return true;
  const orgWide = !item.affected.projectIds.length && !item.affected.employeeIds.length;
  return orgWide && principal.knowledgeScope?.organization === true && principal.knowledgeScope.restricted !== true;
}

export type AttentionOperation = AttentionActionKind | 'propose' | 'assign' | 'analyse' | 'preferences';

export function authorizeAttention(principal: AttentionPrincipal, operation: AttentionOperation, item?: AttentionItem): { ok: true } | { ok: false; message: string } {
  if (principal.kind === 'owner') return { ok: true };
  if (item && !attentionVisibleTo(item, principal)) return { ok: false, message: 'This attention item is outside your authorised scope.' };
  if (operation === 'acknowledge' || operation === 'watch') return { ok: true };
  if (isManager(principal) && (operation === 'propose' || operation === 'snooze' || operation === 'link' || operation === 'analyse')) {
    if (operation === 'analyse') return { ok: false, message: 'Semantic analysis is started by the owner or by the analysis policy.' };
    return { ok: true };
  }
  if (operation === 'dismiss' && isManager(principal) && item?.response !== 'human_escalation') return { ok: true };
  return { ok: false, message: `Only the owner may ${operation.replace('_', ' ')} this item.` };
}

export function applyAttentionAction(
  store: AttentionStore,
  input: { itemId: string; action: AttentionActionKind; actor: string; now: string; until?: string; note?: string; link?: AttentionItem['links'] },
  principal: AttentionPrincipal,
): { ok: true; store: AttentionStore; item: AttentionItem; log: AttentionLogEntry } | { ok: false; message: string } {
  const current = store.items.find((item) => item.id === input.itemId);
  if (!current) return { ok: false, message: 'Attention item not found.' };
  const allowed = authorizeAttention(principal, input.action, current);
  if (!allowed.ok) return allowed;
  if (current.state === 'resolved' && input.action !== 'link') return { ok: false, message: 'This item has already resolved.' };
  let item: AttentionItem;
  switch (input.action) {
    case 'acknowledge':
      item = { ...current, state: 'acknowledged' };
      break;
    case 'watch':
      item = { ...current, state: 'watching' };
      break;
    case 'snooze': {
      const until = input.until && Date.parse(input.until) > Date.parse(input.now) ? input.until : new Date(Date.parse(input.now) + 24 * HOUR).toISOString();
      item = { ...current, state: 'snoozed', snoozedUntil: until };
      break;
    }
    case 'dismiss':
      item = { ...current, state: 'dismissed', dismissedAtSeverity: current.severity };
      break;
    case 'reopen':
      item = { ...current, state: 'open', snoozedUntil: undefined, dismissedAtSeverity: undefined };
      break;
    case 'link':
      item = { ...current, state: current.state === 'resolved' ? 'resolved' : 'actioned', links: { ...current.links, ...(input.link ?? {}) } };
      break;
  }
  item = withHistory(item, input.now, input.actor, input.action, input.note ?? (input.until ? `until ${input.until}` : undefined));
  const log: AttentionLogEntry = {
    t: 'action', at: input.now, key: current.correlationKey, action: input.action, actor: input.actor,
    ...(item.snoozedUntil ? { until: item.snoozedUntil } : {}), ...(input.note ? { note: input.note } : {}), ...(input.link ? { link: input.link } : {}),
  };
  return { ok: true, store: { ...store, items: store.items.map((entry) => (entry.id === item.id ? item : entry)), updatedAt: input.now }, item, log };
}

/** Rebuild item state from a recorded log. Same log and context give the same items. */
export function replayAttention(
  baseline: AttentionStore,
  log: readonly AttentionLogEntry[],
  context: (cycle: { id: string; at: string; ran: string[] }) => AttentionCycleContext,
): AttentionStore {
  let store = baseline;
  const latest = new Map<string, AttentionObservation>();
  for (const item of baseline.items) {
    latest.set(item.correlationKey, {
      detector: item.detector, type: item.type, kind: item.kind, correlationKey: item.correlationKey, fingerprint: item.fingerprint, title: item.title,
      summary: item.summary, severity: item.severity, subject: item.subject, affected: item.affected, evidence: item.evidence, observedAt: item.lastSeenAt,
      resolutionCondition: item.resolutionCondition, ...(item.proposalSeed ? { proposalSeed: item.proposalSeed } : {}), ...(item.dueAt ? { dueAt: item.dueAt } : {}),
      requiresSemantic: item.requiresSemantic,
    });
  }
  for (const entry of log) {
    if (entry.t === 'obs') {
      latest.set(entry.obs.correlationKey, entry.obs);
    } else if (entry.t === 'cycle') {
      const observations = entry.present.map((key) => latest.get(key)).filter((item): item is AttentionObservation => Boolean(item));
      store = runAttentionCycle(store, observations, context(entry)).store;
    } else {
      const item = store.items.find((candidate) => candidate.correlationKey === entry.key);
      if (!item) continue;
      const applied = applyAttentionAction(store, { itemId: item.id, action: entry.action, actor: entry.actor, now: entry.at, until: entry.until, note: entry.note, link: entry.link }, { kind: 'owner' });
      if (applied.ok) store = applied.store;
    }
  }
  return store;
}

/** Semantic analysis gate: on demand or policy-authorised, deduplicated, rate-limited and budgeted. */
export function canStartAttentionAnalysis(
  store: AttentionStore,
  item: AttentionItem,
  input: { now: string; prefs: AttentionPreferences; requestedBy: 'owner' | 'policy' },
): { ok: true; estimatedCostUsd: number } | { ok: false; message: string } {
  const { prefs, now } = input;
  if (input.requestedBy === 'policy') {
    if (prefs.analysisMode !== 'policy_authorised') return { ok: false, message: 'Automatic analysis is off. Analysis runs only when you ask.' };
    if (!item.requiresSemantic) return { ok: false, message: 'Deterministic rules already explain this item.' };
    if (item.score < prefs.autoAnalyseMinScore) return { ok: false, message: `Score ${item.score} is below the automatic analysis threshold (${prefs.autoAnalyseMinScore}).` };
  }
  if (item.state === 'resolved' || item.state === 'dismissed') return { ok: false, message: `This item is ${item.state}.` };
  if (store.analyses.some((entry) => entry.itemId === item.id && entry.state === 'running')) return { ok: false, message: 'An analysis of this item is already running.' };
  if (store.analyses.some((entry) => entry.itemId === item.id && entry.fingerprint === item.fingerprint && entry.state === 'finished')) {
    return { ok: false, message: 'This item was already analysed and nothing has changed since.' };
  }
  const dayAgo = Date.parse(now) - 24 * HOUR;
  const today = store.analyses.filter((entry) => entry.state !== 'refused' && Date.parse(entry.requestedAt) >= dayAgo).length;
  if (today >= prefs.maxAnalysesPerDay) return { ok: false, message: `Daily analysis limit reached (${prefs.maxAnalysesPerDay}).` };
  const month = now.slice(0, 7);
  const spent = store.analyses.filter((entry) => entry.requestedAt.startsWith(month)).reduce((sum, entry) => sum + Math.max(entry.costUsd, entry.state === 'running' ? entry.estimatedCostUsd : 0), 0);
  if (spent + prefs.analysisMaxCostUsd > prefs.analysisMonthlyBudgetUsd) {
    return { ok: false, message: `Monthly analysis budget would be exceeded ($${spent.toFixed(2)} of $${prefs.analysisMonthlyBudgetUsd.toFixed(2)} used).` };
  }
  return { ok: true, estimatedCostUsd: prefs.analysisMaxCostUsd };
}

export function recordAttentionAnalysis(store: AttentionStore, analysis: AttentionAnalysis): AttentionStore {
  const others = store.analyses.filter((entry) => !(entry.itemId === analysis.itemId && entry.requestedAt === analysis.requestedAt));
  return { ...store, analyses: [...others, analysis].slice(-200) };
}

const PROPOSAL_TYPE: Partial<Record<AttentionResponse, PlanningCandidate['type']>> = {
  task_proposal: 'investigate_issue',
  investigate_knowledge: 'update_documentation',
  product_proposal: 'improve_mcc_capability',
  decision_review: 'evaluate_decision',
  human_escalation: 'investigate_issue',
};

/** A reviewable planning proposal, not an executable task. */
export function attentionToPlanningCandidate(
  item: AttentionItem,
  input: { recommendedEmployeeId?: string; recommendedPositionId?: string; cosEmployeeId?: string; objectiveTitle?: string },
): PlanningCandidate {
  const type = item.type === 'missing_owner' || item.type === 'deadline_approaching' || item.type === 'task_overdue'
    ? 'delegate_assignment'
    : item.type === 'milestone_completed' || item.type === 'objective_idle'
      ? 'create_task'
      : PROPOSAL_TYPE[item.response] ?? 'investigate_issue';
  return {
    title: item.title,
    description: item.summary,
    type,
    strategicObjective: input.objectiveTitle ?? item.impact ?? 'Operational continuity',
    ...(item.affected.objectiveIds[0] ? { strategicObjectiveRef: item.affected.objectiveIds[0] } : {}),
    problemOrOpportunity: item.summary,
    evidence: item.evidence.map((entry) => ({ kind: entry.kind, ref: entry.ref, ...(entry.note ? { note: entry.note } : {}) })),
    expectedBenefit: item.type === 'repeated_manual_work' ? 'Removes recurring manual work.' : `Clears the attention item “${item.title}”.`,
    priority: item.priority,
    urgency: item.urgency,
    effortEstimate: item.response === 'product_proposal' ? 'L' : 'S',
    ...(input.recommendedEmployeeId ? { recommendedEmployeeId: input.recommendedEmployeeId } : {}),
    ...(input.recommendedPositionId ? { recommendedPositionId: input.recommendedPositionId } : {}),
    dependencies: [],
    risks: item.requiresSemantic ? ['The interpretation needs human or semantic review before acting.'] : [],
    acceptanceCriteria: item.resolutionCondition,
    proposedNextAction: item.response === 'decision_review' ? 'Review the decision against the changed evidence.' : `Investigate and resolve: ${item.title}`,
    whyThisAction: item.scoreReasons.slice(0, 3).join('; '),
    whyNow: `Priority ${item.priority} (score ${item.score}).`,
    ifNotDone: item.impact,
    alreadyBeingDone: item.handledBy ?? 'Nothing linked to this item yet.',
    verificationPlan: `The Attention Engine marks the item resolved when: ${item.resolutionCondition}`,
    fingerprintSeed: item.proposalSeed ?? `attention:${item.correlationKey}`,
    ...(input.cosEmployeeId ? { cosEmployeeId: input.cosEmployeeId } : {}),
  };
}

/** What a semantic analysis receives: the deterministic facts, so the model only adds judgement. */
export function attentionAnalysisBrief(item: AttentionItem): string {
  return [
    'Analyse this attention item and recommend the single most useful response. Do not change anything.',
    `Item: ${item.title}`,
    `Type: ${item.type}; severity ${item.severity}; current recommendation ${item.response}.`,
    `Summary: ${item.summary}`,
    `Why it was raised: ${item.scoreReasons.join('; ')}`,
    `Evidence: ${item.evidence.map((entry) => `${entry.kind} ${entry.ref}${entry.note ? ` (${entry.note})` : ''}`).join('; ')}`,
    `It resolves when: ${item.resolutionCondition}`,
    'Say whether it matters to current objectives, which response fits (inform, watch, investigate_knowledge, task_proposal, product_proposal, decision_review, human_escalation), and why.',
  ].join('\n');
}

export function rankAttention(items: readonly AttentionItem[]): AttentionItem[] {
  return [...items].sort((left, right) => right.score - left.score || left.firstSeenAt.localeCompare(right.firstSeenAt));
}
