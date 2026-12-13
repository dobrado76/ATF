import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AttentionAnalysis, AttentionItem, AttentionPreferences } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

type Counts = { open: number; critical: number; watching: number; snoozed: number; resolved: number };
type ListResult = { ok: boolean; message?: string; items?: AttentionItem[]; preferences?: AttentionPreferences; analyses?: AttentionAnalysis[]; counts?: Counts; lastCycleAt?: string };

const words = (value: string) => value.replaceAll('_', ' ');

const RESPONSE_LABEL: Record<string, string> = {
  inform: 'Inform',
  watch: 'Watch',
  investigate_knowledge: 'Investigate the knowledge',
  task_proposal: 'Propose operational work',
  product_proposal: 'Propose an MCC improvement',
  decision_review: 'Review the decision',
  human_escalation: 'Needs you now',
};

const ESCALATION_LABEL: Record<string, string> = { chief_of_staff: 'Chief of Staff', advisor: 'Advisor', human: 'you' };

function priorityTone(priority: string): string {
  if (priority === 'critical') return 'is-bad';
  if (priority === 'high') return 'is-warn';
  return '';
}

function stamp(value?: string): string {
  return value ? value.slice(0, 16).replace('T', ' ') : '';
}

const SNOOZE: Array<{ label: string; hours: number }> = [
  { label: '4 hours', hours: 4 },
  { label: '1 day', hours: 24 },
  { label: '1 week', hours: 24 * 7 },
];

