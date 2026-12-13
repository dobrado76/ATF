import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readSkillAssignments, readSkillRecord } from '../skills.js';
import { removeSkillAssignment } from '../skillsBank.js';
import {
  advanceWork,
  authorizeStep,
  decideApproval,
  ensureWorkExecutionSkillDefaults,
  listWorkSpecificationRevisions,
  parseAddressee,
  parseWorkReport,
  readWorkSpecification,
  reassignStep,
  recoverWork,
  renderWorkSpecification,
  requestCancel,
  resumeBrief,
  retryStep,
  reviseSpecification,
  specifyWork,
  stricterPolicy,
  writeWorkSpecification,
  WORK_EXECUTION_SKILL_ID,
  type WorkEngineAdapters,
  type WorkExecutionPolicy,
  type WorkExecutionReport,
  type WorkRosterEntry,
  type WorkSpecification,
  type WorkStep,
} from './index.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const ROSTER: WorkRosterEntry[] = [
  { id: 'emp-cos', name: 'Cosner', title: 'Chief of Staff', templateKey: 'chief_of_staff', status: 'active', actorKind: 'virtual' },
  { id: 'emp-kno', name: 'Knorator', title: 'Knowledge Curator', templateKey: 'knowledge_curator', status: 'active', actorKind: 'virtual', reportsToEmployeeId: 'emp-cos' },
  { id: 'emp-cto', name: 'Carlito', title: 'CTO', templateKey: 'cto', status: 'active', actorKind: 'virtual', reportsToEmployeeId: 'emp-cos' },
  { id: 'emp-adv', name: 'Advisor', title: 'Advisor', templateKey: 'advisor', status: 'active', actorKind: 'virtual' },
  { id: 'emp-eng', name: 'Sofia', title: 'Software Engineer', templateKey: 'software_engineer', status: 'active', actorKind: 'virtual', reportsToEmployeeId: 'emp-cto' },
  { id: 'emp-eng2', name: 'Bruno', title: 'Software Engineer', templateKey: 'software_engineer', status: 'active', actorKind: 'virtual', reportsToEmployeeId: 'emp-cto' },
  { id: 'emp-ops', name: 'Opal', title: 'Operations Assistant', templateKey: 'operations_assistant', status: 'active', actorKind: 'virtual' },
  { id: 'emp-rev', name: 'Rita', title: 'Critical Reviewer', templateKey: 'critical_reviewer', status: 'active', actorKind: 'virtual' },
  { id: 'emp-wri', name: 'Will', title: 'Writing Partner', templateKey: 'writing_partner', status: 'active', actorKind: 'virtual' },
];

const COSNER_REQUEST = 'Cosner, I want MCC to have a better way to manage Context Seed dependencies. Investigate the current implementation, design something appropriate, implement it, test it, and show me the result.';

let seq = 0;
function makeSpec(request: string, policy: WorkExecutionPolicy, extra: Partial<Parameters<typeof specifyWork>[0]> = {}): WorkSpecification {
  return specifyWork({
    id: `WSPEC-${++seq}`,
    organizationId: 'org-1',
    request,
    policy,
    requesterId: 'owner',
    roster: ROSTER,
    now: '2026-11-14T00:00:00.000Z',
    newId: (prefix) => `${prefix}-${++seq}`,
    ...extra,
  });
}

type Harness = {
  adapters: WorkEngineAdapters;
  store: Map<string, WorkSpecification>;
  tasks: Map<string, { specId: string; stepId: string; employeeId: string }>;
  executed: string[];
  canceled: string[];
  persists: number;
};

