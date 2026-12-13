import { assessNovelty } from './novelty.js';
import type { InnovationProposalDraft, NoveltyContext, ResearchCampaign, ResearchFinding } from './types.js';

/** Map findings to innovation drafts — never auto-authorises implementation. */
export function researchProposalsFromFindings(
  campaign: ResearchCampaign,
  context: NoveltyContext,
  now: string,
): InnovationProposalDraft[] {
  const novelty = campaign.novelty ?? assessNovelty({ campaign, context });
  if (novelty.recommendation === 'reject_duplicate') {
    return [];
  }

  const drafts: InnovationProposalDraft[] = [];
  let i = 0;
  for (const finding of campaign.findings.slice(0, 5)) {
    if (finding.claimStatus === 'speculation' || finding.claimStatus === 'unsupported') continue;
    const kind = inferKind(finding, campaign);
    const id = `RPROP_${++i}`;
    const fingerprintSeed = `research-pe:${campaign.fingerprint}:${finding.id}`;
    drafts.push({
      id,
      kind,
      title: `${kindLabel(kind)}: ${finding.title}`,
      rationale: `${finding.summary} Relevance: ${finding.businessRelevance}. Uncertainties: ${finding.uncertainties.join('; ') || 'none stated'}.`,
      findingIds: [finding.id],
      novelty,
      authorisedForImplementation: false,
      ...(kind === 'feature' || kind === 'architecture' || kind === 'prototype'
        ? {
          productSeed: {
            title: finding.title,
            unmetOrAnticipatedNeed: finding.businessRelevance,
            evidence: finding.evidenceIds.map((ref) => ({
              kind: 'research_finding',
              ref,
              note: finding.claimStatus,
              at: now,
            })),
            expectedBenefits: [
              finding.businessBenefitProven
                ? 'Evidence suggests operational benefit (still requires PE approval)'
                : 'Potential benefit — research completed; business benefit not yet proven',
            ],
            acceptanceCriteria: [
              'Cites research campaign and finding ids',
              'Novelty gate reviewed',
              'No silent privilege expansion',
              'Prototype (if any) uses isolated supervisor workspace',
            ],
            fingerprintSeed,
          },
        }
        : {}),
    });
  }
  return drafts;
}

function inferKind(finding: ResearchFinding, campaign: ResearchCampaign): InnovationProposalDraft['kind'] {
  const text = `${finding.title} ${finding.summary} ${campaign.scope}`.toLowerCase();
  if (/skill|prompt pack|playbook/.test(text)) return 'skill';
  if (/acquires?|provider|tooling|license|model/.test(text)) return 'capability_acquisition';
  if (/architecture|refactor|platform/.test(text)) return 'architecture';
  if (/prototype|spike|experiment/.test(text) || campaign.experiments.length) return 'prototype';
  if (/strategy|market|opportunity/.test(text)) return 'strategic_opportunity';
  if (/workflow|process|ops/.test(text)) return 'workflow';
  return 'feature';
}

function kindLabel(kind: InnovationProposalDraft['kind']): string {
  switch (kind) {
    case 'feature': return 'Feature proposal';
    case 'skill': return 'Skill recommendation';
    case 'capability_acquisition': return 'Capability acquisition';
    case 'architecture': return 'Architectural improvement';
    case 'prototype': return 'Experimental prototype';
    case 'strategic_opportunity': return 'Strategic opportunity';
    case 'workflow': return 'Workflow change';
    default: return 'Proposal';
  }
}

export function attachResearchProposals(
  campaign: ResearchCampaign,
  context: NoveltyContext,
  now: string,
): ResearchCampaign {
  const proposals = researchProposalsFromFindings(campaign, context, now);
  return {
    ...campaign,
    proposals,
    stage: campaign.stage === 'findings' || campaign.stage === 'recommending' ? 'recommending' : campaign.stage,
    updatedAt: now,
    history: [...campaign.history, { at: now, event: 'proposals_drafted', note: `${proposals.length} draft(s)` }],
  };
}
