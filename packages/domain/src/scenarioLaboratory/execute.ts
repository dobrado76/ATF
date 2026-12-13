import { modelById, primaryMetricId } from './models/catalog.js';
import { engineFor } from './models/engines.js';
import { createRng, percentile, sampleDistribution } from './rng.js';
import {
  newScenarioLabId,
  type ModelContract,
  type ParameterValue,
  type ScenarioRunResult,
  type ScenarioVariant,
  type SimulationConfig,
} from './types.js';

function validateAgainstContract(
  model: ModelContract,
  params: ParameterValue[],
): string[] {
  const errors: string[] = [];
  const byId = new Map(params.map((p) => [p.parameterId, p]));
  for (const def of model.parameters) {
    const row = byId.get(def.id);
    if (!row) {
      errors.push(`Missing parameter: ${def.id}`);
      continue;
    }
    if (typeof row.value === 'number') {
      if (def.minimum !== undefined && row.value < def.minimum) {
        errors.push(`${def.id} below minimum ${def.minimum}`);
      }
      if (def.maximum !== undefined && row.value > def.maximum) {
        errors.push(`${def.id} above maximum ${def.maximum}`);
      }
      if (row.unit && row.unit !== def.unit) {
        errors.push(`${def.id} unit mismatch: expected ${def.unit}, got ${row.unit}`);
      }
    }
  }
  return errors;
}

export function runDeterministic(input: {
  projectId: string;
  variant: ScenarioVariant;
  modelId: string;
  modelVersion?: string;
  seed?: number;
  now?: string;
}): { ok: true; run: ScenarioRunResult } | { ok: false; message: string } {
  const model = modelById(input.modelId);
  if (!model) return { ok: false, message: `Unknown model: ${input.modelId}` };
  if (input.modelVersion && input.modelVersion !== model.version) {
    return { ok: false, message: `Model version mismatch: need ${model.version}` };
  }
  const engine = engineFor(model);
  if (!engine) return { ok: false, message: `No engine for model: ${model.id}` };

  const validation = validateAgainstContract(model, input.variant.parameters);
  const result = engine(input.variant.parameters);
  const errors = [...validation, ...result.errors];
  const now = input.now ?? new Date().toISOString();
  const run: ScenarioRunResult = {
    id: newScenarioLabId('SLR'),
    projectId: input.projectId,
    variantId: input.variant.id,
    modelId: model.id,
    modelVersion: model.version,
    kind: 'deterministic',
    seed: input.seed ?? 42,
    ranAt: now,
    inputs: input.variant.parameters,
    metrics: result.metrics,
    series: result.series,
    diagnostics: result.diagnostics,
    errors,
    reproducible: true,
  };
  if (errors.length) return { ok: false, message: errors.join('; ') };
  return { ok: true, run };
}

export function runParameterSweep(input: {
  projectId: string;
  variant: ScenarioVariant;
  modelId: string;
  parameterId: string;
  values: number[];
  seed?: number;
  now?: string;
}): { ok: true; run: ScenarioRunResult } | { ok: false; message: string } {
  const model = modelById(input.modelId);
  if (!model) return { ok: false, message: `Unknown model: ${input.modelId}` };
  const engine = engineFor(model);
  if (!engine) return { ok: false, message: `No engine for model: ${model.id}` };
  const def = model.parameters.find((p) => p.id === input.parameterId);
  if (!def) return { ok: false, message: `Unknown parameter: ${input.parameterId}` };
  if (!input.values.length) return { ok: false, message: 'Sweep requires values.' };

  const sweep = [];
  const diagnostics: string[] = [];
  for (const value of input.values) {
    const params = input.variant.parameters.map((p) =>
      p.parameterId === input.parameterId ? { ...p, value } : p,
    );
    const validation = validateAgainstContract(model, params);
    if (validation.length) {
      return { ok: false, message: validation.join('; ') };
    }
    const result = engine(params);
    if (result.errors.length) return { ok: false, message: result.errors.join('; ') };
    sweep.push({ parameterValue: value, metrics: result.metrics });
  }
  diagnostics.push(`Sweep of ${input.parameterId} over ${input.values.length} points.`);

  const mid = sweep[Math.floor(sweep.length / 2)]!;
  const now = input.now ?? new Date().toISOString();
  return {
    ok: true,
    run: {
      id: newScenarioLabId('SLR'),
      projectId: input.projectId,
      variantId: input.variant.id,
      modelId: model.id,
      modelVersion: model.version,
      kind: 'sweep',
      seed: input.seed ?? 42,
      ranAt: now,
      inputs: input.variant.parameters,
      metrics: mid.metrics,
      series: sweep.map((row) => ({
        label: String(row.parameterValue),
        value: row.metrics.find((m) => m.id === primaryMetricId(model))?.value ?? 0,
      })),
      sweep,
      diagnostics,
      errors: [],
      reproducible: true,
    },
  };
}

