import { useEffect, useState } from 'react';
import type { SpineTrail, UnifiedOperationsOverview } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

function SignalList({
  title,
  testId,
  items,
}: {
  title: string;
  testId: string;
  items: Array<{ id: string; title: string; severity?: string }>;
}) {
  return (
    <div className="capability-probe" data-testid={testId}>
      <h4>{title}</h4>
      {items.length ? (
        <ul className="workforce-assignment-list">
          {items.map((item) => (
            <li key={item.id} className="workforce-assignment-row">
              <span>{item.title}</span>
              {item.severity ? <small>{item.severity}</small> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="page-sub">None right now.</p>
      )}
    </div>
  );
}

export function UnifiedOperationsPanel({
  onFocusWork,
}: {
  onFocusWork?: () => void;
}) {
  const [overview, setOverview] = useState<UnifiedOperationsOverview | null>(null);
  const [trails, setTrails] = useState<SpineTrail[]>([]);
  const [request, setRequest] = useState('Find the most valuable thing we should work on next.');
  const [preview, setPreview] = useState('');
  const [routeNotes, setRouteNotes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.intelligenceOverview() as {
      ok: boolean;
      overview?: UnifiedOperationsOverview;
      trails?: SpineTrail[];
      message?: string;
    };
    if (result.ok) {
      setOverview(result.overview ?? null);
      setTrails(result.trails ?? []);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as { ok: boolean; message?: string };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      await load();
      return result;
    } finally {
      setBusy(false);
    }
  };

  const rel = overview?.reliability;
  const perf = overview?.performance;

  return (
    <section className="panel panel-titled" data-testid="unified-operations">
      <div className="panel-titlebar">
        <h2>Operations</h2>
        <span className="topbar-meta" data-testid="unified-operations-meta">
          {rel
            ? `${rel.openAttentionCritical} critical · ${perf?.openWorkSpecs ?? 0} open work · ${perf?.awaitingApproval ?? 0} approvals · ${rel.verifiedDeliveries} verified`
            : 'Loading…'}
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Compact view across Attention, Work Engine, approvals, learning and Product Evolution.
          Drill into the panels below for detail — this is not a second task system.
        </p>

        <div className="attention-toolbar">
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="unified-scan"
            onClick={() => void run(() => window.mmg.workforce.intelligenceScan())}
          >
            Scan attention
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="unified-record-learning"
            onClick={() => void run(() => window.mmg.workforce.intelligenceRecordLearning())}
          >
            Record learning from deliveries
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="unified-fixture-demo"
            onClick={() => void run(() => window.mmg.workforce.intelligenceFixtureDemo())}
          >
            Run fixture lifecycle demo
          </button>
          {onFocusWork ? (
            <button type="button" className="btn" onClick={onFocusWork}>
              Open Work Engine
            </button>
          ) : null}
        </div>

        {overview ? (
          <div className="workforce-org-stack" data-testid="unified-overview-grid">
            <SignalList title="Needs attention" testId="unified-needs-attention" items={overview.needsAttention} />
            <SignalList title="In progress" testId="unified-in-progress" items={overview.inProgress} />
            <SignalList title="Blocked" testId="unified-blocked" items={overview.blocked} />
            <SignalList title="Awaiting approval" testId="unified-awaiting-approval" items={overview.awaitingApproval} />
            <SignalList title="Recently completed" testId="unified-recently-completed" items={overview.recentlyCompleted} />
            <SignalList title="Recommended next" testId="unified-recommendations" items={overview.recommendations} />
          </div>
        ) : null}

        {perf ? (
          <div className="capability-probe" data-testid="unified-performance">
            <h3>Performance (multi-signal)</h3>
            <p className="page-sub">{perf.note}</p>
            <ul>
              <li>Verified completions: {perf.verifiedTaskCompletion}</li>
              <li>Open work specs: {perf.openWorkSpecs}</li>
              <li>Attention open: {perf.attentionOpen}</li>
              <li>Learning lessons: {perf.learningLessons}</li>
              <li>Product proposals open: {perf.productProposalsOpen}</li>
              <li>Recent model cost (specs): ${perf.modelCostUsdRecent}</li>
              <li>Human interventions open: {perf.humanInterventionRequired}</li>
            </ul>
            {perf.objectiveProgressNotes.map((line) => (
              <p key={line} className="page-sub">{line}</p>
            ))}
          </div>
        ) : null}

        <div className="capability-probe" data-testid="unified-executive">
          <h3>Executive request</h3>
          <p className="page-sub">
            Routes to the same Work Engine as Ask the workforce — no parallel execution path.
          </p>
          <label className="field">
            <span>Desired outcome</span>
            <textarea
              rows={3}
              value={request}
              onChange={(event) => setRequest(event.target.value)}
              data-testid="unified-executive-request"
            />
          </label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !request.trim()}
            data-testid="unified-executive-run"
            onClick={() => void run(async () => {
              const result = await window.mmg.workforce.intelligenceExecutive({
                request: request.trim(),
              }) as {
                ok: boolean;
                previewMarkdown?: string;
                route?: { intent: string; notes: string[]; assumptionsToReview: string[]; suggestedPolicy: string };
                message?: string;
              };
              if (result.ok) {
                setPreview(result.previewMarkdown ?? '');
                setRouteNotes([
                  `Intent: ${result.route?.intent ?? 'unknown'} · policy ${result.route?.suggestedPolicy ?? ''}`,
                  ...(result.route?.notes ?? []),
                  ...(result.route?.assumptionsToReview ?? []).map((line) => `Assumption: ${line}`),
                ]);
              }
              return result;
            })}
          >
            Preview via Work Engine
          </button>
          {routeNotes.length ? (
            <ul data-testid="unified-executive-notes">
              {routeNotes.map((line) => <li key={line}>{line}</li>)}
            </ul>
          ) : null}
          {preview ? (
            <pre className="code-block" data-testid="unified-executive-preview">{preview}</pre>
          ) : null}
        </div>

        {trails.length ? (
          <div className="capability-probe" data-testid="unified-trails">
            <h3>Lifecycle trails</h3>
            <p className="page-sub">Correlation only — authoritative work still lives in Work Specs / planning / Attention.</p>
            <ul>
              {trails.slice(0, 8).map((trail) => (
                <li key={trail.id}>
                  {trail.title} · {trail.status} · {trail.links.map((link) => link.stage).join(' → ')}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {overview?.unsupported?.length ? (
          <div className="capability-probe" data-testid="unified-unsupported">
            <h3>Explicitly unsupported</h3>
            <ul>
              {overview.unsupported.map((line) => <li key={line}>{line}</li>)}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
