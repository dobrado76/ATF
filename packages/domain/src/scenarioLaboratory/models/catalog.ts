import type { ModelContract, ParameterValue } from '../types.js';

export const MODEL_CATALOG: readonly ModelContract[] = [
  {
    id: 'financial-projection',
    version: '1.0.0',
    title: 'Financial cash projection',
    category: 'financial',
    description: 'Monthly revenue/cost projection with growth and cash failure threshold.',
    executionKind: 'deterministic',
    demoOrg: 'generic',
    costNote: 'O(months) arithmetic',
    validationRules: ['months 1–60', 'non-negative revenue/cost'],
    parameters: [
      { id: 'starting_cash', label: 'Starting cash', unit: 'USD', type: 'number', defaultValue: 100000, minimum: 0 },
      { id: 'monthly_revenue', label: 'Monthly revenue', unit: 'USD', type: 'number', defaultValue: 25000, minimum: 0 },
      { id: 'monthly_cost', label: 'Monthly cost', unit: 'USD', type: 'number', defaultValue: 18000, minimum: 0 },
      { id: 'growth_pct', label: 'Revenue growth', unit: '%/month', type: 'number', defaultValue: 2, minimum: -50, maximum: 50 },
      { id: 'months', label: 'Horizon', unit: 'month', type: 'integer', defaultValue: 12, minimum: 1, maximum: 60 },
      { id: 'fail_below_cash', label: 'Fail below cash', unit: 'USD', type: 'number', defaultValue: 0 },
    ],
    outputs: [
      { id: 'ending_cash', label: 'Ending cash', unit: 'USD', higherIsBetter: true },
      { id: 'min_cash', label: 'Minimum cash', unit: 'USD', higherIsBetter: true },
      { id: 'fail_month', label: 'First fail month', unit: 'month', higherIsBetter: false },
      { id: 'total_net', label: 'Cumulative net', unit: 'USD', higherIsBetter: true },
    ],
  },
  {
    id: 'production-capacity',
    version: '1.0.0',
    title: 'Production capacity & disruption',
    category: 'production',
    description: 'Weekly capacity vs demand with overtime and supplier disruption.',
    executionKind: 'deterministic',
    demoOrg: 'meridian',
    costNote: 'O(1)',
    validationRules: ['capacity > 0', 'overtime_factor ≥ 1', 'disruption 0–100'],
    parameters: [
      { id: 'weekly_capacity', label: 'Weekly capacity', unit: 'units', type: 'number', defaultValue: 400, minimum: 1 },
      { id: 'weekly_demand', label: 'Weekly demand', unit: 'units', type: 'number', defaultValue: 520, minimum: 0 },
      { id: 'overtime_factor', label: 'Overtime factor', unit: 'ratio', type: 'number', defaultValue: 1.25, minimum: 1, maximum: 3 },
      { id: 'unit_margin', label: 'Unit margin', unit: 'USD', type: 'number', defaultValue: 85, minimum: 0 },
      { id: 'supplier_disruption_pct', label: 'Supplier disruption', unit: '%', type: 'number', defaultValue: 0, minimum: 0, maximum: 100 },
    ],
    outputs: [
      { id: 'contribution_overtime', label: 'Contribution (OT)', unit: 'USD', higherIsBetter: true },
      { id: 'service_level_ot', label: 'Service level (OT)', unit: 'ratio', higherIsBetter: true },
      { id: 'backlog_overtime', label: 'Backlog (OT)', unit: 'units', higherIsBetter: false },
    ],
  },
  {
    id: 'game-budget-release',
    version: '1.0.0',
    title: 'Game budget & release plan',
    category: 'financial',
    description: 'Development burn, polish, marketing and runway vs launch revenue.',
    executionKind: 'deterministic',
    demoOrg: 'emberforge',
    costNote: 'O(1)',
    validationRules: ['monthly_burn > 0'],
    parameters: [
      { id: 'dev_budget', label: 'Dev budget', unit: 'USD', type: 'number', defaultValue: 2_400_000, minimum: 0 },
      { id: 'monthly_burn', label: 'Monthly burn', unit: 'USD', type: 'number', defaultValue: 180_000, minimum: 1 },
      { id: 'months_to_content_complete', label: 'Months to content complete', unit: 'month', type: 'number', defaultValue: 10, minimum: 0 },
      { id: 'polish_months', label: 'Polish months', unit: 'month', type: 'number', defaultValue: 3, minimum: 0 },
      { id: 'marketing_spend', label: 'Marketing spend', unit: 'USD', type: 'number', defaultValue: 350_000, minimum: 0 },
      { id: 'expected_launch_revenue', label: 'Expected launch revenue', unit: 'USD', type: 'number', defaultValue: 3_200_000, minimum: 0 },
      { id: 'contingency_pct', label: 'Contingency', unit: '%', type: 'number', defaultValue: 10, minimum: 0, maximum: 50 },
    ],
    outputs: [
      { id: 'launch_roi', label: 'Launch ROI', unit: 'ratio', higherIsBetter: true },
      { id: 'shortfall', label: 'Funding shortfall', unit: 'USD', higherIsBetter: false },
      { id: 'runway_months', label: 'Budget runway', unit: 'month', higherIsBetter: true },
      { id: 'fail_month', label: 'Runway fail month', unit: 'month', higherIsBetter: false },
    ],
  },
  {
    id: 'funding-allocation',
    version: '1.0.0',
    title: 'Programme funding allocation',
    category: 'environmental',
    description: 'Allocate a funding pool across monitoring, restoration and community with a reserve.',
    executionKind: 'deterministic',
    demoOrg: 'watershed',
    costNote: 'O(1)',
    validationRules: ['allocations + reserve ≤ pool'],
    parameters: [
      { id: 'funding_pool', label: 'Funding pool', unit: 'USD', type: 'number', defaultValue: 500_000, minimum: 0 },
      { id: 'alloc_monitoring', label: 'Monitoring allocation', unit: 'USD', type: 'number', defaultValue: 150_000, minimum: 0 },
      { id: 'alloc_restoration', label: 'Restoration allocation', unit: 'USD', type: 'number', defaultValue: 200_000, minimum: 0 },
      { id: 'alloc_community', label: 'Community allocation', unit: 'USD', type: 'number', defaultValue: 80_000, minimum: 0 },
      { id: 'reserve_pct', label: 'Reserve', unit: '%', type: 'number', defaultValue: 10, minimum: 0, maximum: 40 },
      { id: 'impact_per_monitoring_k', label: 'Impact / $1k monitoring', unit: 'index', type: 'number', defaultValue: 1.2 },
      { id: 'impact_per_restoration_k', label: 'Impact / $1k restoration', unit: 'index', type: 'number', defaultValue: 1.8 },
      { id: 'impact_per_community_k', label: 'Impact / $1k community', unit: 'index', type: 'number', defaultValue: 0.9 },
    ],
    outputs: [
      { id: 'estimated_impact', label: 'Estimated impact index', unit: 'index', higherIsBetter: true },
      { id: 'unallocated', label: 'Unallocated', unit: 'USD', higherIsBetter: true },
      { id: 'over_budget', label: 'Over budget flag', unit: 'flag', higherIsBetter: false },
    ],
  },
  {
    id: 'retirement-property',
    version: '1.0.0',
    title: 'Property & retirement (synthetic)',
    category: 'financial',
    description: 'Synthetic nest-egg + property equity model. Not financial advice.',
    executionKind: 'deterministic',
    demoOrg: 'generic',
    costNote: 'O(years)',
    validationRules: ['years 1–40'],
    parameters: [
      { id: 'nest_egg', label: 'Portfolio nest egg', unit: 'USD', type: 'number', defaultValue: 800_000, minimum: 0 },
      { id: 'property_equity', label: 'Property equity', unit: 'USD', type: 'number', defaultValue: 450_000, minimum: 0 },
      { id: 'annual_spend', label: 'Annual spend', unit: 'USD', type: 'number', defaultValue: 55_000, minimum: 0 },
      { id: 'portfolio_growth_pct', label: 'Portfolio growth', unit: '%/year', type: 'number', defaultValue: 4, minimum: -20, maximum: 20 },
      { id: 'net_rental_income', label: 'Net rental income', unit: 'USD/year', type: 'number', defaultValue: 12_000 },
      { id: 'property_growth_pct', label: 'Property growth', unit: '%/year', type: 'number', defaultValue: 2, minimum: -10, maximum: 15 },
      { id: 'years', label: 'Horizon', unit: 'year', type: 'integer', defaultValue: 25, minimum: 1, maximum: 40 },
      { id: 'sell_property_year', label: 'Sell property in year (0=hold)', unit: 'year', type: 'integer', defaultValue: 0, minimum: 0, maximum: 40 },
    ],
    outputs: [
      { id: 'ending_wealth', label: 'Ending wealth', unit: 'USD', higherIsBetter: true },
      { id: 'depleted_year', label: 'Depletion year', unit: 'year', higherIsBetter: false },
      { id: 'years_survived', label: 'Years survived', unit: 'year', higherIsBetter: true },
    ],
  },
];

export function modelById(id: string): ModelContract | undefined {
  return MODEL_CATALOG.find((m) => m.id === id);
}

export function defaultParametersFor(model: ModelContract): ParameterValue[] {
  return model.parameters.map((def) => ({
    parameterId: def.id,
    value: def.defaultValue,
    provenance: 'user_assumption' as const,
    unit: def.unit,
  }));
}

export function primaryMetricId(model: ModelContract): string {
  return model.outputs[0]?.id ?? 'ending_cash';
}
