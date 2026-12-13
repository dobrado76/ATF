import { assertNotLibraryWide, authorizePortalAccess } from './authz.js';
import { mintInvitationToken, tokensMatch } from './crypto.js';
import {
  appendAudit,
  readExternalCollabStore,
  writeExternalCollabStore,
} from './records.js';
import {
  DEFAULT_PERMISSIONS_BY_ROLE,
  newExternalId,
  type ExternalCollaborator,
  type ExternalInvitation,
  type ExternalReviewPackage,
  type FeedbackSubmission,
  type PortalComment,
  type PortalPermission,
  type PortalSession,
  type ResourceGrant,
  type AnnotationTarget,
  type ExternalRole,
} from './types.js';

function refreshExpiry(inv: ExternalInvitation, now: string): ExternalInvitation {
  if (inv.status === 'revoked' || inv.status === 'accepted') return inv;
  if (new Date(inv.expiresAt).getTime() <= new Date(now).getTime()) {
    return { ...inv, status: 'expired', updatedAt: now };
  }
  return inv;
}

export function createReviewPackage(
  libraryRoot: string,
  input: {
    libraryId: string;
    title: string;
    objective: string;
    instructions?: string;
    deadline?: string;
    grants: ResourceGrant[];
    permittedActions?: PortalPermission[];
    deliverableIds?: string[];
    documentIds?: string[];
    feedbackForm?: ExternalReviewPackage['feedbackForm'];
    createdByEmployeeId?: string;
    now?: string;
  },
): { ok: true; package: ExternalReviewPackage } | { ok: false; message: string } {
  const scope = assertNotLibraryWide(input.grants);
  if (!scope.ok) return scope;
  if (!input.grants.length) return { ok: false, message: 'Review package needs at least one resource grant.' };
  const now = input.now ?? new Date().toISOString();
  const pkg: ExternalReviewPackage = {
    id: newExternalId('XPKG'),
    libraryId: input.libraryId,
    title: input.title.trim().slice(0, 160) || 'Review package',
    objective: input.objective.trim().slice(0, 800),
    instructions: (input.instructions ?? 'Please review the attached materials and submit feedback.').slice(0, 2000),
    deadline: input.deadline,
    permittedActions: input.permittedActions ?? ['read', 'comment', 'submit_feedback'],
    grants: input.grants,
    feedbackForm: input.feedbackForm ?? [
      { id: 'overall', label: 'Overall assessment', kind: 'text' },
      { id: 'ready', label: 'Ready to proceed?', kind: 'yes_no' },
      { id: 'clarity', label: 'Clarity (1-5)', kind: 'rating' },
    ],
    status: 'open',
    versionLabel: 'v1',
    deliverableIds: input.deliverableIds ?? input.grants.filter((g) => g.kind === 'deliverable').map((g) => g.resourceId),
    documentIds: input.documentIds ?? input.grants.filter((g) => g.kind === 'document').map((g) => g.resourceId),
    createdAt: now,
    updatedAt: now,
    createdByEmployeeId: input.createdByEmployeeId,
  };
  let store = readExternalCollabStore(libraryRoot, now);
  store = {
    ...store,
    packages: [pkg, ...store.packages],
    updatedAt: now,
  };
  store = appendAudit(store, {
    at: now,
    actor: input.createdByEmployeeId ?? 'operator',
    event: 'package_created',
    detail: pkg.id,
  });
  writeExternalCollabStore(libraryRoot, store);
  return { ok: true, package: pkg };
}

