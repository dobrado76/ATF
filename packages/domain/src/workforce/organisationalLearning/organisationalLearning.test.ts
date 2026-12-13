import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  attachObservationsToArm,
  authorizeLearningAction,
  buildLearningDashboard,
  completeExperimentComparison,
  deriveLessons,
  draftExperiment,
  emptyLearningStore,
  formatLearningBrief,
  ingestWorkObservations,
  proposalsFromLessons,
  readLearningStore,
  routingHintsFromLessons,
  setLearningPolicy,
  setLessonStatus,
  transitionExperiment,
  writeLearningStore,
  type WorkSpecLike,
} from './index.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

const NOW = '2026-11-14T16:00:00.000Z';
let seq = 0;
const newId = (prefix: string) => `${prefix}-${++seq}`;

function spec(partial: Partial<WorkSpecLike> & Pick<WorkSpecLike, 'id' | 'workKind'>): WorkSpecLike {
  const employeeId = (partial as { employeeId?: string }).employeeId ?? 'emp-1';
  const model = (partial as { modelId?: string }).modelId ?? 'model-a';
  const outcome = partial.result?.outcome ?? 'verified';
  return {
    id: partial.id,
    title: partial.title ?? partial.id,
    workKind: partial.workKind,
    state: partial.state ?? 'delivered',
    policy: partial.policy ?? 'supervised',
    steps: partial.steps ?? [
      {
        id: 's1',
        title: 'Implement',
        description: 'Do the work',
        purpose: 'work',
        role: 'software_engineer',
        employeeId,
        executor: 'employee',
        actions: ['draft'],
        dependsOn: [],
        requiredSkills: partial.steps?.[0]?.requiredSkills ?? ['work-execution'],
        tools: ['editor'],
        expectedArtefacts: [],
        acceptanceCriterionIds: ['c1'],
        workKind: partial.workKind,
        state: 'succeeded',
        attempts: partial.repairRounds ? 2 : 1,
        maxAttempts: 3,
        estimatedCostUsd: 0.1,
        costUsd: 0.1,
        modelCalls: 1,
        evidence: [{ kind: 'note', ref: model, note: `model:${model}`, producedBy: 'supervisor', at: NOW, passed: true }],
        artefacts: [],
        handoffs: [{ toEmployeeId: employeeId, at: NOW, reason: 'start', runtimeNote: `model:${model}` }],
        output: 'done',
      } as WorkSpecLike['steps'][number],
    ],
    acceptanceCriteria: partial.acceptanceCriteria ?? [{
      id: 'c1',
      text: 'Tests pass',
      status: 'passed',
      evidenceRefs: [],
      verification: { method: 'tests_pass', requiredEvidence: ['test'] },
    }],
    usage: partial.usage ?? { costUsd: 0.2, modelCalls: 2, stepsExecuted: 1 },
    repairRounds: partial.repairRounds ?? 0,
    result: partial.result ?? {
      outcome,
      summary: 'ok',
      deliverables: [],
      evidence: [],
      criteria: [],
      costUsd: 0.2,
      modelCalls: 2,
      unresolved: [],
      deliveredAt: NOW,
    },
    reviewFindings: partial.reviewFindings ?? [],
    independentReview: partial.independentReview,
    audit: partial.audit ?? [{ at: NOW, actor: 'engine', event: 'delivered' }],
    createdAt: partial.createdAt ?? NOW,
    updatedAt: partial.updatedAt ?? NOW,
    coordinatorEmployeeId: partial.coordinatorEmployeeId ?? 'emp-cos',
  };
}

