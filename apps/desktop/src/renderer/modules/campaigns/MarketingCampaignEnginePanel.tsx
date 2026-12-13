import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CapabilityIllustration } from '../../components/CapabilityIllustration';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

type ContentItem = {
  id: string;
  title: string;
  format: string;
  editorialProfile: string;
  stage: string;
  approvalState: string;
  body: string;
  channelHint?: string;
  connectorMode?: string;
  authoredBy?: string;
  hitlActionId?: string;
  result?: { publishedUrl?: string; interactions?: { value: number; availability: string } };
};

type Proposal = {
  id: string;
  createdAt: string;
  summary: string;
  opportunities: Array<{
    rank: number;
    runId: string;
    title: string;
    whyNow: string;
    confidence: string;
    expectedBenefit: string;
    uncertainty: string[];
    recommendedChannels: Array<{ channel: string; label: string; shipping: string }>;
    content: Array<{ itemId: string; format: string; title: string; channel: string }>;
  }>;
  awaitingApproval: Array<{ runId: string; itemId: string; readiness: string }>;
  notes: string[];
};

type Recommendation = { createdAt: string; recommendation: string; confidence: string; nextOpportunity?: { title: string; reason: string } };

type EngineStore = { runs?: EngineRun[]; proposals?: Proposal[]; recommendations?: Recommendation[] };

type EngineRun = {
  id: string;
  title: string;
  objective: string;
  status: string;
  contentPlan: ContentItem[];
  rankedOpportunities: Array<{ id: string; title: string; kind: string; score: number; confidence: string }>;
  employeeAssignments: Array<{ role: string; employeeId?: string; notes?: string }>;
  lessons: string[];
};

type Mode = 'opportunities' | 'workforce' | 'approvals';