function harness(options: {
  execute?: (step: WorkStep, call: number) => WorkExecutionReport | undefined;
  observe?: (step: WorkStep) => WorkExecutionReport | undefined;
  deliver?: (step: WorkStep) => boolean;
} = {}): Harness {
  let clock = Date.parse('2026-11-14T01:00:00.000Z');
  const h: Harness = { store: new Map(), tasks: new Map(), executed: [], canceled: [], persists: 0, adapters: undefined as never };
  const calls = new Map<string, number>();
  h.adapters = {
    now: () => new Date((clock += 1000)).toISOString(),
    newId: (prefix) => `${prefix}-${++seq}`,
    persist: (spec) => {
      h.persists += 1;
      h.store.set(spec.id, structuredClone(spec));
    },
    materialize: async (spec, step) => {
      const existing = [...h.tasks.entries()].find(([, task]) => task.specId === spec.id && task.stepId === step.id);
      const taskId = existing?.[0] ?? `TASK-${h.tasks.size + 1}`;
      h.tasks.set(taskId, { specId: spec.id, stepId: step.id, employeeId: step.employeeId! });
      const delivered = options.deliver ? options.deliver(step) : true;
      return { ok: true, taskId, delivered, note: delivered ? `Held by ${step.employeeId}.` : 'Task exists but is held by nobody.' };
    },
    execute: async (_spec, step) => {
      const call = (calls.get(step.id) ?? 0) + 1;
      calls.set(step.id, call);
      h.executed.push(step.title);
      const scripted = options.execute?.(step, call);
      if (scripted) return scripted;
      if (step.executor === 'engineer_worktree') return { state: 'running', output: 'Queued for the engineer.' };
      if (step.purpose === 'apply') return { state: 'done', evidence: [{ kind: 'state', ref: 'working-copy', passed: true, producedBy: 'deterministic' }], artefacts: [{ kind: 'code_change', ref: 'abc123' }] };
      if (step.purpose === 'confirm') return { state: 'done', evidence: [{ kind: 'state', ref: 'settings.json', passed: true, producedBy: 'deterministic' }] };
      if (step.purpose === 'review' || step.purpose === 'advise') {
        return {
          state: 'done',
          output: `${step.title} finished.\nNo FINDING lines — no verified defects.`,
          evidence: [{ kind: 'review', ref: 'review-note', producedBy: step.executor === 'human' ? 'human' : 'employee' }, { kind: 'advice', ref: 'advice-note', producedBy: 'employee' }],
          costUsd: 0.01,
          modelCalls: 1,
        };
      }
      return {
        state: 'done',
        output: `${step.title} finished.`,
        evidence: [
          { kind: 'source', ref: 'packages/domain/src/contextSeeds/dependencies.ts', producedBy: 'employee' },
          { kind: 'document', ref: `notes/${step.id}.md`, producedBy: 'employee' },
          { kind: 'review', ref: `self-check/${step.id}`, producedBy: 'employee', note: 'Checked acceptance criteria.' },
        ],
        artefacts: [{ kind: 'document', ref: `notes/${step.id}.md` }],
        costUsd: 0.02,
        modelCalls: 1,
      };
    },
    observe: async (_spec, step) => {
      if (options.observe) return options.observe(step);
      if (step.executor === 'engineer_worktree') {
        return {
          state: 'done',
          evidence: [
            { kind: 'test', ref: 'typecheck', passed: true, producedBy: 'supervisor' },
            { kind: 'test', ref: 'vitest', passed: true, producedBy: 'supervisor' },
            { kind: 'diff', ref: 'workforce/TASK-x', producedBy: 'supervisor' },
          ],
          artefacts: [{ kind: 'branch', ref: 'workforce/TASK-x' }],
          costUsd: 0.1,
          modelCalls: 3,
        };
      }
      return undefined;
    },
    cancelStep: async (_spec, step) => {
      h.canceled.push(step.id);
    },
  };
  return h;
}

function step(spec: WorkSpecification, purposeOrTitle: string): WorkStep {
  return spec.steps.find((item) => item.purpose === purposeOrTitle || item.title.toLowerCase().includes(purposeOrTitle.toLowerCase()))!;
}

