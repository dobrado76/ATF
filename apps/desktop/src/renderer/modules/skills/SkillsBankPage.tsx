import { createElement, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Archive, BookOpen, Download, FolderInput, FolderOpen, Globe2, Inbox, PackagePlus, Plus, RefreshCw, Search, Sparkles, Star, Store, Boxes } from 'lucide-react';
import { CapabilityIllustration } from '../../components/CapabilityIllustration';
import { DEFAULT_SKILLS_VIEW, useModuleMemory, usePersistedTab, usePersistedView } from '../../hooks/usePersistedView';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import { CapabilityPackagesPanel } from './CapabilityPackagesPanel';
import { skillWikiHref } from './skillRoutes';

const SKILLS_SPLIT_MIN = 24;
const SKILLS_SPLIT_MAX = 55;

type SkillRow = {
  id: string;
  title?: string;
  description?: string;
  status: string;
  enabled?: boolean;
  currentVersion?: string;
  tags?: string[];
  assignmentCount: number;
  hasScripts: boolean;
  origin?: { kind: string; label?: string };
  versions: string[];
};

type Candidate = {
  relativeDir: string;
  name: string;
  description: string;
  warnings: string[];
  scriptPaths: string[];
};

type CatalogHit = {
  catalogId: string;
  source: string;
  name: string;
  description: string;
  author?: string;
  stars?: number;
  downloads?: number;
  listingUrl?: string;
  installKind: 'github' | 'clawhub' | 'unavailable';
  installRef?: string;
  warnings?: string[];
  alreadyInstalled?: boolean;
};

function clampSkillsSplitPercent(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SKILLS_VIEW.splitListPercent;
  return Math.min(SKILLS_SPLIT_MAX, Math.max(SKILLS_SPLIT_MIN, Math.round(value)));
}

function formatCatalogCount(value: number): string {
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

function catalogListingUrl(hit: CatalogHit): string {
  for (const candidate of [hit.listingUrl, hit.installRef]) {
    const value = candidate?.trim() ?? '';
    if (/^https?:\/\//i.test(value)) return value;
  }
  return '';
}

function isElectronShell(): boolean {
  return /\bElectron\//i.test(navigator.userAgent);
}

type WebviewElement = HTMLElement & {
  src: string;
};

function SkillsListingBrowser(props: { url: string; warnings?: string[] }) {
  const frameRef = useRef<WebviewElement | null>(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || !props.url || !isElectronShell()) return undefined;
    const onNewWindow = (event: Event) => {
      const detail = event as Event & { url?: string };
      const next = typeof detail.url === 'string' ? detail.url : '';
      if (!next) return;
      event.preventDefault();
      void window.mmg?.shell?.openExternalUrl(next);
    };
    frame.addEventListener('new-window', onNewWindow);
    return () => frame.removeEventListener('new-window', onNewWindow);
  }, [props.url]);

  return (
    <div className="skills-bank-detail-body skills-listing-browser">
      {props.warnings?.length ? <p className="page-sub skills-listing-warnings">{props.warnings.join(' ')}</p> : null}
      {props.url ? (
        isElectronShell() ? (
          createElement('webview', {
            key: props.url,
            ref: frameRef,
            className: 'skills-listing-webview',
            src: props.url,
            partition: 'persist:skills-listing',
            allowpopups: 'false',
          })
        ) : (
          <div className="skills-listing-fallback">
            <p className="page-sub">Listing preview needs the desktop app.</p>
            <button
              type="button"
              className="btn"
              onClick={() => void window.mmg?.shell?.openExternalUrl(props.url)}
            >
              Open listing
            </button>
          </div>
        )
      ) : (
        <div className="skills-listing-fallback">
          <p className="page-sub">No public listing URL for this package.</p>
        </div>
      )}
    </div>
  );
}

type CatalogSource = {
  id: string;
  label: string;
  available: boolean;
  unavailableReason?: string;
};

type Tab = 'discover' | 'installed' | 'sources' | 'packages';

