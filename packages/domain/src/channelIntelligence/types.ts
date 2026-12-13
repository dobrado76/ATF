/** Marketing Channel Intelligence — authentic participation, not mass promotion. */

export const CHANNEL_INTEL_SCHEMA = 'mcc.channel-intelligence';
export const CHANNEL_INTEL_SCHEMA_VERSION = 1;

export type ChannelKind =
  | 'platform'
  | 'community'
  | 'forum'
  | 'publication'
  | 'newsletter'
  | 'owned_site'
  | 'conversation'
  | 'other';

export type ChannelCoverageStatus =
  | 'unmonitored'
  | 'monitored'
  | 'active'
  | 'paused'
  | 'declined'
  | 'unknown';

export type IntegrationMethod =
  | 'api'
  | 'rss'
  | 'manual'
  | 'research_link'
  | 'unsupported';

export type OpportunityType =
  | 'coverage_gap'
  | 'engagement_opportunity'
  | 'content_distribution'
  | 'community_participation'
  | 'collaboration_invite';

export type OpportunityStatus =
  | 'discovered'
  | 'reviewing'
  | 'prioritised'
  | 'assigned'
  | 'drafting'
  | 'awaiting_hitl'
  | 'completed'
  | 'dismissed'
  | 'expired';

export type EngagementMethod =
  | 'answer_question'
  | 'share_research'
  | 'discuss'
  | 'publish_article'
  | 'invite_collaboration'
  | 'promote_publication'
  | 'respond_to_criticism';

export type ChannelRules = {
  allowsSelfPromotion: boolean | 'unknown';
  requiresDisclosure: boolean | 'unknown';
  linkPolicy: 'allowed' | 'restricted' | 'discouraged' | 'forbidden' | 'unknown';
  notes?: string;
  sourceUrl?: string;
};

export type ChannelScore = {
  audienceRelevance: number;
  discussionQuality: number;
  topicFit: number;
  activity: number;
  accessibility: number;
  restrictionFit: number;
  effortInverse: number;
  expectedValue: number;
  contentFit: number;
  historicalPerformance: number;
  authenticityLikelihood: number;
  /** Weighted total 0–100; sparse evidence → lower confidence. */
  total: number;
  confidence: 'low' | 'medium' | 'high';
  uncertaintyNotes: string[];
};

export type MarketingChannelRecord = {
  id: string;
  title: string;
  kind: ChannelKind;
  platform?: string;
  /** Optional link to MARKETING_CHANNELS semantic id. */
  marketingChannel?: string;
  url?: string;
  parentId?: string;
  topics: string[];
  audienceDescription?: string;
  objectiveIds: string[];
  projectIds: string[];
  coverageStatus: ChannelCoverageStatus;
  integrationMethod: IntegrationMethod;
  rules: ChannelRules;
  score?: ChannelScore;
  provenance: string[];
  lastReviewedAt?: string;
  notes?: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ChannelOpportunity = {
  id: string;
  channelId?: string;
  type: OpportunityType;
  status: OpportunityStatus;
  title: string;
  topic: string;
  summary: string;
  discussionUrl?: string;
  audience?: string;
  evidence: string[];
  potentialContribution?: string;
  recommendedTone?: string;
  engagementMethod?: EngagementMethod;
  /** Prefer contribution without a link when true. */
  valuableWithoutLink: boolean;
  promotionalRestrictions?: string;
  relevantIpIds: string[];
  suggestedEmployeeId?: string;
  priority: number;
  score?: ChannelScore;
  expiresAt?: string;
  newsItemId?: string;
  campaignId?: string;
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
  history: Array<{ at: string; event: string; note?: string }>;
};

export type CoverageGap = {
  id: string;
  title: string;
  audience: string;
  topic: string;
  verified: boolean;
  evidence: string[];
  relatedChannelIds: string[];
  relatedOpportunityIds: string[];
  createdAt: string;
};

export type ChannelScoringWeights = {
  audienceRelevance: number;
  discussionQuality: number;
  topicFit: number;
  activity: number;
  accessibility: number;
  restrictionFit: number;
  effortInverse: number;
  expectedValue: number;
  contentFit: number;
  historicalPerformance: number;
  authenticityLikelihood: number;
};

export type ChannelIntelligenceConfig = {
  scoringWeights: ChannelScoringWeights;
  /** Prefer participation that remains valuable without a promotional link. */
  preferContributionWithoutLink: boolean;
  autoIngestNewsCoverageSignals: boolean;
};

export type ChannelIntelligenceStore = {
  schema: typeof CHANNEL_INTEL_SCHEMA;
  schemaVersion: typeof CHANNEL_INTEL_SCHEMA_VERSION;
  config: ChannelIntelligenceConfig;
  channels: MarketingChannelRecord[];
  opportunities: ChannelOpportunity[];
  gaps: CoverageGap[];
  updatedAt: string;
};

export function defaultScoringWeights(): ChannelScoringWeights {
  return {
    audienceRelevance: 1.4,
    discussionQuality: 1.2,
    topicFit: 1.3,
    activity: 0.8,
    accessibility: 0.7,
    restrictionFit: 1.1,
    effortInverse: 0.9,
    expectedValue: 1.0,
    contentFit: 1.0,
    historicalPerformance: 0.6,
    authenticityLikelihood: 1.5,
  };
}

export function defaultChannelConfig(): ChannelIntelligenceConfig {
  return {
    scoringWeights: defaultScoringWeights(),
    preferContributionWithoutLink: true,
    autoIngestNewsCoverageSignals: true,
  };
}
