import { useCallback, useEffect, useMemo, useState } from 'react';
import { PageTitle } from '../../components/PageTitle';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

type Channel = {
  id: string;
  title: string;
  kind: string;
  platform?: string;
  url?: string;
  topics: string[];
  audienceDescription?: string;
  coverageStatus: string;
  integrationMethod: string;
  notes?: string;
  enabled: boolean;
  score?: { total: number; confidence: string; authenticityLikelihood: number; uncertaintyNotes: string[] };
  rules: { linkPolicy: string; allowsSelfPromotion: boolean | string; notes?: string };
};

type Opportunity = {
  id: string;
  type: string;
  status: string;
  title: string;
  topic: string;
  summary: string;
  discussionUrl?: string;
  priority: number;
  valuableWithoutLink: boolean;
  channelId?: string;
};

type Gap = {
  id: string;
  title: string;
  audience: string;
  topic: string;
  verified: boolean;
  evidence: string[];
};

type Store = {
  channels: Channel[];
  opportunities: Opportunity[];
  gaps: Gap[];
};

type Tab = 'explorer' | 'communities' | 'gaps' | 'opportunities' | 'rules' | 'lowhanging';

export function ChannelIntelligencePage() {
  const [store, setStore] = useState<Store | null>(null);
  const [lowHanging, setLowHanging] = useState<Array<{ channelId: string; title: string; total: number }>>([]);
  const [tab, setTab] = useState<Tab>('explorer');
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [topics, setTopics] = useState('');
  const [oppTitle, setOppTitle] = useState('');
  const [oppUrl, setOppUrl] = useState('');
  const [oppSummary, setOppSummary] = useState('');

  const apply = useCallback((result: {
    ok?: boolean;
    store?: Store;
    lowHanging?: Array<{ channelId: string; title: string; total: number }>;
    message?: string;
  }) => {
    if (result.ok && result.store) {
      setStore(result.store);
      if (result.lowHanging) {
        setLowHanging(result.lowHanging);
      } else {
        setLowHanging(
          result.store.channels
            .filter((ch) => ch.enabled && ch.score && ch.score.total >= 55 && ch.score.confidence !== 'low')
            .map((ch) => ({ channelId: ch.id, title: ch.title, total: ch.score!.total }))
            .sort((a, b) => b.total - a.total)
            .slice(0, 12),
        );
      }
    }
    if (result.message) flashStatus(result.message, result.ok ? 'success' : 'warning');
  }, []);

  const load = useCallback(async () => {
    if (!window.mmg?.workforce?.channelsOverview) return;
    apply((await window.mmg.workforce.channelsOverview()) as never);
  }, [apply]);

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => {
      void load();
    });
  }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      apply((await fn()) as never);
    } finally {
      setBusy(false);
    }
  };

  const channels = store?.channels ?? [];
  const selected = channels.find((c) => c.id === selectedId) ?? channels[0];
  const opportunities = useMemo(
    () =>
      (store?.opportunities ?? [])
        .filter((op) => !['dismissed', 'completed', 'expired'].includes(op.status))
        .slice()
        .sort((a, b) => b.priority - a.priority),
    [store],
  );

  return (
    <div className="channel-intelligence-page" data-testid="channel-intelligence-page">
      <div className="page-header-row">
        <PageTitle hint="Find where to participate meaningfully. Coverage gaps ≠ spam targets. Nothing publishes without HITL.">
          Channel Intelligence
        </PageTitle>
        <div className="toolbar" style={{ gap: 8 }}>
          <button type="button" className="btn" data-testid="channel-rescore" disabled={busy} onClick={() => void run(() => window.mmg.workforce.channelsRescore({}))}>
            Rescore
          </button>
          <button type="button" className="btn" data-testid="channel-analyse-gaps" disabled={busy} onClick={() => void run(() => window.mmg.workforce.channelsAnalyseGaps({}))}>
            Analyse gaps
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void run(() => window.mmg.workforce.channelsIngestNews())}>
            Ingest news signals
          </button>
        </div>
      </div>

      <div className="documents-view-toggle" role="tablist" aria-label="Channel intelligence views">
        {(
          [
            ['explorer', 'Channel Explorer'],
            ['communities', 'Communities'],
            ['gaps', 'Coverage Gaps'],
            ['opportunities', 'Opportunities'],
            ['lowhanging', 'Low-hanging'],
            ['rules', 'Channel Rules'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            className={`documents-view-toggle-btn${tab === id ? ' is-active' : ''}`}
            aria-selected={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'explorer' || tab === 'communities' || tab === 'rules' ? (
        <div className="workforce-org" style={{ gridTemplateColumns: 'minmax(280px, 40%) 1fr', gap: 16, marginTop: 12 }}>
          <section className="capability-probe">
            <h2>{tab === 'rules' ? 'Channels' : 'Registry'}</h2>
            <div className="toolbar" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Channel title" />
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="URL (optional)" style={{ minWidth: 180 }} />
              <input value={topics} onChange={(e) => setTopics(e.target.value)} placeholder="topics, comma-separated" style={{ minWidth: 160 }} />
              <button
                type="button"
                className="btn"
                disabled={busy || !title.trim()}
                onClick={() =>
                  void run(async () => {
                    const result = await window.mmg.workforce.channelsUpsert({
                      title,
                      url: url || undefined,
                      topics: topics.split(',').map((t) => t.trim()).filter(Boolean),
                      kind: 'community',
                      coverageStatus: 'unmonitored',
                      integrationMethod: 'research_link',
                    });
                    if ((result as { ok?: boolean }).ok) {
                      setTitle('');
                      setUrl('');
                      setTopics('');
                    }
                    return result;
                  })
                }
              >
                Add channel
              </button>
            </div>
            <ul className="workforce-assignment-list">
              {channels
                .filter((ch) => (tab === 'communities' ? ch.kind === 'community' || ch.kind === 'forum' : true))
                .map((channel) => (
                  <li key={channel.id}>
                    <button type="button" className={`btn${selected?.id === channel.id ? ' primary' : ''}`} onClick={() => setSelectedId(channel.id)}>
                      {channel.title}
                    </button>
                    <small>
                      {channel.coverageStatus} · score {channel.score?.total ?? '—'} · {channel.integrationMethod}
                    </small>
                  </li>
                ))}
            </ul>
          </section>
          <section className="capability-probe">
            {selected ? (
              <>
                <h2>{selected.title}</h2>
                <p className="page-sub">
                  {selected.kind}
                  {selected.platform ? ` · ${selected.platform}` : ''}
                  {selected.url ? (
                    <>
                      {' · '}
                      <a href={selected.url} target="_blank" rel="noreferrer">
                        Open
                      </a>
                    </>
                  ) : null}
                </p>
                <p>{selected.audienceDescription || 'No audience description yet — do not invent statistics.'}</p>
                <p className="page-sub">Topics: {selected.topics.join(', ') || 'none'}</p>
                <p className="page-sub">
                  Score {selected.score?.total ?? '—'} ({selected.score?.confidence ?? 'n/a'}) · authenticity{' '}
                  {selected.score?.authenticityLikelihood ?? '—'}
                </p>
                {(selected.score?.uncertaintyNotes ?? []).map((note) => (
                  <p key={note} className="page-sub">
                    Uncertainty: {note}
                  </p>
                ))}
                <h3>Participation rules</h3>
                <p className="page-sub">
                  Links: {selected.rules.linkPolicy} · Self-promotion: {String(selected.rules.allowsSelfPromotion)}
                </p>
                <p>{selected.rules.notes || selected.notes || 'Review community rules before engaging.'}</p>
                <p className="page-sub">
                  Prefer contributions that remain valuable without a promotional link. Public posts still need HITL approval.
                </p>
                <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.channelsRemove({ id: selected.id }))}>
                  Remove
                </button>
              </>
            ) : (
              <p className="page-sub">Select a channel.</p>
            )}
          </section>
        </div>
      ) : null}

      {tab === 'gaps' ? (
        <section className="capability-probe" style={{ marginTop: 12 }}>
          <h2>Coverage gaps</h2>
          <p className="page-sub">Verified gaps cite registered channels; inferred gaps note missing coverage without inventing audience size.</p>
          <ul className="workforce-assignment-list">
            {(store?.gaps ?? []).map((gap) => (
              <li key={gap.id}>
                <strong>{gap.title}</strong>
                <div className="page-sub">
                  {gap.verified ? 'Verified' : 'Inferred'} · {gap.audience} · {gap.topic}
                </div>
                <small>{gap.evidence.join(' · ')}</small>
              </li>
            ))}
          </ul>
          {(store?.gaps ?? []).length === 0 ? <p className="page-sub">No gaps yet — run Analyse gaps.</p> : null}
        </section>
      ) : null}

      {tab === 'lowhanging' ? (
        <section className="capability-probe" style={{ marginTop: 12 }}>
          <h2>Low-hanging fruit</h2>
          <p className="page-sub">High relevance, manageable effort, authentic participation likelihood — still not automatic publish.</p>
          <ul className="workforce-assignment-list">
            {lowHanging.map((row) => (
              <li key={row.channelId}>
                <strong>{row.title}</strong>
                <small> score {row.total}</small>
              </li>
            ))}
          </ul>
          {lowHanging.length === 0 ? <p className="page-sub">Rescore channels to surface candidates.</p> : null}
        </section>
      ) : null}

      {tab === 'opportunities' ? (
        <section className="capability-probe" style={{ marginTop: 12 }}>
          <h2>Prioritised opportunities</h2>
          <div className="toolbar" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
            <input value={oppTitle} onChange={(e) => setOppTitle(e.target.value)} placeholder="Opportunity title" />
            <input value={oppUrl} onChange={(e) => setOppUrl(e.target.value)} placeholder="Discussion URL" style={{ minWidth: 200 }} />
            <input value={oppSummary} onChange={(e) => setOppSummary(e.target.value)} placeholder="What value can we add without spam?" style={{ minWidth: 240 }} />
            <button
              type="button"
              className="btn"
              disabled={busy || !oppTitle.trim()}
              onClick={() =>
                void run(async () => {
                  const result = await window.mmg.workforce.channelsUpsertOpportunity({
                    type: 'community_participation',
                    title: oppTitle,
                    topic: selected?.topics[0] || 'general',
                    summary: oppSummary || oppTitle,
                    discussionUrl: oppUrl || undefined,
                    channelId: selected?.id,
                    valuableWithoutLink: true,
                    engagementMethod: 'discuss',
                  });
                  if ((result as { ok?: boolean }).ok) {
                    setOppTitle('');
                    setOppUrl('');
                    setOppSummary('');
                  }
                  return result;
                })
              }
            >
              Add opportunity
            </button>
          </div>
          <ul className="workforce-assignment-list">
            {opportunities.map((op) => (
              <li key={op.id} className="workforce-assignment-row">
                <div>
                  <strong>{op.title}</strong>
                  <div className="page-sub">
                    {op.type.replaceAll('_', ' ')} · {op.status} · priority {op.priority}
                    {op.valuableWithoutLink ? ' · valuable without link' : ''}
                  </div>
                  <p className="page-sub">{op.summary}</p>
                  {op.discussionUrl ? (
                    <a href={op.discussionUrl} target="_blank" rel="noreferrer">
                      Open discussion
                    </a>
                  ) : null}
                </div>
                <div className="toolbar" style={{ gap: 6 }}>
                  <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.channelsSetOpportunityStatus({ id: op.id, status: 'prioritised' }))}>
                    Prioritise
                  </button>
                  <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.channelsSetOpportunityStatus({ id: op.id, status: 'awaiting_hitl', note: 'Draft ready for HITL if publishing' }))}>
                    Ready for HITL
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() =>
                      void run(() =>
                        window.mmg.workforce.channelsLinkCampaign({
                          id: op.id,
                          campaignId: `draft-${op.id}`,
                        }),
                      )
                    }
                  >
                    Link campaign draft
                  </button>
                  <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.channelsSetOpportunityStatus({ id: op.id, status: 'dismissed' }))}>
                    Dismiss
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {opportunities.length === 0 ? <p className="page-sub">No open opportunities.</p> : null}
        </section>
      ) : null}
    </div>
  );
}
