export const PASD_ESCALATION_SCHEMA = 'mcc.pasd-escalations' as const;
export const PASD_ESCALATION_SCHEMA_VERSION = 1 as const;
export const PASD_ESCALATION_POLICY_SCHEMA = 'mcc.pasd-escalation-policy' as const;

/** Product help capabilities — evaluated for Help UI + backend, not a second RBAC product. */
export type PasdSupportCapability =
  | 'support.use'
  | 'support.live'
  | 'support.report_issue'
  | 'support.view_diagnostics'
  | 'support.escalate_org'
  | 'product.propose_improvement';

export type PasdEscalationKind = 'feedback' | 'escalation';

export type PasdEscalationStatus =
  | 'queued'
  | 'assigned'
  | 'investigating'
  | 'resolved'
  | 'declined'
  | 'duplicate';

export type PasdInstanceLocation = 'local' | 'remote' | 'none';

export type PasdInstanceContext = {
  location: PasdInstanceLocation;
  instanceId: string;
  pairedConnected: boolean;
  remoteInstanceId?: string | null;
  /** Library policy — remote clients need this AND pairing; never granted by client-claimed HASH alone. */
  developmentEscalationAllowed: boolean;
  /** Dev supervisor ownership of this process (local only signal). */
  supervisorOwned?: boolean;
};

export type PasdActorContext = {
  actorId: string;
  actorLabel?: string;
  actorKind: 'human' | 'virtual' | 'system';
  isLibraryOwner: boolean;
  /** Explicit capability grants from org policy / standing authority mapping. */
  grantedCapabilities?: PasdSupportCapability[];
};

export type PasdEscalationPolicy = {
  schema: typeof PASD_ESCALATION_POLICY_SCHEMA;
  schemaVersion: typeof PASD_ESCALATION_SCHEMA_VERSION;
  /** When false, remote (and optionally local non-owner) cannot escalate. */
  developmentEscalationAllowed: boolean;
  /** Role keys tried in order via resolveRoleEmployee — never hardcode employee names. */
  escalationRoleKeys: string[];
  /** Optional explicit employee ids allowed to escalate (in addition to owner). */
  grantedActorIds: string[];
  updatedAt: string;
};

export type PasdEscalationRecipient = {
  resolution: 'role' | 'admin_review';
  roleKey?: string;
  employeeId?: string;
  employeeName?: string;
  employeeTitle?: string;
  honesty: string;
};

export type PasdEscalationPackage = {
  id: string;
  kind: PasdEscalationKind;
  status: PasdEscalationStatus;
  createdAt: string;
  updatedAt: string;
  reporterActorId: string;
  reporterLabel?: string;
  summary: string;
  expectedBehaviour?: string;
  actualBehaviour?: string;
  userImpact?: string;
  proposedImprovement?: string;
  originalQuestion?: string;
  conversationExcerpt?: string;
  epistemicStatus?: string;
  documentationGap?: boolean;
  appVersion?: string;
  serverVersion?: string;
  route?: string;
  moduleId?: string;
  pasdDocumentVersionHint?: string;
  documentHash?: string;
  screenshotRefs?: string[];
  instanceId?: string;
  instanceLocation?: PasdInstanceLocation;
  remoteInstanceId?: string | null;
  recipient: PasdEscalationRecipient;
  assignedEmployeeId?: string;
  relatedWorkSpecId?: string;
  resolutionNote?: string;
};

export type PasdEscalationStore = {
  schema: typeof PASD_ESCALATION_SCHEMA;
  schemaVersion: typeof PASD_ESCALATION_SCHEMA_VERSION;
  updatedAt: string;
  items: PasdEscalationPackage[];
};

export type PasdPrivilegeEvaluation = {
  capabilities: PasdSupportCapability[];
  canReportIssue: boolean;
  canEscalateOrg: boolean;
  canProposeImprovement: boolean;
  instanceEligibleForEscalation: boolean;
  actorEligibleForEscalation: boolean;
  reasons: string[];
  honesty: string;
};
