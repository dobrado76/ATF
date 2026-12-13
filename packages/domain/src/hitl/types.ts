/** Universal Human-in-the-Loop action authorisation — outbound actions only. */

export const HITL_SCHEMA = 'mcc.hitl-action-authorisation';
export const HITL_SCHEMA_VERSION = 1;

export const HITL_ACTION_TYPES = [
  'public_post',
  'blog_publish',
  'newsletter_send',
  'email_send',
  'public_reply',
  'community_comment',
  'promotional_outreach',
  'scheduled_publication',
  'republish',
  'financial_commitment',
  'software_deployment',
  'destructive_data',
  'external_disclosure',
  'privilege_escalation',
  'policy_change',
] as const;

export type HitlActionType = (typeof HITL_ACTION_TYPES)[number];

/** Public communications always need item-level human approval. */
export const PUBLIC_COMMUNICATION_ACTIONS: ReadonlySet<HitlActionType> = new Set([
  'public_post',
  'blog_publish',
  'newsletter_send',
  'email_send',
  'public_reply',
  'community_comment',
  'promotional_outreach',
  'scheduled_publication',
  'republish',
]);

export const HITL_STATES = [
  'draft',
  'ready_for_review',
  'pending_approval',
  'approved',
  'rejected',
  'revision_requested',
  'deferred',
  'scheduled',
  'executing',
  'completed',
  'failed',
  'cancelled',
  'expired',
] as const;

export type HitlState = (typeof HITL_STATES)[number];

export type HitlRisk = 'low' | 'medium' | 'high' | 'critical';

export type HitlActorKind = 'human' | 'employee' | 'system';

export type HitlActor = {
  kind: HitlActorKind;
  id: string;
  label?: string;
};

export type HitlConnectorMode = 'api' | 'draft_only' | 'manual_assisted' | 'unsupported';

export type HitlPayloadBinding = {
  /** Canonical JSON of material fields (exact text, media hashes, destination, schedule). */
  canonical: string;
  /** sha256 hex of canonical. */
  digest: string;
  digestAlg: 'sha256';
};

export type HitlAuditEvent = {
  at: string;
  by: HitlActor;
  kind: string;
  detail?: string;
  digest?: string;
};

export type HitlActionAuthorisation = {
  id: string;
  schema: typeof HITL_SCHEMA;
  schemaVersion: typeof HITL_SCHEMA_VERSION;
  organisationId?: string;
  requestingEmployeeId?: string;
  responsiblePositionId?: string;
  workSpecId?: string;
  campaignId?: string;
  /** Library entity this action mutates (e.g. promotion id). */
  subjectEntityId?: string;
  subjectEntityType?: string;
  actionType: HitlActionType;
  targetSystem: string;
  targetAccount?: string;
  destination?: string;
  connectorMode: HitlConnectorMode;
  risk: HitlRisk;
  state: HitlState;
  binding: HitlPayloadBinding;
  /** Human-readable preview for the inbox. */
  preview: {
    title: string;
    body?: string;
    reason?: string;
    warnings?: string[];
  };
  requestedWindow?: { notBefore?: string; notAfter?: string };
  approvedAt?: string;
  approvedBy?: HitlActor;
  rejectedAt?: string;
  rejectedBy?: HitlActor;
  rejectionReason?: string;
  executedAt?: string;
  executionResult?: { ok: boolean; remoteId?: string; url?: string; message?: string };
  createdAt: string;
  updatedAt: string;
  audit: HitlAuditEvent[];
};

export type HitlStore = {
  schema: typeof HITL_SCHEMA;
  schemaVersion: typeof HITL_SCHEMA_VERSION;
  updatedAt: string;
  actions: HitlActionAuthorisation[];
};
