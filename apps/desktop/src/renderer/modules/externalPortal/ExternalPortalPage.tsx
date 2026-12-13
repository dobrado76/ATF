import { useEffect, useState } from 'react';
import { Link2, Plus, ShieldOff, UserRound } from 'lucide-react';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type Package = {
  id: string;
  title: string;
  objective: string;
  instructions: string;
  status: string;
  versionLabel: string;
  grants: Array<{ kind: string; resourceId: string; title: string }>;
};
type Invitation = {
  id: string;
  email: string;
  displayName: string;
  role: string;
  status: string;
  reviewPackageId?: string;
  tokenHint: string;
  expiresAt: string;
};
type Session = {
  invitationId: string;
  email: string;
  displayName: string;
  role: string;
  reviewPackageId?: string;
  permissions: string[];
};
type Comment = { id: string; authorName: string; text: string; createdAt: string; suggestedChange?: string };
type Feedback = { id: string; authorEmail: string; freeText?: string; decision?: string; createdAt: string };

export function ExternalPortalPage() {
  const [honesty, setHonesty] = useState('');
  const [tab, setTab] = useState<'manage' | 'portal'>('manage');
  const [packages, setPackages] = useState<Package[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [busy, setBusy] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createDirty, setCreateDirty] = useState(false);
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [resourceId, setResourceId] = useState('doc-shared-1');
  const [resourceTitle, setResourceTitle] = useState('Shared document');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState('reviewer');
  const [selectedPackageId, setSelectedPackageId] = useState('');
  const [lastToken, setLastToken] = useState('');
  const [portalToken, setPortalToken] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [portalPackage, setPortalPackage] = useState<Package | null>(null);
  const [portalComments, setPortalComments] = useState<Comment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [feedbackText, setFeedbackText] = useState('');
  const [handoff, setHandoff] = useState<Record<string, unknown> | null>(null);

  async function reload() {
    const listed = await window.mmg.externalPortal.list();
    if (!listed.ok) return;
    setPackages((listed.packages as Package[]) ?? []);
    setInvitations((listed.invitations as Invitation[]) ?? []);
    setComments((listed.comments as Comment[]) ?? []);
    setFeedback((listed.feedback as Feedback[]) ?? []);
  }

  useEffect(() => {
    void (async () => {
      const caps = await window.mmg.externalPortal.capabilities();
      if (caps.ok) setHonesty(String(caps.honesty ?? ''));
      await reload();
    })();
  }, []);

  async function createPackageAndInvite() {
    setBusy(true);
    try {
      const created = await window.mmg.externalPortal.createPackage({
        title: title.trim() || 'External review',
        objective: objective.trim() || 'Review shared materials',
        grants: [{
          id: 'g1',
          kind: 'document',
          resourceId: resourceId.trim() || 'doc-shared-1',
          title: resourceTitle.trim() || 'Shared document',
        }],
      });
      if (!created.ok) {
        flashStatus(String(created.message ?? 'Package failed'), 'error');
        return;
      }
      const pkg = created.package as Package;
      const invited = await window.mmg.externalPortal.createInvitation({
        email: inviteEmail.trim() || 'reviewer@example.com',
        displayName: inviteName.trim() || 'External reviewer',
        role: inviteRole,
        reviewPackageId: pkg.id,
      });
      if (!invited.ok) {
        flashStatus(String(invited.message ?? 'Invite failed'), 'error');
        return;
      }
      setLastToken(String(invited.plaintextToken ?? ''));
      setSelectedPackageId(pkg.id);
      setCreateOpen(false);
      setCreateDirty(false);
      await reload();
      flashStatus('Review package + invitation created (send disabled — copy token)', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    try {
      const result = await window.mmg.externalPortal.revoke(id);
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Revoke failed'), 'error');
        return;
      }
      if (session?.invitationId === id) setSession(null);
      await reload();
      flashStatus('Invitation revoked', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function openPortal() {
    setBusy(true);
    try {
      const opened = await window.mmg.externalPortal.openSession(portalToken.trim() || lastToken);
      if (!opened.ok) {
        flashStatus(String(opened.message ?? 'Session failed'), 'error');
        return;
      }
      const next = opened.session as Session;
      setSession(next);
      setTab('portal');
      const view = await window.mmg.externalPortal.portalView(next.invitationId);
      if (view.ok) {
        setPortalPackage((view.package as Package) ?? null);
        setPortalComments((view.comments as Comment[]) ?? []);
      }
      flashStatus('Portal session open (scoped grants only)', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function refreshPortal() {
    if (!session) return;
    const view = await window.mmg.externalPortal.portalView(session.invitationId);
    if (view.ok) {
      setPortalPackage((view.package as Package) ?? null);
      setPortalComments((view.comments as Comment[]) ?? []);
    }
  }

  async function postComment() {
    if (!session || !portalPackage) return;
    setBusy(true);
    try {
      const result = await window.mmg.externalPortal.comment({
        invitationId: session.invitationId,
        packageId: portalPackage.id,
        text: commentText,
        suggestedChange: undefined,
      });
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Comment failed'), 'error');
        return;
      }
      setCommentText('');
      await refreshPortal();
      await reload();
      flashStatus('Comment recorded (document not mutated)', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function postFeedback() {
    if (!session || !portalPackage) return;
    setBusy(true);
    try {
      const result = await window.mmg.externalPortal.feedback({
        invitationId: session.invitationId,
        packageId: portalPackage.id,
        freeText: feedbackText,
        decision: 'changes_requested',
      });
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Feedback failed'), 'error');
        return;
      }
      setFeedbackText('');
      await refreshPortal();
      await reload();
      flashStatus('Feedback submitted (not HITL approval)', 'success');
    } finally {
      setBusy(false);
    }
  }

  async function runHandoff() {
    const packageId = selectedPackageId || portalPackage?.id || packages[0]?.id;
    if (!packageId) return;
    setBusy(true);
    try {
      const result = await window.mmg.externalPortal.handoff(packageId);
      if (!result.ok) {
        flashStatus(String(result.message ?? 'Handoff failed'), 'error');
        return;
      }
      setHandoff(result as Record<string, unknown>);
      flashStatus('Handoff prepared — suggestions are not approved requirements', 'success');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-stack">
      <PageTitle hint="Scoped collaborator review packages, invitations, and feedback handoffs.">
        External Portal
      </PageTitle>

      <nav className="kf-subnav" aria-label="External Portal sections" style={{ width: 'fit-content', marginBottom: 8 }}>
        <button type="button" className={`folio-mode-tab${tab === 'manage' ? ' is-active' : ''}`} onClick={() => setTab('manage')}>Manage</button>
        <button type="button" className={`folio-mode-tab${tab === 'portal' ? ' is-active' : ''}`} onClick={() => setTab('portal')}>Collaborator view</button>
      </nav>

      {tab === 'manage' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
          <section className="panel" style={{ padding: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong>Review packages</strong>
              <button type="button" className="btn-secondary" onClick={() => { setCreateOpen(true); setCreateDirty(false); }}>
                <Plus size={14} /> New package + invite
              </button>
            </div>
            {packages.length === 0 ? <p className="muted">No packages yet.</p> : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                {packages.map((p) => (
                  <li key={p.id}>
                    <button type="button" className={selectedPackageId === p.id ? 'btn-secondary' : 'btn-ghost'} style={{ width: '100%', textAlign: 'left' }} onClick={() => setSelectedPackageId(p.id)}>
                      {p.title}
                      <div className="muted" style={{ fontSize: '0.75rem' }}>{p.status} · {p.grants.length} grant(s)</div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn-secondary" style={{ marginTop: 8 }} onClick={() => void runHandoff()} disabled={busy}>
              Prepare feedback handoff
            </button>
            {handoff ? (
              <pre style={{ fontSize: '0.75rem', overflow: 'auto', maxHeight: 180 }}>{JSON.stringify({
                summary: handoff.summary,
                dissentingViews: handoff.dissentingViews,
                caution: handoff.caution,
                proposedWorkTitle: handoff.proposedWorkTitle,
              }, null, 2)}</pre>
            ) : null}
          </section>

          <section className="panel" style={{ padding: '0.75rem' }}>
            <strong>Invitations</strong>
            {lastToken ? (
              <p className="muted" style={{ fontSize: '0.8rem' }}>
                <Link2 size={12} /> Last token (copy for portal): <code style={{ wordBreak: 'break-all' }}>{lastToken}</code>
              </p>
            ) : null}
            {invitations.length === 0 ? <p className="muted">No invitations.</p> : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                {invitations.map((inv) => (
                  <li key={inv.id} style={{ border: '1px solid var(--border,#2a3441)', borderRadius: 8, padding: 8 }}>
                    <div><UserRound size={14} /> {inv.displayName} · {inv.email}</div>
                    <div className="muted" style={{ fontSize: '0.75rem' }}>{inv.role} · {inv.status} · {inv.tokenHint}</div>
                    {inv.status !== 'revoked' ? (
                      <button type="button" className="btn-secondary" onClick={() => void revoke(inv.id)} disabled={busy}>
                        <ShieldOff size={14} /> Revoke
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            <div style={{ marginTop: 12 }}>
              <strong>Recent feedback</strong>
              <ul style={{ fontSize: '0.8rem' }}>
                {feedback.slice(0, 8).map((f) => (
                  <li key={f.id}>{f.authorEmail}: {f.decision ?? 'comment'} — {f.freeText}</li>
                ))}
              </ul>
              <strong>Comments</strong>
              <ul style={{ fontSize: '0.8rem' }}>
                {comments.slice(0, 8).map((c) => (
                  <li key={c.id}>{c.authorName}: {c.text}</li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      ) : (
        <section className="panel" style={{ padding: '0.75rem', display: 'grid', gap: 12 }}>
          <label style={{ display: 'grid', gap: 4 }}>
            Invitation token
            <input value={portalToken} onChange={(e) => setPortalToken(e.target.value)} placeholder={lastToken ? 'Paste token or use last created' : 'Paste invitation token'} />
          </label>
          <button type="button" onClick={() => void openPortal()} disabled={busy}>Open scoped portal session</button>
          {session ? (
            <div style={{ display: 'grid', gap: 8 }}>
              <p className="muted" style={{ margin: 0 }}>
                Signed in as {session.displayName} ({session.role}). Permissions: {session.permissions.join(', ')}.
              </p>
              {portalPackage ? (
                <>
                  <h2 style={{ margin: 0 }}>{portalPackage.title}</h2>
                  <p>{portalPackage.objective}</p>
                  <p className="muted">{portalPackage.instructions}</p>
                  <div>
                    <strong>Authorised resources only</strong>
                    <ul>
                      {portalPackage.grants.map((g) => (
                        <li key={`${g.kind}:${g.resourceId}`}>{g.kind}: {g.title} ({g.resourceId})</li>
                      ))}
                    </ul>
                  </div>
                  <label style={{ display: 'grid', gap: 4 }}>
                    Comment
                    <textarea rows={2} value={commentText} onChange={(e) => setCommentText(e.target.value)} />
                  </label>
                  <button type="button" className="btn-secondary" onClick={() => void postComment()} disabled={busy || !commentText.trim()}>Submit comment</button>
                  <label style={{ display: 'grid', gap: 4 }}>
                    Feedback
                    <textarea rows={3} value={feedbackText} onChange={(e) => setFeedbackText(e.target.value)} />
                  </label>
                  <button type="button" onClick={() => void postFeedback()} disabled={busy || !feedbackText.trim()}>Submit review feedback</button>
                  <div>
                    <strong>Discussion</strong>
                    <ul style={{ fontSize: '0.85rem' }}>
                      {portalComments.map((c) => (
                        <li key={c.id}><strong>{c.authorName}</strong>: {c.text}</li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : <p className="muted">No package on this invitation.</p>}
            </div>
          ) : null}
        </section>
      )}

      {createOpen ? (
        <ModalBackdrop
          onClose={() => setCreateOpen(false)}
          allowBackdropDismiss={!createDirty}
          onBlockedDismiss={() => flashStatus('Finish or cancel the form first.', 'warning')}
        >
          <div className="modal-dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <h2 style={{ marginTop: 0 }}>Review package + invitation</h2>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>Title
              <input value={title} onChange={(e) => { setTitle(e.target.value); setCreateDirty(true); }} />
            </label>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>Objective
              <textarea rows={2} value={objective} onChange={(e) => { setObjective(e.target.value); setCreateDirty(true); }} />
            </label>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>Shared resource id
              <input value={resourceId} onChange={(e) => { setResourceId(e.target.value); setCreateDirty(true); }} />
            </label>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>Resource title
              <input value={resourceTitle} onChange={(e) => { setResourceTitle(e.target.value); setCreateDirty(true); }} />
            </label>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>Invitee email
              <input value={inviteEmail} onChange={(e) => { setInviteEmail(e.target.value); setCreateDirty(true); }} />
            </label>
            <label style={{ display: 'grid', gap: 4, marginBottom: 8 }}>Invitee name
              <input value={inviteName} onChange={(e) => { setInviteName(e.target.value); setCreateDirty(true); }} />
            </label>
            <label style={{ display: 'grid', gap: 4, marginBottom: 12 }}>Role
              <select value={inviteRole} onChange={(e) => { setInviteRole(e.target.value); setCreateDirty(true); }}>
                <option value="viewer">Viewer</option>
                <option value="commenter">Commenter</option>
                <option value="reviewer">Reviewer</option>
                <option value="contributor">Contributor</option>
                <option value="approver">Approver</option>
                <option value="project_collaborator">Project collaborator</option>
              </select>
            </label>
            <p className="muted" style={{ fontSize: '0.85rem' }}>Outbound email send is disabled in M1. Copy the token into Collaborator view.</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn-secondary" onClick={() => setCreateOpen(false)} disabled={busy}>Cancel</button>
              <button type="button" onClick={() => void createPackageAndInvite()} disabled={busy}>Create</button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
