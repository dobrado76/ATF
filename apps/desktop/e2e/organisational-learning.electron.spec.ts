import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import { gotoWorkforce, useMcc, type LaunchedApp } from './harness/launch.js';
import { seedCosToEngineerOrg } from './harness/workforce.js';

let ctx: LaunchedApp;
const mcc = useMcc({ prefix: 'orglearn', fixture: 'workforce' });

test.beforeAll(() => {
  ctx = mcc.ctx;
});

async function learning<T = Record<string, unknown>>(page: Page, method: string, arg?: unknown): Promise<T> {
  return page.evaluate(
    async ([name, value]) => (window.mmg.workforce as unknown as Record<string, (input?: unknown) => Promise<unknown>>)[name as string](value),
    [method, arg] as const,
  ) as Promise<T>;
}

function writeDeliveredSpecs(libraryRoot: string, count: number, modelId: string, outcome: 'verified' | 'failed') {
  const dir = path.join(libraryRoot, 'workforce', 'work-specifications');
  fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < count; i += 1) {
    const id = `MMG-WSPEC-LEARN${modelId.toUpperCase()}${i}TEST000000000001`;
    const now = new Date().toISOString();
    const spec = {
      schema: 'mcc.work-specification',
      schemaVersion: 1,
      id,
      organizationId: 'org-1',
      revision: 1,
      revisions: [],
      title: `Learning fixture ${modelId} ${i}`,
      request: 'Aggregate-only fixture',
      objective: 'Support organisational learning tests',
      workKind: 'software',
      mode: 'full',
      policy: 'supervised',
      state: 'delivered',
      requesterId: 'human',
      coordinatorEmployeeId: 'emp-cos',
      context: { summary: 'fixture', refs: [], snapshotHash: 'fixture', retrievedAt: now },
      requirements: [],
      constraints: [],
      approach: 'fixture',
      alternatives: [],
      steps: [{
        id: 's1',
        title: 'Implement',
        description: 'fixture',
        purpose: 'work',
        role: 'software_engineer',
        employeeId: 'emp-eng',
        executor: 'employee',
        actions: ['draft'],
        dependsOn: [],
        requiredSkills: ['work-execution'],
        tools: ['editor'],
        expectedArtefacts: [],
        acceptanceCriterionIds: ['c1'],
        workKind: 'software',
        state: 'done',
        attempts: 1,
        maxAttempts: 3,
        estimatedCostUsd: 0.1,
        costUsd: 0.1,
        modelCalls: 1,
        evidence: [{ kind: 'note', ref: modelId, note: `model:${modelId}`, producedBy: 'supervisor', at: now, passed: outcome === 'verified' }],
        artefacts: [],
        handoffs: [{ toEmployeeId: 'emp-eng', at: now, reason: 'start', runtimeNote: `model:${modelId}` }],
        output: 'done',
      }],
      acceptanceCriteria: [{
        id: 'c1',
        text: 'Tests pass',
        status: outcome === 'verified' ? 'met' : 'unmet',
        evidenceRefs: [],
        verification: { method: 'tests_pass', requiredEvidence: ['test'] },
      }],
      deliverables: [],
      risks: [],
      approvals: [],
      limits: {
        maxCostUsd: 1,
        maxModelCalls: 20,
        maxSteps: 10,
        maxAttemptsPerStep: 3,
        maxRepairRounds: 2,
        maxDelegationDepth: 2,
        permittedActions: [],
      },
      usage: { costUsd: outcome === 'verified' ? 0.2 : 0.5, modelCalls: 2, stepsExecuted: 1 },
      repairRounds: 0,
      result: {
        outcome,
        summary: outcome,
        deliverables: [],
        evidence: [],
        criteria: [],
        costUsd: outcome === 'verified' ? 0.2 : 0.5,
        modelCalls: 2,
        unresolved: outcome === 'verified' ? [] : ['x'],
        deliveredAt: now,
      },
      reviewFindings: [],
      audit: [{ at: now, actor: 'engine', event: 'delivered' }],
      createdAt: now,
      updatedAt: now,
    };
    fs.writeFileSync(path.join(dir, `${id}.json`), `${JSON.stringify(spec, null, 2)}\n`);
  }
}

