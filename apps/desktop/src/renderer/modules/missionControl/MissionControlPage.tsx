import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { CapabilityIllustration } from '../../components/CapabilityIllustration';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type TraceSummary = {
  traceId: string;
  title: string;
  state: string;
  outcome: string;
  totalCostUsd: number;
  failedSpanCount: number;
  awaitingApproval: boolean;
  active: boolean;
};

type Health = {
  activeWork: number;
  queuedOrBlocked: number;
  awaitingApproval: number;
  failedOperations: number;
  verifiedOutcomes: number;
  deliveredUnverified: number;
  totalMeasuredCostUsd: number;
  topFindings: Array<{ id: string; severity: string; observation: string; category: string }>;
  note: string;
};

type TraceDetail = {
  traceId: string;
  title: string;
  objective: string;
  outcome: string;
  totalCostUsd: number;
  totalModelCalls: number;
  costProvenance: string;
  spans: Array<{
    spanId: string;
    parentSpanId?: string;
    kind: string;
    name: string;
    status: string;
    durationMs?: number;
    costUsd?: number;
    error?: string;
    notes?: string[];
  }>;
};

type Diagnostics = {
  summary: string;
  findings: Array<{
    id: string;
    severity: string;
    category: string;
    observation: string;
    confidence: string;
    hypotheses: string[];
    suggestedRemediation?: string;
  }>;
  costBySpan: Array<{ spanId: string; name: string; costUsd: number; provenance: string }>;
  handoffCount: number;
  retryCount: number;
};

export function MissionControlPage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TraceDetail | null>(null);
  const [diag, setDiag] = useState<Diagnostics | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!window.mmg?.observability) return;
    const [h, list] = await Promise.all([
      window.mmg.observability.health(),
      window.mmg.observability.listTraces(),
    ]);
    setHealth(h as Health);
    setTraces(list as TraceSummary[]);
  }, []);

  useEffect(() => {
    void reload().catch((err) =>
      flashStatus(err instanceof Error ? err.message : 'Mission Control load failed', 'error'),
    );
  }, [reload]);

  useEffect(() => {
    if (!selectedId || !window.mmg?.observability) {
      setDetail(null);
      setDiag(null);
      return;
    }
    let cancelled = false;
    void Promise.all([
      window.mmg.observability.getTrace(selectedId),
      window.mmg.observability.analyse(selectedId),
    ]).then(([t, d]) => {
      if (cancelled) return;
      setDetail(t as TraceDetail | null);
      setDiag(d as Diagnostics | null);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  return (
    <div className="page">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <PageTitle hint="Live operational telemetry, execution traces, and workflow spans.">
          Mission Control
        </PageTitle>
        <button
          type="button"
          className="kf-icon-btn"
          title="Refresh Mission Control"
          aria-label="Refresh Mission Control"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void reload()
              .then(() => flashStatus('Mission Control refreshed', 'success'))
              .finally(() => setBusy(false));
          }}
        >
          <RefreshCw size={15} className={busy ? 'spin' : undefined} />
        </button>
      </div>

      {health ? (
        <div
          className="panel"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
            gap: 12,
            padding: 12,
            marginBottom: 16,
          }}
        >
          <Stat label="Active work" value={health.activeWork} />
          <Stat label="Awaiting approval" value={health.awaitingApproval} />
          <Stat label="Failed operations" value={health.failedOperations} />
          <Stat label="Verified outcomes" value={health.verifiedOutcomes} />
          <Stat label="Delivered unverified" value={health.deliveredUnverified} />
          <Stat label="Measured cost (USD)" value={Number(Number(health.totalMeasuredCostUsd ?? 0).toFixed(4))} />
        </div>
      ) : null}
      {health ? <p className="page-sub">{health.note}</p> : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(340px, 1.4fr)', gap: 16 }}>
        <section className="panel panel-titled">
          <div className="panel-titlebar">
            <h3>Execution traces</h3>
          </div>
          <div className="panel-titled-body">
            {traces.length === 0 ? (
              <>
                <p className="empty">No Work Specifications to project. Traces appear when work exists.</p>
                <CapabilityIllustration surface="mission_control" />
              </>
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {traces.map((t) => (
                  <li key={t.traceId}>
                    <button
                      type="button"
                      className={`btn${selectedId === t.traceId ? ' primary' : ''}`}
                      style={{ width: '100%', textAlign: 'left', marginBottom: 6 }}
                      onClick={() => setSelectedId(t.traceId)}
                    >
                      <strong>{t.title}</strong>
                      <br />
                      <span className="page-sub">
                        {t.outcome} · ${Number(t.totalCostUsd ?? 0).toFixed(4)}
                        {t.failedSpanCount ? ` · ${t.failedSpanCount} failed spans` : ''}
                        {t.awaitingApproval ? ' · awaiting approval' : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel panel-titled">
          <div className="panel-titlebar">
            <h3>{detail ? detail.title : 'Workflow inspector'}</h3>
          </div>
          <div className="panel-titled-body">
            {!detail ? (
              <p className="empty">Select a trace to inspect spans, cost, and diagnostics.</p>
            ) : (
              <>
                <p className="page-sub">{detail.objective}</p>
                <p>
                  Outcome: <strong>{detail.outcome}</strong> · Cost: $
                  {Number(detail.totalCostUsd ?? 0).toFixed(4)} ({detail.costProvenance}) · Model calls:{' '}
                  {detail.totalModelCalls}
                </p>
                {diag ? (
                  <>
                    <h4>Diagnostics</h4>
                    <p>{diag.summary}</p>
                    <ul>
                      {diag.findings.map((f) => (
                        <li key={f.id}>
                          <strong>[{f.severity}/{f.category}]</strong> {f.observation}
                          <br />
                          <span className="page-sub">
                            Confidence {f.confidence}. {f.hypotheses.join(' ')}
                            {f.suggestedRemediation ? ` Remediation: ${f.suggestedRemediation}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <h4>Spans</h4>
                <ul>
                  {detail.spans.map((s) => (
                    <li key={s.spanId}>
                      <code>{s.kind}</code> {s.name} — {s.status}
                      {s.durationMs != null ? ` · ${Math.round(s.durationMs / 1000)}s` : ''}
                      {s.costUsd != null ? ` · $${Number(s.costUsd).toFixed(4)}` : ''}
                      {s.error ? ` · error: ${s.error}` : ''}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>
      </div>

      {health?.topFindings?.length ? (
        <section className="panel panel-titled" style={{ marginTop: 16 }}>
          <div className="panel-titlebar">
            <h3>Recent operational signals</h3>
          </div>
          <div className="panel-titled-body">
            <ul>
              {health.topFindings.map((f) => (
                <li key={f.id}>
                  <strong>{f.category}</strong> — {f.observation}
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Stat(props: { label: string; value: number }) {
  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 600 }}>{props.value}</div>
      <div className="page-sub">{props.label}</div>
    </div>
  );
}
