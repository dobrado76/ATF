import { useEffect, useState } from 'react';
import type { CausalExperiment, CausalExperimentStore } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

export function CausalExperimentsPanel() {
  const [store, setStore] = useState<CausalExperimentStore | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.causalList() as {
      ok: boolean;
      store?: CausalExperimentStore;
    };
    if (result.ok) {
      setStore(result.store ?? null);
      if (!selectedId && result.store?.experiments[0]) setSelectedId(result.store.experiments[0].id);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as { ok: boolean; message?: string; experiment?: CausalExperiment };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      if (result.experiment) setSelectedId(result.experiment.id);
      await load();
      return result;
    } finally {
      setBusy(false);
    }
  };

  const experiments = store?.experiments ?? [];
  const selected = experiments.find((item) => item.id === selectedId) ?? experiments[0] ?? null;

  return (
    <section className="panel panel-titled" data-testid="causal-experiments">
      <div className="panel-titlebar">
        <h2>Causal experiments</h2>
        <span className="topbar-meta" data-testid="causal-meta">
          {experiments.length ? `${experiments.length} experiment(s)` : 'No experiments yet'}
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Evaluate whether interventions genuinely improved outcomes — separate from ordinary task execution.
          Observational results are not causal proof. Success metrics lock before results. Advisor does not replace statistics.
        </p>

        <div className="attention-toolbar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-testid="causal-create-product"
            onClick={() => void run(() => window.mmg.workforce.causalCreate({
              title: 'Workflow change impact',
              hypothesis: 'Change reduces manual effort without harming quality',
              intervention: 'Proposed workflow / product change',
              kind: 'product',
              budgetUsd: 5,
            }))}
          >
            Propose product experiment
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="causal-create-model"
            onClick={() => void run(() => window.mmg.workforce.causalCreate({
              title: 'Model comparison',
              hypothesis: 'Candidate model improves verified rate at equal tools/permissions',
              intervention: 'Swap preferred model under controlled inputs',
              kind: 'model',
              method: 'controlled_benchmark',
              budgetUsd: 8,
            }))}
          >
            Propose model comparison
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="causal-fixture"
            onClick={() => void run(() => window.mmg.workforce.causalFixtureDemo())}
          >
            Run fixture demo
          </button>
        </div>

        <div className="capability-probe" data-testid="causal-list">
          <h3>Experiments</h3>
          {experiments.length === 0 ? (
            <p className="page-sub">None yet.</p>
          ) : (
            <ul className="workforce-assignment-list">
              {experiments.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <button type="button" className="btn" data-testid={`causal-select-${item.id}`} onClick={() => setSelectedId(item.id)}>
                    {item.title}
                  </button>
                  <small>{item.status} · {item.method.replaceAll('_', ' ')} · spent ${item.spentUsd.toFixed(2)}/${item.budgetUsd.toFixed(2)}</small>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selected ? (
          <div className="capability-probe" data-testid="causal-detail">
            <h3>{selected.title}</h3>
            <p className="page-sub"><strong>Hypothesis:</strong> {selected.hypothesis}</p>
            <p className="page-sub"><strong>Baseline:</strong> {selected.baselineDescription}</p>
            <p className="page-sub"><strong>Control:</strong> {selected.controlDescription}</p>
            <p className="page-sub"><strong>Treatment:</strong> {selected.treatmentDescription}</p>
            <p className="page-sub"><strong>Intervention:</strong> {selected.intervention}</p>

            <h4>Outcome metrics</h4>
            <ul data-testid="causal-metrics">
              {selected.outcomeMeasures.map((m) => (
                <li key={m.id}>
                  {m.primary ? '★ ' : ''}{m.name} ({m.unit}, {m.direction}, MME={m.minimumMeaningfulEffect})
                </li>
              ))}
            </ul>

            <p className="page-sub">Cost: ${selected.spentUsd.toFixed(2)} / ${selected.budgetUsd.toFixed(2)}</p>

            {selected.results ? (
              <div data-testid="causal-results">
                <h4>Results</h4>
                <p className="page-sub">
                  Claim: {selected.results.causalClaim.replaceAll('_', ' ')} ·
                  conclusive={String(selected.results.conclusive)} ·
                  n={selected.results.sampleSize} ·
                  Δ={selected.results.effectEstimate} {selected.results.effectUnit} ·
                  uncertainty={selected.results.uncertainty}
                </p>
                <p className="page-sub">{selected.results.confidenceNote}</p>
                <p className="page-sub">Limitations: {selected.results.limitations.join('; ')}</p>
              </div>
            ) : null}

            {selected.advisor ? (
              <div data-testid="causal-advisor">
                <h4>Advisor</h4>
                <p className="page-sub">{selected.advisor.text}</p>
              </div>
            ) : null}

            {selected.decision ? (
              <p className="page-sub" data-testid="causal-decision">
                Decision: {selected.decision} — {selected.decisionNote}
                {selected.followUp ? ` Follow-up: ${selected.followUp}` : ''}
              </p>
            ) : null}

            <div className="attention-toolbar">
              {selected.status === 'draft' ? (
                <button type="button" className="btn" disabled={busy} data-testid="causal-approve" onClick={() => void run(() => window.mmg.workforce.causalTransition({ experimentId: selected.id, status: 'approved' }))}>
                  Approve & lock protocol
                </button>
              ) : null}
              {selected.status === 'approved' || selected.status === 'paused' ? (
                <button type="button" className="btn" disabled={busy} data-testid="causal-run" onClick={() => void run(() => window.mmg.workforce.causalTransition({ experimentId: selected.id, status: 'running' }))}>
                  Start / resume
                </button>
              ) : null}
              {selected.status === 'running' ? (
                <button type="button" className="btn" disabled={busy} data-testid="causal-analyse" onClick={() => void run(() => window.mmg.workforce.causalAnalyse({ experimentId: selected.id }))}>
                  Analyse
                </button>
              ) : null}
              {selected.results && !selected.decision ? (
                <>
                  <button type="button" className="btn" disabled={busy} data-testid="causal-decide-hold" onClick={() => void run(() => window.mmg.workforce.causalDecide({ experimentId: selected.id, decision: 'inconclusive_hold', note: 'Hold — evidence not conclusive enough' }))}>
                    Hold (inconclusive)
                  </button>
                  <button type="button" className="btn" disabled={busy} data-testid="causal-decide-adopt" onClick={() => void run(() => window.mmg.workforce.causalDecide({ experimentId: selected.id, decision: selected.results?.observationalOnly ? 'iterate' : 'adopt', note: selected.results?.observationalOnly ? 'provisional observational follow-up' : 'Adopt under stated assumptions' }))}>
                    Record decision
                  </button>
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
