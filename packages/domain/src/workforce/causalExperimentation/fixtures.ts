import { attachAdvisor } from './advisor.js';
import { analyseExperiment, createExperiment, recordArmOutcomes, recordDecision, transitionStatus } from './lifecycle.js';
import { cohensD, mean, welchT } from './stats.js';
import { productImprovementMeasures } from './productEval.js';

const NOW = '2026-11-14T18:00:00.000Z';

/** Reference dataset: control N(10,1)-like, treatment shifted by +1. */
export const REFERENCE_CONTROL = [9.1, 10.2, 9.8, 10.5, 9.7, 10.1, 9.9, 10.3, 9.6, 10.0, 9.4, 10.4];
export const REFERENCE_TREATMENT = [10.2, 11.1, 10.8, 11.4, 10.5, 11.0, 10.9, 11.2, 10.6, 11.3, 10.4, 11.5];

export function causalExperimentFixtures() {
  const base = createExperiment({
    id: 'CEXP_fixture',
    now: NOW,
    actor: 'owner',
    title: 'Routing prompt trim reduces latency',
    hypothesis: 'Shorter routing prompts reduce latency without harming verified rate',
    intervention: 'Trim routing prompt by 30%',
    targetPopulation: 'routine code tasks',
    method: 'ab_test',
    baselineDescription: 'Current routing prompt length',
    controlDescription: 'Unchanged prompt',
    treatmentDescription: 'Trimmed prompt',
    outcomeMeasures: [
      { id: 'latency', name: 'Latency', unit: 'seconds', direction: 'lower_better', primary: true, minimumMeaningfulEffect: 0.5 },
      { id: 'verified_rate', name: 'Verified rate', unit: 'rate', direction: 'higher_better', primary: false, minimumMeaningfulEffect: 0.05 },
    ],
    plannedSampleSize: 24,
    budgetUsd: 5,
    evaluationMethodNote: 'Paired A/B with stable tools and permissions',
    arms: [
      { id: 'arm-control', role: 'control', label: 'Control', configuration: { prompt: 'full' } },
      { id: 'arm-treat', role: 'treatment', label: 'Treatment', configuration: { prompt: 'trim30' } },
    ],
    confounders: [{ id: 'cf-1', description: 'Time-of-day load', mitigation: 'Interleaved assignment' }],
    randomisationSeed: 'seed-fixture',
    links: {},
  });

  const observational = createExperiment({
    id: 'CEXP_obs',
    now: NOW,
    actor: 'owner',
    title: 'Historical cost dip after UI polish',
    hypothesis: 'UI polish caused lower cost',
    intervention: 'UI polish shipped last month',
    targetPopulation: 'all tasks',
    method: 'observational_analysis',
    baselineDescription: 'Month before polish',
    controlDescription: 'Pre period',
    treatmentDescription: 'Post period',
    outcomeMeasures: productImprovementMeasures().slice(0, 1),
    plannedSampleSize: 40,
    budgetUsd: 0,
    evaluationMethodNote: 'Observational only',
    arms: [
      { id: 'pre', role: 'baseline', label: 'Pre', configuration: {} },
      { id: 'post', role: 'comparison', label: 'Post', configuration: {} },
    ],
  });

  return {
    now: NOW,
    base,
    observational,
    referenceControl: REFERENCE_CONTROL,
    referenceTreatment: REFERENCE_TREATMENT,
    referenceMeanDelta: mean(REFERENCE_TREATMENT) - mean(REFERENCE_CONTROL),
    referenceD: cohensD(REFERENCE_CONTROL, REFERENCE_TREATMENT),
    referenceT: welchT(REFERENCE_CONTROL, REFERENCE_TREATMENT),
  };
}

export function runHappyPathExperiment() {
  const fx = causalExperimentFixtures();
  let exp = fx.base;
  const approved = transitionStatus(exp, 'approved', fx.now, 'owner');
  if ('ok' in approved && approved.ok === false) throw new Error(approved.message);
  exp = approved as typeof exp;
  const running = transitionStatus(exp, 'running', fx.now, 'owner');
  if ('ok' in running && running.ok === false) throw new Error(running.message);
  exp = running as typeof exp;

  // Invert latency: lower is better — use negative direction values as seconds
  const controlLatency = fx.referenceControl;
  const treatmentLatency = fx.referenceControl.map((v) => v - 1.2);

  let next = recordArmOutcomes(exp, {
    armId: 'arm-control',
    metricId: 'latency',
    values: controlLatency,
    costUsd: 1,
    now: fx.now,
    actor: 'owner',
  });
  if ('ok' in next && next.ok === false) throw new Error(next.message);
  exp = next as typeof exp;
  next = recordArmOutcomes(exp, {
    armId: 'arm-treat',
    metricId: 'latency',
    values: treatmentLatency,
    costUsd: 1,
    now: fx.now,
    actor: 'owner',
  });
  if ('ok' in next && next.ok === false) throw new Error(next.message);
  exp = next as typeof exp;

  const analysed = analyseExperiment(exp, fx.now, 'owner');
  if ('ok' in analysed && analysed.ok === false) throw new Error(analysed.message);
  exp = attachAdvisor(analysed as typeof exp, fx.now, false);
  const decided = recordDecision(exp, {
    decision: exp.results?.conclusive ? 'adopt' : 'inconclusive_hold',
    note: 'Decision under stated assumptions',
    followUp: 'Monitor verified rate',
    now: fx.now,
    actor: 'owner',
  });
  if ('ok' in decided && decided.ok === false) throw new Error(decided.message);
  return decided as typeof exp;
}