describe('Organisational Learning Engine', () => {
  it('ingests aggregate observations without request text and ignores self-declaration as success', () => {
    let store = emptyLearningStore(NOW);
    const specs = [
      spec({ id: 'ws-1', workKind: 'software', result: { outcome: 'verified', summary: 'ok', deliverables: [], evidence: [], criteria: [], costUsd: 0.2, modelCalls: 1, unresolved: [], deliveredAt: NOW } }),
      spec({
        id: 'ws-2',
        workKind: 'software',
        result: { outcome: 'failed', summary: 'no', deliverables: [], evidence: [], criteria: [], costUsd: 0.4, modelCalls: 2, unresolved: ['x'], deliveredAt: NOW },
        audit: [{ at: NOW, actor: 'emp-1', event: 'employee_success_claimed', detail: 'I finished it' }],
      }),
    ];
    const ingested = ingestWorkObservations(store.observations, specs, { id: (i) => newId(`LOBS-${i}`), now: NOW });
    store = { ...store, observations: ingested.observations };
    expect(ingested.created).toHaveLength(2);
    expect(JSON.stringify(ingested.created)).not.toMatch(/Implement a secret|password|confidential request/i);
    expect(ingested.created[1]!.employeeSelfDeclaredSuccess).toBe(true);
    expect(ingested.created[1]!.outcomeFlags.includes('task_verified')).toBe(false);
  });

  it('requires sample size before supporting lessons and never quietly revives rejected ones', () => {
    let store = emptyLearningStore(NOW);
    const specs = Array.from({ length: 6 }, (_, i) => spec({
      id: `ws-ok-${i}`,
      workKind: 'software',
      result: { outcome: 'verified', summary: 'ok', deliverables: [], evidence: [], criteria: [], costUsd: 0.15, modelCalls: 1, unresolved: [], deliveredAt: NOW },
    }));
    store = { ...store, observations: ingestWorkObservations([], specs, { id: (i) => newId(`LOBS-a-${i}`), now: NOW }).observations };
    const derived = deriveLessons(store, { id: (i) => newId(`LEARN-a-${i}`), now: NOW });
    store = derived.store;
    expect(derived.created.length).toBeGreaterThan(0);
    expect(derived.created.every((item) => item.correlationNote.includes('not causation'))).toBe(true);
    expect(derived.created.some((item) => item.sampleSize >= 3)).toBe(true);

    const rejected = setLessonStatus(store, {
      lessonId: derived.created[0]!.id,
      status: 'rejected',
      actor: 'owner',
      now: NOW,
      note: 'Not a standing lesson.',
    });
    expect(rejected.ok).toBe(true);
    if (!rejected.ok) return;
    store = rejected.store;
    const again = deriveLessons(store, { id: (i) => newId(`LEARN-b-${i}`), now: NOW });
    expect(again.created.some((item) => item.fingerprint === derived.created[0]!.fingerprint)).toBe(false);
  });

  it('runs an approved comparison and reports whether the intervention improved outcomes', () => {
    let store = setLearningPolicy(emptyLearningStore(NOW), {
      mode: 'execute_approved_experiments',
      actor: 'owner',
      now: NOW,
      minSamplesForSupport: 3,
      maxExperimentCostUsd: 5,
    });
    const controlSpecs = Array.from({ length: 3 }, (_, i) => spec({
      id: `ws-c-${i}`,
      workKind: 'software',
      modelId: 'model-old',
      result: { outcome: 'failed', summary: 'no', deliverables: [], evidence: [], criteria: [], costUsd: 0.5, modelCalls: 3, unresolved: ['x'], deliveredAt: NOW },
    }));
    const treatSpecs = Array.from({ length: 3 }, (_, i) => spec({
      id: `ws-t-${i}`,
      workKind: 'software',
      modelId: 'model-new',
      result: { outcome: 'verified', summary: 'ok', deliverables: [], evidence: [], criteria: [], costUsd: 0.2, modelCalls: 1, unresolved: [], deliveredAt: NOW },
    }));
    store = {
      ...store,
      observations: ingestWorkObservations([], [...controlSpecs, ...treatSpecs], { id: (i) => newId(`LOBS-e-${i}`), now: NOW }).observations,
    };
    const drafted = draftExperiment(store, {
      id: newId('LEXP'),
      now: NOW,
      actor: 'owner',
      title: 'Compare model-old vs model-new on software',
      domain: 'model',
      hypothesis: 'model-new yields more verified successes at lower cost',
      baseline: 'model-old on routine software',
      expectedEffect: 'Higher verified rate',
      acceptanceCriteria: ['Verified success rate improves by >5% without raising mean cost'],
      evaluationPlan: 'Attach three observations per arm on complexity-matched software work.',
      rollbackStrategy: 'Revert routing hint to model-old.',
      costCapUsd: 5,
      arms: [
        { id: 'control', label: 'model-old', configuration: { modelId: 'model-old' } },
        { id: 'treatment', label: 'model-new', configuration: { modelId: 'model-new' } },
      ],
    });
    expect(drafted.ok).toBe(true);
    if (!drafted.ok) return;
    store = drafted.store;
    const approved = transitionExperiment(store, { experimentId: drafted.experiment.id, status: 'approved', actor: 'owner', now: NOW });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    store = approved.store;

    const controlIds = store.observations.filter((item) => item.modelId === 'model-old').map((item) => item.id);
    const treatIds = store.observations.filter((item) => item.modelId === 'model-new').map((item) => item.id);
    const a1 = attachObservationsToArm(store, { experimentId: drafted.experiment.id, armId: 'control', observationIds: controlIds, actor: 'owner', now: NOW });
    expect(a1.ok).toBe(true);
    if (!a1.ok) return;
    store = a1.store;
    const a2 = attachObservationsToArm(store, { experimentId: drafted.experiment.id, armId: 'treatment', observationIds: treatIds, actor: 'owner', now: NOW });
    expect(a2.ok).toBe(true);
    if (!a2.ok) return;
    store = a2.store;

    const completed = completeExperimentComparison(store, { experimentId: drafted.experiment.id, actor: 'owner', now: NOW });
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;
    expect(completed.improved).toBe(true);
    expect(completed.summary).toMatch(/improved|Treatment/i);

    const retained = transitionExperiment(completed.store, {
      experimentId: drafted.experiment.id,
      status: 'retained',
      actor: 'owner',
      now: NOW,
    });
    expect(retained.ok).toBe(true);
  });

  it('respects observe-only policy and reward-hacking guards in briefs', () => {
    let store = setLearningPolicy(emptyLearningStore(NOW), { mode: 'observe_only', actor: 'owner', now: NOW });
    expect(authorizeLearningAction(store.policy, 'recommend').ok).toBe(false);
    expect(authorizeLearningAction(store.policy, 'consequential_change').ok).toBe(false);

    store = {
      ...store,
      observations: ingestWorkObservations([], Array.from({ length: 5 }, (_, i) => spec({ id: `ws-p-${i}`, workKind: 'software' })), {
        id: (i) => newId(`LOBS-p-${i}`),
        now: NOW,
      }).observations,
    };
    store = deriveLessons(store, { id: (i) => newId(`LEARN-p-${i}`), now: NOW }).store;
    const proposals = proposalsFromLessons(store, { id: (i) => newId(`LIMP-${i}`), now: NOW });
    expect(proposals.created).toHaveLength(0);

    store = setLearningPolicy(store, { mode: 'recommend', actor: 'owner', now: NOW });
    const open = proposalsFromLessons(store, { id: (i) => newId(`LIMP-b-${i}`), now: NOW });
    expect(open.created.length).toBeGreaterThan(0);
    expect(open.created[0]!.evaluationPlan).toMatch(/Do not weaken acceptance criteria/i);

    const dash = buildLearningDashboard(open.store);
    expect(dash.uncertaintyNote).not.toMatch(/intelligence score/i);
    expect(formatLearningBrief(open.store)).toMatch(/self-reports|retries|correlation/i);
    expect(routingHintsFromLessons(open.store).every((hint) => hint.sampleSize >= 3)).toBe(true);
  });

  it('persists the registry on disk', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-learn-'));
    roots.push(root);
    let store = emptyLearningStore(NOW);
    store = {
      ...store,
      observations: ingestWorkObservations([], [spec({ id: 'ws-disk', workKind: 'research' })], {
        id: () => newId('LOBS-d'),
        now: NOW,
      }).observations,
    };
    writeLearningStore(root, store);
    const reloaded = readLearningStore(root);
    expect(reloaded.observations).toHaveLength(1);
    expect(reloaded.policy.cannotExpandPermissions).toBe(true);
  });
});
