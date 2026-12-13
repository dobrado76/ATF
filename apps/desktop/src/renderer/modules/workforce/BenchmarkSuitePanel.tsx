import { useEffect, useState } from 'react';
import type {
  BenchmarkComparison,
  BenchmarkRun,
  BenchmarkScenarioDefinition,
  BenchmarkSuiteStore,
} from '@mmg/domain/workforce';
import { CapabilityIllustration } from '../../components/CapabilityIllustration';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

export function BenchmarkSuitePanel() {
  const [store, setStore] = useState<BenchmarkSuiteStore | null>(null);
  const [scenarios, setScenarios] = useState<BenchmarkScenarioDefinition[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState('');
  const [baselineId, setBaselineId] = useState('');
  const [candidateId, setCandidateId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = (await window.mmg.workforce.benchmarkSuiteOverview()) as {
      ok: boolean;
      store?: BenchmarkSuiteStore;
      scenarios?: BenchmarkScenarioDefinition[];
      message?: string;
    };
    if (!result.ok) return;
    setStore(result.store ?? null);
    setScenarios(result.scenarios ?? []);
    if (!selectedScenarioId && result.scenarios?.[0]) {
      setSelectedScenarioId(result.scenarios[0].id);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = (await task()) as { ok: boolean; message?: string };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const runs = store?.runs ?? [];
  const comparisons = store?.comparisons ?? [];
  const latestComparison: BenchmarkComparison | undefined = comparisons[0];
  const selectedRuns = selectedScenarioId
    ? runs.filter((r) => r.scenarioId === selectedScenarioId)
    : runs;

  return (
    <section className="panel panel-titled" data-testid="benchmark-suite">
      <div className="panel-titlebar">
        <h2>Organisational Benchmark Suite</h2>
        <span className="topbar-meta">
          {scenarios.length} scenarios · {runs.length} run(s)
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Measure whether the organisation achieves business objectives — quality, reliability, cost,
          autonomy, knowledge integrity, coordination, adaptability — not a single intelligence score.
          Deterministic runs are $0 fixtures for regression detection; they do not prove live AI competence.
        </p>

        <div className="attention-toolbar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            data-testid="benchmark-suite-run-all"
            onClick={() => void run(() => window.mmg.workforce.benchmarkSuiteRunDeterministic({ runAll: true }))}
          >
            Run core deterministic suite
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || !selectedScenarioId}
            onClick={() =>
              void run(() =>
                window.mmg.workforce.benchmarkSuiteRunDeterministic({
                  scenarioId: selectedScenarioId,
                  configLabel: 'operator',
                }),
              )
            }
          >
            Run selected scenario
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || !baselineId || !candidateId}
            data-testid="benchmark-suite-compare"
            onClick={() =>
              void run(() =>
                window.mmg.workforce.benchmarkSuiteCompare({
                  baselineRunId: baselineId,
                  candidateRunId: candidateId,
                }),
              )
            }
          >
            Compare baseline vs candidate
          </button>
        </div>

        {scenarios.length === 0 ? (
          <CapabilityIllustration surface="benchmark_suite" />
        ) : (
          <>
            <label className="page-sub">
              Scenario{' '}
              <select
                value={selectedScenarioId}
                onChange={(e) => setSelectedScenarioId(e.target.value)}
                data-testid="benchmark-suite-scenario"
              >
                {scenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.family}] {s.title}
                  </option>
                ))}
              </select>
            </label>

            <h3>Runs (measured)</h3>
            {selectedRuns.length === 0 ? (
              <p className="empty">No measured runs yet for this scenario. Run the deterministic suite.</p>
            ) : (
              <ul>
                {selectedRuns.slice(0, 12).map((r: BenchmarkRun) => (
                  <li key={r.id}>
                    <code>{r.id}</code> · {r.mode} · {r.status} · {r.configLabel ?? '—'}
                    <br />
                    <span className="page-sub">
                      {r.summary} · trace {r.evidence.traceId ?? '—'}
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                      {r.profile.map((p) => (
                        <span key={p.dimension} className="page-sub">
                          {p.dimension.replace(/_/g, ' ')}: <strong>{p.score}</strong>
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
              <label className="page-sub">
                Baseline run{' '}
                <select value={baselineId} onChange={(e) => setBaselineId(e.target.value)}>
                  <option value="">—</option>
                  {runs.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} ({r.scenarioId})
                    </option>
                  ))}
                </select>
              </label>
              <label className="page-sub">
                Candidate run{' '}
                <select value={candidateId} onChange={(e) => setCandidateId(e.target.value)}>
                  <option value="">—</option>
                  {runs.map((r) => (
                    <option key={`c-${r.id}`} value={r.id}>
                      {r.id} ({r.scenarioId})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {latestComparison ? (
              <>
                <h3>Latest comparison</h3>
                <p>
                  Verdict: <strong>{latestComparison.verdict}</strong>
                  {latestComparison.comparable ? '' : ` — ${latestComparison.incomparabilityReason}`}
                </p>
                <p className="page-sub">{latestComparison.note}</p>
                {latestComparison.dimensions.length ? (
                  <ul>
                    {latestComparison.dimensions.map((d) => (
                      <li key={d.dimension}>
                        {d.dimension}: {d.baselineScore} → {d.candidateScore} ({d.direction}, Δ{d.delta})
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
