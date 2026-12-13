/** Human Attention Optimisation — wraps Attention Engine; not a second notification stack. */

export const HUMAN_ATTENTION_SCHEMA = 'mcc.human-attention';
export const HUMAN_ATTENTION_SCHEMA_VERSION = 1;

export type HumanAttentionCategory =
  | 'informational'
  | 'review_recommended'
  | 'approval_required'
  | 'urgent_intervention'
  | 'critical_operational_issue';

export type DeliveryMode = 'immediate' | 'deferred' | 'digest' | 'quiet_hold';

export type DeliveryChannel = 'in_app' | 'desktop' | 'workforce_message' | 'digest_only';

export type InterruptionPolicy = {
  /** Quiet periods (local clock HH:MM, 24h). Critical exceptions still break through. */
  quietPeriods: Array<{ startHhMm: string; endHhMm: string; label?: string }>;
  digestMode: 'off' | 'daily' | 'session';
  groupLowRiskApprovals: boolean;
  suppressDuplicateAlerts: boolean;
  escalationThresholdMinutes: number;
  maxImmediatePerHour: number;
  /** Optional human attention budget (cards shown outside critical). */
  attentionBudgetPerSession?: number;
  preferredDetail: 'compact' | 'standard' | 'detailed';
  channels: DeliveryChannel[];
  /** Explicit delegation: only then may similar prior approvals auto-apply. Default false. */
  allowSimilarAutoApprove: boolean;
  /** Silence is never approval. */
  silenceIsNotApproval: true;
  /** Employees cannot demote mandatory approvals by lowering priority. */
  mandatoryApprovalsImmutable: true;
};

export type ApprovalScopeCard = {
  id: string;
  sourceKind: 'attention' | 'planning_proposal' | 'work_approval' | 'evolution' | 'opportunity';
  sourceId: string;
  requestedAction: string;
  expectedConsequence: string;
  relevantRisk: string;
  resourcesAuthorised: string[];
  boundaries: string[];
  expiresAt?: string;
  expired: boolean;
  risk: 'low' | 'medium' | 'high' | 'critical';
  mandatory: boolean;
  category: HumanAttentionCategory;
};

export type ApprovalBundle = {
  id: string;
  title: string;
  memberIds: string[];
  /** Individual scopes preserved for audit — grouping is presentation only. */
  scopes: ApprovalScopeCard[];
  createdAt: string;
  status: 'open' | 'partially_decided' | 'closed';
};

export type ExecutiveSummary = {
  whatChanged: string;
  whatMatters: string;
  recommendation: string;
  whyItMatters: string;
  decisionRequired?: string;
  ifDeferred: string;
  evidenceRefs: Array<{ kind: string; ref: string; note?: string }>;
};

export type ExecutiveCard = {
  id: string;
  section:
    | 'requires_decision'
    | 'needs_attention'
    | 'recommended_opportunities'
    | 'completed_work'
    | 'deferred_items'
    | 'digest_history';
  category: HumanAttentionCategory;
  title: string;
  compactSummary: string;
  summary: ExecutiveSummary;
  delivery: DeliveryMode;
  sourceKind: ApprovalScopeCard['sourceKind'] | 'attention' | 'digest';
  sourceId: string;
  score: number;
  deferredUntil?: string;
  bundleId?: string;
  createdAt: string;
};

export type AttentionFeedbackKind =
  | 'useful'
  | 'dismissed'
  | 'deferred_repeatedly'
  | 'too_detailed'
  | 'too_sparse'
  | 'wrong_timing'
  | 'ignored_urgent';

export type AttentionFeedback = {
  id: string;
  at: string;
  cardId?: string;
  sourceId?: string;
  kind: AttentionFeedbackKind;
  note?: string;
  /** Ignored urgent alerts must not train “unimportant”. */
  learnable: boolean;
};

export type DigestEntry = {
  id: string;
  at: string;
  mode: 'daily' | 'session';
  cardIds: string[];
  titles: string[];
  heldCriticalCount: number;
};

export type HumanAttentionStore = {
  schema: typeof HUMAN_ATTENTION_SCHEMA;
  schemaVersion: number;
  policy: InterruptionPolicy;
  bundles: ApprovalBundle[];
  cards: ExecutiveCard[];
  feedback: AttentionFeedback[];
  digests: DigestEntry[];
  updatedAt: string;
};
