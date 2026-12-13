import { useCallback, useEffect, useMemo, useState } from 'react';
import { useModuleMemory, usePersistedTab } from '../../hooks/useModuleMemory';
import { PageTitle } from '../../components/PageTitle';
import { subscribeDataChanged } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';
import { NewsFolioPane } from './NewsFolioPane';

type NewsConfig = {
  refreshInterval: '8h' | '12h' | 'manual' | 'custom';
  customIntervalMinutes?: number;
  aiMode: 'disabled' | 'filtered' | 'full';
  aiBudgetPerRefresh: number;
  interestKeywords: string[];
  paused?: boolean;
};

type NewsFeed = {
  id: string;
  title: string;
  url: string;
  enabled: boolean;
  folderId?: string;
  health?: string;
  lastFetchedAt?: string;
  lastError?: string;
  itemCount?: number;
};

type NewsProfile = {
  id: string;
  title: string;
  enabled: boolean;
  keywords: string[];
  topics: string[];
  relevanceThreshold: number;
};

type NewsItem = {
  id: string;
  feedId: string;
  title: string;
  author?: string;
  url?: string;
  summary?: string;
  publishedAt?: string;
  read?: boolean;
  saved?: boolean;
  archived?: boolean;
  dismissed?: boolean;
  duplicateOfId?: string;
  relevance?: {
    score: number;
    reasons: string[];
    marketingCandidate: boolean;
    coverageGap?: boolean;
    researchCandidate?: boolean;
  };
};

type NewsDigest = { id: string; title: string; createdAt: string; markdown: string; itemIds: string[] };

type Store = {
  config: NewsConfig;
  folders: Array<{ id: string; title: string }>;
  feeds: NewsFeed[];
  profiles: NewsProfile[];
  items: NewsItem[];
  digests: NewsDigest[];
  metrics?: { newArticles?: number; duplicates?: number; failedFeeds?: number };
};

type Tab = 'folio' | 'all' | 'feeds' | 'interests' | 'saved' | 'important' | 'digests' | 'coverage' | 'settings';
const NEWS_TABS = ['folio', 'all', 'feeds', 'interests', 'saved', 'important', 'digests', 'coverage', 'settings'] as const;

