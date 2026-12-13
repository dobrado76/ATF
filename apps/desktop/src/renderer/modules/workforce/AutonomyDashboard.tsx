import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { flashStatus } from '../../state/statusBar';

type DashboardTab = 'suites' | 'readiness' | 'proposals' | 'awareness';

type Preset = {
  id: string;
  title: string;
  category: string;
  description: string;
  mode: string;
  usesLiveModel: boolean;
  estimatedCostUsd: number;
  scope: string;
  commandHint?: string;
};

type CapResult = {
  checkId: string;
  taskId: string;
  employeeId: string;
  templateKey: string;
  mode: string;
  outcome: string;
  startedAt: string;
  finishedAt: string;
  costUsd?: number;
  failureReason?: string;
  artefactRefs?: string[];
  trace?: string[];
  runtime?: { providerId?: string; modelId?: string };
};

type CapRun = {
  id: string;
  mode: string;
  scope: string;
  startedAt: string;
  finishedAt: string;
  passed: number;
  failed: number;
  blocked: number;
  inconclusive: number;
  estimatedCostUsd?: number;
  results: CapResult[];
};

type ReadinessRow = {
  employeeId: string;
  title: string;
  name?: string;
  status: string;
  autonomyLevel: string;
  providerId?: string;
  modelId?: string;
  runtimeReady: boolean;
  assignedSkills: Array<{ skillId: string; version: string; compatibility: string }>;
  lastVerifiedCapability?: { runId: string; checkId: string; outcome: string; at: string };
  openAssignments: number;
  blockers: string[];
  operational: boolean;
};

type PlanningProposal = {
  id: string;
  title: string;
  state: string;
  priority: string;
  urgency: string;
  strategicObjective?: string;
  problemOrOpportunity: string;
  proposedNextAction: string;
  advisorNote?: string;
  recommendedEmployeeId?: string;
  linkedTaskId?: string;
  evidence: Array<{ kind: string; ref: string; note?: string }>;
};

type ImprovementCycle = {
  id: string;
  title: string;
  state: string;
  risk: string;
  proposalKind?: string;
  expectedBenefit: string;
  advisorNote?: string;
  baselines: Array<{ id: string; label: string; value: number; unit: string }>;
  afterMetrics?: Array<{ id: string; label: string; value: number; unit: string }>;
  outcomeSummary?: string;
  retained?: boolean;
};

type ProductProposal = {
  id: string;
  title: string;
  stage: string;
  scope: string;
  discoverySource: string;
  evidenceKind: string;
  hypothesisConfirmedByHuman?: boolean;
  unmetOrAnticipatedNeed: string;
  proposedUxAndFunctionality: string;
  architecturalImplications: string;
  estimatedEffort: string;
  risks: string[];
  alternatives: string[];
  acceptanceCriteria: string[];
  designGate: {
    whyExistInMcc: string;
    existingFeatureAlternative: string;
    addedComplexity: string;
  };
  roleAssessments: {
    cosCoordination?: { summary: string };
    ctoFeasibility?: { feasible: boolean; architecturalImplications: string };
    advisorEvaluation?: { assessment: string };
  };
  linkedTaskId?: string;
  linkedGapId?: string;
  supervisorBranch?: string;
  outcome?: { netPositive: boolean; operationalEvidence: string };
};

type DashboardSummary = {
  generatedAt: string;
  operationalSummary: {
    operational: boolean;
    activeEmployees: number;
    passingEmployees: number;
    failingEmployees: number;
    openBlockers: number;
    awaitingApprovalCount: number;
  };
  testSuites: {
    presets: Preset[];
    runs: CapRun[];
    latestComparison?: {
      latestRunId: string;
      previousRunId: string;
      passedDelta: number;
      failedDelta: number;
      blockedDelta: number;
    };
  };
  readiness: ReadinessRow[];
  improvement: {
    planningProposals: PlanningProposal[];
    cycles: ImprovementCycle[];
    currentBaselines: Array<{ id: string; label: string; value: number; unit: string }>;
    latestAfterMetrics: Array<{ id: string; label: string; value: number; unit: string }>;
    implementedCount: number;
    rejectedCount: number;
    regressionsDetected: number;
    capabilitiesGained: string[];
    outstandingWeaknesses: string[];
    recommendedNextIteration?: string;
  };
  awareness: {
    orgContext?: { summaryText?: string; revisionKey?: string };
    lastReview?: { id: string; mode: string; summary: string; startedAt: string };
    strategicObjectives: string[];
    stalledOrUnassigned: string[];
    knowledgeGaps: string[];
    conflicts: Array<{ leftId: string; rightId: string; detail: string }>;
  };
};

