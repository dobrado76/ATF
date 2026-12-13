/** Strategic Opportunity Discovery — selective evidence-backed candidates, not brainstorm spam. */

export const STRATEGIC_OPPORTUNITY_SCHEMA = 'mcc.strategic-opportunities';
export const STRATEGIC_OPPORTUNITY_SCHEMA_VERSION = 1;

export type OpportunitySource =
  | 'unaddressed_objective'
  | 'underutilised_capability'
  | 'workflow_friction'
  | 'new_technology'
  | 'project_relationship'
  | 'external_condition'
  | 'knowledge_gap'
  | 'skill_tool_combination'
  | 'milestone_followup'
  | 'deferred_revisit';

export type OpportunityHorizon = 'short_term' | 'medium_term' | 'long_term' | 'exploratory';

export type OpportunityStage =
  | 'discovered'
  | 'candidate'
  | 'investigation'
  | 'evaluation'
  | 'proposal'
  | 'approved'
  | 'deferred'
  | 'rejected'
  | 'converted';

export type ClaimKind = 'observation' | 'speculation';

export type OpportunityEvidence = {
  kind: string;
  ref: string;
  note?: string;
  claimKind: ClaimKind;
  at?: string;
};

export type OpportunityEvaluation = {
  what: string;
  whyItMightMatter: string;
  objectiveAdvanced: string;
  whyNow: string;
  successLooksLike: string;
  resourcesRequired: string;
  whatWouldBeDisplaced: string;
  alternatives: string[];
  whyNotAlreadyPursued: string;
  assumptions: string[];
  uncertainty: 'low' | 'medium' | 'high';
  expectedValueNote: string;
  /** Speculative upside is not precise money. */
  monetaryPrecisionForbidden: true;
};

export type OpportunityNovelty = {
  duplicateOfFingerprint?: string;
  priorRejected: boolean;
  priorDeferred: boolean;
  materialNewEvidence: boolean;
  recommendation: 'proceed' | 'reject_duplicate' | 'reconsider_with_evidence' | 'defer';
  rationale: string;
};

export type StrategicOpportunity = {
  id: string;
  organizationId: string;
  title: string;
  source: OpportunitySource;
  horizon: OpportunityHorizon;
  stage: OpportunityStage;
  fingerprint: string;
  strategicAlignment: string;
  requiredCapabilities: string[];
  evidence: OpportunityEvidence[];
  evaluation?: OpportunityEvaluation;
  novelty?: OpportunityNovelty;
  advisorAssessment?: string;
  rejectionReason?: string;
  deferredUntil?: string;
  linkedPlanningProposalId?: string;
  linkedProductProposalId?: string;
  linkedResearchCampaignId?: string;
  linkedWorkSpecId?: string;
  rankScore: number;
  history: Array<{ at: string; event: string; note?: string }>;
  createdAt: string;
  updatedAt: string;
};

export type OpportunityPolicy = {
  maxOpenCandidates: number;
  preferPortfolioBalance: boolean;
  horizons: OpportunityHorizon[];
  /** Do not optimise for proposal quantity. */
  quantityIsNotAGoal: true;
};

export type OpportunityScan = {
  id: string;
  at: string;
  generated: number;
  kept: number;
  skippedDuplicates: number;
  skippedRejected: number;
  skippedIrrelevant: number;
  note: string;
};

export type StrategicOpportunityStore = {
  schema: typeof STRATEGIC_OPPORTUNITY_SCHEMA;
  schemaVersion: typeof STRATEGIC_OPPORTUNITY_SCHEMA_VERSION;
  opportunities: StrategicOpportunity[];
  scans: OpportunityScan[];
  policy: OpportunityPolicy;
  updatedAt: string;
};

export type OpportunitySignal = {
  source: OpportunitySource;
  title: string;
  detail: string;
  objective?: string;
  evidence: OpportunityEvidence[];
  requiredCapabilities?: string[];
  horizon?: OpportunityHorizon;
  fingerprintSeed: string;
  apparentlyIrrelevant?: boolean;
  latentImportance?: 'low' | 'medium' | 'high';
};

export type OpportunityContext = {
  organizationId: string;
  now: string;
  openFingerprints: string[];
  rejectedFingerprints: Array<{ fingerprint: string; reason?: string }>;
  deferredFingerprints: string[];
  priorOpportunityFingerprints: string[];
};
