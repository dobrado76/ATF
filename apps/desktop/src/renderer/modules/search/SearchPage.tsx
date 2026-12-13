import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type {
  ContextPackageDto,
  SavedSearchDto,
  SearchHitDto,
  SearchQueryDto,
  SearchResultDto,
} from '../../../shared/contracts';
import { useAppStore } from '../../state/appStore';
import { asArray, hasMmg } from '../../mmg/api';
import { PageTitle } from '../../components/PageTitle';
import { formatEntityType, formatLabel } from '../../lib/formatLabel';
import { flashStatus } from '../../state/statusBar';

/** Hidden for now — internal context-package tooling; flip to true to restore. */
const SHOW_CONTEXT_PACKAGES = false;

const SEARCH_DEBOUNCE_MS = 400;

/** Domain scores are 0–1000 (exact ID = 1000). Present as a match %. */
function formatMatchPercent(score: number): string {
  if (!Number.isFinite(score)) return '—';
  const pct = Math.max(0, Math.min(100, Math.round(score / 10)));
  return `${pct}%`;
}

export function SearchPage() {
  const ips = useAppStore((s) => s.ips);
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [entityType, setEntityType] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [ipId, setIpId] = useState('');
  const [includeMarkdown, setIncludeMarkdown] = useState(true);
  const [includeSources, setIncludeSources] = useState(false);
  const [semantic, setSemantic] = useState(false);
  const [result, setResult] = useState<SearchResultDto | null>(null);
  const [saved, setSaved] = useState<SavedSearchDto[]>([]);
  const [pkg, setPkg] = useState<ContextPackageDto | null>(null);
  const [busy, setBusy] = useState(false);

  const queryDto = useMemo<SearchQueryDto>(
    () => ({
      q: q || undefined,
      facets: {
        entityType: entityType || undefined,
        status: status || undefined,
        priority: priority || undefined,
        ipId: ipId || undefined,
      },
      includeMarkdown,
      includeSources,
      semantic,
      limit: 80,
    }),
    [q, entityType, status, priority, ipId, includeMarkdown, includeSources, semantic],
  );

  const reloadSaved = async () => {
    if (!hasMmg()) {
      setSaved([]);
      return;
    }
    setSaved(asArray(await window.mmg.savedSearches.list()));
  };

  useEffect(() => {
    void reloadSaved();
  }, []);

  useEffect(() => {
    if (!hasMmg()) {
      setResult(null);
      setBusy(false);
      return;
    }

    let cancelled = false;
    setBusy(true);
    const handle = window.setTimeout(() => {
      void (async () => {
        try {
          const next = await window.mmg.search.query(queryDto);
          if (!cancelled) setResult(next);
        } catch (err) {
          if (!cancelled) flashStatus(err instanceof Error ? err.message : String(err));
        } finally {
          if (!cancelled) setBusy(false);
        }
      })();
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [queryDto]);

  const saveCurrent = async () => {
    const name = q || entityType || 'Untitled filter';
    await window.mmg.savedSearches.save({ name, query: queryDto });
    await reloadSaved();
    flashStatus(`Saved filter “${name}”.`);
  };

  const buildPackage = async (scope: 'global' | 'ip' | 'asset', focusId?: string) => {
    setBusy(true);
    try {
      setPkg(
        await window.mmg.search.contextPackage({
          scope,
          focusId,
          includeRecords: scope !== 'global',
        }),
      );
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const openHit = (hit: SearchHitDto) => {
    if (hit.entityType === 'wiki_page') {
      navigate(`/wiki?page=${encodeURIComponent(hit.path)}`);
    } else if (hit.entityType === 'blog') {
      navigate(`/blogs/${encodeURIComponent(hit.entityId)}`);
    } else if (hit.entityType === 'journal_article') {
      if (hit.blogId) {
        navigate(`/blogs/${encodeURIComponent(hit.blogId)}/${encodeURIComponent(hit.entityId)}`);
      } else {
        navigate(`/journal/${encodeURIComponent(hit.entityId)}`);
      }
    } else if (hit.entityType === 'asset') {
      navigate(`/assets/${encodeURIComponent(hit.entityId)}`);
    } else if (hit.entityType === 'ip') {
      navigate(`/ip/${encodeURIComponent(hit.entityId)}`);
    } else if (hit.entityType === 'task') {
      navigate(`/tasks?focus=${encodeURIComponent(hit.entityId)}`);
    } else if (hit.entityType === 'sprint') {
      navigate(`/sprints?sprintId=${encodeURIComponent(hit.entityId)}`);
    } else if (hit.entityType === 'project') {
      navigate(`/projects?focus=${encodeURIComponent(hit.entityId)}`);
    } else if (hit.entityType === 'campaign') {
      navigate(`/campaigns?focus=${encodeURIComponent(hit.entityId)}`);
    } else if (hit.entityType === 'document') {
      navigate('/documents');
    } else if (hit.entityType === 'publication' || hit.entityType === 'channel') {
      navigate('/channels');
    } else if (hit.entityType === 'job') {
      navigate('/jobs');
    } else if (hit.entityType === 'metric') {
      navigate('/metrics');
    } else if (hit.entityType === 'report') {
      navigate('/reports');
    } else if (hit.entityType === 'deliverable') {
      navigate('/deliverables');
    } else {
      navigate('/search');
    }
  };

  const entityTypeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of result?.facets.entityTypes ?? []) {
      counts.set(f.value, f.count);
    }
    const defaults = [
      'wiki_page',
      'ip',
      'asset',
      'blog',
      'journal_article',
      'task',
      'project',
      'campaign',
      'sprint',
      'document',
      'publication',
    ];
    for (const type of defaults) {
      if (!counts.has(type)) counts.set(type, 0);
    }
    if (entityType && !counts.has(entityType)) counts.set(entityType, 0);
    return [...counts.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || formatEntityType(a.value).localeCompare(formatEntityType(b.value)));
  }, [result, entityType]);

  return (
    <div>
      <PageTitle hint="Exact ID, title, structured facets, and Markdown full-text with provenance. No AI required.">
        Search
      </PageTitle>

      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="form-grid">
          <label className="form-field" style={{ gridColumn: '1 / -1' }}>
            <span>Query</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="ID, title, or phrase…"
              autoFocus
            />
          </label>
          <label className="form-field">
            <span>Entity type</span>
            <select value={entityType} onChange={(e) => setEntityType(e.target.value)}>
              <option value="">Any</option>
              {entityTypeOptions.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.count > 0 ? `${formatEntityType(f.value)} (${f.count})` : formatEntityType(f.value)}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Any</option>
              {(result?.facets.statuses ?? []).map((f) => (
                <option key={f.value} value={f.value}>
                  {f.value} ({f.count})
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Priority</span>
            <select value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="">Any</option>
              {(result?.facets.priorities ?? []).map((f) => (
                <option key={f.value} value={f.value}>
                  {f.value} ({f.count})
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>IP</span>
            <select value={ipId} onChange={(e) => setIpId(e.target.value)}>
              <option value="">Any</option>
              {ips.map((ip) => (
                <option key={ip.id} value={ip.id}>
                  {ip.title}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="toolbar" style={{ marginTop: 12 }}>
          <label className="form-field" style={{ flexDirection: 'row', alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={includeMarkdown}
              onChange={(e) => setIncludeMarkdown(e.target.checked)}
            />
            <span>Markdown</span>
          </label>
          <label className="form-field" style={{ flexDirection: 'row', alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={includeSources}
              onChange={(e) => setIncludeSources(e.target.checked)}
            />
            <span>Sources (lazy)</span>
          </label>
          <label className="form-field" style={{ flexDirection: 'row', alignItems: 'center' }}>
            <input type="checkbox" checked={semantic} onChange={(e) => setSemantic(e.target.checked)} />
            <span>Semantic (offline)</span>
          </label>
          {busy ? <span className="topbar-meta">Searching…</span> : null}
          <button type="button" className="btn" disabled={busy} onClick={() => void saveCurrent()}>
            Save filter
          </button>
        </div>
      </section>

      {SHOW_CONTEXT_PACKAGES ? (
        <section className="panel" style={{ marginBottom: 16 }}>
          <h3>Context packages</h3>
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <button type="button" className="btn" disabled={busy} onClick={() => void buildPackage('global')}>
              Global (bounded)
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || !ips[0]}
              onClick={() => ips[0] && void buildPackage('ip', ips[0].id)}
            >
              First IP
            </button>
          </div>
          {pkg ? (
            <div style={{ marginTop: 12 }}>
              <p className="page-sub">
                Scope {pkg.scope} · {pkg.summary.entityCount} entities · {pkg.relationships.length}{' '}
                relationships · {pkg.markdownExcerpts.length} excerpts
              </p>
              <ul>
                {pkg.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
              <pre className="search-pre">{JSON.stringify(pkg.summary, null, 2)}</pre>
            </div>
          ) : null}
        </section>
      ) : null}

      {saved.length > 0 ? (
        <section className="panel" style={{ marginBottom: 16 }}>
          <h3>Saved filters</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Query</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {saved.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td className="topbar-meta">{s.query.q ?? JSON.stringify(s.query.facets)}</td>
                  <td>
                    <div className="toolbar" style={{ marginBottom: 0 }}>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          setQ(s.query.q ?? '');
                          setEntityType(s.query.facets?.entityType ?? '');
                          setStatus(s.query.facets?.status ?? '');
                          setPriority(s.query.facets?.priority ?? '');
                          setIpId(s.query.facets?.ipId ?? '');
                          setIncludeMarkdown(s.query.includeMarkdown !== false);
                          setIncludeSources(Boolean(s.query.includeSources));
                          setSemantic(Boolean(s.query.semantic));
                        }}
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          void window.mmg.savedSearches.delete(s.id).then(reloadSaved)
                        }
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {result ? (
        <section className="panel">
          <h3>
            {result.hits.length === result.total
              ? `Results (${result.total})`
              : `Results (${result.hits.length} shown / ${result.total} total)`}
          </h3>
          <table className="table search-results-table">
            <thead>
              <tr>
                <th title="How closely this result matches your query">Match</th>
                <th>Kind</th>
                <th>Type</th>
                <th>Title</th>
                <th>Provenance</th>
              </tr>
            </thead>
            <tbody>
              {result.hits.map((hit) => (
                <tr
                  key={`${hit.kind}-${hit.entityId}-${hit.provenance ?? ''}`}
                  className="search-result-row"
                  tabIndex={0}
                  role="link"
                  aria-label={`Open ${hit.title ?? hit.entityId}`}
                  onClick={() => openHit(hit)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openHit(hit);
                    }
                  }}
                >
                  <td>{formatMatchPercent(hit.score)}</td>
                  <td>
                    <span className="badge info">{formatLabel(hit.kind)}</span>
                  </td>
                  <td>{formatEntityType(hit.entityType)}</td>
                  <td>
                    <div>{hit.title ?? hit.entityId}</div>
                    {hit.excerpt ? <div className="topbar-meta">{hit.excerpt}</div> : null}
                  </td>
                  <td className="topbar-meta">{hit.provenance ?? hit.path}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}
