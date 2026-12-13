import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { authorizePortalAccess } from './authz.js';
import {
  createInvitation,
  createReviewPackage,
  openPortalSession,
  prepareFeedbackHandoff,
  revokeInvitation,
  submitPortalComment,
  submitPortalFeedback,
} from './actions.js';
import { readExternalCollabStore } from './records.js';

describe('externalCollaboration', () => {
  it('scopes access to granted resources and denies unrelated ones', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xcol-'));
    const docPath = path.join(root, 'docs', 'brief.md');
    fs.mkdirSync(path.dirname(docPath), { recursive: true });
    fs.writeFileSync(docPath, 'canonical brief\n');

    const pkg = createReviewPackage(root, {
      libraryId: 'lib',
      title: 'Beta review',
      objective: 'Review trailer brief',
      grants: [
        { id: 'g1', kind: 'document', resourceId: 'doc-brief', title: 'Brief' },
        { id: 'g2', kind: 'deliverable', resourceId: 'del-1', title: 'Trailer pack' },
      ],
    });
    expect(pkg.ok).toBe(true);
    if (!pkg.ok) return;

    const invited = createInvitation(root, {
      libraryId: 'lib',
      email: 'reviewer@example.com',
      displayName: 'Pat Reviewer',
      role: 'reviewer',
      reviewPackageId: pkg.package.id,
    });
    expect(invited.ok).toBe(true);
    if (!invited.ok) return;

    const session = openPortalSession(root, invited.plaintextToken);
    expect(session.ok).toBe(true);
    if (!session.ok) return;

    expect(authorizePortalAccess(session.session, {
      kind: 'document',
      resourceId: 'doc-brief',
      permission: 'read',
    }).ok).toBe(true);

    expect(authorizePortalAccess(session.session, {
      kind: 'document',
      resourceId: 'doc-secret',
      permission: 'read',
    }).ok).toBe(false);

    expect(authorizePortalAccess(session.session, {
      kind: 'deliverable',
      resourceId: 'del-other',
      permission: 'read',
    }).ok).toBe(false);

    // Document bytes unchanged after comment
    const commented = submitPortalComment(root, session.session, {
      packageId: pkg.package.id,
      text: 'Please clarify the second beat.',
      target: { kind: 'document', documentId: 'doc-brief', versionLabel: 'v1' },
      suggestedChange: 'Add beat sheet.',
    });
    expect(commented.ok).toBe(true);
    expect(fs.readFileSync(docPath, 'utf8')).toBe('canonical brief\n');
    expect(commented.ok && commented.comment.mutatesAuthority).toBe(false);
  });

  it('revokes invitations and blocks further sessions', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xcol-'));
    const pkg = createReviewPackage(root, {
      libraryId: 'lib',
      title: 'Design approval',
      objective: 'Approve fixture',
      grants: [{ id: 'g1', kind: 'deliverable', resourceId: 'd1', title: 'Drawing' }],
    });
    if (!pkg.ok) return;
    const invited = createInvitation(root, {
      libraryId: 'lib',
      email: 'client@example.com',
      displayName: 'Client',
      role: 'approver',
      reviewPackageId: pkg.package.id,
    });
    if (!invited.ok) return;
    const revoked = revokeInvitation(root, invited.invitation.id);
    expect(revoked.ok).toBe(true);
    const again = openPortalSession(root, invited.plaintextToken);
    expect(again.ok).toBe(false);
  });

  it('preserves feedback and builds a non-approving handoff', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xcol-'));
    const pkg = createReviewPackage(root, {
      libraryId: 'lib',
      title: 'Evidence review',
      objective: 'Review annex',
      grants: [{ id: 'g1', kind: 'document', resourceId: 'doc-a', title: 'Annex' }],
    });
    if (!pkg.ok) return;
    const invited = createInvitation(root, {
      libraryId: 'lib',
      email: 'scientist@example.com',
      displayName: 'Sam',
      role: 'reviewer',
      reviewPackageId: pkg.package.id,
    });
    if (!invited.ok) return;
    const session = openPortalSession(root, invited.plaintextToken);
    if (!session.ok) return;
    const fb = submitPortalFeedback(root, session.session, {
      packageId: pkg.package.id,
      freeText: 'Claim on page 3 lacks citation.',
      decision: 'changes_requested',
      resourceVersionLabel: 'v1',
    });
    expect(fb.ok).toBe(true);
    if (!fb.ok) return;
    expect(fb.feedback.replacesInternalHitl).toBe(false);

    const handoff = prepareFeedbackHandoff(root, pkg.package.id);
    expect(handoff.ok).toBe(true);
    if (!handoff.ok) return;
    expect(handoff.dissentingViews.length).toBeGreaterThan(0);
    expect(handoff.caution).toMatch(/not approved requirements/i);
    expect(readExternalCollabStore(root).feedback[0]?.freeText).toContain('citation');
  });

  it('expires invitations', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xcol-'));
    const pkg = createReviewPackage(root, {
      libraryId: 'lib',
      title: 'Timed',
      objective: 'Timed',
      grants: [{ id: 'g1', kind: 'document', resourceId: 'd', title: 'Doc' }],
      now: '2026-01-01T00:00:00.000Z',
    });
    if (!pkg.ok) return;
    const invited = createInvitation(root, {
      libraryId: 'lib',
      email: 'a@b.co',
      displayName: 'A',
      role: 'viewer',
      reviewPackageId: pkg.package.id,
      expiresInDays: 1,
      now: '2026-01-01T00:00:00.000Z',
    });
    if (!invited.ok) return;
    const late = openPortalSession(root, invited.plaintextToken, '2026-02-01T00:00:00.000Z');
    expect(late.ok).toBe(false);
  });

  it('does not give viewers decision permission by role name alone', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'xcol-'));
    const pkg = createReviewPackage(root, {
      libraryId: 'lib',
      title: 'View only',
      objective: 'x',
      grants: [{ id: 'g1', kind: 'document', resourceId: 'd', title: 'Doc' }],
    });
    if (!pkg.ok) return;
    const invited = createInvitation(root, {
      libraryId: 'lib',
      email: 'v@e.co',
      displayName: 'Viewer',
      role: 'viewer',
      reviewPackageId: pkg.package.id,
    });
    if (!invited.ok) return;
    const session = openPortalSession(root, invited.plaintextToken);
    if (!session.ok) return;
    const denied = submitPortalFeedback(root, session.session, {
      packageId: pkg.package.id,
      decision: 'approve',
      freeText: 'Looks good',
    });
    expect(denied.ok).toBe(false);
  });
});
