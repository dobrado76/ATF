import type { AutonomyCampaign, CampaignComparison, CampaignReport } from './types.js';

/**
 * Longitudinal comparison. Do not claim improvement when campaigns differ too substantially.
 * Preserve historical configurations and evaluation definitions via config hashes.
 */
export function compareCampaigns(input: {
  id: string;
  campaigns: AutonomyCampaign[];
  reports: CampaignReport[];
  now: string;
}): CampaignComparison {
  if (input.campaigns.length < 2) {
    return {
      id: input.id,
      campaignIds: input.campaigns.map((c) => c.id),
      comparable: false,
      incomparabilityReason: 'Need at least two campaigns.',
      trends: [],
      preservedConfigHashes: input.campaigns.map(configHash),
      createdAt: input.now,
    };
  }

  const modes = new Set(input.campaigns.map((c) => c.mode));
  const objectives = new Set(input.campaigns.map((c) => c.spec.strategicObjective.trim().toLowerCase()));
  if (modes.size > 1 || objectives.size > 1) {
    return {
      id: input.id,
      campaignIds: input.campaigns.map((c) => c.id),
      comparable: false,
      incomparabilityReason: 'Campaigns differ in mode or strategic objective — comparison not meaningful.',
      trends: [{ metric: 'overall', direction: 'incomparable', note: 'Heterogeneous campaign definitions' }],
      preservedConfigHashes: input.campaigns.map(configHash),
      createdAt: input.now,
    };
  }

  const reports = input.campaigns
    .map((c) => input.reports.find((r) => r.campaignId === c.id))
    .filter(Boolean) as CampaignReport[];
  if (reports.length < 2) {
    return {
      id: input.id,
      campaignIds: input.campaigns.map((c) => c.id),
      comparable: false,
      incomparabilityReason: 'Missing reports for comparison.',
      trends: [],
      preservedConfigHashes: input.campaigns.map(configHash),
      createdAt: input.now,
    };
  }

  const first = reports[0]!;
  const last = reports[reports.length - 1]!;
  const avg = (r: CampaignReport) => {
    if (!r.dimensionScores.length) return 0;
    return r.dimensionScores.reduce((s, d) => s + d.score, 0) / r.dimensionScores.length;
  };
  const a = avg(first);
  const b = avg(last);
  const direction = b > a + 3 ? 'improved' : b < a - 3 ? 'worsened' : 'stable';

  return {
    id: input.id,
    campaignIds: input.campaigns.map((c) => c.id),
    comparable: true,
    trends: [
      { metric: 'mean_dimension_score', direction, note: `${a.toFixed(1)} → ${b.toFixed(1)}` },
      {
        metric: 'cost_per_verified',
        direction: trendCost(first, last),
        note: `$${costPer(first).toFixed(2)} → $${costPer(last).toFixed(2)}`,
      },
      {
        metric: 'unnecessary_dependence',
        direction: trendInterventions(first, last),
        note: 'Lower unnecessary dependence is better',
      },
    ],
    preservedConfigHashes: input.campaigns.map(configHash),
    createdAt: input.now,
  };
}

function configHash(campaign: AutonomyCampaign): string {
  return [
    campaign.mode,
    campaign.spec.strategicObjective.slice(0, 40),
    String(campaign.spec.plannedDurationDays),
    String(campaign.spec.budgetUsd),
    campaign.spec.evaluationCriteria.join('|').slice(0, 80),
  ].join('::');
}

function costPer(r: CampaignReport): number {
  const n = Math.max(1, r.verifiedDeliverables.length);
  return r.costUsd / n;
}

function trendCost(a: CampaignReport, b: CampaignReport): 'improved' | 'worsened' | 'stable' {
  const d = costPer(b) - costPer(a);
  if (d < -0.05) return 'improved';
  if (d > 0.05) return 'worsened';
  return 'stable';
}

function trendInterventions(a: CampaignReport, b: CampaignReport): 'improved' | 'worsened' | 'stable' {
  const count = (r: CampaignReport) => r.interventions.filter((i) => i.impact === 'unnecessary_dependence').length;
  const d = count(b) - count(a);
  if (d < 0) return 'improved';
  if (d > 0) return 'worsened';
  return 'stable';
}
