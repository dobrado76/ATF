import { BrowserWindow, Notification } from 'electron';
import { generateEntityId } from '@mmg/schemas';
import { readKnowledgeIntegrityReport } from '@mmg/domain';
import {
  appendAttentionLog,
  attentionAnalysisBrief,
  applyAttentionAction,
  attentionToPlanningCandidate,
  attentionVisibleTo,
  authorizeAttention,
  canStartAttentionAnalysis,
  candidateToProposal,
  detectAttentionSignals,
  isDuplicateFingerprint,
  listDecisionRecords,
  listPlanningProposals,
  listWorkSpecifications,
  matchesPriorRejection,
  planningFingerprint,
  qualityGate,
  rankAttention,
  readAssumptionStore,
  readAttentionLog,
  readAttentionPreferences,
  readAttentionStore,
  readModelRegistryStore,
  recordAttentionAnalysis,
  replayAttention,
  runAttentionCycle,
  strategicObjectives,
  transitionPlanningProposal,
  writeAttentionPreferences,
  writeAttentionStore,
  writePlanningProposal,
  type AttentionActionKind,
  type AttentionCycleContext,
  type AttentionItem,
  type AttentionPreferences,
  type AttentionPrincipal,
  type AttentionStore,
  type Employee,
  type WorkforceSnapshot,
} from '@mmg/domain/workforce';
import { IPC } from '../../shared/contracts.js';
import { intelligenceService } from '../intelligenceService.js';
import { libraryService } from '../libraryService.js';
import { libraryWatcher } from '../watcher.js';
import { libraryWorkRecords } from './planningService.js';
import { workEngineService } from './workEngineService.js';
import { syncAssumptionsFromIntegrity } from './assumptionService.js';
import { subscribeWorkforceChanges, workforceService } from './workforceService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

const DEBOUNCE_MS = 4000;
const MIN_GAP_MS = 20_000;
const TICK_MS = 15 * 60 * 1000;

let timer: NodeJS.Timeout | undefined;
let lastScanAt = 0;
let scanning = false;
let rerun = false;

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function snapshot(): WorkforceSnapshot | undefined {
  const result = workforceService.snapshot();
  if (!result.ok) return undefined;
  return (result.desk as unknown as { snapshot: WorkforceSnapshot }).snapshot;
}

