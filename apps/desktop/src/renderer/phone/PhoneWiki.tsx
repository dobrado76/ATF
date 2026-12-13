import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useModuleMemory } from '../hooks/useModuleMemory';
import { ArrowLeft, BookCheck, BookOpen, Bot, BotOff, Check, ChevronRight, Edit3, Eye, FilePlus, Folder, RefreshCw, Save, Search, Sparkles, X } from 'lucide-react';
import { countWikiReadState, filterWikiPagesByReadState, resolveFolderRelevance, type AgentRelevance, type WikiReadFilter } from '@mmg/domain/wiki/preview';
import { ModalBackdrop } from '../components/ModalBackdrop';
import { ProgressiveMarkdownView } from '../components/ProgressiveMarkdownView';
import { flashStatus } from '../state/statusBar';
import {
  formatPhoneCacheAge,
  isPhoneCacheWithinTtl,
  PHONE_CACHE_WIKI,
  readPhoneCachePayload,
  readPhoneCachePayloadIfFresh,
  readPhoneCacheSavedAt,
  writePhoneCache,
} from './phoneCache';
import { getPhoneHomeLinkState } from './phoneHomeLink';
import { PHONE_HOME_RECOVERED_EVENT } from './phoneHomeRestartPopup';

type WikiCachePayload = {
  pages: WikiPageRow[];
  folders: string[];
  folderRelevance: Record<string, AgentRelevance>;
  proposals: WikiProposal[];
};

type WikiPageRow = {
  id: string;
  path: string;
  title: string;
  description?: string;
  body?: string;
  markdown?: string;
  hash?: string;
  agentRelevance?: AgentRelevance;
  explicitAgentRelevance?: AgentRelevance;
  inheritedAgentRelevanceFrom?: string;
  ownerRead?: boolean;
};

type WikiProposal = {
  id: string;
  status: string;
  summary: string;
  pages: Array<{ relativePath: string; markdown?: string }>;
};

function cacheHasUsefulRows(payload: WikiCachePayload | null): boolean {
  if (!payload) return false;
  return payload.pages.length > 0 || payload.folders.length > 0 || payload.proposals.length > 0;
}

function initialWikiPaint(): { payload: WikiCachePayload | null; loading: boolean; staleAge: string } {
  const savedAt = readPhoneCacheSavedAt(PHONE_CACHE_WIKI);
  const fresh = readPhoneCachePayloadIfFresh<WikiCachePayload>(PHONE_CACHE_WIKI);
  if (cacheHasUsefulRows(fresh)) {
    return {
      payload: fresh,
      loading: true,
      staleAge: formatPhoneCacheAge(savedAt),
    };
  }
  // Ancient or empty cache is not painted as live truth — wait for refresh.
  return { payload: null, loading: true, staleAge: '' };
}

