import { useEffect, useState } from 'react';
import type {
  EvolutionProposal,
  HandoffPackage,
  InstitutionalEvolutionStore,
  SuccessionPlan,
} from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

type Props = {
  positions: Array<{ id: string; title: string }>;
  employees: Array<{ id: string; title: string; name?: string; positionId: string; status: string; preferredProviderId?: string; preferredModelId?: string }>;
};

export function InstitutionalEvolutionPanel({ positions, employees }: Props) {
  const [store, setStore] = useState<InstitutionalEvolutionStore | null>(null);
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState(false);
  const [positionId, setPositionId] = useState('');
  const [primaryId, setPrimaryId] = useState('');
  const [backupId, setBackupId] = useState('');
  const [selectedHandoffId, setSelectedHandoffId] = useState('');
  const [resumeText, setResumeText] = useState('');

  const load = async () => {
    const result = await window.mmg.workforce.evolutionOverview() as {
      ok: boolean;
      store?: InstitutionalEvolutionStore;
      brief?: string;
    };
    if (result.ok) {
      setStore(result.store ?? null);
      setBrief(result.brief ?? '');
      if (!positionId && result.store?.successionPlans[0]) setPositionId(result.store.successionPlans[0].positionId);
      if (!selectedHandoffId && result.store?.handoffs[0]) setSelectedHandoffId(result.store.handoffs[0].id);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  useEffect(() => {
    if (!positionId && positions[0]) setPositionId(positions[0].id);
  }, [positions, positionId]);

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as {
        ok: boolean;
        message?: string;
        handoff?: HandoffPackage;
        resumeBrief?: string;
      };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      if (result.handoff) setSelectedHandoffId(result.handoff.id);
      if (result.resumeBrief) setResumeText(result.resumeBrief);
      await load();
      return result;
    } finally {
      setBusy(false);
    }
  };

  const plans: SuccessionPlan[] = store?.successionPlans ?? [];
  const handoffs: HandoffPackage[] = store?.handoffs ?? [];
  const proposals: EvolutionProposal[] = store?.evolutionProposals ?? [];
  const selectedHandoff = handoffs.find((item) => item.id === selectedHandoffId) ?? handoffs[0] ?? null;
  const activeEmployees = employees.filter((item) => item.status === 'active');

  return (
    <section className="panel panel-titled" data-testid="institutional-evolution">
      <div className="panel-titlebar">
        <h2>Succession & evolution</h2>
        <span className="topbar-meta" data-testid="evolution-meta">
          {plans.length} plan(s) · {handoffs.filter((h) => h.status !== 'completed' && h.status !== 'cancelled').length} pending transfer(s)
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Organisational identity stays independent of models and runtimes. Changing a model does not create a new employee;
          replacing an employee does not erase the position; retiring a position does not erase history.
          Handoffs use structured refs — not conversation dumps. Structural changes need approval.
        </p>
        {brief ? <pre className="page-sub" data-testid="evolution-brief">{brief}</pre> : null}

        <div className="capability-probe" data-testid="evolution-succession">
          <h3>Role continuity / succession</h3>
          <div className="attention-toolbar">
            <label>
              Position
              <select data-testid="evolution-position" value={positionId} onChange={(e) => setPositionId(e.target.value)}>
                <option value="">Select…</option>
                {positions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </label>
            <label>
              Primary
              <select data-testid="evolution-primary" value={primaryId} onChange={(e) => setPrimaryId(e.target.value)}>
                <option value="">Select…</option>
                {activeEmployees.map((e) => <option key={e.id} value={e.id}>{e.name || e.title}</option>)}
              </select>
            </label>
            <label>
              Backup
              <select data-testid="evolution-backup" value={backupId} onChange={(e) => setBackupId(e.target.value)}>
                <option value="">Select…</option>
                {activeEmployees.map((e) => <option key={e.id} value={e.id}>{e.name || e.title}</option>)}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !positionId}
              data-testid="evolution-save-plan"
              onClick={() => void run(() => window.mmg.workforce.evolutionUpsertSuccession({
                positionId,
                primaryEmployeeId: primaryId || undefined,
                backupEmployeeIds: backupId ? [backupId] : [],
                requiredCapabilities: ['code'],
              }))}
            >
              Save succession plan
            </button>
          </div>
          <ul data-testid="evolution-plans">
            {plans.map((plan) => (
              <li key={plan.id}>
                {plan.title} · primary {plan.primaryEmployeeId ?? 'unset'} · backups {plan.backups.length}
                {plan.backups[0] ? (
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    data-testid={`evolution-activate-${plan.id}`}
                    onClick={() => void run(() => window.mmg.workforce.evolutionActivateBackup({
                      planId: plan.id,
                      backupEmployeeId: plan.backups[0]!.employeeId,
                    }))}
                  >
                    Activate backup
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>

        <div className="capability-probe" data-testid="evolution-handoff">
          <h3>Handoff preview / pending transfers</h3>
          <div className="attention-toolbar">
            <button
              type="button"
              className="btn"
              disabled={busy || !positionId || !primaryId || !backupId}
              data-testid="evolution-preview-handoff"
              onClick={() => void run(() => window.mmg.workforce.evolutionPreviewHandoff({
                positionId,
                fromEmployeeId: primaryId,
                toEmployeeId: backupId,
              }))}
            >
              Preview handoff
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || !selectedHandoff}
              data-testid="evolution-verify-handoff"
              onClick={() => void run(() => window.mmg.workforce.evolutionVerifyHandoff({
                handoffId: selectedHandoff!.id,
                capabilityTestPassedIds: ['manual-verify'],
              }))}
            >
              Verify readiness
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || !selectedHandoff}
              data-testid="evolution-start-handoff"
              onClick={() => void run(() => window.mmg.workforce.evolutionStartHandoff({ handoffId: selectedHandoff!.id }))}
            >
              Start transfer
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || !selectedHandoff}
              data-testid="evolution-interrupt-handoff"
              onClick={() => void run(() => window.mmg.workforce.evolutionInterruptHandoff({ handoffId: selectedHandoff!.id, note: 'Interrupted for recovery test' }))}
            >
              Interrupt
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || !selectedHandoff}
              data-testid="evolution-resume-handoff"
              onClick={() => void run(() => window.mmg.workforce.evolutionResumeHandoff({ handoffId: selectedHandoff!.id }))}
            >
              Resume
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || !selectedHandoff}
              data-testid="evolution-complete-handoff"
              onClick={() => void run(() => window.mmg.workforce.evolutionCompleteHandoff({ handoffId: selectedHandoff!.id }))}
            >
              Complete
            </button>
          </div>
          {selectedHandoff ? (
            <div data-testid="evolution-handoff-detail">
              <p className="page-sub">
                {selectedHandoff.fromEmployeeId} → {selectedHandoff.toEmployeeId} · {selectedHandoff.status}
                {selectedHandoff.readiness ? ` · ready=${selectedHandoff.readiness.ready}` : ''}
              </p>
              <ul data-testid="evolution-handoff-refs">
                {selectedHandoff.refs.slice(0, 12).map((ref) => (
                  <li key={`${ref.kind}-${ref.ref}`}>[{ref.kind}] {ref.title ?? ref.ref}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="page-sub">No handoff yet.</p>
          )}
          {resumeText ? <pre className="page-sub" data-testid="evolution-resume-brief">{resumeText}</pre> : null}
        </div>

        <div className="capability-probe" data-testid="evolution-restructure">
          <h3>Proposed restructuring / capability impact</h3>
          <div className="attention-toolbar">
            <button type="button" className="btn" disabled={busy} data-testid="evolution-scan" onClick={() => void run(() => window.mmg.workforce.evolutionScan())}>
              Scan for evolution proposals
            </button>
            {primaryId ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                data-testid="evolution-replace-model"
                onClick={() => void run(() => window.mmg.workforce.evolutionReplaceModel({
                  employeeId: primaryId,
                  providerId: activeEmployees.find((e) => e.id === primaryId)?.preferredProviderId || 'mock',
                  modelId: 'successor-model',
                }))}
              >
                Replace model (same employee)
              </button>
            ) : null}
          </div>
          <ul data-testid="evolution-proposals">
            {proposals.map((proposal) => (
              <li key={proposal.id}>
                [{proposal.status}] {proposal.title}
                <small> Impact: {proposal.capabilityImpact.join(', ') || 'n/a'}</small>
                {proposal.status === 'proposed' ? (
                  <>
                    <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.evolutionDecide({ proposalId: proposal.id, decision: 'approve' }))}>Approve</button>
                    <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.evolutionDecide({ proposalId: proposal.id, decision: 'reject', reason: 'Not now' }))}>Reject</button>
                  </>
                ) : null}
                {proposal.status === 'approved' ? (
                  <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.evolutionApply({ proposalId: proposal.id }))}>Draft workforce proposal</button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>

        <div className="capability-probe" data-testid="evolution-history">
          <h3>Organisational history</h3>
          <ul>
            {(store?.continuity ?? []).slice(0, 12).map((event) => (
              <li key={event.id}>{event.at}: {event.kind} — {event.note}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
