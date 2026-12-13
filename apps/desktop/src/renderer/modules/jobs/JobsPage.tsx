import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, FolderOpen, Pencil } from 'lucide-react';
import type {
  EvaluationCriterionDto,
  JobRecordDto,
  ProposalScoreDto,
  ProviderPerformanceDto,
} from '../../../shared/contracts';
import { asArray, hasMmg, subscribeDataChanged } from '../../mmg/api';
import { EntityLifecycleActions } from '../../components/EntityLifecycleActions';
import { JobEntityDialog, type JobEntityKind } from '../../components/JobEntityDialog';
import { PageTitle } from '../../components/PageTitle';
import { formatLabel } from '../../lib/formatLabel';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

type Tab = 'requests' | 'providers' | 'engagements' | 'pipeline';

type DialogMode =
  | { kind: JobEntityKind }
  | { entityId: string }
  | null;

const TABS: Tab[] = ['requests', 'providers', 'engagements', 'pipeline'];

export function JobsPage() {
  const refresh = useAppStore((s) => s.refresh);
  const [tab, setTab] = useState<Tab>('requests');
  const [requests, setRequests] = useState<JobRecordDto[]>([]);
  const [providers, setProviders] = useState<JobRecordDto[]>([]);
  const [engagements, setEngagements] = useState<JobRecordDto[]>([]);
  const [proposals, setProposals] = useState<JobRecordDto[]>([]);
  const [submissions, setSubmissions] = useState<JobRecordDto[]>([]);
  const [payments, setPayments] = useState<JobRecordDto[]>([]);

  const [selectedRequest, setSelectedRequest] = useState<string | null>(null);
  const [scores, setScores] = useState<ProposalScoreDto[]>([]);
  const [criteria, setCriteria] = useState<EvaluationCriterionDto[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<string | null>(null);
  const [performance, setPerformance] = useState<ProviderPerformanceDto | null>(null);
  const [dialog, setDialog] = useState<DialogMode>(null);

  const reload = async () => {
    if (!hasMmg()) {
      setRequests([]);
      setProviders([]);
      setEngagements([]);
      setProposals([]);
      setSubmissions([]);
      setPayments([]);
      return;
    }
    const [req, prov, eng, prop, sub, pay] = await Promise.all([
      window.mmg.jobs.list('job_request'),
      window.mmg.jobs.list('provider'),
      window.mmg.jobs.list('engagement'),
      window.mmg.jobs.list('job_proposal'),
      window.mmg.jobs.list('submission'),
      window.mmg.jobs.list('payment'),
    ]);
    setRequests(asArray(req));
    setProviders(asArray(prov));
    setEngagements(asArray(eng));
    setProposals(asArray(prop));
    setSubmissions(asArray(sub));
    setPayments(asArray(pay));
  };

  useEffect(() => {
    void reload();
    return subscribeDataChanged(() => void reload());
  }, []);

  const openComparison = async (id: string) => {
    setSelectedRequest(id);
    const result = await window.mmg.jobs.scoreRequest(id);
    if (result.ok && result.scores) {
      setScores(result.scores);
      setCriteria(result.criteria ?? []);
    } else {
      setScores([]);
      setCriteria([]);
      flashStatus(result.message ?? 'Scoring failed', 'warning');
    }
  };

  const openProvider = async (id: string) => {
    setSelectedProvider(id);
    setPerformance(await window.mmg.jobs.providerPerformance(id));
  };

  const providerName = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of providers) map.set(p.id, str(p.record.title));
    return map;
  }, [providers]);

  const requestName = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of requests) map.set(r.id, str(r.record.title));
    return map;
  }, [requests]);

  const pipeline = useMemo(() => {
    const count = (rows: JobRecordDto[], field = 'status') => {
      const out: Record<string, number> = {};
      for (const r of rows) {
        const k = str(r.record[field]) || '(none)';
        out[k] = (out[k] ?? 0) + 1;
      }
      return out;
    };
    const openPayRows = payments.filter((p) =>
      ['scheduled', 'pending'].includes(str(p.record.status)),
    );
    return {
      requests: count(requests),
      providers: count(providers),
      engagements: count(engagements),
      proposals: count(proposals),
      submissions: count(submissions),
      openPayments: openPayRows.reduce(
        (sum, p) => sum + (num(p.record.amount) ?? 0),
        0,
      ),
      openPaymentCount: openPayRows.length,
    };
  }, [requests, providers, engagements, proposals, submissions, payments]);

  const proposalsForSelected = useMemo(
    () =>
      selectedRequest
        ? proposals.filter((p) => str(p.record.jobRequestId) === selectedRequest)
        : [],
    [proposals, selectedRequest],
  );

  const onDialogChanged = () => {
    void reload().then(() => refresh());
  };

  return (
    <div>
      <PageTitle hint="Outsourced work: requests → proposals → engagements → submissions → payments. Compare proposals with weighted scorecards; track provider performance.">
        Jobs & Contracts
      </PageTitle>

      <div className="toolbar">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            className={`btn${tab === t ? ' primary' : ''}`}
            onClick={() => setTab(t)}
          >
            {formatLabel(t)}
          </button>
        ))}
        <span style={{ marginLeft: 'auto' }} />
        {tab === 'requests' ? (
          <button type="button" className="btn primary" onClick={() => setDialog({ kind: 'job_request' })}>
            Add job
          </button>
        ) : null}
        {tab === 'providers' ? (
          <button type="button" className="btn primary" onClick={() => setDialog({ kind: 'provider' })}>
            Add provider
          </button>
        ) : null}
        {tab === 'engagements' ? (
          <button type="button" className="btn primary" onClick={() => setDialog({ kind: 'engagement' })}>
            Add engagement
          </button>
        ) : null}
      </div>

      {tab === 'requests' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 16 }}>
          <section className="panel">
            <h3>Job requests ({requests.length})</h3>
            {requests.length === 0 ? (
              <div className="empty">No job requests yet. Use Add job to create one.</div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Status</th>
                    <th>Priority</th>
                    <th>Budget</th>
                    <th>Deadline</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((r) => {
                    const min = num(r.record.budgetMin);
                    const max = num(r.record.budgetMax);
                    const budget =
                      min != null || max != null
                        ? `${min ?? '—'}–${max ?? '—'}${r.record.currency ? ` ${str(r.record.currency)}` : ''}`
                        : '—';
                    const jobUrl = str(r.record.url).trim();
                    const folder = str(r.record.workingFolder).trim();
                    return (
                      <tr
                        key={r.id}
                        className={selectedRequest === r.id ? 'is-selected' : undefined}
                        style={selectedRequest === r.id ? { outline: '1px solid var(--color-info)' } : undefined}
                      >
                        <td>
                          <div>{str(r.record.title)}</div>
                          {str(r.record.description).trim() ? (
                            <div className="topbar-meta" style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {str(r.record.description).trim()}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <span className="badge info">{formatLabel(str(r.record.status))}</span>
                        </td>
                        <td>{formatLabel(str(r.record.priority))}</td>
                        <td className="topbar-meta">{budget}</td>
                        <td className="topbar-meta">{str(r.record.deadline).slice(0, 10) || '—'}</td>
                        <td>
                          <div className="toolbar" style={{ margin: 0, gap: 4 }}>
                            <button
                              type="button"
                              className="btn icon"
                              title="Edit"
                              aria-label="Edit job request"
                              onClick={() => setDialog({ entityId: r.id })}
                            >
                              <Pencil size={14} strokeWidth={1.75} aria-hidden />
                            </button>
                            <button
                              type="button"
                              className="btn icon"
                              title={jobUrl ? 'Open job URL in browser' : 'No job URL set'}
                              aria-label="Open job URL"
                              disabled={!jobUrl}
                              onClick={() => {
                                void (async () => {
                                  const res = await window.mmg.shell.openExternalUrl(jobUrl);
                                  if (!res.ok) flashStatus(res.message ?? 'Could not open URL', 'error');
                                })();
                              }}
                            >
                              <ExternalLink size={14} strokeWidth={1.75} aria-hidden />
                            </button>
                            <button
                              type="button"
                              className="btn icon"
                              title={folder ? 'Reveal assets folder' : 'No assets folder set'}
                              aria-label="Reveal assets folder"
                              disabled={!folder}
                              onClick={() => {
                                void (async () => {
                                  const res = await window.mmg.shell.revealAbsolute(folder);
                                  if (!res.ok) flashStatus(res.message ?? 'Could not reveal folder', 'error');
                                })();
                              }}
                            >
                              <FolderOpen size={14} strokeWidth={1.75} aria-hidden />
                            </button>
                            <button type="button" className="btn" onClick={() => void openComparison(r.id)}>
                              Compare
                            </button>
                            <EntityLifecycleActions
                              id={r.id}
                              onDone={() => void reload().then(() => refresh())}
                              compact
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
          <section className="panel">
            <h3>Proposal comparison</h3>
            {!selectedRequest ? (
              <div className="empty">Select Compare on a job request to score its proposals.</div>
            ) : (
              <>
                <div className="topbar-meta" style={{ marginBottom: 8 }}>
                  {requestName.get(selectedRequest) ?? selectedRequest}
                  {' · '}
                  {proposalsForSelected.length} proposal{proposalsForSelected.length === 1 ? '' : 's'}
                </div>
                {scores.length === 0 ? (
                  <div className="empty">No proposals to compare for this request.</div>
                ) : (
                  <table className="table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Provider</th>
                        <th>Score</th>
                        {criteria.map((c) => (
                          <th key={c.key}>
                            {c.label ?? c.key}
                            {c.mandatory ? ' *' : ''} ({c.weight})
                          </th>
                        ))}
                        <th>Amount</th>
                        <th>Days</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scores.map((s) => (
                        <tr key={s.proposalId} style={{ opacity: s.disqualified ? 0.5 : 1 }}>
                          <td>{s.rank}</td>
                          <td>
                            {providerName.get(s.providerId) ?? s.providerId}
                            {s.disqualified ? (
                              <div className="topbar-meta" title={s.disqualifiedReasons.join('; ')}>
                                Disqualified
                              </div>
                            ) : null}
                          </td>
                          <td>
                            <strong>{s.weightedScore}</strong>
                          </td>
                          {criteria.map((c) => {
                            const b = s.breakdown.find((x) => x.key === c.key);
                            return <td key={c.key}>{b ? b.raw : '—'}</td>;
                          })}
                          <td>{s.amount ?? '—'}</td>
                          <td>{s.timelineDays ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            )}
          </section>
        </div>
      ) : null}

      {tab === 'providers' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: 16 }}>
          <section className="panel">
            <h3>Providers ({providers.length})</h3>
            {providers.length === 0 ? (
              <div className="empty">No providers yet. Use Add provider to create one.</div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Rating</th>
                    <th>Contact</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {providers.map((p) => (
                    <tr
                      key={p.id}
                      style={
                        selectedProvider === p.id ? { outline: '1px solid var(--color-info)' } : undefined
                      }
                    >
                      <td>{str(p.record.title)}</td>
                      <td className="topbar-meta">{str(p.record.providerType) || '—'}</td>
                      <td>
                        <span className="badge info">{formatLabel(str(p.record.status))}</span>
                      </td>
                      <td>
                        {num(p.record.rating) != null ? (
                          <span className="badge success">★ {num(p.record.rating)}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="topbar-meta">{str(p.record.contactEmail) || '—'}</td>
                      <td>
                        <div className="toolbar" style={{ margin: 0, gap: 4 }}>
                          <button
                            type="button"
                            className="btn icon"
                            title="Edit"
                            aria-label="Edit provider"
                            onClick={() => setDialog({ entityId: p.id })}
                          >
                            <Pencil size={14} strokeWidth={1.75} aria-hidden />
                          </button>
                          <button type="button" className="btn" onClick={() => void openProvider(p.id)}>
                            Analytics
                          </button>
                          <EntityLifecycleActions
                            id={p.id}
                            onDone={() => void reload().then(() => refresh())}
                            compact
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section className="panel">
            <h3>Provider performance</h3>
            {!performance ? (
              <div className="empty">Select Analytics on a provider to see roll-up metrics.</div>
            ) : (
              <div>
                <h4>{providerName.get(selectedProvider ?? '') ?? selectedProvider}</h4>
                <div className="toolbar" style={{ flexWrap: 'wrap' }}>
                  <span className="badge info">Engagements: {performance.engagements}</span>
                  <span className="badge info">Active: {performance.activeEngagements}</span>
                  <span className="badge success">Completed: {performance.completedEngagements}</span>
                  <span className="badge info">Contract value: {performance.totalContractValue}</span>
                  <span className="badge success">Paid: {performance.totalPaid}</span>
                  <span className="badge info">
                    Acceptance:{' '}
                    {performance.acceptanceRate == null
                      ? '—'
                      : `${Math.round(performance.acceptanceRate * 100)}%`}
                  </span>
                  <span className="badge info">
                    Completion:{' '}
                    {performance.completionRate == null
                      ? '—'
                      : `${Math.round(performance.completionRate * 100)}%`}
                  </span>
                </div>
              </div>
            )}
          </section>
        </div>
      ) : null}

      {tab === 'engagements' ? (
        <section className="panel">
          <h3>Engagements ({engagements.length})</h3>
          {engagements.length === 0 ? (
            <div className="empty">No engagements yet. Link a provider to a job request with Add engagement.</div>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Provider</th>
                  <th>Job request</th>
                  <th>Status</th>
                  <th>Contract</th>
                  <th>Dates</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {engagements.map((e) => {
                  const amount = num(e.record.contractAmount);
                  const start = str(e.record.startDate).slice(0, 10);
                  const end = str(e.record.endDate).slice(0, 10);
                  return (
                    <tr key={e.id}>
                      <td>{str(e.record.title)}</td>
                      <td>{providerName.get(str(e.record.providerId)) ?? (str(e.record.providerId) || '—')}</td>
                      <td>
                        {requestName.get(str(e.record.jobRequestId)) ??
                          (str(e.record.jobRequestId) || '—')}
                      </td>
                      <td>
                        <span className="badge info">{formatLabel(str(e.record.status))}</span>
                      </td>
                      <td>
                        {amount != null
                          ? `${amount}${e.record.currency ? ` ${str(e.record.currency)}` : ''}`
                          : '—'}
                      </td>
                      <td className="topbar-meta">
                        {start || end ? `${start || '—'} → ${end || '—'}` : '—'}
                      </td>
                      <td>
                        <div className="toolbar" style={{ margin: 0, gap: 4 }}>
                          <button
                            type="button"
                            className="btn icon"
                            title="Edit"
                            aria-label="Edit engagement"
                            onClick={() => setDialog({ entityId: e.id })}
                          >
                            <Pencil size={14} strokeWidth={1.75} aria-hidden />
                          </button>
                          <EntityLifecycleActions
                            id={e.id}
                            onDone={() => void reload().then(() => refresh())}
                            compact
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      ) : null}

      {tab === 'pipeline' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          {(
            [
              ['Requests', pipeline.requests],
              ['Providers', pipeline.providers],
              ['Proposals', pipeline.proposals],
              ['Engagements', pipeline.engagements],
              ['Submissions', pipeline.submissions],
            ] as Array<[string, Record<string, number>]>
          ).map(([label, counts]) => (
            <section key={label} className="panel">
              <h3>{label}</h3>
              {Object.keys(counts).length === 0 ? (
                <div className="empty">None</div>
              ) : (
                Object.entries(counts).map(([k, v]) => (
                  <div key={k} className="toolbar" style={{ marginBottom: 2 }}>
                    <span style={{ minWidth: 140 }}>{formatLabel(k)}</span>
                    <span className="badge info">{v}</span>
                  </div>
                ))
              )}
            </section>
          ))}
          <section className="panel">
            <h3>Outstanding payments</h3>
            <div className="badge danger" style={{ fontSize: 18, marginBottom: 8 }}>
              {pipeline.openPayments}
            </div>
            <div className="topbar-meta">
              {pipeline.openPaymentCount} scheduled/pending payment
              {pipeline.openPaymentCount === 1 ? '' : 's'}
            </div>
          </section>
        </div>
      ) : null}

      <JobEntityDialog
        mode={dialog}
        onClose={() => setDialog(null)}
        onChanged={onDialogChanged}
      />
    </div>
  );
}
