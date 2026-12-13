import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BotOff, ChevronRight, RefreshCw, Search, X } from 'lucide-react';
import type { MemoryExplorerLens } from '../../shared/contracts';
import { ProgressiveMarkdownView } from '../components/ProgressiveMarkdownView';
import {
  memoryKindColor,
  memoryKindLabel,
  memoryStoreLabel,
  type MemoryExplorerQueryResultDto,
  type MemoryInspectResultDto,
} from '../modules/memoryExplorer/memoryExplorerHelpers';

const LENSES: Array<{ id: MemoryExplorerLens; label: string }> = [
  { id: 'business', label: 'Business & IPs' },
  { id: 'wiki', label: 'Wiki' },
  { id: 'workforce', label: 'Workforce' },
  { id: 'gaps', label: 'Gaps' },
  { id: 'engineering', label: 'Engineering' },
];

export function PhoneMemory() {
  const [lens, setLens] = useState<MemoryExplorerLens>('business');
  const [query, setQuery] = useState('');
  const [hideHumanOnly, setHideHumanOnly] = useState(false);
  const [data, setData] = useState<MemoryExplorerQueryResultDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspect, setInspect] = useState<MemoryInspectResultDto | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  const load = useCallback(async (activeLens = lens, q = query) => {
    setLoading(true);
    try {
      const res = await window.mmg?.memoryExplorer?.query?.({
        lens: activeLens,
        query: q.trim() || undefined,
        limit: 250,
      }) as MemoryExplorerQueryResultDto | null;
      setData(res ?? null);
    } finally {
      setLoading(false);
    }
  }, [lens, query]);

  useEffect(() => {
    void load(lens, query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lens]);

  useEffect(() => {
    if (!selectedId) {
      setInspect(null);
      return;
    }
    let cancelled = false;
    setInspectLoading(true);
    void window.mmg?.memoryExplorer?.inspect?.(selectedId)
      .then((res) => {
        if (!cancelled) setInspect((res as MemoryInspectResultDto | null) ?? null);
      })
      .finally(() => {
        if (!cancelled) setInspectLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const humanOnlyCount = useMemo(
    () => (data?.graph?.nodes ?? []).filter((n) => n.meta?.agentRelevance === 'ignore').length,
    [data],
  );

  const visibleNodes = useMemo(() => {
    const nodes = data?.graph?.nodes ?? [];
    return hideHumanOnly ? nodes.filter((n) => n.meta?.agentRelevance !== 'ignore') : nodes;
  }, [data, hideHumanOnly]);

  if (selectedId) {
    const node = inspect?.node ?? null;
    return (
      <div className="phone-screen" data-testid="phone-memory-detail">
        <div className="phone-detail-bar">
          <button type="button" className="phone-back-btn" onClick={() => setSelectedId(null)}>
            <ArrowLeft size={16} />
            <span>Memory</span>
          </button>
          {node ? <span className="kf-badge">{memoryKindLabel(node.kind)}</span> : null}
        </div>

        {inspectLoading || !node ? (
          <p className="phone-muted" style={{ padding: 12 }}>Loading item…</p>
        ) : (
          <>
            <div className="phone-card">
              <h3 style={{ margin: '0 0 6px' }}>{node.title}</h3>
              <div className="phone-pill-wrap" style={{ marginBottom: 10 }}>
                <span className="kf-badge">{memoryStoreLabel(node.authorityStore)}</span>
                {node.status ? <span className="kf-badge">{node.status}</span> : null}
                {node.meta?.agentRelevance === 'ignore' ? <span className="kf-badge wiki-badge-ignore">Human only</span> : null}
                {node.meta?.agentRelevance === 'high' ? <span className="kf-badge wiki-badge-high">High priority</span> : null}
              </div>
              {node.contentMarkdown ? (
                <div className="phone-markdown">
                  <ProgressiveMarkdownView markdown={node.contentMarkdown} />
                </div>
              ) : node.summary ? (
                <p className="phone-item-sub">{node.summary}</p>
              ) : null}
            </div>

            <section className="phone-card">
              <div className="phone-card-head">
                <div className="phone-card-title">Connections</div>
                <span className="kf-badge">{inspect?.neighbours.length ?? 0}</span>
              </div>
              {!inspect?.neighbours.length ? (
                <p className="phone-muted">No recorded connections.</p>
              ) : (
                <div className="phone-list">
                  {inspect.neighbours.slice(0, 30).map((other) => (
                    <button
                      key={other.id}
                      type="button"
                      className="phone-tap-row"
                      onClick={() => setSelectedId(other.id)}
                    >
                      <span className="phone-dot" style={{ backgroundColor: memoryKindColor(other.kind) }} />
                      <span className="phone-tap-row-text">
                        <span className="phone-tap-row-title">{other.title}</span>
                        <span className="phone-tap-row-meta">{memoryKindLabel(other.kind)}</span>
                      </span>
                      <ChevronRight size={15} className="phone-muted" />
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="phone-screen" data-testid="phone-memory">
      <form
        className="phone-toolbar-row"
        onSubmit={(e) => {
          e.preventDefault();
          void load(lens, query);
        }}
      >
        <div className="phone-search-box">
          <Search size={15} className="phone-muted" aria-hidden />
          <input
            className="phone-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search organisational memory…"
            aria-label="Search memory"
          />
          {query ? (
            <button type="button" className="phone-clear-btn" aria-label="Clear" onClick={() => { setQuery(''); void load(lens, ''); }}>
              <X size={14} />
            </button>
          ) : null}
        </div>
        {humanOnlyCount > 0 ? (
          <button
            type="button"
            className={`kf-icon-btn${hideHumanOnly ? ' is-warn' : ''}`}
            title={hideHumanOnly ? 'Show human-only notes' : `Hide ${humanOnlyCount} human-only notes`}
            aria-label="Toggle human-only notes"
            onClick={() => setHideHumanOnly((v) => !v)}
          >
            <BotOff size={15} />
          </button>
        ) : null}
        <button type="button" className="kf-icon-btn" title="Refresh" aria-label="Refresh" onClick={() => void load(lens, query)}>
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
        </button>
      </form>

      <div className="phone-filter-strip" role="tablist">
        {LENSES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={lens === item.id}
            className={`phone-filter-pill${lens === item.id ? ' is-active' : ''}`}
            onClick={() => setLens(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {lens === 'gaps' ? (
        <div className="phone-card-list">
          {(data?.gaps ?? []).length === 0 ? (
            <div className="phone-empty"><p>No knowledge gaps detected.</p></div>
          ) : (data?.gaps ?? []).slice(0, 60).map((gap) => (
            <button
              key={gap.id}
              type="button"
              className="phone-tap-row phone-list-card"
              onClick={() => gap.nodeId && setSelectedId(gap.nodeId)}
            >
              <span className="phone-tap-row-text">
                <span className="phone-tap-row-title">{gap.title}</span>
                <span className="phone-tap-row-meta">{gap.category} · {gap.detail}</span>
              </span>
              {gap.nodeId ? <ChevronRight size={15} className="phone-muted" /> : null}
            </button>
          ))}
        </div>
      ) : loading && visibleNodes.length === 0 ? (
        <p className="phone-muted" style={{ padding: 12 }}>Loading memory…</p>
      ) : visibleNodes.length === 0 ? (
        <div className="phone-empty"><p>No items in this lens.</p></div>
      ) : (
        <div className="phone-card-list">
          {visibleNodes.slice(0, 120).map((node) => (
            <button
              key={node.id}
              type="button"
              className="phone-tap-row phone-list-card"
              onClick={() => setSelectedId(node.id)}
            >
              <span className="phone-dot" style={{ backgroundColor: memoryKindColor(node.kind) }} />
              <span className="phone-tap-row-text">
                <span className="phone-tap-row-title">{node.title}</span>
                <span className="phone-tap-row-meta">
                  {memoryKindLabel(node.kind)}
                  {node.summary ? ` · ${node.summary.slice(0, 72)}` : ''}
                </span>
              </span>
              <ChevronRight size={15} className="phone-muted" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
