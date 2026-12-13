/**
 * Organisational Deliverables — thin accountability layer.
 * Activity (done claims) ≠ Result (criteria met) ≠ Accomplishment (accepted).
 */

export const DELIVERABLE_SCHEMA = 'mcc.organisational-deliverable' as const;
export const DELIVERABLE_SCHEMA_VERSION = 1 as const;

export type DeliverableLifecycle =
  | 'proposed'
  | 'planned'
  | 'in_production'
  | 'ready_for_review'
  | 'changes_requested'
  | 'verified'
  | 'accepted'
  | 'rejected'
  | 'superseded'
  | 'archived';

/** Verification of tangible output — independent of employee “done”. */
export type DeliverableVerificationStatus =
  | 'unverified'
  | 'partial'
  | 'verified'
  | 'failed'
  | 'inconclusive';

/** Business/operational acceptance — never auto-set from task completion. */
export type DeliverableAcceptanceStatus =
  | 'not_requested'
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'partially_accepted';

export type DeliverableType =
  | 'report'
  | 'article'
  | 'manuscript'
  | 'research_paper'
  | 'proposal'
  | 'technical_spec'
  | 'meeting_notes'
  | 'image'
  | 'asset_collection'
  | 'video'
  | 'audio'
  | 'presentation'
  | 'model_3d'
  | 'implementation'
  | 'pull_request'
  | 'release'
  | 'bug_fix'
  | 'test_suite'
  | 'integration'
  | 'campaign'
  | 'strategy'
  | 'operational_plan'
  | 'research_finding'
  | 'capability_assessment'
  | 'process_improvement'
  | 'other';

export type DeliverableComponentRef = {
  kind: 'document' | 'media' | 'work_artefact' | 'work_spec' | 'hitl_item' | 'url' | 'path' | 'other';
  ref: string;
  title?: string;
  role?: string;
};

export type DeliverableContributor = {
  employeeId: string;
  role?: string;
  contribution?: string;
};

export type DeliverableCriterionSnapshot = {
  id: string;
  text: string;
  status: 'unverified' | 'met' | 'unmet' | 'inconclusive';
  evidenceRefs: string[];
};

export type DeliverableVersion = {
  version: number;
  at: string;
  actorId?: string;
  reason?: string;
  previousVersion?: number;
  componentRefs: DeliverableComponentRef[];
  verificationStatus: DeliverableVerificationStatus;
  acceptanceStatus: DeliverableAcceptanceStatus;
};

export type DeliverableAcceptanceRecord = {
  status: DeliverableAcceptanceStatus;
  at: string;
  actorId: string;
  reason: string;
  evidenceRefs?: string[];
  unmetCriterionIds?: string[];
};

export type OrganisationalDeliverable = {
  schema: typeof DELIVERABLE_SCHEMA;
  schemaVersion: typeof DELIVERABLE_SCHEMA_VERSION;
  id: string;
  /** Idempotent creation key, e.g. workspec:WSP-…:expected:WDELIV-… */
  sourceKey: string;
  libraryId: string;
  title: string;
  description?: string;
  type: DeliverableType;
  lifecycle: DeliverableLifecycle;
  verificationStatus: DeliverableVerificationStatus;
  acceptanceStatus: DeliverableAcceptanceStatus;
  objectiveRef?: string;
  workSpecId?: string;
  relatedTaskIds?: string[];
  projectId?: string;
  responsibleEmployeeId?: string;
  contributors?: DeliverableContributor[];
  components: DeliverableComponentRef[];
  criteria: DeliverableCriterionSnapshot[];
  currentVersion: number;
  versions: DeliverableVersion[];
  acceptanceHistory: DeliverableAcceptanceRecord[];
  outcomeSummary?: string;
  costUsd?: number;
  followUp?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
};

export type DeliverableMetrics = {
  accepted: number;
  awaitingReview: number;
  awaitingAcceptance: number;
  inProduction: number;
  rejected: number;
  verifiedWithoutAcceptance: number;
  /** Work claimed complete without verified criteria — credibility signal. */
  completedWithoutVerifiedOutput: number;
  measured: true;
};