describe('Work Engine — request to specification', () => {
  it('turns the Cosner request into a full, proportionate, verifiable software specification', () => {
    const spec = makeSpec(COSNER_REQUEST, 'supervised');
    expect(spec.mode).toBe('full');
    expect(spec.workKind).toBe('software');
    expect(spec.coordinatorEmployeeId).toBe('emp-cos');
    expect(spec.objective.startsWith('I want MCC')).toBe(true);
    const owners = spec.steps.map((item) => [item.purpose, item.executor, item.employeeId]);
    expect(owners[0]).toEqual(['work', 'employee', 'emp-kno']);
    expect(owners).toEqual(expect.arrayContaining([
      ['work', 'employee', 'emp-cto'],
      ['advise', 'advisor', 'emp-adv'],
      ['work', 'engineer_worktree', 'emp-eng'],
      ['apply', 'deterministic', 'emp-eng'],
      ['deliver', 'deterministic', 'emp-cos'],
    ]));
    expect(owners.some((item) => item[0] === 'review')).toBe(true);
    expect(spec.independentReview?.requiredLevels.length).toBeGreaterThan(0);
    expect(spec.steps.every((item) => item.requiredSkills.includes('work-execution'))).toBe(true);
    expect(spec.acceptanceCriteria.map((item) => item.verification.method)).toEqual(
      expect.arrayContaining(['sources_cited', 'tests_pass', 'artefact_exists', 'state_persisted', 'delegation_confirmed', 'reviewed']),
    );
    expect(spec.decision?.advisorStepId).toBe(step(spec, 'advise').id);
    expect(spec.decision?.jevEligible).toBe(false);
    expect(spec.constraints.join(' ')).toMatch(/Restricted actions/);
  });

  it('uses a lightweight lifecycle for trivial requests', () => {
    const spec = makeSpec('Rename the Save button on the tasks page to Store.', 'bounded_autonomous');
    expect(spec.mode).toBe('lightweight');
    expect(spec.steps).toHaveLength(1);
    expect(spec.steps[0]!.executor).toBe('engineer_worktree');
  });

  it('only addresses employees that exist and detects restricted risks', () => {
    expect(parseAddressee('Nobody, do this', ROSTER).employee).toBeUndefined();
    expect(parseAddressee('@Knorator tidy the wiki', ROSTER).employee?.id).toBe('emp-kno');
    const spec = makeSpec('Delete the archived campaign records and send the summary to the client by email.', 'bounded_autonomous');
    expect(spec.risks.map((item) => item.action)).toEqual(expect.arrayContaining(['destructive_change', 'external_send']));
  });

  it('marks JEV eligible only for an enumerated bounded choice', () => {
    const spec = makeSpec('Evaluate whether we should choose between SQLite indexes and JSON indexes for seed caching, then implement it.', 'supervised');
    expect(spec.decision?.jevEligible).toBe(true);
    expect(spec.decision?.options).toHaveLength(2);
  });
});

describe('Work Engine — persistence', () => {
  it('stores JSON + Markdown, archives revisions, and refuses stale writes', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-work-'));
    roots.push(root);
    const spec = makeSpec(COSNER_REQUEST, 'supervised');
    expect(writeWorkSpecification(root, spec, { 'emp-kno': 'Knorator' }).ok).toBe(true);
    const md = fs.readFileSync(path.join(root, 'workforce', 'work-specifications', `${spec.id}.md`), 'utf8');
    expect(md).toContain('## Objective');
    expect(md).toContain('Knorator');
    const revised = reviseSpecification(spec, { actor: 'owner', reason: 'Tighter scope', now: '2026-11-14T02:00:00.000Z', requirements: ['Keep the seed format unchanged.'] });
    expect(revised.ok).toBe(true);
    if (!revised.ok) return;
    writeWorkSpecification(root, revised.spec);
    expect(listWorkSpecificationRevisions(root, spec.id)).toEqual([1]);
    expect(readWorkSpecification(root, spec.id)?.revision).toBe(2);
    expect(writeWorkSpecification(root, spec).ok).toBe(false);
  });
});