export function createInvitation(
  libraryRoot: string,
  input: {
    libraryId: string;
    email: string;
    displayName: string;
    role: ExternalRole;
    permissions?: PortalPermission[];
    grants?: ResourceGrant[];
    reviewPackageId?: string;
    expiresInDays?: number;
    createdByEmployeeId?: string;
    now?: string;
  },
): { ok: true; invitation: ExternalInvitation; plaintextToken: string } | { ok: false; message: string } {
  const email = input.email.trim().toLowerCase();
  if (!email.includes('@')) return { ok: false, message: 'Valid email required.' };
  const now = input.now ?? new Date().toISOString();
  let store = readExternalCollabStore(libraryRoot, now);

  let grants = input.grants ?? [];
  let packageId = input.reviewPackageId;
  if (packageId) {
    const pkg = store.packages.find((p) => p.id === packageId);
    if (!pkg) return { ok: false, message: `Review package not found: ${packageId}` };
    grants = [
      {
        id: newExternalId('XGRN'),
        kind: 'review_package',
        resourceId: pkg.id,
        title: pkg.title,
        versionLabel: pkg.versionLabel,
      },
      ...pkg.grants,
    ];
  }
  const scope = assertNotLibraryWide(grants);
  if (!scope.ok) return scope;
  if (!grants.length) return { ok: false, message: 'Invitation requires scoped grants or a review package.' };

  const permissions = input.permissions ?? DEFAULT_PERMISSIONS_BY_ROLE[input.role];
  // Role name does not auto-grant approval unless explicitly included
  if (input.role !== 'approver' && permissions.includes('submit_review_decision') && !input.permissions) {
    // keep defaults — only approver default has decision
  }

  const minted = mintInvitationToken();
  const expiresAt = new Date(new Date(now).getTime() + (input.expiresInDays ?? 14) * 86400000).toISOString();
  const invitation: ExternalInvitation = {
    id: newExternalId('XINV'),
    libraryId: input.libraryId,
    email,
    displayName: input.displayName.trim() || email,
    role: input.role,
    permissions,
    grants,
    reviewPackageId: packageId,
    status: 'pending',
    tokenHash: minted.hash,
    tokenHint: minted.hint,
    expiresAt,
    createdAt: now,
    updatedAt: now,
    createdByEmployeeId: input.createdByEmployeeId,
    sendAttempted: false,
    audit: [{ at: now, actor: input.createdByEmployeeId ?? 'operator', event: 'invitation_created' }],
  };

  store = {
    ...store,
    invitations: [invitation, ...store.invitations],
    updatedAt: now,
  };
  store = appendAudit(store, {
    at: now,
    actor: input.createdByEmployeeId ?? 'operator',
    event: 'invitation_created',
    detail: `${invitation.id} → ${email} (send deferred)`,
  });
  writeExternalCollabStore(libraryRoot, store);
  return { ok: true, invitation, plaintextToken: minted.token };
}

export function revokeInvitation(
  libraryRoot: string,
  invitationId: string,
  actor = 'operator',
  now = new Date().toISOString(),
): { ok: true; invitation: ExternalInvitation } | { ok: false; message: string } {
  let store = readExternalCollabStore(libraryRoot, now);
  const inv = store.invitations.find((i) => i.id === invitationId);
  if (!inv) return { ok: false, message: `Invitation not found: ${invitationId}` };
  const next: ExternalInvitation = {
    ...inv,
    status: 'revoked',
    revokedAt: now,
    updatedAt: now,
    audit: [{ at: now, actor, event: 'revoked' }, ...inv.audit],
  };
  store = {
    ...store,
    invitations: store.invitations.map((i) => (i.id === invitationId ? next : i)),
    collaborators: store.collaborators.map((c) =>
      c.invitationId === invitationId ? { ...c, revoked: true } : c,
    ),
    updatedAt: now,
  };
  store = appendAudit(store, { at: now, actor, event: 'invitation_revoked', detail: invitationId });
  writeExternalCollabStore(libraryRoot, store);
  return { ok: true, invitation: next };
}

