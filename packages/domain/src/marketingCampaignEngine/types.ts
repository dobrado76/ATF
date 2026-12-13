/** Marketing Campaign Engine — preparation orchestration; HITL still gates every public send. */

export const MARKETING_ENGINE_SCHEMA = 'mcc.marketing-campaign-engine';
export const MARKETING_ENGINE_SCHEMA_VERSION = 1;

/** Preparation lifecycle for an engine run (not publication authority). */
export type CampaignPrepStatus =
  | 'draft'
  | 'proposed'
  | 'approved_for_preparation'
  | 'in_progress'
  | 'awaiting_publication_approvals'
  | 'publishing'
  | 'monitoring'
  | 'completed'
  | 'cancelled';

export type ContentStage =
  | 'brief'
  | 'research'
  | 'outline'
  | 'draft'
  | 'internal_review'
  | 'revision'
  | 'human_approval'
  | 'scheduled_or_published'
  | 'performance_evaluation';

export type ContentFormat =
  | 'full_article'
  | 'short_essay'
  | 'research_summary'
  | 'linkedin_post'
  | 'newsletter_digest'
  | 'community_contribution'
  | 'forum_reply'
  | 'social_thread'
  | 'video_script'
  | 'podcast_outline'
  | 'promotional_description'
  | 'event_announcement';

export type MetricAvailability = 'measured' | 'estimated' | 'unavailable';

export type EditorialProfileId =
  | 'scientific_discussion'
  | 'philosophy_forum'
  | 'professional_linkedin'
  | 'owned_newsletter'
  | 'owned_article'
  | 'community_reply';

export type MarketingRoleKey =
  | 'marketing_manager'
  | 'audience_channel_researcher'
  | 'content_writer'
  | 'campaign_analyst'
  | 'advisor';

export type CampaignContentItem = {
  id: string;
  format: ContentFormat;
  editorialProfile: EditorialProfileId;
  title: string;
  body: string;
  channelHint?: string;
  stage: ContentStage;
  valuableWithoutLink: boolean;
  sources: string[];
  promotionId?: string;
  hitlActionId?: string;
  approvalState: 'draft' | 'pending_review' | 'approved' | 'rejected' | 'deferred';
  /** How the item ships once approved. `manual_assisted` means a person posts it. */
  connectorMode?: 'api' | 'draft_only' | 'manual_assisted' | 'unsupported';
  /** `template` bodies are scaffolds; they are not publication-ready until written. */
  authoredBy?: 'template' | 'employee' | 'human';
  /** Optional link to an Editorial revision cycle that produced or reviewed this item. */
  editorialCycleId?: string;
  editorialWorkSpecId?: string;
  editorialHandoffId?: string;
  editorialVersionHash?: string;
  /** Outcome recorded after publication. Absent means not yet observed. */
  result?: CampaignItemResult;
};

export type CampaignItemResult = {
  recordedAt: string;
  publishedUrl?: string;
  interactions?: { value: number; availability: MetricAvailability };
  referrals?: { value: number; availability: MetricAvailability };
  qualitative?: string;
};

export type OpportunityProposalEntry = {
  rank: number;
  runId: string;
  title: string;
  kind: CampaignOpportunityRank['kind'];
  score: number;
  confidence: CampaignOpportunityRank['confidence'];
  whyNow: string;
  recommendedChannels: Array<{ channel: string; label: string; connectorMode: NonNullable<CampaignContentItem['connectorMode']>; shipping: string }>;
  content: Array<{ itemId: string; format: ContentFormat; title: string; channel: string }>;
  expectedBenefit: string;
  uncertainty: string[];
};

export type MarketingOpportunityProposal = {
  id: string;
  createdAt: string;
  instruction: string;
  summary: string;
  opportunities: OpportunityProposalEntry[];
  awaitingApproval: Array<{
    runId: string;
    itemId: string;
    channel: string;
    connectorMode: NonNullable<CampaignContentItem['connectorMode']>;
    title: string;
    body: string;
    readiness: 'needs_writer' | 'ready_for_review';
  }>;
  measurementPlan: Array<{ name: string; availability: MetricAvailability }>;
  notes: string[];
};