describe('Work Engine — execution', () => {
  it('supervised: runs safe work, pauses for the consequential apply, then delivers a verified result', async () => {
    const h = harness();
    let { spec } = await advanceWork(makeSpec(COSNER_REQUEST, 'supervised'), h.adapters, { holder: 't' });
    expect(step(spec, 'Implement and test').state).toBe('done');
    expect(step(spec, 'apply').state).toBe('awaiting_approval');
    expect(spec.state).toBe('awaiting_approval');
    const approval = spec.approvals.find((item) => item.action === 'apply_to_working_copy')!;
    expect(approval.scope).toContain('only');
    const granted = decideApproval(spec, { approvalId: approval.id, grant: true, actor: 'owner', now: h.adapters.now() });
    expect(granted.ok).toBe(true);
    if (!granted.ok) return;
    ({ spec } = await advanceWork(granted.spec, h.adapters, { holder: 't' }));
    expect(spec.state).toBe('delivered');
    expect(spec.result?.outcome).toBe('verified');
    expect(spec.approvals.find((item) => item.id === approval.id)?.state).toBe('consumed');
    expect(spec.usage.modelCalls).toBeGreaterThan(0);
    expect(spec.deliverables.filter((item) => item.produced).length).toBeGreaterThan(2);
    // the consumed approval does not authorise the same action again
    expect(authorizeStep(spec, { ...step(spec, 'apply'), state: 'pending' }).decision).toBe('needs_approval');
  });

  it('supervised: one approval covers the bounded retries of that step, and is consumed when the step ends', async () => {
    const h = harness({ execute: (item, call) => (item.purpose === 'apply' && call === 1 ? { state: 'failed', error: 'provider unavailable' } : undefined) });
    let { spec } = await advanceWork(makeSpec(COSNER_REQUEST, 'supervised'), h.adapters, { holder: 't' });
    const approval = spec.approvals.find((item) => item.action === 'apply_to_working_copy')!;
    const granted = decideApproval(spec, { approvalId: approval.id, grant: true, actor: 'owner', now: h.adapters.now() });
    if (!granted.ok) throw new Error(granted.message);
    ({ spec } = await advanceWork(granted.spec, h.adapters, { holder: 't' }));
    expect(step(spec, 'apply').attempts).toBe(2);
    expect(step(spec, 'apply').state).toBe('done');
    expect(spec.approvals.filter((item) => item.action === 'apply_to_working_copy')).toHaveLength(1);
    expect(spec.approvals.find((item) => item.id === approval.id)?.state).toBe('consumed');
    expect(spec.state).toBe('delivered');
  });

  it('plan only: proposes implementation without creating its assignments', async () => {
    const h = harness();
    const { spec } = await advanceWork(makeSpec(COSNER_REQUEST, 'plan_only'), h.adapters, { holder: 't' });
    expect(step(spec, 'Implement and test').state).toBe('skipped');
    expect(step(spec, 'apply').state).toBe('skipped');
    expect([...h.tasks.values()].some((task) => task.stepId === step(spec, 'Implement and test').id)).toBe(false);
    expect(spec.state).toBe('delivered');
    expect(spec.result?.outcome).toBe('verified');
    expect(spec.deliverables.find((item) => item.kind === 'plan')?.produced).toBe(true);
  });

  it('bounded autonomy takes permitted consequential actions but still escalates restricted ones', async () => {
    const h = harness();
    const ops = await advanceWork(makeSpec('Reconcile the calendar settings for the studio and confirm they saved.', 'bounded_autonomous'), h.adapters, { holder: 't' });
    expect(ops.spec.approvals).toHaveLength(0);
    expect(ops.spec.result?.outcome).toBe('verified');

    const destructive = await advanceWork(makeSpec('Purge the stale calendar settings records and confirm the state.', 'bounded_autonomous'), h.adapters, { holder: 't' });
    expect(destructive.spec.approvals.map((item) => item.action)).toContain('destructive_change');
    expect(destructive.spec.state).toBe('awaiting_approval');
  });

  it('declining an approval skips only that step', async () => {
    const h = harness();
    let { spec } = await advanceWork(makeSpec(COSNER_REQUEST, 'supervised'), h.adapters, { holder: 't' });
    const approval = spec.approvals.find((item) => item.state === 'pending')!;
    const denied = decideApproval(spec, { approvalId: approval.id, grant: false, actor: 'owner', now: h.adapters.now() });
    if (!denied.ok) throw new Error(denied.message);
    ({ spec } = await advanceWork(denied.spec, h.adapters, { holder: 't' }));
    expect(step(spec, 'apply').state).toBe('skipped');
    expect(spec.state).toBe('delivered');
    expect(spec.result?.unresolved.join(' ')).toMatch(/working copy/);
  });

  it('the advisor stays advisory-only', () => {
    const spec = makeSpec(COSNER_REQUEST, 'bounded_autonomous');
    const advise = step(spec, 'advise');
    expect(authorizeStep(spec, advise).decision).toBe('allow');
    expect(authorizeStep(spec, { ...advise, actions: ['modify_canonical_data'] }).decision).toBe('deny');
  });
});