export function openPortalSession(
  libraryRoot: string,
  token: string,
  now = new Date().toISOString(),
): { ok: true; session: PortalSession; store: ReturnType<typeof readExternalCollabStore> } | { ok: false; message: string } {
  let store = readExternalCollabStore(libraryRoot, now);
  store = {
    ...store,
    invitations: store.invitations.map((i) => refreshExpiry(i, now)),
  };
  const inv = store.invitations.find((i) => tokensMatch(token, i.tokenHash));
  if (!inv) return { ok: false, message: 'Invalid invitation token.' };
  if (inv.status === 'revoked') return { ok: false, message: 'Invitation revoked.' };
  if (inv.status === 'expired' || new Date(inv.expiresAt).getTime() <= new Date(now).getTime()) {
    return { ok: false, message: 'Invitation expired.' };
  }

  let collaborator = store.collaborators.find((c) => c.invitationId === inv.id && !c.revoked);
  if (!collaborator) {
    collaborator = {
      id: newExternalId('XCOL'),
      invitationId: inv.id,
      email: inv.email,
      displayName: inv.displayName,
      role: inv.role,
      permissions: inv.permissions,
      grants: inv.grants,
      reviewPackageId: inv.reviewPackageId,
      createdAt: now,
      lastSeenAt: now,
      revoked: false,
    };
    const accepted: ExternalInvitation = {
      ...inv,
      status: 'accepted',
      acceptedAt: now,
      updatedAt: now,
      audit: [{ at: now, actor: inv.email, event: 'accepted' }, ...inv.audit],
    };
    store = {
      ...store,
      invitations: store.invitations.map((i) => (i.id === inv.id ? accepted : i)),
      collaborators: [collaborator, ...store.collaborators],
      updatedAt: now,
    };
    store = appendAudit(store, { at: now, actor: inv.email, event: 'portal_session_opened', detail: inv.id });
    writeExternalCollabStore(libraryRoot, store);
  } else {
    collaborator = { ...collaborator, lastSeenAt: now };
    store = {
      ...store,
      collaborators: store.collaborators.map((c) => (c.id === collaborator!.id ? collaborator! : c)),
      updatedAt: now,
    };
    writeExternalCollabStore(libraryRoot, store);
  }

  const session: PortalSession = {
    invitationId: inv.id,
    collaboratorId: collaborator.id,
    email: inv.email,
    displayName: inv.displayName,
    role: inv.role,
    permissions: inv.permissions,
    grants: inv.grants,
    reviewPackageId: inv.reviewPackageId,
    openedAt: now,
  };
  return { ok: true, session, store };
}

export function submitPortalComment(
  libraryRoot: string,
  session: PortalSession,
  input: {
    packageId: string;
    text: string;
    target: AnnotationTarget;
    suggestedChange?: string;
    now?: string;
  },
): { ok: true; comment: PortalComment } | { ok: false; message: string } {
  const auth = authorizePortalAccess(session, {
    kind: 'review_package',
    resourceId: input.packageId,
    permission: 'comment',
  });
  if (!auth.ok) return auth;
  const text = input.text.trim();
  if (!text) return { ok: false, message: 'Comment text required.' };
  const now = input.now ?? new Date().toISOString();
  const comment: PortalComment = {
    id: newExternalId('XCMT'),
    packageId: input.packageId,
    invitationId: session.invitationId,
    authorEmail: session.email,
    authorName: session.displayName,
    text,
    target: input.target,
    suggestedChange: input.suggestedChange?.trim() || undefined,
    createdAt: now,
    mutatesAuthority: false,
  };
  let store = readExternalCollabStore(libraryRoot, now);
  store = {
    ...store,
    comments: [comment, ...store.comments],
    updatedAt: now,
  };
  store = appendAudit(store, {
    at: now,
    actor: session.email,
    event: 'comment_submitted',
    detail: comment.id,
  });
  writeExternalCollabStore(libraryRoot, store);
  return { ok: true, comment };
}

