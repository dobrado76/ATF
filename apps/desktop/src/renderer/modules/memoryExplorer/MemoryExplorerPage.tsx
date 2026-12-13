import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  BookOpen,
  BotOff,
  Briefcase,
  Clock,
  Code2,
  Crosshair,
  ExternalLink,
  GitFork,
  History,
  LayoutGrid,
  RotateCcw,
  Search,
  Table2,
  Users,
  Waypoints,
} from 'lucide-react';
import type { MemoryExplorerLens, MemoryExplorerMode } from '../../../shared/contracts';
import { DEFAULT_MEMORY_EXPLORER_VIEW, useModuleMemory, usePersistedView } from '../../hooks/usePersistedView';
import { GRAPH_LAYOUTS, MemoryForceGraph, type GraphLayoutId } from './MemoryForceGraph';
import { MemoryInspector } from './MemoryInspector';
import {
  formatShortDate,
  memoryKindColor,
  memoryKindLabel,
  memoryStoreLabel,
  sourceRouteForNode,
  type MemoryBookmarkDto,
  type MemoryExplorerQueryResultDto,
  type MemoryGapDto,
  type MemoryInspectResultDto,
  type MemoryNodeDto,
} from './memoryExplorerHelpers';

type SortKey = 'connections' | 'title' | 'kind' | 'updated';

type LensDef = {
  id: MemoryExplorerLens;
  label: string;
  title: string;
  icon: typeof Briefcase;
};

const LENSES: LensDef[] = [
  { id: 'business', label: 'My Business & IPs', title: 'IPs, Assets, Projects, Tasks, Articles, SOE, Campaigns, Wiki & Business Glossary (excludes shared engineering reference)', icon: Briefcase },
  { id: 'wiki', label: 'Wiki & Lore', title: 'Wiki vault notes, wikilinks, Context Seeds, and linked IPs', icon: BookOpen },
  { id: 'workforce', label: 'Workforce Memory', title: 'Decisions, Assumptions, Research, Operational Memory, and Employees', icon: Users },
  { id: 'gaps', label: 'Gaps & Orphans', title: 'Actionable gaps: unlinked IPs, broken wikilinks, orphan notes, open decisions, stale assumptions', icon: AlertTriangle },
  { id: 'engineering', label: 'Engineering Ref', title: 'Shared software engineering reference packs and coding guidelines', icon: Code2 },
];

type ModeDef = {
  id: MemoryExplorerMode;
  label: string;
  title: string;
  icon: typeof Table2;
};

const VIEW_MODES: ModeDef[] = [
  { id: 'table', label: 'Table', title: 'Table view (scannable, sortable list)', icon: Table2 },
  { id: 'cards', label: 'Cards', title: 'Cards view', icon: LayoutGrid },
  { id: 'graph', label: 'Graph', title: 'Interactive force-directed graph', icon: Waypoints },
  { id: 'timeline', label: 'Timeline', title: 'Chronological timeline', icon: Clock },
  { id: 'impact', label: 'Impact', title: 'Downstream impact analysis', icon: GitFork },
  { id: 'contradictions', label: 'Contradictions', title: 'Contradicting claims & assumptions', icon: AlertOctagon },
  { id: 'archaeology', label: 'Archaeology', title: 'Decision archaeology', icon: History },
];

const GAP_CATEGORY_LABELS: Record<MemoryGapDto['category'], { title: string; subtitle: string }> = {
  orphan_ip: { title: 'IPs without Wiki or Context coverage', subtitle: 'Add a Wiki note or Context Seed so employees know the IP’s rules and lore.' },
  broken_wikilink: { title: 'Unresolved [[wikilinks]]', subtitle: 'Wiki pages referencing a note title that does not exist yet.' },
  orphan_wiki: { title: 'Unlinked Wiki notes', subtitle: 'Notes with zero incoming or outgoing links.' },
  unlinked_asset: { title: 'Assets without active tasks or campaigns', subtitle: 'Assets that have no open tasks or promotions attached.' },
  open_decision: { title: 'Open decisions awaiting outcome', subtitle: 'Proposed or active decisions in the Decision Journal with no recorded outcome.' },
  stale_assumption: { title: 'Unverified or fragile assumptions', subtitle: 'Assumptions that need validation or updated evidence.' },
};

