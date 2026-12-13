/** Proactive organisational planning proposals — not silent execution authority. */

export type PlanningProposalType =
  | 'create_project'
  | 'create_task'
  | 'delegate_assignment'
  | 'investigate_issue'
  | 'review_deliverable'
  | 'update_documentation'
  | 'conduct_research'
  | 'evaluate_decision'
  | 'improve_mcc_capability';

export type PlanningProposalState =
  | 'draft'
  | 'under_review'
  | 'proposed'
  | 'approved'
  | 'rejected'
  | 'deferred'
  | 'executing'
  | 'completed'
  | 'failed';

export type PlanningPriority = 'low' | 'medium' | 'high' | 'critical';
export type PlanningUrgency = 'whenever' | 'soon' | 'this_week' | 'immediate';

export type PlanningReviewMode =
  | 'full'
  | 'unit'
  | 'project'
  | 'after_milestone'
  | 'after_failure'
  | 'scheduled';

export type PlanningEvidence = {
  kind: string;
  ref: string;
  note?: string;
};

export type PlanningAuditEvent = {
  at: string;
  from?: PlanningProposalState;
  to: PlanningProposalState;
  actorEmployeeId?: string;
  note?: string;
};

export type PlanningProposal = {
  id: string;
  title: string;
  description: string;
  type: PlanningProposalType;
  state: PlanningProposalState;
  organizationId: string;
  /** Campaign / strategic objective id or title needle. */
  strategicObjective?: string;
  strategicObjectiveRef?: string;
  problemOrOpportunity: string;
  evidence: PlanningEvidence[];
  expectedBenefit: string;
  priority: PlanningPriority;
  urgency: PlanningUrgency;
  effortEstimate?: string;
  estimatedCostUsd?: number;
  recommendedEmployeeId?: string;
  recommendedPositionId?: string;
  dependencies: string[];
  risks: string[];
  acceptanceCriteria: string;
  proposedNextAction: string;
  /** Explicit bound of what approval authorises. */
  authorisedAction?: string;
  whyThisAction: string;
  whyNow: string;
  ifNotDone: string;
  alreadyBeingDone: string;
  verificationPlan: string;
  fingerprint: string;
  proposerEmployeeId?: string;
  cosEmployeeId?: string;
  advisorNote?: string;
  rejectionReason?: string;
  deferredUntil?: string;
  linkedTaskId?: string;
  reviewId?: string;
  orgContextRevisionKey?: string;
  createdAt: string;
  updatedAt: string;
  history: PlanningAuditEvent[];
};

export type PlanningCandidate = Omit<
  PlanningProposal,
  'id' | 'state' | 'createdAt' | 'updatedAt' | 'history' | 'organizationId' | 'fingerprint'
> & {
  fingerprintSeed: string;
};

export type PlanningReview = {
  id: string;
  mode: PlanningReviewMode;
  organizationId: string;
  cosEmployeeId?: string;
  unitId?: string;
  projectId?: string;
  startedAt: string;
  completedAt?: string;
  summary: string;
  proposalIds: string[];
  candidateCount: number;
  skippedDuplicates: number;
  skippedRejected: number;
  orgContextRevisionKey?: string;
  costUsd: number;
  usedModel: boolean;
};

export type PlanningScheduleConfig = {
  enabled: boolean;
  intervalHours?: number;
};
