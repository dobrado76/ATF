import type { MetricPoint, ModelContract, ParameterValue } from '../types.js';

export type EngineResult = {
  metrics: MetricPoint[];
  series: Array<{ label: string; value: number }>;
  diagnostics: string[];
  errors: string[];
};

function num(params: Map<string, number | boolean>, id: string): number {
  const v = params.get(id);
  return typeof v === 'number' ? v : Number(v ?? 0);
}

function mapParams(values: ParameterValue[]): Map<string, number | boolean> {
  return new Map(values.map((p) => [p.parameterId, p.value]));
}

function metric(id: string, label: string, unit: string, value: number): MetricPoint {
  return {
    id,
    label,
    unit,
    value: Math.round(value * 1000) / 1000,
    origin: 'computational',
  };
}

/** Generic financial cash projection. */
export function runFinancialProjection(values: ParameterValue[]): EngineResult {
  const p = mapParams(values);
  const start = num(p, 'starting_cash');
  const rev = num(p, 'monthly_revenue');
  const cost = num(p, 'monthly_cost');
  const growth = num(p, 'growth_pct');
  const months = Math.max(1, Math.min(60, Math.round(num(p, 'months'))));
  const failCash = num(p, 'fail_below_cash');

  const errors: string[] = [];
  if (months < 1) errors.push('months must be ≥ 1');
  if (rev < 0 || cost < 0) errors.push('revenue and cost must be ≥ 0');

  const series: Array<{ label: string; value: number }> = [];
  let cash = start;
  let revenue = rev;
  let firstFailMonth: number | null = null;
  for (let m = 1; m <= months; m++) {
    cash += revenue - cost;
    series.push({ label: `M${m}`, value: Math.round(cash * 100) / 100 });
    if (firstFailMonth === null && cash < failCash) firstFailMonth = m;
    revenue *= 1 + growth / 100;
  }
  const end = series[series.length - 1]?.value ?? start;
  return {
    metrics: [
      metric('ending_cash', 'Ending cash', 'USD', end),
      metric('min_cash', 'Minimum cash', 'USD', Math.min(...series.map((s) => s.value), start)),
      metric('fail_month', 'First fail month (0=none)', 'month', firstFailMonth ?? 0),
      metric('total_net', 'Cumulative net', 'USD', end - start),
    ],
    series,
    diagnostics: [`Deterministic projection over ${months} months at ${growth}% growth.`],
    errors,
  };
}

/** Meridian-style production capacity vs demand. */
export function runProductionCapacity(values: ParameterValue[]): EngineResult {
  const p = mapParams(values);
  const capacity = num(p, 'weekly_capacity');
  const demand = num(p, 'weekly_demand');
  const otFactor = num(p, 'overtime_factor');
  const margin = num(p, 'unit_margin');
  const disrupt = num(p, 'supplier_disruption_pct');

  const errors: string[] = [];
  if (capacity <= 0) errors.push('weekly_capacity must be > 0');
  if (otFactor < 1) errors.push('overtime_factor must be ≥ 1');
  if (disrupt < 0 || disrupt > 100) errors.push('supplier_disruption_pct must be 0–100');

  const effectiveCap = capacity * (1 - disrupt / 100);
  const baseShip = Math.min(effectiveCap, demand);
  const otShip = Math.min(Math.floor(effectiveCap * otFactor), demand);
  const backlogBase = Math.max(0, demand - baseShip);
  const backlogOt = Math.max(0, demand - otShip);

  return {
    metrics: [
      metric('effective_capacity', 'Effective capacity', 'units', effectiveCap),
      metric('shipped_base', 'Shipped (base)', 'units', baseShip),
      metric('shipped_overtime', 'Shipped (overtime)', 'units', otShip),
      metric('backlog_base', 'Backlog (base)', 'units', backlogBase),
      metric('backlog_overtime', 'Backlog (overtime)', 'units', backlogOt),
      metric('contribution_base', 'Contribution (base)', 'USD', baseShip * margin),
      metric('contribution_overtime', 'Contribution (overtime)', 'USD', otShip * margin),
      metric('service_level_ot', 'Service level with OT', 'ratio', demand > 0 ? otShip / demand : 1),
    ],
    series: [
      { label: 'base', value: baseShip },
      { label: 'overtime', value: otShip },
      { label: 'demand', value: demand },
    ],
    diagnostics: [
      disrupt > 0
        ? `Supplier disruption reduces capacity by ${disrupt}%.`
        : 'No supplier disruption applied.',
    ],
    errors,
  };
}

/** Emberforge game budget / release planning. */
export function runGameBudgetRelease(values: ParameterValue[]): EngineResult {
  const p = mapParams(values);
  const budget = num(p, 'dev_budget');
  const monthlyBurn = num(p, 'monthly_burn');
  const monthsToContent = num(p, 'months_to_content_complete');
  const polishMonths = num(p, 'polish_months');
  const marketing = num(p, 'marketing_spend');
  const expectedRev = num(p, 'expected_launch_revenue');
  const contingencyPct = num(p, 'contingency_pct');

  const errors: string[] = [];
  if (monthlyBurn <= 0) errors.push('monthly_burn must be > 0');

  const scheduleMonths = monthsToContent + polishMonths;
  const burnCost = monthlyBurn * scheduleMonths;
  const contingency = burnCost * (contingencyPct / 100);
  const totalCost = burnCost + marketing + contingency;
  const runwayMonths = monthlyBurn > 0 ? budget / monthlyBurn : 0;
  const shortfall = Math.max(0, totalCost - budget);
  const surplus = Math.max(0, budget - totalCost);
  const launchRoi = totalCost > 0 ? (expectedRev - totalCost) / totalCost : 0;
  const failMonth = runwayMonths < scheduleMonths ? Math.ceil(runwayMonths) : 0;

  return {
    metrics: [
      metric('schedule_months', 'Schedule months', 'month', scheduleMonths),
      metric('total_cost', 'Total cost', 'USD', totalCost),
      metric('runway_months', 'Budget runway', 'month', runwayMonths),
      metric('shortfall', 'Funding shortfall', 'USD', shortfall),
      metric('surplus', 'Budget surplus', 'USD', surplus),
      metric('launch_roi', 'Launch ROI', 'ratio', launchRoi),
      metric('fail_month', 'Runway fail month (0=ok)', 'month', failMonth),
    ],
    series: [
      { label: 'burn', value: burnCost },
      { label: 'marketing', value: marketing },
      { label: 'contingency', value: contingency },
      { label: 'budget', value: budget },
      { label: 'expected_rev', value: expectedRev },
    ],
    diagnostics: [
      shortfall > 0
        ? `Plan exceeds budget by ${Math.round(shortfall)} USD before revenue.`
        : 'Plan fits within stated development budget.',
    ],
    errors,
  };
}

