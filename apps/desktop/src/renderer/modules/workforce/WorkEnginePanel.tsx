import { useEffect, useState } from 'react';
import type { WorkSpecification, WorkStep } from '@mmg/domain/workforce';
import { CapabilityIllustration } from '../../components/CapabilityIllustration';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';
import { WorkRequestComposer, policyLabel } from './WorkRequestComposer';

type SpecSummary = {
  id: string;
  title: string;
  state: string;
  policy: string;
  mode: string;
  workKind: string;
  outcome?: string;
  pendingApprovals: number;
  stepsDone: number;
  stepsTotal: number;
  costUsd: number;
  parentSpecId?: string;
  updatedAt: string;
};

const words = (value: string) => value.replaceAll('_', ' ');

function stateTone(state: string): string {
  if (state === 'delivered' || state === 'done' || state === 'verified' || state === 'met') return 'is-good';
  if (['failed', 'blocked', 'unmet'].includes(state)) return 'is-bad';
  if (['awaiting_approval', 'partially_verified', 'inconclusive', 'pending'].includes(state)) return 'is-warn';
  return '';
}

function Chip({ value, testId }: { value: string; testId?: string }) {
  return <span className={`work-chip ${stateTone(value)}`} data-testid={testId}>{words(value)}</span>;
}

