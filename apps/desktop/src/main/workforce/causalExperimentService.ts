import { generateEntityId } from '@mmg/schemas';
import {
  analyseExperiment,
  attachAdvisor,
  createExperiment,
  formatCausalBrief,
  modelComparisonMeasures,
  productImprovementMeasures,
  readCausalStore,
  recordArmOutcomes,
  recordDecision,
  runHappyPathExperiment,
  transitionStatus,
  upsertExperiment,
  writeCausalStore,
  type CausalExperiment,
  type CausalExperimentStore,
  type ExperimentDecision,
  type ExperimentMethod,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: 'CEXP' | 'CARM'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function save(root: string, store: CausalExperimentStore): void {
  writeCausalStore(root, store);
}

export const causalExperimentService = {
  list(): Result<{ store: CausalExperimentStore; brief: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readCausalStore(root);
    return {
      ok: true,
      store,
      brief: formatCausalBrief(store),
      message: `${store.experiments.length} experiment(s).`,
    };
  },

  create(input: {
    title: string;
    hypothesis: string;
    intervention: string;
    targetPopulation?: string;
    method?: ExperimentMethod;
    kind?: 'product' | 'model' | 'custom';
    budgetUsd?: number;
    plannedSampleSize?: number;
  }): Result<{ experiment: CausalExperiment; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readCausalStore(root, now);
    const kind = input.kind ?? 'custom';
    const measures = kind === 'product'
      ? productImprovementMeasures()
      : kind === 'model'
        ? modelComparisonMeasures()
        : [
          { id: 'primary', name: 'Primary outcome', unit: 'score', direction: 'higher_better' as const, primary: true, minimumMeaningfulEffect: 0.1 },
        ];
    const experiment = createExperiment({
      id: newId('CEXP'),
      now,
      actor: 'library-owner',
      title: input.title,
      hypothesis: input.hypothesis,
      intervention: input.intervention,
      targetPopulation: input.targetPopulation ?? 'Selected task category',
      method: input.method ?? (kind === 'model' ? 'controlled_benchmark' : 'ab_test'),
      baselineDescription: 'Current practice / configuration',
      controlDescription: 'Control / baseline arm',
      treatmentDescription: 'Treatment / intervention arm',
      outcomeMeasures: measures,
      plannedSampleSize: input.plannedSampleSize ?? 24,
      budgetUsd: input.budgetUsd ?? 5,
      evaluationMethodNote: kind === 'model'
        ? 'Equivalent inputs, identical tools/permissions where feasible, actual provider costs, verified outcomes.'
        : 'Success metrics locked before results; observational ≠ causal proof.',
      arms: [
        { id: newId('CARM'), role: 'control', label: 'Control', configuration: { arm: 'control' } },
        { id: newId('CARM'), role: 'treatment', label: 'Treatment', configuration: { arm: 'treatment' } },
      ],
      randomisationSeed: `seed-${Date.now().toString(36)}`,
      links: {},
    });
    store = upsertExperiment(store, experiment, now);
    save(root, store);
    return { ok: true, experiment, message: 'Experiment drafted — lock/approve before running. Separate from ordinary tasks.' };
  },

  transition(input: {
    experimentId: string;
    status: CausalExperiment['status'];
    note?: string;
  }): Result<{ experiment: CausalExperiment; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readCausalStore(root, now);
    const current = store.experiments.find((item) => item.id === input.experimentId);
    if (!current) return { ok: false, message: 'Experiment not found.' };
    const next = transitionStatus(current, input.status, now, 'library-owner', input.note);
    if ('ok' in next && next.ok === false) return next;
    const experiment = next as CausalExperiment;
    store = upsertExperiment(store, experiment, now);
    save(root, store);
    return { ok: true, experiment, message: `Experiment ${experiment.status}.` };
  },

  recordOutcomes(input: {
    experimentId: string;
    armId: string;
    metricId: string;
    values: number[];
    costUsd?: number;
  }): Result<{ experiment: CausalExperiment; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readCausalStore(root, now);
    const current = store.experiments.find((item) => item.id === input.experimentId);
    if (!current) return { ok: false, message: 'Experiment not found.' };
    const next = recordArmOutcomes(current, {
      armId: input.armId,
      metricId: input.metricId,
      values: input.values,
      costUsd: input.costUsd,
      now,
      actor: 'library-owner',
    });
    if ('ok' in next && next.ok === false) return next;
    const experiment = next as CausalExperiment;
    store = upsertExperiment(store, experiment, now);
    save(root, store);
    return { ok: true, experiment, message: `Recorded ${input.values.length} outcome(s).` };
  },

  analyse(input: { experimentId: string }): Result<{ experiment: CausalExperiment; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readCausalStore(root, now);
    const current = store.experiments.find((item) => item.id === input.experimentId);
    if (!current) return { ok: false, message: 'Experiment not found.' };
    let next = analyseExperiment(current, now, 'library-owner');
    if ('ok' in next && next.ok === false) return next;
    let experiment = attachAdvisor(next as CausalExperiment, now, false);
    store = upsertExperiment(store, experiment, now);
    save(root, store);
    return {
      ok: true,
      experiment,
      message: `Analysis: ${experiment.results?.causalClaim ?? 'unknown'} (conclusive=${experiment.results?.conclusive ?? false}).`,
    };
  },

  decide(input: {
    experimentId: string;
    decision: ExperimentDecision;
    note: string;
    followUp?: string;
  }): Result<{ experiment: CausalExperiment; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readCausalStore(root, now);
    const current = store.experiments.find((item) => item.id === input.experimentId);
    if (!current) return { ok: false, message: 'Experiment not found.' };
    const next = recordDecision(current, {
      decision: input.decision,
      note: input.note,
      followUp: input.followUp,
      now,
      actor: 'library-owner',
    });
    if ('ok' in next && next.ok === false) return next;
    const experiment = next as CausalExperiment;
    store = upsertExperiment(store, experiment, now);
    save(root, store);
    return { ok: true, experiment, message: `Decision recorded: ${experiment.decision}.` };
  },

  runFixtureDemo(): Result<{ experiment: CausalExperiment; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readCausalStore(root, now);
    const experiment = { ...runHappyPathExperiment(), id: newId('CEXP'), updatedAt: now };
    store = upsertExperiment(store, experiment, now);
    save(root, store);
    return {
      ok: true,
      experiment,
      message: `Fixture experiment analysed: claim=${experiment.results?.causalClaim}. Observational ≠ causal proof.`,
    };
  },

  brief(): Result<{ context: string; message: string }> {
    const listed = this.list();
    if (!listed.ok) return listed;
    return { ok: true, context: listed.brief, message: listed.message };
  },
};