describe('Work Engine — verification', () => {
  it('self-reported tests do not verify software work', async () => {
    const parsed = parseWorkReport({ summary: 'All good', evidence: [{ kind: 'test', ref: 'vitest', note: 'passed' }] });
    expect(parsed.ok && parsed.report.evidence[0]!.kind).toBe('note');
    const h = harness({
      observe: (item) => (item.executor === 'engineer_worktree'
        ? { state: 'done', evidence: [{ kind: 'test', ref: 'vitest', producedBy: 'employee', passed: true }, { kind: 'diff', ref: 'b', producedBy: 'supervisor' }] }
        : undefined),
    });
    const { spec } = await advanceWork(makeSpec('Fix the crash in the tasks page filter.', 'bounded_autonomous'), h.adapters, { holder: 't' });
    const tests = spec.acceptanceCriteria.find((item) => item.verification.method === 'tests_pass')!;
    expect(tests.status).toBe('inconclusive');
    expect(tests.note).toMatch(/self-reported/);
    expect(spec.result?.outcome).toBe('partially_verified');
  });

  it('a delegation message is not delivery: unconfirmed assignments block the work', async () => {
    const h = harness({ deliver: (item) => item.employeeId !== 'emp-cto' });
    const { spec } = await advanceWork(makeSpec(COSNER_REQUEST, 'supervised'), h.adapters, { holder: 't' });
    const design = spec.steps.find((item) => item.employeeId === 'emp-cto')!;
    expect(design.state).toBe('blocked');
    expect(design.delivery?.confirmed).toBe(false);
    expect(spec.result?.outcome).toBe('blocked');
    expect(h.executed).not.toContain(design.title);
  });

  it('failed checks are unmet, trigger one bounded repair, then fail honestly', async () => {
    const h = harness({
      observe: (item) => (item.executor === 'engineer_worktree'
        ? { state: 'done', evidence: [{ kind: 'test', ref: 'vitest', producedBy: 'supervisor', passed: false }, { kind: 'diff', ref: 'b', producedBy: 'supervisor' }] }
        : undefined),
    });
    const { spec } = await advanceWork(makeSpec('Fix the crash in the tasks page filter.', 'bounded_autonomous'), h.adapters, { holder: 't' });
    expect(spec.repairRounds).toBe(1);
    expect(h.executed.filter((title) => title === 'Make the change')).toHaveLength(2);
    expect(spec.acceptanceCriteria.find((item) => item.verification.method === 'tests_pass')?.status).toBe('unmet');
    expect(spec.state).toBe('delivered');
    expect(spec.result?.outcome).toBe('partially_verified');
  });
});

