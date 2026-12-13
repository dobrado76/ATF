import { useEffect, useState } from 'react';
import type { AutonomyCampaign, AutonomyLabStore, CampaignReport } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

export function AutonomyLabPanel() {
  const [store, setStore] = useState<AutonomyLabStore | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.autonomyLabOverview() as {
      ok: boolean;
      store?: AutonomyLabStore;
    };
    if (result.ok) {
      setStore(result.store ?? null);
      if (!selectedId && result.store?.campaigns[0]) setSelectedId(result.store.campaigns[0].id);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as {
        ok: boolean;
        message?: string;
        campaign?: AutonomyCampaign;
        reportSummary?: string;
      };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      if (result.campaign) setSelectedId(result.campaign.id);
      await load();
      return result;
    } finally {
      setBusy(false);
    }
  };

  const campaigns = store?.campaigns ?? [];
  const selected = campaigns.find((c) => c.id === selectedId) ?? campaigns[0] ?? null;
  const report: CampaignReport | undefined = store?.reports.find((r) => r.campaignId === selected?.id) ?? store?.reports[0];

  return (
    <section className="panel panel-titled" data-testid="autonomy-lab">
      <div className="panel-titlebar">
        <h2>Autonomy Lab</h2>
        <span className="topbar-meta" data-testid="autonomy-lab-meta">
          {campaigns.length} campaign(s) · {store?.reports.length ?? 0} report(s)
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Measure useful outcomes and operational independence — not message, task, proposal or model-call counts.
          Modes: deterministic simulation ($0), accelerated live (simulated days ≠ real time), real-world campaign (claim duration only if elapsed).
          Simulated tests never silently become live execution.
        </p>

        <div className="attention-toolbar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-testid="autonomy-lab-acceptance"
            onClick={() => void run(() => window.mmg.workforce.autonomyLabAcceptanceDemo())}
          >
            Run acceptance demo
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="autonomy-lab-create-sim"
            onClick={() => void run(() => window.mmg.workforce.autonomyLabCreate({
              mode: 'deterministic_simulation',
              title: 'Short deterministic campaign',
              plannedDurationDays: 3,
              budgetUsd: 5,
            }))}
          >
            New simulation
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="autonomy-lab-create-live"
            onClick={() => void run(() => window.mmg.workforce.autonomyLabCreate({
              mode: 'accelerated_live',
              title: 'Accelerated live evaluation',
              plannedDurationDays: 3,
              budgetUsd: 8,
            }))}
          >
            New accelerated live
          </button>
        </div>

        <div className="capability-probe" data-testid="autonomy-lab-list">
          <h3>Campaigns</h3>
          {campaigns.length === 0 ? (
            <p className="page-sub">None yet — run the acceptance demo or create a short campaign.</p>
          ) : (
            <ul className="workforce-assignment-list">
              {campaigns.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <button
                    type="button"
                    className="btn"
                    data-testid={`autonomy-lab-select-${item.id}`}
                    onClick={() => setSelectedId(item.id)}
                  >
                    {item.spec.title}
                  </button>
                  <small>
                    {item.mode.replaceAll('_', ' ')} · {item.status} · day {item.simulatedDay} · ${item.spentUsd.toFixed(2)}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selected ? (
          <div className="capability-probe" data-testid="autonomy-lab-detail">
            <h3>{selected.spec.title}</h3>
            <p className="page-sub"><strong>Objective:</strong> {selected.spec.strategicObjective}</p>
            <p className="page-sub">
              Budget ${selected.spentUsd.toFixed(2)} / ${selected.spec.budgetUsd.toFixed(2)} ·
              isolation={String(selected.isolatedLibrary)} ·
              productionWritesForbidden={String(selected.productionWritesForbidden)}
            </p>
            {selected.planning ? (
              <p className="page-sub" data-testid="autonomy-lab-strategy"><strong>Strategy:</strong> {selected.planning.strategy}</p>
            ) : null}

            <h4>Metrics</h4>
            <ul data-testid="autonomy-lab-metrics">
              {(selected.dimensionScores.length ? selected.dimensionScores : report?.dimensionScores ?? []).map((d) => (
                <li key={d.dimension}>{d.dimension.replaceAll('_', ' ')}: {d.score} — {d.note}</li>
              ))}
            </ul>

            <h4>Interventions</h4>
            <ul data-testid="autonomy-lab-interventions">
              {selected.interventions.length === 0 ? (
                <li>None</li>
              ) : (
                selected.interventions.map((i) => (
                  <li key={i.id}>{i.kind.replaceAll('_', ' ')} ({i.impact.replaceAll('_', ' ')}) — {i.summary}</li>
                ))
              )}
            </ul>

            {selected.productSelfDev ? (
              <p className="page-sub" data-testid="autonomy-lab-product">
                Product self-dev: approved={String(selected.productSelfDev.approved)} verified={String(selected.productSelfDev.verified)}
                {selected.productSelfDev.resultNote ? ` — ${selected.productSelfDev.resultNote}` : ''}
              </p>
            ) : null}

            <div className="attention-toolbar">
              {selected.status === 'draft' || selected.status === 'awaiting_approval' ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  data-testid="autonomy-lab-start"
                  onClick={() => void run(() => window.mmg.workforce.autonomyLabStart({
                    campaignId: selected.id,
                    approve: true,
                  }))}
                >
                  Approve & start
                </button>
              ) : null}
              {selected.status === 'running' ? (
                <button type="button" className="btn" disabled={busy} data-testid="autonomy-lab-pause" onClick={() => void run(() => window.mmg.workforce.autonomyLabPause({ campaignId: selected.id }))}>
                  Pause
                </button>
              ) : null}
              {selected.status === 'paused' ? (
                <button type="button" className="btn" disabled={busy} data-testid="autonomy-lab-resume" onClick={() => void run(() => window.mmg.workforce.autonomyLabResume({ campaignId: selected.id }))}>
                  Resume
                </button>
              ) : null}
              {!['completed', 'cancelled'].includes(selected.status) ? (
                <button type="button" className="btn" disabled={busy} data-testid="autonomy-lab-cancel" onClick={() => void run(() => window.mmg.workforce.autonomyLabCancel({ campaignId: selected.id, reason: 'Operator cancel' }))}>
                  Cancel
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {report ? (
          <div className="capability-probe" data-testid="autonomy-lab-report">
            <h3>Final report</h3>
            <p className="page-sub">{report.executiveSummary}</p>
            <p className="page-sub">
              Claimed real-world days: {report.claimedRealWorldDays} (actual calendar {report.actualCalendarDays})
            </p>
            <ul>
              {report.verifiedDeliverables.map((d) => <li key={d}>✓ {d}</li>)}
            </ul>
          </div>
        ) : null}

        <div className="capability-probe" data-testid="autonomy-lab-history">
          <h3>Historical comparisons</h3>
          {(store?.comparisons ?? []).length === 0 ? (
            <p className="page-sub">None yet.</p>
          ) : (
            <ul>
              {(store?.comparisons ?? []).slice(0, 5).map((c) => (
                <li key={c.id}>
                  {c.comparable ? 'Comparable' : 'Not comparable'}: {c.trends.map((t) => `${t.metric} ${t.direction}`).join('; ') || c.incomparabilityReason}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
