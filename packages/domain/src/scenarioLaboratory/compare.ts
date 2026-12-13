import { modelById, primaryMetricId } from './models/catalog.js';
import type { ScenarioComparison, ScenarioProject, ScenarioRunResult } from './types.js';

/**
 * Compare latest deterministic runs per variant.
 * No undocumented composite score — metrics stay explicit.
 */
export function compareScenarioVariants(
  project: ScenarioProject,
  options?: { primaryMetricId?: string; failMetricId?: string; failAbove?: number },
): ScenarioComparison {
  const model = modelById(project.modelId);
  const primary = options?.primaryMetricId ?? (model ? primaryMetricId(model) : 'ending_cash');
  const failMetric = options?.failMetricId ?? 'fail_month';

  const latestByVariant = new Map<string, ScenarioRunResult>();
  for (const run of project.runs) {
    if (run.kind !== 'deterministic') continue;
    if (!latestByVariant.has(run.variantId)) latestByVariant.set(run.variantId, run);
  }

  const rows = project.variants.map((variant) => {
    const run = latestByVariant.get(variant.id);
    const metrics = run?.metrics ?? [];
    const failedThresholds: string[] = [];
    const failVal = metrics.find((m) => m.id === failMetric)?.value;
    if (typeof failVal === 'number' && failVal > 0) {
      failedThresholds.push(`${failMetric}=${failVal} (strategy crosses failure threshold)`);
    }
    if (options?.failAbove !== undefined) {
      const primaryVal = metrics.find((m) => m.id === primary)?.value;
      if (typeof primaryVal === 'number' && primaryVal < options.failAbove) {
        failedThresholds.push(`${primary} below threshold ${options.failAbove}`);
      }
    }
    return {
      variantId: variant.id,
      label: variant.label,
      metrics,
      failedThresholds,
    };
  });

  const notes = [
    `Primary metric: ${primary} (explicit — no composite score).`,
    'Only latest deterministic runs per variant are compared.',
    'Interpretation of “best” remains a decision — not a mathematical ranking unless a single metric is chosen.',
  ];
  if (rows.every((r) => !r.metrics.length)) {
    notes.push('No deterministic runs yet — run each variant before comparing.');
  }

  return {
    projectId: project.id,
    primaryMetricId: primary,
    rows,
    notes,
    compositeScore: null,
  };
}

export function buildDecisionReportText(
  project: ScenarioProject,
  comparison: ScenarioComparison,
): {
  alternatives: string[];
  assumptions: string[];
  computedOutcomes: string[];
  uncertainty: string[];
  constraints: string[];
  tradeoffs: string[];
  recommendedDecision: string;
  requiredAuthority: string;
  modelRef: string;
  runIds: string[];
} {
  const runIds = project.runs.slice(0, 10).map((r) => r.id);
  const alternatives = comparison.rows.map((r) => {
    const primary = r.metrics.find((m) => m.id === comparison.primaryMetricId);
    return `${r.label}: ${comparison.primaryMetricId}=${primary?.value ?? 'n/a'}${r.failedThresholds.length ? ` [${r.failedThresholds.join('; ')}]` : ''}`;
  });
  const assumptions = project.variants.flatMap((v) =>
    v.parameters
      .filter((p) => p.provenance === 'user_assumption' || p.provenance === 'uncertain')
      .map((p) => `${v.label}.${p.parameterId}=${String(p.value)} (${p.provenance}${p.assumptionId ? ` #${p.assumptionId}` : ''})`),
  );
  const mc = project.runs.find((r) => r.kind === 'monte_carlo');
  const uncertainty = mc
    ? mc.diagnostics
    : ['No Monte Carlo run yet — uncertainty not quantified beyond declared assumptions.'];
  const sensitivity = project.runs.find((r) => r.kind === 'sensitivity');
  const tradeoffs = sensitivity?.sensitivity?.slice(0, 5).map(
    (s) => `${s.label}: swing ${s.swing} on primary when ± perturbed`,
  ) ?? ['No sensitivity run yet.'];

  const scored = comparison.rows
    .filter((r) => r.metrics.length && !r.failedThresholds.length)
    .map((r) => ({
      label: r.label,
      value: r.metrics.find((m) => m.id === comparison.primaryMetricId)?.value ?? Number.NEGATIVE_INFINITY,
    }))
    .sort((a, b) => b.value - a.value);

  const recommendedDecision = scored[0]
    ? `On ${comparison.primaryMetricId} alone (computational comparison, not organisational approval), “${scored[0].label}” is strongest among non-failing variants. Human authority still required.`
    : 'No non-failing variant with runs — do not recommend a strategy from empty results.';

  return {
    alternatives,
    assumptions: assumptions.slice(0, 40),
    computedOutcomes: alternatives,
    uncertainty,
    constraints: project.constraints,
    tradeoffs,
    recommendedDecision,
    requiredAuthority: 'human_principal',
    modelRef: `${project.modelId}@${project.modelVersion}`,
    runIds,
  };
}
