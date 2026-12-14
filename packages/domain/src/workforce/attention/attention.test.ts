import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { WorkforceSnapshot, WorkforceTask } from '../engine.js';
import type { LibraryWorkRecord } from '../orgContext/types.js';
import { planningFingerprint } from '../planning/qualityGate.js';
import {
  appendAttentionLog,
  applyAttentionAction,
  attentionToPlanningCandidate,
  attentionVisibleTo,
  authorizeAttention,
  canStartAttentionAnalysis,
  defaultAttentionPreferences,
  detectAttentionSignals,
  emptyAttentionStore,
  readAttentionLog,
  readAttentionStore,
  recordAttentionAnalysis,
  replayAttention,
  runAttentionCycle,
  writeAttentionStore,
  type AttentionCycleContext,
  type AttentionInputs,
  type AttentionLogEntry,
  type AttentionObservation,
  type AttentionStore,
} from './index.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const T0 = '2026-11-14T00:00:00.000Z';
const hours = (n: number) => new Date(Date.parse(T0) + n * 3600_000).toISOString();

type Snap = AttentionInputs['snapshot'];
function snapshot(overrides: Partial<Snap> = {}): Snap {
  return {
    employees: [
      { id: 'emp-cos', title: 'Chief of Staff', name: 'Cosner', status: 'active', actorKind: 'virtual', unitId: 'u', positionId: 'p1', standingAuthority: ['manage_organization', 'delegate_task'] },
      { id: 'emp-eng', title: 'Software Engineer', name: 'Sofia', status: 'active', actorKind: 'virtual', unitId: 'u', positionId: 'p2', preferredModelId: 'gpt-x', allowedProjectIds: ['proj-a'] },
      { id: 'emp-wri', title: 'Writing Partner', name: 'Will', status: 'active', actorKind: 'virtual', unitId: 'u', positionId: 'p3', allowedProjectIds: ['proj-b'] },
    ] as Snap['employees'],
    tasks: [task('own', 'executing')],
    events: [],
    executions: [],
    gaps: [],
    ...overrides,
  };
}

function task(id: string, lifecycle: string, extra: Partial<WorkforceTask> = {}): WorkforceTask {
  return { id, title: `Task ${id}`, status: 'in_progress', projectId: 'proj-a', assignment: { lifecycle: lifecycle as never, assigneeEmployeeId: 'emp-eng' }, ...extra };
}

const RECORDS: LibraryWorkRecord[] = [
  { id: 'camp-1', entityType: 'campaign', title: 'Meaningfulness quartet', objective: 'Publish the quartet', projectId: 'proj-a', status: 'active' },
  { id: 'proj-a', entityType: 'project', title: 'Quartet publishing', status: 'active', priority: 'high' },
  { id: 'lib-t1', entityType: 'task', title: 'Edit volume one', projectId: 'proj-a', status: 'in_progress' },
];

function inputs(overrides: Partial<AttentionInputs> = {}, store?: AttentionStore): AttentionInputs {
  return { now: T0, snapshot: snapshot(), records: RECORDS, memory: store?.memory ?? { objectives: {}, projectStatuses: {}, baselined: false }, ...overrides };
}

let seq = 0;
function ctx(now: string, ran: readonly string[], extra: Partial<AttentionCycleContext> = {}): AttentionCycleContext {
  return {
    now,
    cycleId: `cyc-${now}`,
    prefs: defaultAttentionPreferences(),
    ranDetectors: ran,
    objectives: [{ id: 'camp-1', title: 'Publish the quartet', projectIds: ['proj-a'] }],
    projectPriority: { 'proj-a': 'high' },
    capacity: { activeEmployees: 3, openAssignments: 2 },
    proposals: [],
    newId: () => `ATT-${++seq}`,
    ...extra,
  };
}

/** One full scan: detect, then run the pipeline. Mirrors what the desktop service does. */
function scan(store: AttentionStore, input: AttentionInputs, extra: Partial<AttentionCycleContext> = {}) {
  const detected = detectAttentionSignals({ ...input, memory: store.memory });
  const result = runAttentionCycle(store, detected.observations, ctx(input.now, detected.ran, extra));
  return { ...result, store: { ...result.store, memory: detected.memory }, observations: detected.observations };
}

