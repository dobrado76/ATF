import { planningAmount } from './quantity.js';
import type { CostActual, ForecastInsight, ResourceDemand, ResourceDiagnostic } from './types.js';

/** Compare estimates vs actuals without double-counting delegated children. */
export function reconcileCosts(
  demands: ResourceDemand[],
  actuals: CostActual[],
  now: string,
): { insights: ForecastInsight[]; diagnostics: ResourceDiagnostic[] } {
  const insights: ForecastInsight[] = [];
  const diagnostics: ResourceDiagnostic[] = [];
  const primary = actuals.filter((item) => !item.countedInParentId);

  for (const demand of demands) {
    const related = primary.filter((item) => item.demandId === demand.id);
    const costReq = demand.requirements.find((item) => item.kind === 'ai_inference_budget' || item.kind === 'financial_budget');
    const estimated = costReq?.estimated;
    if (!related.length) {
      if (estimated && (estimated.provenance === 'unknown' || estimated.provenance === 'missing')) {
        insights.push({
          demandId: demand.id,
          estimated,
          varianceNote: 'No actuals yet; estimate remains unknown/missing — do not treat as $0 spent.',
          improveEstimateHint: 'Record observed MIR/Work Engine costs after first verified run.',
        });
      }
      continue;
    }

    const summed = related.reduce((sum, item) => sum + (item.actual.value ?? 0), 0);
    const estAmount = estimated ? planningAmount(estimated) : undefined;
    const actualQty = {
      unit: related[0]!.actual.unit,
      value: Number(summed.toFixed(6)),
      provenance: 'observed' as const,
      note: `${related.length} actual row(s); delegated children excluded when countedInParentId set.`,
    };

    let varianceNote = 'Actuals recorded.';
    if (estAmount == null) {
      varianceNote = `Observed $${summed.toFixed(4)} with no usable prior estimate (${estimated?.provenance ?? 'none'}).`;
    } else {
      const delta = summed - estAmount;
      varianceNote = `Actual $${summed.toFixed(4)} vs estimate $${estAmount.toFixed(4)} (Δ ${delta >= 0 ? '+' : ''}${delta.toFixed(4)}).`;
      if (estAmount > 0 && Math.abs(delta) / estAmount > 0.5) {
        diagnostics.push({
          id: `diag_var_${demand.id}`,
          severity: 'warning',
          title: `Large cost variance on ${demand.title}`,
          detail: varianceNote,
          actionable: 'Update future demand ranges from verified history; do not retry blindly.',
          relatedDemandIds: [demand.id],
          at: now,
        });
      }
    }

    insights.push({
      demandId: demand.id,
      estimated: estimated ?? actualQty,
      actual: actualQty,
      varianceNote,
      improveEstimateHint: estAmount == null
        ? 'Seed ranges from first observed run before planning concurrent work.'
        : 'Blend last N observed runs into estimate bands.',
    });
  }

  const orphans = primary.filter((item) => !demands.some((d) => d.id === item.demandId));
  if (orphans.length) {
    diagnostics.push({
      id: 'diag_orphan_actuals',
      severity: 'info',
      title: 'Actuals without open demand',
      detail: `${orphans.length} cost row(s) reference closed or unknown demands.`,
      actionable: 'Keep actuals for forecasting; no uncontrolled retry.',
      at: now,
    });
  }

  return { insights, diagnostics };
}

export function recordActualWithoutDoubleCount(input: {
  id: string;
  demandId: string;
  workSpecId?: string;
  amount: number;
  unit: CostActual['actual']['unit'];
  category: CostActual['category'];
  parentDemandId?: string;
  now: string;
  estimated?: CostActual['estimated'];
}): CostActual {
  return {
    id: input.id,
    demandId: input.demandId,
    ...(input.workSpecId ? { workSpecId: input.workSpecId } : {}),
    kind: input.category === 'local' ? 'local_cpu' : 'ai_inference_budget',
    ...(input.estimated ? { estimated: input.estimated } : {}),
    actual: {
      unit: input.unit,
      value: input.amount,
      provenance: 'observed',
    },
    category: input.category,
    at: input.now,
    ...(input.parentDemandId ? { countedInParentId: input.parentDemandId } : {}),
  };
}
