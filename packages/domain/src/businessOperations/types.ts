/**
 * Business Operations (I41 / I58 — shared store, sequential phases).
 * CRM + Extensible Lead-Following + Publishing + Website. One store — not ten frameworks.
 */

export const BUSINESS_OPS_SCHEMA = 'mcc.business-operations' as const;
export const BUSINESS_OPS_SCHEMA_VERSION = 3 as const;

export type BusinessDomain =
  | 'crm'
  | 'finance'
  | 'legal_ip'
  | 'grants'
  | 'events'
  | 'publishing'
  | 'support'
  | 'procurement'
  | 'website'
  | 'reputation';

export type PartyKind = 'person' | 'organisation';

export type RelationshipType =
  | 'collaborator'
  | 'customer'
  | 'supplier'
  | 'partner'
  | 'author'
  | 'journalist'
  | 'funder'
  | 'community'
  | 'support_contact'
  | 'other';

export type BusinessParty = {
  id: string;
  kind: PartyKind;
  displayName: string;
  organisationName?: string;
  libraryContactId?: string;
  email?: string;
  relationshipTypes: RelationshipType[];
  topics: string[];
  profileUrls: string[];
  status: 'active' | 'prospect' | 'inactive' | 'archived';
  notes?: string;
  identityConfidence: 'verified' | 'probable' | 'unverified';
  createdAt: string;
  updatedAt: string;
};

export type InteractionKind =
  | 'email'
  | 'social'
  | 'meeting'
  | 'collaboration'
  | 'publication'
  | 'campaign'
  | 'support'
  | 'note'
  | 'follow_up'
  | 'other';

export type BusinessInteraction = {
  id: string;
  partyId: string;
  kind: InteractionKind;
  at: string;
  title: string;
  summary?: string;
  evidence: string[];
  domain: BusinessDomain;
  fingerprint: string;
  createdAt: string;
};

export type DeadlineKind =
  | 'invoice'
  | 'contract_renewal'
  | 'grant'
  | 'conference'
  | 'publication'
  | 'subscription'
  | 'support_follow_up'
  | 'crm_follow_up'
  | 'website_fix'
  | 'other';

export type OperationalDeadline = {
  id: string;
  title: string;
  kind: DeadlineKind;
  dueAt: string;
  domain: BusinessDomain;
  partyId?: string;
  leadId?: string;
  publicationId?: string;
  websiteFindingId?: string;
  status: 'open' | 'done' | 'cancelled' | 'overdue';
  evidence: string[];
  createdAt: string;
  updatedAt: string;
};

export type CrmOpportunity = {
  id: string;
  partyId: string;
  title: string;
  rationale: string;
  status: 'proposed' | 'watching' | 'active' | 'dismissed' | 'completed';
  topics: string[];
  evidence: string[];
  channelOpportunityId?: string;
  nextAction?: string;
  createdAt: string;
  updatedAt: string;
};

export const STARTER_LEAD_STAGES = [
  'new',
  'initiating',
  'waiting_their_reply',
  'needs_our_reply',
  'in_discussion',
  'proposal_review',
  'negotiating',
  'sealed',
  'executing',
  'paused',
  'closed_won',
  'closed_lost',
] as const;

export type StarterLeadStage = (typeof STARTER_LEAD_STAGES)[number];

/** Extensible stage: starter set plus any library-defined custom stage slug. */
export type LeadStage = StarterLeadStage | (string & {});

export type LeadStageCategory = 'active' | 'waiting' | 'negotiation' | 'execution' | 'paused' | 'closed';

export type LeadStageDefinition = {
  id: string;
  label: string;
  description?: string;
  category: LeadStageCategory;
  custom?: boolean;
};

export type BallInCourt = 'us' | 'them' | 'mutual' | 'none';

export type LeadStateTransition = {
  id: string;
  at: string;
  fromStage?: LeadStage;
  toStage: LeadStage;
  fromSubState?: string;
  toSubState?: string;
  fromRoundLabel?: string;
  toRoundLabel?: string;
  fromBallInCourt?: BallInCourt;
  toBallInCourt?: BallInCourt;
  reason: string;
  actor: string;
  linkedMessageId?: string;
  linkedDraftId?: string;
};

