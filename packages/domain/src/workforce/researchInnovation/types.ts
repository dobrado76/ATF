/** Research & Innovation Engine — bounded campaigns, not endless browsing. */

export const RESEARCH_INNOVATION_SCHEMA = 'mcc.research-innovation';
export const RESEARCH_INNOVATION_SCHEMA_VERSION = 1;

export type ResearchTrigger =
  | 'user_request'
  | 'knowledge_gap'
  | 'product_evolution'
  | 'strategic_objective'
  | 'new_technology'
  | 'operational_limitation'
  | 'approved_proactive';

export type ResearchStage =
  | 'identified'
  | 'knowledge_retrieved'
  | 'questions_formed'
  | 'sources_identified'
  | 'gathering'
  | 'comparing'
  | 'hypotheses'
  | 'experimenting'
  | 'findings'
  | 'recommending'
  | 'completed'
  | 'abandoned'
  | 'inconclusive';

export type EvidenceQuality = 'primary' | 'secondary' | 'vendor_marketing' | 'anecdotal' | 'unknown';

export type ClaimStatus = 'established_finding' | 'hypothesis' | 'speculation' | 'unsupported' | 'contradicted';

export type ResearchEvidence = {
  id: string;
  title: string;
  source: string;
  sourceKind: 'institutional' | 'work_spec' | 'context_seed' | 'external' | 'experiment' | 'vendor' | 'test_fixture';
  publishedOrObservedAt?: string;
  collectedAt: string;
  quality: EvidenceQuality;
  summary: string;
  citation: string;
  supportsClaimIds?: string[];
  conflictsWithEvidenceIds?: string[];
};

export type ResearchHypothesis = {
  id: string;
  statement: string;
  status: ClaimStatus;
  evidenceIds: string[];
  uncertainty: string;
  createdAt: string;
};

export type ResearchExperiment = {
  id: string;
  title: string;
  hypothesisId: string;
  design: string;
  acceptanceCriteria: string[];
  costLimitUsd: number;
  status: 'planned' | 'running' | 'completed' | 'inconclusive' | 'failed' | 'cancelled';
  resultSummary?: string;
  artefacts?: string[];
  /** Work Spec used for isolated prototype / investigation. */
  workSpecId?: string;
  cleanupNotes?: string;
  completedAt?: string;
};

export type ResearchFinding = {
  id: string;
  title: string;
  claimStatus: ClaimStatus;
  summary: string;
  evidenceIds: string[];
  uncertainties: string[];
  missingEvidence: string[];
  businessRelevance: string;
  /** Explicit: research completion ≠ proven business benefit. */
  businessBenefitProven: false | true;
  createdAt: string;
};

export type NoveltyAssessment = {
  alreadyInMcc: boolean;
  existingCapabilityNotes: string[];
  previouslyInvestigated: boolean;
  priorCampaignIds: string[];
  priorOutcome?: 'rejected' | 'deferred' | 'inconclusive' | 'adopted' | 'unknown';
  suitableExistingToolOrSkill?: string;
  expectedImprovementMeaningful: boolean | 'unknown';
  newComplexity: string;
  duplicateOfFingerprint?: string;
  recommendation: 'proceed' | 'refine' | 'reject_duplicate' | 'defer';
  rationale: string;
};

export type InnovationProposalKind =
  | 'feature'
  | 'skill'
  | 'capability_acquisition'
  | 'architecture'
  | 'prototype'
  | 'strategic_opportunity'
  | 'workflow';

export type InnovationProposalDraft = {
  id: string;
  kind: InnovationProposalKind;
  title: string;
  rationale: string;
  findingIds: string[];
  novelty: NoveltyAssessment;
  /** Does not authorise implementation. */
  authorisedForImplementation: false;
  productSeed?: {
    title: string;
    unmetOrAnticipatedNeed: string;
    evidence: Array<{ kind: string; ref: string; note?: string; at: string }>;
    expectedBenefits: string[];
    acceptanceCriteria: string[];
    fingerprintSeed: string;
  };
};

export type ResearchCampaign = {
  id: string;
  organizationId: string;
  title: string;
  trigger: ResearchTrigger;
  researchQuestion: string;
  businessRelevance: string;
  scope: string;
  exclusions: string[];
  evidenceRequirements: string[];
  budgetUsd: number;
  spentUsd: number;
  timeLimitHours: number;
  toolLimits: string[];
  expectedDeliverable: string;
  completionCriteria: string[];
  stage: ResearchStage;
  fingerprint: string;
  institutionalKnowledgeRefs: string[];
  evidence: ResearchEvidence[];
  hypotheses: ResearchHypothesis[];
  experiments: ResearchExperiment[];
  findings: ResearchFinding[];
  proposals: InnovationProposalDraft[];
  novelty?: NoveltyAssessment;
  advisorNotes: string[];
  linkedWorkSpecIds: string[];
  linkedProductProposalIds: string[];
  history: Array<{ at: string; event: string; note?: string }>;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
};

export type ResearchInnovationStore = {
  schema: typeof RESEARCH_INNOVATION_SCHEMA;
  schemaVersion: typeof RESEARCH_INNOVATION_SCHEMA_VERSION;
  campaigns: ResearchCampaign[];
  updatedAt: string;
};

export type CreateCampaignInput = {
  id: string;
  organizationId: string;
  now: string;
  title: string;
  trigger: ResearchTrigger;
  researchQuestion: string;
  businessRelevance: string;
  scope: string;
  exclusions?: string[];
  evidenceRequirements?: string[];
  budgetUsd: number;
  timeLimitHours: number;
  toolLimits?: string[];
  expectedDeliverable: string;
  completionCriteria?: string[];
  institutionalKnowledgeRefs?: string[];
};

export type NoveltyContext = {
  existingCapabilityTitles: string[];
  existingSkillTitles: string[];
  priorCampaigns: Array<{ id: string; fingerprint: string; stage: ResearchStage; title: string }>;
  openOrRejectedProductFingerprints: string[];
};