describe('Attention Engine — detection', () => {
  it('ignores a stale queued assignment when its library task has closed', () => {
    const tasks = ['open', 'closed'].map((id) => task(id, 'queued', {
      assignment: { lifecycle: 'queued', assigneeEmployeeId: 'emp-eng', acceptedAt: hours(-48) },
    }));
    const result = detectAttentionSignals(inputs({
      snapshot: snapshot({ tasks, executions: [] }),
      records: [{ id: 'closed', title: 'Closed', entityType: 'task', status: 'completed' }],
      stallThresholdMs: 1000,
    }));
    expect(result.observations.filter((o) => o.type === 'assignment_stalled').map((o) => o.correlationKey)).toEqual(['task:open:stalled']);
  });

  it('detects blocked, failed and overdue work deterministically, with traceable evidence', () => {
    const detected = detectAttentionSignals(inputs({
      snapshot: snapshot({ tasks: [task('t-1', 'blocked', { assignment: { lifecycle: 'blocked', assigneeEmployeeId: 'emp-eng', blockedReason: 'Missing API key' } }), task('t-2', 'failed')] }),
      records: [...RECORDS, { id: 'lib-t2', entityType: 'task', title: 'Send proofs', status: 'in_progress', dueAt: hours(-48), projectId: 'proj-a' }],
    }));
    const types = detected.observations.map((item) => item.type);
    expect(types).toEqual(expect.arrayContaining(['task_blocked', 'task_failed', 'task_overdue']));
    const blocked = detected.observations.find((item) => item.type === 'task_blocked')!;
    expect(blocked.summary).toBe('Missing API key');
    expect(blocked.evidence[0]).toMatchObject({ kind: 'task', ref: 't-1' });
    expect(detected.failed).toEqual([]);
  });

  it('covers ownership, idle objectives, knowledge conflicts, changed decision premises, models, costs, repetition and gaps', () => {
    const detected = detectAttentionSignals(inputs({
      records: [
        { id: 'camp-2', entityType: 'campaign', title: 'Grow audience', objective: 'Grow the newsletter', status: 'active' },
        { id: 'proj-c', entityType: 'project', title: 'Unowned project', status: 'active' },
        { id: 'lib-c1', entityType: 'task', title: 'Do something', projectId: 'proj-c', status: 'planned' },
        ...['2026-10-01', '2026-10-08', '2026-10-15'].map((date, index) => ({ id: `wk-${index}`, entityType: 'task', title: `Weekly report ${date}`, status: 'completed' })),
      ],
      integrity: { findings: [{ id: 'kf-1', kind: 'contradiction', severity: 'warning', sourceRef: 'wiki/pricing.md', summary: 'Two prices for the same plan.', remediationHint: 'Reconcile.', status: 'open' }] },
      decisions: [{ id: 'dec-1', problem: 'Choose a pricing model', evidence: ['wiki/pricing.md'] }],
      models: {
        entries: [{ id: 'openai::gpt-x', displayName: 'GPT X', providerModelId: 'gpt-x', availability: 'temporarily_unavailable' }],
        lifecycleEvents: [{ id: 'ml-1', kind: 'new_model', modelId: 'm-new', summary: 'A cheaper model with tool use was discovered.', detectedAt: T0 }],
        outcomes: [{ recordedAt: hours(-2), reportedCostUsd: 4 }, { recordedAt: hours(-72), reportedCostUsd: 0.2 }],
      },
      snapshot: snapshot({ gaps: [{ id: 'gap-1', title: 'No PDF export', organizationId: 'o', observedNeed: 'Cannot produce PDFs.', status: 'identified' }] }),
    }));
    const types = new Set(detected.observations.map((item) => item.type));
    for (const type of ['missing_owner', 'objective_idle', 'knowledge_conflict', 'decision_premise_changed', 'model_unavailable', 'capability_available', 'cost_anomaly', 'repeated_manual_work', 'capability_gap']) {
      expect(types.has(type), type).toBe(true);
    }
    expect(detected.observations.find((item) => item.type === 'model_unavailable')!.affected.employeeIds).toEqual(['emp-eng']);
  });

  it('detects changes against remembered state only after a baseline exists', () => {
    const records: LibraryWorkRecord[] = [...RECORDS, { id: 'proj-b', entityType: 'project', title: 'Side project', status: 'active' }];
    const first = detectAttentionSignals(inputs({ records }));
    expect(first.observations.some((item) => item.type === 'objective_changed')).toBe(false);
    const changed = detectAttentionSignals(inputs({
      memory: first.memory,
      records: records.map((item) => (item.id === 'camp-1' ? { ...item, objective: 'Publish only volume one' } : item.id === 'proj-b' ? { ...item, status: 'completed' } : item)),
    }));
    expect(changed.observations.map((item) => item.type)).toEqual(expect.arrayContaining(['objective_changed', 'milestone_completed']));
  });

  it('is extensible and isolates a failing detector', () => {
    const custom = { id: 'custom', run: () => [{ ...detectAttentionSignals(inputs({ snapshot: snapshot({ tasks: [task('t-1', 'blocked')] }) })).observations[0]!, detector: 'custom', type: 'supplier_late', correlationKey: 'supplier:acme' }] };
    const broken = { id: 'broken', run: () => { throw new Error('boom'); } };
    const detected = detectAttentionSignals(inputs(), [custom, broken]);
    expect(detected.ran).toEqual(['custom']);
    expect(detected.failed).toEqual([{ detector: 'broken', message: 'boom' }]);
    const result = runAttentionCycle(emptyAttentionStore(T0), detected.observations, ctx(T0, detected.ran));
    expect(result.created[0]).toMatchObject({ type: 'supplier_late', response: 'inform' });
  });
});