test('Organisational Learning ingests outcomes, derives lessons, and runs an approved comparison', async () => {
  test.setTimeout(120_000);
  const page = ctx.page;
  await gotoWorkforce(page);
  await seedCosToEngineerOrg(page);

  writeDeliveredSpecs(ctx.paths.libraryRoot, 3, 'model-old', 'failed');
  writeDeliveredSpecs(ctx.paths.libraryRoot, 3, 'model-new', 'verified');

  await page.getByTestId('workforce-tab-institution').click();
  await page.getByTestId('workforce-institution-tab-learning').click();
  await expect(page.getByTestId('organisational-learning')).toBeVisible();

  const policy = await learning<{ ok: boolean; message?: string }>(page, 'learningSetPolicy', {
    mode: 'execute_approved_experiments',
    minSamplesForSupport: 3,
    maxExperimentCostUsd: 5,
  });
  expect(policy.ok, policy.message).toBe(true);

  const ingest = await learning<{ ok: boolean; created: number; message?: string }>(page, 'learningIngest');
  expect(ingest.ok, ingest.message).toBe(true);
  expect(ingest.created).toBeGreaterThanOrEqual(6);

  const derived = await learning<{ ok: boolean; lessons: number; proposals: number; message?: string }>(page, 'learningDerive');
  expect(derived.ok, derived.message).toBe(true);

  await expect(page.getByTestId('learning-coverage')).toContainText(/observation/i);
  await expect(page.getByTestId('learning-uncertainty')).toBeVisible();

  const drafted = await learning<{ ok: boolean; experimentId: string; message?: string }>(page, 'learningDraftExperiment', {
    title: 'Compare model-old vs model-new',
    domain: 'model',
    hypothesis: 'model-new improves verified success',
    baseline: 'model-old',
    expectedEffect: 'Higher verified rate',
    acceptanceCriteria: ['Verified rate improves'],
    evaluationPlan: 'Attach three observations per arm.',
    rollbackStrategy: 'Revert routing hint.',
    costCapUsd: 5,
    arms: [
      { id: 'control', label: 'old', configuration: { modelId: 'model-old' } },
      { id: 'treatment', label: 'new', configuration: { modelId: 'model-new' } },
    ],
  });
  expect(drafted.ok, drafted.message).toBe(true);

  const approved = await learning<{ ok: boolean }>(page, 'learningTransitionExperiment', {
    experimentId: drafted.experimentId,
    status: 'approved',
  });
  expect(approved.ok).toBe(true);

  const listed = await learning<{
    ok: boolean;
    observations: Array<{ id: string; modelId?: string }>;
  }>(page, 'learningList');
  const controlIds = listed.observations.filter((item) => item.modelId === 'model-old').map((item) => item.id);
  const treatIds = listed.observations.filter((item) => item.modelId === 'model-new').map((item) => item.id);
  expect(controlIds.length).toBeGreaterThanOrEqual(3);
  expect(treatIds.length).toBeGreaterThanOrEqual(3);

  expect((await learning<{ ok: boolean; message?: string }>(page, 'learningAttachObservations', {
    experimentId: drafted.experimentId,
    armId: 'control',
    observationIds: controlIds.slice(0, 3),
  })).ok).toBe(true);
  expect((await learning<{ ok: boolean; message?: string }>(page, 'learningAttachObservations', {
    experimentId: drafted.experimentId,
    armId: 'treatment',
    observationIds: treatIds.slice(0, 3),
  })).ok).toBe(true);

  const completed = await learning<{ ok: boolean; improved: boolean; summary: string; message?: string }>(page, 'learningCompleteExperiment', {
    experimentId: drafted.experimentId,
  });
  expect(completed.ok, completed.message).toBe(true);
  expect(completed.improved).toBe(true);
  expect(completed.summary).toMatch(/improved|Treatment/i);

  await page.getByTestId('learning-brief').click();
  await expect(page.getByTestId('learning-brief-text')).toContainText(/Organisational learning|uncertainty|self-reports/i);

  const registryPath = path.join(ctx.paths.libraryRoot, 'workforce', 'organisational-learning', 'registry.json');
  expect(fs.existsSync(registryPath)).toBe(true);
  const stored = JSON.parse(fs.readFileSync(registryPath, 'utf8')) as {
    observations: unknown[];
    experiments: Array<{ id: string; status: string }>;
    policy: { cannotExpandPermissions: boolean };
  };
  expect(stored.observations.length).toBeGreaterThanOrEqual(6);
  expect(stored.experiments.some((item) => item.id === drafted.experimentId && item.status === 'completed')).toBe(true);
  expect(stored.policy.cannotExpandPermissions).toBe(true);
});
