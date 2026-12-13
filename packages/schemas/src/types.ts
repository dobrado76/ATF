import type { EntityPrefix } from './ids.js';
import type { StoredMarketingChannel } from './marketingChannels.js';

export type EntityType =
  | 'library'
  | 'company'
  | 'ip'
  | 'asset'
  | 'source'
  | 'publication'
  | 'promotion'
  | 'marketing_idea'
  | 'marketing_profile'
  | 'project'
  | 'sprint'
  | 'task'
  | 'campaign'
  | 'relationship'
  | 'external_reference'
  | 'job_request'
  | 'provider'
  | 'job_proposal'
  | 'engagement'
  | 'milestone'
  | 'submission'
  | 'review'
  | 'revision'
  | 'payment'
  | 'rights'
  | 'metric_definition'
  | 'metric_observation'
  | 'organisation'
  | 'contact'
  | 'decision'
  | 'version'
  | 'release'
  | 'distribution'
  | 'report'
  | 'import_session'
  | 'journal_article'
  | 'blog'
  | 'soe'
  | 'org_unit'
  | 'position'
  | 'employee'
  | 'assignment_team'
  | 'workforce_proposal'
  | 'workforce_plan'
  | 'workforce_execution'
  | 'workforce_event'
  | 'budget_policy'
  | 'capability_gap'
  | 'agent_intent';