export function runMonteCarlo(input: {
  projectId: string;
  variant: ScenarioVariant;
  modelId: string;
  config: SimulationConfig;
  now?: string;
}): { ok: true; run: ScenarioRunResult } | { ok: false; message: string } {
  const model = modelById(input.modelId);
  if (!model) return { ok: false, message: `Unknown model: ${input.modelId}` };
  const engine = engineFor(model);
  if (!engine) return { ok: false, message: `No engine for model: ${model.id}` };

  const stochastic = input.variant.parameters.filter(
    (p) => p.distribution && p.distribution.kind !== 'fixed',
  );
  if (!stochastic.length) {
    return {
      ok: false,
      message:
        'Monte Carlo refused: declare distributions on uncertain parameters (uniform/normal/triangular). Fixed-only inputs are deterministic — use submitScenarioRun.',
    };
  }

  const samples = Math.min(
    input.config.maxSamples,
    Math.max(10, input.config.monteCarloSamples ?? 200),
  );
  const rng = createRng(input.config.seed);
  const buckets = new Map<string, number[]>();

  for (let i = 0; i < samples; i++) {
    const params = input.variant.parameters.map((p) => {
      if (!p.distribution || p.distribution.kind === 'fixed' || typeof p.value !== 'number') return p;
      return { ...p, value: sampleDistribution(p.distribution, rng) };
    });
    const validation = validateAgainstContract(model, params);
    if (validation.length) continue;
    const result = engine(params);
    if (result.errors.length) continue;
    for (const m of result.metrics) {
      const arr = buckets.get(m.id) ?? [];
      arr.push(m.value);
      buckets.set(m.id, arr);
    }
  }

  const monteCarlo = [...buckets.entries()].map(([metricId, values]) => {
    const sorted = [...values].sort((a, b) => a - b);
    const mean = values.reduce((a, b) => a + b, 0) / (values.length || 1);
    const variance =
      values.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, values.length - 1);
    return {
      metricId,
      mean: Math.round(mean * 1000) / 1000,
      stdev: Math.round(Math.sqrt(variance) * 1000) / 1000,
      p05: percentile(sorted, 5),
      p50: percentile(sorted, 50),
      p95: percentile(sorted, 95),
      samples: values.length,
    };
  });

  if (!monteCarlo.length) {
    return { ok: false, message: 'Monte Carlo produced no valid samples.' };
  }

  const primary = primaryMetricId(model);
  const summary = monteCarlo.find((m) => m.metricId === primary) ?? monteCarlo[0]!;
  const now = input.now ?? new Date().toISOString();

  return {
    ok: true,
    run: {
      id: newScenarioLabId('SLR'),
      projectId: input.projectId,
      variantId: input.variant.id,
      modelId: model.id,
      modelVersion: model.version,
      kind: 'monte_carlo',
      seed: input.config.seed,
      ranAt: now,
      inputs: input.variant.parameters,
      metrics: [
        {
          id: `${summary.metricId}_mean`,
          label: `${summary.metricId} mean`,
          unit: model.outputs.find((o) => o.id === summary.metricId)?.unit ?? '',
          value: summary.mean,
          origin: 'computational',
        },
        {
          id: `${summary.metricId}_p05`,
          label: `${summary.metricId} p05`,
          unit: model.outputs.find((o) => o.id === summary.metricId)?.unit ?? '',
          value: summary.p05,
          origin: 'computational',
        },
        {
          id: `${summary.metricId}_p95`,
          label: `${summary.metricId} p95`,
          unit: model.outputs.find((o) => o.id === summary.metricId)?.unit ?? '',
          value: summary.p95,
          origin: 'computational',
        },
      ],
      monteCarlo,
      diagnostics: [
        `Monte Carlo n=${samples}, seed=${input.config.seed}.`,
        `Stochastic parameters: ${stochastic.map((s) => s.parameterId).join(', ')}.`,
        'Intervals reflect declared distributions — not calibrated probabilities unless distributions are.',
      ],
      errors: [],
      reproducible: true,
    },
  };
}