type ContextIntelState = {
  profiles?: {
    employeeOverrides: Array<{ employeeId: string; preferredDomains?: string[]; tokenBudgetOverride?: number; allowScopeExpansion?: boolean }>;
  };
  memories: Array<{ id: string; employeeId: string; category: string; content: string; stage: string; sourceRefs: string[] }>;
  gaps: Array<{ id: string; description: string; domain: string; diagnosis: string; occurrences: number; status: string; suggestedResolution: string; linkedTaskId?: string }>;
  integrity?: { checkedAt: string; totalFindings: number; staleCount: number; contradictionCount: number; brokenLinkCount: number; findings: Array<{ id: string; kind: string; summary: string }> };
};

const AUTONOMY_OPTIONS = [
  ['monitor_only', 'Read-only monitoring'],
  ['draft_proposals', 'Draft proposals'],
  ['research_prepare', 'Research & preparation'],
  ['execute_approved', 'Execute approved assignments'],
  ['escalate_high_risk', 'Escalate high-risk changes'],
] as const;

export function AutonomyDashboard({
  selectedEmployeeId,
  onAssigned,
}: {
  selectedEmployeeId?: string;
  onAssigned?: () => void;
}) {
  const [subTab, setSubTab] = useState<DashboardTab>('suites');
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [budgetCap, setBudgetCap] = useState('0.50');
  const [selectedRunId, setSelectedRunId] = useState('');
  const [presetOutput, setPresetOutput] = useState('');
  const [productProposals, setProductProposals] = useState<ProductProposal[]>([]);
  const [supervisorMeta, setSupervisorMeta] = useState<{ running: boolean; owned: boolean; mode: string }>({
    running: false,
    owned: false,
    mode: 'development',
  });
  const [contextIntel, setContextIntel] = useState<ContextIntelState>({ memories: [], gaps: [] });

  const refresh = async () => {
    const [result, evoResult, intelResult] = await Promise.all([
      window.mmg.workforce.dashboardSummary() as Promise<{
        ok: boolean;
        message?: string;
        summary?: DashboardSummary;
      }>,
      window.mmg.workforce.evolutionList().catch(() => ({ ok: false })) as Promise<{
        ok: boolean;
        proposals?: ProductProposal[];
        supervisorRunning?: boolean;
        supervisorOwned?: boolean;
        supervisorMode?: string;
      }>,
      window.mmg.contextIntel.getState().catch(() => ({ ok: false })) as Promise<{
        ok: boolean;
      } & Partial<ContextIntelState>>,
    ]);
    if (intelResult.ok) {
      setContextIntel({
        profiles: intelResult.profiles,
        memories: intelResult.memories ?? [],
        gaps: intelResult.gaps ?? [],
        integrity: intelResult.integrity,
      });
    }
    if (evoResult.ok) {
      setProductProposals(evoResult.proposals ?? []);
      setSupervisorMeta({
        running: Boolean(evoResult.supervisorRunning),
        owned: Boolean(evoResult.supervisorOwned),
        mode: evoResult.supervisorMode ?? 'development',
      });
    }
    if (!result.ok || !result.summary) {
      flashStatus(result.message ?? 'Could not load dashboard summary.', 'warning');
      return;
    }
    setSummary(result.summary);
    if (!selectedRunId && result.summary.testSuites.runs[0]) {
      setSelectedRunId(result.summary.testSuites.runs[0].id);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const runPreset = async (preset: Preset) => {
    if (preset.usesLiveModel && !window.confirm(`Run “${preset.title}”? This preset permits live AI inference (est. $${preset.estimatedCostUsd.toFixed(2)}, budget cap $${budgetCap}).`)) {
      return;
    }
    setBusy(true);
    try {
      const cap = Number(budgetCap);
      const result = await window.mmg.workforce.dashboardRunPreset({
        presetId: preset.id,
        ...(selectedEmployeeId ? { employeeId: selectedEmployeeId } : {}),
        ...(preset.usesLiveModel ? { confirmLive: true } : {}),
        ...(Number.isFinite(cap) && cap >= 0 ? { budget: { maxTotalUsd: cap } } : {}),
      }) as { ok: boolean; message?: string; commandHint?: string };
      setPresetOutput(result.message ?? '');
      flashStatus(result.message ?? (result.ok ? 'Preset finished.' : 'Preset failed.'), result.ok ? 'success' : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const stopTests = async () => {
    const result = await window.mmg.workforce.dashboardStop() as { ok: boolean; message?: string };
    flashStatus(result.message ?? 'Stop requested.', 'info');
    await refresh();
  };

  const changeAutonomy = async (employeeId: string, level: string) => {
    setBusy(true);
    try {
      const result = await window.mmg.workforce.dashboardSetAutonomy({
        employeeId,
        level,
        allowPrivilegeExpansion: window.confirm('Confirm autonomy policy change for this employee?'),
        updatedBy: 'human-owner',
      }) as { ok: boolean; message?: string };
      flashStatus(result.message ?? '', result.ok ? 'success' : 'warning');
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const op = summary?.operationalSummary;
  const activeRun = summary?.testSuites.runs.find((item) => item.id === selectedRunId) ?? summary?.testSuites.runs[0];

  return (
    <div className="workforce-dashboard" data-testid="workforce-dashboard">
      <section className="panel panel-titled" style={{ marginBottom: 16 }}>
        <div className="panel-titlebar">
          <h3>Workforce Test & Autonomy</h3>
          <span className="topbar-meta">
            {op ? (op.operational ? 'Operational' : 'Needs attention') : 'Loading…'}
          </span>
        </div>
        <div className="panel-titled-body">
          {op ? (
            <p className="page-sub" style={{ marginTop: 0 }} data-testid="dashboard-summary-line">
              Active employees: <strong>{op.activeEmployees}</strong> · Passing capability: <strong>{op.passingEmployees}</strong> · Failing/blocked: <strong>{op.failingEmployees}</strong> · Open blockers: <strong>{op.openBlockers}</strong> · Awaiting your approval: <strong>{op.awaitingApprovalCount}</strong>
            </p>
          ) : null}
          <div className="documents-view-toggle" role="tablist" aria-label="Dashboard sections">
            {([
              ['suites', 'Test Suites'],
              ['readiness', 'Workforce Readiness'],
              ['proposals', 'Improvement Proposals'],
              ['awareness', 'Organisational Awareness'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                data-testid={`dashboard-subtab-${id}`}
                className={`documents-view-toggle-btn${subTab === id ? ' is-active' : ''}`}
                aria-selected={subTab === id}
                onClick={() => setSubTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {subTab === 'suites' && summary ? (
        <section className="panel panel-titled" data-testid="dashboard-view-suites">
          <div className="panel-titlebar">
            <h3>Test Launcher & Results</h3>
            <div className="button-row">
              <label style={{ fontSize: 12 }}>
                Budget cap ($)&nbsp;
                <input
                  value={budgetCap}
                  onChange={(event) => setBudgetCap(event.target.value)}
                  style={{ width: 64 }}
                  inputMode="decimal"
                  aria-label="Test budget cap USD"
                />
              </label>
              <button type="button" className="btn" onClick={() => void stopTests()}>Stop active</button>
            </div>
          </div>
          <div className="panel-titled-body">
            {presetOutput ? <p className="page-sub" role="status">{presetOutput}</p> : null}
            {summary.testSuites.latestComparison ? (
              <p className="page-sub">
                vs previous run: passed {summary.testSuites.latestComparison.passedDelta >= 0 ? `+${summary.testSuites.latestComparison.passedDelta}` : summary.testSuites.latestComparison.passedDelta}, failed {summary.testSuites.latestComparison.failedDelta >= 0 ? `+${summary.testSuites.latestComparison.failedDelta}` : summary.testSuites.latestComparison.failedDelta}
              </p>
            ) : null}
            <ul className="workforce-assignment-list">
              {summary.testSuites.presets.map((preset) => (
                <li key={preset.id} className="workforce-assignment-row">
                  <div>
                    <strong>{preset.title}</strong>
                    <small> · {preset.usesLiveModel ? `LIVE AI (est. $${preset.estimatedCostUsd.toFixed(2)})` : `${preset.mode} · $0`}</small>
                    <p className="page-sub">{preset.description}</p>
                    {preset.commandHint ? <p className="page-sub"><code>{preset.commandHint}</code></p> : null}
                  </div>
                  <button
                    type="button"
                    className="btn primary"
                    data-testid={`preset-run-${preset.id}`}
                    disabled={busy}
                    onClick={() => void runPreset(preset)}
                  >
                    Run
                  </button>
                </li>
              ))}
            </ul>
            <h4>Run history ({summary.testSuites.runs.length})</h4>
            {summary.testSuites.runs.length === 0 ? <p className="page-sub">No capability runs saved yet.</p> : (
              <div className="button-row" style={{ marginBottom: 8 }}>
                {summary.testSuites.runs.slice(0, 6).map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    className={`btn${activeRun?.id === run.id ? ' primary' : ''}`}
                    onClick={() => setSelectedRunId(run.id)}
                  >
                    {run.mode} · {run.passed}✓ / {run.failed}✗
                  </button>
                ))}
              </div>
            )}
            {activeRun ? (
              <div data-testid="dashboard-run-inspector">
                <p className="page-sub">
                  Run <code>{activeRun.id}</code> · {activeRun.mode} · {activeRun.passed} passed · {activeRun.blocked} blocked · {activeRun.failed} failed · cost ${Number(activeRun.estimatedCostUsd ?? 0).toFixed(2)}
                </p>
                <ul className="workforce-assignment-list">
                  {activeRun.results.map((item) => (
                    <li key={`${item.employeeId}-${item.checkId}`} className="workforce-assignment-row">
                      <div>
                        <strong>{item.templateKey} · {item.checkId}</strong>
                        <small> · {item.outcome} · {item.runtime?.providerId ?? 'simulated'}</small>
                        {item.failureReason ? <p className="page-sub">Cause: {item.failureReason}</p> : null}
                        {item.artefactRefs?.length ? <p className="page-sub">Artefacts: {item.artefactRefs.join(', ')}</p> : null}
                        {item.trace?.length ? <p className="page-sub">Trace: {item.trace.join(' → ')}</p> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {subTab === 'readiness' && summary ? (
        <section className="panel panel-titled" data-testid="dashboard-view-readiness">
          <div className="panel-titlebar">
            <h3>Workforce Readiness & Autonomy Policies</h3>
            <Link to="/ai" className="btn">Model Intelligence &amp; Routing</Link>
          </div>
          <div className="panel-titled-body">
            {summary.readiness.length === 0 ? <p className="page-sub">No active employees yet.</p> : (
              <ul className="workforce-assignment-list">
                {summary.readiness.map((row) => (
                  <li key={row.employeeId} className="workforce-assignment-row">
                    <div>
                      <strong>{row.name?.trim() || row.title}</strong>
                      <small> · {row.status} · {row.operational ? 'operational' : 'needs attention'}</small>
                      <p className="page-sub">
                        Provider: {row.providerId ?? 'none'} ({row.runtimeReady ? 'ready' : 'not ready'}) · Open assignments: {row.openAssignments}
                      </p>
                      <p className="page-sub">
                        Last capability: {row.lastVerifiedCapability ? `${row.lastVerifiedCapability.checkId} = ${row.lastVerifiedCapability.outcome}` : 'not tested yet'}
                        {row.assignedSkills.length ? ` · Skills: ${row.assignedSkills.map((s) => `${s.skillId} (${s.compatibility})`).join(', ')}` : ''}
                      </p>
                      {row.blockers.length ? <p className="page-sub">Blockers: {row.blockers.join('; ')}</p> : null}
                    </div>
                    <div className="button-row">
                      <select
                        aria-label={`Autonomy level for ${row.name?.trim() || row.title}`}
                        value={row.autonomyLevel}
                        disabled={busy}
                        onChange={(event) => void changeAutonomy(row.employeeId, event.target.value)}
                      >
                        {AUTONOMY_OPTIONS.map(([val, label]) => (
                          <option key={val} value={val}>{label}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() => {
                          const existing = contextIntel.profiles?.employeeOverrides.find((o) => o.employeeId === row.employeeId);
                          const domains = window.prompt(
                            'Preferred Context Seed domains (comma-separated, leave blank for position default)',
                            existing?.preferredDomains?.join(', ') ?? '',
                          );
                          if (domains === null) return;
                          const budgetStr = window.prompt('Context token budget override', String(existing?.tokenBudgetOverride ?? 2000));
                          if (budgetStr === null) return;
                          const tokenBudgetOverride = Number(budgetStr) || undefined;
                          void window.mmg.contextIntel.upsertOverride({
                            employeeId: row.employeeId,
                            preferredDomains: domains.split(',').map((s) => s.trim()).filter(Boolean),
                            ...(tokenBudgetOverride ? { tokenBudgetOverride } : {}),
                            allowScopeExpansion: true,
                          }).then((res) => {
                            const body = res as { ok: boolean; message?: string };
                            flashStatus(body.message ?? '', body.ok ? 'success' : 'warning');
                            void refresh();
                          });
                        }}
                      >
                        Context profile…
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}

      {subTab === 'proposals' && summary ? (
        <section className="panel panel-titled" data-testid="dashboard-view-proposals">
          <div className="panel-titlebar">
            <h3>Improvement & Planning Proposals</h3>
          </div>
          <div className="panel-titled-body">
            <p className="page-sub" style={{ marginTop: 0 }}>
              Implemented: <strong>{summary.improvement.implementedCount}</strong> · Rejected: <strong>{summary.improvement.rejectedCount}</strong> · Regressions: <strong>{summary.improvement.regressionsDetected}</strong>
              {summary.improvement.recommendedNextIteration ? ` · Recommended next: ${summary.improvement.recommendedNextIteration}` : ''}
            </p>
            {summary.improvement.currentBaselines.length ? (
              <p className="page-sub">
                Latest baseline: {summary.improvement.currentBaselines.map((b) => `${b.label}=${b.value}`).join('; ')}
                {summary.improvement.latestAfterMetrics.length
                  ? ` → After: ${summary.improvement.latestAfterMetrics.map((b) => `${b.label}=${b.value}`).join('; ')}`
                  : ''}
              </p>
            ) : null}
            {summary.improvement.capabilitiesGained.length ? (
              <p className="page-sub">Capabilities gained: {summary.improvement.capabilitiesGained.join('; ')}</p>
            ) : null}
            <h4>Planning proposals ({summary.improvement.planningProposals.length})</h4>
            <ul className="workforce-assignment-list">
              {summary.improvement.planningProposals.map((proposal) => (
                <li key={proposal.id} className="workforce-assignment-row">
                  <div>
                    <strong>{proposal.title}</strong>
                    <small> · {proposal.state} · {proposal.priority}/{proposal.urgency}</small>
                    <p className="page-sub">{proposal.problemOrOpportunity}</p>
                    {proposal.advisorNote ? <p className="page-sub">Advisor: {proposal.advisorNote}</p> : null}
                    <p className="page-sub">Evidence: {proposal.evidence.map((e) => e.ref).join(', ') || 'none'}</p>
                  </div>
                  {proposal.state === 'proposed' ? (
                    <div className="button-row">
                      <button
                        type="button"
                        className="btn primary"
                        disabled={busy}
                        onClick={() => {
                          const action = window.prompt('Authorised next action (bounded)', proposal.proposedNextAction);
                          if (!action?.trim()) return;
                          void window.mmg.workforce.planningApprove({
                            proposalId: proposal.id,
                            authorisedAction: action.trim(),
                            asOwner: true,
                          }).then((res) => {
                            const body = res as { ok: boolean; message?: string };
                            flashStatus(body.message ?? '', body.ok ? 'success' : 'warning');
                            void refresh();
                            if (body.ok) onAssigned?.();
                          });
                        }}
                      >
                        Approve…
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() => {
                          const reason = window.prompt('Rejection reason');
                          if (!reason?.trim()) return;
                          void window.mmg.workforce.planningTransition({
                            proposalId: proposal.id,
                            to: 'rejected',
                            rejectionReason: reason.trim(),
                          }).then(() => void refresh());
                        }}
                      >
                        Reject…
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            <h4>Improvement cycles ({summary.improvement.cycles.length})</h4>
            <ul className="workforce-assignment-list">
              {summary.improvement.cycles.map((cycle) => (
                <li key={cycle.id} className="workforce-assignment-row">
                  <div>
                    <strong>{cycle.title}</strong>
                    <small> · {cycle.state} · {cycle.risk}</small>
                    <p className="page-sub">{cycle.expectedBenefit}</p>
                    {cycle.outcomeSummary ? <p className="page-sub">Outcome: {cycle.outcomeSummary}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
              <h4>MCC Product Evolution ({productProposals.length})</h4>
              <button
                type="button"
                className="btn"
                data-testid="product-evolution-discover"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void window.mmg.workforce.evolutionDiscover()
                    .then((res) => {
                      const body = res as { ok: boolean; message?: string };
                      flashStatus(body.message ?? '', body.ok ? 'success' : 'warning');
                      return refresh();
                    })
                    .finally(() => setBusy(false));
                }}
              >
                Discover product improvements
              </button>
            </div>
            <p className="page-sub">
              Supervisor: {supervisorMeta.running ? (supervisorMeta.owned ? 'running (owned)' : 'running') : 'not running'} · {supervisorMeta.mode}. Proposals require anti-bloat justification and execute only via isolated worktrees.
            </p>
            {productProposals.length === 0 ? <p className="page-sub">No product evolution proposals yet.</p> : (
              <ul className="workforce-assignment-list" data-testid="product-evolution-list">
                {productProposals.map((prop) => (
                  <li key={prop.id} className="workforce-assignment-row">
                    <div>
                      <strong>{prop.title}</strong>
                      <small> · {prop.stage} · {prop.evidenceKind === 'evidence_backed' ? 'evidence-backed' : 'speculative hypothesis'} · {prop.estimatedEffort}</small>
                      <p className="page-sub">{prop.unmetOrAnticipatedNeed}</p>
                      <p className="page-sub">Why MCC: {prop.designGate.whyExistInMcc} (Alternative: {prop.designGate.existingFeatureAlternative})</p>
                      {prop.roleAssessments.advisorEvaluation ? (
                        <p className="page-sub">Advisor: {prop.roleAssessments.advisorEvaluation.assessment}</p>
                      ) : null}
                      {prop.linkedTaskId ? (
                        <p className="page-sub">Supervised task: {prop.linkedTaskId}{prop.supervisorBranch ? ` (${prop.supervisorBranch})` : ''}</p>
                      ) : null}
                      {prop.outcome ? (
                        <p className="page-sub">Outcome: {prop.outcome.netPositive ? 'net positive' : 'not improved'} — {prop.outcome.operationalEvidence}</p>
                      ) : null}
                    </div>
                    <div className="button-row">
                      {prop.stage === 'proposal' ? (
                        <>
                          <button
                            type="button"
                            className="btn primary"
                            disabled={busy}
                            onClick={() => {
                              const scope = window.prompt('Authorised product scope (bounded)', prop.proposedUxAndFunctionality);
                              if (!scope?.trim()) return;
                              const confirmSpec = prop.evidenceKind === 'speculative_hypothesis'
                                ? window.confirm('This started as a speculative hypothesis. Confirm you actually want it as a requirement?')
                                : false;
                              void window.mmg.workforce.evolutionApprove({
                                proposalId: prop.id,
                                authorisedScope: scope.trim(),
                                confirmSpeculativeHypothesis: confirmSpec,
                              }).then((res) => {
                                const body = res as { ok: boolean; message?: string };
                                flashStatus(body.message ?? '', body.ok ? 'success' : 'warning');
                                void refresh();
                                if (body.ok) onAssigned?.();
                              });
                            }}
                          >
                            Approve → Supervised dev
                          </button>
                          <button
                            type="button"
                            className="btn"
                            disabled={busy}
                            onClick={() => {
                              const reason = window.prompt('Rejection reason');
                              if (!reason?.trim()) return;
                              void window.mmg.workforce.evolutionTransition({
                                proposalId: prop.id,
                                to: 'rejected',
                                rejectionReason: reason.trim(),
                              }).then(() => void refresh());
                            }}
                          >
                            Reject…
                          </button>
                        </>
                      ) : null}
                      {['implementation', 'testing', 'review'].includes(prop.stage) ? (
                        <button
                          type="button"
                          className="btn"
                          disabled={busy}
                          onClick={() => void window.mmg.workforce.evolutionSync(prop.id).then((res) => {
                            const body = res as { ok: boolean; message?: string };
                            flashStatus(body.message ?? '', body.ok ? 'info' : 'warning');
                            void refresh();
                          })}
                        >
                          Sync supervisor
                        </button>
                      ) : null}
                      {prop.stage === 'deployment' ? (
                        <button
                          type="button"
                          className="btn primary"
                          disabled={busy}
                          onClick={() => {
                            const evidence = window.prompt('Operational outcome evidence');
                            if (!evidence?.trim()) return;
                            void window.mmg.workforce.evolutionEvaluate({
                              proposalId: prop.id,
                              metrics: {
                                problemsResolved: 1,
                                userEffortReduced: 'Reduced manual triage steps',
                                capabilityGained: prop.title,
                                reliabilityImproved: true,
                                objectivesAdvanced: [],
                                timeSavedMinutes: 10,
                                complexityDelta: 0,
                                operationalEvidence: evidence.trim(),
                              },
                            }).then((res) => {
                              const body = res as { ok: boolean; message?: string };
                              flashStatus(body.message ?? '', body.ok ? 'success' : 'warning');
                              void refresh();
                            });
                          }}
                        >
                          Evaluate outcome…
                        </button>
                      ) : null}
                      {['implementation', 'testing', 'review', 'deployment', 'outcome_evaluation'].includes(prop.stage) ? (
                        <button
                          type="button"
                          className="btn"
                          disabled={busy}
                          onClick={() => {
                            const note = window.prompt('Rollback reason');
                            if (!note?.trim()) return;
                            void window.mmg.workforce.evolutionTransition({
                              proposalId: prop.id,
                              to: 'rolled_back',
                              note: note.trim(),
                            }).then(() => void refresh());
                          }}
                        >
                          Roll back…
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}

      {subTab === 'awareness' && summary ? (
        <section className="panel panel-titled" data-testid="dashboard-view-awareness">
          <div className="panel-titlebar">
            <h3>Organisational Awareness</h3>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void window.mmg.workforce.planningRunReview({ mode: 'full', submitForApproval: true })
                  .then((res) => {
                    const body = res as { ok: boolean; message?: string };
                    flashStatus(body.message ?? '', body.ok ? 'success' : 'warning');
                    return refresh();
                  })
                  .finally(() => setBusy(false));
              }}
            >
              Run CoS review
            </button>
          </div>
          <div className="panel-titled-body">
            {summary.awareness.lastReview ? (
              <p className="page-sub" style={{ marginTop: 0 }}>
                Last review ({summary.awareness.lastReview.mode}): {summary.awareness.lastReview.summary}
              </p>
            ) : <p className="page-sub" style={{ marginTop: 0 }}>No organisational review recorded yet.</p>}
            <h4>Strategic objectives ({summary.awareness.strategicObjectives.length})</h4>
            <ul className="workforce-assignment-list">
              {summary.awareness.strategicObjectives.map((item) => <li key={item} className="workforce-assignment-row"><span>{item}</span></li>)}
            </ul>
            <h4>Stalled or disconnected work ({summary.awareness.stalledOrUnassigned.length})</h4>
            <ul className="workforce-assignment-list">
              {summary.awareness.stalledOrUnassigned.map((item) => <li key={item} className="workforce-assignment-row"><span>{item}</span></li>)}
            </ul>
            <h4>Knowledge gaps & conflicts ({summary.awareness.knowledgeGaps.length + summary.awareness.conflicts.length})</h4>
            <ul className="workforce-assignment-list">
              {summary.awareness.knowledgeGaps.map((item) => <li key={item} className="workforce-assignment-row"><span>{item}</span></li>)}
              {summary.awareness.conflicts.map((item) => <li key={`${item.leftId}-${item.rightId}`} className="workforce-assignment-row"><span>{item.detail}</span></li>)}
            </ul>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
              <h4>Knowledge Integrity &amp; Detected Gaps ({contextIntel.gaps.length})</h4>
              <div className="button-row">
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  data-testid="awareness-integrity-btn"
                  onClick={() => {
                    setBusy(true);
                    void window.mmg.contextIntel.runIntegrity()
                      .then((res) => {
                        const body = res as { ok: boolean; message?: string };
                        flashStatus(body.message ?? '', body.ok ? 'info' : 'warning');
                        return refresh();
                      })
                      .finally(() => setBusy(false));
                  }}
                >
                  Check integrity
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => void window.mmg.contextIntel.proposeEvolution().then((res) => {
                    const body = res as { ok: boolean; message?: string };
                    flashStatus(body.message ?? '', body.ok ? 'info' : 'warning');
                  })}
                >
                  Evolve retrieval…
                </button>
              </div>
            </div>
            {contextIntel.integrity ? (
              <p className="page-sub">
                Last integrity check: {contextIntel.integrity.totalFindings} finding(s) ({contextIntel.integrity.staleCount} stale, {contextIntel.integrity.contradictionCount} contradictions, {contextIntel.integrity.brokenLinkCount} broken links).
                Invalidated assumptions sync into Institution → Assumptions &amp; uncertainty and may raise Attention items without rewriting decisions.
              </p>
            ) : null}
            <ul className="workforce-assignment-list" data-testid="awareness-detected-gaps">
              {contextIntel.gaps.map((gap) => (
                <li key={gap.id} className="workforce-assignment-row">
                  <div>
                    <strong>{gap.domain}: {gap.description}</strong>
                    <small> · {gap.diagnosis} · {gap.occurrences}× · {gap.status}</small>
                    <p className="page-sub">{gap.suggestedResolution}{gap.linkedTaskId ? ` (Task: ${gap.linkedTaskId})` : ''}</p>
                  </div>
                  {gap.status === 'open' ? (
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() => void window.mmg.contextIntel.proposeCuratorTask(gap.id).then((res) => {
                        const body = res as { ok: boolean; message?: string };
                        flashStatus(body.message ?? '', body.ok ? 'success' : 'warning');
                        void refresh();
                        if (body.ok) onAssigned?.();
                      })}
                    >
                      Propose Curator task
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
              <h4>Operational Working Memory ({contextIntel.memories.length})</h4>
              <button
                type="button"
                className="btn"
                disabled={busy}
                data-testid="awareness-record-memory-btn"
                onClick={() => {
                  const content = window.prompt('Operational finding or blocker to record');
                  if (!content?.trim()) return;
                  const ref = window.prompt('Source reference (file, entity ID, or URL)', 'workforce') ?? 'workforce';
                  void window.mmg.contextIntel.recordMemory({
                    employeeId: selectedEmployeeId || 'library-owner',
                    category: 'finding',
                    content: content.trim(),
                    sourceRefs: [ref.trim() || 'workforce'],
                  }).then((res) => {
                    const body = res as { ok: boolean; message?: string };
                    flashStatus(body.message ?? '', body.ok ? 'success' : 'warning');
                    void refresh();
                  });
                }}
              >
                Record observation…
              </button>
            </div>
            {contextIntel.memories.length === 0 ? (
              <p className="page-sub" data-testid="awareness-memory-empty">No operational memory records yet.</p>
            ) : (
              <ul className="workforce-assignment-list" data-testid="awareness-memory-list">
                {contextIntel.memories.slice(0, 10).map((mem) => (
                  <li key={mem.id} className="workforce-assignment-row">
                    <div>
                      <strong>[{mem.category}] {mem.content}</strong>
                      <small> · {mem.stage} · refs: {mem.sourceRefs.join(', ') || 'none'}</small>
                    </div>
                    {mem.stage === 'observation' || mem.stage === 'evidence_review' || mem.stage === 'validated' ? (
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() => {
                          const targetStage = mem.stage === 'observation'
                            ? 'evidence_review'
                            : mem.stage === 'evidence_review'
                              ? 'validated'
                              : 'promoted';
                          const humanApproved = targetStage === 'promoted'
                            ? window.confirm('Approve promoting this validated finding into institutional knowledge?')
                            : false;
                          if (targetStage === 'promoted' && !humanApproved) return;
                          void window.mmg.contextIntel.promoteMemory({
                            memoryId: mem.id,
                            targetStage,
                            humanApproved,
                          }).then((res) => {
                            const body = res as { ok: boolean; message?: string };
                            flashStatus(body.message ?? '', body.ok ? 'success' : 'warning');
                            void refresh();
                          });
                        }}
                      >
                        {mem.stage === 'observation' ? 'Review' : mem.stage === 'evidence_review' ? 'Validate' : 'Promote…'}
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