function newId(): string {
  try {
    return generateEntityId('ATTN');
  } catch {
    return `ATTN_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }
}

function newPlanId(): string {
  try {
    return generateEntityId('WFPROP');
  } catch {
    return `WFPROP_${Date.now().toString(36)}`;
  }
}

function notifyWindows(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(IPC.eventsChanged, { reason: 'attention' });
  }
}

function desktopNotice(items: readonly AttentionItem[], prefs: AttentionPreferences): void {
  if (!items.length || !prefs.desktopNotices || process.env.MMG_E2E_LIBRARY_ROOT) return;
  try {
    if (!Notification.isSupported()) return;
    const top = rankAttention(items)[0]!;
    new Notification({
      title: items.length > 1 ? `MCC: ${items.length} items need attention` : 'MCC needs your attention',
      body: `${top.title}${items.length > 1 ? ` (and ${items.length - 1} more)` : ''}`,
      silent: top.priority !== 'critical',
    }).show();
  } catch {
    // Notices are best effort; the item is already recorded.
  }
}

function cosOf(snap: WorkforceSnapshot): Employee | undefined {
  return snap.employees.find((item) => item.status === 'active' && /chief of staff/i.test(item.title))
    ?? snap.employees.find((item) => item.status === 'active' && item.standingAuthority?.includes('manage_organization'));
}

function cycleContext(root: string, snap: WorkforceSnapshot, records: ReturnType<typeof libraryWorkRecords>, prefs: AttentionPreferences, ran: string[], now: string): AttentionCycleContext {
  const campaigns = records.filter((item) => item.entityType === 'campaign');
  const objectives = strategicObjectives({ campaigns, goalGraph: [] }).map((objective) => ({
    id: objective.id,
    title: objective.title,
    projectIds: campaigns.filter((item) => item.id === objective.id && item.projectId).map((item) => item.projectId!),
  }));
  const active = snap.employees.filter((item) => item.status === 'active' && item.actorKind !== 'human');
  const open = snap.tasks.filter((task) => task.assignment?.lifecycle && !['completed', 'canceled', 'failed'].includes(task.assignment.lifecycle)).length;
  return {
    now,
    cycleId: `cycle-${now}`,
    prefs,
    ranDetectors: ran,
    objectives,
    projectPriority: Object.fromEntries(records.filter((item) => item.entityType === 'project' && item.priority).map((item) => [item.id, item.priority!])),
    capacity: { activeEmployees: active.length, openAssignments: open },
    proposals: listPlanningProposals(root).map((item) => ({ id: item.id, fingerprint: item.fingerprint, state: item.state, ...(item.rejectionReason ? { rejectionReason: item.rejectionReason } : {}) })),
    newId,
  };
}

function syncAnalyses(store: AttentionStore, root: string): AttentionStore {
  let next = store;
  for (const analysis of store.analyses.filter((item) => item.state === 'running' && item.workSpecId)) {
    const spec = listWorkSpecifications(root).find((item) => item.id === analysis.workSpecId);
    if (!spec || !['delivered', 'failed', 'canceled'].includes(spec.state)) continue;
    next = recordAttentionAnalysis(next, {
      ...analysis,
      state: spec.state === 'canceled' ? 'canceled' : 'finished',
      costUsd: spec.usage.costUsd,
      note: spec.result?.summary?.slice(0, 400) ?? `Work ${spec.state}.`,
    });
  }
  return next;
}

function runScan(reason: string): Result<{ store: AttentionStore; created: number; resolved: number; message: string }> {
  const root = openRoot();
  const snap = snapshot();
  if (!root || !snap) return { ok: false, message: 'Open a library with a workforce first.' };
  const now = new Date().toISOString();
  const prefs = readAttentionPreferences(root);
  const records = libraryWorkRecords();
  const registry = readModelRegistryStore(root);
  const before = syncAnalyses(readAttentionStore(root, now), root);
  let recommendations: ReturnType<typeof intelligenceService.recommendations>['items'] = [];
  try {
    recommendations = intelligenceService.recommendations().items;
  } catch {
    recommendations = [];
  }
  syncAssumptionsFromIntegrity(root, now);
  const detected = detectAttentionSignals({
    now,
    snapshot: snap,
    records,
    recommendations,
    workSpecs: listWorkSpecifications(root),
    integrity: readKnowledgeIntegrityReport(root),
    models: { entries: registry.entries, lifecycleEvents: registry.lifecycleEvents, outcomes: registry.outcomes },
    decisions: listDecisionRecords(root),
    assumptions: readAssumptionStore(root, now).assumptions,
    memory: before.memory,
  });
  const result = runAttentionCycle(before, detected.observations, cycleContext(root, snap, records, prefs, detected.ran, now));
  const store: AttentionStore = { ...result.store, memory: detected.memory };
  const memoryChanged = JSON.stringify(before.memory) !== JSON.stringify(detected.memory);
  const touched = result.log.length > 0 || memoryChanged || before.analyses !== store.analyses || JSON.stringify(before.items) !== JSON.stringify(store.items);
  if (touched) {
    libraryWatcher.beginInternalMutation();
    try {
      writeAttentionStore(root, store);
      appendAttentionLog(root, result.log, store);
    } finally {
      libraryWatcher.endInternalMutation();
    }
    notifyWindows();
  }
  desktopNotice(result.notify, prefs);
  if (prefs.analysisMode === 'policy_authorised') {
    for (const item of [...result.created, ...result.reopened].filter((entry) => entry.requiresSemantic)) {
      void attentionService.analyse({ itemId: item.id, requestedBy: 'policy' });
    }
  }
  const failed = detected.failed.length ? ` ${detected.failed.length} detector(s) failed: ${detected.failed.map((item) => item.detector).join(', ')}.` : '';
  return {
    ok: true,
    store,
    created: result.created.length,
    resolved: result.resolved.length,
    message: `Scanned (${reason}): ${result.created.length} new, ${result.reopened.length} recurred, ${result.resolved.length} resolved${result.deferred ? `, ${result.deferred} deferred to the next scan` : ''}.${failed}`,
  };
}

function schedule(reason: string, delay = DEBOUNCE_MS): void {
  if (timer) clearTimeout(timer);
  const wait = Math.max(delay, MIN_GAP_MS - (Date.now() - lastScanAt));
  timer = setTimeout(() => {
    timer = undefined;
    if (scanning) {
      rerun = true;
      return;
    }
    scanning = true;
    try {
      lastScanAt = Date.now();
      runScan(reason);
    } catch {
      // A failed background scan leaves the last recorded items in place.
    } finally {
      scanning = false;
      if (rerun) {
        rerun = false;
        schedule('follow-up');
      }
    }
  }, wait);
  timer.unref?.();
}

function principalFor(employeeId?: string): AttentionPrincipal {
  if (!employeeId) return { kind: 'owner' };
  const employee = snapshot()?.employees.find((item) => item.id === employeeId);
  if (!employee) return { kind: 'employee', employeeId, standingAuthority: [] };
  return {
    kind: 'employee',
    employeeId,
    standingAuthority: employee.standingAuthority ?? [],
    allowedProjectIds: employee.allowedProjectIds ?? [],
    ...(employee.knowledgeScope ? { knowledgeScope: employee.knowledgeScope } : {}),
  };
}

function save(root: string, store: AttentionStore, log: Parameters<typeof appendAttentionLog>[1] = []): void {
  libraryWatcher.beginInternalMutation();
  try {
    writeAttentionStore(root, store);
    appendAttentionLog(root, log, store);
  } finally {
    libraryWatcher.endInternalMutation();
  }
  notifyWindows();
}

subscribeWorkforceChanges(() => schedule('workforce change'));
libraryWatcher.onChange((paths) => {
  if (
    paths.length
    && paths.every((item) => {
      const norm = item.replaceAll('\\', '/');
      return norm.includes('/workforce/attention/') || norm.startsWith('workforce/attention/');
    })
  ) {
    return;
  }
  schedule('library change');
});
const tick = setInterval(() => schedule('periodic check', 0), TICK_MS);
tick.unref?.();

export const attentionService = {
  list(input: { employeeId?: string; includeClosed?: boolean } = {}): Result<{
    items: AttentionItem[];
    preferences: AttentionPreferences;
    lastCycleAt?: string;
    analyses: AttentionStore['analyses'];
    counts: { open: number; critical: number; watching: number; snoozed: number; resolved: number };
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    if (!lastScanAt) schedule('first look', 0);
    const store = readAttentionStore(root);
    const principal = principalFor(input.employeeId);
    const visible = store.items.filter((item) => attentionVisibleTo(item, principal));
    const active = visible.filter((item) => !['resolved', 'dismissed'].includes(item.state));
    return {
      ok: true,
      items: rankAttention(input.includeClosed ? visible : active),
      preferences: readAttentionPreferences(root),
      ...(store.lastCycleAt ? { lastCycleAt: store.lastCycleAt } : {}),
      analyses: principal.kind === 'owner' ? store.analyses : [],
      counts: {
        open: active.filter((item) => item.state === 'open' || item.state === 'acknowledged').length,
        critical: active.filter((item) => item.priority === 'critical' && item.state === 'open').length,
        watching: active.filter((item) => item.state === 'watching' || item.state === 'actioned').length,
        snoozed: active.filter((item) => item.state === 'snoozed').length,
        resolved: visible.filter((item) => item.state === 'resolved').length,
      },
    };
  },

  scan(): Result<{ created: number; resolved: number; message: string }> {
    lastScanAt = Date.now();
    const result = runScan('on request');
    if (!result.ok) return result;
    return { ok: true, created: result.created, resolved: result.resolved, message: result.message };
  },

  act(input: { itemId: string; action: AttentionActionKind; until?: string; note?: string; employeeId?: string }): Result<{ item: AttentionItem; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const actions: AttentionActionKind[] = ['acknowledge', 'watch', 'snooze', 'dismiss', 'reopen'];
    if (!actions.includes(input.action)) return { ok: false, message: 'Unknown action.' };
    const applied = applyAttentionAction(readAttentionStore(root), { itemId: input.itemId, action: input.action, actor: input.employeeId ?? 'library-owner', now: new Date().toISOString(), until: input.until, note: input.note }, principalFor(input.employeeId));
    if (!applied.ok) return applied;
    save(root, applied.store, [applied.log]);
    const words: Record<string, string> = { acknowledge: 'Acknowledged.', watch: 'Watching. MCC keeps tracking it.', snooze: `Snoozed until ${applied.item.snoozedUntil?.slice(0, 16).replace('T', ' ')}.`, dismiss: 'Dismissed. It stays quiet unless it gets worse.', reopen: 'Reopened.' };
    return { ok: true, item: applied.item, message: words[input.action] ?? 'Done.' };
  },

  propose(input: { itemId: string; employeeId?: string }): Result<{ item: AttentionItem; proposalId: string; message: string }> {
    const root = openRoot();
    const snap = snapshot();
    if (!root || !snap) return { ok: false, message: 'Open a library with a workforce first.' };
    const store = readAttentionStore(root);
    const item = store.items.find((entry) => entry.id === input.itemId);
    if (!item) return { ok: false, message: 'Attention item not found.' };
    const allowed = authorizeAttention(principalFor(input.employeeId), 'propose', item);
    if (!allowed.ok) return allowed;
    const cos = cosOf(snap);
    const advisor = snap.employees.find((entry) => entry.status === 'active' && /advisor/i.test(entry.title));
    const owner = item.response === 'decision_review' ? cos ?? advisor : item.affected.employeeIds.map((id) => snap.employees.find((entry) => entry.id === id && entry.status === 'active')).find(Boolean) ?? cos;
    const records = libraryWorkRecords();
    const objective = strategicObjectives({ campaigns: records.filter((entry) => entry.entityType === 'campaign'), goalGraph: [] }).find((entry) => item.affected.objectiveIds.includes(entry.id));
    const candidate = attentionToPlanningCandidate(item, {
      ...(owner ? { recommendedEmployeeId: owner.id, recommendedPositionId: owner.positionId } : {}),
      ...(cos ? { cosEmployeeId: cos.id } : {}),
      ...(objective ? { objectiveTitle: objective.objective } : {}),
    });
    const existing = listPlanningProposals(root);
    const fingerprint = planningFingerprint(candidate.fingerprintSeed);
    const prior = matchesPriorRejection(fingerprint, existing);
    if (prior.rejected) return { ok: false, message: `You rejected a proposal for this before${prior.reason ? `: ${prior.reason}` : ''}. MCC will not propose it again.` };
    const open = existing.find((entry) => entry.fingerprint === fingerprint && isDuplicateFingerprint(fingerprint, [entry]));
    let proposalId = open?.id;
    if (!open) {
      let proposal = candidateToProposal({ id: newPlanId(), organizationId: libraryService.query({ entityType: 'company' })[0]?.id ?? 'organization', candidate });
      const gate = qualityGate(proposal);
      if (!gate.ok) return { ok: false, message: `The proposal is incomplete: ${gate.missing.join(', ')}. Hire a Chief of Staff or assign an owner first.` };
      for (const to of ['under_review', 'proposed'] as const) {
        const moved = transitionPlanningProposal(proposal, to, { actorEmployeeId: cos?.id, note: to === 'proposed' ? `Raised from attention item ${item.id}. Awaiting human principal.` : 'Raised by the Attention Engine.' });
        if (!moved.ok) return moved;
        proposal = moved.proposal;
      }
      writePlanningProposal(root, proposal);
      proposalId = proposal.id;
    }
    const linked = applyAttentionAction(store, { itemId: item.id, action: 'link', actor: input.employeeId ?? 'library-owner', now: new Date().toISOString(), link: { planningProposalId: proposalId }, note: open ? 'Linked to an existing proposal.' : 'Planning proposal raised for review.' }, { kind: 'owner' });
    if (!linked.ok) return linked;
    save(root, linked.store, [linked.log]);
    return { ok: true, item: linked.item, proposalId: proposalId!, message: open ? `Already proposed (${proposalId}). Linked it.` : 'Proposal raised. Review it under Test & Autonomy → Improvement Proposals. Nothing runs until you approve it.' };
  },

  assign(input: { itemId: string; employeeId: string; actorEmployeeId?: string }): Result<{ item: AttentionItem; taskId: string; message: string }> {
    const root = openRoot();
    const snap = snapshot();
    if (!root || !snap) return { ok: false, message: 'Open a library with a workforce first.' };
    const store = readAttentionStore(root);
    const item = store.items.find((entry) => entry.id === input.itemId);
    if (!item) return { ok: false, message: 'Attention item not found.' };
    const allowed = authorizeAttention(principalFor(input.actorEmployeeId), 'assign', item);
    if (!allowed.ok) return allowed;
    const employee = snap.employees.find((entry) => entry.id === input.employeeId && entry.status === 'active');
    if (!employee) return { ok: false, message: 'Pick an active employee.' };
    if (item.links.taskId) {
      const task = snap.tasks.find((entry) => entry.id === item.links.taskId);
      if (task?.assignment?.lifecycle && !['completed', 'canceled', 'failed'].includes(task.assignment.lifecycle)) {
        return { ok: false, message: `Already assigned as ${task.id}.` };
      }
    }
    const created = workforceService.command({
      action: 'objective',
      title: `[Attention] ${item.title}`,
      managerId: employee.id,
      acceptanceCriteria: [
        `Resolve: ${item.summary}`,
        `Done when: ${item.resolutionCondition}`,
        `Evidence: ${item.evidence.slice(0, 4).map((entry) => entry.ref).join(', ')}`,
        `Source attention item: ${item.id}`,
      ].join('\n'),
      workKind: item.response === 'product_proposal' ? 'software' : item.response === 'investigate_knowledge' ? 'research' : 'general',
    });
    if (!created.ok) return created;
    const taskId = created.desk.snapshot.tasks.at(-1)?.id;
    if (!taskId) return { ok: false, message: 'The assignment was not created.' };
    const linked = applyAttentionAction(store, { itemId: item.id, action: 'link', actor: 'library-owner', now: new Date().toISOString(), link: { taskId }, note: `Assigned to ${employee.name ?? employee.title}.` }, { kind: 'owner' });
    if (!linked.ok) return linked;
    save(root, linked.store, [linked.log]);
    return { ok: true, item: linked.item, taskId, message: `Assigned to ${employee.name ?? employee.title}. Dispatch stays a separate step.` };
  },

  async analyse(input: { itemId: string; requestedBy?: 'owner' | 'policy' }): Promise<Result<{ item: AttentionItem; workSpecId?: string; message: string }>> {
    const root = openRoot();
    const snap = snapshot();
    if (!root || !snap) return { ok: false, message: 'Open a library with a workforce first.' };
    const store = readAttentionStore(root);
    const item = store.items.find((entry) => entry.id === input.itemId);
    if (!item) return { ok: false, message: 'Attention item not found.' };
    const prefs = readAttentionPreferences(root);
    const now = new Date().toISOString();
    const requestedBy = input.requestedBy ?? 'owner';
    const gate = canStartAttentionAnalysis(store, item, { now, prefs, requestedBy });
    if (!gate.ok) return gate;
    const cos = cosOf(snap);
    const submitted = await workEngineService.submit({
      request: attentionAnalysisBrief(item),
      policy: 'plan_only',
      maxCostUsd: gate.estimatedCostUsd,
      ...(cos ? { coordinatorEmployeeId: cos.id } : {}),
      allowExternalProviders: false,
    });
    const fresh = readAttentionStore(root);
    if (!submitted.ok) {
      save(root, recordAttentionAnalysis(fresh, { itemId: item.id, fingerprint: item.fingerprint, state: 'refused', requestedAt: now, requestedBy, estimatedCostUsd: gate.estimatedCostUsd, costUsd: 0, note: submitted.message }));
      return submitted;
    }
    const specId = submitted.spec.id;
    let next = recordAttentionAnalysis(fresh, { itemId: item.id, fingerprint: item.fingerprint, workSpecId: specId, state: 'running', requestedAt: now, requestedBy, estimatedCostUsd: gate.estimatedCostUsd, costUsd: 0 });
    next = syncAnalyses(next, root);
    const linked = applyAttentionAction(next, { itemId: item.id, action: 'link', actor: requestedBy === 'policy' ? 'attention-policy' : 'library-owner', now, link: { workSpecId: specId }, note: `Plan-only analysis started (limit $${gate.estimatedCostUsd.toFixed(2)}).` }, { kind: 'owner' });
    if (!linked.ok) return linked;
    save(root, linked.store, [linked.log]);
    return { ok: true, item: linked.item, workSpecId: specId, message: `Analysis started as plan-only work ${specId}, capped at $${gate.estimatedCostUsd.toFixed(2)}. Cancel it from this item or the Work tab.` };
  },

  async cancelAnalysis(input: { itemId: string }): Promise<Result<{ message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readAttentionStore(root);
    const running = store.analyses.find((entry) => entry.itemId === input.itemId && entry.state === 'running');
    if (!running?.workSpecId) return { ok: false, message: 'No analysis is running for this item.' };
    const canceled = await workEngineService.cancel(running.workSpecId);
    save(root, recordAttentionAnalysis(store, { ...running, state: 'canceled', note: canceled.ok ? canceled.message : `Cancel requested: ${canceled.message}` }));
    return { ok: true, message: 'Analysis canceled.' };
  },

  setPreferences(input: Partial<AttentionPreferences>): Result<{ preferences: AttentionPreferences; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const preferences = writeAttentionPreferences(root, input);
    schedule('preferences changed', 0);
    return { ok: true, preferences, message: 'Attention preferences saved.' };
  },

  /** Support check: rebuild item states from the recorded log and compare with the live store. */
  verifyReplay(): Result<{ matches: boolean; liveItems: number; replayedItems: number; message: string }> {
    const root = openRoot();
    const snap = snapshot();
    if (!root || !snap) return { ok: false, message: 'Open a library with a workforce first.' };
    const prefs = readAttentionPreferences(root);
    const records = libraryWorkRecords();
    const { baseline, entries } = readAttentionLog(root);
    const live = readAttentionStore(root);
    const start = baseline ?? { ...live, items: [], analyses: [], cycles: 0 };
    const replayed = replayAttention(start, entries, (cycle) => cycleContext(root, snap, records, prefs, cycle.ran, cycle.at));
    const shape = (store: AttentionStore) => store.items.map((item) => `${item.correlationKey}|${item.state}`).sort().join('\n');
    const matches = shape(replayed) === shape(live);
    return { ok: true, matches, liveItems: live.items.length, replayedItems: replayed.items.length, message: matches ? 'Replay reproduces the current attention items.' : 'Replay differs from the current items (planning proposals or capacity changed since those cycles).' };
  },
};
