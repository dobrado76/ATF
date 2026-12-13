import { useEffect, useState } from 'react';
import type {
  ScenarioComparison,
  ScenarioRun,
  StrategicScenario,
  StrategicTwin,
} from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

export function StrategicScenariosPanel() {
  const [twins, setTwins] = useState<StrategicTwin[]>([]);
  const [scenarios, setScenarios] = useState<StrategicScenario[]>([]);
  const [runs, setRuns] = useState<ScenarioRun[]>([]);
  const [selectedTwinId, setSelectedTwinId] = useState('');
  const [selectedScenarioId, setSelectedScenarioId] = useState('');
  const [selectedRunId, setSelectedRunId] = useState('');
  const [question, setQuestion] = useState('What would happen if we concentrated development effort on the foundation path for the next three months?');
  const [comparison, setComparison] = useState<ScenarioComparison | null>(null);
  const [brief, setBrief] = useState('');
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await window.mmg.workforce.strategicScenariosList() as {
      ok: boolean;
      twins?: StrategicTwin[];
      scenarios?: StrategicScenario[];
      runs?: ScenarioRun[];
      message?: string;
    };
    if (!result.ok) return;
    setTwins(result.twins ?? []);
    setScenarios(result.scenarios ?? []);
    setRuns(result.runs ?? []);
    if (!selectedTwinId && result.twins?.[0]) setSelectedTwinId(result.twins[0].id);
    if (!selectedScenarioId && result.scenarios?.[0]) setSelectedScenarioId(result.scenarios[0].id);
    if (!selectedRunId && result.runs?.[0]) setSelectedRunId(result.runs[0].id);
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

  const twin = twins.find((item) => item.id === selectedTwinId) ?? twins[0];
  const scenario = scenarios.find((item) => item.id === selectedScenarioId) ?? scenarios[0];
  const runRow = runs.find((item) => item.id === selectedRunId) ?? runs.find((item) => item.scenarioId === scenario?.id) ?? runs[0];

  return (
    <section className="panel panel-titled" data-testid="strategic-scenarios">
      <div className="panel-titlebar">
        <h2>Strategic scenarios</h2>
        <span className="topbar-meta" data-testid="strategic-scenarios-meta">
          {twins.length} twin(s) · {scenarios.length} scenario(s) · {runs.length} run(s)
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Explore possible futures with deterministic scheduling on an isolated digital twin.
          Results are comparative — not forecasts. Live projects change only after explicit Work Engine approval.
        </p>

        <div className="attention-toolbar">
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="strategic-capture-workforce"
            onClick={() => void run(() => window.mmg.workforce.strategicScenariosCaptureTwin({ mode: 'workforce' }))}
          >
            Capture workforce twin
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="strategic-capture-reference"
            onClick={() => void run(() => window.mmg.workforce.strategicScenariosCaptureTwin({ mode: 'reference' }))}
          >
            Capture reference twin
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || !runRow}
            data-testid="strategic-advisor-brief"
            onClick={() => void run(async () => {
              const result = await window.mmg.workforce.strategicScenariosAdvisorBrief({
                ...(runRow ? { runId: runRow.id } : {}),
              }) as { ok: boolean; context?: string; message?: string };
              if (result.ok) setBrief(result.context ?? '');
              return result;
            })}
          >
            Advisor brief
          </button>
        </div>

        {twin ? (
          <div className="capability-probe" data-testid="strategic-twin">
            <h3>Baseline twin</h3>
            <label className="field">
              <span>Active twin</span>
              <select
                value={twin.id}
                onChange={(event) => setSelectedTwinId(event.target.value)}
                data-testid="strategic-twin-select"
              >
                {twins.map((item) => (
                  <option key={item.id} value={item.id}>{item.title}</option>
                ))}
              </select>
            </label>
            <p className="page-sub">
              {twin.items.length} items · {twin.employees.length} employees · budget ${twin.budgetUsd.value}
              ({twin.budgetUsd.provenance}) · horizon {twin.horizonWeeks.value}w
            </p>
            <ul className="workforce-assignment-list" data-testid="strategic-twin-items">
              {twin.items.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <span>{item.title}</span>
                  <small>
                    {item.effortHours.value}h ({item.effortHours.provenance})
                    {item.dependsOn.length ? ` · depends ${item.dependsOn.join(', ')}` : ''}
                  </small>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="page-sub" data-testid="strategic-twin-empty">Capture a twin to start.</p>
        )}

        <div className="capability-probe" data-testid="strategic-propose">
          <h3>What-if question</h3>
          <label className="field">
            <span>Strategic question</span>
            <textarea
              rows={3}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              data-testid="strategic-question"
            />
          </label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !twin || !question.trim()}
            data-testid="strategic-propose-btn"
            onClick={() => void run(async () => {
              const result = await window.mmg.workforce.strategicScenariosPropose({
                twinId: twin!.id,
                question: question.trim(),
              }) as { ok: boolean; scenarioId?: string; message?: string };
              if (result.ok && result.scenarioId) setSelectedScenarioId(result.scenarioId);
              return result;
            })}
          >
            Propose scenario
          </button>
        </div>

        {scenario ? (
          <div className="capability-probe" data-testid="strategic-scenario-detail">
            <h3>Scenario</h3>
            <label className="field">
              <span>Selected scenario</span>
              <select
                value={scenario.id}
                onChange={(event) => setSelectedScenarioId(event.target.value)}
                data-testid="strategic-scenario-select"
              >
                {scenarios.map((item) => (
                  <option key={item.id} value={item.id}>{item.title} ({item.status})</option>
                ))}
              </select>
            </label>
            <p className="page-sub">{scenario.question}</p>
            <p className="page-sub">Status: <strong data-testid="strategic-scenario-status">{scenario.status}</strong></p>
            <ul data-testid="strategic-deltas">
              {scenario.deltas.map((delta, index) => (
                <li key={`${delta.kind}-${index}`}>
                  {delta.kind}
                  {delta.targetId ? ` → ${delta.targetId}` : ''}
                  {delta.employeeId ? ` · ${delta.employeeId}` : ''}
                  {delta.amount != null ? ` · ${delta.amount}` : ''}
                  {delta.note ? ` — ${delta.note}` : ''}
                </li>
              ))}
            </ul>
            <h4>Assumptions to review</h4>
            <ul data-testid="strategic-assumptions">
              {scenario.requiredAssumptions.map((assumption, index) => (
                <li key={`${assumption.statement}-${index}`}>{assumption.statement} ({assumption.impact})</li>
              ))}
            </ul>
            <div className="attention-toolbar">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                data-testid="strategic-simulate"
                onClick={() => void run(async () => {
                  const result = await window.mmg.workforce.strategicScenariosSimulate({
                    scenarioId: scenario.id,
                    compareBaseline: true,
                  }) as {
                    ok: boolean;
                    run?: ScenarioRun;
                    comparison?: ScenarioComparison;
                    message?: string;
                  };
                  if (result.ok) {
                    if (result.run) setSelectedRunId(result.run.id);
                    setComparison(result.comparison ?? null);
                  }
                  return result;
                })}
              >
                Simulate & compare
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy || scenario.status === 'approved_for_action'}
                data-testid="strategic-approve"
                onClick={() => void run(() => window.mmg.workforce.strategicScenariosSetStatus({
                  scenarioId: scenario.id,
                  status: 'approved_for_action',
                }))}
              >
                Approve for action
              </button>
            </div>
          </div>
        ) : null}

        {runRow ? (
          <div className="capability-probe" data-testid="strategic-run">
            <h3>Simulation results</h3>
            <p className="page-sub" data-testid="strategic-metrics">
              Makespan {runRow.metrics.makespanHours}h · cost ${runRow.metrics.totalCostUsd}
              · budget left ${runRow.metrics.budgetRemainingUsd}
            </p>
            <p className="page-sub" data-testid="strategic-critical-path">
              Critical path: {runRow.metrics.criticalPath.join(' → ') || '(none)'}
            </p>
            {runRow.metrics.resourceConflicts.length ? (
              <p className="page-sub" data-testid="strategic-conflicts">
                Conflicts: {runRow.metrics.resourceConflicts.map((row) => `${row.employeeId}+${row.overloadHours}h`).join('; ')}
              </p>
            ) : null}
            <h4>Schedule</h4>
            <ul data-testid="strategic-schedule">
              {runRow.schedule.map((row) => (
                <li key={row.itemId}>
                  {row.itemId}: {row.startHour}–{row.finishHour}h
                  {row.onCriticalPath ? ' · critical' : ` · slack ${row.slackHours}h`}
                  {row.deferred ? ' · deferred' : ''}
                </li>
              ))}
            </ul>
            <h4>Sensitivity (±20% effort)</h4>
            <ul data-testid="strategic-sensitivity">
              {runRow.sensitivity.map((row) => (
                <li key={row.parameter}>
                  {row.parameter}: {row.lowMakespanHours}–{row.highMakespanHours}h
                  ({row.robust ? 'robust' : 'fragile'}) — {row.note}
                </li>
              ))}
            </ul>
            <h4>Uncertainty</h4>
            <ul data-testid="strategic-uncertainty">
              {runRow.uncertainty.missingInformation.map((line) => <li key={`m-${line}`}>Missing: {line}</li>)}
              {runRow.uncertainty.uncertainAssumptions.slice(0, 6).map((line) => <li key={`a-${line}`}>Assumption: {line}</li>)}
              {runRow.uncertainty.modelLimitations.slice(0, 4).map((line) => <li key={`l-${line}`}>Limit: {line}</li>)}
            </ul>
            <h4>Recommendations</h4>
            <ul data-testid="strategic-recommendations">
              {runRow.recommendations.map((rec) => (
                <li key={rec.id} className="workforce-assignment-row">
                  <span>{rec.title}</span>
                  <small>{rec.rationale}</small>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy || scenario?.status !== 'approved_for_action'}
                    data-testid={`strategic-promote-${rec.id}`}
                    onClick={() => void run(async () => {
                      const result = await window.mmg.workforce.strategicScenariosPromote({
                        scenarioId: scenario!.id,
                        runId: runRow.id,
                        recommendationId: rec.id,
                      }) as { ok: boolean; previewMarkdown?: string; message?: string };
                      if (result.ok) setPreview(result.previewMarkdown ?? result.message ?? '');
                      return result;
                    })}
                  >
                    Preview Work Spec
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {comparison ? (
          <div className="capability-probe" data-testid="strategic-comparison">
            <h3>Baseline comparison</h3>
            <p className="page-sub">
              Makespan Δ {comparison.makespanDeltaHours}h · cost Δ ${comparison.costDeltaUsd}
              · critical path {comparison.criticalPathChanged ? 'changed' : 'unchanged'}
            </p>
            <p className="page-sub">{comparison.opportunityCostNote}</p>
            <h4>Robust</h4>
            <ul>{comparison.robustConclusions.map((line) => <li key={`r-${line}`}>{line}</li>)}</ul>
            <h4>Fragile</h4>
            <ul>{comparison.fragileConclusions.map((line) => <li key={`f-${line}`}>{line}</li>)}</ul>
          </div>
        ) : null}

        {brief ? (
          <div className="capability-probe" data-testid="strategic-brief">
            <h3>Advisor interpretation</h3>
            <pre className="code-block">{brief}</pre>
          </div>
        ) : null}

        {preview ? (
          <div className="capability-probe" data-testid="strategic-preview">
            <h3>Work Specification preview</h3>
            <pre className="code-block">{preview}</pre>
            <p className="page-sub">Submit from the Work Engine when ready. Twin and scenario run records stay unchanged.</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
