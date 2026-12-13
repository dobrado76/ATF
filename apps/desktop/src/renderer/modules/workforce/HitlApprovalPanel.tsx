import { useCallback, useEffect, useState } from 'react';
import { CapabilityIllustration } from '../../components/CapabilityIllustration';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

type HitlAction = {
  id: string;
  actionType: string;
  targetSystem: string;
  state: string;
  destination?: string;
  preview: { title: string; body?: string; reason?: string; warnings?: string[] };
  requestingEmployeeId?: string;
  campaignId?: string;
  subjectEntityId?: string;
  binding: { digest: string };
};

export function HitlApprovalPanel() {
  const [actions, setActions] = useState<HitlAction[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!window.mmg?.workforce?.hitlListPending) return;
    const result = (await window.mmg.workforce.hitlListPending()) as {
      ok?: boolean;
      actions?: HitlAction[];
      message?: string;
    };
    if (result.ok) setActions(result.actions ?? []);
  }, []);

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => {
      void load();
    });
  }, [load]);

  const selected = actions.find((row) => row.id === selectedId) ?? actions[0];

  const decide = async (transition: 'approve' | 'reject' | 'request_revision' | 'defer') => {
    if (!selected) return;
    setBusy(true);
    try {
      const result = (await window.mmg.workforce.hitlDecide({
        id: selected.id,
        transition,
      })) as { ok?: boolean; message?: string };
      flashStatus(result.message ?? (result.ok ? 'Done' : 'Failed'), result.ok ? 'success' : 'warning');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const approveAndSendEmail = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const result = (await window.mmg.emailIntelligence.sendApprovedDraft({
        hitlActionId: selected.id,
        approveFirst: true,
      })) as { ok?: boolean; message?: string };
      flashStatus(
        result.ok ? 'Email approved and sent via SMTP.' : (result.message ?? 'Email send failed'),
        result.ok ? 'success' : 'error',
      );
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="capability-probe" data-testid="hitl-approval-panel">
      <header className="page-header-row" style={{ marginBottom: 8 }}>
        <div>
          <h2>Publication approvals</h2>
          <p className="page-sub">
            Exact content, destination and schedule — campaign preparation approval is not enough to publish.
          </p>
        </div>
        <span className="work-chip">{actions.length} pending</span>
      </header>
      {actions.length === 0 ? (
        <>
          <p className="page-sub">No outbound actions waiting for human approval.</p>
          <CapabilityIllustration surface="hitl_approval" />
        </>
      ) : (
        <div className="workforce-org" style={{ gridTemplateColumns: 'minmax(220px, 34%) 1fr', gap: 16 }}>
          <ul className="workforce-assignment-list">
            {actions.map((action) => (
              <li key={action.id}>
                <button
                  type="button"
                  className={`btn${selected?.id === action.id ? ' primary' : ''}`}
                  onClick={() => setSelectedId(action.id)}
                >
                  {action.preview.title}
                </button>
                <small>
                  {action.actionType.replaceAll('_', ' ')} · {action.targetSystem}
                </small>
              </li>
            ))}
          </ul>
          {selected ? (
            <div>
              <p>
                <strong>{selected.preview.title}</strong>
              </p>
              <p className="page-sub">
                {selected.destination || selected.targetSystem}
                {selected.campaignId ? ` · campaign ${selected.campaignId}` : ''}
                {selected.requestingEmployeeId ? ` · prepared by ${selected.requestingEmployeeId}` : ''}
              </p>
              <pre className="code-block" style={{ whiteSpace: 'pre-wrap', maxHeight: 240, overflow: 'auto' }}>
                {selected.preview.body || '(no body preview)'}
              </pre>
              <p className="page-sub">Digest {selected.binding.digest.slice(0, 16)}…</p>
              <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap' }}>
                {selected.actionType === 'email_send' ? (
                  <button type="button" className="btn primary" disabled={busy} onClick={() => void approveAndSendEmail()}>
                    Approve &amp; Send Email
                  </button>
                ) : null}
                <button type="button" className={`btn${selected.actionType === 'email_send' ? '' : ' primary'}`} disabled={busy} onClick={() => void decide('approve')}>
                  Approve
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => void decide('request_revision')}>
                  Request revision
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => void decide('defer')}>
                  Defer
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => void decide('reject')}>
                  Reject
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
