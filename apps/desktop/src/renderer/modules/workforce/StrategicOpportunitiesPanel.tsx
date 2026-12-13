import { useEffect, useState } from 'react';
import type { StrategicOpportunity, StrategicOpportunityStore } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

export function StrategicOpportunitiesPanel() {
  const [store, setStore] = useState<StrategicOpportunityStore | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.opportunitiesList() as {
      ok: boolean;
      store?: StrategicOpportunityStore;
    };
    if (result.ok) {
      setStore(result.store ?? null);
      if (!selectedId && result.store?.opportunities[0]) setSelectedId(result.store.opportunities[0].id);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as { ok: boolean; message?: string; opportunity?: StrategicOpportunity };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      if (result.opportunity) setSelectedId(result.opportunity.id);
      await load();
      return result;
    } finally {
      setBusy(false);
    }
  };

  const ranked = [...(store?.opportunities ?? [])].sort((a, b) => b.rankScore - a.rankScore);
  const selected = ranked.find((item) => item.id === selectedId) ?? ranked[0] ?? null;

  return (
    <section className="panel panel-titled" data-testid="strategic-opportunities">
      <div className="panel-titlebar">
        <h2>Strategic opportunities</h2>
        <span className="topbar-meta" data-testid="opportunities-meta">
          {ranked.length ? `${ranked.length} candidate(s)` : 'No candidates yet'}
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Selective, evidence-backed initiatives the organisation could pursue next — not endless brainstorming.
          Observations are distinguished from speculation. Advisor may challenge; cannot authorise.
          Promote into planning or Product Evolution for governed execution.
        </p>

        <div className="attention-toolbar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-testid="opportunities-scan"
            onClick={() => void run(() => window.mmg.workforce.opportunitiesScan())}
          >
            Scan for opportunities
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="opportunities-fixture"
            onClick={() => void run(() => window.mmg.workforce.opportunitiesFixtureDemo())}
          >
            Run org scan demo
          </button>
        </div>

        <div className="capability-probe" data-testid="opportunities-list">
          <h3>Ranked candidates</h3>
          {ranked.length === 0 ? (
            <p className="page-sub">No opportunities yet. Run a scan.</p>
          ) : (
            <ul className="workforce-assignment-list">
              {ranked.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <button type="button" className="btn" data-testid={`opportunity-select-${item.id}`} onClick={() => setSelectedId(item.id)}>
                    {item.title}
                  </button>
                  <small>
                    {item.stage} · {item.horizon} · rank {item.rankScore} · {item.source.replaceAll('_', ' ')}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selected ? (
          <div className="capability-probe" data-testid="opportunity-detail">
            <h3>{selected.title}</h3>
            <p className="page-sub">Alignment: {selected.strategicAlignment}</p>
            <p className="page-sub">Uncertainty: {selected.evaluation?.uncertainty ?? 'n/a'} · Expected value: {selected.evaluation?.expectedValueNote}</p>

            <h4>Evidence</h4>
            <ul data-testid="opportunity-evidence">
              {selected.evidence.map((item) => (
                <li key={`${item.ref}-${item.kind}`}>
                  [{item.claimKind}] {item.kind}: {item.ref}{item.note ? ` — ${item.note}` : ''}
                </li>
              ))}
            </ul>

            <h4>Required capabilities</h4>
            <p className="page-sub">{selected.requiredCapabilities.join(', ') || 'None listed'}</p>

            {selected.advisorAssessment ? (
              <div data-testid="opportunity-advisor">
                <h4>Advisor assessment</h4>
                <p className="page-sub">{selected.advisorAssessment}</p>
              </div>
            ) : null}

            <div className="attention-toolbar">
              <button type="button" className="btn" disabled={busy} data-testid="opportunity-advance" onClick={() => void run(() => window.mmg.workforce.opportunitiesAdvance({ opportunityId: selected.id }))}>
                Advance stage
              </button>
              <button type="button" className="btn" disabled={busy} data-testid="opportunity-approve" onClick={() => void run(() => window.mmg.workforce.opportunitiesDecide({ opportunityId: selected.id, decision: 'approve' }))}>
                Approve
              </button>
              <button type="button" className="btn" disabled={busy} data-testid="opportunity-defer" onClick={() => void run(() => window.mmg.workforce.opportunitiesDecide({ opportunityId: selected.id, decision: 'defer', deferredUntil: new Date(Date.now() + 86400000 * 14).toISOString() }))}>
                Defer
              </button>
              <button type="button" className="btn" disabled={busy} data-testid="opportunity-reject" onClick={() => void run(() => window.mmg.workforce.opportunitiesDecide({ opportunityId: selected.id, decision: 'reject', reason: 'Not strategically aligned now' }))}>
                Reject
              </button>
              <button type="button" className="btn" disabled={busy} data-testid="opportunity-promote-planning" onClick={() => void run(() => window.mmg.workforce.opportunitiesPromotePlanning({ opportunityId: selected.id }))}>
                Promote to planning
              </button>
              <button type="button" className="btn" disabled={busy} data-testid="opportunity-promote-pe" onClick={() => void run(() => window.mmg.workforce.opportunitiesPromoteProduct({ opportunityId: selected.id }))}>
                Promote to Product Evolution
              </button>
            </div>

            <h4>History</h4>
            <ul data-testid="opportunity-history">
              {selected.history.map((item, index) => (
                <li key={`${item.at}-${index}`}>{item.at}: {item.event}{item.note ? ` — ${item.note}` : ''}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {store?.scans[0] ? (
          <p className="page-sub" data-testid="opportunity-last-scan">
            Last scan: kept {store.scans[0].kept}/{store.scans[0].generated}; skipped dupes {store.scans[0].skippedDuplicates}, rejected {store.scans[0].skippedRejected}, irrelevant {store.scans[0].skippedIrrelevant}.
          </p>
        ) : null}
      </div>
    </section>
  );
}
