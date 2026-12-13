/** Organisational Attention Engine — what deserves attention, and what it should lead to. */

export const ATTENTION_SCHEMA = 'mcc.attention';
export const ATTENTION_SCHEMA_VERSION = 1;

/** Built-in signal types. Detectors may emit any other string; unknown types get neutral defaults. */
export type BuiltinAttentionType =
  | 'task_blocked'
  | 'task_failed'
  | 'task_overdue'
  | 'assignment_stalled'
  | 'deadline_approaching'
  | 'routing_failure'
  | 'missing_owner'
  | 'objective_idle'
  | 'objective_changed'
  | 'stalled_project'
  | 'knowledge_conflict'
  | 'decision_premise_changed'
  | 'employee_failures'
  | 'cost_anomaly'
  | 'model_unavailable'
  | 'capability_available'
  | 'repeated_manual_work'
  | 'milestone_completed'
  | 'work_stuck'
  | 'capability_gap'
  | 'blocker_event'
  | 'library_signal'
  | 'assumption_invalidated';
export type AttentionType = BuiltinAttentionType | (string & {});

export type AttentionSeverity = 'info' | 'low' | 'medium' | 'high' | 'critical';
export type AttentionPriority = 'low' | 'medium' | 'high' | 'critical';

export type AttentionResponse =
  | 'inform'
  | 'watch'
  | 'investigate_knowledge'
  | 'task_proposal'
  | 'product_proposal'
  | 'decision_review'
  | 'human_escalation';

export type AttentionState =
  | 'open'
  | 'acknowledged'
  | 'watching'
  | 'snoozed'
  | 'actioned'
  | 'dismissed'
  | 'resolved';

export type AttentionEvidence = {
  kind: string;
  ref: string;
  note?: string;
  at: string;
};

export type AttentionAffected = {
  objectiveIds: string[];
  projectIds: string[];
  employeeIds: string[];
  taskIds: string[];
};

/**
 * A raw operational observation. `condition` observations describe a state that holds while it is observed;
 * `occurrence` observations describe something that happened once and expire.
 */
export type AttentionObservation = {
  detector: string;
  type: AttentionType;
  kind: 'condition' | 'occurrence';
  correlationKey: string;
  /** Changes only when the observed facts change materially. */
  fingerprint: string;
  title: string;
  summary: string;
  severity: AttentionSeverity;
  subject: { kind: string; id: string; title?: string };
  affected: AttentionAffected;
  evidence: AttentionEvidence[];
  observedAt: string;
  /** Planning fingerprint seed shared with organisational review, so both paths dedupe and remember rejections. */
  proposalSeed?: string;
  /** How the item resolves, in words. */
  resolutionCondition: string;
  ttlHours?: number;
  requiresSemantic?: boolean;
  dueAt?: string;
  facts?: Record<string, string | number | boolean>;
};

export type AttentionHistoryEvent = {
  at: string;
  actor: string;
  event: string;
  note?: string;
};

export type AttentionItem = {
  id: string;
  correlationKey: string;
  detector: string;
  type: AttentionType;
  kind: 'condition' | 'occurrence';
  title: string;
  summary: string;
  state: AttentionState;
  severity: AttentionSeverity;
  priority: AttentionPriority;
  score: number;
  scoreReasons: string[];
  urgency: 'whenever' | 'soon' | 'this_week' | 'immediate';
  impact: string;
  response: AttentionResponse;
  escalateTo?: 'chief_of_staff' | 'advisor' | 'human';
  subject: AttentionObservation['subject'];
  affected: AttentionAffected;
  evidence: AttentionEvidence[];
  fingerprint: string;
  proposalSeed?: string;
  resolutionCondition: string;
  requiresSemantic: boolean;
  dueAt?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  lastChangedAt: string;
  occurrences: number;
  recurrences: number;
  expiresAt?: string;
  snoozedUntil?: string;
  dismissedAtSeverity?: AttentionSeverity;
  resolvedAt?: string;
  resolution?: string;
  handledBy?: string;
  links: { planningProposalId?: string; taskId?: string; workSpecId?: string };
  history: AttentionHistoryEvent[];
};

