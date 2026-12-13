import { useEffect, useState } from 'react';
import type { InstitutionalResilienceStore, ResilienceIncident } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

export function ResilienceRecoveryPanel() {
  const [store, setStore] = useState<InstitutionalResilienceStore | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.resilienceOverview() as {
      ok: boolean;
      store?: InstitutionalResilienceStore;
    };
    if (result.ok) {
      setStore(result.store ?? null);
      if (!selectedId && result.store?.incidents[0]) setSelectedId(result.store.incidents[0].id);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as { ok: boolean; message?: string; incident?: ResilienceIncident };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      if (result.incident) setSelectedId(result.incident.id);
      await load();
      return result;
    } finally {
      setBusy(false);
    }
  };

  const incidents = store?.incidents ?? [];
  const open = incidents.filter((i) => !['recovered', 'dismissed'].includes(i.status));
  const selected = incidents.find((i) => i.id === selectedId) ?? open[0] ?? null;
  const jobs = store?.jobs ?? [];
  const findings = (store?.integrityFindings ?? []).filter((f) => !f.resolvedAt);
  const backups = store?.backups ?? [];
  const plans = store?.deploymentPlans ?? [];

  return (
    <section className="panel panel-titled" data-testid="resilience-recovery">
      <div className="panel-titlebar">
        <h2>Resilience & recovery</h2>
        <span className="topbar-meta" data-testid="resilience-meta">
          {open.length} incident(s) · {jobs.length} job(s)
          {store?.supervisorSnapshot ? ` · ${store.supervisorSnapshot.running ? 'supervisor up' : 'supervisor down'}` : ''}
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Survive process, provider and execution failures without losing authoritative knowledge or duplicating consequential work.
          Restart does not repair corruption. Fault demos use isolated fixtures — they do not crash this live instance.
        </p>

        <div className="attention-toolbar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-testid="resilience-fault-demo"
            onClick={() => void run(() => window.mmg.workforce.resilienceFaultDemo())}
          >
            Run fault-injection demo
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="resilience-integrity"
            onClick={() => void run(() => window.mmg.workforce.resilienceIntegrityCheck())}
          >
            Integrity check
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="resilience-backup"
            onClick={() => void run(() => window.mmg.workforce.resilienceRecordBackup())}
          >
            Capture backup status
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="resilience-deploy-plan"
            onClick={() => void run(() => window.mmg.workforce.resilienceStartDeployPlan({}))}
          >
            Start deploy plan
          </button>
        </div>

        <div className="capability-probe" data-testid="resilience-health">
          <h3>System health</h3>
          <p className="page-sub" data-testid="resilience-supervisor">
            Supervisor: {store?.supervisorSnapshot?.message ?? 'Unknown'}
            {store?.supervisorSnapshot
              ? ` (owned=${String(store.supervisorSnapshot.supervisorOwned)}, canRestart=${String(store.supervisorSnapshot.canRestart)})`
              : ''}
          </p>
          <p className="page-sub">
            Policy: restart≠heal · caches≠authoritative · no silent delete · no live fault injection
          </p>
        </div>

        <div className="capability-probe" data-testid="resilience-incidents">
          <h3>Active incidents</h3>
          {open.length === 0 ? (
            <p className="page-sub">None open.</p>
          ) : (
            <ul className="workforce-assignment-list">
              {open.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <button
                    type="button"
                    className="btn"
                    data-testid={`resilience-select-${item.id}`}
                    onClick={() => setSelectedId(item.id)}
                  >
                    {item.title}
                  </button>
                  <small>{item.domain.replaceAll('_', ' ')} · {item.retryClass.replaceAll('_', ' ')} · {item.severity}</small>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="capability-probe" data-testid="resilience-jobs">
          <h3>Recoverable jobs</h3>
          {jobs.length === 0 ? (
            <p className="page-sub">None.</p>
          ) : (
            <ul>
              {jobs.slice(0, 8).map((job) => (
                <li key={job.id}>
                  {job.title} · {job.status} · key {job.idempotencyKey}
                  {job.checkpointRef ? ` · ${job.checkpointRef}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="capability-probe" data-testid="resilience-findings">
          <h3>Integrity findings</h3>
          {findings.length === 0 ? (
            <p className="page-sub">None open.</p>
          ) : (
            <ul>
              {findings.slice(0, 8).map((f) => (
                <li key={f.id}>{f.title} — {f.suggestedRepair}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="capability-probe" data-testid="resilience-backups">
          <h3>Backup status</h3>
          {backups.length === 0 ? (
            <p className="page-sub">No inventory yet.</p>
          ) : (
            <ul>
              {backups.slice(0, 5).map((b) => (
                <li key={b.id}>
                  {b.label} · {b.consistent ? 'consistent' : 'incomplete'} · {b.createdAt}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="capability-probe" data-testid="resilience-deployments">
          <h3>Deployment recovery</h3>
          {plans.length === 0 ? (
            <p className="page-sub">No plans.</p>
          ) : (
            <ul>
              {plans.slice(0, 4).map((plan) => (
                <li key={plan.id}>
                  {plan.id} · recoveryMode={String(plan.recoveryMode)} · rollback={String(plan.rollbackAvailable)}
                  <ul>
                    {plan.gates.map((g) => (
                      <li key={g.gate}>{g.gate.replaceAll('_', ' ')}: {g.status}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selected ? (
          <div className="capability-probe" data-testid="resilience-detail">
            <h3>{selected.title}</h3>
            <p className="page-sub">{selected.summary}</p>
            <p className="page-sub">
              Status: {selected.status} · retry: {selected.retryClass.replaceAll('_', ' ')}
              {selected.restartInsufficient ? ' · restart insufficient' : ''}
            </p>
            <h4>Diagnostics</h4>
            <ul data-testid="resilience-diagnostics">
              {selected.diagnostics.map((line) => <li key={line}>{line}</li>)}
            </ul>
            <h4>Recovery actions</h4>
            <ul data-testid="resilience-actions">
              {selected.recoveryActions.map((line) => <li key={line}>{line}</li>)}
            </ul>
            <div className="attention-toolbar">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || selected.status === 'recovered'}
                data-testid="resilience-recover"
                onClick={() => void run(() => window.mmg.workforce.resilienceRecoverIncident({
                  incidentId: selected.id,
                  note: 'Operator confirmed recovery',
                }))}
              >
                Mark recovered
              </button>
            </div>
          </div>
        ) : null}

        <div className="capability-probe" data-testid="resilience-history">
          <h3>Recent incidents</h3>
          <ul>
            {incidents.slice(0, 10).map((item) => (
              <li key={`hist-${item.id}`}>
                {item.detectedAt}: [{item.domain}] {item.title} — {item.status}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