export interface CanonicalEnvelope {
  $schema: string;
  schemaVersion: string;
  id: string;
  entityType: EntityType;
  title?: string;
  name?: string;
  slug?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LibraryRecord extends CanonicalEnvelope {
  entityType: 'library';
  name: string;
  organisationId?: string;
  defaultTimeZone?: string;
  onboarding?: { state: string };
  demo?: { packageId: string; packageVersion: string; fictional: true; generatedAt?: string; instance?: string };
}

export interface IpRecord extends CanonicalEnvelope {
  entityType: 'ip';
  title: string;
  slug: string;
  status: string;
}

export interface AssetRecord extends CanonicalEnvelope {
  entityType: 'asset';
  title: string;
  slug: string;
  assetType: string;
  status: string;
  priority?: string;
  ipId: string;
}

export interface SourceRecord extends CanonicalEnvelope {
  entityType: 'source';
  title: string;
  sourceType: string;
  managementMode: 'managed' | 'external_reference';
  assetId: string;
  location?: {
    pathAlias?: string;
    relativePath?: string;
    url?: string;
  };
  remote?: { url?: string };
}

export interface PublicationRecord extends CanonicalEnvelope {
  entityType: 'publication';
  title: string;
  assetId: string;
  platform: string;
  status: string;
  publishedAt?: string;
  url?: string;
  doi?: string;
}

export type AssetLinkRecord = {
  id: string;
  kind:
    | 'lsm_project'
    | 'external_folder'
    | 'url'
    | 'github_repo'
    | 'external_file'
    | 'document'
    | 'wiki_page';
  label?: string;
  value: string;
};

export type PromotionTracking = {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  term?: string;
};

export type PromotionProvenance = {
  sourceKind: 'human' | 'ai' | 'integration' | 'import';
  proposalId?: string;
  provider?: string;
  model?: string;
  taskVersion?: string;
  acceptedAt?: string;
  sourceRecordIds?: string[];
};

export type MarketingClaimLineage = {
  text: string;
  grounding: 'grounded' | 'creative' | 'needs_human_verification';
  sourceRefs?: string[];
  sourceRecordIds?: string[];
};

export type PromotionTransport = {
  provider: string;
  schedulingMode?: 'provider' | 'local' | 'manual';
  remotePostId?: string;
  remoteChannelId?: string;
  remoteStatus?:
    | 'draft'
    | 'needs_approval'
    | 'scheduled'
    | 'sending'
    | 'sent'
    | 'error'
    | 'unknown'
    | 'awaiting_confirmation';
  synchronisedFingerprint?: string;
  outOfSync?: boolean;
  remoteDueAt?: string;
  remoteSentAt?: string;
  lastSyncedAt?: string;
};

export interface PromotionRecord extends CanonicalEnvelope {
  entityType: 'promotion';
  title: string;
  assetId: string;
  channel: StoredMarketingChannel;
  status: 'planned' | 'scheduled' | 'published' | 'failed' | 'cancelled';
  body?: string;
  callToAction?: string;
  targetUrl?: string;
  tracking?: PromotionTracking;
  destinationKey?: string;
  mediaLinks?: AssetLinkRecord[];
  tags?: string[];
  sourceIdeaId?: string;
  selectedAngle?: {
    id: string;
    title: string;
    rationale: string;
  };
  claimLineage?: MarketingClaimLineage[];
  scheduledAt?: string;
  approvalState?: 'draft' | 'pending_review' | 'approved' | 'rejected';
  provenance?: PromotionProvenance;
  transport?: PromotionTransport;
  deliveryError?: {
    message: string;
    supportUrl?: string;
    occurredAt: string;
  };
  publishedAt?: string;
  url?: string;
  campaignId?: string;
}

export interface ProjectRecord extends CanonicalEnvelope {
  entityType: 'project';
  title: string;
  status: string;
  phase?: string;
  priority?: string;
  health?: string;
  ipId?: string;
  links?: AssetLinkRecord[];
}

export interface SprintRecord extends CanonicalEnvelope {
  entityType: 'sprint';
  title: string;
  status: 'planned' | 'active' | 'completed' | 'archived';
  goal?: string;
  projectId?: string;
  ipId?: string;
  startAt?: string;
  endAt?: string;
  capacityHours?: number;
  completedAt?: string;
  summary?: string;
}

export interface TaskRecord extends CanonicalEnvelope {
  entityType: 'task';
  title: string;
  status: string;
  priority?: string;
  urgency?: string;
  dueAt?: string;
  projectId?: string;
  sprintId?: string;
  assetId?: string;
  ipId?: string;
  reviewState?: string;
}

export interface CampaignRecord extends CanonicalEnvelope {
  entityType: 'campaign';
  title: string;
  status: 'planned' | 'active' | 'completed' | 'cancelled' | 'archived';
  ipId?: string;
  projectId?: string;
  marketingProfileId?: string;
  assetIds?: string[];
  channels?: StoredMarketingChannel[];
  deliverables?: Array<{
    title: string;
    channel?: string;
    status: 'planned' | 'in_progress' | 'blocked' | 'done' | 'cancelled';
    dueAt?: string;
    links?: AssetLinkRecord[];
  }>;
  approvalState?: 'draft' | 'pending_review' | 'approved' | 'rejected';
  startsAt?: string;
  endsAt?: string;
  objective?: string;
  audience?: string;
  keyMessage?: string;
  callToAction?: string;
  notes?: string;
}

export interface MarketingIdeaRecord extends CanonicalEnvelope {
  entityType: 'marketing_idea';
  title: string;
  status: 'backlog' | 'library' | 'promoted' | 'archived';
  content: string;
  callToAction?: string;
  targetUrl?: string;
  tags?: string[];
  channels?: StoredMarketingChannel[];
  ipId?: string;
  campaignId?: string;
  assetId?: string;
  marketingProfileId?: string;
  sourceRecordIds?: string[];
  claims?: MarketingClaimLineage[];
  promotedPromotionIds?: string[];
  notes?: string;
}

export interface MarketingProfileRecord extends CanonicalEnvelope {
  entityType: 'marketing_profile';
  title: string;
  status: 'active' | 'archived';
  voiceRules: string[];
  exclusions: string[];
  defaultChannels?: StoredMarketingChannel[];
  documentRefs?: Array<{ categoryId: string; entryId: string }>;
  ipId?: string;
  notes?: string;
}

export interface RelationshipRecord extends CanonicalEnvelope {
  entityType: 'relationship';
  relationshipType: string;
  from: { entityId: string };
  to: { entityId: string };
}

export interface JobRequestRecord extends CanonicalEnvelope {
  entityType: 'job_request';
  title: string;
  status: string;
  jobType?: string;
  ipId?: string;
  assetId?: string;
  budgetMin?: number;
  budgetMax?: number;
  currency?: string;
  deadline?: string;
  evaluationCriteria?: Array<{ key: string; label?: string; weight: number; mandatory?: boolean }>;
}

export interface ProviderRecord extends CanonicalEnvelope {
  entityType: 'provider';
  title: string;
  status: string;
  providerType?: string;
  skills?: string[];
  rating?: number;
}

export interface JobProposalRecord extends CanonicalEnvelope {
  entityType: 'job_proposal';
  title: string;
  status: string;
  jobRequestId: string;
  providerId: string;
  amount?: number;
  timelineDays?: number;
  score?: number;
  mandatoryGatesPassed?: boolean;
  scores?: Record<string, number>;
}

export interface EngagementRecord extends CanonicalEnvelope {
  entityType: 'engagement';
  title: string;
  status: string;
  providerId: string;
  jobRequestId?: string;
  proposalId?: string;
  contractAmount?: number;
}

export interface MilestoneRecord extends CanonicalEnvelope {
  entityType: 'milestone';
  title: string;
  status: string;
  engagementId: string;
  amount?: number;
  dueDate?: string;
}

export interface SubmissionRecord extends CanonicalEnvelope {
  entityType: 'submission';
  title: string;
  status: string;
  engagementId: string;
  milestoneId?: string;
}

export interface ReviewRecord extends CanonicalEnvelope {
  entityType: 'review';
  title: string;
  status: string;
  submissionId: string;
}

export interface RevisionRecord extends CanonicalEnvelope {
  entityType: 'revision';
  title: string;
  status: string;
  submissionId: string;
}

export interface PaymentRecord extends CanonicalEnvelope {
  entityType: 'payment';
  title: string;
  status: string;
  engagementId: string;
  amount: number;
}

export interface RightsRecord extends CanonicalEnvelope {
  entityType: 'rights';
  title: string;
  status: string;
  exclusivity?: 'exclusive' | 'non_exclusive';
}

export interface MetricDefinitionRecord extends CanonicalEnvelope {
  entityType: 'metric_definition';
  title: string;
  key: string;
  description?: string;
  unit?: string;
  category?: string;
  direction?: 'higher_better' | 'lower_better' | 'neutral';
  aggregation?: 'latest' | 'latest_per_promotion_sum' | 'latest_per_promotion_average';
  target?: number;
  status?: 'active' | 'archived';
  fields?: Record<string, unknown>;
}

export interface MetricObservationRecord extends CanonicalEnvelope {
  entityType: 'metric_observation';
  metricId: string;
  value: number;
  observedAt: string;
  note?: string;
  ipId?: string;
  assetId?: string;
  campaignId?: string;
  promotionId?: string;
  source?:
    | {
        sourceKind?: undefined;
        provider: string;
        remotePostId: string;
        metricKey: string;
        effectiveAt: string;
        ingestedAt: string;
        operationId: string;
      }
    | {
        sourceKind: 'web_analytics';
        provider: string;
        datasetId: string;
        recordId: string;
        metricKey: string;
        outcomeKind: 'visit' | 'conversion' | 'other';
        effectiveAt: string;
        ingestedAt: string;
        operationId: string;
        attribution: {
          method: 'utm_exact';
          parameters: {
            source: string;
            medium: string;
            campaign: string;
            content?: string;
            term?: string;
          };
          matchState: 'matched' | 'unmatched' | 'ambiguous';
          candidatePromotionIds: string[];
        };
      };
  fields?: Record<string, unknown>;
}

export type PrefixForEntity = Record<EntityType, EntityPrefix>;

export const ENTITY_TYPE_PREFIX: PrefixForEntity = {
  library: 'LIB',
  company: 'ORG',
  ip: 'IP',
  asset: 'ASSET',
  source: 'SOURCE',
  publication: 'PUB',
  promotion: 'PROMO',
  marketing_idea: 'IDEA',
  marketing_profile: 'MKTPROFILE',
  project: 'PROJECT',
  sprint: 'SPRINT',
  task: 'TASK',
  campaign: 'CAMP',
  relationship: 'REL',
  external_reference: 'SOURCE',
  job_request: 'JOBREQ',
  provider: 'PROVIDER',
  job_proposal: 'PROPOSAL',
  engagement: 'ENGAGE',
  milestone: 'MILESTONE',
  submission: 'SUBMISSION',
  review: 'REVIEW',
  revision: 'REVISION',
  payment: 'PAYMENT',
  rights: 'RIGHTS',
  metric_definition: 'METRIC',
  metric_observation: 'METRICOBS',
  organisation: 'ORGN',
  contact: 'CONTACT',
  decision: 'DECISION',
  version: 'VERSION',
  release: 'RELEASE',
  distribution: 'DISTRO',
  report: 'REPORT',
  import_session: 'IMPORTSESS',
  journal_article: 'JOURNAL',
  blog: 'BLOG',
  soe: 'SOE',
  org_unit: 'UNIT',
  position: 'POSITION',
  employee: 'EMP',
  assignment_team: 'TEAM',
  workforce_proposal: 'WFPROP',
  workforce_plan: 'WFPLAN',
  workforce_execution: 'WFEXEC',
  workforce_event: 'WFEVT',
  budget_policy: 'WFPOL',
  capability_gap: 'WFGAP',
  agent_intent: 'WFINT',
};
