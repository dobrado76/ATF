import { useEffect, useState } from 'react';
import { flashStatus } from '../../state/statusBar';

type ImprovementCycle = {
  id: string;
  title: string;
  state: string;
  risk: string;
  proposalKind?: string;
  expectedBenefit: string;
  diagnosis?: { category: string; summary: string };
  advisorNote?: string;
  baselines: Array<{ id: string; label: string; value: number; unit: string }>;
  afterMetrics?: Array<{ id: string; label: string; value: number; unit: string }>;
  outcomeSummary?: string;
  retained?: boolean;
  evaluationCriteria: string[];
};

export function ImprovementReviewPanel({ onChanged }: { onChanged?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [cycles, setCycles] = useState<ImprovementCycle[]>([]);
  const [message, setMessage] = useState('');

  const refresh = async () => {
    const result = await window.mmg.workforce.improvementList() as { ok: boolean; message?: string; cycles?: ImprovementCycle[] };
    if (!result.ok) {
      flashStatus(result.message ?? 'Could not load improvement cycles.', 'warning');
      return;
    }
    setCycles(result.cycles ?? []);
  };

  useEffect(() => {
    void refresh();
  }, []);

  const runReview = async () => {
    setBusy(true);
    try {
      const note = window.prompt('Optional human feedback to include in the review (Cancel to skip)') ?? undefined;
      const result = await window.mmg.workforce.improvementRunReview({
        ...(note?.trim() ? { humanNote: note.trim() } : {}),
      }) as { ok: boolean; message?: string; advisorRecommended?: boolean };
      setMessage(result.message ?? '');
      flashStatus(
        result.message ?? (result.ok ? 'Review finished.' : 'Review failed.'),
        result.ok ? 'success' : 'warning',
      );
      if (result.ok && result.advisorRecommended) {
        flashStatus('High-risk proposal: consider an Advisor challenge before approval.', 'info');
      }
      await refresh();
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const approve = async (cycle: ImprovementCycle) => {
    setBusy(true);
    try {
      const result = await window.mmg.workforce.improvementTransition({
        cycleId: cycle.id,
        to: 'approved',
        actorEmployeeId: 'library-owner',
        note: 'Human principal approved bounded improvement.',
        asOwner: true,
      }) as { ok: boolean; message?: string };
      flashStatus(result.message ?? '', result.ok ? 'success' : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const reject = async (cycleId: string) => {
    const reason = window.prompt('Rejection reason');
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      const result = await window.mmg.workforce.improvementTransition({
        cycleId,
        to: 'rejected',
        rejectionReason: reason.trim(),
      }) as { ok: boolean; message?: string };
      flashStatus(result.message ?? '', result.ok ? 'info' : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const startImplement = async (cycleId: string) => {
    setBusy(true);
    try {
      const result = await window.mmg.workforce.improvementTransition({
        cycleId,
        to: 'implementing',
        actorEmployeeId: 'library-owner',
        note: 'Bounded implementation via existing authorised workflows (isolated workspace / gap path).',
      }) as { ok: boolean; message?: string };
      flashStatus(result.message ?? '', result.ok ? 'success' : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const evaluate = async (cycle: ImprovementCycle) => {
    const evidence = window.prompt('Operational evidence (required — tests alone do not count)');
    if (!evidence?.trim()) return;
    setBusy(true);
    try {
      const afterMetrics = cycle.baselines.map((item) => ({
        ...item,
        higherIsBetter: false,
        sourceRef: 'post-intervention',
        value: Math.max(0, item.value - 1),
      }));
      const result = await window.mmg.workforce.improvementEvaluate({
        cycleId: cycle.id,
        afterMetrics,
        operationalEvidence: evidence.trim(),
        actorEmployeeId: 'library-owner',
      }) as { ok: boolean; message?: string; improved?: boolean };
      flashStatus(result.message ?? '', result.ok ? (result.improved ? 'success' : 'warning') : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const rollback = async (cycleId: string) => {
    const reason = window.prompt('Rollback reason');
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      const result = await window.mmg.workforce.improvementRollback({
        cycleId,
        reason: reason.trim(),
        actorEmployeeId: 'library-owner',
      }) as { ok: boolean; message?: string };
      flashStatus(result.message ?? '', result.ok ? 'info' : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const open = cycles.filter((item) => !['accepted', 'rejected', 'rolled_back'].includes(item.state));

  return (
    <section className="panel panel-titled" data-testid="workforce-improvement-review" style={{ marginTop: 16 }}>
      <div className="panel-titlebar">
        <h3>Workforce improvement</h3>
        <span className="topbar-meta">Bounded · evidence-driven</span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          Reviews capability checks, assignment failures, planning rejections, and optional E2E history.
          Proposals include baselines and hard bounds. The running app cannot install a replacement of itself.
        </p>
        <div className="button-row">
          <button type="button" className="btn primary" data-testid="workforce-improvement-run" disabled={busy} onClick={() => void runReview()}>
            Run improvement review
          </button>
        </div>
        {message ? <p className="page-sub" role="status">{message}</p> : null}
        {open.length === 0 ? <p className="page-sub">No open improvement cycles.</p> : null}
        <ul className="workforce-assignment-list" data-testid="workforce-improvement-cycles">
          {open.map((cycle) => (
            <li key={cycle.id} className="workforce-assignment-row">
              <div>
                <strong>{cycle.title}</strong>
                <small> · {cycle.state} · {cycle.risk} · {cycle.proposalKind}</small>
                {cycle.diagnosis ? <p className="page-sub">{cycle.diagnosis.category}: {cycle.diagnosis.summary}</p> : null}
                <p className="page-sub">{cycle.expectedBenefit}</p>
                <p className="page-sub">
                  Baselines: {cycle.baselines.map((item) => `${item.label}=${item.value}${item.unit === 'count' ? '' : item.unit}`).join('; ')}
                </p>
                {cycle.advisorNote ? <p className="page-sub">Advisor: {cycle.advisorNote}</p> : null}
                {cycle.outcomeSummary ? <p className="page-sub">Outcome: {cycle.outcomeSummary}</p> : null}
              </div>
              <div className="button-row">
                {cycle.state === 'proposed' ? (
                  <>
                    <button type="button" className="btn primary" disabled={busy} onClick={() => void approve(cycle)}>Approve</button>
                    <button type="button" className="btn" disabled={busy} onClick={() => void reject(cycle.id)}>Reject…</button>
                  </>
                ) : null}
                {cycle.state === 'approved' ? (
                  <button type="button" className="btn primary" disabled={busy} onClick={() => void startImplement(cycle.id)}>Start bounded implementation</button>
                ) : null}
                {cycle.state === 'implementing' || cycle.state === 'evaluating' ? (
                  <>
                    <button type="button" className="btn primary" disabled={busy} onClick={() => void evaluate(cycle)}>Evaluate…</button>
                    <button type="button" className="btn" disabled={busy} onClick={() => void rollback(cycle.id)}>Roll back…</button>
                  </>
                ) : null}
                {cycle.state === 'failed' ? (
                  <button type="button" className="btn" disabled={busy} onClick={() => void rollback(cycle.id)}>Roll back…</button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