export type AttentionAnalysis = {
  itemId: string;
  fingerprint: string;
  workSpecId?: string;
  state: 'running' | 'finished' | 'canceled' | 'refused';
  requestedAt: string;
  requestedBy: string;
  estimatedCostUsd: number;
  costUsd: number;
  note?: string;
};

export type AttentionPreferences = {
  /** Types that are never surfaced. */
  mutedTypes: string[];
  minSeverity: AttentionSeverity;
  /** Multiplier per type (default 1). */
  typeWeights: Record<string, number>;
  /** Projects the owner wants weighted up. */
  focusProjectIds: string[];
  escalateChiefOfStaffAt: number;
  escalateAdvisorForDecisions: boolean;
  escalateHumanAt: number;
  /** Items at or above this priority raise a desktop notice. */
  notifyMinPriority: AttentionPriority;
  /** Show a desktop notification when items reach notifyMinPriority. */
  desktopNotices: boolean;
  maxNewItemsPerCycle: number;
  cooldownHours: number;
  /** Semantic analysis runs only when asked, or automatically for qualifying items when policy allows. */
  analysisMode: 'on_demand' | 'policy_authorised';
  autoAnalyseMinScore: number;
  maxAnalysesPerDay: number;
  analysisMaxCostUsd: number;
  analysisMonthlyBudgetUsd: number;
};

export type AttentionMemory = {
  objectives: Record<string, string>;
  projectStatuses: Record<string, string>;
  baselined: boolean;
};

export type AttentionStore = {
  schema: typeof ATTENTION_SCHEMA;
  schemaVersion: typeof ATTENTION_SCHEMA_VERSION;
  updatedAt: string;
  lastCycleAt?: string;
  cycles: number;
  items: AttentionItem[];
  analyses: AttentionAnalysis[];
  memory: AttentionMemory;
};

/** One line of `observations.jsonl`. */
export type AttentionLogEntry =
  | { t: 'obs'; cycle: string; obs: AttentionObservation }
  | { t: 'cycle'; id: string; at: string; ran: string[]; present: string[] }
  | { t: 'action'; at: string; key: string; action: AttentionActionKind; actor: string; until?: string; note?: string; link?: AttentionItem['links'] };

export type AttentionActionKind = 'acknowledge' | 'watch' | 'snooze' | 'dismiss' | 'reopen' | 'link';

export type AttentionPrincipal =
  | { kind: 'owner' }
  | {
      kind: 'employee';
      employeeId: string;
      standingAuthority?: readonly string[];
      allowedProjectIds?: readonly string[];
      knowledgeScope?: { organization?: boolean; projectIds?: string[]; restricted?: boolean };
    };

export type AttentionCycleContext = {
  now: string;
  cycleId: string;
  prefs: AttentionPreferences;
  /** Detectors that ran this cycle; only their condition items can resolve by absence. */
  ranDetectors: readonly string[];
  /** Active strategic objectives and the projects that advance them. */
  objectives: ReadonlyArray<{ id: string; title: string; projectIds: string[] }>;
  projectPriority?: Readonly<Record<string, string>>;
  capacity: { activeEmployees: number; openAssignments: number };
  /** Planning proposal state by fingerprint seed. */
  proposals: ReadonlyArray<{ id: string; seed?: string; fingerprint: string; state: string; rejectionReason?: string }>;
  newId: () => string;
};

export type AttentionCycleResult = {
  store: AttentionStore;
  created: AttentionItem[];
  changed: AttentionItem[];
  reopened: AttentionItem[];
  resolved: AttentionItem[];
  notify: AttentionItem[];
  deferred: number;
  log: AttentionLogEntry[];
};
