import { useCallback, useEffect, useState } from 'react';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';
import { useLibraryProfile } from '../../state/libraryProfile';
import { hasMmg } from '../../mmg/api';
import type {
  DemoScenarioDto,
  DemoScenarioMode,
  DemoScenarioRunDto,
  DemoScenarioVerificationDto,
} from '../../../shared/contracts';

const MODES: Array<{ id: DemoScenarioMode; label: string; detail: string }> = [
  { id: 'guided', label: 'Guided', detail: 'You follow the steps and drive MCC yourself. MCC records that the scenario started.' },
  { id: 'manual', label: 'Manual', detail: 'MCC only records the start so you can verify the outcome afterwards.' },
  {
    id: 'deterministic',
    label: 'Scripted (offline)',
    detail: 'Runs on the offline mock provider. It shows the workflow, not a model reasoning.',
  },
  { id: 'live_ai', label: 'Live AI', detail: 'Uses your configured model within this demo’s budget. Turn it on below first.' },
];

const STATUS_LABEL: Record<string, string> = { passed: 'Passed', failed: 'Not met', needs_review: 'Needs review' };

export function ScenariosPage() {
  const demo = useLibraryProfile((s) => s.dto?.demo ?? null);
  const setDemo = useLibraryProfile((s) => s.setDemo);
  const [scenarios, setScenarios] = useState<DemoScenarioDto[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [modes, setModes] = useState<Record<string, DemoScenarioMode>>({});
  const [results, setResults] = useState<Record<string, DemoScenarioVerificationDto>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!hasMmg() || !window.mmg.demo) return;
    const result = await window.mmg.demo.scenarios();
    if (result.ok) {
      setScenarios(result.scenarios);
      setMessage(null);
    } else setMessage(result.message);
  }, []);

  useEffect(() => {
    void load();
  }, [load, demo?.packageId]);

  const start = async (scenario: DemoScenarioDto) => {
    const mode = modes[scenario.id] ?? 'guided';
    setBusy(scenario.id);
    try {
      const result = await window.mmg.demo.startScenario({ scenarioId: scenario.id, mode });
      flashStatus(result.message, result.ok ? 'success' : 'error');
      if (result.ok) await load();
    } finally {
      setBusy(null);
    }
  };

  const verify = async (scenario: DemoScenarioDto, run: DemoScenarioRunDto) => {
    setBusy(scenario.id);
    try {
      const result = await window.mmg.demo.verifyScenario({ runId: run.id });
      if (result.ok) setResults((prev) => ({ ...prev, [scenario.id]: result.verification }));
      else flashStatus(result.message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const updateSettings = async (input: { liveAi?: boolean; liveAiBudgetUsd?: number; presentationMode?: boolean }) => {
    const result = await window.mmg.demo.setSettings(input);
    if (result.ok) setDemo(result.demo);
    else flashStatus(result.message, 'error');
  };

  if (!demo) {
    return (
      <div data-testid="scenarios-page">
        <PageTitle>Demo scenarios</PageTitle>
        <div className="empty">No scenario pack is attached to this library.</div>
      </div>
    );
  }

  return (
    <div data-testid="scenarios-page">
      <PageTitle hint="Each scenario starts from this organisation’s fictional history. Anything MCC creates while you run one is new work, not part of that history.">
        Demo scenarios
      </PageTitle>

      <section className="card" style={{ marginBottom: 16 }}>
        <div className="toolbar" style={{ flexWrap: 'wrap', gap: 16 }}>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={demo.settings.presentationMode}
              onChange={(e) => void updateSettings({ presentationMode: e.target.checked })}
            />
            Presentation mode (hides diagnostics; the demo badge stays)
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={demo.settings.liveAi}
              data-testid="demo-live-ai"
              onChange={(e) => void updateSettings({ liveAi: e.target.checked })}
            />
            Allow live AI in this demo
          </label>
          <label>
            Budget (USD){' '}
            <input
              type="number"
              min={0}
              step={0.5}
              style={{ width: 80 }}
              value={demo.settings.liveAiBudgetUsd}
              disabled={!demo.settings.liveAi}
              onChange={(e) => void updateSettings({ liveAiBudgetUsd: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
          <span className="muted">
            {demo.blockedActions
              ? `${demo.blockedActions} external action${demo.blockedActions === 1 ? '' : 's'} stopped by demo isolation.`
              : 'No external actions attempted.'}
          </span>
        </div>
      </section>

      {message ? <div className="empty">{message}</div> : null}
      {!message && scenarios.length === 0 ? <div className="empty">This demo has no scenarios.</div> : null}

      <div className="stack" style={{ display: 'grid', gap: 16 }}>
        {scenarios.map((scenario) => {
          const mode = modes[scenario.id] ?? 'guided';
          const lastRun = scenario.runs[scenario.runs.length - 1];
          const verification = results[scenario.id];
          const liveBlocked = mode === 'live_ai' && !demo.settings.liveAi;
          return (
            <article key={scenario.id} className="card" data-testid={`scenario-${scenario.id}`}>
              <h2 style={{ marginTop: 0 }}>{scenario.title}</h2>
              <p>{scenario.problem}</p>
              <p className="muted">
                <strong>Starting point:</strong> {scenario.initialState}
              </p>
              <p className="muted">
                <strong>Coordinator:</strong> {scenario.coordinatorName}
                {scenario.capabilities.length ? ` · Uses ${scenario.capabilities.join(', ')}` : ''}
              </p>
              <details>
                <summary>Prompt</summary>
                <pre style={{ whiteSpace: 'pre-wrap' }}>{scenario.prompt}</pre>
              </details>
              {scenario.affectedRecords.length ? (
                <details>
                  <summary>Records involved ({scenario.affectedRecords.length})</summary>
                  <ul>
                    {scenario.affectedRecords.map((record) => (
                      <li key={record.id}>
                        {record.title} <span className="muted">({record.entityType})</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              <h3>Success criteria</h3>
              <ul>
                {scenario.successCriteria.map((criterion) => {
                  const result = verification?.criteria.find((item) => item.id === criterion.id);
                  return (
                    <li key={criterion.id}>
                      {criterion.text}
                      {result ? (
                        <span className={`badge badge-${result.status}`} style={{ marginLeft: 8 }} title={result.evidence}>
                          {STATUS_LABEL[result.status] ?? result.status}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              <p className="muted">{scenario.verification}</p>
              <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap' }}>
                <select
                  value={mode}
                  aria-label="Scenario mode"
                  onChange={(e) => setModes((prev) => ({ ...prev, [scenario.id]: e.target.value as DemoScenarioMode }))}
                >
                  {MODES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn primary" disabled={busy === scenario.id || liveBlocked} onClick={() => void start(scenario)}>
                  Start
                </button>
                {lastRun ? (
                  <button type="button" className="btn" disabled={busy === scenario.id} onClick={() => void verify(scenario, lastRun)}>
                    Verify last run
                  </button>
                ) : null}
                <span className="muted">{MODES.find((item) => item.id === mode)?.detail}</span>
              </div>
              {lastRun ? (
                <p className="muted" style={{ marginBottom: 0 }}>
                  Last run: {MODES.find((item) => item.id === lastRun.mode)?.label ?? lastRun.mode} · {new Date(lastRun.startedAt).toLocaleString()}
                  {lastRun.workSpecId ? ` · Work ${lastRun.workSpecId}` : ''}
                </p>
              ) : null}
              {verification ? (
                <p style={{ marginBottom: 0 }} data-testid="scenario-verdict">
                  {verification.passed
                    ? 'Every criterion was met by records created during this run.'
                    : verification.needsReview
                      ? 'Some criteria need a person to judge them.'
                      : 'Not every criterion was met yet.'}
                </p>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}