export function submitPortalFeedback(
  libraryRoot: string,
  session: PortalSession,
  input: {
    packageId: string;
    answers?: FeedbackSubmission['answers'];
    freeText?: string;
    attachmentNames?: string[];
    decision?: FeedbackSubmission['decision'];
    decisionScope?: string;
    resourceVersionLabel?: string;
    now?: string;
  },
): { ok: true; feedback: FeedbackSubmission } | { ok: false; message: string } {
  // Formal approve requires approver permission; other decisions use submit_feedback.
  const needsApprover = input.decision === 'approve';
  const permission = needsApprover ? 'submit_review_decision' : 'submit_feedback';
  const auth = authorizePortalAccess(session, {
    kind: 'review_package',
    resourceId: input.packageId,
    permission,
  });
  if (!auth.ok) return auth;
  if (needsApprover && !session.permissions.includes('submit_review_decision')) {
    return { ok: false, message: 'Approver permission required to approve.' };
  }
  const now = input.now ?? new Date().toISOString();
  const feedback: FeedbackSubmission = {
    id: newExternalId('XFDB'),
    packageId: input.packageId,
    invitationId: session.invitationId,
    authorEmail: session.email,
    answers: input.answers ?? [],
    freeText: input.freeText?.trim() || undefined,
    attachmentNames: input.attachmentNames ?? [],
    decision: input.decision,
    decisionScope: input.decisionScope,
    resourceVersionLabel: input.resourceVersionLabel,
    createdAt: now,
    replacesInternalHitl: false,
  };
  let store = readExternalCollabStore(libraryRoot, now);
  store = {
    ...store,
    feedback: [feedback, ...store.feedback],
    packages: store.packages.map((p) =>
      p.id === input.packageId ? { ...p, status: 'submitted', updatedAt: now } : p,
    ),
    updatedAt: now,
  };
  store = appendAudit(store, {
    at: now,
    actor: session.email,
    event: 'feedback_submitted',
    detail: feedback.id,
  });
  writeExternalCollabStore(libraryRoot, store);
  return { ok: true, feedback };
}

export function prepareFeedbackHandoff(
  libraryRoot: string,
  packageId: string,
  now = new Date().toISOString(),
): {
  ok: true;
  summary: string;
  dissentingViews: string[];
  proposedWorkTitle: string;
  proposedWorkRequest: string;
  feedbackIds: string[];
  caution: string;
} | { ok: false; message: string } {
  const store = readExternalCollabStore(libraryRoot, now);
  const pkg = store.packages.find((p) => p.id === packageId);
  if (!pkg) return { ok: false, message: `Package not found: ${packageId}` };
  const rows = store.feedback.filter((f) => f.packageId === packageId);
  const comments = store.comments.filter((c) => c.packageId === packageId);
  if (!rows.length && !comments.length) {
    return { ok: false, message: 'No feedback or comments to hand off.' };
  }
  const dissentingViews = [
    ...rows.filter((r) => r.decision === 'reject' || r.decision === 'changes_requested').map((r) => r.freeText || String(r.decision)),
    ...comments.filter((c) => c.suggestedChange).map((c) => c.suggestedChange!),
  ].filter(Boolean);
  const summary = [
    `External feedback for “${pkg.title}” (${pkg.versionLabel}).`,
    `${rows.length} submission(s), ${comments.length} comment(s).`,
    ...rows.slice(0, 5).map((r) => `- ${r.authorEmail}: ${r.decision ?? 'comment'} — ${(r.freeText ?? '').slice(0, 160)}`),
  ].join('\n');
  return {
    ok: true,
    summary,
    dissentingViews,
    proposedWorkTitle: `Follow up external review: ${pkg.title}`,
    proposedWorkRequest: [
      `Process external collaboration feedback for package ${pkg.id}.`,
      'Preserve original feedback and dissenting views.',
      'Do not treat suggestions as approved requirements.',
      summary,
    ].join('\n\n'),
    feedbackIds: rows.map((r) => r.id),
    caution: 'External suggestions are not approved requirements. Publication/financial HITL unchanged.',
  };
}

export type { ExternalCollaborator };
