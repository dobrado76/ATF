import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { attachAdvisor } from './advisor.js';
import { causalExperimentFixtures, runHappyPathExperiment } from './fixtures.js';
import {
  analyseExperiment,
  assignArmIndex,
  createExperiment,
  recordArmOutcomes,
  recordDecision,
  transitionStatus,
} from './lifecycle.js';
import { amendProtocolAfterLock, lockProtocol } from './protocol.js';
import { featureCountIsNotAReward } from './productEval.js';
import { readCausalStore, upsertExperiment, writeCausalStore } from './records.js';
import { buildStatisticalReport, cohensD, mean, welchT } from './stats.js';

describe('causal experimentation', () => {
  const fx = causalExperimentFixtures();
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  });

  it('validates statistical helpers against reference datasets', () => {
    expect(mean(fx.referenceControl)).toBeCloseTo(9.9167, 2);
    expect(fx.referenceMeanDelta).toBeCloseTo(mean(fx.referenceTreatment) - mean(fx.referenceControl), 5);
    expect(cohensD(fx.referenceControl, fx.referenceTreatment)).toBeCloseTo(fx.referenceD, 5);
    expect(welchT(fx.referenceControl, fx.referenceTreatment)).toBeCloseTo(fx.referenceT, 5);
    expect(Math.abs(fx.referenceD)).toBeGreaterThan(1);
  });

  it('runs an approved experiment and distinguishes conclusive vs observational claims', () => {
    const done = runHappyPathExperiment();
    expect(done.results).toBeTruthy();
    expect(done.advisor?.doesNotReplaceStatistics).toBe(true);
    expect(done.decision).toBeTruthy();
    expect(featureCountIsNotAReward()).toMatch(/not reward the number of features/i);

    let obs = fx.observational;
    const locked = lockProtocol(obs, fx.now, 'owner');
    expect('ok' in locked && locked.ok === false).toBe(false);
    obs = locked as typeof obs;
    const approved = transitionStatus(obs, 'approved', fx.now, 'owner');
    obs = approved as typeof obs;
    const running = transitionStatus(obs, 'running', fx.now, 'owner');
    obs = running as typeof obs;
    let next = recordArmOutcomes(obs, {
      armId: 'pre',
      metricId: 'manual_effort',
      values: [30, 28, 32, 29, 31, 30],
      now: fx.now,
      actor: 'owner',
    });
    obs = next as typeof obs;
    next = recordArmOutcomes(obs, {
      armId: 'post',
      metricId: 'manual_effort',
      values: [20, 18, 22, 19, 21, 20],
      now: fx.now,
      actor: 'owner',
    });
    obs = next as typeof obs;
    const analysed = analyseExperiment(obs, fx.now, 'owner');
    expect('ok' in analysed && analysed.ok === false).toBe(false);
    obs = analysed as typeof obs;
    expect(obs.results?.observationalOnly).toBe(true);
    expect(obs.results?.causalClaim).toBe('not_causal');
    const adopt = recordDecision(obs, {
      decision: 'adopt',
      note: 'Looks better',
      now: fx.now,
      actor: 'owner',
    });
    expect('ok' in adopt && adopt.ok === false).toBe(true);
  });

  it('guards missing baseline, bad randomisation, cost limits, interruption, and cherry-picking', () => {
    let exp = createExperiment({
      id: 'CEXP_guards',
      now: fx.now,
      actor: 'owner',
      title: fx.base.title,
      hypothesis: fx.base.hypothesis,
      intervention: fx.base.intervention,
      targetPopulation: fx.base.targetPopulation,
      method: 'ab_test',
      baselineDescription: '',
      controlDescription: fx.base.controlDescription,
      treatmentDescription: fx.base.treatmentDescription,
      outcomeMeasures: fx.base.outcomeMeasures,
      plannedSampleSize: 24,
      budgetUsd: 0.5,
      evaluationMethodNote: fx.base.evaluationMethodNote,
      arms: fx.base.arms.map((a) => ({ id: a.id, role: a.role, label: a.label, configuration: a.configuration })),
    });
    exp = { ...exp, randomisationValid: false };

    const locked = lockProtocol(exp, fx.now, 'owner');
    exp = locked as typeof exp;
    exp = transitionStatus(exp, 'approved', fx.now, 'owner') as typeof exp;
    const runFail = transitionStatus(exp, 'running', fx.now, 'owner');
    expect('ok' in runFail && runFail.ok === false).toBe(true);

    exp = { ...exp, baselineDescription: 'Restored baseline' };
    exp = transitionStatus(exp, 'running', fx.now, 'owner') as typeof exp;
    const overCost = recordArmOutcomes(exp, {
      armId: 'arm-control',
      metricId: 'latency',
      values: [1, 2],
      costUsd: 2,
      now: fx.now,
      actor: 'owner',
    });
    expect('ok' in overCost && overCost.ok === false).toBe(true);

    exp = transitionStatus(exp, 'paused', fx.now, 'owner', 'Interrupted') as typeof exp;
    expect(exp.interrupted).toBe(true);

    const assignment = assignArmIndex(undefined, 'unit-1', 2);
    expect(assignment.valid).toBe(false);

    const report = buildStatisticalReport({
      method: 'ab_test',
      control: [1],
      treatment: [2],
      minimumMeaningfulEffect: 0.5,
      unit: 'x',
      confounders: ['load'],
      limitations: [],
      randomisationValid: false,
    });
    expect(report.causalClaim).toBe('inconclusive');

    const amended = amendProtocolAfterLock(exp, {
      now: fx.now,
      actor: 'owner',
      note: '',
      outcomeMeasures: exp.outcomeMeasures,
    });
    expect('ok' in amended && amended.ok === false).toBe(true);

    const okAmend = amendProtocolAfterLock(exp, {
      now: fx.now,
      actor: 'owner',
      note: 'Corrected primary metric definition before results',
      outcomeMeasures: exp.outcomeMeasures.map((m) => m.id === 'latency'
        ? { ...m, minimumMeaningfulEffect: 0.25 }
        : m),
    });
    expect('ok' in okAmend && okAmend.ok === false).toBe(false);
    expect((okAmend as typeof exp).protocol?.postLockChanges.length).toBe(1);
  });

  it('persists experiments and advisor note that stats are not replaced', () => {
    const done = attachAdvisor(runHappyPathExperiment(), fx.now, true);
    expect(done.advisor?.usedJev).toBe(true);
    expect(done.advisor?.text).toMatch(/must not replace statistical analysis/i);

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-cexp-'));
    roots.push(root);
    let store = readCausalStore(root, fx.now);
    store = upsertExperiment(store, done, fx.now);
    writeCausalStore(root, store);
    expect(readCausalStore(root, fx.now).experiments[0]?.id).toBe(done.id);
  });
});