describe('Work Engine — retries, limits, cancellation', () => {
  it('retries a failed step within its attempt limit', async () => {
    const h = harness({ execute: (item, call) => (item.purpose === 'work' && item.executor === 'employee' && call === 1 ? { state: 'failed', error: 'provider timeout' } : undefined) });
    const { spec } = await advanceWork(makeSpec('Research the market for shared studio booking tools and compare sources.', 'bounded_autonomous'), h.adapters, { holder: 't' });
    expect(spec.steps.filter((item) => item.attempts === 2).length).toBeGreaterThan(0);
    expect(spec.result?.outcome).toBe('verified');
  });

  it('stops at the cost ceiling and asks before spending more', async () => {
    const h = harness();
    let { spec } = await advanceWork(makeSpec(COSNER_REQUEST, 'bounded_autonomous', { limits: { maxCostUsd: 0.06 } }), h.adapters, { holder: 't' });
    const budget = spec.approvals.find((item) => item.action === 'exceed_budget')!;
    expect(budget).toBeTruthy();
    expect(spec.state).toBe('awaiting_approval');
    const executedBefore = h.executed.length;
    ({ spec } = await advanceWork(spec, h.adapters, { holder: 't' }));
    expect(h.executed.length).toBe(executedBefore);
    const granted = decideApproval(spec, { approvalId: budget.id, grant: true, actor: 'owner', now: h.adapters.now() });
    if (!granted.ok) throw new Error(granted.message);
    expect(granted.spec.limits.maxCostUsd).toBeGreaterThan(0.06);
    ({ spec } = await advanceWork(granted.spec, h.adapters, { holder: 't' }));
    expect(h.executed.length).toBeGreaterThan(executedBefore);
  });

  it('cancels open steps and their assignments', async () => {
    const h = harness({ observe: () => undefined });
    let { spec } = await advanceWork(makeSpec(COSNER_REQUEST, 'bounded_autonomous'), h.adapters, { holder: 't' });
    expect(step(spec, 'Implement and test').state).toBe('running');
    ({ spec } = await advanceWork(requestCancel(spec, 'owner', h.adapters.now()), h.adapters, { holder: 't' }));
    expect(spec.state).toBe('canceled');
    expect(h.canceled).toContain(step(spec, 'Implement and test').id);
    expect(spec.steps.filter((item) => item.state === 'canceled').length).toBeGreaterThan(0);
  });

  it('a second driver cannot advance a leased specification', async () => {
    const h = harness();
    const spec = { ...makeSpec(COSNER_REQUEST, 'supervised'), lease: { holder: 'other', until: '2099-01-01T00:00:00.000Z' } };
    const result = await advanceWork(spec, h.adapters, { holder: 'me' });
    expect(result.message).toMatch(/Another run/);
    expect(h.executed).toHaveLength(0);
  });
});