export type LeadRecord = {
  id: string;
  partyId: string;
  title: string;
  opportunityId?: string;
  threadIds: string[];
  emailAccountIds: string[];
  stage: LeadStage;
  subState?: string;
  roundLabel?: string;
  ballInCourt: BallInCourt;
  ownerEmployeeId?: string;
  nextFollowUpAt?: string;
  followUpDeadlineId?: string;
  lastInboundAt?: string;
  lastOutboundAt?: string;
  lastMessageId?: string;
  summary: string;
  tags: string[];
  stateHistory: LeadStateTransition[];
  createdAt: string;
  updatedAt: string;
};

export type PublicationStage =
  | 'draft'
  | 'editorial_review'
  | 'revision'
  | 'formatting'
  | 'validation'
  | 'submission'
  | 'acceptance'
  | 'published'
  | 'distributed'
  | 'withdrawn';

export type PublicationKind =
  | 'manuscript'
  | 'research_report'
  | 'article'
  | 'book'
  | 'software_docs'
  | 'multimedia'
  | 'other';

export type PublicationIdentifier = {
  system: 'doi' | 'isbn' | 'issn' | 'orcid' | 'repository' | 'publisher' | 'other';
  value: string;
  /** Only true when assigned by an authority — never fabricate. */
  authoritative: boolean;
};

export type PublicationRecord = {
  id: string;
  title: string;
  kind: PublicationKind;
  stage: PublicationStage;
  partyIds: string[];
  identifiers: PublicationIdentifier[];
  channels: string[];
  documentRefs: string[];
  submission?: {
    venue?: string;
    submittedAt?: string;
    decision?: 'pending' | 'accepted' | 'rejected' | 'revise';
    decisionNotes?: string;
    publicationUrl?: string;
  };
  evidence: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
};

export type WebsiteProperty = {
  id: string;
  domain: string;
  title: string;
  owner?: string;
  stack: string[];
  repository?: string;
  environment: 'production' | 'staging' | 'preview' | 'other';
  monitoringPolicy: string;
  status: 'active' | 'paused' | 'retired';
  evidence: string[];
  createdAt: string;
  updatedAt: string;
};

export type WebsiteFinding = {
  id: string;
  propertyId: string;
  kind:
    | 'availability'
    | 'broken_link'
    | 'certificate_expiry'
    | 'content_freshness'
    | 'accessibility'
    | 'seo_metadata'
    | 'other';
  severity: 'info' | 'low' | 'medium' | 'high' | 'critical';
  title: string;
  detail: string;
  url?: string;
  status: 'open' | 'investigating' | 'fixed' | 'dismissed';
  evidence: string[];
  /** Proposed work / task key — Work Engine remains execution authority. */
  workProposal?: string;
  createdAt: string;
  updatedAt: string;
};

/** Domains not yet workflow-ready after M2. */
export type DomainScaffoldRecord = {
  id: string;
  domain: Exclude<BusinessDomain, 'crm' | 'publishing' | 'website'>;
  title: string;
  status: string;
  summary: string;
  evidence: string[];
  phaseReady: false;
  createdAt: string;
  updatedAt: string;
};

export type BusinessOperationsStore = {
  schema: typeof BUSINESS_OPS_SCHEMA;
  schemaVersion: typeof BUSINESS_OPS_SCHEMA_VERSION;
  updatedAt: string;
  parties: BusinessParty[];
  interactions: BusinessInteraction[];
  deadlines: OperationalDeadline[];
  crmOpportunities: CrmOpportunity[];
  leads: LeadRecord[];
  leadStages: LeadStageDefinition[];
  publications: PublicationRecord[];
  websites: WebsiteProperty[];
  websiteFindings: WebsiteFinding[];
  scaffolds: DomainScaffoldRecord[];
  audit: Array<{ at: string; actor: string; event: string; detail?: string }>;
};
