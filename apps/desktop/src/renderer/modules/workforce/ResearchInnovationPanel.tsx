import { useEffect, useState } from 'react';
import type { ResearchCampaign } from '@mmg/domain/workforce';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

export function ResearchInnovationPanel() {
  const [campaigns, setCampaigns] = useState<ResearchCampaign[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('Evaluate a bounded technology question');
  const [question, setQuestion] = useState('');
  const [relevance, setRelevance] = useState('Operational improvement for MCC');
  const [scope, setScope] = useState('Library and workforce tooling only');
  const [evidenceTitle, setEvidenceTitle] = useState('');
  const [evidenceSource, setEvidenceSource] = useState('');
  const [evidenceSummary, setEvidenceSummary] = useState('');
  const [evidenceCitation, setEvidenceCitation] = useState('');
  const [findingTitle, setFindingTitle] = useState('');
  const [findingSummary, setFindingSummary] = useState('');

  const selected = campaigns.find((item) => item.id === selectedId) ?? campaigns[0] ?? null;

  const load = async () => {
    const result = await window.mmg.workforce.researchList() as {
      ok: boolean;
      campaigns?: ResearchCampaign[];
    };
    if (result.ok) {
      setCampaigns(result.campaigns ?? []);
      if (!selectedId && result.campaigns?.[0]) setSelectedId(result.campaigns[0].id);
    }
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => void load());
  }, []);

  const run = async (task: () => Promise<Record<string, unknown>>) => {
    setBusy(true);
    try {
      const result = await task() as { ok: boolean; message?: string; campaign?: ResearchCampaign };
      flashStatus(result.message ?? (result.ok ? 'Done.' : 'That did not work.'), result.ok ? 'success' : 'warning');
      if (result.ok && result.campaign) {
        setSelectedId(result.campaign.id);
      }
      await load();
      return result;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel panel-titled" data-testid="research-innovation">
      <div className="panel-titlebar">
        <h2>Research &amp; Innovation</h2>
        <span className="topbar-meta" data-testid="research-meta">
          {campaigns.length ? `${campaigns.length} campaign(s)` : 'No campaigns yet'}
        </span>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub">
          Bounded research campaigns with citations, novelty checks and Work Engine hand-off.
          Not endless browsing. Findings do not authorise implementation; research completion ≠ business benefit.
        </p>

        <div className="attention-toolbar">
          <button
            type="button"
            className="btn"
            disabled={busy}
            data-testid="research-fixture-demo"
            onClick={() => void run(() => window.mmg.workforce.researchFixtureDemo())}
          >
            Run fixture demo
          </button>
        </div>

        <div className="capability-probe" data-testid="research-create">
          <h3>New campaign</h3>
          <label>
            Title
            <input value={title} onChange={(event) => setTitle(event.target.value)} data-testid="research-title" />
          </label>
          <label>
            Research question
            <textarea rows={2} value={question} onChange={(event) => setQuestion(event.target.value)} data-testid="research-question" />
          </label>
          <label>
            Business relevance
            <input value={relevance} onChange={(event) => setRelevance(event.target.value)} data-testid="research-relevance" />
          </label>
          <label>
            Scope
            <input value={scope} onChange={(event) => setScope(event.target.value)} data-testid="research-scope" />
          </label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || question.trim().length < 8}
            data-testid="research-create-btn"
            onClick={() => void run(() => window.mmg.workforce.researchCreate({
              title,
              researchQuestion: question,
              businessRelevance: relevance,
              scope,
              trigger: 'user_request',
              budgetUsd: 20,
              timeLimitHours: 4,
            }))}
          >
            Create campaign
          </button>
        </div>

        <div className="capability-probe" data-testid="research-campaigns">
          <h3>Campaigns</h3>
          {campaigns.length === 0 ? (
            <p className="page-sub">No research campaigns yet.</p>
          ) : (
            <ul className="workforce-assignment-list">
              {campaigns.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <button
                    type="button"
                    className="btn"
                    data-testid={`research-select-${item.id}`}
                    onClick={() => setSelectedId(item.id)}
                  >
                    {item.title}
                  </button>
                  <small>{item.stage} · ${item.spentUsd.toFixed(2)} / ${item.budgetUsd.toFixed(2)} · {item.findings.length} finding(s)</small>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selected ? (
          <div className="capability-probe" data-testid="research-detail">
            <h3>{selected.title}</h3>
            <p className="page-sub">{selected.researchQuestion}</p>
            <p className="page-sub">
              Stage: {selected.stage}
              {selected.novelty ? ` · Novelty: ${selected.novelty.recommendation}` : ''}
            </p>
            <ul data-testid="research-history-costs">
              <li>Evidence: {selected.evidence.length}</li>
              <li>Hypotheses: {selected.hypotheses.length}</li>
              <li>Experiments: {selected.experiments.length}</li>
              <li>Findings: {selected.findings.length}</li>
              <li>Proposals: {selected.proposals.length}</li>
              <li>Linked Work Specs: {selected.linkedWorkSpecIds.join(', ') || 'none'}</li>
            </ul>

            {selected.advisorNotes.length ? (
              <div data-testid="research-advisor">
                <h4>Advisor notes</h4>
                <ul>{selected.advisorNotes.map((note) => <li key={note}>{note}</li>)}</ul>
              </div>
            ) : null}

            <div className="attention-toolbar">
              <button
                type="button"
                className="btn"
                disabled={busy}
                data-testid="research-submit-investigation"
                onClick={() => void run(() => window.mmg.workforce.researchSubmitInvestigation({
                  campaignId: selected.id,
                  start: false,
                }))}
              >
                Submit investigation (Work Engine)
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy}
                data-testid="research-conclude"
                onClick={() => void run(() => window.mmg.workforce.researchConclude({
                  campaignId: selected.id,
                  outcome: 'completed',
                  note: 'Closed from Research & Innovation UI',
                }))}
              >
                Conclude campaign
              </button>
            </div>

            <h4>Add evidence</h4>
            <label>
              Title
              <input value={evidenceTitle} onChange={(event) => setEvidenceTitle(event.target.value)} data-testid="research-evidence-title" />
            </label>
            <label>
              Source
              <input value={evidenceSource} onChange={(event) => setEvidenceSource(event.target.value)} data-testid="research-evidence-source" />
            </label>
            <label>
              Summary
              <textarea rows={2} value={evidenceSummary} onChange={(event) => setEvidenceSummary(event.target.value)} data-testid="research-evidence-summary" />
            </label>
            <label>
              Citation
              <input value={evidenceCitation} onChange={(event) => setEvidenceCitation(event.target.value)} data-testid="research-evidence-citation" />
            </label>
            <button
              type="button"
              className="btn"
              disabled={busy || !evidenceTitle.trim() || !evidenceCitation.trim()}
              data-testid="research-add-evidence"
              onClick={() => void run(() => window.mmg.workforce.researchAddEvidence({
                campaignId: selected.id,
                title: evidenceTitle,
                source: evidenceSource || evidenceCitation,
                quality: 'secondary',
                summary: evidenceSummary || evidenceTitle,
                citation: evidenceCitation,
                publishedOrObservedAt: new Date().toISOString().slice(0, 10),
              }))}
            >
              Record evidence
            </button>

            <ul data-testid="research-evidence-list">
              {selected.evidence.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <span>{item.title}</span>
                  <small>{item.quality} · {item.citation}{item.publishedOrObservedAt ? ` · ${item.publishedOrObservedAt}` : ''}</small>
                </li>
              ))}
            </ul>

            <h4>Record finding</h4>
            <label>
              Title
              <input value={findingTitle} onChange={(event) => setFindingTitle(event.target.value)} data-testid="research-finding-title" />
            </label>
            <label>
              Summary
              <textarea rows={2} value={findingSummary} onChange={(event) => setFindingSummary(event.target.value)} data-testid="research-finding-summary" />
            </label>
            <button
              type="button"
              className="btn"
              disabled={busy || !findingTitle.trim()}
              data-testid="research-record-finding"
              onClick={() => void run(() => window.mmg.workforce.researchRecordFinding({
                campaignId: selected.id,
                title: findingTitle,
                claimStatus: selected.evidence.length ? 'hypothesis' : 'speculation',
                summary: findingSummary || findingTitle,
                evidenceIds: selected.evidence.map((item) => item.id),
                uncertainties: ['Needs further verification'],
                businessBenefitProven: false,
              }))}
            >
              Record finding
            </button>

            <ul data-testid="research-findings">
              {selected.findings.map((item) => (
                <li key={item.id} className="workforce-assignment-row">
                  <span>{item.title}</span>
                  <small>{item.claimStatus} · benefit proven: {String(item.businessBenefitProven)}</small>
                </li>
              ))}
            </ul>

            <div data-testid="research-proposals">
              <h4>Innovation proposals</h4>
              {selected.proposals.length === 0 ? (
                <p className="page-sub">No drafts yet. Record a finding first.</p>
              ) : (
                <ul>
                  {selected.proposals.map((item) => (
                    <li key={item.id} className="workforce-assignment-row">
                      <span>{item.title}</span>
                      <small>{item.kind} · not authorised</small>
                      {item.productSeed ? (
                        <button
                          type="button"
                          className="btn"
                          disabled={busy}
                          data-testid={`research-promote-${item.id}`}
                          onClick={() => void run(() => window.mmg.workforce.researchPromoteProposal({
                            campaignId: selected.id,
                            proposalId: item.id,
                          }))}
                        >
                          Promote to Product Evolution
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div data-testid="research-experiments">
              <h4>Experiments</h4>
              {selected.experiments.length === 0 ? (
                <p className="page-sub">No experiments planned.</p>
              ) : (
                <ul>
                  {selected.experiments.map((item) => (
                    <li key={item.id} className="workforce-assignment-row">
                      <span>{item.title}</span>
                      <small>{item.status} · cap ${item.costLimitUsd}</small>
                      {item.status === 'planned' ? (
                        <button
                          type="button"
                          className="btn"
                          disabled={busy}
                          data-testid={`research-submit-prototype-${item.id}`}
                          onClick={() => void run(() => window.mmg.workforce.researchSubmitPrototype({
                            campaignId: selected.id,
                            experimentId: item.id,
                            start: false,
                          }))}
                        >
                          Submit bounded prototype
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