const EMPTY_MARKDOWN = `---
name: new-skill
description: Short description of when to use this skill.
---

# New skill

Write operational instructions here.
`;

function SkillsSplitLayout(props: {
  list: ReactNode;
  detail: ReactNode;
  listLabel: string;
  detailLabel: string;
  splitPercent: number;
  dragging: boolean;
  onSplitPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onSplitKeyAdjust: (delta: number) => void;
}) {
  return (
    <div
      className={`skills-bank-layout${props.dragging ? ' is-resizing' : ''}`}
      style={{ gridTemplateColumns: `minmax(220px, ${props.splitPercent}%) 12px minmax(280px, 1fr)` }}
    >
      <aside className="panel skills-bank-list" aria-label={props.listLabel}>
        {props.list}
      </aside>
      <div
        className="skills-bank-split-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize Skills panes"
        aria-valuemin={SKILLS_SPLIT_MIN}
        aria-valuemax={SKILLS_SPLIT_MAX}
        aria-valuenow={Math.round(props.splitPercent)}
        tabIndex={0}
        onPointerDown={props.onSplitPointerDown}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          props.onSplitKeyAdjust(event.key === 'ArrowLeft' ? -2 : 2);
        }}
      />
      <section className="panel skills-bank-detail" aria-label={props.detailLabel}>
        {props.detail}
      </section>
    </div>
  );
}

const SKILLS_TABS = ['discover', 'installed', 'sources', 'packages'] as const;

