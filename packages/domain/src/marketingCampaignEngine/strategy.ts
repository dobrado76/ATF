import { assignMarketingRoles } from './roles.js';
import { defaultProfileForFormat, pipelineForFormat } from './pipeline.js';
import { classifyQuickWins, rankCampaignOpportunities, type RankableSignal } from './opportunityRank.js';
import type {
  CampaignContentItem,
  CampaignEngineRun,
  CampaignOpportunityRank,
  ContentFormat,
  MarketingRoleKey,
} from './types.js';

export type StrategyInput = {
  id: string;
  now: string;
  objective: string;
  audience?: string;
  theme?: string;
  strategicGoal?: string;
  ipIds?: string[];
  channelIds?: string[];
  signals?: RankableSignal[];
  availableEmployees?: Array<{ employeeId: string; templateKey?: string; title?: string }>;
  existingContentTitles?: string[];
};

function draftItem(input: {
  id: string;
  format: ContentFormat;
  title: string;
  body: string;
  channelHint?: string;
  sources?: string[];
}): CampaignContentItem {
  const profile = defaultProfileForFormat(input.format);
  return {
    id: input.id,
    format: input.format,
    editorialProfile: profile,
    title: input.title,
    body: input.body,
    ...(input.channelHint ? { channelHint: input.channelHint } : {}),
    stage: pipelineForFormat(input.format)[0]!,
    valuableWithoutLink: true,
    sources: input.sources ?? [],
    approvalState: 'draft',
  };
}

/**
 * Marketing Manager strategy: objective → ranked opportunities → content plan.
 * Produces preparation artefacts only — never publishes.
 */
export function proposeCampaignStrategy(input: StrategyInput): {
  run: CampaignEngineRun;
  quickWins: CampaignOpportunityRank[];
  strategic: CampaignOpportunityRank[];
  workBrief: string;
} {
  const ranked = rankCampaignOpportunities(input.signals ?? []);
  const quickWins = classifyQuickWins(ranked);
  const strategic = ranked.filter((r) => r.kind === 'strategic' || (r.score >= 50 && r.preparationEffortInverse < 55));
  const top = ranked[0];
  const contentPlan: CampaignContentItem[] = [
    draftItem({
      id: `${input.id}_article`,
      format: 'full_article',
      title: `Article: ${input.theme || input.objective}`,
      body: `Outline pending research. Objective: ${input.objective}. Do not invent findings.`,
      channelHint: 'owned_site',
      sources: top?.sourceRefs ?? [],
    }),
    draftItem({
      id: `${input.id}_linkedin`,
      format: 'linkedin_post',
      title: `LinkedIn insight: ${input.theme || 'campaign'}`,
      body: 'Short professional insight tailored to LinkedIn — not a paste of the article.',
      channelHint: 'linkedin',
      sources: top?.sourceRefs ?? [],
    }),
    draftItem({
      id: `${input.id}_community`,
      format: 'community_contribution',
      title: `Community contribution: ${top?.title || input.objective}`,
      body: 'Draft a substantive reply that remains valuable without a promotional link.',
      channelHint: 'community',
      sources: top?.sourceRefs ?? [],
    }),
  ];

  const roles: MarketingRoleKey[] = [
    'marketing_manager',
    'audience_channel_researcher',
    'content_writer',
    'campaign_analyst',
  ];
  const employeeAssignments = assignMarketingRoles({
    available: input.availableEmployees ?? [],
    required: roles,
  });

  const run: CampaignEngineRun = {
    id: input.id,
    title: `Campaign: ${input.theme || input.objective.slice(0, 72)}`,
    objective: input.objective,
    status: 'proposed',
    ...(input.audience ? { audience: input.audience } : {}),
    ...(input.theme ? { theme: input.theme } : {}),
    ...(input.strategicGoal ? { strategicGoal: input.strategicGoal } : {}),
    ipIds: input.ipIds ?? [],
    channelIds: input.channelIds ?? [],
    responsibleRoles: roles,
    employeeAssignments,
    contentPlan,
    opportunityIds: ranked.map((r) => r.id),
    rankedOpportunities: ranked.slice(0, 20),
    successMetrics: [
      { name: 'Published items (approved)', availability: 'measured' },
      { name: 'Qualified interactions', availability: 'estimated' },
      { name: 'Referral sessions', availability: 'unavailable' },
      { name: 'Newsletter subscriptions', availability: 'unavailable' },
    ],
    advisorReviewed: false,
    jevUsed: false,
    hypothesis: `Authentic participation on top-ranked opportunities will outperform unsolicited promotion for: ${input.objective}`,
    lessons: [],
    history: [{ at: input.now, event: 'proposed', note: 'Strategy generated for preparation only.' }],
    createdAt: input.now,
    updatedAt: input.now,
  };

  const inventoryNote =
    input.existingContentTitles?.length
      ? `Existing inventory considered (${input.existingContentTitles.length} title(s)). Avoid duplicate promotion.`
      : 'No inventory titles supplied — check library before publishing.';

  const workBrief = [
    `Objective: ${input.objective}`,
    input.audience ? `Audience: ${input.audience}` : null,
    `Top opportunity: ${top?.title ?? 'none ranked'} (score ${top?.score ?? '—'}, ${top?.confidence ?? 'n/a'})`,
    `Quick wins: ${quickWins.length}; strategic: ${strategic.length}`,
    inventoryNote,
    'HITL: campaign preparation approval ≠ publication. Each outbound item needs exact-payload approval.',
    'Advisor may review strategic selection; Advisor cannot authorise publication. JEV only for bounded channel choices.',
  ]
    .filter(Boolean)
    .join('\n');

  return { run, quickWins, strategic, workBrief };
}

export function approvePreparation(run: CampaignEngineRun, now: string): CampaignEngineRun {
  if (run.status === 'cancelled' || run.status === 'completed') return run;
  return {
    ...run,
    status: 'approved_for_preparation',
    updatedAt: now,
    history: [...run.history, { at: now, event: 'approved_for_preparation', note: 'Preparation authorised — not publication.' }],
  };
}

export function markAwaitingHitl(run: CampaignEngineRun, now: string): CampaignEngineRun {
  return {
    ...run,
    status: 'awaiting_publication_approvals',
    contentPlan: run.contentPlan.map((item) =>
      item.approvalState === 'draft' || item.approvalState === 'pending_review'
        ? { ...item, stage: 'human_approval', approvalState: 'pending_review' }
        : item,
    ),
    updatedAt: now,
    history: [...run.history, { at: now, event: 'awaiting_publication_approvals' }],
  };
}

export function applyItemDecision(
  run: CampaignEngineRun,
  itemId: string,
  decision: 'approved' | 'rejected' | 'deferred',
  now: string,
): CampaignEngineRun {
  return {
    ...run,
    contentPlan: run.contentPlan.map((item) =>
      item.id === itemId
        ? {
            ...item,
            approvalState: decision,
            stage: decision === 'approved' ? 'scheduled_or_published' : item.stage,
          }
        : item,
    ),
    updatedAt: now,
    history: [...run.history, { at: now, event: `item_${decision}`, note: itemId }],
  };
}

/** Only items with human approval of the exact payload may enter a publish connector. */
export function publishableItems(run: CampaignEngineRun): CampaignContentItem[] {
  return run.contentPlan.filter((item) => item.approvalState === 'approved');
}