describe('Work Engine — continuity', () => {
  it('recovers after a restart without duplicating assignments', async () => {
    const h = harness();
    const spec = makeSpec(COSNER_REQUEST, 'bounded_autonomous', { limits: { permittedActions: ['apply_to_working_copy'] } });
    const first = spec.steps[0]!;
    const interrupted: WorkSpecification = {
      ...spec,
      state: 'executing',
      lease: { holder: 'crashed', until: '2099-01-01T00:00:00.000Z' },
      steps: spec.steps.map((item) => (item.id === first.id ? { ...item, state: 'running', attempts: 1, taskId: 'TASK-1' } : item)),
    };
    h.tasks.set('TASK-1', { specId: spec.id, stepId: first.id, employeeId: first.employeeId! });
    const recovered = recoverWork(interrupted, '2026-11-14T03:00:00.000Z');
    expect(recovered.recovered).toEqual([first.title]);
    expect(recovered.spec.lease).toBeUndefined();
    const { spec: done } = await advanceWork(recovered.spec, h.adapters, { holder: 'restart' });
    expect(done.state).toBe('delivered');
    expect([...h.tasks.values()].filter((task) => task.stepId === first.id)).toHaveLength(1);
  });

  it('a new employee on a different model resumes from the specification alone', async () => {
    const h = harness({ observe: () => undefined });
    let { spec } = await advanceWork(makeSpec(COSNER_REQUEST, 'bounded_autonomous', { limits: { permittedActions: ['apply_to_working_copy'] } }), h.adapters, { holder: 't' });
    const implement = step(spec, 'Implement and test');
    const handed = reassignStep(spec, { stepId: implement.id, toEmployeeId: 'emp-eng2', reason: 'Sofia’s runtime is down', runtimeNote: 'switched to another provider', now: h.adapters.now(), actor: 'owner' });
    if (!handed.ok) throw new Error(handed.message);
    spec = handed.spec;
    const brief = resumeBrief(spec, implement.id);
    expect(brief).toContain(spec.objective);
    expect(brief).toContain('Already done');
    expect(brief).toContain('handed over');
    const h2 = harness();
    ({ spec } = await advanceWork(spec, h2.adapters, { holder: 't2' }));
    expect(step(spec, 'Implement and test').employeeId).toBe('emp-eng2');
    expect(step(spec, 'Implement and test').handoffs).toHaveLength(1);
    expect(spec.state).toBe('delivered');
  });

  it('retrying a blocked step unblocks its dependants', async () => {
    let deliver = false;
    const h = harness({ deliver: (item) => deliver || item.employeeId !== 'emp-kno' });
    let { spec } = await advanceWork(makeSpec(COSNER_REQUEST, 'plan_only'), h.adapters, { holder: 't' });
    expect(spec.result?.outcome).toBe('blocked');
    deliver = true;
    const retried = retryStep(spec, spec.steps[0]!.id, h.adapters.now(), 'owner');
    if (!retried.ok) throw new Error(retried.message);
    ({ spec } = await advanceWork(retried.spec, h.adapters, { holder: 't' }));
    expect(spec.result?.outcome).toBe('verified');
  });

  it('renders a readable copy', () => {
    const md = renderWorkSpecification(makeSpec(COSNER_REQUEST, 'supervised'));
    expect(md).toMatch(/## Acceptance criteria/);
    expect(md).toMatch(/Supervised execution/);
  });
});

describe('Work Engine — skill and sub-specifications', () => {
  it('installs the Work Execution skill once and respects later unassignment', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-work-skill-'));
    roots.push(root);
    const positions = [
      { id: 'pos-cos', templateKey: 'chief_of_staff' },
      { id: 'pos-eng', templateKey: 'software_engineer' },
      { id: 'pos-adv', templateKey: 'advisor' },
    ];
    expect(ensureWorkExecutionSkillDefaults(root, positions).assigned).toEqual(['pos-cos', 'pos-eng']);
    expect(readSkillRecord(root, WORK_EXECUTION_SKILL_ID)).toBeTruthy();
    removeSkillAssignment({ libraryRoot: root, skillId: WORK_EXECUTION_SKILL_ID, target: 'position', targetId: 'pos-eng' });
    expect(ensureWorkExecutionSkillDefaults(root, positions).assigned).toEqual([]);
    expect(readSkillAssignments(root).filter((item) => item.skillId === WORK_EXECUTION_SKILL_ID).map((item) => item.targetId)).toEqual(['pos-cos']);
  });

  it('sub-specifications never loosen the parent policy', () => {
    expect(stricterPolicy('supervised', 'bounded_autonomous')).toBe('supervised');
    expect(stricterPolicy('bounded_autonomous', 'plan_only')).toBe('plan_only');
    expect(stricterPolicy('plan_only', undefined)).toBe('plan_only');
  });
});