export function WorkEnginePanel({
  employees,
  focusSpecId,
  onChanged,
}: {
  employees: Array<{ id: string; label: string }>;
  focusSpecId?: string;
  onChanged?: () => void;
}) {
  const [specs, setSpecs] = useState<SpecSummary[]>([]);
  const [selected, setSelected] = useState<string>(focusSpecId ?? '');
  const [detail, setDetail] = useState<{ spec: WorkSpecification; markdown: string; names: Record<string, string> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [readiness, setReadiness] = useState<{ ready: boolean; message: string } | null>(null);
  const [assumptions, setAssumptions] = useState<Array<{ id: string; statement: string; status: string }>>([]);
  const [handTo, setHandTo] = useState<Record<string, string>>({});

  const loadList = async () => {
    const result = await window.mmg.workforce.workList() as { ok: boolean; message?: string; specs?: SpecSummary[] };
    if (result.ok) setSpecs(result.specs ?? []);
  };

  const loadDetail = async (id: string) => {
    if (!id) {
      setDetail(null);
      return;
    }
    const result = await window.mmg.workforce.workGet(id) as { ok: boolean; message?: string; spec?: WorkSpecification; markdown?: string; names?: Record<string, string> };
    if (result.ok && result.spec) setDetail({ spec: result.spec, markdown: result.markdown ?? '', names: result.names ?? {} });
  };

  useEffect(() => {
    void loadList();
    return subscribeDataChanged(() => {
      void loadList();
      if (selected) void loadDetail(selected);
    });
  }, [selected]);

  useEffect(() => {
    if (focusSpecId) setSelected(focusSpecId);
  }, [focusSpecId]);

  useEffect(() => {
    void loadDetail(selected);
  }, [selected]);

  useEffect(() => {
    if (!selected) {
      setReadiness(null);
      setAssumptions([]);
      return;
    }
    void window.mmg.workforce.capabilityGraphReadiness({ workSpecId: selected }).then((result) => {
      const row = result as { ok: boolean; message?: string; plan?: { ready: boolean } };
      if (row.ok) setReadiness({ ready: Boolean(row.plan?.ready), message: row.message ?? '' });
      else setReadiness(null);
    }).catch(() => setReadiness(null));
    void window.mmg.workforce.assumptionsForWork(selected).then((result) => {
      const row = result as { ok: boolean; assumptions?: Array<{ id: string; statement: string; status: string }> };
      setAssumptions(row.ok ? (row.assumptions ?? []) : []);
    }).catch(() => setAssumptions([]));
  }, [selected]);

  const inFlight = detail?.spec && ['executing', 'repairing', 'verifying'].includes(detail.spec.state);
  useEffect(() => {
    if (!inFlight) return undefined;
    const timer = window.setInterval(() => {
      void loadList();
      void loadDetail(selected);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [inFlight, selected]);

  const act = async (run: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await run() as { ok: boolean; message?: string; spec?: WorkSpecification };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      await loadList();
      if (selected) await loadDetail(selected);
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const spec = detail?.spec;
  const who = (id?: string) => (id ? detail?.names[id] ?? id : 'unassigned');
  const canHandOver = (step: WorkStep) => step.executor !== 'deterministic' && !['done', 'skipped', 'canceled'].includes(step.state);
  const open = spec && !['delivered', 'failed', 'canceled'].includes(spec.state);

  return (
    <section className="panel panel-titled" data-testid="work-engine-panel">
      <div className="panel-titlebar">
        <h2>Work requests</h2>
        <span className="topbar-meta">Request → specification → verified result</span>
      </div>
      <div className="panel-titled-body">
        <WorkRequestComposer
          employees={employees}
          onSubmitted={(created) => {
            setSelected(created.id);
            void loadList();
            onChanged?.();
          }}
        />
        <div className="work-engine-layout">
          <ul className="workforce-assignment-list work-spec-list" data-testid="work-spec-list">
            {specs.length === 0 ? (
              <li>
                <p className="page-sub">No work requests yet.</p>
                <CapabilityIllustration surface="work_specification" />
              </li>
            ) : null}
            {specs.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`work-spec-row${item.id === selected ? ' is-active' : ''}`}
                  data-testid="work-spec-row"
                  onClick={() => setSelected(item.id)}
                >
                  <strong>{item.parentSpecId ? '↳ ' : ''}{item.title}</strong>
                  <span className="page-sub">
                    <Chip value={item.outcome ?? item.state} /> {item.stepsDone}/{item.stepsTotal} steps · {policyLabel(item.policy)}
                    {item.pendingApprovals ? ` · ${item.pendingApprovals} to approve` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {spec ? (
            <div className="work-spec-detail" data-testid="work-spec-detail">
              {readiness ? (
                <p className={`work-chip ${readiness.ready ? 'is-good' : 'is-bad'}`} data-testid="capability-readiness">
                  {readiness.ready ? 'Capabilities ready' : 'Capabilities not ready'}: {readiness.message}
                </p>
              ) : null}
              {assumptions.length ? (
                <div className="assumption-work-strip" data-testid="work-assumptions">
                  <strong>Critical assumptions</strong>
                  <ul>
                    {assumptions.slice(0, 5).map((item) => (
                      <li key={item.id}><span className="work-chip">{item.status.replaceAll('_', ' ')}</span> {item.statement}</li>
                    ))}
                  </ul>
                  <button type="button" className="btn" data-testid="work-assumptions-extract" disabled={busy} onClick={() => void act(async () => {
                    const result = await window.mmg.workforce.assumptionsExtract({ workSpecId: selected, persist: true });
                    const row = await window.mmg.workforce.assumptionsForWork(selected) as { ok: boolean; assumptions?: Array<{ id: string; statement: string; status: string }> };
                    if (row.ok) setAssumptions(row.assumptions ?? []);
                    return result;
                  })}>Refresh from this work</button>
                </div>
              ) : selected ? (
                <button type="button" className="btn" data-testid="work-assumptions-extract" disabled={busy} onClick={() => void act(async () => {
                  const result = await window.mmg.workforce.assumptionsExtract({ workSpecId: selected, persist: true });
                  const row = await window.mmg.workforce.assumptionsForWork(selected) as { ok: boolean; assumptions?: Array<{ id: string; statement: string; status: string }> };
                  if (row.ok) setAssumptions(row.assumptions ?? []);
                  return result;
                })}>Identify critical assumptions</button>
              ) : null}
              <header className="work-spec-head">
                <h3 data-testid="work-spec-title">{spec.title}</h3>
                <p className="page-sub">
                  <Chip value={spec.state} testId="work-spec-state" /> {policyLabel(spec.policy)} · {spec.mode} · {spec.workKind}
                  {spec.coordinatorEmployeeId ? ` · coordinated by ${who(spec.coordinatorEmployeeId)}` : ''} · revision {spec.revision}
                </p>
                <p data-testid="work-spec-objective">{spec.objective}</p>
                <div className="button-row">
                  {open ? <button type="button" className="btn" data-testid="work-advance" disabled={busy} onClick={() => void act(() => window.mmg.workforce.workAdvance(spec.id))}>Continue</button> : null}
                  {open ? (
                    <button
                      type="button"
                      className="btn"
                      data-testid="work-cancel"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm('Cancel this work? Open assignments are canceled; verified results stay recorded.')) void act(() => window.mmg.workforce.workCancel(spec.id));
                      }}
                    >
                      Cancel work
                    </button>
                  ) : null}
                </div>
              </header>

              {spec.approvals.some((item) => item.state === 'pending') ? (
                <div className="work-approvals" data-testid="work-approvals">
                  <h4>Needs your approval</h4>
                  {spec.approvals.filter((item) => item.state === 'pending').map((approval) => (
                    <div key={approval.id} className="work-approval" data-testid="work-approval">
                      <p><strong>{approval.scope}</strong></p>
                      <p className="page-sub">{approval.reason}{approval.requestedLimitUsd != null ? ` New ceiling: $${approval.requestedLimitUsd.toFixed(2)}.` : ''}</p>
                      <div className="button-row">
                        <button type="button" className="btn primary" data-testid="work-approve" disabled={busy} onClick={() => void act(() => window.mmg.workforce.workDecide({ specId: spec.id, approvalId: approval.id, grant: true }))}>Approve this only</button>
                        <button type="button" className="btn" data-testid="work-decline" disabled={busy} onClick={() => void act(() => window.mmg.workforce.workDecide({ specId: spec.id, approvalId: approval.id, grant: false }))}>Decline</button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {spec.result ? (
                <div className="work-result" data-testid="work-result">
                  <h4>Result <Chip value={spec.result.outcome} testId="work-result-outcome" /></h4>
                  <p>{spec.result.summary}</p>
                  {spec.result.unresolved.length ? (
                    <ul className="page-sub">{spec.result.unresolved.map((item) => <li key={item}>{item}</li>)}</ul>
                  ) : null}
                </div>
              ) : null}

              {spec.independentReview ? (
                <div className="work-review-panel" data-testid="work-independent-review">
                  <h4>Independent verification</h4>
                  <p className="page-sub" data-testid="work-review-summary">
                    Levels {spec.independentReview.requiredLevels.join('+')} · {words(spec.independentReview.disposition)}
                    · repair {spec.independentReview.repairAttempts}/{spec.independentReview.maxRepairRounds}
                    {spec.independentReview.assignedReviewerIds.length
                      ? ` · reviewers ${spec.independentReview.assignedReviewerIds.map((id) => who(id)).join(', ')}`
                      : ''}
                  </p>
                  <ul className="page-sub" data-testid="work-review-rationale">
                    {spec.independentReview.rationale.map((line) => <li key={line}>{line}</li>)}
                  </ul>
                  {(spec.reviewFindings ?? []).length ? (
                    <ul data-testid="work-review-findings">
                      {(spec.reviewFindings ?? []).map((finding) => (
                        <li key={finding.id} data-testid="work-review-finding" data-status={finding.status} data-blocking={finding.blocking ? '1' : '0'}>
                          <Chip value={finding.status} /> <Chip value={finding.severity} />
                          {finding.blocking ? <span className="work-chip is-bad">blocking</span> : null}
                          {' '}{finding.description}
                          {finding.location ? <span className="page-sub"> @ {finding.location}</span> : null}
                          <span className="page-sub"> — {finding.recommendedAction}</span>
                          {finding.status === 'open' ? (
                            <span className="button-row">
                              <button type="button" className="btn" disabled={busy} data-testid="work-finding-fixed" onClick={() => void act(() => window.mmg.workforce.workReviewResolveFinding({ specId: spec.id, findingId: finding.id, status: 'fixed', note: 'Corrected and re-verified.' }))}>Mark fixed</button>
                              <button type="button" className="btn" disabled={busy} data-testid="work-finding-false" onClick={() => void act(() => window.mmg.workforce.workReviewResolveFinding({ specId: spec.id, findingId: finding.id, status: 'false_positive', note: 'Not a verified defect after evidence review.' }))}>False positive</button>
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="page-sub">No review findings recorded yet.</p>
                  )}
                </div>
              ) : null}

              <h4>Plan</h4>
              <ol className="work-steps" data-testid="work-steps">
                {spec.steps.map((step) => (
                  <li key={step.id} data-testid="work-step">
                    <div className="work-step-head">
                      <strong>{step.title}</strong> <Chip value={step.state} />
                      <span className="page-sub"> {who(step.employeeId)} · {words(step.executor)}{step.taskId ? ` · ${step.taskId}` : ''}{step.delivery ? (step.delivery.confirmed ? ' · delivered' : ' · not delivered') : ''}</span>
                    </div>
                    {step.skipReason ? <p className="page-sub">Skipped: {step.skipReason}</p> : null}
                    {step.error ? <p className="page-sub">{step.error}</p> : null}
                    {step.output ? <details><summary className="page-sub">Output</summary><pre className="work-spec-markdown">{step.output}</pre></details> : null}
                    {step.evidence.length ? (
                      <p className="page-sub">Evidence: {step.evidence.map((item) => `${item.kind}${item.passed === false ? ' ✗' : ''} (${item.producedBy})`).join(', ')}</p>
                    ) : null}
                    <div className="button-row">
                      {['failed', 'blocked'].includes(step.state) ? (
                        <button type="button" className="btn" data-testid="work-retry" disabled={busy} onClick={() => void act(() => window.mmg.workforce.workRetry({ specId: spec.id, stepId: step.id }))}>Retry</button>
                      ) : null}
                      {canHandOver(step) && employees.length ? (
                        <>
                          <select value={handTo[step.id] ?? ''} onChange={(event) => setHandTo({ ...handTo, [step.id]: event.target.value })} aria-label="Hand over to">
                            <option value="">Hand over to…</option>
                            {employees.filter((item) => item.id !== step.employeeId).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                          </select>
                          <button
                            type="button"
                            className="btn"
                            disabled={busy || !handTo[step.id]}
                            onClick={() => void act(() => window.mmg.workforce.workReassign({ specId: spec.id, stepId: step.id, employeeId: handTo[step.id] }))}
                          >
                            Hand over
                          </button>
                        </>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>

              <h4>Acceptance criteria</h4>
              <ul className="work-criteria" data-testid="work-criteria">
                {spec.acceptanceCriteria.map((item) => (
                  <li key={item.id}><Chip value={item.status} /> {item.text}<span className="page-sub"> — {item.verification.description}{item.note ? ` ${item.note}` : ''}</span></li>
                ))}
              </ul>

              <p className="page-sub" data-testid="work-usage">
                Cost ${spec.usage.costUsd.toFixed(3)} of ${spec.limits.maxCostUsd.toFixed(2)} · {spec.usage.modelCalls} model call(s) · {spec.usage.stepsExecuted} step run(s)
              </p>
              {spec.deliverables.length ? (
                <p className="page-sub">Deliverables: {spec.deliverables.map((item) => `${item.produced ? '✓' : '○'} ${item.title}${item.ref ? ` (${item.ref})` : ''}`).join(' · ')}</p>
              ) : null}
              <details>
                <summary className="page-sub">Context ({spec.context.refs.length} reference{spec.context.refs.length === 1 ? '' : 's'})</summary>
                <p className="page-sub">{spec.context.summary}</p>
                <ul className="page-sub">{spec.context.refs.map((item) => <li key={item.ref}>[{words(item.kind)}] {item.title ?? item.ref}</li>)}</ul>
              </details>
              <details data-testid="work-spec-readable">
                <summary className="page-sub">Readable specification</summary>
                <pre className="work-spec-markdown">{detail?.markdown}</pre>
              </details>
            </div>
          ) : (
            <p className="page-sub">Select a request to see its specification, plan and result.</p>
          )}
        </div>
      </div>
    </section>
  );
}
