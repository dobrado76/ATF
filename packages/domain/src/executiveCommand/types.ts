/**
 * Executive Command Centre (I39).
 * Projection over Attention Engine / HITL / Deliverables — not a second inbox or ranking engine.
 */

export const EXECUTIVE_COMMAND_SCHEMA = 'mcc.executive-command' as const;
export const EXECUTIVE_COMMAND_SCHEMA_VERSION = 1 as const;

export type BriefingDepth = 'compact' | 'standard' | 'detailed';
export type BriefingFormat = 'text' | 'detailed_report';

export type ExecutiveCommandPrefs = {
  depth: BriefingDepth;
  format: BriefingFormat;
  /** Quiet: skip non-critical in generated briefings (Attention Engine still ranks). */
  quietNonCritical: boolean;
  relevantProjectIds: string[];
  /** Hours for “since last visit” window when no prior briefing. */
  defaultLookbackHours: number;
};

export type BriefingItemKind =
  | 'priority'
  | 'approval'
  | 'decision'
  | 'deliverable'
  | 'blocker'
  | 'discovery'
  | 'accomplishment'
  | 'opportunity'
  | 'health'
  | 'recommendation';

export type BriefingItemState = 'new' | 'viewed' | 'acknowledged' | 'deferred' | 'resolved' | 'superseded';

export type ExecutiveSourceRef = {
  kind: string;
  id: string;
  title?: string;
  route?: string;
  note?: string;
};

export type ExecutiveBriefingItem = {
  id: string;
  kind: BriefingItemKind;
  title: string;
  summary: string;
  recommendation?: string;
  urgency?: string;
  /** Qualitative Attention priority when from Attention Engine — not a calibrated probability. */
  attentionPriority?: string;
  sources: ExecutiveSourceRef[];
  actions: Array<{ id: string; label: string; route: string }>;
  changeKind: 'new' | 'updated' | 'material' | 'repeated' | 'resolved' | 'reopened';
  state: BriefingItemState;
  /** Fingerprint for dedupe across briefings. */
  fingerprint: string;
  createdAt: string;
};

export type ExecutiveBriefing = {
  id: string;
  libraryId: string;
  generatedAt: string;
  windowFrom: string;
  windowTo: string;
  depth: BriefingDepth;
  format: BriefingFormat;
  headline: string;
  narrative: string;
  items: ExecutiveBriefingItem[];
  emptyActivity: boolean;
  unsubstantiatedCount: number;
  sourceSummary: string[];
};

export type BriefingItemAck = {
  fingerprint: string;
  state: Extract<BriefingItemState, 'acknowledged' | 'deferred' | 'resolved'>;
  at: string;
  note?: string;
  deferUntil?: string;
};

export type ExecutiveHomeSection = {
  id: string;
  title: string;
  items: ExecutiveBriefingItem[];
};

export type ExecutiveHomeProjection = {
  generatedAt: string;
  libraryId: string;
  sections: ExecutiveHomeSection[];
  metrics: {
    pendingApprovals: number;
    awaitingDeliverables: number;
    /**
     * Human-facing Attention inbox count: cards in requires_decision + needs_attention
     * (same definition as the Cosner brief). Not the raw Attention Engine dump.
     */
    attentionOpen: number;
    /** True critical / urgent_intervention only — never mere high priority. */
    attentionCritical: number;
    completedVisible: number;
    opportunities: number;
  };
  cosnerBrief: string;
  honesty: string;
};

export type ExecutiveCommandStore = {
  schema: typeof EXECUTIVE_COMMAND_SCHEMA;
  schemaVersion: typeof EXECUTIVE_COMMAND_SCHEMA_VERSION;
  updatedAt: string;
  prefs: ExecutiveCommandPrefs;
  briefings: ExecutiveBriefing[];
  acks: BriefingItemAck[];
  lastVisitAt?: string;
};

export const DEFAULT_EXECUTIVE_PREFS: ExecutiveCommandPrefs = {
  depth: 'standard',
  format: 'text',
  quietNonCritical: false,
  relevantProjectIds: [],
  defaultLookbackHours: 24,
};