export function AttentionPanel({
  employees,
  focusItemId,
  onChanged,
}: {
  employees: Array<{ id: string; label: string }>;
  focusItemId?: string;
  onChanged?: () => void;
}) {
  const [data, setData] = useState<ListResult>({ ok: true });
  const [selected, setSelected] = useState(focusItemId ?? '');
  const [showClosed, setShowClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [assignee, setAssignee] = useState('');
  const [snoozeHours, setSnoozeHours] = useState(24);
  const [prefsDraft, setPrefsDraft] = useState<AttentionPreferences | null>(null);

  const load = async () => {
    const result = await window.mmg.workforce.attentionList({ includeClosed: showClosed }) as ListResult;
    setData(result);
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, [showClosed]);

  useEffect(() => {
    if (focusItemId) setSelected(focusItemId);
  }, [focusItemId]);

  const items = data.items ?? [];
  const item = items.find((entry) => entry.id === selected) ?? items[0];
  const analyses = data.analyses ?? [];
  const running = item ? analyses.find((entry) => entry.itemId === item.id && entry.state === 'running') : undefined;
  const lastAnalysis = item ? analyses.filter((entry) => entry.itemId === item.id).at(-1) : undefined;
  const closed = item ? ['resolved', 'dismissed'].includes(item.state) : false;
  const name = (id: string) => employees.find((entry) => entry.id === id)?.label ?? id;

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as { ok: boolean; message?: string };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      await load();
      if (result.ok) onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const act = (action: string, extra: Record<string, unknown> = {}) => item && run(() => window.mmg.workforce.attentionAct({ itemId: item.id, action, ...extra }));
  const counts = data.counts;
  const prefs = prefsDraft ?? data.preferences;
  const setPref = <K extends keyof AttentionPreferences>(key: K, value: AttentionPreferences[K]) => prefs && setPrefsDraft({ ...prefs, [key]: value });
  const numberPref = (key: keyof AttentionPreferences, label: string, step = 1) => (
    <label className="attention-pref">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        value={String(prefs?.[key] ?? '')}
        onChange={(event) => setPref(key, Number(event.target.value) as never)}
        data-testid={`attention-pref-${key}`}
      />
    </label>
  );

  return (
    <section className="panel panel-titled" data-testid="attention-panel">
      <div className="panel-titlebar">
        <h2>Needs attention</h2>
        <span className="topbar-meta" data-testid="attention-counts">
          {counts ? `${counts.open} open${counts.critical ? ` · ${counts.critical} critical` : ''} · ${counts.watching} in hand · ${counts.snoozed} snoozed` : 'Not scanned yet'}
          {data.lastCycleAt ? ` · checked ${stamp(data.lastCycleAt)}` : ''}
        </span>
      </div>
      <div className="panel-titled-body">
        {!data.ok ? <p className="page-sub">{data.message}</p> : null}
        <div className="attention-toolbar">
          <button type="button" className="btn" disabled={busy} data-testid="attention-scan" onClick={() => void run(() => window.mmg.workforce.attentionScan())}
            title="Run the deterministic checks now. No model is called.">
            Check now
          </button>
          <label className="attention-toggle">
            <input type="checkbox" checked={showClosed} onChange={(event) => setShowClosed(event.target.checked)} data-testid="attention-show-closed" />
            Show resolved and dismissed
          </label>
        </div>
        {items.length === 0 ? (
          <p className="dash-empty" data-testid="attention-empty">Nothing needs attention. MCC keeps checking as work and the library change.</p>
        ) : (
          <div className="attention-layout">
            <ul className="attention-list" aria-label="Attention items">
              {items.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    className={`attention-row${entry.id === item?.id ? ' is-active' : ''}`}
                    data-testid="attention-item"
                    data-key={entry.correlationKey}
                    data-state={entry.state}
                    onClick={() => setSelected(entry.id)}
                  >
                    <span className={`work-chip ${priorityTone(entry.priority)}`}>{entry.priority}</span>
                    <span className="attention-row-body">
                      <strong>{entry.title}</strong>
                      <span className="topbar-meta">
                        {words(entry.state)} · {RESPONSE_LABEL[entry.response] ?? words(entry.response)}
                        {entry.occurrences > 1 ? ` · seen ${entry.occurrences}×` : ''}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {item ? (
              <article className="attention-detail" data-testid="attention-detail" data-key={item.correlationKey}>
                <header>
                  <h3>{item.title}</h3>
                  <p>{item.summary}</p>
                  <p className="topbar-meta">
                    Score {item.score} · {words(item.type)} · severity {item.severity} · first seen {stamp(item.firstSeenAt)}
                    {item.resolvedAt ? ` · resolved ${stamp(item.resolvedAt)}` : ''}
                  </p>
                </header>
                <div className="attention-recommend" data-testid="attention-recommendation">
                  <strong>Recommended: {RESPONSE_LABEL[item.response] ?? words(item.response)}</strong>
                  {item.escalateTo ? <span> · escalated to {ESCALATION_LABEL[item.escalateTo] ?? item.escalateTo}</span> : null}
                  {item.handledBy ? <p className="page-sub">{item.handledBy}</p> : null}
                  {item.resolution ? <p className="page-sub">{item.resolution}</p> : null}
                </div>
                <div className="attention-columns">
                  <section>
                    <h4>Why this priority</h4>
                    <ul data-testid="attention-reasons">{item.scoreReasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                  </section>
                  <section>
                    <h4>Evidence</h4>
                    <ul data-testid="attention-evidence">
                      {item.evidence.map((entry) => (
                        <li key={`${entry.kind}:${entry.ref}`}>
                          <code>{entry.kind}</code> {entry.ref}{entry.note ? ` — ${entry.note}` : ''}
                        </li>
                      ))}
                    </ul>
                  </section>
                  <section>
                    <h4>Affects</h4>
                    <ul>
                      {item.affected.objectiveIds.length ? <li>Objectives: {item.affected.objectiveIds.join(', ')}</li> : <li>No linked objective</li>}
                      {item.affected.projectIds.length ? <li>Projects: {item.affected.projectIds.join(', ')}</li> : null}
                      {item.affected.employeeIds.length ? <li>People: {item.affected.employeeIds.map(name).join(', ')}</li> : null}
                      {item.affected.taskIds.length ? <li>Tasks: {item.affected.taskIds.join(', ')}</li> : null}
                    </ul>
                    <p className="page-sub">Resolves when: {item.resolutionCondition}</p>
                  </section>
                </div>
                {item.links.planningProposalId || item.links.taskId || item.links.workSpecId ? (
                  <p className="attention-links" data-testid="attention-links">
                    {item.links.planningProposalId ? <span>Proposal {item.links.planningProposalId} (Test &amp; Autonomy → Organisational review)</span> : null}
                    {item.links.taskId ? <span>Assignment {item.links.taskId}</span> : null}
                    {item.links.workSpecId ? <Link to={`/workforce?work=${encodeURIComponent(item.links.workSpecId)}`}>Analysis {item.links.workSpecId}</Link> : null}
                  </p>
                ) : null}
                {lastAnalysis ? (
                  <p className="page-sub" data-testid="attention-analysis">
                    Analysis {words(lastAnalysis.state)}{lastAnalysis.costUsd ? ` · $${lastAnalysis.costUsd.toFixed(3)}` : ''}{lastAnalysis.note ? ` — ${lastAnalysis.note}` : ''}
                  </p>
                ) : null}
                <div className="attention-actions">
                  {closed ? (
                    item.state === 'dismissed' ? (
                      <button type="button" className="btn" disabled={busy} data-testid="attention-reopen" onClick={() => void act('reopen')}>Reopen</button>
                    ) : (
                      <span className="page-sub">Resolved. It reopens by itself if the issue returns.</span>
                    )
                  ) : (
                    <>
                      {item.type === 'assignment_stalled' && item.subject.kind === 'task' ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={busy}
                            data-testid="attention-reroute"
                            title="Reroute this stalled assignment to a different capable employee in one click (uses the selected employee if chosen, otherwise picks a capable fallback)."
                            onClick={() => void run(async () => {
                              const res = await window.mmg.workforce.command({
                                action: 'rerouteAssignment',
                                taskId: item.subject.id,
                                ...(assignee ? { targetEmployeeId: assignee } : {}),
                              }) as Record<string, unknown>;
                              if (res.ok) await window.mmg.workforce.attentionScan();
                              return res;
                            })}
                          >
                            {assignee ? `Reroute to ${name(assignee)}` : 'Reroute now'}
                          </button>
                          <button
                            type="button"
                            className="btn"
                            disabled={busy}
                            data-testid="attention-dispatch-stalled"
                            title="Dispatch this stalled assignment on its current assignee without rerouting."
                            onClick={() => void run(async () => {
                              const res = await window.mmg.workforce.command({
                                action: 'dispatch',
                                taskId: item.subject.id,
                              }) as Record<string, unknown>;
                              if (res.ok) await window.mmg.workforce.attentionScan();
                              return res;
                            })}
                          >
                            Dispatch
                          </button>
                        </>
                      ) : null}
                      <button type="button" className="btn btn-primary" disabled={busy || Boolean(item.links.planningProposalId)} data-testid="attention-propose"
                        title="Raise a reviewable planning proposal. Nothing runs until you approve it."
                        onClick={() => void run(() => window.mmg.workforce.attentionPropose({ itemId: item.id }))}>
                        {item.links.planningProposalId ? 'Proposed' : 'Propose'}
                      </button>
                      <span className="attention-assign">
                        <select value={assignee} onChange={(event) => setAssignee(event.target.value)} data-testid="attention-assign-select" aria-label="Assign to">
                          <option value="">Assign to…</option>
                          {employees.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
                        </select>
                        <button type="button" className="btn" disabled={busy || !assignee} data-testid="attention-assign"
                          onClick={() => void run(() => window.mmg.workforce.attentionAssign({ itemId: item.id, employeeId: assignee }))}>
                          Assign
                        </button>
                      </span>
                      {running ? (
                        <button type="button" className="btn" disabled={busy} data-testid="attention-cancel-analysis" onClick={() => void run(() => window.mmg.workforce.attentionCancelAnalysis({ itemId: item.id }))}>
                          Cancel analysis
                        </button>
                      ) : (
                        <button type="button" className="btn" disabled={busy} data-testid="attention-analyse"
                          title={`Plan-only analysis through the Work Engine, capped at $${(prefs?.analysisMaxCostUsd ?? 0).toFixed(2)}. Uses your model routing.`}
                          onClick={() => void run(() => window.mmg.workforce.attentionAnalyse({ itemId: item.id }))}>
                          Analyse{item.requiresSemantic ? ' (recommended)' : ''}
                        </button>
                      )}
                      {item.state !== 'acknowledged' ? <button type="button" className="btn" disabled={busy} data-testid="attention-acknowledge" onClick={() => void act('acknowledge')}>Acknowledge</button> : null}
                      {item.state !== 'watching' ? <button type="button" className="btn" disabled={busy} data-testid="attention-watch" onClick={() => void act('watch')}>Watch</button> : null}
                      <span className="attention-assign">
                        <select value={snoozeHours} onChange={(event) => setSnoozeHours(Number(event.target.value))} aria-label="Snooze for">
                          {SNOOZE.map((entry) => <option key={entry.hours} value={entry.hours}>{entry.label}</option>)}
                        </select>
                        <button type="button" className="btn" disabled={busy} data-testid="attention-snooze"
                          onClick={() => void act('snooze', { until: new Date(Date.now() + snoozeHours * 3_600_000).toISOString() })}>
                          Snooze
                        </button>
                      </span>
                      <button type="button" className="btn" disabled={busy} data-testid="attention-dismiss" onClick={() => void act('dismiss')}
                        title="Stays quiet unless it gets more severe.">
                        Dismiss
                      </button>
                    </>
                  )}
                </div>
                <details className="attention-history" data-testid="attention-history">
                  <summary>Review history ({item.history.length})</summary>
                  <ol>
                    {item.history.map((entry, index) => (
                      <li key={`${entry.at}-${index}`}>{stamp(entry.at)} · {entry.actor} · {words(entry.event)}{entry.note ? ` — ${entry.note}` : ''}</li>
                    ))}
                  </ol>
                </details>
              </article>
            ) : null}
          </div>
        )}
        {prefs ? (
          <details className="attention-prefs" data-testid="attention-prefs">
            <summary>Attention and notification preferences</summary>
            <div className="attention-pref-grid">
              <label className="attention-pref">
                <span>Ignore below severity</span>
                <select value={prefs.minSeverity} onChange={(event) => setPref('minSeverity', event.target.value as AttentionPreferences['minSeverity'])} data-testid="attention-pref-minSeverity">
                  {['info', 'low', 'medium', 'high', 'critical'].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label className="attention-pref">
                <span>Notify from priority</span>
                <select value={prefs.notifyMinPriority} onChange={(event) => setPref('notifyMinPriority', event.target.value as AttentionPreferences['notifyMinPriority'])}>
                  {['low', 'medium', 'high', 'critical'].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label className="attention-pref attention-pref-check">
                <input type="checkbox" checked={prefs.desktopNotices} onChange={(event) => setPref('desktopNotices', event.target.checked)} />
                <span>Desktop notifications</span>
              </label>
              {numberPref('escalateChiefOfStaffAt', 'Chief of Staff from score')}
              {numberPref('escalateHumanAt', 'You from score')}
              <label className="attention-pref attention-pref-check">
                <input type="checkbox" checked={prefs.escalateAdvisorForDecisions} onChange={(event) => setPref('escalateAdvisorForDecisions', event.target.checked)} />
                <span>Send decision reviews to the Advisor</span>
              </label>
              {numberPref('cooldownHours', 'Repeat cooldown (hours)')}
              {numberPref('maxNewItemsPerCycle', 'New items per check')}
              <label className="attention-pref">
                <span>Analysis</span>
                <select value={prefs.analysisMode} onChange={(event) => setPref('analysisMode', event.target.value as AttentionPreferences['analysisMode'])} data-testid="attention-pref-analysisMode">
                  <option value="on_demand">Only when I ask</option>
                  <option value="policy_authorised">Automatic for ambiguous items</option>
                </select>
              </label>
              {numberPref('autoAnalyseMinScore', 'Automatic analysis from score')}
              {numberPref('maxAnalysesPerDay', 'Analyses per day')}
              {numberPref('analysisMaxCostUsd', 'Cost cap per analysis ($)', 0.05)}
              {numberPref('analysisMonthlyBudgetUsd', 'Monthly analysis budget ($)', 1)}
              <label className="attention-pref attention-pref-wide">
                <span>Muted types (comma separated)</span>
                <input
                  value={prefs.mutedTypes.join(', ')}
                  onChange={(event) => setPref('mutedTypes', event.target.value.split(',').map((value) => value.trim()).filter(Boolean))}
                  placeholder="e.g. repeated_manual_work, library_signal"
                />
              </label>
              <label className="attention-pref attention-pref-wide">
                <span>Focus projects (comma separated ids)</span>
                <input value={prefs.focusProjectIds.join(', ')} onChange={(event) => setPref('focusProjectIds', event.target.value.split(',').map((value) => value.trim()).filter(Boolean))} />
              </label>
            </div>
            <div className="attention-actions">
              <button type="button" className="btn btn-primary" disabled={busy || !prefsDraft} data-testid="attention-prefs-save"
                onClick={() => void run(async () => {
                  const result = await window.mmg.workforce.attentionSetPreferences(prefsDraft as unknown as Record<string, unknown>);
                  if ((result as { ok?: boolean }).ok) setPrefsDraft(null);
                  return result;
                })}>
                Save preferences
              </button>
              {prefsDraft ? <button type="button" className="btn" onClick={() => setPrefsDraft(null)}>Discard changes</button> : null}
            </div>
          </details>
        ) : null}
      </div>
    </section>
  );
}
