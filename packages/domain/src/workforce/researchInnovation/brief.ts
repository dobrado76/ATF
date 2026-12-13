import type { ResearchCampaign, ResearchInnovationStore } from './types.js';

export function formatResearchBrief(store: ResearchInnovationStore): string {
  const open = store.campaigns.filter((item) => !['completed', 'abandoned', 'inconclusive'].includes(item.stage));
  const lines = [
    'Research & Innovation (bounded campaigns — not endless browsing):',
    `${store.campaigns.length} campaign(s); ${open.length} active.`,
  ];
  for (const campaign of open.slice(0, 4)) {
    lines.push(`- ${campaign.title} [${campaign.stage}]: ${campaign.researchQuestion.slice(0, 120)}`);
  }
  lines.push('Findings require citations; proposals do not authorise implementation; research completion ≠ business benefit.');
  return lines.join('\n');
}

export function formatCampaignSummary(campaign: ResearchCampaign): string {
  return [
    `Campaign ${campaign.id}: ${campaign.title}`,
    `Stage: ${campaign.stage}`,
    `Question: ${campaign.researchQuestion}`,
    `Evidence: ${campaign.evidence.length}; hypotheses: ${campaign.hypotheses.length}; experiments: ${campaign.experiments.length}; findings: ${campaign.findings.length}`,
    `Spent $${campaign.spentUsd.toFixed(2)} / $${campaign.budgetUsd.toFixed(2)}`,
    campaign.novelty ? `Novelty: ${campaign.novelty.recommendation} — ${campaign.novelty.rationale}` : 'Novelty: not assessed',
    `Proposals: ${campaign.proposals.length} (none auto-authorised)`,
  ].join('\n');
}