describe('Attention Engine — pipeline', () => {
  it('one significant issue yields one actionable item; repeated identical scans add nothing', () => {
    const input = inputs({ snapshot: snapshot({ tasks: [task('t-1', 'blocked')] }) });
    expect(scan(emptyAttentionStore(T0), inputs()).created).toHaveLength(0);
    let { store, created } = scan(emptyAttentionStore(T0), input);
    expect(created).toHaveLength(1);
    const item = created[0]!;
    expect(item).toMatchObject({ state: 'open', response: 'task_proposal' });
    expect(item.scoreReasons.some((reason) => reason.includes('strategic objective'))).toBe(true);
    for (let index = 1; index <= 20; index += 1) {
      const next = scan(store, { ...input, now: hours(index) });
      expect(next.created).toHaveLength(0);
      expect(next.notify).toHaveLength(0);
      expect(next.log).toHaveLength(0);
      store = next.store;
    }
    expect(store.items).toHaveLength(1);
    expect(store.items[0]!.occurrences).toBe(1);
    expect(store.items[0]!.history).toHaveLength(1);
  });

  it('correlates signals about the same subject into one item', () => {
    const base = detectAttentionSignals(inputs({ snapshot: snapshot({ tasks: [task('t-1', 'blocked')] }) })).observations[0]!;
    const second: AttentionObservation = { ...base, detector: 'task_health', type: 'task_failed', severity: 'high', fingerprint: 'other', evidence: [{ kind: 'execution', ref: 'ex-9', at: T0 }] };
    const result = runAttentionCycle(emptyAttentionStore(T0), [base, second], ctx(T0, ['task_health']));
    expect(result.created).toHaveLength(1);
    expect(result.created[0]!.severity).toBe('high');
    expect(result.created[0]!.evidence.map((item) => item.ref)).toEqual(expect.arrayContaining(['t-1', 'ex-9']));
  });

  it('prioritises by consequence and strategic relevance, not frequency', () => {
    const noisy = detectAttentionSignals(inputs({ records: [{ id: 'r', entityType: 'project', title: 'p', status: 'active' }, ...['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((suffix) => ({ id: `n-${suffix}`, entityType: 'task', title: `Tidy inbox ${suffix.charCodeAt(0)}`, status: 'completed' }))] })).observations.filter((item) => item.type === 'repeated_manual_work');
    const blocked = detectAttentionSignals(inputs({ snapshot: snapshot({ tasks: [task('t-1', 'blocked')] }) })).observations.filter((item) => item.type === 'task_blocked');
    let store = emptyAttentionStore(T0);
    for (let index = 0; index < 6; index += 1) {
      store = runAttentionCycle(store, [...noisy.map((item) => ({ ...item, fingerprint: `f${index}` })), ...blocked], ctx(hours(index), ['repetition', 'task_health'])).store;
    }
    const repeat = store.items.find((item) => item.type === 'repeated_manual_work')!;
    const block = store.items.find((item) => item.type === 'task_blocked')!;
    expect(repeat.occurrences).toBe(6);
    expect(block.score).toBeGreaterThan(repeat.score);
  });

  it('resolves an item when its condition is no longer observed, and only when its detector ran', () => {
    let { store } = scan(emptyAttentionStore(T0), inputs({ snapshot: snapshot({ tasks: [task('t-1', 'blocked')] }) }));
    const silent = runAttentionCycle(store, [], ctx(hours(1), ['deadlines']));
    expect(silent.resolved).toHaveLength(0);
    const cleared = scan(store, inputs({ now: hours(2), snapshot: snapshot({ tasks: [task('t-1', 'executing')] }) }));
    expect(cleared.resolved).toHaveLength(1);
    expect(cleared.resolved[0]!.resolution).toMatch(/no longer blocked/);
    store = cleared.store;
    expect(store.items[0]!.state).toBe('resolved');
  });

  it('applies a cooldown to flapping conditions: recurrence reopens the same item without a new alert', () => {
    const blocked = inputs({ snapshot: snapshot({ tasks: [task('t-1', 'blocked', { priority: 'critical' })] }) });
    const clear = inputs({ snapshot: snapshot({ tasks: [task('t-1', 'executing', { priority: 'critical' })] }) });
    let result = scan(emptyAttentionStore(T0), blocked);
    expect(result.notify).toHaveLength(1);
    result = scan(result.store, { ...clear, now: hours(1) });
    result = scan(result.store, { ...blocked, now: hours(2) });
    expect(result.reopened).toHaveLength(1);
    expect(result.notify).toHaveLength(0);
    expect(result.store.items).toHaveLength(1);
    result = scan(result.store, { ...clear, now: hours(3) });
    result = scan(result.store, { ...blocked, now: hours(40) });
    expect(result.notify).toHaveLength(1);
    expect(result.store.items[0]!.recurrences).toBe(2);
  });

  it('caps new items per cycle to prevent notification storms; the rest arrive later', () => {
    const tasks = Array.from({ length: 30 }, (_, index) => task(`t-${index}`, 'failed', { projectId: 'proj-b' }));
    const prefs = { ...defaultAttentionPreferences(), maxNewItemsPerCycle: 5 };
    const first = scan(emptyAttentionStore(T0), inputs({ snapshot: snapshot({ tasks }) }), { prefs });
    expect(first.created).toHaveLength(5);
    expect(first.created[0]!.type).toBe('employee_failures');
    expect(first.deferred).toBeGreaterThan(20);
    const second = scan(first.store, inputs({ now: hours(1), snapshot: snapshot({ tasks }) }), { prefs });
    expect(second.created.length).toBeLessThanOrEqual(5);
  });

  it('escalates by configurable thresholds to the Chief of Staff, the Advisor or the owner', () => {
    const conflicts = inputs({
      integrity: { findings: [{ id: 'kf', kind: 'contradiction', severity: 'critical', sourceRef: 'wiki/a.md', summary: 'x', remediationHint: '', status: 'open' }] },
      decisions: [{ id: 'dec-1', problem: 'Architecture', evidence: ['wiki/a.md'] }],
      snapshot: snapshot({ tasks: [task('t-1', 'blocked')] }),
    });
    const result = scan(emptyAttentionStore(T0), conflicts);
    const decision = result.created.find((item) => item.type === 'decision_premise_changed')!;
    expect(decision).toMatchObject({ response: 'decision_review', escalateTo: 'advisor' });
    const blocked = result.created.find((item) => item.type === 'task_blocked')!;
    expect(blocked.escalateTo).toBe('chief_of_staff');
    const strict = scan(emptyAttentionStore(T0), conflicts, { prefs: { ...defaultAttentionPreferences(), escalateHumanAt: 40 } });
    expect(strict.created.find((item) => item.type === 'task_blocked')).toMatchObject({ response: 'human_escalation', escalateTo: 'human' });
  });

  it('watches instead of re-proposing when a matching proposal exists or was rejected', () => {
    const input = inputs({ records: [...RECORDS, { id: 'lib-late', entityType: 'task', title: 'Late', status: 'planned', dueAt: hours(-5), projectId: 'proj-a' }] });
    const open = scan(emptyAttentionStore(T0), input, { proposals: [{ id: 'WFPROP-1', fingerprint: planningFingerprint('deadline:lib-late'), state: 'proposed' }] });
    const late = open.created.find((item) => item.correlationKey === 'deadline:lib-late')!;
    expect(late.response).toBe('watch');
    expect(late.handledBy).toContain('WFPROP-1');
    const rejected = scan(emptyAttentionStore(T0), input, { proposals: [{ id: 'WFPROP-2', fingerprint: planningFingerprint('deadline:lib-late'), state: 'rejected', rejectionReason: 'Deadline is soft' }] });
    expect(rejected.created.find((item) => item.correlationKey === 'deadline:lib-late')!.handledBy).toContain('Deadline is soft');
  });

  it('dismissed items stay quiet until they get worse; snoozed items return when the snooze ends', () => {
    const medium = inputs({ snapshot: snapshot({ tasks: [task('t-1', 'blocked', { projectId: 'proj-b' })] }) });
    let { store } = scan(emptyAttentionStore(T0), medium);
    const id = store.items.find((item) => item.correlationKey === 'task:t-1:health')!.id;
    const state = () => store.items.find((item) => item.id === id)!.state;
    const dismissed = applyAttentionAction(store, { itemId: id, action: 'dismiss', actor: 'owner', now: hours(1) }, { kind: 'owner' });
    if (!dismissed.ok) throw new Error(dismissed.message);
    store = scan(dismissed.store, { ...medium, now: hours(2), snapshot: snapshot({ tasks: [task('t-1', 'blocked', { projectId: 'proj-b', assignment: { lifecycle: 'blocked', assigneeEmployeeId: 'emp-eng', blockedReason: 'new reason' } })] }) }).store;
    expect(state()).toBe('dismissed');
    store = scan(store, { ...medium, now: hours(3), snapshot: snapshot({ tasks: [task('t-1', 'blocked', { projectId: 'proj-b', priority: 'critical' })] }) }).store;
    expect(state()).toBe('open');

    const snoozed = applyAttentionAction(store, { itemId: id, action: 'snooze', actor: 'owner', now: hours(4), until: hours(10) }, { kind: 'owner' });
    if (!snoozed.ok) throw new Error(snoozed.message);
    store = scan(snoozed.store, { ...medium, now: hours(5), snapshot: snapshot({ tasks: [task('t-1', 'blocked', { projectId: 'proj-b', priority: 'critical' })] }) }).store;
    expect(state()).toBe('snoozed');
    store = scan(store, { ...medium, now: hours(11), snapshot: snapshot({ tasks: [task('t-1', 'blocked', { projectId: 'proj-b', priority: 'critical' })] }) }).store;
    expect(state()).toBe('open');
  });

  it('expires one-off occurrences', () => {
    const occurrence: AttentionObservation = { ...detectAttentionSignals(inputs({ snapshot: snapshot({ tasks: [task('t-1', 'blocked')] }) })).observations[0]!, kind: 'occurrence', ttlHours: 2, correlationKey: 'once' };
    const first = runAttentionCycle(emptyAttentionStore(T0), [occurrence], ctx(T0, []));
    const later = runAttentionCycle(first.store, [], ctx(hours(3), []));
    expect(later.resolved[0]!.resolution).toMatch(/Expired/);
  });
});

describe('Attention Engine — durability, permissions and cost', () => {
  it('survives a restart: reload from disk and rescan without duplicates or lost actions', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-attention-'));
    roots.push(root);
    const input = inputs({ snapshot: snapshot({ tasks: [task('t-1', 'blocked'), task('t-2', 'failed')] }) });
    const first = scan(emptyAttentionStore(T0), input);
    writeAttentionStore(root, first.store);
    appendAttentionLog(root, first.log, first.store);
    const acted = applyAttentionAction(first.store, { itemId: first.store.items[0]!.id, action: 'acknowledge', actor: 'owner', now: hours(1) }, { kind: 'owner' });
    if (!acted.ok) throw new Error(acted.message);
    writeAttentionStore(root, acted.store);
    appendAttentionLog(root, [acted.log], acted.store);

    const reloaded = readAttentionStore(root);
    expect(reloaded.items).toHaveLength(2);
    const again = scan(reloaded, { ...input, now: hours(2) });
    expect(again.created).toHaveLength(0);
    expect(again.store.items.find((item) => item.id === acted.item.id)!.state).toBe('acknowledged');
  });

  it('replays the observation log to the same item states', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-attention-'));
    roots.push(root);
    const steps: AttentionInputs[] = [
      inputs({ snapshot: snapshot({ tasks: [task('t-1', 'blocked'), task('t-2', 'failed')] }) }),
      inputs({ now: hours(1), snapshot: snapshot({ tasks: [task('t-1', 'blocked'), task('t-2', 'executing')] }) }),
      inputs({ now: hours(30), snapshot: snapshot({ tasks: [task('t-1', 'blocked', { priority: 'critical' }), task('t-2', 'failed')] }) }),
    ];
    let store = emptyAttentionStore(T0);
    const log: AttentionLogEntry[] = [];
    for (const [index, step] of steps.entries()) {
      const result = scan(store, step);
      store = result.store;
      log.push(...result.log);
      if (index === 0) {
        const acted = applyAttentionAction(store, { itemId: store.items[0]!.id, action: 'watch', actor: 'owner', now: hours(0.5) }, { kind: 'owner' });
        if (!acted.ok) throw new Error(acted.message);
        store = acted.store;
        log.push(acted.log);
      }
    }
    appendAttentionLog(root, log, store);
    const replayed = replayAttention(emptyAttentionStore(T0), readAttentionLog(root).entries, (cycle) => ctx(cycle.at, cycle.ran));
    const shape = (value: AttentionStore) => value.items.map((item) => [item.correlationKey, item.state, item.severity, item.recurrences]).sort();
    expect(shape(replayed)).toEqual(shape(store));
  });

  it('keeps employees inside their authorised scope', () => {
    const { store } = scan(emptyAttentionStore(T0), inputs({ snapshot: snapshot({ tasks: [task('t-a', 'blocked', { projectId: 'proj-a', assignment: { lifecycle: 'blocked', assigneeEmployeeId: 'emp-eng' } }), task('t-b', 'failed', { projectId: 'proj-b', assignment: { lifecycle: 'failed', assigneeEmployeeId: 'emp-wri' } })] }) }));
    const writer = { kind: 'employee' as const, employeeId: 'emp-wri', allowedProjectIds: ['proj-b'] };
    const cos = { kind: 'employee' as const, employeeId: 'emp-cos', standingAuthority: ['manage_organization'] };
    const itemA = store.items.find((item) => item.subject.id === 't-a')!;
    const itemB = store.items.find((item) => item.subject.id === 't-b')!;
    expect(attentionVisibleTo(itemA, writer)).toBe(false);
    expect(attentionVisibleTo(itemB, writer)).toBe(true);
    expect(attentionVisibleTo(itemA, cos)).toBe(true);
    expect(authorizeAttention(writer, 'acknowledge', itemA).ok).toBe(false);
    expect(authorizeAttention(writer, 'acknowledge', itemB).ok).toBe(true);
    expect(authorizeAttention(writer, 'dismiss', itemB).ok).toBe(false);
    expect(authorizeAttention(cos, 'propose', itemA).ok).toBe(true);
    expect(authorizeAttention(cos, 'assign', itemA).ok).toBe(false);
    expect(authorizeAttention(cos, 'analyse', itemA).ok).toBe(false);
    expect(applyAttentionAction(store, { itemId: itemA.id, action: 'dismiss', actor: 'emp-wri', now: T0 }, writer).ok).toBe(false);
  });

  it('gates semantic analysis: policy, dedupe, daily rate and monthly budget', () => {
    const { store } = scan(emptyAttentionStore(T0), inputs({ integrity: { findings: [{ id: 'kf', kind: 'contradiction', severity: 'warning', sourceRef: 'wiki/a.md', summary: 'x', remediationHint: '', status: 'open' }] } }));
    const item = store.items.find((entry) => entry.type === 'knowledge_conflict')!;
    const prefs = defaultAttentionPreferences();
    expect(canStartAttentionAnalysis(store, item, { now: T0, prefs, requestedBy: 'policy' }).ok).toBe(false);
    expect(canStartAttentionAnalysis(store, item, { now: T0, prefs, requestedBy: 'owner' }).ok).toBe(true);
    let next = recordAttentionAnalysis(store, { itemId: item.id, fingerprint: item.fingerprint, state: 'finished', requestedAt: T0, requestedBy: 'owner', estimatedCostUsd: 0.25, costUsd: 0.1 });
    const again = canStartAttentionAnalysis(next, item, { now: hours(1), prefs, requestedBy: 'owner' });
    expect(again.ok ? '' : again.message).toMatch(/already analysed/);
    for (let index = 0; index < 3; index += 1) next = recordAttentionAnalysis(next, { itemId: `other-${index}`, fingerprint: 'f', state: 'finished', requestedAt: hours(index + 1), requestedBy: 'owner', estimatedCostUsd: 0.25, costUsd: 0.1 });
    const changed = { ...item, fingerprint: 'changed' };
    const limited = canStartAttentionAnalysis(next, changed, { now: hours(5), prefs, requestedBy: 'owner' });
    expect(limited.ok ? '' : limited.message).toMatch(/Daily analysis limit/);
    const budget = canStartAttentionAnalysis(next, changed, { now: hours(48), prefs: { ...prefs, analysisMonthlyBudgetUsd: 0.5 }, requestedBy: 'owner' });
    expect(budget.ok ? '' : budget.message).toMatch(/Monthly analysis budget/);
  });

  it('turns an item into a reviewable planning proposal that shares organisational-review fingerprints', () => {
    const { store } = scan(emptyAttentionStore(T0), inputs({ records: [...RECORDS, { id: 'lib-late', entityType: 'task', title: 'Late', status: 'planned', dueAt: hours(-5), projectId: 'proj-a' }] }));
    const item = store.items.find((entry) => entry.correlationKey === 'deadline:lib-late')!;
    const candidate = attentionToPlanningCandidate(item, { recommendedEmployeeId: 'emp-cos', objectiveTitle: 'Publish the quartet' });
    expect(candidate.fingerprintSeed).toBe('deadline:lib-late');
    expect(candidate.type).toBe('delegate_assignment');
    expect(candidate.evidence.length).toBeGreaterThan(0);
    expect(candidate.verificationPlan).toContain(item.resolutionCondition);
  });

  it('raises assumption_invalidated for high-impact contradicted assumptions with dependents', () => {
    const detected = detectAttentionSignals(inputs({
      assumptions: [{
        id: 'ASSUM-1',
        statement: 'The payment API supports idempotent retries.',
        status: 'contradicted',
        impactIfIncorrect: 'critical',
        subjects: [{ kind: 'work_spec', id: 'WSPEC-1' }],
        dependents: [{ kind: 'work_spec', id: 'WSPEC-1' }, { kind: 'decision', id: 'dec-1' }],
        evidence: [{ ref: 'docs/api.md' }],
        proposingEmployeeId: 'emp-eng',
      }],
    }));
    const hit = detected.observations.find((item) => item.type === 'assumption_invalidated');
    expect(hit?.correlationKey).toBe('assumption:ASSUM-1:invalidated');
    expect(hit?.affected.taskIds).toContain('WSPEC-1');
    const ignored = detectAttentionSignals(inputs({
      assumptions: [{
        id: 'ASSUM-noise',
        statement: 'Printer paper is white.',
        status: 'contradicted',
        impactIfIncorrect: 'low',
        subjects: [],
        dependents: [],
        evidence: [],
      }],
    }));
    expect(ignored.observations.some((item) => item.type === 'assumption_invalidated')).toBe(false);
  });

  it('auto-resolves stale blocker events and failure items when work completes or a newer run succeeds, while keeping open overdue tasks', () => {
    const blockerEvent = {
      id: 'ev-blk-1',
      title: 'Build failed on branch',
      organizationId: 'o',
      at: hours(-2),
      category: 'blocker',
      severity: 'exception' as const,
      actorEmployeeId: 'emp-eng',
      assignmentTaskId: 't-blk',
    };
    const overdueRecord: LibraryWorkRecord = {
      id: 'lib-overdue',
      entityType: 'task',
      title: 'Renew domain',
      status: 'in_progress',
      dueAt: hours(-48),
      projectId: 'proj-a',
    };

    // Initial scan: blocker, failed task, employee failures, and overdue task are open.
    const failedExecs = [1, 2, 3].map((n) => ({
      id: `exec-fail-${n}`,
      title: `Run ${n}`,
      organizationId: 'o',
      assignmentTaskId: 't-blk',
      employeeId: 'emp-eng',
      providerId: 'local',
      processState: 'failed' as const,
    }));
    const first = scan(
      emptyAttentionStore(T0),
      inputs({
        records: [...RECORDS, overdueRecord],
        snapshot: snapshot({
          tasks: [task('own', 'executing'), task('t-blk', 'failed')],
          events: [blockerEvent],
          executions: failedExecs,
        }),
      }),
    );
    expect(first.store.items.find((i) => i.type === 'blocker_event')?.state).toBe('open');
    expect(first.store.items.find((i) => i.type === 'task_failed')?.state).toBe('open');
    expect(first.store.items.find((i) => i.type === 'employee_failures')?.state).toBe('open');
    expect(first.store.items.find((i) => i.type === 'task_overdue')?.state).toBe('open');

    // Simulate legacy occurrence blocker item in store to verify it also auto-resolves.
    const withLegacyKind: AttentionStore = {
      ...first.store,
      items: first.store.items.map((item) =>
        item.type === 'blocker_event' ? { ...item, kind: 'occurrence' as const, expiresAt: hours(168) } : item,
      ),
    };

    // Now the assignment completes and a newer run for the employee succeeds; overdue task remains open.
    const second = scan(
      withLegacyKind,
      inputs({
        now: hours(1),
        records: [...RECORDS, overdueRecord],
        snapshot: snapshot({
          tasks: [task('own', 'executing'), task('t-blk', 'completed', { status: 'completed' })],
          events: [blockerEvent],
          executions: [
            ...failedExecs,
            {
              id: 'exec-ok-4',
              title: 'Run 4',
              organizationId: 'o',
              assignmentTaskId: 't-blk',
              employeeId: 'emp-eng',
              providerId: 'local',
              processState: 'completed',
            },
          ],
        }),
      }),
    );

    expect(second.store.items.find((i) => i.type === 'blocker_event')?.state).toBe('resolved');
    expect(second.store.items.find((i) => i.type === 'task_failed')?.state).toBe('resolved');
    expect(second.store.items.find((i) => i.type === 'employee_failures')?.state).toBe('resolved');
    expect(second.store.items.find((i) => i.type === 'task_overdue')?.state).toBe('open');
  });
});

export type { WorkforceSnapshot };
