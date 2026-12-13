import { useState } from 'react';
import { flashStatus } from '../../state/statusBar';

type RunSummary = {
  id: string;
  mode: string;
  passed: number;
  failed: number;
  blocked: number;
  results: Array<{
    employeeId: string;
    templateKey: string;
    checkId: string;
    outcome: string;
    failureReason?: string;
    runtime?: { providerId?: string; modelId?: string };
  }>;
};

/**
 * Opt-in Workforce Health Check. Simulated is the default and costs nothing.
 * Live mode is intentionally not started from this panel yet — dry-run only explains the gate.
 */
export function HealthCheckPanel({
  selectedEmployeeId,
}: {
  selectedEmployeeId?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string>('');
  const [run, setRun] = useState<RunSummary | null>(null);

  const dryRun = async () => {
    setBusy(true);
    try {
      const result = await window.mmg.workforce.capabilityPreview({
        mode: 'simulated',
        scope: selectedEmployeeId ? 'employee' : 'workforce',
        ...(selectedEmployeeId ? { employeeId: selectedEmployeeId } : {}),
      }) as { ok: boolean; message?: string };
      setPreview(result.message ?? '');
      flashStatus(result.message ?? (result.ok ? 'Preview ready.' : 'Preview failed.'), result.ok ? 'info' : 'warning');
    } finally {
      setBusy(false);
    }
  };

  const runSimulated = async () => {
    setBusy(true);
    try {
      const result = await window.mmg.workforce.capabilityRunSimulated({
        scope: selectedEmployeeId ? 'employee' : 'workforce',
        ...(selectedEmployeeId ? { employeeId: selectedEmployeeId } : {}),
      }) as { ok: boolean; message?: string; run?: RunSummary };
      if (!result.ok || !result.run) {
        flashStatus(result.message ?? 'Health Check failed.', 'warning');
        return;
      }
      setRun(result.run);
      flashStatus(result.message ?? 'Health Check finished.', 'success');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel panel-titled" data-testid="workforce-health-check" style={{ marginTop: 16 }}>
      <div className="panel-titlebar">
        <h3>Workforce Health Check</h3>
        <span className="topbar-meta">Simulated · $0</span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          Verifies that employees can perform useful work. A green result means an observable task succeeded, not merely that a provider responded.
          Live evaluation stays off until you confirm it separately; this panel runs the simulated pipeline only.
        </p>
        <div className="button-row">
          <button type="button" className="btn" disabled={busy} onClick={() => void dryRun()}>Dry-run preview</button>
          <button
            type="button"
            className="btn primary"
            data-testid="workforce-health-run-simulated"
            disabled={busy}
            onClick={() => void runSimulated()}
          >
            Manual run
          </button>
        </div>
        {preview ? <p className="page-sub" role="status">{preview}</p> : null}
        {run ? (
          <div data-testid="workforce-health-results" style={{ marginTop: 12 }}>
            <p>
              <strong>{run.passed}</strong> passed · <strong>{run.blocked}</strong> blocked · <strong>{run.failed}</strong> failed
            </p>
            <ul className="workforce-assignment-list">
              {run.results.map((item) => (
                <li key={`${item.employeeId}-${item.checkId}`} className="workforce-assignment-row">
                  <span>{item.templateKey} · {item.checkId}</span>
                  <small>{item.outcome}{item.failureReason ? ` — ${item.failureReason}` : ''}</small>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
