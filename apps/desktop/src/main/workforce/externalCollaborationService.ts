import path from 'node:path';
import {
  createInvitation,
  createReviewPackage,
  openPortalSession,
  prepareFeedbackHandoff,
  readExternalCollabStore,
  revokeInvitation,
  submitPortalComment,
  submitPortalFeedback,
  listAuthorizedResources,
  authorizePortalAccess,
  type AnnotationTarget,
  type ExternalRole,
  type PortalSession,
  type ResourceGrant,
} from '@mmg/domain/externalCollaboration';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

/** In-memory portal sessions for this MCC process (local M1). */
const liveSessions = new Map<string, PortalSession>();

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  return { root, libraryId: libraryService.status().libraryId ?? path.basename(root) };
}

function isDemoLibrary(): boolean {
  const status = libraryService.status() as { demo?: boolean; isDemo?: boolean; libraryKind?: string };
  return Boolean(status.demo || status.isDemo || status.libraryKind === 'demo');
}

export const externalCollaborationService = {
  capabilities(): Result<{
    portalReady: true;
    remoteGatewayReady: false;
    inviteSendReady: false;
    mfaReady: false;
    honesty: string;
    demoInviteSendDisabled: boolean;
  }> {
    const demo = isDemoLibrary();
    return {
      ok: true,
      portalReady: true,
      remoteGatewayReady: false,
      inviteSendReady: false,
      mfaReady: false,
      demoInviteSendDisabled: true,
      honesty: demo
        ? 'External Portal M1 (demo): synthetic invitations and local portal sessions only — real invitation email/send is disabled. Not Review Board personas. Remote public gateway is not ready.'
        : 'External Portal M1: scoped invitations, review packages, comments and feedback via local token sessions. Real outbound invite send, MFA and public internet gateway are not ready. External approval never replaces HITL publication.',
    };
  },

  list(): Result<{
    invitations: unknown[];
    packages: unknown[];
    collaborators: unknown[];
    comments: unknown[];
    feedback: unknown[];
    audit: unknown[];
  }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const store = readExternalCollabStore(opened.root);
    return {
      ok: true,
      invitations: store.invitations.map(({ tokenHash: _t, ...rest }) => rest),
      packages: store.packages,
      collaborators: store.collaborators,
      comments: store.comments,
      feedback: store.feedback,
      audit: store.audit.slice(0, 80),
    };
  },

  createPackage(input: {
    title: string;
    objective: string;
    instructions?: string;
    deadline?: string;
    grants: ResourceGrant[];
    deliverableIds?: string[];
    documentIds?: string[];
  }): Result<{ package: unknown }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const created = createReviewPackage(opened.root, {
      libraryId: opened.libraryId,
      ...input,
    });
    if (!created.ok) return created;
    return { ok: true, package: created.package };
  },

  createInvitation(input: {
    email: string;
    displayName: string;
    role: ExternalRole;
    reviewPackageId?: string;
    grants?: ResourceGrant[];
    expiresInDays?: number;
  }): Result<{ invitation: unknown; plaintextToken: string; sendDisabled: true }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const created = createInvitation(opened.root, {
      libraryId: opened.libraryId,
      ...input,
    });
    if (!created.ok) return created;
    return {
      ok: true,
      invitation: (({ tokenHash: _h, ...rest }) => rest)(created.invitation),
      plaintextToken: created.plaintextToken,
      sendDisabled: true,
    };
  },

  revoke(invitationId: string): Result<{ invitation: unknown }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const revoked = revokeInvitation(opened.root, invitationId);
    if (!revoked.ok) return revoked;
    for (const [key, session] of liveSessions) {
      if (session.invitationId === invitationId) liveSessions.delete(key);
    }
    return { ok: true, invitation: (({ tokenHash: _h, ...rest }) => rest)(revoked.invitation) };
  },

  openSession(token: string): Result<{ session: PortalSession; resources: ResourceGrant[] }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const openedSession = openPortalSession(opened.root, token.trim());
    if (!openedSession.ok) return openedSession;
    liveSessions.set(openedSession.session.invitationId, openedSession.session);
    return {
      ok: true,
      session: openedSession.session,
      resources: listAuthorizedResources(openedSession.session),
    };
  },

  portalView(invitationId: string): Result<{
    session: PortalSession;
    package: unknown | null;
    comments: unknown[];
    feedback: unknown[];
    resources: ResourceGrant[];
  }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const session = liveSessions.get(invitationId);
    if (!session) return { ok: false, message: 'No live portal session. Open with invitation token first.' };
    const store = readExternalCollabStore(opened.root);
    const inv = store.invitations.find((i) => i.id === invitationId);
    if (!inv || inv.status === 'revoked') return { ok: false, message: 'Access revoked.' };
    const pkg = session.reviewPackageId
      ? store.packages.find((p) => p.id === session.reviewPackageId) ?? null
      : null;
    return {
      ok: true,
      session,
      package: pkg,
      comments: store.comments.filter((c) => c.packageId === session.reviewPackageId),
      feedback: store.feedback.filter((f) => f.packageId === session.reviewPackageId),
      resources: listAuthorizedResources(session),
    };
  },

  comment(input: {
    invitationId: string;
    packageId: string;
    text: string;
    target?: AnnotationTarget;
    suggestedChange?: string;
  }): Result<{ comment: unknown }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const session = liveSessions.get(input.invitationId);
    if (!session) return { ok: false, message: 'Open a portal session first.' };
    const result = submitPortalComment(opened.root, session, {
      packageId: input.packageId,
      text: input.text,
      target: input.target ?? { kind: 'general', resourceId: input.packageId },
      suggestedChange: input.suggestedChange,
    });
    if (!result.ok) return result;
    return { ok: true, comment: result.comment };
  },

  feedback(input: {
    invitationId: string;
    packageId: string;
    freeText?: string;
    decision?: 'approve' | 'reject' | 'changes_requested' | 'comment_only';
    answers?: Array<{ questionId: string; value: string | number | boolean }>;
  }): Result<{ feedback: unknown }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const session = liveSessions.get(input.invitationId);
    if (!session) return { ok: false, message: 'Open a portal session first.' };
    const result = submitPortalFeedback(opened.root, session, input);
    if (!result.ok) return result;
    return { ok: true, feedback: result.feedback };
  },

  authorize(input: {
    invitationId: string;
    kind: ResourceGrant['kind'];
    resourceId: string;
    permission: 'read' | 'comment' | 'download' | 'submit_feedback' | 'submit_review_decision';
  }): Result<{ allowed: boolean; message?: string }> {
    const session = liveSessions.get(input.invitationId);
    if (!session) return { ok: false, message: 'No live portal session.' };
    const result = authorizePortalAccess(session, {
      kind: input.kind,
      resourceId: input.resourceId,
      permission: input.permission,
    });
    return result.ok
      ? { ok: true, allowed: true }
      : { ok: true, allowed: false, message: result.message };
  },

  handoff(packageId: string): Result<{
    summary: string;
    dissentingViews: string[];
    caution: string;
    proposedWorkTitle: string;
    proposedWorkRequest: string;
    feedbackIds: string[];
  }> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const prepared = prepareFeedbackHandoff(opened.root, packageId);
    if (!prepared.ok) return prepared;
    return {
      ok: true,
      summary: prepared.summary,
      dissentingViews: prepared.dissentingViews,
      caution: prepared.caution,
      proposedWorkTitle: prepared.proposedWorkTitle,
      proposedWorkRequest: prepared.proposedWorkRequest,
      feedbackIds: prepared.feedbackIds,
    };
  },
};
