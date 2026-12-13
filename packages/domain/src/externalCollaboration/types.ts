/**
 * External Collaboration & Stakeholder Portal (I37).
 * Separate security boundary for invited humans — not libraryAccess pairing,
 * not Review Board simulated personas, not admin privileges.
 */

export const EXTERNAL_COLLAB_SCHEMA = 'mcc.external-collaboration' as const;
export const EXTERNAL_COLLAB_SCHEMA_VERSION = 1 as const;

export type ExternalRole =
  | 'viewer'
  | 'commenter'
  | 'reviewer'
  | 'contributor'
  | 'approver'
  | 'project_collaborator';

export type PortalPermission =
  | 'read'
  | 'comment'
  | 'annotate'
  | 'upload'
  | 'submit_feedback'
  | 'submit_review_decision'
  | 'download';

/** Role names do not automatically grant approval — defaults are conservative. */
export const DEFAULT_PERMISSIONS_BY_ROLE: Record<ExternalRole, PortalPermission[]> = {
  viewer: ['read', 'download'],
  commenter: ['read', 'download', 'comment', 'annotate'],
  reviewer: ['read', 'download', 'comment', 'annotate', 'submit_feedback'],
  contributor: ['read', 'download', 'comment', 'annotate', 'submit_feedback', 'upload'],
  approver: ['read', 'download', 'comment', 'annotate', 'submit_feedback', 'submit_review_decision'],
  project_collaborator: ['read', 'download', 'comment', 'annotate', 'submit_feedback', 'upload'],
};

export type ResourceKind =
  | 'project'
  | 'document'
  | 'deliverable'
  | 'media'
  | 'review_package'
  | 'meeting'
  | 'shared_workspace';

export type ResourceGrant = {
  id: string;
  kind: ResourceKind;
  resourceId: string;
  title: string;
  versionLabel?: string;
  /** Optional excerpt / instructions — never a path outside the grant. */
  note?: string;
};

export type InvitationStatus = 'draft' | 'pending' | 'accepted' | 'expired' | 'revoked';

export type ExternalInvitation = {
  id: string;
  libraryId: string;
  email: string;
  displayName: string;
  role: ExternalRole;
  permissions: PortalPermission[];
  grants: ResourceGrant[];
  reviewPackageId?: string;
  status: InvitationStatus;
  /** SHA-256 hex of token; plaintext never stored after creation. */
  tokenHash: string;
  tokenHint: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  acceptedAt?: string;
  revokedAt?: string;
  createdByEmployeeId?: string;
  /** Real outbound email send is deferred in M1. */
  sendAttempted: false;
  audit: AuditEntry[];
};

export type ExternalCollaborator = {
  id: string;
  invitationId: string;
  email: string;
  displayName: string;
  role: ExternalRole;
  permissions: PortalPermission[];
  grants: ResourceGrant[];
  reviewPackageId?: string;
  createdAt: string;
  lastSeenAt?: string;
  revoked: boolean;
};

export type ReviewPackageStatus = 'draft' | 'open' | 'submitted' | 'closed';

export type ExternalReviewPackage = {
  id: string;
  libraryId: string;
  title: string;
  objective: string;
  instructions: string;
  deadline?: string;
  permittedActions: PortalPermission[];
  grants: ResourceGrant[];
  feedbackForm?: Array<{ id: string; label: string; kind: 'text' | 'rating' | 'yes_no' }>;
  status: ReviewPackageStatus;
  versionLabel: string;
  deliverableIds: string[];
  documentIds: string[];
  createdAt: string;
  updatedAt: string;
  createdByEmployeeId?: string;
};

export type AnnotationTarget =
  | { kind: 'document'; documentId: string; versionLabel?: string }
  | { kind: 'image'; mediaId: string; xPct?: number; yPct?: number }
  | { kind: 'video'; mediaId: string; timestampMs: number }
  | { kind: 'audio'; mediaId: string; timestampMs: number }
  | { kind: 'general'; resourceId: string };

export type PortalComment = {
  id: string;
  packageId: string;
  invitationId: string;
  authorEmail: string;
  authorName: string;
  text: string;
  target: AnnotationTarget;
  suggestedChange?: string;
  createdAt: string;
  /** Comments never rewrite canonical document bytes. */
  mutatesAuthority: false;
};

export type FeedbackSubmission = {
  id: string;
  packageId: string;
  invitationId: string;
  authorEmail: string;
  answers: Array<{ questionId: string; value: string | number | boolean }>;
  freeText?: string;
  attachmentNames: string[];
  decision?: 'approve' | 'reject' | 'changes_requested' | 'comment_only';
  decisionScope?: string;
  resourceVersionLabel?: string;
  createdAt: string;
  /** External decision ≠ internal HITL publication approval. */
  replacesInternalHitl: false;
};

export type AuditEntry = {
  at: string;
  actor: string;
  event: string;
  detail?: string;
};

export type PortalSession = {
  invitationId: string;
  collaboratorId?: string;
  email: string;
  displayName: string;
  role: ExternalRole;
  permissions: PortalPermission[];
  grants: ResourceGrant[];
  reviewPackageId?: string;
  openedAt: string;
};

export type ExternalCollabStore = {
  schema: typeof EXTERNAL_COLLAB_SCHEMA;
  schemaVersion: number;
  invitations: ExternalInvitation[];
  collaborators: ExternalCollaborator[];
  packages: ExternalReviewPackage[];
  comments: PortalComment[];
  feedback: FeedbackSubmission[];
  audit: AuditEntry[];
  updatedAt: string;
};

export function newExternalId(prefix: 'XINV' | 'XCOL' | 'XPKG' | 'XCMT' | 'XFDB' | 'XGRN' = 'XINV'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