export function runSensitivity(input: {
  projectId: string;
  variant: ScenarioVariant;
  modelId: string;
  pct?: number;
  seed?: number;
  now?: string;
}): { ok: true; run: ScenarioRunResult } | { ok: false; message: string } {
  const model = modelById(input.modelId);
  if (!model) return { ok: false, message: `Unknown model: ${input.modelId}` };
  const engine = engineFor(model);
  if (!engine) return { ok: false, message: `No engine for model: ${model.id}` };
  const pct = input.pct ?? 20;
  const primary = primaryMetricId(model);
  const baseline = engine(input.variant.parameters);
  if (baseline.errors.length) return { ok: false, message: baseline.errors.join('; ') };
  const baseMetric = baseline.metrics.find((m) => m.id === primary)?.value ?? 0;

  const sensitivity = [];
  for (const def of model.parameters) {
    if (def.type === 'boolean') continue;
    const current = input.variant.parameters.find((p) => p.parameterId === def.id);
    if (!current || typeof current.value !== 'number') continue;
    const low = current.value * (1 - pct / 100);
    const high = current.value * (1 + pct / 100);
    const lowParams = input.variant.parameters.map((p) =>
      p.parameterId === def.id ? { ...p, value: low } : p,
    );
    const highParams = input.variant.parameters.map((p) =>
      p.parameterId === def.id ? { ...p, value: high } : p,
    );
    const lowRun = engine(lowParams);
    const highRun = engine(highParams);
    if (lowRun.errors.length || highRun.errors.length) continue;
    const lowMetric = lowRun.metrics.find((m) => m.id === primary)?.value ?? 0;
    const highMetric = highRun.metrics.find((m) => m.id === primary)?.value ?? 0;
    sensitivity.push({
      parameterId: def.id,
      label: def.label,
      lowValue: Math.round(low * 1000) / 1000,
      highValue: Math.round(high * 1000) / 1000,
      lowMetric,
      highMetric,
      swing: Math.round(Math.abs(highMetric - lowMetric) * 1000) / 1000,
    });
  }
  sensitivity.sort((a, b) => b.swing - a.swing);

  const now = input.now ?? new Date().toISOString();
  return {
    ok: true,
    run: {
      id: newScenarioLabId('SLR'),
      projectId: input.projectId,
      variantId: input.variant.id,
      modelId: model.id,
      modelVersion: model.version,
      kind: 'sensitivity',
      seed: input.seed ?? 42,
      ranAt: now,
      inputs: input.variant.parameters,
      metrics: baseline.metrics,
      series: sensitivity.map((s) => ({ label: s.parameterId, value: s.swing })),
      sensitivity,
      diagnostics: [
        `One-at-a-time ±${pct}% sensitivity on ${primary}.`,
        'Local sensitivity — not causal identification or interaction analysis.',
        `Baseline ${primary}=${baseMetric}.`,
      ],
      errors: [],
      reproducible: true,
    },
  };
}