export function NewsIntelligencePage() {
  const [store, setStore] = useState<Store | null>(null);
  const [summary, setSummary] = useState('');
  const [tab, setTab] = usePersistedTab<Tab>('news', 'tab', NEWS_TABS, 'folio');
  const [newsMemory, updateNewsMemory] = useModuleMemory('news', { selectedId: '' });
  const [query, setQuery] = useState('');
  const selectedId = newsMemory.selectedId;
  const setSelectedId = useCallback((next: string) => {
    updateNewsMemory({ selectedId: next });
  }, [updateNewsMemory]);
  const [feedTitle, setFeedTitle] = useState('');
  const [feedUrl, setFeedUrl] = useState('');
  const [discoverUrl, setDiscoverUrl] = useState('');
  const [profileTitle, setProfileTitle] = useState('');
  const [profileKeywords, setProfileKeywords] = useState('');
  const [opmlText, setOpmlText] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = useCallback((result: { ok?: boolean; store?: Store; scheduleSummary?: string; message?: string }) => {
    if (result.ok && result.store) {
      setStore(result.store);
      setSummary(result.scheduleSummary ?? summary);
    }
    if (result.message) flashStatus(result.message, result.ok ? 'success' : 'warning');
  }, [summary]);

  const load = useCallback(async () => {
    if (!window.mmg?.workforce?.newsOverview) return;
    const result = (await window.mmg.workforce.newsOverview()) as {
      ok?: boolean;
      store?: Store;
      scheduleSummary?: string;
      message?: string;
    };
    apply(result);
  }, [apply]);

  useEffect(() => {
    void load();
    return subscribeDataChanged(() => {
      void load();
    });
  }, [load]);

  const items = useMemo(() => {
    const rows = (store?.items ?? []).filter((item) => !item.dismissed && !item.archived && !item.duplicateOfId);
    const q = query.trim().toLowerCase();
    let filtered = rows;
    if (tab === 'saved') filtered = rows.filter((item) => item.saved);
    if (tab === 'important') filtered = rows.filter((item) => (item.relevance?.score ?? 0) >= 24);
    if (tab === 'coverage') filtered = rows.filter((item) => item.relevance?.marketingCandidate || item.relevance?.coverageGap);
    if (q) filtered = filtered.filter((item) => `${item.title}\n${item.summary ?? ''}`.toLowerCase().includes(q));
    return filtered.slice(0, 120);
  }, [store, tab, query]);

  const selected = items.find((item) => item.id === selectedId) ?? items[0];

  const setConfig = async (patch: Partial<NewsConfig>) => {
    setBusy(true);
    try {
      apply((await window.mmg.workforce.newsSetConfig(patch)) as never);
    } finally {
      setBusy(false);
    }
  };

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      apply((await fn()) as never);
    } finally {
      setBusy(false);
    }
  };

  const config = store?.config;
  const isFolio = tab === 'folio';

  return (
    <div className={`news-intelligence-page${isFolio ? ' is-folio-mode' : ''}`} data-testid="news-intelligence-page">
      {!isFolio ? (
        <div className="page-header-row">
          <PageTitle hint="Gathering news is cheap. Attention and publication are separate decisions — HITL still gates any outbound post.">
            News Intelligence
          </PageTitle>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void run(() => window.mmg.workforce.newsRefresh({}))}>
            Refresh feeds
          </button>
        </div>
      ) : null}

      <div className={isFolio ? 'folio-mode-strip' : 'documents-view-toggle'} role="tablist" aria-label="News views">
        {(
          [
            ['folio', 'Folio'],
            ['all', 'All News'],
            ['feeds', 'Feeds'],
            ['interests', 'Interests'],
            ['saved', 'Saved'],
            ['important', 'Important'],
            ['digests', 'Digests'],
            ['coverage', 'Coverage'],
            ['settings', 'Settings'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            className={`${isFolio ? 'folio-mode-tab' : 'documents-view-toggle-btn'}${tab === id ? ' is-active' : ''}`}
            aria-selected={tab === id}
            data-testid={`news-tab-${id}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {isFolio ? <NewsFolioPane /> : null}

      {tab === 'settings' ? (
        <section className="capability-probe" data-testid="news-config">
          <h2>News Intelligence — Configuration</h2>
          <h3>Automatic refresh interval</h3>
          <div className="documents-view-toggle" role="radiogroup" aria-label="Refresh interval">
            {(['8h', '12h', 'manual'] as const).map((interval) => (
              <button
                key={interval}
                type="button"
                role="radio"
                aria-checked={config?.refreshInterval === interval}
                className={`documents-view-toggle-btn${config?.refreshInterval === interval ? ' is-active' : ''}`}
                disabled={busy}
                onClick={() => void setConfig({ refreshInterval: interval })}
              >
                {interval === 'manual' ? 'Manual' : `Every ${interval}`}
              </button>
            ))}
          </div>
          <h3>AI relevance evaluation</h3>
          <div className="workforce-radio-stack">
            {(
              [
                ['disabled', 'Disabled — collect only'],
                ['filtered', 'Filtered — analyse promising items only'],
                ['full', 'Full — evaluate all new items within budget'],
              ] as const
            ).map(([mode, label]) => (
              <label key={mode} className="workforce-check">
                <input
                  type="radio"
                  name="news-ai-mode"
                  checked={config?.aiMode === mode}
                  disabled={busy}
                  onChange={() => void setConfig({ aiMode: mode })}
                />
                {label}
              </label>
            ))}
          </div>
          <p className="page-sub" data-testid="news-schedule-summary">{summary}</p>
          <label className="workforce-check">
            <input
              type="checkbox"
              checked={Boolean(config?.paused)}
              disabled={busy}
              onChange={(event) => void setConfig({ paused: event.target.checked })}
            />
            Pause scheduled refresh
          </label>
          <label>
            Global interest keywords
            <input
              defaultValue={(config?.interestKeywords ?? []).join(', ')}
              onBlur={(event) =>
                void setConfig({
                  interestKeywords: event.target.value
                    .split(',')
                    .map((part) => part.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Functional Agency, meaning, community"
            />
          </label>
        </section>
      ) : null}

      {tab === 'feeds' ? (
        <section className="capability-probe">
          <h2>RSS / Atom feeds</h2>
          <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <input value={feedTitle} onChange={(e) => setFeedTitle(e.target.value)} placeholder="Feed title" aria-label="Feed title" />
            <input value={feedUrl} onChange={(e) => setFeedUrl(e.target.value)} placeholder="https://…/feed.xml" aria-label="Feed URL" style={{ minWidth: 260 }} />
            <button
              type="button"
              className="btn"
              disabled={busy || !feedUrl.trim()}
              onClick={() =>
                void run(async () => {
                  const result = await window.mmg.workforce.newsUpsertFeed({ title: feedTitle, url: feedUrl });
                  if ((result as { ok?: boolean }).ok) {
                    setFeedTitle('');
                    setFeedUrl('');
                  }
                  return result;
                })
              }
            >
              Add feed
            </button>
          </div>
          <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <input value={discoverUrl} onChange={(e) => setDiscoverUrl(e.target.value)} placeholder="Website URL to discover feeds" style={{ minWidth: 260 }} />
            <button
              type="button"
              className="btn"
              disabled={busy || !discoverUrl.trim()}
              onClick={() =>
                void run(async () => {
                  const discovered = (await window.mmg.workforce.newsDiscover({ url: discoverUrl })) as {
                    ok?: boolean;
                    urls?: string[];
                    message?: string;
                  };
                  if (discovered.ok && discovered.urls?.[0]) {
                    setFeedUrl(discovered.urls[0]);
                    flashStatus(discovered.message ?? 'Found feed', 'success');
                  } else {
                    flashStatus(discovered.message ?? 'No feeds found', 'warning');
                  }
                  return window.mmg.workforce.newsOverview();
                })
              }
            >
              Discover
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const exported = (await window.mmg.workforce.newsExportOpml()) as { ok?: boolean; opml?: string; message?: string };
                  if (exported.ok && exported.opml) {
                    await navigator.clipboard.writeText(exported.opml);
                    flashStatus(exported.message ?? 'OPML copied', 'success');
                  }
                  return window.mmg.workforce.newsOverview();
                })
              }
            >
              Export OPML
            </button>
          </div>
          <label>
            Import OPML
            <textarea value={opmlText} onChange={(e) => setOpmlText(e.target.value)} rows={4} placeholder="Paste OPML…" />
          </label>
          <button
            type="button"
            className="btn"
            disabled={busy || !opmlText.trim()}
            onClick={() =>
              void run(async () => {
                const result = await window.mmg.workforce.newsImportOpml({ xml: opmlText });
                if ((result as { ok?: boolean }).ok) setOpmlText('');
                return result;
              })
            }
          >
            Import OPML
          </button>
          <ul className="workforce-assignment-list" style={{ marginTop: 16 }}>
            {(store?.feeds ?? []).map((feed) => (
              <li key={feed.id} className="workforce-assignment-row">
                <div>
                  <strong>{feed.title}</strong>
                  <div className="page-sub">{feed.url}</div>
                  <small>
                    {feed.health ?? 'unknown'}
                    {feed.lastFetchedAt ? ` · ${feed.lastFetchedAt}` : ''}
                    {typeof feed.itemCount === 'number' ? ` · ${feed.itemCount} items` : ''}
                    {feed.lastError ? ` · ${feed.lastError}` : ''}
                  </small>
                </div>
                <div className="toolbar" style={{ gap: 6 }}>
                  <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.newsRefresh({ feedId: feed.id }))}>
                    Refresh
                  </button>
                  <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.newsRemoveFeed({ id: feed.id }))}>
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'interests' ? (
        <section className="capability-probe">
          <h2>Interest profiles</h2>
          <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <input value={profileTitle} onChange={(e) => setProfileTitle(e.target.value)} placeholder="Profile title" />
            <input value={profileKeywords} onChange={(e) => setProfileKeywords(e.target.value)} placeholder="keywords, comma separated" style={{ minWidth: 240 }} />
            <button
              type="button"
              className="btn"
              disabled={busy || !profileTitle.trim()}
              onClick={() =>
                void run(async () => {
                  const result = await window.mmg.workforce.newsUpsertProfile({
                    title: profileTitle,
                    keywords: profileKeywords.split(',').map((p) => p.trim()).filter(Boolean),
                    topics: [],
                    enabled: true,
                    scope: 'organisation',
                  });
                  if ((result as { ok?: boolean }).ok) {
                    setProfileTitle('');
                    setProfileKeywords('');
                  }
                  return result;
                })
              }
            >
              Add profile
            </button>
          </div>
          <ul className="workforce-assignment-list">
            {(store?.profiles ?? []).map((profile) => (
              <li key={profile.id} className="workforce-assignment-row">
                <div>
                  <strong>{profile.title}</strong>
                  <div className="page-sub">{[...profile.topics, ...profile.keywords].join(', ') || 'No keywords'}</div>
                </div>
                <button type="button" className="btn" disabled={busy} onClick={() => void run(() => window.mmg.workforce.newsRemoveProfile({ id: profile.id }))}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'digests' ? (
        <section className="capability-probe">
          <h2>Digests</h2>
          <div className="toolbar" style={{ gap: 8, marginBottom: 12 }}>
            {(['8h', '12h', '24h', '7d'] as const).map((digestWindow) => (
              <button
                key={digestWindow}
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void run(() => window.mmg.workforce.newsCreateDigest({ window: digestWindow }))}
              >
                Build {digestWindow}
              </button>
            ))}
          </div>
          {(store?.digests ?? []).map((digest) => (
            <article key={digest.id} style={{ marginBottom: 16 }}>
              <h3>{digest.title}</h3>
              <pre className="code-block" style={{ whiteSpace: 'pre-wrap' }}>{digest.markdown}</pre>
            </article>
          ))}
          {(store?.digests ?? []).length === 0 ? <p className="page-sub">No digests yet.</p> : null}
        </section>
      ) : null}

      {tab === 'all' || tab === 'saved' || tab === 'important' || tab === 'coverage' ? (
        <div className="workforce-org" style={{ gridTemplateColumns: 'minmax(280px, 42%) 1fr', gap: 16, marginTop: 12 }}>
          <section className="capability-probe">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search articles" aria-label="Search articles" style={{ width: '100%', marginBottom: 8 }} />
            <ul className="workforce-assignment-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button type="button" className={`btn${selected?.id === item.id ? ' primary' : ''}`} onClick={() => setSelectedId(item.id)}>
                    {item.title}
                  </button>
                  <small>
                    score {item.relevance?.score ?? 0}
                    {item.relevance?.marketingCandidate ? ' · marketing' : ''}
                    {item.relevance?.coverageGap ? ' · coverage gap' : ''}
                    {item.saved ? ' · saved' : ''}
                  </small>
                </li>
              ))}
            </ul>
            {items.length === 0 ? <p className="page-sub">No articles in this view.</p> : null}
          </section>
          <section className="capability-probe">
            {selected ? (
              <>
                <h2>{selected.title}</h2>
                <p className="page-sub">
                  {selected.author ? `${selected.author} · ` : ''}
                  {selected.publishedAt || 'Unknown date'}
                </p>
                {selected.url ? (
                  <p>
                    <a href={selected.url} target="_blank" rel="noreferrer">
                      Open source
                    </a>
                  </p>
                ) : null}
                <p>{selected.summary || 'No summary in feed.'}</p>
                <p className="page-sub">{(selected.relevance?.reasons ?? []).join(' · ')}</p>
                <div className="toolbar" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="btn" onClick={() => void run(() => window.mmg.workforce.newsSetItemFlags({ id: selected.id, read: true }))}>
                    Mark read
                  </button>
                  <button type="button" className="btn" onClick={() => void run(() => window.mmg.workforce.newsSetItemFlags({ id: selected.id, saved: true }))}>
                    Save
                  </button>
                  <button type="button" className="btn" onClick={() => void run(() => window.mmg.workforce.newsSetItemFlags({ id: selected.id, archived: true }))}>
                    Archive
                  </button>
                  <button type="button" className="btn" onClick={() => void run(() => window.mmg.workforce.newsSetItemFlags({ id: selected.id, dismissed: true }))}>
                    Dismiss
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      void run(async () => {
                        const result = (await window.mmg.workforce.newsProposeActions({ id: selected.id })) as {
                          ok?: boolean;
                          message?: string;
                        };
                        flashStatus(result.message ?? 'No proposals', result.ok ? 'success' : 'warning');
                        return window.mmg.workforce.newsOverview();
                      })
                    }
                  >
                    Propose follow-ups
                  </button>
                </div>
              </>
            ) : (
              <p className="page-sub">Select an article.</p>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