export type NextCampaignRecommendation = {
  createdAt: string;
  basedOnRunIds: string[];
  evidence: Array<{ runId: string; itemId: string; channel: string; observation: string; availability: MetricAvailability }>;
  recommendation: string;
  nextOpportunity?: { title: string; score: number; reason: string };
  confidence: 'low' | 'medium' | 'high';
};

export type CampaignOpportunityRank = {
  id: string;
  signalId?: string;
  title: string;
  kind: 'quick_win' | 'strategic' | 'repurpose' | 'community_engagement' | 'coverage_gap' | 'other';
  score: number;
  confidence: 'low' | 'medium' | 'high';
  audienceRelevance: number;
  preparationEffortInverse: number;
  expectedBenefit: number;
  strategicAlignment: number;
  evidenceQuality: number;
  opportunityCostNote: string;
  uncertaintyNotes: string[];
  sourceRefs: string[];
  channelOpportunityId?: string;
  newsItemId?: string;
};

export type CampaignEngineRun = {
  id: string;
  title: string;
  objective: string;
  status: CampaignPrepStatus;
  audience?: string;
  theme?: string;
  strategicGoal?: string;
  campaignId?: string;
  /** Signal this run was prepared for, so later briefs do not re-promote it. */
  focusSignalId?: string;
  ipIds: string[];
  channelIds: string[];
  responsibleRoles: MarketingRoleKey[];
  /** Employee ids fulfilling roles — one person may cover several. */
  employeeAssignments: Array<{ role: MarketingRoleKey; employeeId?: string; notes?: string }>;
  contentPlan: CampaignContentItem[];
  opportunityIds: string[];
  rankedOpportunities: CampaignOpportunityRank[];
  successMetrics: Array<{ name: string; availability: MetricAvailability; target?: string }>;
  budgetNote?: string;
  advisorReviewed: boolean;
  jevUsed: boolean;
  hypothesis?: string;
  lessons: string[];
  history: Array<{ at: string; event: string; note?: string }>;
  createdAt: string;
  updatedAt: string;
};

export type MarketingReviewSchedule = {
  newsReview: 'off' | '8h' | '12h';
  weeklyCoverageGaps: boolean;
  weeklyCampaignOpportunities: boolean;
  monthlyPerformanceReview: boolean;
  /** Research/prep only — never implies publish permission. */
  notes: string;
};

export type MarketingCampaignEngineConfig = {
  preferContributionWithoutLink: boolean;
  requireHitlForEveryPublicItem: boolean;
  advisorForStrategicCampaigns: boolean;
  jevOnlyForBoundedChoices: boolean;
  reviewSchedule: MarketingReviewSchedule;
};

export type MarketingCampaignEngineStore = {
  schema: typeof MARKETING_ENGINE_SCHEMA;
  schemaVersion: typeof MARKETING_ENGINE_SCHEMA_VERSION;
  config: MarketingCampaignEngineConfig;
  runs: CampaignEngineRun[];
  proposals?: MarketingOpportunityProposal[];
  recommendations?: NextCampaignRecommendation[];
  updatedAt: string;
};

export function defaultMarketingEngineConfig(): MarketingCampaignEngineConfig {
  return {
    preferContributionWithoutLink: true,
    requireHitlForEveryPublicItem: true,
    advisorForStrategicCampaigns: true,
    jevOnlyForBoundedChoices: true,
    reviewSchedule: {
      newsReview: '12h',
      weeklyCoverageGaps: true,
      weeklyCampaignOpportunities: true,
      monthlyPerformanceReview: true,
      notes: 'Scheduled reviews prepare material only. Publication always needs item-level HITL approval.',
    },
  };
}