export function MemoryExplorerPage() {
  const navigate = useNavigate();
  const [view, setView] = usePersistedView('memoryExplorerView', DEFAULT_MEMORY_EXPLORER_VIEW);
  const lens: MemoryExplorerLens = view.lens ?? 'business';
  const mode: MemoryExplorerMode = view.viewMode ?? 'table';
  const sortBy: SortKey = view.sortBy ?? 'connections';
  const sortDir: 'asc' | 'desc' = view.sortDir ?? 'desc';
  const kindFilter = view.kindFilter ?? 'all';
  const graphLayout: GraphLayoutId = GRAPH_LAYOUTS.some((l) => l.id === view.graphLayout)
    ? (view.graphLayout as GraphLayoutId)
    : 'yifan_hu';

  const [queryText, setQueryText] = useState('');
  const [asOf, setAsOf] = useState('');
  const [focusNodeId, setFocusNodeId] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [data, setData] = useState<MemoryExplorerQueryResultDto | null>(null);
  const [memorySelection, updateMemorySelection] = useModuleMemory<{ selectedId: string | null }>(
    'memoryExplorer.selection',
    { selectedId: null },
  );
  const selectedId = memorySelection.selectedId;
  const setSelectedId = useCallback(
    (next: string | null) => updateMemorySelection({ selectedId: next }),
    [updateMemorySelection],
  );
  const [hideHumanOnly, setHideHumanOnly] = useState(false);
  const [inspect, setInspect] = useState<MemoryInspectResultDto | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [impact, setImpact] = useState<{
    focusId: string;
    direct: MemoryNodeDto[];
    transitive: MemoryNodeDto[];
    explanation: string[];
  } | null>(null);
  const [contradictions, setContradictions] = useState<
    Array<{ id: string; kind: string; title: string; detail: string; nodeIds: string[]; status: string }>
  >([]);
  const [contradictionsLoaded, setContradictionsLoaded] = useState(false);
  const [archaeology, setArchaeology] = useState<{
    decisionId: string;
    problem: string;
    recommendation: string;
    outcome?: string;
    evidence: string[];
    linkedAssumptions: MemoryNodeDto[];
    resultingSubjects: MemoryNodeDto[];
    explanation: string[];
  } | null>(null);
  const [bookmarks, setBookmarks] = useState<MemoryBookmarkDto[]>([]);

  const flash = useCallback((msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const refresh = useCallback(
    async (opts?: { q?: string; focus?: string; clearFocus?: boolean; asOfVal?: string; lensOverride?: MemoryExplorerLens }) => {
      setLoading(true);
      setError(null);
      try {
        const q = opts?.q ?? queryText;
        const focus = opts?.clearFocus ? undefined : (opts?.focus ?? focusNodeId);
        const asOfVal = opts?.asOfVal ?? asOf;
        const activeLens = opts?.lensOverride ?? lens;
        const res = (await window.mmg.memoryExplorer.query({
          query: q.trim() || undefined,
          lens: activeLens,
          focusNodeId: focus,
          asOf: asOfVal.trim() || undefined,
          limit: activeLens === 'engineering' ? 600 : 500,
        })) as MemoryExplorerQueryResultDto;
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load Memory Explorer');
      } finally {
        setLoading(false);
      }
    },
    [queryText, focusNodeId, asOf, lens],
  );

  const loadBookmarks = useCallback(async () => {
    try {
      const res = (await window.mmg.memoryExplorer.listViews()) as {
        ok?: boolean;
        views?: Array<{
          id: string;
          title: string;
          mode: MemoryExplorerMode;
          lens?: MemoryExplorerLens;
          query?: string;
          focusNodeId?: string;
          asOf?: string;
          updatedAt?: string;
        }>;
      };
      const views = Array.isArray(res?.views) ? res.views : [];
      setBookmarks(
        views.map((v) => ({
          id: v.id,
          name: v.title,
          mode: v.mode,
          lens: v.lens,
          query: v.query,
          focusNodeId: v.focusNodeId,
          asOf: v.asOf,
          savedAt: v.updatedAt ?? '',
        })),
      );
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void refresh({ lensOverride: lens });
  }, [lens]);

  useEffect(() => {
    void loadBookmarks();
  }, [loadBookmarks]);

  useEffect(() => {
    if (mode === 'contradictions' && !contradictionsLoaded) {
      window.mmg.memoryExplorer
        .contradictions()
        .then((res) => {
          const typed = res as {
            contradictions?: Array<{ id: string; kind: string; title: string; detail: string; nodeIds: string[]; status: string }>;
          };
          setContradictions(Array.isArray(typed?.contradictions) ? typed.contradictions : []);
          setContradictionsLoaded(true);
        })
        .catch(() => setContradictionsLoaded(true));
    }
  }, [mode, contradictionsLoaded]);

  useEffect(() => {
    if (!selectedId) {
      setInspect(null);
      return;
    }
    if (selectedId.startsWith('__type_hub__:')) {
      const hubKind = selectedId.slice('__type_hub__:'.length);
      const baseNodes = data?.graph.nodes ?? [];
      const byRelevance = hideHumanOnly ? baseNodes.filter((n) => n.meta?.agentRelevance !== 'ignore') : baseNodes;
      const scopedNodes = kindFilter === 'all' ? byRelevance : byRelevance.filter((n) => n.kind === kindFilter);
      const scopedIds = new Set(scopedNodes.map((n) => n.id));
      const connected = new Set<string>();
      for (const e of data?.graph.edges ?? []) {
        if (scopedIds.has(e.fromId) && scopedIds.has(e.toId)) {
          connected.add(e.fromId);
          connected.add(e.toId);
        }
      }
      const members = scopedNodes.filter((n) => n.kind === hubKind && !connected.has(n.id));
      const label = memoryKindLabel(hubKind);
      setInspectLoading(false);
      setInspect({
        node: {
          id: selectedId,
          kind: hubKind,
          title: `${label} (${members.length})`,
          summary: `${members.length} unlinked ${label.toLowerCase()} item${members.length === 1 ? '' : 's'} grouped by type in the graph. Click any item below to inspect it.`,
          status: 'type hub',
          authorityStore: 'memory_graph',
          sourceRecordId: hubKind,
        },
        neighbours: members,
        edges: members.map((m) => ({
          id: `__type_hub_edge__:${hubKind}:${m.id}`,
          fromId: selectedId,
          toId: m.id,
          relation: 'type_group',
          provenance: 'inferred',
          label: 'unlinked item',
        })),
      });
      return;
    }
    let cancelled = false;
    setInspectLoading(true);
    window.mmg.memoryExplorer
      .inspect(selectedId)
      .then((res) => {
        if (!cancelled) setInspect((res as MemoryInspectResultDto | null) ?? null);
      })
      .catch(() => {
        if (!cancelled) setInspect(null);
      })
      .finally(() => {
        if (!cancelled) setInspectLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, data, hideHumanOnly, kindFilter]);

  // Degree count per node in the current lens graph
  const degreeById = useMemo(() => {
    const counts = new Map<string, number>();
    if (!data) return counts;
    for (const e of data.graph.edges) {
      counts.set(e.fromId, (counts.get(e.fromId) ?? 0) + 1);
      counts.set(e.toId, (counts.get(e.toId) ?? 0) + 1);
    }
    return counts;
  }, [data]);

  // Kinds present in the current query result (for pill filters)
  const kindCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const n of data?.graph.nodes ?? []) {
      map.set(n.kind, (map.get(n.kind) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);

  const humanOnlyCount = useMemo(() => {
    return (data?.graph.nodes ?? []).filter((n) => n.meta?.agentRelevance === 'ignore').length;
  }, [data]);

  // Filtered + sorted rows for Table / Cards views
  const visibleNodes = useMemo(() => {
    const base = data?.graph.nodes ?? [];
    const byRelevance = hideHumanOnly ? base.filter((n) => n.meta?.agentRelevance !== 'ignore') : base;
    const filtered = kindFilter === 'all' ? byRelevance : byRelevance.filter((n) => n.kind === kindFilter);
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortBy === 'connections') {
        const diff = (degreeById.get(a.id) ?? 0) - (degreeById.get(b.id) ?? 0);
        if (diff !== 0) return diff * dir;
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title) * dir;
      }
      if (sortBy === 'kind') {
        const diff = memoryKindLabel(a.kind).localeCompare(memoryKindLabel(b.kind));
        if (diff !== 0) return diff * dir;
        return a.title.localeCompare(b.title);
      }
      const at = a.updatedAt ?? a.createdAt ?? '';
      const bt = b.updatedAt ?? b.createdAt ?? '';
      return at.localeCompare(bt) * dir;
    });
  }, [data, hideHumanOnly, kindFilter, sortBy, sortDir, degreeById]);

  // Auto-select first visible item if current selection isn't in the dataset
  useEffect(() => {
    if (lens === 'gaps') return;
    if (visibleNodes.length === 0) return;
    if (selectedId && visibleNodes.some((n) => n.id === selectedId)) return;
    // Keep existing selection if user clicked a neighbour outside filter
    if (!selectedId) {
      setSelectedId(visibleNodes[0].id);
    }
  }, [visibleNodes, selectedId, lens]);

  const groupedGaps = useMemo(() => {
    const gaps = data?.gaps ?? [];
    const q = queryText.trim().toLowerCase();
    const filtered = q
      ? gaps.filter((g) => `${g.title} ${g.detail} ${g.suggestedAction}`.toLowerCase().includes(q))
      : gaps;
    const byCat = new Map<MemoryGapDto['category'], MemoryGapDto[]>();
    for (const g of filtered) {
      const list = byCat.get(g.category) ?? [];
      list.push(g);
      byCat.set(g.category, list);
    }
    return [...byCat.entries()];
  }, [data, queryText]);

  const timelineEntries = useMemo(() => {
    const nodes = data?.graph?.nodes ?? [];
    return nodes
      .map((node) => ({ node, at: node.updatedAt ?? node.createdAt ?? '' }))
      .filter((entry) => Boolean(entry.at))
      .sort((a, b) => b.at.localeCompare(a.at));
  }, [data]);

  const handleSelectLens = (nextLens: MemoryExplorerLens) => {
    setFocusNodeId(undefined);
    setView({ lens: nextLens, kindFilter: 'all' });
  };

  const handleSelectMode = async (nextMode: MemoryExplorerMode) => {
    setView({ viewMode: nextMode });
    try {
      if (nextMode === 'contradictions') {
        const res = (await window.mmg.memoryExplorer.contradictions()) as {
          ok?: boolean;
          contradictions?: Array<{ id: string; kind: string; title: string; detail: string; nodeIds: string[]; status: string }>;
        };
        setContradictions(Array.isArray(res?.contradictions) ? res.contradictions : []);
        setContradictionsLoaded(true);
      } else if (nextMode === 'impact' && selectedId) {
        const res = (await window.mmg.memoryExplorer.impact(selectedId)) as {
          ok?: boolean;
          focusId?: string;
          direct?: MemoryNodeDto[];
          transitive?: MemoryNodeDto[];
          explanation?: string[];
        };
        if (res?.ok) {
          setImpact({
            focusId: res.focusId ?? selectedId,
            direct: Array.isArray(res.direct) ? res.direct : [],
            transitive: Array.isArray(res.transitive) ? res.transitive : [],
            explanation: Array.isArray(res.explanation) ? res.explanation : [],
          });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load view');
    }
  };

  const toggleSort = (col: SortKey) => {
    if (sortBy === col) {
      setView({ sortDir: sortDir === 'asc' ? 'desc' : 'asc' });
    } else {
      setView({ sortBy: col, sortDir: col === 'title' || col === 'kind' ? 'asc' : 'desc' });
    }
  };

  const runImpact = async (nodeId: string) => {
    setSelectedId(nodeId);
    setView({ viewMode: 'impact' });
    try {
      const res = (await window.mmg.memoryExplorer.impact(nodeId)) as {
        ok?: boolean;
        focusId?: string;
        direct?: MemoryNodeDto[];
        transitive?: MemoryNodeDto[];
        explanation?: string[];
      };
      if (res?.ok) {
        setImpact({
          focusId: res.focusId ?? nodeId,
          direct: Array.isArray(res.direct) ? res.direct : [],
          transitive: Array.isArray(res.transitive) ? res.transitive : [],
          explanation: Array.isArray(res.explanation) ? res.explanation : [],
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impact analysis failed');
    }
  };

  const runArchaeology = async (decisionSourceId: string) => {
    setView({ viewMode: 'archaeology' });
    try {
      const res = (await window.mmg.memoryExplorer.archaeology(decisionSourceId)) as {
        ok?: boolean;
        archaeology?: {
          decisionId: string;
          problem: string;
          recommendation: string;
          outcome?: string;
          evidence?: string[];
          linkedAssumptions?: MemoryNodeDto[];
          resultingSubjects?: MemoryNodeDto[];
          explanation?: string[];
        };
      };
      if (res?.ok && res.archaeology) {
        setArchaeology({
          decisionId: res.archaeology.decisionId,
          problem: res.archaeology.problem,
          recommendation: res.archaeology.recommendation,
          outcome: res.archaeology.outcome,
          evidence: Array.isArray(res.archaeology.evidence) ? res.archaeology.evidence : [],
          linkedAssumptions: Array.isArray(res.archaeology.linkedAssumptions) ? res.archaeology.linkedAssumptions : [],
          resultingSubjects: Array.isArray(res.archaeology.resultingSubjects) ? res.archaeology.resultingSubjects : [],
          explanation: Array.isArray(res.archaeology.explanation) ? res.archaeology.explanation : [],
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Decision archaeology failed');
    }
  };

  const focusInGraph = async (nodeId: string) => {
    setSelectedId(nodeId);
    setFocusNodeId(nodeId);
    if (lens === 'gaps') {
      setView({ lens: 'business', viewMode: 'graph' });
      await refresh({ focus: nodeId, lensOverride: 'business' });
    } else {
      setView({ viewMode: 'graph' });
      await refresh({ focus: nodeId });
    }
  };

  const resetView = async () => {
    setQueryText('');
    setAsOf('');
    setFocusNodeId(undefined);
    setView({ kindFilter: 'all' });
    await refresh({ q: '', clearFocus: true, asOfVal: '' });
  };

  const saveBookmark = async () => {
    const activeLensLabel = LENSES.find((l) => l.id === lens)?.label ?? lens;
    const title = queryText.trim()
      ? `${activeLensLabel}: ${queryText.trim()}`
      : focusNodeId && inspect?.node
        ? `Focus: ${inspect.node.title}`
        : `${activeLensLabel} (${mode})`;
    await window.mmg.memoryExplorer.saveView({
      title,
      mode,
      lens,
      query: queryText.trim() || undefined,
      focusNodeId,
      asOf: asOf || undefined,
    });
    await loadBookmarks();
    flash(`Saved bookmark "${title}".`);
  };

  const deleteBookmark = async (id: string) => {
    await window.mmg.memoryExplorer.deleteView(id);
    await loadBookmarks();
  };

  const applyBookmark = async (bm: MemoryBookmarkDto) => {
    setQueryText(bm.query ?? '');
    setAsOf(bm.asOf ?? '');
    setFocusNodeId(bm.focusNodeId);
    const nextLens = bm.lens ?? lens;
    setView({ viewMode: bm.mode, lens: nextLens });
    await refresh({ q: bm.query ?? '', focus: bm.focusNodeId, asOfVal: bm.asOf ?? '', lensOverride: nextLens });
  };

  const focusedNodeTitle = useMemo(() => {
    if (!focusNodeId || !data) return undefined;
    return data.graph.nodes.find((n) => n.id === focusNodeId)?.title ?? focusNodeId;
  }, [focusNodeId, data]);

  const filteredGraphNodes = useMemo(() => {
    if (!data) return [];
    const byRelevance = hideHumanOnly ? data.graph.nodes.filter((n) => n.meta?.agentRelevance !== 'ignore') : data.graph.nodes;
    if (kindFilter === 'all') return byRelevance;
    return byRelevance.filter((n) => n.kind === kindFilter);
  }, [data, hideHumanOnly, kindFilter]);

  const filteredGraphEdges = useMemo(() => {
    if (!data) return [];
    if (kindFilter === 'all' && !hideHumanOnly) return data.graph.edges;
    const ids = new Set(filteredGraphNodes.map((n) => n.id));
    return data.graph.edges.filter((e) => ids.has(e.fromId) && ids.has(e.toId));
  }, [data, hideHumanOnly, kindFilter, filteredGraphNodes]);

  const renderSortIcon = (col: SortKey) => {
    if (sortBy !== col) return null;
    return sortDir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />;
  };

  const nodeById = useMemo(() => new Map((data?.graph.nodes ?? []).map((n) => [n.id, n])), [data]);

  return (
    <section className="page memory-explorer-page">
      {/* Row 1: Lenses (left) · Search & actions (centered) · View switcher (right) */}
      <div className="memory-top-bar">
        <div className="kf-subnav" role="tablist" aria-label="Memory Explorer lenses">
          {LENSES.map((item) => {
            const Icon = item.icon;
            const count = data?.lensCounts?.[item.id];
            const active = lens === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`folio-mode-tab${active ? ' is-active' : ''}`}
                title={item.title}
                onClick={() => handleSelectLens(item.id)}
              >
                <Icon size={14} />
                <span>{item.label}</span>
                {typeof count === 'number' && (
                  <span className={`memory-lens-count${item.id === 'gaps' && count > 0 ? ' is-warn' : ''}`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <form
          className="memory-search-bar"
          onSubmit={(e) => {
            e.preventDefault();
            void refresh();
          }}
        >
          <div className="memory-search-wrap">
            <Search size={14} className="memory-search-icon" aria-hidden="true" />
            <input
              type="text"
              className="kf-input memory-search-input"
              placeholder={
                lens === 'gaps'
                  ? 'Filter gaps by IP, wiki link, or decision…'
                  : 'Search IPs, assets, wiki notes, decisions, concepts…'
              }
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
            />
          </div>
          {lens !== 'gaps' && (
            <input
              type="date"
              className="kf-input memory-date-input"
              value={asOf}
              onChange={(e) => setAsOf(e.target.value)}
              title="Show knowledge as of this date"
              aria-label="As of date"
            />
          )}
          <button
            type="submit"
            className="kf-icon-btn is-accent"
            disabled={loading}
            title="Search"
            aria-label="Search"
          >
            <Search size={14} />
          </button>
          {(queryText || asOf || focusNodeId || kindFilter !== 'all') && (
            <button
              type="button"
              className="kf-icon-btn"
              onClick={() => void resetView()}
              title="Reset search, filters, and focus"
              aria-label="Reset search, filters, and focus"
            >
              <RotateCcw size={14} />
            </button>
          )}
          <button
            type="button"
            className="kf-icon-btn"
            onClick={() => void saveBookmark()}
            title="Bookmark current view"
            aria-label="Bookmark current view"
          >
            <BookmarkPlus size={14} />
          </button>
        </form>

        {/* View switcher (compact icon+tooltip buttons, persisted in ui-state.json) */}
        {lens !== 'gaps' && (
          <div className="memory-mode-switcher" role="group" aria-label="View mode">
            {VIEW_MODES.map((m) => {
              const Icon = m.icon;
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`kf-icon-btn${active ? ' is-accent' : ''}`}
                  title={m.title}
                  aria-label={m.title}
                  aria-pressed={active}
                  onClick={() => void handleSelectMode(m.id)}
                >
                  <Icon size={14} />
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Row 2: Category filter pills (left) · Item/link count & focus badge (right) */}
      {lens !== 'gaps' && (
        <div className="memory-category-bar">
          {kindCounts.length > 1 && (mode === 'table' || mode === 'cards' || mode === 'graph') ? (
            <div className="memory-kind-pills" role="group" aria-label="Filter by item type">
              <button
                type="button"
                className={`memory-kind-pill${kindFilter === 'all' ? ' is-active' : ''}`}
                onClick={() => setView({ kindFilter: 'all' })}
              >
                <span>All</span>
                <span className="memory-pill-count">{data?.graph.nodes.length ?? 0}</span>
              </button>
              {kindCounts.map(([kind, count]) => (
                <button
                  key={kind}
                  type="button"
                  className={`memory-kind-pill${kindFilter === kind ? ' is-active' : ''}`}
                  onClick={() => setView({ kindFilter: kindFilter === kind ? 'all' : kind })}
                >
                  <span className="memory-kind-dot" style={{ backgroundColor: memoryKindColor(kind) }} aria-hidden="true" />
                  <span>{memoryKindLabel(kind)}</span>
                  <span className="memory-pill-count">{count}</span>
                </button>
              ))}
            </div>
          ) : (
            <div />
          )}

          {data && (
            <div className="memory-toolbar-summary">
              {humanOnlyCount > 0 && (
                <button
                  type="button"
                  className={`kf-icon-btn${hideHumanOnly ? ' is-warn' : ''}`}
                  title={hideHumanOnly
                    ? `Hiding ${humanOnlyCount} human-only wiki note${humanOnlyCount === 1 ? '' : 's'} — click to show`
                    : `Hide ${humanOnlyCount} human-only wiki note${humanOnlyCount === 1 ? '' : 's'} (ignored by workforce)`}
                  aria-label={hideHumanOnly ? 'Show human-only notes' : 'Hide human-only notes'}
                  aria-pressed={hideHumanOnly}
                  onClick={() => setHideHumanOnly((v) => !v)}
                >
                  <BotOff size={13} />
                </button>
              )}
              <span>
                <strong>{visibleNodes.length}</strong> {visibleNodes.length === 1 ? 'item' : 'items'}
              </span>
              <span>·</span>
              <span>{filteredGraphEdges.length} links</span>
              {focusNodeId && (
                <>
                  <span>·</span>
                  <button
                    type="button"
                    className="memory-focus-clear"
                    onClick={() => {
                      setFocusNodeId(undefined);
                      void refresh({ clearFocus: true });
                    }}
                    title="Clear focus and show full lens"
                  >
                    Focused: {focusedNodeTitle} ×
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {error && <div className="memory-banner memory-banner--error">{error}</div>}
      {statusMessage && <div className="memory-banner memory-banner--ok">{statusMessage}</div>}

      {/* Main split workspace: left canvas/list + right rich Inspector */}
      <div className="memory-workspace">
        <div className="memory-main-pane">
          {lens === 'gaps' ? (
            <div className="memory-gaps-view">
              {groupedGaps.length === 0 ? (
                <div className="memory-empty-state">
                  <p>No gaps detected in your library right now.</p>
                  <p className="muted">All IPs, Assets, Wiki links, Decisions, and Assumptions look connected and healthy.</p>
                </div>
              ) : (
                groupedGaps.map(([category, items]) => {
                  const meta = GAP_CATEGORY_LABELS[category];
                  return (
                    <section key={category} className="memory-gap-section">
                      <header className="memory-gap-section-head">
                        <div>
                          <h3>{meta.title}</h3>
                          <p className="muted">{meta.subtitle}</p>
                        </div>
                        <span className="kf-badge">{items.length}</span>
                      </header>
                      <div className="memory-gap-list">
                        {items.map((gap) => {
                          const targetNode = gap.nodeId ? nodeById.get(gap.nodeId) : undefined;
                          const route = gap.actionRoute
                            ? { route: gap.actionRoute, label: gap.suggestedAction }
                            : targetNode
                              ? sourceRouteForNode(targetNode)
                              : null;
                          const isSelected = Boolean(gap.nodeId && selectedId === gap.nodeId);
                          return (
                            <div
                              key={gap.id}
                              className={`memory-gap-row${isSelected ? ' is-selected' : ''}`}
                              onClick={() => {
                                if (gap.nodeId) setSelectedId(gap.nodeId);
                              }}
                            >
                              <span
                                className={`memory-gap-sev memory-gap-sev--${gap.severity}`}
                                title={`${gap.severity} priority`}
                                aria-hidden="true"
                              />
                              <div className="memory-gap-body">
                                <div className="memory-gap-title">{gap.title}</div>
                                <div className="memory-gap-detail muted">{gap.detail}</div>
                              </div>
                              <div className="memory-row-actions" onClick={(e) => e.stopPropagation()}>
                                {(gap.category === 'orphan_ip' || gap.category === 'broken_wikilink') && (
                                  <button
                                    type="button"
                                    className="kf-icon-btn is-accent"
                                    title="Open Wiki to create or fix note"
                                    aria-label="Open Wiki to create or fix note"
                                    onClick={() => navigate('/wiki?tab=vault')}
                                  >
                                    <BookOpen size={13} />
                                  </button>
                                )}
                                {route && (
                                  <button
                                    type="button"
                                    className="kf-icon-btn"
                                    title={route.label}
                                    aria-label={route.label}
                                    onClick={() => navigate(route.route)}
                                  >
                                    <ExternalLink size={13} />
                                  </button>
                                )}
                                {gap.nodeId && (
                                  <button
                                    type="button"
                                    className="kf-icon-btn"
                                    title="Focus in Graph"
                                    aria-label="Focus in Graph"
                                    onClick={() => void focusInGraph(gap.nodeId!)}
                                  >
                                    <Crosshair size={13} />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })
              )}
            </div>
          ) : mode === 'table' ? (
            <div className="memory-table-wrap">
              {visibleNodes.length === 0 ? (
                <div className="memory-empty-state">
                  <p>{loading ? 'Loading memory…' : 'No matching items in this lens.'}</p>
                  {lens === 'business' && !queryText && (
                    <p className="muted">
                      Add IPs, Assets, Wiki notes, or switch to the Engineering Ref lens to browse shared technical guides.
                    </p>
                  )}
                </div>
              ) : (
                <table className="memory-table">
                  <thead>
                    <tr>
                      <th>
                        <button type="button" className="memory-sort-btn" onClick={() => toggleSort('title')}>
                          Item {renderSortIcon('title')}
                        </button>
                      </th>
                      <th className="memory-col-kind">
                        <button type="button" className="memory-sort-btn" onClick={() => toggleSort('kind')}>
                          Type {renderSortIcon('kind')}
                        </button>
                      </th>
                      <th className="memory-col-store">Source</th>
                      <th className="memory-col-links">
                        <button type="button" className="memory-sort-btn" onClick={() => toggleSort('connections')}>
                          Links {renderSortIcon('connections')}
                        </button>
                      </th>
                      <th className="memory-col-date">
                        <button type="button" className="memory-sort-btn" onClick={() => toggleSort('updated')}>
                          Updated {renderSortIcon('updated')}
                        </button>
                      </th>
                      <th className="memory-col-actions" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {visibleNodes.map((node) => {
                      const active = selectedId === node.id;
                      const deg = degreeById.get(node.id) ?? 0;
                      const route = sourceRouteForNode(node);
                      return (
                        <tr
                          key={node.id}
                          className={active ? 'is-selected' : ''}
                          onClick={() => setSelectedId(node.id)}
                          onDoubleClick={() => {
                            if (route) navigate(route.route);
                          }}
                        >
                          <td>
                            <div className="memory-cell-title">
                              <span
                                className="memory-kind-dot"
                                style={{ backgroundColor: memoryKindColor(node.kind) }}
                                aria-hidden="true"
                              />
                              <span className="memory-item-name">{node.title}</span>
                              {node.status && <span className="memory-status-pill">{node.status}</span>}
                            </div>
                            {node.summary && <div className="memory-cell-summary">{node.summary}</div>}
                          </td>
                          <td className="memory-col-kind">
                            <span className="kf-badge">{memoryKindLabel(node.kind)}</span>
                          </td>
                          <td className="memory-col-store muted">{memoryStoreLabel(node.authorityStore)}</td>
                          <td className="memory-col-links">
                            <span className={`memory-link-count${deg === 0 ? ' is-zero' : ''}`}>{deg}</span>
                          </td>
                          <td className="memory-col-date muted">{formatShortDate(node.updatedAt ?? node.createdAt)}</td>
                          <td className="memory-col-actions" onClick={(e) => e.stopPropagation()}>
                            <div className="memory-row-actions">
                              {route && (
                                <button
                                  type="button"
                                  className="kf-icon-btn"
                                  title={route.label}
                                  aria-label={route.label}
                                  onClick={() => navigate(route.route)}
                                >
                                  <ExternalLink size={13} />
                                </button>
                              )}
                              <button
                                type="button"
                                className="kf-icon-btn"
                                title="Focus in Graph"
                                aria-label="Focus in Graph"
                                onClick={() => void focusInGraph(node.id)}
                              >
                                <Crosshair size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          ) : mode === 'cards' ? (
            <div className="memory-cards-wrap">
              {visibleNodes.length === 0 ? (
                <div className="memory-empty-state">
                  <p>{loading ? 'Loading memory…' : 'No matching items in this lens.'}</p>
                </div>
              ) : (
                <div className="memory-cards-grid">
                  {visibleNodes.map((node) => {
                    const active = selectedId === node.id;
                    const deg = degreeById.get(node.id) ?? 0;
                    const route = sourceRouteForNode(node);
                    return (
                      <article
                        key={node.id}
                        className={`kf-card memory-card${active ? ' is-selected' : ''}`}
                        onClick={() => setSelectedId(node.id)}
                      >
                        <div className="memory-card-head">
                          <span
                            className="memory-kind-dot"
                            style={{ backgroundColor: memoryKindColor(node.kind) }}
                            aria-hidden="true"
                          />
                          <span className="kf-badge">{memoryKindLabel(node.kind)}</span>
                          {node.status && <span className="memory-status-pill">{node.status}</span>}
                          <span className="memory-card-date muted">{formatShortDate(node.updatedAt ?? node.createdAt)}</span>
                        </div>
                        <h3 className="memory-card-title">{node.title}</h3>
                        {node.summary && <p className="memory-card-summary">{node.summary}</p>}
                        <div className="memory-card-footer" onClick={(e) => e.stopPropagation()}>
                          <span className="muted">
                            {memoryStoreLabel(node.authorityStore)} · {deg} {deg === 1 ? 'link' : 'links'}
                          </span>
                          <div className="memory-row-actions">
                            {route && (
                              <button
                                type="button"
                                className="kf-icon-btn"
                                title={route.label}
                                aria-label={route.label}
                                onClick={() => navigate(route.route)}
                              >
                                <ExternalLink size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="kf-icon-btn"
                              title="Focus in Graph"
                              aria-label="Focus in Graph"
                              onClick={() => void focusInGraph(node.id)}
                            >
                              <Crosshair size={13} />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          ) : mode === 'graph' ? (
            <MemoryForceGraph
              nodes={filteredGraphNodes}
              edges={filteredGraphEdges}
              selectedId={selectedId}
              focusedLabel={focusedNodeTitle}
              layout={graphLayout}
              onLayoutChange={(next) => setView({ graphLayout: next })}
              onResetFocus={
                focusNodeId
                  ? () => {
                      setFocusNodeId(undefined);
                      void refresh({ clearFocus: true });
                    }
                  : undefined
              }
              onSelect={(id) => setSelectedId(id)}
              onFocus={(id) => void focusInGraph(id)}
            />
          ) : mode === 'timeline' ? (
            <div className="memory-list-panel">
              <h3>Timeline ({timelineEntries.length})</h3>
              {timelineEntries.length === 0 ? (
                <p className="muted">No dated records found in this lens.</p>
              ) : (
                <ul className="memory-simple-list">
                  {timelineEntries.map((t, i) => (
                    <li
                      key={`${t.node.id}-${i}`}
                      className={`memory-simple-row${selectedId === t.node.id ? ' is-selected' : ''}`}
                      onClick={() => setSelectedId(t.node.id)}
                    >
                      <code className="muted">{formatShortDate(t.at)}</code>
                      <span
                        className="memory-kind-dot"
                        style={{ backgroundColor: memoryKindColor(t.node.kind) }}
                        aria-hidden="true"
                      />
                      <span className="kf-badge">{memoryKindLabel(t.node.kind)}</span>
                      <span className="memory-simple-title">{t.node.title}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : mode === 'impact' ? (
            <div className="memory-list-panel">
              <h3>Downstream impact {impact ? `of "${nodeById.get(impact.focusId)?.title ?? impact.focusId}"` : ''}</h3>
              {!impact ? (
                <p className="muted">Select any item and click the Impact icon in the Inspector to see what depends on it.</p>
              ) : (
                <>
                  {impact.explanation.map((line, i) => (
                    <p key={i} className="muted">{line}</p>
                  ))}
                  {impact.direct.length === 0 && impact.transitive.length === 0 ? (
                    <p className="muted">No downstream dependents recorded.</p>
                  ) : (
                    <ul className="memory-simple-list">
                      {impact.direct.map((n) => (
                        <li
                          key={`d-${n.id}`}
                          className={`memory-simple-row${selectedId === n.id ? ' is-selected' : ''}`}
                          onClick={() => setSelectedId(n.id)}
                        >
                          <span className="kf-badge">direct</span>
                          <span
                            className="memory-kind-dot"
                            style={{ backgroundColor: memoryKindColor(n.kind) }}
                            aria-hidden="true"
                          />
                          <span className="memory-simple-title">{n.title}</span>
                        </li>
                      ))}
                      {impact.transitive.map((n) => (
                        <li
                          key={`t-${n.id}`}
                          className={`memory-simple-row${selectedId === n.id ? ' is-selected' : ''}`}
                          onClick={() => setSelectedId(n.id)}
                        >
                          <span className="kf-badge">transitive</span>
                          <span
                            className="memory-kind-dot"
                            style={{ backgroundColor: memoryKindColor(n.kind) }}
                            aria-hidden="true"
                          />
                          <span className="memory-simple-title">{n.title}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          ) : mode === 'contradictions' ? (
            <div className="memory-list-panel">
              <h3>Contradictions &amp; Invalidated Assumptions</h3>
              {!contradictionsLoaded ? (
                <p className="muted">Loading contradictions…</p>
              ) : contradictions.length === 0 ? (
                <p className="muted">No contradictions recorded.</p>
              ) : (
                <ul className="memory-simple-list">
                  {contradictions.map((item) => (
                    <li
                      key={item.id}
                      className="memory-simple-row"
                      onClick={() => item.nodeIds?.[0] && setSelectedId(item.nodeIds[0])}
                    >
                      <span className="kf-badge">{item.kind.replace(/_/g, ' ')}</span>
                      <span className="memory-simple-title" title={item.detail}>{item.title}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="memory-list-panel">
              <h3>Decision Archaeology</h3>
              {!archaeology ? (
                <p className="muted">Select a Decision record and click the Archaeology icon in the Inspector.</p>
              ) : (
                <div className="memory-arch-block">
                  <h4>{archaeology.problem}</h4>
                  <p>{archaeology.recommendation}</p>
                  {archaeology.outcome && <p className="muted">Outcome: {archaeology.outcome}</p>}
                  {archaeology.explanation.map((line, i) => (
                    <p key={i} className="muted">{line}</p>
                  ))}
                  <div className="memory-arch-grid">
                    <div>
                      <h5>Linked Assumptions ({archaeology.linkedAssumptions.length})</h5>
                      <div className="kf-rel-chips">
                        {archaeology.linkedAssumptions.map((n) => (
                          <button key={n.id} type="button" className="kf-rel-chip" onClick={() => setSelectedId(n.id)}>
                            {n.title}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <h5>Evidence ({archaeology.evidence.length})</h5>
                      <ul className="memory-simple-list">
                        {archaeology.evidence.map((ev, i) => (
                          <li key={i} className="memory-simple-row">
                            <span className="memory-simple-title">{ev}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <MemoryInspector
          inspect={inspect}
          inspectLoading={inspectLoading}
          bookmarks={bookmarks}
          onSelectNode={(id) => setSelectedId(id)}
          onFocusInGraph={(id) => void focusInGraph(id)}
          onImpactAnalysis={(id) => void runImpact(id)}
          onArchaeology={(decisionId) => void runArchaeology(decisionId)}
          onApplyBookmark={(bm) => void applyBookmark(bm)}
          onDeleteBookmark={(id) => void deleteBookmark(id)}
          onMutated={(msg) => {
            flash(msg);
            void refresh();
          }}
        />
      </div>
    </section>
  );
}
