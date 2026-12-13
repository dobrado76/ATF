/** Independent Verification & Adversarial Review — levels on the Work Engine, not a parallel task system. */

export type IndependentReviewLevel = 0 | 1 | 2 | 3 | 4;

export const INDEPENDENT_REVIEW_LEVEL_LABELS: Record<IndependentReviewLevel, string> = {
  0: 'Deterministic',
  1: 'Self-review',
  2: 'Independent review',
  3: 'Adversarial review',
  4: 'Human review',
};

export type ReviewFindingSeverity = 'info' | 'low' | 'medium' | 'high' | 'critical';

export type ReviewFindingStatus =
  | 'open'
  | 'accepted'
  | 'fixed'
  | 'wont_fix'
  | 'false_positive'
  | 'escalated';

export type ReviewFinding = {
  id: string;
  severity: ReviewFindingSeverity;
  /** Blocking findings prevent verified completion while open. */
  blocking: boolean;
  location?: string;
  description: string;
  evidence: Array<{ kind: string; ref: string; note?: string }>;
  reproduction?: string;
  recommendedAction: string;
  status: ReviewFindingStatus;
  reviewLevel: IndependentReviewLevel;
  reviewerEmployeeId?: string;
  stepId?: string;
  createdAt: string;
  updatedAt: string;
  resolutionNote?: string;
};

export type IndependentReviewDisposition =
  | 'pending'
  | 'passed'
  | 'failed_blocked'
  | 'escalated'
  | 'waived';

export type IndependentReviewPlan = {
  /** Combined levels required for this work (least cost sufficient for risk). */
  requiredLevels: IndependentReviewLevel[];
  rationale: string[];
  reviewerEmployeeId?: string;
  adversarialReviewerEmployeeId?: string;
  humanRequired: boolean;
  maxRepairRounds: number;
  costBudgetUsd: number;
  /** Immutable acceptance-criterion ids that prove tests/builds — implementers cannot silently drop them. */
  baselineCriterionIds: string[];
  disposition: IndependentReviewDisposition;
  assignedReviewerIds: string[];
  openBlockingCount: number;
  repairAttempts: number;
};

export type ReviewPolicyInput = {
  workKind: string;
  mode: 'lightweight' | 'full';
  policy: 'plan_only' | 'supervised' | 'bounded_autonomous';
  risks: ReadonlyArray<{ level: 'low' | 'medium' | 'high'; action?: string }>;
  complexitySignals: number;
  previousFailures?: number;
  deterministicCoverage: boolean;
  hasIndependentReviewer: boolean;
  hasAdvisor: boolean;
  hasHuman: boolean;
  costCeilingUsd: number;
  userRequiresHuman?: boolean;
};