/** Watershed funding allocation across programmes. */
export function runFundingAllocation(values: ParameterValue[]): EngineResult {
  const p = mapParams(values);
  const pool = num(p, 'funding_pool');
  const monitoring = num(p, 'alloc_monitoring');
  const restoration = num(p, 'alloc_restoration');
  const community = num(p, 'alloc_community');
  const reservePct = num(p, 'reserve_pct');
  const impactPerMon = num(p, 'impact_per_monitoring_k');
  const impactPerRest = num(p, 'impact_per_restoration_k');
  const impactPerCom = num(p, 'impact_per_community_k');

  const allocated = monitoring + restoration + community;
  const reserve = pool * (reservePct / 100);
  const errors: string[] = [];
  if (allocated + reserve > pool + 1e-6) {
    errors.push('Allocations + reserve exceed funding pool');
  }

  const impact =
    (monitoring / 1000) * impactPerMon +
    (restoration / 1000) * impactPerRest +
    (community / 1000) * impactPerCom;
  const unallocated = pool - allocated - reserve;
  const coverageRatio = pool > 0 ? allocated / pool : 0;

  return {
    metrics: [
      metric('allocated', 'Allocated', 'USD', allocated),
      metric('reserve', 'Reserve', 'USD', reserve),
      metric('unallocated', 'Unallocated', 'USD', unallocated),
      metric('estimated_impact', 'Estimated impact index', 'index', impact),
      metric('coverage_ratio', 'Allocation coverage', 'ratio', coverageRatio),
      metric('over_budget', 'Over budget flag', 'flag', allocated + reserve > pool ? 1 : 0),
    ],
    series: [
      { label: 'monitoring', value: monitoring },
      { label: 'restoration', value: restoration },
      { label: 'community', value: community },
      { label: 'reserve', value: reserve },
    ],
    diagnostics: [
      'Impact index is a linear scoring model from declared coefficients — not measured field outcomes.',
    ],
    errors,
  };
}

/** Synthetic property + retirement cash model. */
export function runRetirementProperty(values: ParameterValue[]): EngineResult {
  const p = mapParams(values);
  const nestEgg = num(p, 'nest_egg');
  const propertyEquity = num(p, 'property_equity');
  const annualSpend = num(p, 'annual_spend');
  const growth = num(p, 'portfolio_growth_pct');
  const rentNet = num(p, 'net_rental_income');
  const years = Math.max(1, Math.min(40, Math.round(num(p, 'years'))));
  const sellYear = Math.round(num(p, 'sell_property_year'));
  const propertyGrowth = num(p, 'property_growth_pct');

  const errors: string[] = [];
  if (annualSpend < 0) errors.push('annual_spend must be ≥ 0');

  let portfolio = nestEgg;
  let property = propertyEquity;
  let depletedYear = 0;
  const series: Array<{ label: string; value: number }> = [];
  for (let y = 1; y <= years; y++) {
    portfolio = portfolio * (1 + growth / 100) + rentNet - annualSpend;
    property *= 1 + propertyGrowth / 100;
    if (sellYear > 0 && y === sellYear) {
      portfolio += property;
      property = 0;
    }
    const total = portfolio + property;
    series.push({ label: `Y${y}`, value: Math.round(total * 100) / 100 });
    if (depletedYear === 0 && total < 0) depletedYear = y;
  }
  const end = series[series.length - 1]?.value ?? nestEgg + propertyEquity;

  return {
    metrics: [
      metric('ending_wealth', 'Ending wealth', 'USD', end),
      metric('depleted_year', 'Depletion year (0=none)', 'year', depletedYear),
      metric('min_wealth', 'Minimum wealth', 'USD', Math.min(...series.map((s) => s.value))),
      metric('years_survived', 'Years with non-negative wealth', 'year', depletedYear === 0 ? years : depletedYear - 1),
    ],
    series,
    diagnostics: [
      'Synthetic assumptions only — not personal financial advice.',
      sellYear > 0 ? `Property equity rolled into portfolio in year ${sellYear}.` : 'Property held for the horizon.',
    ],
    errors,
  };
}

export type EngineFn = (values: ParameterValue[]) => EngineResult;

export const ENGINE_BY_MODEL_ID: Record<string, EngineFn> = {
  'financial-projection': runFinancialProjection,
  'production-capacity': runProductionCapacity,
  'game-budget-release': runGameBudgetRelease,
  'funding-allocation': runFundingAllocation,
  'retirement-property': runRetirementProperty,
};

export function engineFor(contract: ModelContract): EngineFn | undefined {
  return ENGINE_BY_MODEL_ID[contract.id];
}
