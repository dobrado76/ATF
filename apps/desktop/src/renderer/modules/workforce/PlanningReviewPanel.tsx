import { useEffect, useState } from 'react';
import { flashStatus } from '../../state/statusBar';

type PlanningProposal = {
  id: string;
  title: string;
  state: string;
  priority: string;
  urgency: string;
  strategicObjective?: string;
  problemOrOpportunity: string;
  expectedBenefit: string;
  proposedNextAction: string;
  acceptanceCriteria: string;
  authorisedAction?: string;
  advisorNote?: string;
  rejectionReason?: string;
  linkedTaskId?: string;
  evidence: Array<{ kind: string; ref: string; note?: string }>;
};

/**
 * On-demand CoS organisational review. Deterministic candidates from MCC state;
 * approval names the authorised next action and creates an assignment (no silent execution).
 */
export function PlanningReviewPanel({
  selectedUnitId,
  selectedProjectId,
  onAssigned,
}: {
  selectedUnitId?: string;
  selectedProjectId?: string;
  onAssigned?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState('');
  const [proposals, setProposals] = useState<PlanningProposal[]>([]);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);

  const refresh = async () => {
    const result = await window.mmg.workforce.planningList() as {
      ok: boolean;
      message?: string;
      proposals?: PlanningProposal[];
      schedule?: { enabled?: boolean };
    };
    if (!result.ok) {
      flashStatus(result.message ?? 'Could not load planning proposals.', 'warning');
      return;
    }
    setProposals(result.proposals ?? []);
    setScheduleEnabled(Boolean(result.schedule?.enabled));
  };

  useEffect(() => {
    void refresh();
  }, []);

  const runReview = async (mode: 'full' | 'unit' | 'project') => {
    setBusy(true);
    try {
      const result = await window.mmg.workforce.planningRunReview({
        mode,
        ...(mode === 'unit' && selectedUnitId ? { unitId: selectedUnitId } : {}),
        ...(mode === 'project' && selectedProjectId ? { projectId: selectedProjectId } : {}),
        submitForApproval: true,
      }) as { ok: boolean; message?: string; proposals?: PlanningProposal[] };
      setSummary(result.message ?? '');
      flashStatus(result.message ?? (result.ok ? 'Review finished.' : 'Review failed.'), result.ok ? 'success' : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const reject = async (proposalId: string) => {
    const reason = window.prompt('Rejection reason (required for later reviews)');
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      const result = await window.mmg.workforce.planningTransition({
        proposalId,
        to: 'rejected',
        rejectionReason: reason.trim(),
      }) as { ok: boolean; message?: string };
      flashStatus(result.message ?? (result.ok ? 'Rejected.' : 'Reject failed.'), result.ok ? 'info' : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const defer = async (proposalId: string) => {
    setBusy(true);
    try {
      const result = await window.mmg.workforce.planningTransition({
        proposalId,
        to: 'deferred',
        note: 'Deferred by human principal.',
      }) as { ok: boolean; message?: string };
      flashStatus(result.message ?? (result.ok ? 'Deferred.' : 'Defer failed.'), result.ok ? 'info' : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const approve = async (proposal: PlanningProposal) => {
    const authorised = window.prompt(
      'Authorised next action (required — approval will not expand beyond this)',
      proposal.proposedNextAction,
    );
    if (!authorised?.trim()) return;
    setBusy(true);
    try {
      const result = await window.mmg.workforce.planningApprove({
        proposalId: proposal.id,
        authorisedAction: authorised.trim(),
        asOwner: true,
      }) as { ok: boolean; message?: string };
      flashStatus(result.message ?? (result.ok ? 'Approved.' : 'Approve failed.'), result.ok ? 'success' : 'warning');
      await refresh();
      if (result.ok) onAssigned?.();
    } finally {
      setBusy(false);
    }
  };

  const open = proposals.filter((item) => ['draft', 'under_review', 'proposed', 'approved', 'executing'].includes(item.state));

  return (
    <section className="panel panel-titled" data-testid="workforce-planning-review" style={{ marginTop: 16 }}>
      <div className="panel-titlebar">
        <h3>Organisational review</h3>
        <span className="topbar-meta">CoS · on demand</span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          The Chief of Staff gathers MCC state (objectives, projects, blockers, gaps) and proposes evidence-backed next actions.
          Nothing executes until you approve a named authorised action. Scheduled review stays off unless you enable it.
        </p>
        <div className="button-row">
          <button type="button" className="btn primary" data-testid="workforce-planning-run-full" disabled={busy} onClick={() => void runReview('full')}>
            Full review
          </button>
          <button type="button" className="btn" disabled={busy || !selectedUnitId} onClick={() => void runReview('unit')}>
            Department
          </button>
          <button type="button" className="btn" disabled={busy || !selectedProjectId} onClick={() => void runReview('project')}>
            Project
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => {
              void window.mmg.workforce.planningSetSchedule({ enabled: !scheduleEnabled }).then(async (result) => {
                const body = result as { ok: boolean; message?: string; schedule?: { enabled?: boolean } };
                flashStatus(body.message ?? '', body.ok ? 'info' : 'warning');
                if (body.ok) setScheduleEnabled(Boolean(body.schedule?.enabled));
              });
            }}
          >
            {scheduleEnabled ? 'Disable schedule flag' : 'Enable schedule flag'}
          </button>
        </div>
        {summary ? <p className="page-sub" role="status">{summary}</p> : null}
        {open.length === 0 ? <p className="page-sub">No open planning proposals.</p> : null}
        <ul className="workforce-assignment-list" data-testid="workforce-planning-proposals">
          {open.map((proposal) => (
            <li key={proposal.id} className="workforce-assignment-row">
              <div>
                <strong>{proposal.title}</strong>
                <small> · {proposal.state} · {proposal.priority}/{proposal.urgency}</small>
                {proposal.strategicObjective ? <p className="page-sub">Objective: {proposal.strategicObjective}</p> : null}
                <p className="page-sub">{proposal.problemOrOpportunity}</p>
                <p className="page-sub">Next: {proposal.proposedNextAction}</p>
                {proposal.advisorNote ? <p className="page-sub">Advisor: {proposal.advisorNote}</p> : null}
                {proposal.linkedTaskId ? <p className="page-sub">Assignment: {proposal.linkedTaskId}</p> : null}
                <p className="page-sub">Evidence: {proposal.evidence.map((item) => item.ref).join(', ') || 'none'}</p>
              </div>
              {proposal.state === 'proposed' || proposal.state === 'approved' ? (
                <div className="button-row">
                  <button type="button" className="btn primary" disabled={busy} onClick={() => void approve(proposal)}>Approve…</button>
                  <button type="button" className="btn" disabled={busy} onClick={() => void defer(proposal.id)}>Defer</button>
                  <button type="button" className="btn" disabled={busy} onClick={() => void reject(proposal.id)}>Reject…</button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