export function SkillsBankPage() {
  const libraryRoot = useAppStore((s) => s.status?.root ?? null);
  const [skillsView, setSkillsView] = usePersistedView('skillsView', DEFAULT_SKILLS_VIEW);
  const splitPercentRef = useRef(DEFAULT_SKILLS_VIEW.splitListPercent);
  const [splitDragging, setSplitDragging] = useState(false);
  const [splitDragPercent, setSplitDragPercent] = useState<number | null>(null);
  const splitListPercent = clampSkillsSplitPercent(
    splitDragPercent ?? skillsView.splitListPercent ?? DEFAULT_SKILLS_VIEW.splitListPercent,
  );
  splitPercentRef.current = splitListPercent;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [tab, setPersistedTab] = usePersistedTab<Tab>(
    'skills',
    'tab',
    SKILLS_TABS,
    'installed',
    { queryValue: tabParam },
  );
  const setTab = (next: Tab) => {
    setPersistedTab(next);
    if (searchParams.has('tab')) {
      const updated = new URLSearchParams(searchParams);
      updated.delete('tab');
      setSearchParams(updated, { replace: true });
    }
  };
  const [skillsMemory, updateSkillsMemory] = useModuleMemory('skills', { selectedId: '' });
  const [skills, setSkills] = useState<SkillRow[]>([]);
  const [query, setQuery] = useState('');
  const selectedId = skillsMemory.selectedId;
  const setSelectedId = (next: string) => updateSkillsMemory({ selectedId: next });
  const [markdown, setMarkdown] = useState('');
  const [resources, setResources] = useState<string[]>([]);
  const [assignments, setAssignments] = useState<Array<{ target: string; targetId: string; version: string }>>([]);
  const [creating, setCreating] = useState(false);
  const [newId, setNewId] = useState('');
  const [newMarkdown, setNewMarkdown] = useState(EMPTY_MARKDOWN);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [importFolder, setImportFolder] = useState('');
  const [importMode, setImportMode] = useState<'folder' | 'github'>('folder');
  const [githubUrl, setGithubUrl] = useState('');
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverMode, setDiscoverMode] = useState<'top' | 'search'>('top');
  const [catalogHits, setCatalogHits] = useState<CatalogHit[]>([]);
  const [catalogErrors, setCatalogErrors] = useState<Array<{ source: string; message: string }>>([]);
  const [catalogFetchedAt, setCatalogFetchedAt] = useState<string | null>(null);
  const [catalogFromCache, setCatalogFromCache] = useState(false);
  const [catalogSources, setCatalogSources] = useState<CatalogSource[]>([]);
  const [selectedHit, setSelectedHit] = useState<CatalogHit | null>(null);
  const [paths, setPaths] = useState<{ bank: string; inbox: string; relativeBank: string; relativeInbox: string } | null>(null);

  const onSplitPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const layout = event.currentTarget.parentElement;
    if (!layout) return;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    setSplitDragging(true);
    document.body.classList.add('is-resizing-columns');
    const updateFromClientX = (clientX: number) => {
      const rect = layout.getBoundingClientRect();
      if (rect.width <= 0) return;
      const next = clampSkillsSplitPercent(((clientX - rect.left) / rect.width) * 100);
      splitPercentRef.current = next;
      setSplitDragPercent(next);
    };
    updateFromClientX(event.clientX);
    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = (ev: PointerEvent) => {
      handle.releasePointerCapture(ev.pointerId);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      document.body.classList.remove('is-resizing-columns');
      setSkillsView({ splitListPercent: splitPercentRef.current });
      setSplitDragPercent(null);
      setSplitDragging(false);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };

  const onSplitKeyAdjust = (delta: number) => {
    const next = clampSkillsSplitPercent(splitPercentRef.current + delta);
    splitPercentRef.current = next;
    setSkillsView({ splitListPercent: next });
  };

  const load = async () => {
    try {
      // list() also runs a one-shot wiki backfill for libraries that predate wiki-on-install.
      const result = await window.mmg.skills.list();
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      setSkills(result.skills as SkillRow[]);
    } catch (error) {
      flashStatus(error instanceof Error ? error.message : 'Could not list skills.', 'warning');
      return;
    }
    try {
      const pathResult = await window.mmg.skills.paths();
      if (pathResult.ok) {
        setPaths({
          bank: pathResult.bank,
          inbox: pathResult.inbox,
          relativeBank: pathResult.relativeBank,
          relativeInbox: pathResult.relativeInbox,
        });
      }
    } catch {
      // Paths are helpful chrome; listing already succeeded.
    }
  };

  const loadSources = async () => {
    try {
      const result = await window.mmg.skills.catalogSources();
      if (result.ok) setCatalogSources(result.sources as CatalogSource[]);
    } catch {
      // Sources tab can stay empty until next refresh.
    }
  };

  const loadDetail = async (skillId: string) => {
    const result = await window.mmg.skills.get(skillId);
    if (!result.ok) {
      flashStatus(result.message, 'warning');
      return;
    }
    setSelectedId(skillId);
    setMarkdown(result.markdown);
    setResources(result.resources);
    setAssignments(result.assignments as Array<{ target: string; targetId: string; version: string }>);
    setCreating(false);
    setTab('installed');
  };

  const loadTopCatalog = async (force = false) => {
    const showBusy = force || catalogHits.length === 0;
    if (showBusy) setBusy(true);
    try {
      const result = await window.mmg.skills.catalogTop({ force, limit: 40 });
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      setCatalogHits(result.hits as CatalogHit[]);
      setCatalogErrors(result.errors as Array<{ source: string; message: string }>);
      setCatalogFetchedAt(result.fetchedAt);
      setCatalogFromCache(result.fromCache);
      setDiscoverMode('top');
      if (force) {
        setSelectedHit(null);
        flashStatus(result.fromCache ? 'Top skills still from cache.' : 'Top skills refreshed.', 'success');
      }
    } finally {
      if (showBusy) setBusy(false);
    }
  };

  useEffect(() => {
    if (!libraryRoot) {
      setSkills([]);
      return;
    }
    void load();
    void loadSources();
  }, [libraryRoot]);

  useEffect(() => {
    if (!libraryRoot || tab !== 'discover') return;
    if (discoverMode !== 'top') return;
    // Service returns the 24h cache when fresh; refetches automatically when stale.
    void loadTopCatalog(false);
  }, [libraryRoot, tab, discoverMode]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return skills;
    return skills.filter((skill) =>
      `${skill.id} ${skill.title ?? ''} ${skill.description ?? ''} ${(skill.tags ?? []).join(' ')}`.toLowerCase().includes(q));
  }, [query, skills]);

  const selected = skills.find((skill) => skill.id === selectedId);

  const topCatalogLabel = useMemo(() => {
    if (!catalogFetchedAt) return 'Top skills across catalogs';
    const when = new Date(catalogFetchedAt);
    const stamp = Number.isNaN(when.getTime())
      ? catalogFetchedAt
      : when.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    return `Top skills · ${catalogFromCache ? 'cached' : 'updated'} ${stamp}`;
  }, [catalogFetchedAt, catalogFromCache]);

  const runDiscover = async (value = discoverQuery) => {
    const q = value.trim();
    if (!q) {
      setTab('discover');
      await loadTopCatalog(false);
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg.skills.catalogSearch({ query: q, limit: 24 });
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      setCatalogHits(result.hits as CatalogHit[]);
      setCatalogErrors(result.errors as Array<{ source: string; message: string }>);
      setDiscoverMode('search');
      setSelectedHit(null);
      setTab('discover');
    } finally {
      setBusy(false);
    }
  };

  const installHit = async (hit: CatalogHit) => {
    if (hit.installKind === 'unavailable') {
      flashStatus('That catalog entry cannot be installed automatically.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg.skills.catalogInstall({ hit });
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        return;
      }
      flashStatus(`Installed ${(result.installed as unknown[]).length} skill(s) into the bank. Assign from Workforce when ready.`, 'success');
      await load();
      await runDiscover(discoverQuery);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page skills-bank-page">
      <header className="page-header-row skills-header-row">
        <div className="skills-header-lead">
          <h1
            className="page-title"
            title="Marketplace for discovering packages and the library Skills Bank. Install once centrally; assign by reference from Workforce."
          >
            Skills
          </h1>
          <div className="skills-marketplace-tabs" role="tablist" aria-label="Skills views">
            <button type="button" role="tab" className={tab === 'discover' ? 'is-active' : ''} aria-selected={tab === 'discover'} onClick={() => setTab('discover')}>
              <Store size={14} strokeWidth={1.75} aria-hidden /> Discover
            </button>
            <button type="button" role="tab" className={tab === 'installed' ? 'is-active' : ''} aria-selected={tab === 'installed'} onClick={() => setTab('installed')}>
              <Sparkles size={14} strokeWidth={1.75} aria-hidden /> Installed ({skills.length})
            </button>
            <button type="button" role="tab" className={tab === 'sources' ? 'is-active' : ''} aria-selected={tab === 'sources'} onClick={() => setTab('sources')}>
              Sources
            </button>
            <button type="button" role="tab" className={tab === 'packages' ? 'is-active' : ''} aria-selected={tab === 'packages'} data-testid="skills-tab-packages" onClick={() => setTab('packages')}>
              <Boxes size={14} strokeWidth={1.75} aria-hidden /> Capability packages
            </button>
          </div>
        </div>
        <div className="toolbar skills-header-actions" style={{ marginBottom: 0 }} role="toolbar" aria-label="Skills actions">
          <button
            type="button"
            className="btn icon"
            title={paths ? `Open ${paths.relativeBank} in the open library` : 'Open workforce/skills in the open library'}
            aria-label="Open Skills Bank folder"
            disabled={busy}
            onClick={() => {
              void (async () => {
                const opened = await window.mmg.skills.openFolder('bank');
                if (!opened.ok) flashStatus(opened.message, 'warning');
              })();
            }}
          >
            <FolderOpen size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon"
            title={paths
              ? `Open ${paths.relativeInbox} — drop Agent Skills packages here`
              : 'Open workforce/skills-inbox — drop Agent Skills packages here'}
            aria-label="Open skills inbox folder"
            disabled={busy}
            onClick={() => {
              void (async () => {
                const opened = await window.mmg.skills.openFolder('inbox');
                if (!opened.ok) flashStatus(opened.message, 'warning');
              })();
            }}
          >
            <Inbox size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon"
            title={paths
              ? `Import packages from ${paths.relativeInbox} into the Skills Bank`
              : 'Import packages from workforce/skills-inbox into the Skills Bank'}
            aria-label="Import from skills inbox"
            disabled={busy}
            onClick={() => {
              void (async () => {
                setBusy(true);
                try {
                  const imported = await window.mmg.skills.importInbox();
                  if (!imported.ok) {
                    flashStatus(imported.message, 'warning');
                    return;
                  }
                  flashStatus(`Imported ${(imported.installed as unknown[]).length} skill(s) from inbox.`, 'success');
                  await load();
                  setTab('installed');
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            <PackagePlus size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon"
            title={tab === 'discover' ? 'Refresh installed skills and top Discover cache' : 'Refresh'}
            aria-label="Refresh"
            disabled={busy}
            onClick={() => {
              void (async () => {
                await load();
                if (tab === 'discover') {
                  setDiscoverQuery('');
                  await loadTopCatalog(true);
                }
              })();
            }}
          >
            <RefreshCw size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon"
            title="Import folder"
            aria-label="Import folder"
            disabled={busy}
            onClick={() => {
              void (async () => {
                setBusy(true);
                try {
                  const picked = await window.mmg.skills.pickFolder();
                  if (!picked.ok) return;
                  const discovered = await window.mmg.skills.discover(picked.path);
                  if (!discovered.ok) {
                    flashStatus(discovered.message, 'warning');
                    return;
                  }
                  setImportMode('folder');
                  setImportFolder(picked.path);
                  setCandidates(discovered.candidates as Candidate[]);
                  setSelectedCandidates((discovered.candidates as Candidate[]).map((item) => item.relativeDir));
                  setTab('installed');
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            <FolderInput size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon"
            title="Import from GitHub URL"
            aria-label="Import from GitHub URL"
            disabled={busy}
            onClick={() => {
              const url = window.prompt('GitHub repository or skill folder URL', githubUrl || 'https://github.com/');
              if (!url?.trim()) return;
              setGithubUrl(url.trim());
              setDiscoverQuery(url.trim());
              void runDiscover(url.trim());
            }}
          >
            <Globe2 size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon"
            title="Import ZIP"
            aria-label="Import ZIP"
            disabled={busy}
            onClick={() => {
              void (async () => {
                setBusy(true);
                try {
                  const picked = await window.mmg.skills.pickZip();
                  if (!picked.ok) return;
                  const imported = await window.mmg.skills.importZip({ zipPath: picked.path });
                  if (!imported.ok) {
                    flashStatus(imported.message, 'warning');
                    return;
                  }
                  flashStatus(`Installed ${(imported.installed as unknown[]).length} skill(s).`, 'success');
                  await load();
                  setTab('installed');
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            <Archive size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon"
            title="New skill"
            aria-label="New skill"
            onClick={() => {
              setCreating(true);
              setSelectedId('');
              setNewId('');
              setNewMarkdown(EMPTY_MARKDOWN);
              setTab('installed');
            }}
          >
            <Plus size={16} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      </header>

      {candidates.length ? (
        <section className="panel panel-titled" style={{ marginBottom: 16 }}>
          <div className="panel-titlebar">
            <h3>Import candidates</h3>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className="btn primary"
                disabled={busy || !selectedCandidates.length}
                onClick={() => {
                  void (async () => {
                    setBusy(true);
                    try {
                      const result = importMode === 'github'
                        ? await window.mmg.skills.importGithub({
                          url: githubUrl || importFolder,
                          selectedRelativeDirs: selectedCandidates,
                        })
                        : await window.mmg.skills.importFolder({
                          folder: importFolder,
                          selectedRelativeDirs: selectedCandidates,
                        });
                      if (!result.ok) {
                        flashStatus(result.message, 'warning');
                        return;
                      }
                      flashStatus(`Installed ${(result.installed as unknown[]).length} skill(s).`, 'success');
                      setCandidates([]);
                      setImportFolder('');
                      await load();
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                Install selected
              </button>
              <button type="button" className="btn" onClick={() => { setCandidates([]); setImportFolder(''); setImportMode('folder'); }}>Cancel</button>
            </div>
          </div>
          <div style={{ padding: 12 }}>
            <p className="page-sub">{importFolder}</p>
            <ul className="skills-candidate-list">
              {candidates.map((item) => (
                <li key={item.relativeDir}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selectedCandidates.includes(item.relativeDir)}
                      onChange={(event) => {
                        setSelectedCandidates((current) => event.target.checked
                          ? [...current, item.relativeDir]
                          : current.filter((id) => id !== item.relativeDir));
                      }}
                    />
                    <span>
                      <strong>{item.name}</strong>
                      <small>{item.relativeDir}{item.description ? ` — ${item.description}` : ''}</small>
                      {item.warnings.length ? <em> {item.warnings.join(' ')}</em> : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {tab === 'discover' ? (
        <SkillsSplitLayout
          listLabel="Catalog results"
          detailLabel="Catalog detail"
          splitPercent={splitListPercent}
          dragging={splitDragging}
          onSplitPointerDown={onSplitPointerDown}
          onSplitKeyAdjust={onSplitKeyAdjust}
          list={(
            <>
              <form
                className="skills-discover-search"
                onSubmit={(event) => {
                  event.preventDefault();
                  void runDiscover();
                }}
              >
                <input
                  type="search"
                  placeholder="Search SkillsMP, ClawHub, curated… or paste a GitHub URL"
                  value={discoverQuery}
                  onChange={(event) => {
                    const next = event.target.value;
                    setDiscoverQuery(next);
                    if (!next.trim() && discoverMode === 'search') {
                      void loadTopCatalog(false);
                    }
                  }}
                />
                <button type="submit" className="btn primary icon" title="Search" aria-label="Search" disabled={busy}>
                  <Search size={15} strokeWidth={1.75} aria-hidden />
                </button>
              </form>
              {discoverMode === 'top' ? <p className="page-sub">{topCatalogLabel}</p> : null}
              {catalogErrors.length ? (
                <p className="page-sub">{catalogErrors.map((item) => `${item.source}: ${item.message}`).join(' · ')}</p>
              ) : null}
              {catalogHits.length === 0 && !busy ? (
                <p className="page-sub">
                  {discoverMode === 'top'
                    ? 'No top skills cached yet. Refresh to fetch the board, or search by keyword.'
                    : 'No matches. Try another keyword or clear search to return to top skills.'}
                </p>
              ) : null}
              <ul className="skills-bank-rows">
                {catalogHits.map((hit) => (
                  <li key={hit.catalogId}>
                    <button
                      type="button"
                      className={`skills-bank-row${selectedHit?.catalogId === hit.catalogId ? ' is-selected' : ''}`}
                      onClick={() => setSelectedHit(hit)}
                    >
                      <span className="skills-bank-row-main">
                        <span className="skills-bank-row-title">
                          <Store className="skills-bank-row-icon" size={14} strokeWidth={1.75} aria-hidden />
                          <strong>{hit.name}</strong>
                        </span>
                        <small>
                          {hit.source}
                          {hit.author ? ` · ${hit.author}` : ''}
                          {typeof hit.downloads === 'number' ? ` · ↓ ${formatCatalogCount(hit.downloads)}` : ''}
                          {hit.alreadyInstalled ? ' · installed' : ''}
                        </small>
                      </span>
                      {typeof hit.stars === 'number' ? (
                        <span className="skills-bank-row-stars" title={`${hit.stars.toLocaleString()} stars`}>
                          <Star size={12} strokeWidth={0} fill="currentColor" aria-hidden />
                          {formatCatalogCount(hit.stars)}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          detail={selectedHit ? (
            <div className="skills-bank-editor">
              <header className="skills-bank-detail-head">
                <div>
                  <h2>{selectedHit.name}</h2>
                  <p className="page-sub">{selectedHit.description || 'No description.'}</p>
                </div>
                <button
                  type="button"
                  className="btn primary icon"
                  title={selectedHit.alreadyInstalled ? 'Reinstall / replace in Skills Bank' : 'Install to Skills Bank'}
                  aria-label={selectedHit.alreadyInstalled ? 'Reinstall skill' : 'Install skill'}
                  disabled={busy || selectedHit.installKind === 'unavailable'}
                  onClick={() => void installHit(selectedHit)}
                >
                  <Download size={15} strokeWidth={1.75} aria-hidden />
                </button>
              </header>
              <SkillsListingBrowser
                url={catalogListingUrl(selectedHit)}
                warnings={selectedHit.warnings}
              />
            </div>
          ) : (
            <div className="workforce-empty">
              <h2>Discover skills</h2>
              <p>Search SkillsMP and ClawHub, browse curated Anthropic examples, or paste a GitHub skill URL.</p>
            </div>
          )}
        />
      ) : null}

      {tab === 'sources' ? (
        <section className="panel" style={{ padding: 16 }}>
          <h2 style={{ marginTop: 0 }}>Catalog sources</h2>
          <p className="page-sub">MCC searches enabled providers and installs into the local Skills Bank. No provider auto-assigns employees.</p>
          <ul className="skills-source-list">
            {catalogSources.map((source) => (
              <li key={source.id}>
                <strong>{source.label}</strong>
                <small>{source.available ? 'Available' : 'Unavailable'}{source.unavailableReason ? ` — ${source.unavailableReason}` : ''}</small>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'packages' ? <CapabilityPackagesPanel /> : null}

      {tab === 'installed' ? (
        <SkillsSplitLayout
          listLabel="Installed skills"
          detailLabel="Skill detail"
          splitPercent={splitListPercent}
          dragging={splitDragging}
          onSplitPointerDown={onSplitPointerDown}
          onSplitKeyAdjust={onSplitKeyAdjust}
          list={(
            <>
              <div className="filters" style={{ marginBottom: 8 }}>
                <input
                  type="search"
                  placeholder="Search installed skills"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              {filtered.length === 0 ? (
                <>
                  <p className="page-sub">No skills yet. Discover packages or create one.</p>
                  <CapabilityIllustration surface="skill_usage" />
                </>
              ) : null}
              <ul className="skills-bank-rows">
                {filtered.map((skill) => (
                  <li key={skill.id} className="skills-bank-row-wrap">
                    <button
                      type="button"
                      className={`skills-bank-row${selectedId === skill.id ? ' is-selected' : ''}`}
                      onClick={() => void loadDetail(skill.id)}
                    >
                      <span className="skills-bank-row-main">
                        <span className="skills-bank-row-title">
                          <Sparkles className="skills-bank-row-icon" size={14} strokeWidth={1.75} aria-hidden />
                          <strong>{skill.title ?? skill.id}</strong>
                        </span>
                        <small>{skill.status}{skill.currentVersion ? ` · v${skill.currentVersion}` : ''} · {skill.assignmentCount} assigned</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="kf-icon-btn skills-bank-row-wiki"
                      title="Open skill wiki documentation"
                      aria-label={`Open wiki docs for ${skill.title ?? skill.id}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        navigate(skillWikiHref(skill.id));
                      }}
                    >
                      <BookOpen size={14} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          detail={creating ? (
            <form
              className="skills-bank-editor"
              onSubmit={(event) => {
                event.preventDefault();
                void (async () => {
                  setBusy(true);
                  try {
                    const result = await window.mmg.skills.create({ id: newId.trim(), markdown: newMarkdown });
                    if (!result.ok) {
                      flashStatus(result.message, 'warning');
                      return;
                    }
                    flashStatus('Skill created.', 'success');
                    setCreating(false);
                    await load();
                    await loadDetail(newId.trim());
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              <header className="skills-bank-detail-head">
                <div>
                  <h2>New skill</h2>
                  <p className="page-sub">Create a package in the open library Skills Bank.</p>
                </div>
              </header>
              <div className="skills-bank-detail-body">
                <label className="form-field">
                  <span>Skill id</span>
                  <input value={newId} onChange={(event) => setNewId(event.target.value)} placeholder="research-paper-review" required />
                </label>
                <label className="form-field">
                  <span>SKILL.md</span>
                  <textarea value={newMarkdown} onChange={(event) => setNewMarkdown(event.target.value)} rows={18} />
                </label>
                <div className="toolbar">
                  <button className="btn primary" type="submit" disabled={busy || !newId.trim()}>Create</button>
                  <button className="btn" type="button" onClick={() => setCreating(false)}>Cancel</button>
                </div>
              </div>
            </form>
          ) : selected ? (
            <form
              className="skills-bank-editor"
              onSubmit={(event) => {
                event.preventDefault();
                void (async () => {
                  setBusy(true);
                  try {
                    const result = await window.mmg.skills.saveMarkdown({ skillId: selected.id, markdown });
                    if (!result.ok) {
                      flashStatus(result.message, 'warning');
                      return;
                    }
                    flashStatus('Skill saved.', 'success');
                    await load();
                    await loadDetail(selected.id);
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              <header className="skills-bank-detail-head">
                <div>
                  <h2>{selected.title ?? selected.id}</h2>
                  <p className="page-sub">
                    {selected.description || 'No description.'}
                    {selected.origin?.kind ? ` · origin ${selected.origin.kind}${selected.origin.label ? ` (${selected.origin.label})` : ''}` : ''}
                    {selected.hasScripts ? ' · contains scripts (not executed on install)' : ''}
                  </p>
                </div>
                <div className="skills-bank-detail-actions">
                  <button
                    type="button"
                    className="kf-icon-btn"
                    title="Open skill wiki documentation"
                    aria-label="Open skill wiki documentation"
                    disabled={busy}
                    onClick={() => {
                      navigate(skillWikiHref(selected.id));
                    }}
                  >
                    <BookOpen size={15} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy || selected.status === 'retired'}
                    onClick={() => {
                      if (!window.confirm(`Retire “${selected.title ?? selected.id}”? Assignments stay for diagnostics; resolve will skip it.`)) return;
                      void (async () => {
                        const result = await window.mmg.skills.retire(selected.id);
                        if (!result.ok) {
                          flashStatus(result.message, 'warning');
                          return;
                        }
                        flashStatus('Skill retired.', 'success');
                        await load();
                        await loadDetail(selected.id);
                      })();
                    }}
                  >
                    Retire
                  </button>
                </div>
              </header>
              <div className="skills-bank-detail-body">
                <label className="form-field">
                  <span>SKILL.md</span>
                  <textarea value={markdown} onChange={(event) => setMarkdown(event.target.value)} rows={16} />
                </label>
                {resources.length ? (
                  <p className="page-sub">Resources: {resources.join(', ')}</p>
                ) : null}
                {assignments.length ? (
                  <p className="page-sub">
                    Assigned to: {assignments.map((item) => `${item.target}:${item.targetId}@${item.version}`).join(', ')}
                  </p>
                ) : (
                  <p className="page-sub">Not assigned yet. Use Workforce employee/position Skills to assign by reference.</p>
                )}
                <div className="toolbar">
                  <button className="btn primary" type="submit" disabled={busy}>Save</button>
                  <button
                    className="btn"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      void (async () => {
                        setBusy(true);
                        try {
                          const result = await window.mmg.skills.saveMarkdown({ skillId: selected.id, markdown, bumpVersion: true });
                          if (!result.ok) {
                            flashStatus(result.message, 'warning');
                            return;
                          }
                          flashStatus('New version saved.', 'success');
                          await load();
                          await loadDetail(selected.id);
                        } finally {
                          setBusy(false);
                        }
                      })();
                    }}
                  >
                    Save as new version
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="workforce-empty">
              <h2>Select a skill</h2>
              <p>Browse the bank, create a skill, or open Discover to install from community catalogs.</p>
            </div>
          )}
        />
      ) : null}
    </div>
  );
}