export function PhoneWiki() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const paramPath = searchParams.get('page') || searchParams.get('path');
  const firstPaint = initialWikiPaint();
  const [pages, setPages] = useState<WikiPageRow[]>(() => firstPaint.payload?.pages ?? []);
  const [folders, setFolders] = useState<string[]>(() => firstPaint.payload?.folders ?? []);
  const [folderRelevance, setFolderRelevance] = useState<Record<string, AgentRelevance>>(
    () => firstPaint.payload?.folderRelevance ?? {},
  );
  const [proposals, setProposals] = useState<WikiProposal[]>(() => firstPaint.payload?.proposals ?? []);
  const [staleAge, setStaleAge] = useState(() => firstPaint.staleAge);
  const [loading, setLoading] = useState(firstPaint.loading);
  const [busy, setBusy] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);

  const [wikiMemory, updateWikiMemory] = useModuleMemory<{
    cwd: string;
    readFilter: WikiReadFilter;
    tab: 'browse' | 'proposals';
    selectedPath: string | null;
  }>('phone.wiki', { cwd: '', readFilter: 'all', tab: 'browse', selectedPath: null });
  const cwd = wikiMemory.cwd;
  const setCwd = useCallback((next: string) => updateWikiMemory({ cwd: next }), [updateWikiMemory]);
  const readFilter = wikiMemory.readFilter;
  const setReadFilter = useCallback((next: WikiReadFilter) => updateWikiMemory({ readFilter: next }), [updateWikiMemory]);
  const [query, setQuery] = useState('');
  const [searchHits, setSearchHits] = useState<WikiPageRow[] | null>(null);
  const [searchBusy, setSearchBusy] = useState(false);
  const tab = wikiMemory.tab;
  const setTab = useCallback((next: 'browse' | 'proposals') => updateWikiMemory({ tab: next }), [updateWikiMemory]);
  const consumedParamPathRef = useRef<string | null>(null);
  const pendingParamPath = consumedParamPathRef.current !== (paramPath ?? '') ? paramPath : null;
  const selectedPath = pendingParamPath ?? wikiMemory.selectedPath;
  const setSelectedPath = useCallback(
    (next: string | null) => {
      consumedParamPathRef.current = paramPath ?? '';
      updateWikiMemory({ selectedPath: next });
      setSearchParams((prev) => {
        if (!prev.has('path') && !prev.has('page')) return prev;
        const updated = new URLSearchParams(prev);
        updated.delete('path');
        updated.delete('page');
        return updated;
      }, { replace: true });
    },
    [paramPath, updateWikiMemory, setSearchParams],
  );
  useEffect(() => {
    const key = paramPath ?? '';
    if (consumedParamPathRef.current === key) return;
    consumedParamPathRef.current = key;
    if (paramPath) {
      updateWikiMemory({ selectedPath: paramPath, tab: 'browse' });
      setEditing(false);
    }
  }, [paramPath, updateWikiMemory]);
  const resetAt = (location.state as { resetModule?: boolean; resetAt?: number } | null)?.resetAt;
  useEffect(() => {
    if (resetAt) setSelectedPath(null);
  }, [resetAt, setSelectedPath]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const [newOpen, setNewOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const listMetaRef = useRef({ folders, folderRelevance, proposals });
  listMetaRef.current = { folders, folderRelevance, proposals };

  const adoptList = useCallback((next: WikiCachePayload) => {
    setPages(next.pages);
    setFolders(next.folders);
    setFolderRelevance(next.folderRelevance);
    setProposals(next.proposals);
    writePhoneCache(PHONE_CACHE_WIKI, next);
    setStaleAge('');
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (getPhoneHomeLinkState().status === 'offline') {
        const savedAt = readPhoneCacheSavedAt(PHONE_CACHE_WIKI);
        const cached = isPhoneCacheWithinTtl(savedAt)
          ? readPhoneCachePayload<WikiCachePayload>(PHONE_CACHE_WIKI)
          : null;
        if (cacheHasUsefulRows(cached)) {
          setStaleAge(formatPhoneCacheAge(savedAt));
        } else {
          flashStatus('Wiki needs home online once to load the vault list.', 'warning');
          setStaleAge('');
        }
        return;
      }
      const st = await window.mmg?.wiki?.status?.({ mode: 'list' }) as {
        ok?: boolean;
        message?: string;
        pages?: WikiPageRow[];
        folders?: string[];
        folderRelevance?: Record<string, AgentRelevance>;
        proposals?: WikiProposal[];
      } | null;
      if (st?.ok) {
        adoptList({
          pages: (st.pages ?? []).map((page) => ({
            ...page,
            body: undefined,
            markdown: undefined,
          })),
          folders: st.folders ?? [],
          folderRelevance: st.folderRelevance ?? {},
          proposals: (st.proposals ?? [])
            .filter((p) => p.status === 'pending')
            .map((p) => ({
              id: p.id,
              status: p.status,
              summary: p.summary,
              pages: (p.pages ?? []).map((page) => ({ relativePath: page.relativePath })),
            })),
        });
      } else {
        const savedAt = readPhoneCacheSavedAt(PHONE_CACHE_WIKI);
        setStaleAge(formatPhoneCacheAge(savedAt));
        flashStatus(st?.message || 'Could not refresh Wiki. Showing cache if available.', 'warning');
      }
    } catch (err) {
      const savedAt = readPhoneCacheSavedAt(PHONE_CACHE_WIKI);
      setStaleAge(formatPhoneCacheAge(savedAt));
      flashStatus(err instanceof Error ? err.message : 'Could not refresh Wiki.', 'warning');
    } finally {
      setLoading(false);
    }
  }, [adoptList]);

  useEffect(() => {
    void load();
    const onRecovered = () => { void load(); };
    window.addEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
    return () => window.removeEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
  }, [load]);

  const loadPageBody = useCallback(async (path: string) => {
    const existing = pagesRef.current.find((p) => p.path === path);
    if (existing?.body || existing?.markdown) return;
    if (getPhoneHomeLinkState().status === 'offline') {
      flashStatus('Open this page while home is online to load its body.', 'warning');
      return;
    }
    setPageLoading(true);
    try {
      const res = await window.mmg?.wiki?.command?.({ action: 'getPage', path }) as {
        ok?: boolean;
        message?: string;
        page?: WikiPageRow;
      } | null;
      if (res?.ok && res.page) {
        setPages((prev) => {
          const next = prev.some((p) => p.path === res.page!.path)
            ? prev.map((p) => (p.path === res.page!.path ? { ...p, ...res.page } : p))
            : [...prev, res.page!];
          const meta = listMetaRef.current;
          writePhoneCache(PHONE_CACHE_WIKI, {
            pages: next.map((p) => ({ ...p, body: undefined, markdown: undefined })),
            folders: meta.folders,
            folderRelevance: meta.folderRelevance,
            proposals: meta.proposals,
          });
          return next;
        });
      } else {
        flashStatus(res?.message || 'Could not load that wiki page.', 'warning');
      }
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Could not load that wiki page.', 'warning');
    } finally {
      setPageLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedPath) return;
    void loadPageBody(selectedPath);
  }, [selectedPath, loadPageBody]);

  const runCmd = async (payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      const res = await window.mmg?.wiki?.command?.(payload) as {
        ok?: boolean;
        message?: string;
        status?: {
          pages?: WikiPageRow[];
          folders?: string[];
          folderRelevance?: Record<string, AgentRelevance>;
          proposals?: WikiProposal[];
        };
        page?: WikiPageRow;
      };
      flashStatus(res?.message || (res?.ok ? 'Done.' : 'Wiki action failed.'), res?.ok ? 'success' : 'warning');
      if (res?.status) {
        const nextPages = (res.status.pages ?? []).map((page) => {
          const prior = pages.find((p) => p.path === page.path);
          return {
            ...page,
            body: page.body ?? (page.path === selectedPath ? prior?.body : undefined),
            markdown: page.markdown ?? (page.path === selectedPath ? prior?.markdown : undefined),
          };
        });
        adoptList({
          pages: nextPages.map((p) => ({ ...p, body: undefined, markdown: undefined })),
          folders: res.status.folders ?? [],
          folderRelevance: res.status.folderRelevance ?? {},
          proposals: (res.status.proposals ?? [])
            .filter((p) => p.status === 'pending')
            .map((p) => ({
              id: p.id,
              status: p.status,
              summary: p.summary,
              pages: (p.pages ?? []).map((page) => ({ relativePath: page.relativePath })),
            })),
        });
        // Keep in-memory bodies for the open page after list adopt.
        setPages((prev) => nextPages.map((page) => {
          const kept = prev.find((p) => p.path === page.path);
          return {
            ...page,
            body: page.body ?? kept?.body,
            markdown: page.markdown ?? kept?.markdown,
          };
        }));
        if (selectedPath) void loadPageBody(selectedPath);
      } else if (res?.ok) {
        await load();
        if (selectedPath) void loadPageBody(selectedPath);
      }
      return Boolean(res?.ok);
    } finally {
      setBusy(false);
    }
  };

  const selectedPage = useMemo(() => pages.find((p) => p.path === selectedPath) ?? null, [pages, selectedPath]);

  const directFolderRel = (folderPath: string): AgentRelevance | undefined => {
    const low = folderPath.toLowerCase();
    for (const [k, v] of Object.entries(folderRelevance)) {
      if (k.toLowerCase() === low) return v;
    }
    return undefined;
  };

  const toggleFolderIgnore = (folderPath: string) => {
    const direct = directFolderRel(folderPath);
    const eff = resolveFolderRelevance(folderPath, folderRelevance, { includeSelf: true });
    const next: AgentRelevance | null = direct === 'ignore' ? null : eff?.relevance === 'ignore' ? 'normal' : 'ignore';
    void runCmd({ action: 'setFolderRelevance', path: folderPath, relevance: next });
  };

  const togglePageIgnore = (page: WikiPageRow) => {
    const next: AgentRelevance | null = page.explicitAgentRelevance === 'ignore'
      ? null
      : (page.agentRelevance ?? 'normal') === 'ignore'
        ? 'normal'
        : 'ignore';
    void runCmd({ action: 'setPageRelevance', path: page.path, relevance: next });
  };

  const togglePageRead = (page: WikiPageRow) => {
    void runCmd({ action: 'setPageRead', path: page.path, id: page.id, read: !page.ownerRead });
  };

  const readCounts = useMemo(() => countWikiReadState(pages), [pages]);
  const readFilteredPages = useMemo(
    () => filterWikiPagesByReadState(pages, readFilter),
    [pages, readFilter],
  );

  const childFolders = useMemo(() => {
    const set = new Set<string>();
    const prefix = cwd ? `${cwd}/` : '';
    const collect = (pathStr: string) => {
      if (prefix && !pathStr.startsWith(prefix)) return;
      const rest = prefix ? pathStr.slice(prefix.length) : pathStr;
      const seg = rest.split('/')[0];
      if (seg) set.add(prefix ? `${cwd}/${seg}` : seg);
    };
    if (readFilter === 'all') {
      for (const f of folders) collect(f);
    }
    for (const p of readFilteredPages) {
      const idx = p.path.lastIndexOf('/');
      if (idx > 0) collect(p.path.slice(0, idx));
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [folders, readFilteredPages, cwd, readFilter]);

  const directPages = useMemo(() => {
    return readFilteredPages
      .filter((p) => {
        const idx = p.path.lastIndexOf('/');
        const parent = idx > 0 ? p.path.slice(0, idx) : '';
        return parent === cwd;
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [readFilteredPages, cwd]);

  const localSearchHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return readFilteredPages
      .filter((p) => `${p.title} ${p.path} ${p.description ?? ''}`.toLowerCase().includes(q))
      .slice(0, 60);
  }, [readFilteredPages, query]);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setSearchHits(null);
      return;
    }
    if (localSearchHits.length > 0) {
      setSearchHits(localSearchHits);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (getPhoneHomeLinkState().status === 'offline') return;
      setSearchBusy(true);
      void window.mmg?.wiki?.command?.({ action: 'search', query: q })
        .then((res) => {
          if (cancelled) return;
          const hits = Array.isArray((res as { hits?: unknown[] } | null)?.hits)
            ? ((res as { hits: Array<{ path?: string; title?: string; pageId?: string }> }).hits)
            : [];
          const mapped = hits
            .map((hit) => {
              const path = String(hit.path ?? '');
              const existing = pages.find((p) => p.path === path || p.id === hit.pageId);
              if (existing) return existing;
              if (!path) return null;
              return {
                id: String(hit.pageId ?? path),
                path,
                title: String(hit.title ?? path),
              } satisfies WikiPageRow;
            })
            .filter((row): row is WikiPageRow => row !== null);
          setSearchHits(filterWikiPagesByReadState(mapped, readFilter).slice(0, 60));
        })
        .catch(() => {
          if (!cancelled) setSearchHits([]);
        })
        .finally(() => {
          if (!cancelled) setSearchBusy(false);
        });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, localSearchHits, pages, readFilter]);

  const shownSearch = useMemo(
    () => filterWikiPagesByReadState(searchHits ?? localSearchHits, readFilter),
    [searchHits, localSearchHits, readFilter],
  );

  // Full-screen page reader / editor
  if (selectedPath) {
    const page = selectedPage;
    const isRead = Boolean(page?.ownerRead);
    const rel = page?.agentRelevance ?? 'normal';
    const isIgnored = rel === 'ignore';
    const isHigh = rel === 'high';
    const bodyText = page?.body || page?.markdown || '';
    return (
      <div className="phone-screen" data-testid="phone-wiki-page">
        <div className="phone-detail-bar">
          <button
            type="button"
            className="phone-back-btn"
            onClick={() => {
              setSelectedPath(null);
              setEditing(false);
            }}
          >
            <ArrowLeft size={16} />
            <span>Wiki</span>
          </button>
          {page ? (
            <div className="phone-inline-actions">
              <button
                type="button"
                className={`kf-icon-btn${isRead ? ' is-read' : ''}`}
                title={isRead ? 'Marked as read — tap to mark unread' : 'Mark page as read'}
                aria-label={isRead ? 'Marked as read — tap to mark unread' : 'Mark page as read'}
                aria-pressed={isRead}
                data-testid="phone-wiki-reader-read-toggle"
                disabled={busy}
                onClick={() => togglePageRead(page)}
              >
                {isRead ? <BookCheck size={15} /> : <BookOpen size={15} />}
              </button>
              <button
                type="button"
                className={`kf-icon-btn${isIgnored ? ' is-warn' : ''}`}
                title={isIgnored ? 'Human only — tap to include for workforce' : 'Mark human only (ignore by workforce)'}
                aria-label="Toggle human only"
                disabled={busy}
                onClick={() => togglePageIgnore(page)}
              >
                {isIgnored ? <BotOff size={15} /> : <Bot size={15} />}
              </button>
              <button
                type="button"
                className={`kf-icon-btn${isHigh ? ' is-ok' : ''}`}
                title={isHigh ? 'High priority — tap to reset' : 'Mark high workforce priority'}
                aria-label="Toggle high priority"
                disabled={busy}
                onClick={() => {
                  const next: AgentRelevance | null = page.explicitAgentRelevance === 'high' ? null : isHigh ? 'normal' : 'high';
                  void runCmd({ action: 'setPageRelevance', path: page.path, relevance: next });
                }}
              >
                <Sparkles size={15} />
              </button>
              <button
                type="button"
                className={`kf-icon-btn${editing ? ' is-accent' : ''}`}
                title={editing ? 'Preview Markdown' : 'Edit page'}
                aria-label={editing ? 'Preview Markdown' : 'Edit page'}
                disabled={pageLoading && !bodyText}
                onClick={() => {
                  if (!editing) setDraft(page.markdown ?? page.body ?? '');
                  setEditing((v) => !v);
                }}
              >
                {editing ? <Eye size={15} /> : <Edit3 size={15} />}
              </button>
            </div>
          ) : null}
        </div>

        <div className="phone-card">
          <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem' }}>{page?.title || selectedPath}</h3>
          <div className="phone-tap-row-meta" style={{ marginBottom: 10 }}>
            <span>{selectedPath}</span>
            {isRead ? <span className="kf-badge wiki-badge-read">Read</span> : null}
            {isIgnored ? <span className="kf-badge wiki-badge-ignore">Human only</span> : null}
            {isHigh ? <span className="kf-badge wiki-badge-high">High priority</span> : null}
          </div>

          {pageLoading && !bodyText ? (
            <p className="phone-muted">Loading page…</p>
          ) : editing && page ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <textarea
                className="phone-input phone-code-area"
                rows={16}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button
                type="button"
                className="btn primary phone-full-btn"
                disabled={busy}
                onClick={() => {
                  void runCmd({
                    action: 'savePage',
                    path: page.path,
                    markdown: draft,
                    expectedHash: page.hash,
                  }).then((ok) => {
                    if (ok) {
                      setEditing(false);
                      setPages((prev) => prev.map((p) => (
                        p.path === page.path ? { ...p, body: draft, markdown: draft } : p
                      )));
                    }
                  });
                }}
              >
                <Save size={15} />
                <span>{busy ? 'Saving…' : 'Save page'}</span>
              </button>
            </div>
          ) : (
            <div className="phone-markdown">
              <ProgressiveMarkdownView markdown={bodyText || '_Empty page._'} />
            </div>
          )}
        </div>
      </div>
    );
  }

  const breadcrumbs = cwd ? cwd.split('/') : [];

  return (
    <div className="phone-screen" data-testid="phone-wiki">
      <div className="phone-toolbar-row">
        <div className="phone-search-box">
          <Search size={15} className="phone-muted" aria-hidden />
          <input
            className="phone-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search wiki…"
            aria-label="Search wiki"
          />
          {query ? (
            <button type="button" className="phone-clear-btn" aria-label="Clear" onClick={() => setQuery('')}>
              <X size={14} />
            </button>
          ) : null}
        </div>
        <button type="button" className="kf-icon-btn is-accent" title="New note" aria-label="New note" onClick={() => setNewOpen(true)}>
          <FilePlus size={15} />
        </button>
        <button type="button" className="kf-icon-btn" title="Refresh" aria-label="Refresh" onClick={() => void load()}>
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
        </button>
      </div>

      {staleAge ? (
        <p className="phone-muted" style={{ margin: '0 0 8px', fontSize: 12 }}>
          {staleAge} · showing cached vault list
        </p>
      ) : null}

      <div className="phone-filter-strip">
        <button
          type="button"
          className={`phone-filter-pill${tab === 'browse' ? ' is-active' : ''}`}
          onClick={() => setTab('browse')}
        >
          Vault ({pages.length})
        </button>
        <button
          type="button"
          className={`phone-filter-pill${tab === 'proposals' ? ' is-active' : ''}`}
          onClick={() => setTab('proposals')}
        >
          Proposals {proposals.length > 0 ? `(${proposals.length})` : ''}
        </button>
      </div>

      {tab === 'browse' ? (
        <div className="phone-filter-strip" role="group" aria-label="Filter wiki pages by read status">
          {(['all', 'unread', 'read'] as const).map((mode) => {
            const count = mode === 'all' ? readCounts.total : mode === 'unread' ? readCounts.unread : readCounts.read;
            const label = mode === 'all' ? 'All' : mode === 'unread' ? 'Unread' : 'Read';
            return (
              <button
                key={mode}
                type="button"
                className={`phone-filter-pill${readFilter === mode ? ' is-active' : ''}`}
                aria-pressed={readFilter === mode}
                data-testid={`phone-wiki-read-filter-${mode}`}
                onClick={() => setReadFilter(mode)}
              >
                {label} ({count})
              </button>
            );
          })}
        </div>
      ) : null}

      {tab === 'proposals' ? (
        proposals.length === 0 ? (
          <div className="phone-empty">
            <p>{loading ? 'Loading proposals…' : 'No pending Wiki change sets.'}</p>
          </div>
        ) : (
          <div className="phone-card-list">
            {proposals.map((prop) => (
              <div key={prop.id} className="phone-card">
                <div className="phone-item-title">{prop.summary}</div>
                <p className="phone-item-sub">{prop.pages.map((p) => p.relativePath).join(', ')}</p>
                <div className="phone-modal-actions">
                  <button type="button" className="btn" disabled={busy} onClick={() => void runCmd({ action: 'reject', proposalId: prop.id })}>
                    Reject
                  </button>
                  <button type="button" className="btn primary" disabled={busy} onClick={() => void runCmd({ action: 'approve', proposalId: prop.id })}>
                    <Check size={14} /> Approve
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : query.trim() ? (
        <div className="phone-card-list">
          {searchBusy && shownSearch.length === 0 ? (
            <div className="phone-empty"><p>Searching…</p></div>
          ) : shownSearch.length === 0 ? (
            <div className="phone-empty"><p>No pages match "{query}".</p></div>
          ) : shownSearch.map((page) => {
            const isRead = Boolean(page.ownerRead);
            const ignored = (page.agentRelevance ?? 'normal') === 'ignore';
            return (
              <div
                key={page.path}
                className={`phone-task-card${isRead ? ' is-owner-read' : ' is-owner-unread'}${ignored ? ' is-muted-row' : ''}`}
              >
                <button
                  type="button"
                  className="phone-task-main"
                  onClick={() => setSelectedPath(page.path)}
                >
                  <div className="phone-tap-row-title">{page.title}</div>
                  <div className="phone-tap-row-meta">{page.path}</div>
                </button>
                {ignored ? <BotOff size={14} className="phone-warn-icon" /> : null}
                <button
                  type="button"
                  className={`kf-icon-btn${isRead ? ' is-read' : ''}`}
                  title={isRead ? 'Marked as read — tap to mark unread' : 'Mark page as read'}
                  aria-label={isRead ? `Mark ${page.title} as unread` : `Mark ${page.title} as read`}
                  aria-pressed={isRead}
                  disabled={busy}
                  onClick={() => togglePageRead(page)}
                >
                  {isRead ? <BookCheck size={14} /> : <BookOpen size={14} />}
                </button>
                <ChevronRight size={15} className="phone-muted" />
              </div>
            );
          })}
        </div>
      ) : (
        <>
          {cwd ? (
            <div className="phone-breadcrumbs">
              <button type="button" className="phone-crumb" onClick={() => setCwd('')}>Vault</button>
              {breadcrumbs.map((seg, idx) => {
                const pathTo = breadcrumbs.slice(0, idx + 1).join('/');
                return (
                  <span key={pathTo} className="phone-crumb-sep">
                    / <button type="button" className="phone-crumb" onClick={() => setCwd(pathTo)}>{seg}</button>
                  </span>
                );
              })}
            </div>
          ) : null}

          <div className="phone-card-list">
            {childFolders.map((folderPath) => {
              const name = folderPath.split('/').pop() ?? folderPath;
              const eff = resolveFolderRelevance(folderPath, folderRelevance, { includeSelf: true });
              const ignored = eff?.relevance === 'ignore';
              const high = eff?.relevance === 'high';
              return (
                <div key={folderPath} className={`phone-task-card${ignored ? ' is-muted-row' : ''}`}>
                  <button type="button" className="phone-task-main" onClick={() => setCwd(folderPath)}>
                    <div className="phone-tap-row-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Folder size={16} className={ignored ? 'phone-muted' : high ? 'phone-ok-icon' : 'phone-folder-tint'} />
                      <span>{name}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`kf-icon-btn${ignored ? ' is-warn' : ''}`}
                    title={ignored ? 'Human only (recursive) — tap to include for workforce' : 'Mark folder & subfolders human only'}
                    aria-label={`Toggle human only for ${name}`}
                    disabled={busy}
                    onClick={() => toggleFolderIgnore(folderPath)}
                  >
                    <BotOff size={14} />
                  </button>
                  <ChevronRight size={15} className="phone-muted" />
                </div>
              );
            })}

            {directPages.map((page) => {
              const isRead = Boolean(page.ownerRead);
              const ignored = (page.agentRelevance ?? 'normal') === 'ignore';
              const high = (page.agentRelevance ?? 'normal') === 'high';
              return (
                <div key={page.path} className={`phone-task-card${isRead ? ' is-owner-read' : ' is-owner-unread'}${ignored ? ' is-muted-row' : ''}`}>
                  <button type="button" className="phone-task-main" onClick={() => setSelectedPath(page.path)}>
                    <div className="phone-tap-row-title">{page.title}</div>
                    {page.description ? <div className="phone-tap-row-meta">{page.description}</div> : null}
                  </button>
                  {high ? <Sparkles size={13} className="phone-ok-icon" /> : null}
                  <button
                    type="button"
                    className={`kf-icon-btn${isRead ? ' is-read' : ''}`}
                    title={isRead ? 'Marked as read — tap to mark unread' : 'Mark page as read'}
                    aria-label={isRead ? `Mark ${page.title} as unread` : `Mark ${page.title} as read`}
                    aria-pressed={isRead}
                    disabled={busy}
                    onClick={() => togglePageRead(page)}
                  >
                    {isRead ? <BookCheck size={14} /> : <BookOpen size={14} />}
                  </button>
                  <button
                    type="button"
                    className={`kf-icon-btn${ignored ? ' is-warn' : ''}`}
                    title={ignored ? 'Human only — tap to include for workforce' : 'Mark page human only'}
                    aria-label={`Toggle human only for ${page.title}`}
                    disabled={busy}
                    onClick={() => togglePageIgnore(page)}
                  >
                    <BotOff size={14} />
                  </button>
                  <ChevronRight size={15} className="phone-muted" />
                </div>
              );
            })}

            {loading && childFolders.length === 0 && directPages.length === 0 ? (
              <div className="phone-empty"><p>Loading vault…</p></div>
            ) : null}
            {!loading && childFolders.length === 0 && directPages.length === 0 ? (
              <div className="phone-empty">
                <p>
                  {readFilter === 'unread'
                    ? 'All pages here are marked read.'
                    : readFilter === 'read'
                      ? 'No pages marked read here yet.'
                      : 'No pages in this folder yet.'}
                </p>
              </div>
            ) : null}
          </div>
        </>
      )}

      {newOpen ? (
        <ModalBackdrop
          onClose={() => setNewOpen(false)}
          allowBackdropDismiss={!newName.trim()}
          onBlockedDismiss={() => flashStatus('Clear the name or tap Cancel.', 'warning')}
        >
          <form
            className="modal-dialog phone-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const clean = newName.trim().replace(/\.md$/i, '');
              if (!clean) return;
              const target = cwd ? `${cwd}/${clean}.md` : `topics/${clean}.md`;
              void runCmd({ action: 'createPage', path: target }).then((ok) => {
                if (ok) {
                  setNewName('');
                  setNewOpen(false);
                  setSelectedPath(target);
                }
              });
            }}
          >
            <div className="phone-card-head">
              <h3 style={{ margin: 0 }}>New wiki note</h3>
              <button type="button" className="kf-icon-btn" aria-label="Close" onClick={() => setNewOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <label className="form-field">
              <span>Note title {cwd ? `(in ${cwd})` : '(in topics)'}</span>
              <input className="phone-input" value={newName} autoFocus onChange={(e) => setNewName(e.target.value)} required />
            </label>
            <div className="phone-modal-actions">
              <button type="button" className="btn" onClick={() => setNewOpen(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>Create</button>
            </div>
          </form>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