export function MarketingCampaignEnginePanel({ mode }: { mode: Mode }) {
  const [runs, setRuns] = useState<EngineRun[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [objective, setObjective] = useState(
    'Investigate current opportunities and prepare a campaign to promote the latest Meaningfulness research.',
  );
  const [busy, setBusy] = useState(false);
  const [demoSteps, setDemoSteps] = useState<string[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [editing, setEditing] = useState<{ itemId: string; body: string } | null>(null);
  const [resultFor, setResultFor] = useState<{ itemId: string; url: string; interactions: string } | null>(null);

  const applyStore = useCallback((store: EngineStore | undefined) => {
    if (!store) return;
    if (store.runs) setRuns(store.runs);
    setProposals(store.proposals ?? []);
    setRecommendations(store.recommendations ?? []);
  }, []);

  const load = useCallback(async () => {
    if (!window.mmg?.workforce?.marketingEngineOverview) return;
    const result = (await window.mmg.workforce.marketingEngineOverview()) as {
      ok?: boolean;
      store?: EngineStore;
      message?: string;
    };
    if (result.ok && result.store?.runs) {
      applyStore(result.store);
      if (!selectedId && result.store.runs[0]) setSelectedId(result.store.runs[0].id);
    }
  }, [selectedId, applyStore]);

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => {
      void load();
    });
  }, [load]);

  const selected = runs.find((r) => r.id === selectedId) ?? runs[0];
  const latestProposal = proposals[0];
  const latestRecommendation = recommendations[0];

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      const result = (await fn()) as {
        ok?: boolean;
        message?: string;
        store?: EngineStore;
        steps?: string[];
        run?: EngineRun;
        runs?: EngineRun[];
      };
      if (result.store?.runs) {
        applyStore(result.store);
        const focus = result.run?.id ?? result.runs?.[0]?.id;
        if (focus) setSelectedId(focus);
      }
      if (result.steps) setDemoSteps(result.steps);
      if (result.message) flashStatus(result.message, result.ok ? 'success' : 'warning');
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="capability-probe" data-testid="marketing-campaign-engine-panel">
      <h2>
        {mode === 'opportunities'
          ? 'Campaign opportunities'
          : mode === 'workforce'
            ? 'Marketing workforce'
            : 'Publication approvals (engine)'}
      </h2>
      <p className="page-sub">
        Preparation can run autonomously. No public post publishes without Human-in-the-Loop approval of the exact
        payload. Campaign preparation approval is not publication authority.
      </p>

      {mode === 'opportunities' ? (
        <>
          <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => void run(() => window.mmg.workforce.marketingEnginePrepareTop({ count: 3 }))}
            >
              Prepare top 3 opportunities
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void run(() => window.mmg.workforce.marketingEngineRecommendNext())}
            >
              Recommend next campaign
            </button>
          </div>
          {latestProposal ? (
            <div data-testid="marketing-awareness-proposal" style={{ marginBottom: 16 }}>
              <h3>Awareness proposal</h3>
              <p>{latestProposal.summary}</p>
              <ol>
                {latestProposal.opportunities.map((op) => (
                  <li key={op.runId} style={{ marginBottom: 8 }}>
                    <button type="button" className="btn" onClick={() => setSelectedId(op.runId)}>
                      {op.title}
                    </button>
                    <div className="page-sub">
                      {op.whyNow} {op.expectedBenefit} Confidence: {op.confidence}.
                    </div>
                    <ul className="page-sub">
                      {op.recommendedChannels.map((ch) => (
                        <li key={ch.channel}>{ch.shipping}</li>
                      ))}
                    </ul>
                    {op.uncertainty.length ? <div className="page-sub">Uncertain: {op.uncertainty.join(' ')}</div> : null}
                  </li>
                ))}
              </ol>
              <p className="page-sub">
                {latestProposal.awaitingApproval.filter((row) => row.readiness === 'needs_writer').length} item(s) still need
                writing. Review and submit written items on the Approvals tab.
              </p>
              <ul className="page-sub">
                {latestProposal.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {latestRecommendation ? (
            <div style={{ marginBottom: 16 }}>
              <h3>Next campaign</h3>
              <p>{latestRecommendation.recommendation}</p>
              {latestRecommendation.nextOpportunity ? (
                <p className="page-sub">
                  {latestRecommendation.nextOpportunity.title}: {latestRecommendation.nextOpportunity.reason} Confidence:{' '}
                  {latestRecommendation.confidence}.
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <input
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              style={{ minWidth: 320, flex: 1 }}
              aria-label="Marketing objective"
            />
            <button
              type="button"
              className="btn primary"
              disabled={busy || !objective.trim()}
              onClick={() => void run(() => window.mmg.workforce.marketingEnginePropose({ objective }))}
            >
              Propose campaign
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.marketingEngineAcceptanceDemo())}>
              Run acceptance demo
            </button>
            <Link className="btn" to="/channels">
              Open Channels
            </Link>
            <Link className="btn" to="/news">
              Open News
            </Link>
          </div>
          {demoSteps.length > 0 ? (
            <ol className="page-sub">
              {demoSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          ) : null}
          <ul className="workforce-assignment-list">
            {(selected?.rankedOpportunities ?? []).map((op) => (
              <li key={op.id}>
                <strong>{op.title}</strong>
                <div className="page-sub">
                  {op.kind.replaceAll('_', ' ')} · score {op.score} · {op.confidence}
                </div>
              </li>
            ))}
          </ul>
          {!selected?.rankedOpportunities?.length ? (
            <p className="page-sub">Propose a campaign to rank News + Channel Intelligence signals.</p>
          ) : null}
        </>
      ) : null}

      {mode === 'workforce' ? (
        <>
          <p className="page-sub">
            Positions: Marketing Manager, Audience &amp; Channel Researcher, Content Writer &amp; Editor, Campaign Analyst.
            One employee may cover multiple roles. Advisor reviews strategic campaigns only; Advisor cannot publish. JEV is
            for bounded channel choices — not routine drafting.
          </p>
          <ul className="workforce-assignment-list">
            {runs.map((row) => (
              <li key={row.id}>
                <button type="button" className={`btn${selected?.id === row.id ? ' primary' : ''}`} onClick={() => setSelectedId(row.id)}>
                  {row.title}
                </button>
                <small>
                  {' '}
                  {row.status.replaceAll('_', ' ')}
                </small>
              </li>
            ))}
          </ul>
          {selected ? (
            <>
              <h3>{selected.title}</h3>
              <p className="page-sub">{selected.objective}</p>
              <h4>Role coverage</h4>
              <ul className="workforce-assignment-list">
                {selected.employeeAssignments.map((a) => (
                  <li key={a.role}>
                    <strong>{a.role.replaceAll('_', ' ')}</strong>
                    <div className="page-sub">{a.employeeId ? `Employee ${a.employeeId}` : 'Unstaffed'}{a.notes ? ` — ${a.notes}` : ''}</div>
                  </li>
                ))}
              </ul>
              <div className="toolbar" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => void run(() => window.mmg.workforce.marketingEngineApprovePrep({ id: selected.id }))}
                >
                  Approve preparation
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => void run(() => window.mmg.workforce.marketingEngineSubmitHitl({ id: selected.id }))}
                >
                  Submit for HITL
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="page-sub">No engine runs yet — propose a campaign from Opportunities.</p>
              <CapabilityIllustration surface="campaign_plan" />
            </>
          )}
        </>
      ) : null}

      {mode === 'approvals' ? (
        <>
          <p className="page-sub">
            Exact-payload approvals for outbound sends live under Workforce → Work → Publication approvals. Decisions here
            update the engine plan only.
          </p>
          <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Link className="btn primary" to="/workforce">
              Open Workforce publication approvals
            </Link>
            {selected ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void run(() => window.mmg.workforce.marketingEngineSubmitItems({ runId: selected.id }))}
              >
                Submit written items for approval
              </button>
            ) : null}
          </div>
          {selected ? (
            <ul className="workforce-assignment-list" style={{ marginTop: 12 }}>
              {selected.contentPlan.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <div style={{ flex: 1 }}>
                    <strong>{item.title}</strong>
                    <div className="page-sub">
                      {item.format.replaceAll('_', ' ')} · {item.editorialProfile.replaceAll('_', ' ')} · {item.stage} ·{' '}
                      {item.approvalState}
                      {item.channelHint ? ` · ${item.channelHint}` : ''}
                      {item.connectorMode ? ` · ${item.connectorMode === 'api' ? 'sent by API after approval' : 'posted by a person'}` : ''}
                      {item.authoredBy === 'template' ? ' · scaffold, needs writing' : ''}
                      {item.hitlActionId ? ' · in approval queue' : ''}
                    </div>
                    {editing?.itemId === item.id ? (
                      <>
                        <textarea
                          value={editing.body}
                          onChange={(e) => setEditing({ itemId: item.id, body: e.target.value })}
                          rows={8}
                          style={{ width: '100%' }}
                          aria-label={`Draft for ${item.title}`}
                        />
                        <div className="toolbar" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="btn primary"
                            disabled={busy || !editing.body.trim()}
                            onClick={() =>
                              void run(async () => {
                                const saved = await window.mmg.workforce.marketingEngineWriteItem({
                                  runId: selected.id,
                                  itemId: item.id,
                                  body: editing.body,
                                });
                                if ((saved as { ok?: boolean }).ok) setEditing(null);
                                return saved;
                              })
                            }
                          >
                            Save draft
                          </button>
                          <button type="button" className="btn" onClick={() => setEditing(null)}>
                            Cancel
                          </button>
                        </div>
                      </>
                    ) : (
                      <p className="page-sub" style={{ whiteSpace: 'pre-wrap' }}>
                        {item.body}
                      </p>
                    )}
                    {item.result ? (
                      <div className="page-sub">
                        Result: {item.result.publishedUrl ?? 'no URL'}
                        {item.result.interactions
                          ? ` · ${item.result.interactions.value} interactions (${item.result.interactions.availability})`
                          : ''}
                      </div>
                    ) : null}
                    {resultFor?.itemId === item.id ? (
                      <div className="toolbar" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <input
                          value={resultFor.url}
                          onChange={(e) => setResultFor({ ...resultFor, url: e.target.value })}
                          placeholder="Published URL"
                          aria-label="Published URL"
                        />
                        <input
                          value={resultFor.interactions}
                          onChange={(e) => setResultFor({ ...resultFor, interactions: e.target.value })}
                          placeholder="Interactions seen"
                          aria-label="Interactions seen"
                          inputMode="numeric"
                        />
                        <button
                          type="button"
                          className="btn primary"
                          disabled={busy}
                          onClick={() =>
                            void run(async () => {
                              const count = Number.parseInt(resultFor.interactions, 10);
                              const saved = await window.mmg.workforce.marketingEngineRecordResult({
                                runId: selected.id,
                                itemId: item.id,
                                result: {
                                  ...(resultFor.url.trim() ? { publishedUrl: resultFor.url.trim() } : {}),
                                  ...(Number.isFinite(count) ? { interactions: { value: count, availability: 'measured' } } : {}),
                                },
                              });
                              if ((saved as { ok?: boolean }).ok) setResultFor(null);
                              return saved;
                            })
                          }
                        >
                          Save result
                        </button>
                        <button type="button" className="btn" onClick={() => setResultFor(null)}>
                          Cancel
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <div className="toolbar" style={{ gap: 6 }}>
                    {item.approvalState !== 'approved' && editing?.itemId !== item.id ? (
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() => setEditing({ itemId: item.id, body: item.body })}
                      >
                        Write
                      </button>
                    ) : null}
                    {item.approvalState === 'approved' && resultFor?.itemId !== item.id ? (
                      <button
                        type="button"
                        className="btn"
                        disabled={busy}
                        onClick={() =>
                          setResultFor({ itemId: item.id, url: item.result?.publishedUrl ?? '', interactions: '' })
                        }
                      >
                        Record result
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() =>
                        void run(() =>
                          window.mmg.workforce.marketingEngineDecideItem({
                            runId: selected.id,
                            itemId: item.id,
                            decision: 'approved',
                          }),
                        )
                      }
                    >
                      Approve plan item
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={busy}
                      onClick={() =>
                        void run(() =>
                          window.mmg.workforce.marketingEngineDecideItem({
                            runId: selected.id,
                            itemId: item.id,
                            decision: 'rejected',
                          }),
                        )
                      }
                    >
                      Reject
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="page-sub">No content plan yet.</p>
          )}
          {selected?.lessons?.length ? (
            <>
              <h4>Lessons</h4>
              <ul>
                {selected.lessons.map((lesson) => (
                  <li key={lesson}>{lesson}</li>
                ))}
              </ul>
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
