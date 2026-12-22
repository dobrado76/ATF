import { useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookCheck, BookOpen, BookPlus, Bot, BotOff, ClipboardCheck, ExternalLink, Eye, EyeOff, FilePlus, FilePen, FileQuestion, FolderOpen, FolderPlus, ListChecks, RefreshCw, ScanSearch, Search, Sparkles, UserPlus, UserRound, X } from 'lucide-react';
import { countWikiReadState, filterWikiPagesByReadState, noteMarkdown, parseWikiReadFilter, potentialPages, resolveFolderRelevance, resolveWikiTarget, type AgentRelevance, type WikiReadFilter } from '@mmg/domain/wiki/preview';
import { employeeLabel } from '@mmg/domain/workforce/labels';
import { workbenchForEmployee } from '@mmg/domain/workforce/workbench';
import { DocumentFileTypeIcon } from '../../components/DocumentFileTypeIcon';
import { ExplorerFolderIcon } from '../../components/ExplorerFolderIcon';
import { MarkdownPreviewFrame } from '../../components/MarkdownPreviewFrame';
import { DEFAULT_WIKI_VIEW, usePersistedTab, usePersistedView } from '../../hooks/usePersistedView';
import { collapseDirect, directChildFolderPaths, expandDirect, retargetPath, withAncestors } from './wikiFolders';
import { readRememberedWikiView, readWikiSnapshot, writeRememberedWikiView, writeWikiSnapshot, type WikiSessionStatus } from './wikiSession';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';
import { subscribeDataChanged } from '../../mmg/api';
import { AgentWorkbench } from '../workforce/AgentWorkbench';
import { KnowledgeFoundationsPanel } from './KnowledgeFoundationsPanel';
import { PrincipalContextPanel } from './PrincipalContextPanel';

type PageRow = {
  id: string;
  path: string;
  title: string;
  description: string;
  body?: string;
  markdown?: string;
  hash?: string;
  aliases?: string[];
  backlinks?: Array<{ fromTitle: string }>;
  agentRelevance?: AgentRelevance;
  explicitAgentRelevance?: AgentRelevance;
  inheritedAgentRelevanceFrom?: string;
  ownerRead?: boolean;
};
type Proposal = { id: string; status: string; summary: string; pages: Array<{ relativePath: string; markdown: string }> };
type Finding = { severity: string; path: string; message: string };
type Coverage = {
  discoveryComplete: false;
  interface: { discovered: number; documented: number; undocumented?: string[] };
  behavioral: { documented: number; verified: number };
  awaitingVerification?: number;
  unknown?: number;
  contradictory?: number;
  stale?: number;
};
type WikiState = {
  vaultPath: string;
  ready: boolean;
  pages: PageRow[];
  folders?: string[];
  folderRelevance?: Record<string, AgentRelevance>;
  proposals: Proposal[];
  findings: Finding[];
  coverage: Coverage;
  discoveryComplete: false;
};
type Employee = { id: string; title: string; name?: string; positionId?: string; allowedCapabilities?: string[]; preferredModelId?: string };
type Desk = {
  snapshot: {
    employees: Employee[];
    positions?: Array<{ id: string; title: string }>;
    events: Array<{ id: string; title: string; category: string; at: string; actorEmployeeId?: string; detail?: string }>;
    tasks: Array<{ id: string; title: string; assignment?: { lifecycle?: string; assigneeEmployeeId?: string } }>;
    executions?: Array<{ id: string; employeeId?: string; assignmentTaskId?: string }>;
    intents?: Array<{ id: string; employeeId: string; kind: string; state: string; sortOrder: number; text: string; mode?: string; note?: string }>;
  };
  presence: Array<{ employeeId: string; title: string; presence: string }>;
  copilot?: {
    cliOnPath: boolean;
    version?: string;
    authStatus: 'verified' | 'unknown' | 'configured-via-environment';
    authenticated: boolean;
    blockedReason?: string;
    loginCommand: 'copilot login';
  };
};

type WikiFolder = { kind: 'folder'; path: string; name: string; children: WikiNode[] };
type WikiFile = { kind: 'file'; path: string; name: string; page: PageRow };
type WikiPotential = { kind: 'potential'; path: string; name: string };
type WikiNode = WikiFolder | WikiFile | WikiPotential;
type MenuTarget = { kind: 'file' | 'folder' | 'potential' | 'root'; path: string };
type NameRequest = { mode: 'note' | 'folder' | 'rename'; parent: string; path: string; value: string; kind: MenuTarget['kind'] };

const SPLIT_LIST_MIN = 22;
const SPLIT_LIST_MAX = 55;
const TREE_INDENT_PX = 24;

function VaultIcon({
  label,
  title,
  disabled,
  count,
  onClick,
  children,
}: {
  label: string;
  title: string;
  disabled?: boolean;
  count?: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <span
      className="wiki-icon-tip"
      title={title}
      onClick={() => {
        if (!disabled) return;
        flashStatus(title, 'warning');
      }}
    >
      <button
        type="button"
        className={`btn icon${count ? ' icon-with-count' : ''}`}
        aria-label={count ? `${label}, ${count} waiting` : label}
        disabled={disabled}
        onClick={onClick}
      >
        {children}
        {count ? <span className="btn-count">{count}</span> : null}
      </button>
    </span>
  );
}

function clampSplit(value: number): number {
  if (!Number.isFinite(value)) return 30;
  return Math.min(SPLIT_LIST_MAX, Math.max(SPLIT_LIST_MIN, Math.round(value * 10) / 10));
}

function parentFolder(relativePath: string): string {
  const parts = relativePath.split('/');
  parts.pop();
  return parts.join('/');
}

function safeEntryName(value: string): string | null {
  const name = value.trim().replace(/\.md$/i, '');
  if (!name || name.includes('/') || name.includes('\\') || name.startsWith('.') || /[<>:"|?*]/.test(name)) return null;
  return name;
}

function markdownDataUrl(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return `data:text/markdown;base64,${btoa(binary)}`;
}

function joinVault(folder: string, name: string): string {
  return folder ? `${folder}/${name}` : name;
}

function buildTree(
  pages: readonly PageRow[],
  folderPaths: readonly string[],
  potentials: readonly { relativePath: string; title: string }[],
): WikiNode[] {
  const folders = new Map<string, WikiFolder>();
  const roots: WikiNode[] = [];
  const ensure = (folderPath: string, name: string, parent: WikiNode[]): WikiFolder => {
    const existing = folders.get(folderPath);
    if (existing) return existing;
    const folder: WikiFolder = { kind: 'folder', path: folderPath, name, children: [] };
    folders.set(folderPath, folder);
    parent.push(folder);
    return folder;
  };
  const place = (relativePath: string, node: WikiNode) => {
    const parts = relativePath.split('/');
    parts.pop();
    let parent = roots;
    let prefix = '';
    for (const part of parts) {
      prefix = prefix ? `${prefix}/${part}` : part;
      parent = ensure(prefix, part, parent).children;
    }
    parent.push(node);
  };
  for (const folderPath of folderPaths) {
    const parts = folderPath.split('/').filter(Boolean);
    let parent = roots;
    let prefix = '';
    for (const part of parts) {
      prefix = prefix ? `${prefix}/${part}` : part;
      parent = ensure(prefix, part, parent).children;
    }
  }
  for (const page of pages) {
    const fileName = page.path.split('/').pop() ?? page.path;
    place(page.path, {
      kind: 'file',
      path: page.path,
      name: page.title || fileName.replace(/\.md$/, ''),
      page,
    });
  }
  for (const potential of potentials) {
    if (pages.some((page) => page.path.toLowerCase() === potential.relativePath.toLowerCase())) continue;
    place(potential.relativePath, { kind: 'potential', path: potential.relativePath, name: potential.title });
  }
  const sortNodes = (nodes: WikiNode[]) => {
    nodes.sort((a, b) => {
      const rank = (node: WikiNode) => (node.kind === 'folder' ? 0 : node.kind === 'file' ? 1 : 2);
      const order = rank(a) - rank(b);
      return order === 0 ? a.name.localeCompare(b.name) : order;
    });
    for (const node of nodes) if (node.kind === 'folder') sortNodes(node.children);
  };
  sortNodes(roots);
  return roots;
}

function withoutEmptyFolders(nodes: readonly WikiNode[]): WikiNode[] {
  const next: WikiNode[] = [];
  for (const node of nodes) {
    if (node.kind !== 'folder') {
      next.push(node);
      continue;
    }
    const children = withoutEmptyFolders(node.children);
    if (children.length === 0) continue;
    next.push({ ...node, children });
  }
  return next;
}

function countFolders(nodes: readonly WikiNode[]): number {
  return nodes.reduce((total, node) => total + (node.kind === 'folder' ? 1 + countFolders(node.children) : 0), 0);
}

function matchesQuery(page: PageRow, query: string): boolean {
  const haystack = `${page.title}\n${page.path}\n${page.description}\n${page.body ?? ''}`.toLowerCase();
  return haystack.includes(query);
}

const WIKI_MODES = ['vault', 'foundations', 'principal'] as const;

export function WikiPage() {
  const [state, setState] = useState<WikiState | null>(() => (readWikiSnapshot()?.status as WikiState | undefined) ?? null);
  const [desk, setDesk] = useState<Desk | null>(null);
  const [filter, setFilter] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [showEmptyFolders, setShowEmptyFolders] = useState(false);
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [curatorOpen, setCuratorOpen] = useState(false);
  const [checksOpen, setChecksOpen] = useState(false);
  const [resultText, setResultText] = useState('');
  const [draft, setDraft] = useState('');
  const [selectedPath, setSelectedPath] = useState(() => readRememberedWikiView()?.selectedPath ?? '');
  const [mountedPreview, setMountedPreview] = useState('');
  const [previewClosed, setPreviewClosed] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewId, setReviewId] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [followScroll, setFollowScroll] = useState<{ heading: string; token: number } | null>(null);
  const [splitPercent, setSplitPercent] = useState(30);
  const [wikiView, setWikiView, , wikiViewReady] = usePersistedView('wikiView', readRememberedWikiView() ?? DEFAULT_WIKI_VIEW);
  const viewMode = wikiView.markdownViewMode === 'source' ? 'source' : 'preview';
  const viewReady = wikiViewReady || readRememberedWikiView() != null;
  const expandedFolders = useMemo(() => new Set(wikiView.expandedFolderPaths ?? []), [wikiView.expandedFolderPaths]);
  const shownPath = selectedPath || (viewReady ? wikiView.selectedPath ?? '' : '');
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const initialEntryId = searchParams.get('entry') ?? undefined;
  const pageOrPathParam = searchParams.get('page') || searchParams.get('path');
  const [wikiMode, setPersistedWikiMode] = usePersistedTab<'vault' | 'foundations' | 'principal'>(
    'wiki',
    'mode',
    WIKI_MODES,
    'vault',
    { queryValue: pageOrPathParam ? 'vault' : initialTab },
  );
  const setWikiMode = (next: 'vault' | 'foundations' | 'principal') => {
    setPersistedWikiMode(next);
    if (
      searchParams.has('tab') ||
      (next !== 'vault' && (searchParams.has('path') || searchParams.has('page')))
    ) {
      const updated = new URLSearchParams(searchParams);
      updated.delete('tab');
      if (next !== 'vault') {
        updated.delete('path');
        updated.delete('page');
      }
      setSearchParams(updated, { replace: true });
    }
  };
  const lastPathParamRef = useRef<string | null>(null);
  useEffect(() => {
    const pathParam = searchParams.get('page') || searchParams.get('path');
    if (pathParam && pathParam !== lastPathParamRef.current) {
      lastPathParamRef.current = pathParam;
      setPersistedWikiMode('vault');
      setPreviewClosed(false);
      setSelectedPath(pathParam);
    }
  }, [searchParams, setPersistedWikiMode]);
  const [wordWrap, setWordWrap] = useState(true);
  const [editorDraft, setEditorDraft] = useState<{ path: string; markdown: string } | null>(null);
  const editorDraftRef = useRef(editorDraft);
  editorDraftRef.current = editorDraft;
  const pageHashes = useRef(new Map<string, string>());
  const absorbPageHashes = (status: WikiState) => {
    for (const page of status.pages) {
      if (!page.hash) continue;
      if (editorDraftRef.current?.path === page.path) continue;
      pageHashes.current.set(page.path, page.hash);
    }
  };
  const [menu, setMenu] = useState<{ x: number; y: number; target: MenuTarget } | null>(null);
  const [nameRequest, setNameRequest] = useState<NameRequest | null>(null);
  const [nameValue, setNameValue] = useState('');
  const [pendingDelete, setPendingDelete] = useState<MenuTarget | null>(null);
  const [dragPath, setDragPath] = useState<string | null>(null);
  const dragPathRef = useRef<string | null>(null);
  const [dropHighlight, setDropHighlight] = useState<string | null>(null);
  const [splitDragging, setSplitDragging] = useState(false);
  const splitRef = useRef<HTMLDivElement | null>(null);
  const splitPercentRef = useRef(30);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const refreshFlight = useRef<Promise<void> | null>(null);
  const refreshQueued = useRef(false);
  const refreshQueuedForce = useRef(false);

  const rememberStatus = async (status: WikiState) => {
    absorbPageHashes(status);
    setState(status);
    const stamp = await window.mmg.wiki.stamp();
    writeWikiSnapshot(status as WikiSessionStatus, stamp.ok ? stamp.revision : readWikiSnapshot()?.revision ?? 0, status.vaultPath);
  };

  const refresh = async (force = false) => {
    if (refreshFlight.current) {
      refreshQueued.current = true;
      if (force) refreshQueuedForce.current = true;
      return refreshFlight.current;
    }
    const run = (async () => {
      const workforcePromise = window.mmg.workforce.snapshot();
      const stamp = await window.mmg.wiki.stamp();
      const cached = readWikiSnapshot();
      const unchanged = !force && stamp.ok && cached != null && stamp.revision === cached.revision && stamp.vaultPath === cached.vaultPath;
      if (!unchanged) {
        const first = await window.mmg.wiki.status();
        if (!first.ok) {
          if (!cached) flashStatus(first.message, 'warning');
        } else {
          writeWikiSnapshot(first as WikiSessionStatus, stamp.ok ? stamp.revision : 0, first.vaultPath);
          absorbPageHashes(first as WikiState);
          setState(first as WikiState);
        }
      }
      const workforce = await workforcePromise;
      if (workforce.ok) setDesk(workforce.desk as unknown as Desk);
    })();
    refreshFlight.current = run;
    try {
      await run;
    } finally {
      refreshFlight.current = null;
      if (refreshQueued.current) {
        const again = refreshQueuedForce.current;
        refreshQueued.current = false;
        refreshQueuedForce.current = false;
        void refresh(again);
      }
    }
  };

  useEffect(() => {
    void refresh();
    const stopData = subscribeDataChanged(() => void refresh());
    const stopWiki = window.mmg.onWikiChanged(() => void refresh());
    return () => {
      stopData();
      stopWiki();
    };
  }, []);

  useEffect(() => {
    if (wikiViewReady) writeRememberedWikiView(wikiView);
  }, [wikiView, wikiViewReady]);

  const run = async (input: Record<string, unknown>) => {
    setSending(true);
    try {
      const result = await window.mmg.wiki.command(input);
      flashStatus(result.message, result.ok ? 'success' : 'warning');
      if (result.message.includes('\n') || result.message.length > 160) setResultText(result.message);
      if (result.ok && result.status && typeof result.status === 'object') await rememberStatus(result.status as WikiState);
      else await refresh();
      return result.ok;
    } finally {
      setSending(false);
    }
  };

  const ask = async () => {
    const prompt = draft.trim();
    if (!prompt) return;
    setSending(true);
    setDraft('');
    try {
      const result = await window.mmg.wiki.ask({ prompt, kind: 'query' });
      flashStatus(result.message, result.ok ? 'success' : 'warning');
      if (!result.ok) setDraft((current) => (current.trim() ? current : prompt));
      await refresh();
    } catch (error) {
      setDraft((current) => (current.trim() ? current : prompt));
      throw error;
    } finally {
      setSending(false);
    }
  };

  const pages = state?.pages ?? [];
  const readFilter: WikiReadFilter = parseWikiReadFilter(wikiView.readFilter);
  const setReadFilter = (next: WikiReadFilter) => setWikiView({ readFilter: next });
  const togglePageRead = (page: PageRow) => {
    void run({ action: 'setPageRead', path: page.path, id: page.id, read: !page.ownerRead });
  };
  const readCounts = useMemo(() => countWikiReadState(pages), [pages]);
  const readFilteredPages = useMemo(
    () => filterWikiPagesByReadState(pages, readFilter),
    [pages, readFilter],
  );
  const query = filter.trim().toLowerCase();
  const linkedPages = useMemo(
    () => pages.map((page) => (
      editorDraft && editorDraft.path === page.path
        ? { ...page, markdown: editorDraft.markdown }
        : page
    )),
    [pages, editorDraft],
  );
  const obsidianCatalog = useMemo(() => ({
    pages: linkedPages.map((page) => ({
      relativePath: page.path,
      title: page.title,
      aliases: page.aliases ?? [],
    })),
  }), [linkedPages]);
  const potentials = useMemo(
    () => potentialPages(linkedPages.map((page) => ({
      relativePath: page.path,
      title: page.title,
      markdown: page.markdown || page.body || '',
      aliases: page.aliases,
    }))),
    [linkedPages],
  );
  const visiblePages = useMemo(
    () => (query ? readFilteredPages.filter((page) => matchesQuery(page, query)) : readFilteredPages),
    [readFilteredPages, query],
  );
  const catalogueTree = useMemo(
    () => buildTree(
      readFilteredPages,
      readFilter === 'all' ? (state?.folders ?? []) : [],
      readFilter === 'all' ? potentials : [],
    ),
    [readFilteredPages, state?.folders, potentials, readFilter],
  );
  const tree = showEmptyFolders && readFilter === 'all' ? catalogueTree : withoutEmptyFolders(catalogueTree);
  const hiddenEmptyFolders = countFolders(catalogueTree) - countFolders(withoutEmptyFolders(catalogueTree));
  const pending = state?.proposals.filter((item) => item.status === 'pending') ?? [];
  const proposal = state?.proposals.find((item) => item.id === reviewId);
  const findings = state?.findings ?? [];
  const curator = desk?.snapshot.employees.find((employee) => employee.allowedCapabilities?.includes('knowledge') || employee.title === 'Knowledge Curator');
  const curatorLabel = curator
    ? employeeLabel(curator, desk?.snapshot.positions?.find((position) => position.id === curator.positionId)?.title)
    : 'Knowledge Curator';
  const bench = desk ? workbenchForEmployee({
    events: desk.snapshot.events,
    intents: desk.snapshot.intents ?? [],
    tasks: desk.snapshot.tasks,
    executions: desk.snapshot.executions ?? [],
  }, curator?.id) : undefined;
  const selected = previewClosed ? undefined : pages.find((page) => page.path === shownPath);
  const selectedPotential = previewClosed || selected ? undefined : potentials.find((page) => page.relativePath === shownPath);
  const openPage = (path: string, heading?: string) => {
    setPreviewClosed(false);
    setSelectedPath(path);
    setFollowScroll(heading ? { heading, token: Date.now() } : null);
    setWikiView((prev) => {
      const current = prev.expandedFolderPaths ?? [];
      const expandedFolderPaths = withAncestors(path, current);
      const sameFolders = expandedFolderPaths === current;
      if (prev.selectedPath === path && sameFolders) return null;
      return {
        ...(prev.selectedPath === path ? {} : { selectedPath: path }),
        ...(sameFolders ? {} : { expandedFolderPaths: [...expandedFolderPaths] }),
      };
    });
  };
  const retargetSelection = (from: string, to: string) => {
    setSelectedPath((current) => retargetPath(current, from, to));
    setWikiView((prev) => ({
      selectedPath: retargetPath(prev.selectedPath ?? '', from, to),
      expandedFolderPaths: (prev.expandedFolderPaths ?? []).map((path) => retargetPath(path, from, to)),
    }));
  };
  useEffect(() => {
    if (!wikiViewReady || previewClosed || query || pages.length === 0 || selectedPath) return;
    const saved = wikiView.selectedPath ?? '';
    if (saved && pages.some((page) => page.path === saved)) {
      setSelectedPath(saved);
      setWikiView((prev) => {
        const current = prev.expandedFolderPaths ?? [];
        if (current.length > 0) return prev.selectedPath === saved ? null : { selectedPath: saved };
        const expandedFolderPaths = withAncestors(saved, current);
        if (expandedFolderPaths === current && prev.selectedPath === saved) return null;
        return {
          selectedPath: saved,
          ...(expandedFolderPaths === current ? {} : { expandedFolderPaths: [...expandedFolderPaths] }),
        };
      });
      return;
    }
    if (saved) return;
    const first = pages.find((page) => page.title === 'Software Architecture') ?? pages[0];
    if (first) openPage(first.path);
  }, [wikiViewReady, pages, selectedPath, previewClosed, query, wikiView.selectedPath]);

  useEffect(() => {
    const path = selected?.path ?? '';
    if (!path) {
      setMountedPreview('');
      return;
    }
    // Let the tree paint and take a click before the page is built.
    const timer = window.setTimeout(() => setMountedPreview(path), 0);
    return () => window.clearTimeout(timer);
  }, [selected?.path]);

  const openMenu = (event: ReactMouseEvent, target: MenuTarget) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: Math.min(event.clientX, window.innerWidth - 220), y: Math.min(event.clientY, window.innerHeight - 280), target });
  };

  const askName = (request: NameRequest) => {
    setMenu(null);
    setNameRequest(request);
    setNameValue(request.value);
  };

  const createNote = async (relativePath: string) => {
    const title = relativePath.split('/').pop()?.replace(/\.md$/i, '') || 'Untitled';
    const ok = await run({ action: 'createPage', path: relativePath, markdown: noteMarkdown(title) });
    if (ok) openPage(relativePath);
  };

  const submitName = async () => {
    if (!nameRequest) return;
    const name = safeEntryName(nameValue);
    if (!name) {
      flashStatus('Use a file name without slashes or reserved characters.', 'warning');
      return;
    }
    if (nameRequest.mode === 'note') {
      await createNote(joinVault(nameRequest.parent, `${name}.md`));
      setNameRequest(null);
      return;
    }
    const folderTarget = nameRequest.mode === 'folder' || (nameRequest.mode === 'rename' && nameRequest.kind === 'folder')
      ? joinVault(nameRequest.parent, name)
      : null;
    if (folderTarget && (state?.folders ?? []).some((folder) => folder.toLowerCase() === folderTarget.toLowerCase() && folder.toLowerCase() !== nameRequest.path.toLowerCase())) {
      flashStatus('That folder already exists. Show empty folders to see it.', 'warning');
      return;
    }
    if (nameRequest.mode === 'folder') {
      const ok = await run({ action: 'createFolder', path: folderTarget ?? joinVault(nameRequest.parent, name) });
      if (ok) setNameRequest(null);
      return;
    }
    const next = nameRequest.kind === 'folder'
      ? folderTarget ?? joinVault(nameRequest.parent, name)
      : joinVault(nameRequest.parent, `${name}.md`);
    const ok = await run({ action: 'movePath', path: nameRequest.path, to: next });
    if (ok) {
      retargetSelection(nameRequest.path, next);
      setNameRequest(null);
    }
  };

  const moveEntry = async (from: string, folder: string) => {
    const name = from.split('/').pop() ?? from;
    const destination = joinVault(folder, name);
    if (parentFolder(from) === folder) return;
    if (folder === from || folder.startsWith(`${from}/`)) {
      flashStatus('A folder cannot be moved into itself.', 'warning');
      return;
    }
    const folders = state?.folders ?? [];
    const movingFolder = folders.some((item) => item.toLowerCase() === from.toLowerCase());
    if (movingFolder && folders.some((item) => item.toLowerCase() === destination.toLowerCase() && item.toLowerCase() !== from.toLowerCase())) {
      flashStatus('That folder already exists. Show empty folders to see it.', 'warning');
      return;
    }
    const ok = await run({ action: 'movePath', path: from, to: destination });
    if (ok) retargetSelection(from, destination);
  };

  const onDragStart = (event: ReactDragEvent, relativePath: string) => {
    event.dataTransfer.setData('text/plain', relativePath);
    event.dataTransfer.effectAllowed = 'move';
    dragPathRef.current = relativePath;
    setDragPath(relativePath);
  };

  const clearDrag = () => {
    dragPathRef.current = null;
    setDragPath(null);
    setDropHighlight(null);
  };

  const allowDrop = (event: ReactDragEvent, folder: string) => {
    const from = dragPathRef.current;
    if (from && (from === folder || folder.startsWith(`${from}/`))) return;
    if (!from && ![...event.dataTransfer.types].includes('text/plain')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDropHighlight(folder);
  };

  const coverageHint = state?.ready
    ? `${pages.length} pages. ${state.coverage.interface.documented} of ${state.coverage.interface.discovered} interfaces are on a page. ${state.coverage.awaitingVerification ?? 0} awaiting a check. Discovery is still incomplete.`
    : 'Initialize a vault for this library. Pages are ordinary Markdown files.';

  const toggleFolder = (path: string) => {
    setWikiView((prev) => {
      const current = new Set(prev.expandedFolderPaths ?? []);
      if (current.has(path)) current.delete(path);
      else current.add(path);
      return { expandedFolderPaths: [...current] };
    });
  };

  const onSplitPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const splitEl = splitRef.current;
    if (!splitEl) return;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    setSplitDragging(true);
    const updateFromClientX = (clientX: number) => {
      const rect = splitEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const next = clampSplit(((clientX - rect.left) / rect.width) * 100);
      splitPercentRef.current = next;
      setSplitPercent(next);
    };
    updateFromClientX(event.clientX);
    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = (ev: PointerEvent) => {
      handle.releasePointerCapture(ev.pointerId);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      setSplitDragging(false);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };

  const folderRelevanceMap = state?.folderRelevance ?? {};
  const directFolderRelevance = (folderPath: string): AgentRelevance | undefined => {
    const target = folderPath.toLowerCase();
    for (const [key, value] of Object.entries(folderRelevanceMap)) {
      if (key.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '').toLowerCase() === target) return value;
    }
    return undefined;
  };
  const effectiveFolderRelevance = (folderPath: string) => resolveFolderRelevance(folderPath, folderRelevanceMap, { includeSelf: true });

  const setFolderAgentRelevance = (folderPath: string, relevance: AgentRelevance | null) => {
    void run({ action: 'setFolderRelevance', path: folderPath, relevance });
  };
  const setPageAgentRelevance = (pagePath: string, relevance: AgentRelevance | null) => {
    void run({ action: 'setPageRelevance', path: pagePath, relevance });
  };
  const toggleFolderIgnore = (folderPath: string) => {
    const direct = directFolderRelevance(folderPath);
    const effective = effectiveFolderRelevance(folderPath);
    if (direct === 'ignore') {
      setFolderAgentRelevance(folderPath, null);
    } else if (effective?.relevance === 'ignore') {
      setFolderAgentRelevance(folderPath, 'normal');
    } else {
      setFolderAgentRelevance(folderPath, 'ignore');
    }
  };
  const togglePageIgnore = (page: PageRow) => {
    if (page.explicitAgentRelevance === 'ignore') {
      setPageAgentRelevance(page.path, null);
    } else if ((page.agentRelevance ?? 'normal') === 'ignore') {
      setPageAgentRelevance(page.path, 'normal');
    } else {
      setPageAgentRelevance(page.path, 'ignore');
    }
  };

  const renderTree = (nodes: WikiNode[], depth: number) => nodes.map((node) => {
    if (node.kind === 'folder') {
      const expanded = expandedFolders.has(node.path);
      const isDrop = dropHighlight === node.path;
      const directRel = directFolderRelevance(node.path);
      const effectiveRel = effectiveFolderRelevance(node.path);
      const isIgnored = effectiveRel?.relevance === 'ignore';
      const isHigh = effectiveRel?.relevance === 'high';
      const isLow = effectiveRel?.relevance === 'low';
      const inheritedFrom = effectiveRel && effectiveRel.fromFolder.toLowerCase() !== node.path.toLowerCase()
        ? effectiveRel.fromFolder
        : undefined;
      const ignoreTip = isIgnored
        ? inheritedFrom
          ? `Human only (inherited from ${inheritedFrom}) — click to include this folder for workforce`
          : 'Human only (folder & subfolders ignored by workforce) — click to include for workforce'
        : 'Mark folder & subfolders as human only (ignore by workforce)';
      return (
        <div key={node.path} className="documents-tree-folder">
          <div
            className={`documents-tree-row documents-tree-folder-row${isDrop ? ' is-drag-over' : ''}${isIgnored ? ' is-agent-ignored' : isHigh ? ' is-agent-high' : isLow ? ' is-agent-low' : ''}`}
            style={{ paddingLeft: 8 + depth * TREE_INDENT_PX }}
            onContextMenu={(event) => openMenu(event, { kind: 'folder', path: node.path })}
            onDragOver={(event) => allowDrop(event, node.path)}
            onDragLeave={() => setDropHighlight((current) => (current === node.path ? null : current))}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const from = dragPathRef.current || event.dataTransfer.getData('text/plain');
              clearDrag();
              if (from) void moveEntry(from, node.path);
            }}
          >
            <button
              type="button"
              className="documents-folder-toggle"
              aria-expanded={expanded}
              onClick={() => toggleFolder(node.path)}
              onDragOver={(event) => allowDrop(event, node.path)}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const from = dragPathRef.current || event.dataTransfer.getData('text/plain');
                clearDrag();
                if (from) void moveEntry(from, node.path);
              }}
            >
              <ExplorerFolderIcon open={expanded} size={22} className="documents-folder-icon" />
              <span className="documents-folder-title">{node.name}</span>
            </button>
            <div className="wiki-row-relevance-actions">
              {isHigh ? (
                <span
                  className="wiki-relevance-badge is-high"
                  title={inheritedFrom ? `High workforce priority (inherited from ${inheritedFrom})` : 'High workforce priority (folder & subfolders)'}
                >
                  <Sparkles size={12} strokeWidth={1.9} aria-hidden />
                </span>
              ) : isLow ? (
                <span
                  className="wiki-relevance-badge is-low"
                  title={inheritedFrom ? `Low workforce priority (inherited from ${inheritedFrom})` : 'Low workforce priority (folder & subfolders)'}
                >
                  <Bot size={12} strokeWidth={1.75} aria-hidden />
                </span>
              ) : null}
              <button
                type="button"
                className={`wiki-row-relevance-btn${isIgnored ? ' is-active is-ignore' : ''}${directRel && directRel !== 'ignore' ? ' has-direct-rule' : ''}`}
                title={ignoreTip}
                aria-label={ignoreTip}
                aria-pressed={isIgnored}
                disabled={sending}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleFolderIgnore(node.path);
                }}
              >
                <BotOff size={13} strokeWidth={1.75} aria-hidden />
              </button>
            </div>
          </div>
          {expanded ? renderTree(node.children, depth + 1) : null}
        </div>
      );
    }
    const isPotential = node.kind === 'potential';
    const isSelected = shownPath === node.path;
    const filePage = node.kind === 'file' ? node.page : undefined;
    const fileRead = Boolean(filePage?.ownerRead);
    const fileReadTip = fileRead ? 'Marked as read — click to mark unread' : 'Mark page as read';
    const fileRel = filePage?.agentRelevance ?? 'normal';
    const fileIgnored = fileRel === 'ignore';
    const fileHigh = fileRel === 'high';
    const fileLow = fileRel === 'low';
    const fileInheritedFrom = filePage?.inheritedAgentRelevanceFrom;
    const fileIgnoreTip = fileIgnored
      ? fileInheritedFrom
        ? `Human only (inherited from ${fileInheritedFrom}) — click to include this page for workforce`
        : 'Human only (ignored by workforce) — click to include for workforce'
      : 'Mark page as human only (ignore by workforce)';
    return (
      <div
        key={node.path}
        className={`toolbar documents-doc-row documents-tree-row${isSelected ? ' is-selected' : ''}${isPotential ? ' is-potential' : ''}${dragPath === node.path ? ' is-dragging' : ''}${fileRead ? ' is-owner-read' : ' is-owner-unread'}${fileIgnored ? ' is-agent-ignored' : fileHigh ? ' is-agent-high' : fileLow ? ' is-agent-low' : ''}`}
        style={{ paddingLeft: 8 + depth * TREE_INDENT_PX, marginBottom: 4 }}
        onContextMenu={(event) => openMenu(event, { kind: isPotential ? 'potential' : 'file', path: node.path })}
        onDragOver={(event) => allowDrop(event, parentFolder(node.path))}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          const from = dragPathRef.current || event.dataTransfer.getData('text/plain');
          clearDrag();
          if (from) void moveEntry(from, parentFolder(node.path));
        }}
      >
        <button
          type="button"
          className="documents-doc-title"
          title={isPotential ? `${node.path} — linked, not created yet. Double-click to create it.` : node.path}
          draggable={!isPotential}
          onDragStart={(event) => onDragStart(event, node.path)}
          onDragEnd={clearDrag}
          onClick={() => openPage(node.path)}
          onDoubleClick={() => {
            if (isPotential) void createNote(node.path);
          }}
        >
          <DocumentFileTypeIcon filePath={node.path} size={22} />
          <span>{node.name}</span>
        </button>
        {filePage ? (
          <div className="wiki-row-relevance-actions">
            <button
              type="button"
              className={`wiki-row-read-btn${fileRead ? ' is-active is-read' : ''}`}
              title={fileReadTip}
              aria-label={fileReadTip}
              aria-pressed={fileRead}
              disabled={sending}
              onClick={(event) => {
                event.stopPropagation();
                togglePageRead(filePage);
              }}
            >
              {fileRead ? <BookCheck size={13} strokeWidth={1.85} aria-hidden /> : <BookOpen size={13} strokeWidth={1.75} aria-hidden />}
            </button>
            {fileHigh ? (
              <span
                className="wiki-relevance-badge is-high"
                title={fileInheritedFrom ? `High workforce priority (inherited from ${fileInheritedFrom})` : 'High workforce priority'}
              >
                <Sparkles size={12} strokeWidth={1.9} aria-hidden />
              </span>
            ) : fileLow ? (
              <span
                className="wiki-relevance-badge is-low"
                title={fileInheritedFrom ? `Low workforce priority (inherited from ${fileInheritedFrom})` : 'Low workforce priority'}
              >
                <Bot size={12} strokeWidth={1.75} aria-hidden />
              </span>
            ) : null}
            <button
              type="button"
              className={`wiki-row-relevance-btn${fileIgnored ? ' is-active is-ignore' : ''}`}
              title={fileIgnoreTip}
              aria-label={fileIgnoreTip}
              aria-pressed={fileIgnored}
              disabled={sending}
              onClick={(event) => {
                event.stopPropagation();
                togglePageIgnore(filePage);
              }}
            >
              <BotOff size={13} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        ) : null}
      </div>
    );
  });

  const addDirty = sourceTitle.trim().length > 0 || sourceText.trim().length > 0 || sourceUrl.trim().length > 0;

  return (
    <div className="documents-page wiki-page">
      <div className="wiki-mode-strip" role="tablist" aria-label="Wiki mode">
        <button
          type="button"
          role="tab"
          aria-selected={wikiMode === 'vault'}
          className={`folio-mode-tab${wikiMode === 'vault' ? ' is-active' : ''}`}
          onClick={() => setWikiMode('vault')}
          data-testid="wiki-mode-vault"
        >
          Wiki Vault
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={wikiMode === 'foundations'}
          className={`folio-mode-tab${wikiMode === 'foundations' ? ' is-active' : ''}`}
          onClick={() => setWikiMode('foundations')}
          data-testid="wiki-mode-foundations"
        >
          Knowledge Foundations
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={wikiMode === 'principal'}
          className={`folio-mode-tab${wikiMode === 'principal' ? ' is-active' : ''}`}
          onClick={() => setWikiMode('principal')}
          data-testid="wiki-mode-principal"
        >
          Principal Context
        </button>
      </div>
      {wikiMode === 'foundations' ? (
        <KnowledgeFoundationsPanel initialEntryId={initialEntryId} />
      ) : wikiMode === 'principal' ? (
        <PrincipalContextPanel />
      ) : (
      <div
        ref={splitRef}
        className={`documents-split${splitDragging ? ' is-resizing' : ''}`}
        style={{ gridTemplateColumns: `minmax(220px, ${splitPercent}%) 16px minmax(240px, 1fr)` }}
      >
        <section className="panel panel-titled documents-split-main" aria-label="Wiki pages">
          <div className="panel-titlebar documents-catalogue-header">
            <PageTitle className="documents-page-title" hint={coverageHint} style={{ marginBottom: 0 }}>
              Wiki
            </PageTitle>
            <div className="toolbar icon-action-group" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className={`btn icon${searchOpen ? ' primary' : ''}`}
                title="Search pages"
                aria-label="Search pages"
                aria-pressed={searchOpen}
                onClick={() => {
                  setSearchOpen((open) => !open);
                  window.setTimeout(() => searchInputRef.current?.focus(), 0);
                }}
              >
                <Search size={15} strokeWidth={1.75} aria-hidden />
              </button>
              <button type="button" className="btn icon" title="Refresh" aria-label="Refresh" disabled={sending} onClick={() => void refresh(true)}>
                <RefreshCw size={15} strokeWidth={1.75} aria-hidden />
              </button>
              <button
                type="button"
                className="btn icon"
                title="New note"
                aria-label="New note"
                disabled={sending || !state?.ready}
                onClick={() => askName({ mode: 'note', parent: selected ? parentFolder(selected.path) : '', path: '', value: '', kind: 'root' })}
              >
                <FilePen size={15} strokeWidth={1.75} aria-hidden />
              </button>
              <button
                type="button"
                className="btn icon"
                title="New folder"
                aria-label="New folder"
                disabled={sending || !state?.ready}
                onClick={() => askName({ mode: 'folder', parent: selected ? parentFolder(selected.path) : '', path: '', value: '', kind: 'root' })}
              >
                <FolderPlus size={15} strokeWidth={1.75} aria-hidden />
              </button>
              <button
                type="button"
                className={`btn icon${showEmptyFolders ? ' primary' : ''}`}
                title={showEmptyFolders ? 'Hide empty folders' : hiddenEmptyFolders ? `Show ${hiddenEmptyFolders} empty folder${hiddenEmptyFolders === 1 ? '' : 's'}` : 'Show empty folders'}
                aria-label={showEmptyFolders ? 'Hide empty folders' : 'Show empty folders'}
                aria-pressed={showEmptyFolders}
                disabled={!state?.ready}
                onClick={() => setShowEmptyFolders((current) => !current)}
              >
                {showEmptyFolders ? <Eye size={15} strokeWidth={1.75} aria-hidden /> : <EyeOff size={15} strokeWidth={1.75} aria-hidden />}
              </button>
              <button
                type="button"
                className="btn icon"
                title="Reveal vault folder"
                aria-label="Reveal vault folder"
                disabled={!state?.ready}
                onClick={() => void run({ action: 'reveal' })}
              >
                <FolderOpen size={15} strokeWidth={1.75} aria-hidden />
              </button>
              {!state?.ready ? (
                <VaultIcon label="Initialize vault" title="Create the knowledge vault for this library. Pages are ordinary Markdown files in that folder." disabled={sending} onClick={() => void run({ action: 'init' })}>
                  <FolderPlus size={15} strokeWidth={1.75} aria-hidden />
                </VaultIcon>
              ) : null}
              <VaultIcon label="Add a source" title="File text, a public page, or a PDF or Word file. It waits for review and is not written into the vault yet." disabled={sending || !state?.ready} onClick={() => setAddOpen(true)}>
                <FilePlus size={15} strokeWidth={1.75} aria-hidden />
              </VaultIcon>
              <VaultIcon label="Curator" title="Open the Knowledge Curator. Questions and drafts use the same Workforce employee, conversation, and assignments." disabled={sending || !state?.ready} onClick={() => setCuratorOpen(true)}>
                <UserRound size={15} strokeWidth={1.75} aria-hidden />
              </VaultIcon>
              <VaultIcon label="Review" title={pending.length ? `${pending.length} change set${pending.length === 1 ? '' : 's'} waiting. Approve one to write it into the vault.` : 'Open the review queue. Nothing is written into the vault until you approve it.'} disabled={sending || !state?.ready} count={pending.length || undefined} onClick={() => { setNote(''); setReviewId(pending[0]?.id ?? ''); setReviewOpen(true); }}>
                <ClipboardCheck size={15} strokeWidth={1.75} aria-hidden />
              </VaultIcon>
              <VaultIcon label="Checks" title="Look for broken links, pages nothing points to, a catalogue that has fallen behind, and research notes with no source. A guide to Control Centre is not asked for a source." disabled={sending || !state?.ready} onClick={() => { setChecksOpen(true); void run({ action: 'lint' }); }}>
                <ListChecks size={15} strokeWidth={1.75} aria-hidden />
              </VaultIcon>
              <VaultIcon label="Evaluate wiki" title="Record a curator assignment from the current lint findings. No model is called until you dispatch that assignment in Workforce." disabled={sending || !state?.ready} onClick={() => void run({ action: 'evaluateWiki' })}>
                <ScanSearch size={15} strokeWidth={1.75} aria-hidden />
              </VaultIcon>
              <VaultIcon label="Find undocumented" title="List inventoried interfaces that are not on a page yet, and record that list as a curator assignment." disabled={sending || !state?.ready} onClick={() => void run({ action: 'findUndocumented' })}>
                <FileQuestion size={15} strokeWidth={1.75} aria-hidden />
              </VaultIcon>
              <VaultIcon label="Document from inventory" title="Prepare pages for discovered interfaces that have no page yet. The pages wait for review and are not written immediately." disabled={sending || !state?.ready} onClick={() => void run({ action: 'documentInventory' })}>
                <BookPlus size={15} strokeWidth={1.75} aria-hidden />
              </VaultIcon>
              {!curator ? (
                <VaultIcon label="Staff curator" title="Add the Knowledge Curator to Workforce. The wiki does not run its own assistant." disabled={sending} onClick={() => void window.mmg.workforce.command({ action: 'applyTemplate', templateKey: 'knowledge_curator', staff: true }).then((result) => { flashStatus(result.ok ? result.message ?? 'Curator staffed.' : result.message, result.ok ? 'success' : 'warning'); void refresh(); })}>
                  <UserPlus size={15} strokeWidth={1.75} aria-hidden />
                </VaultIcon>
              ) : null}
            </div>
          </div>
          <div className="documents-catalogue-body">
            {state?.ready ? (
              <div className="wiki-read-filter-bar" role="group" aria-label="Filter pages by read status">
                {(['all', 'unread', 'read'] as const).map((mode) => {
                  const count = mode === 'all' ? readCounts.total : mode === 'unread' ? readCounts.unread : readCounts.read;
                  const label = mode === 'all' ? 'All' : mode === 'unread' ? 'Unread' : 'Read';
                  const tip = mode === 'all'
                    ? `Show all ${readCounts.total} pages`
                    : mode === 'unread'
                      ? `Show ${readCounts.unread} unread page${readCounts.unread === 1 ? '' : 's'}`
                      : `Show ${readCounts.read} read page${readCounts.read === 1 ? '' : 's'}`;
                  return (
                    <button
                      key={mode}
                      type="button"
                      className={`wiki-read-filter-pill${readFilter === mode ? ' is-active' : ''}`}
                      title={tip}
                      aria-pressed={readFilter === mode}
                      data-testid={`wiki-read-filter-${mode}`}
                      onClick={() => setReadFilter(mode)}
                    >
                      <span>{label}</span>
                      <span className="wiki-read-filter-count">{count}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            {searchOpen ? (
              <div className="documents-search-toolbar" role="search">
                <div className="documents-search-field">
                  <Search className="documents-search-field-icon" size={16} strokeWidth={1.75} aria-hidden />
                  <input
                    ref={searchInputRef}
                    type="search"
                    className="documents-search-input"
                    placeholder="Search titles and page text…"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                    aria-label="Search pages"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {filter ? (
                    <button type="button" className="btn icon documents-search-clear" title="Clear search" aria-label="Clear search" onClick={() => { setFilter(''); searchInputRef.current?.focus(); }}>
                      <X size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                  ) : null}
                </div>
                <span className="documents-search-count">{query ? `${visiblePages.length} found` : `${readFilteredPages.length} pages`}</span>
              </div>
            ) : null}
            {state == null ? (
              <div className="empty documents-catalogue-empty"><p>Loading pages…</p></div>
            ) : !state.ready ? (
              <div className="empty documents-catalogue-empty">
                <p>No vault yet.</p>
                <button type="button" className="btn primary" disabled={sending} onClick={() => void run({ action: 'init' })}>Initialize vault</button>
              </div>
            ) : (query || readFilter !== 'all') && visiblePages.length === 0 ? (
              <div className="empty documents-catalogue-empty">
                {query
                  ? 'No pages match.'
                  : readFilter === 'unread'
                    ? 'All pages are marked read.'
                    : 'No pages marked read yet.'}
              </div>
            ) : (
              <div
                className={`documents-catalogue-list${dropHighlight === '' ? ' is-drag-over' : ''}`}
                onContextMenu={(event) => {
                  if (event.target !== event.currentTarget) return;
                  openMenu(event, { kind: 'root', path: '' });
                }}
                onDragOver={(event) => {
                  if (event.target !== event.currentTarget) return;
                  allowDrop(event, '');
                }}
                onDragLeave={() => setDropHighlight((current) => (current === '' ? null : current))}
                onDrop={(event) => {
                  if (event.target !== event.currentTarget) return;
                  event.preventDefault();
                  const from = dragPathRef.current || event.dataTransfer.getData('text/plain');
                  clearDrag();
                  if (from) void moveEntry(from, '');
                }}
              >
                {query ? visiblePages.map((page) => {
                  const pRead = Boolean(page.ownerRead);
                  const pReadTip = pRead ? 'Marked as read — click to mark unread' : 'Mark page as read';
                  const pRel = page.agentRelevance ?? 'normal';
                  const pCls = pRel === 'ignore' ? ' is-agent-ignored' : pRel === 'high' ? ' is-agent-high' : pRel === 'low' ? ' is-agent-low' : '';
                  return (
                  <div
                    key={page.path}
                    className={`toolbar documents-doc-row documents-tree-row documents-search-row${selected?.path === page.path ? ' is-selected' : ''}${pRead ? ' is-owner-read' : ' is-owner-unread'}${pCls}`}
                    onContextMenu={(event) => openMenu(event, { kind: 'file', path: page.path })}
                  >
                    <button type="button" className="documents-doc-title documents-search-hit" title={page.path} onClick={() => openPage(page.path)}>
                      <DocumentFileTypeIcon filePath={page.path} size={22} />
                      <span className="documents-search-hit-text">
                        <span className="documents-search-hit-name">{page.title}</span>
                        <span className="documents-search-hit-path">{page.path}</span>
                      </span>
                    </button>
                    <div className="wiki-row-relevance-actions">
                      <button
                        type="button"
                        className={`wiki-row-read-btn${pRead ? ' is-active is-read' : ''}`}
                        title={pReadTip}
                        aria-label={pReadTip}
                        aria-pressed={pRead}
                        disabled={sending}
                        onClick={(event) => {
                          event.stopPropagation();
                          togglePageRead(page);
                        }}
                      >
                        {pRead ? <BookCheck size={13} strokeWidth={1.85} aria-hidden /> : <BookOpen size={13} strokeWidth={1.75} aria-hidden />}
                      </button>
                    </div>
                  </div>
                  );
                }) : renderTree(tree, 0)}
              </div>
            )}
          </div>
        </section>

        <div
          className="documents-split-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize pages and preview"
          aria-valuemin={SPLIT_LIST_MIN}
          aria-valuemax={SPLIT_LIST_MAX}
          aria-valuenow={Math.round(splitPercent)}
          tabIndex={0}
          onPointerDown={onSplitPointerDown}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            const next = clampSplit(splitPercentRef.current + (event.key === 'ArrowLeft' ? -2 : 2));
            splitPercentRef.current = next;
            setSplitPercent(next);
          }}
        />

        <aside className="panel panel-titled documents-preview-pane" aria-label="Page preview">
          <div className="panel-titlebar">
            <h3 className="documents-preview-heading">{selected?.title || selectedPotential?.title || 'Editor'}</h3>
            {selected || selectedPotential ? (
              <div className="toolbar icon-action-group" style={{ marginBottom: 0 }}>
                {selected ? (() => {
                  const selRead = Boolean(selected.ownerRead);
                  const readLabel = selRead
                    ? 'Marked as read — click to mark unread'
                    : 'Mark page as read';
                  const selRel = selected.agentRelevance ?? 'normal';
                  const selIgnored = selRel === 'ignore';
                  const selHigh = selRel === 'high';
                  const inheritedNote = selected.inheritedAgentRelevanceFrom ? ` (inherited from ${selected.inheritedAgentRelevanceFrom})` : '';
                  const ignoreLabel = selIgnored
                    ? `Human only${inheritedNote} — click to include for workforce`
                    : 'Mark page as human only (ignore by workforce)';
                  const highLabel = selHigh
                    ? `High workforce priority${inheritedNote} — click to reset to normal`
                    : 'Mark page as high priority for workforce';
                  return (
                    <>
                      <button
                        type="button"
                        className={`btn icon${selRead ? ' wiki-btn-read-active' : ''}`}
                        title={readLabel}
                        aria-label={readLabel}
                        aria-pressed={selRead}
                        data-testid="wiki-viewer-read-toggle"
                        disabled={!state?.ready || sending}
                        onClick={() => togglePageRead(selected)}
                      >
                        {selRead ? <BookCheck size={15} strokeWidth={1.85} aria-hidden /> : <BookOpen size={15} strokeWidth={1.75} aria-hidden />}
                      </button>
                      <button
                        type="button"
                        className={`btn icon${selIgnored ? ' wiki-btn-ignore-active' : ''}`}
                        title={ignoreLabel}
                        aria-label={ignoreLabel}
                        aria-pressed={selIgnored}
                        disabled={!state?.ready || sending}
                        onClick={() => togglePageIgnore(selected)}
                      >
                        {selIgnored ? <BotOff size={15} strokeWidth={1.75} aria-hidden /> : <Bot size={15} strokeWidth={1.75} aria-hidden />}
                      </button>
                      <button
                        type="button"
                        className={`btn icon${selHigh ? ' wiki-btn-high-active' : ''}`}
                        title={highLabel}
                        aria-label={highLabel}
                        aria-pressed={selHigh}
                        disabled={!state?.ready || sending}
                        onClick={() => {
                          if (selected.explicitAgentRelevance === 'high') setPageAgentRelevance(selected.path, null);
                          else if (selHigh) setPageAgentRelevance(selected.path, 'normal');
                          else setPageAgentRelevance(selected.path, 'high');
                        }}
                      >
                        <Sparkles size={15} strokeWidth={1.75} aria-hidden />
                      </button>
                    </>
                  );
                })() : null}
                <button type="button" className="btn icon" title="Open in Obsidian" aria-label="Open in Obsidian" disabled={!state?.ready || !selected} onClick={() => selected && void run({ action: 'openObsidian', file: selected.path })}>
                  <ExternalLink size={15} strokeWidth={1.75} aria-hidden />
                </button>
                <button type="button" className="btn icon" title="Reveal vault folder" aria-label="Reveal vault folder" disabled={!state?.ready || !selected} onClick={() => selected && void run({ action: 'reveal', file: selected.path })}>
                  <FolderOpen size={15} strokeWidth={1.75} aria-hidden />
                </button>
                <button type="button" className="btn icon" title="Close preview" aria-label="Close preview" onClick={() => setPreviewClosed(true)}>
                  <X size={15} strokeWidth={1.75} aria-hidden />
                </button>
              </div>
            ) : null}
          </div>
          <div className="panel-titled-body documents-preview-body">
            {selectedPotential ? (
              <div className="empty documents-preview-empty">
                <p>{selectedPotential.title} is linked, and the page does not exist yet.</p>
                <button type="button" className="btn primary" disabled={sending} onClick={() => void createNote(selectedPotential.relativePath)}>Create page</button>
              </div>
            ) : !selected ? (
              <div className="empty documents-preview-empty">Select a page to edit it here.</div>
            ) : mountedPreview !== selected.path ? (
              <div className="empty documents-preview-empty" />
            ) : (
              <MarkdownPreviewFrame
                key={selected.path}
                dataUrl={markdownDataUrl(selected.markdown || selected.body || '')}
                fileName={selected.path.split('/').pop() ?? selected.path}
                viewMode={viewMode}
                onViewModeChange={(mode) => setWikiView({ markdownViewMode: mode })}
                saveKey={selected.path}
                wordWrap={wordWrap}
                onWordWrapChange={setWordWrap}
                obsidian={obsidianCatalog}
                scrollHeading={followScroll ? `${followScroll.token}\u0000${followScroll.heading}` : null}
                onFollowWiki={(target, heading) => {
                  const resolved = resolveWikiTarget(target, obsidianCatalog.pages);
                  if (resolved.status === 'resolved' && resolved.kind === 'page') {
                    openPage(resolved.relativePath, heading);
                    return;
                  }
                  if (resolved.status === 'missing') flashStatus('That page is not in the vault.', 'warning');
                }}
                onCreateWikiPage={(relativePath) => { void createNote(relativePath); }}
                onAskCurator={(request) => {
                  void run({
                    action: 'draftMissingPage',
                    path: request.path,
                    source: selected.path,
                    link: request.link,
                    excerpt: request.excerpt,
                  });
                }}
                onSourceChange={(markdown) => setEditorDraft({ path: selected.path, markdown })}
                onSave={async (fileKey, text) => {
                  const result = await window.mmg.wiki.command({
                    action: 'savePage',
                    path: fileKey,
                    markdown: text,
                    expectedHash: pageHashes.current.get(fileKey),
                  });
                  if (!result.ok) {
                    flashStatus(result.message, 'warning');
                    return result;
                  }
                  const savedHash = (result as { hash?: string }).hash;
                  if (savedHash) pageHashes.current.set(fileKey, savedHash);
                  if (result.status && typeof result.status === 'object') await rememberStatus(result.status as WikiState);
                  return { ok: true };
                }}
              />
            )}
          </div>
        </aside>
      </div>
      )}

      {menu ? (
        <div className="wiki-menu-layer" onMouseDown={() => setMenu(null)} onContextMenu={(event) => { event.preventDefault(); setMenu(null); }}>
          <div className="wiki-context-menu" role="menu" style={{ top: menu.y, left: menu.x }} onMouseDown={(event) => event.stopPropagation()}>
            {(() => {
              const target = menu.target;
              const folder = target.kind === 'folder' ? target.path : target.kind === 'root' ? '' : parentFolder(target.path);
              const items: Array<{ label: string; run: () => void }> = [];
              if (target.kind !== 'potential') {
                items.push({ label: 'New note', run: () => askName({ mode: 'note', parent: folder, path: '', value: '', kind: 'root' }) });
                items.push({ label: 'New folder', run: () => askName({ mode: 'folder', parent: folder, path: '', value: '', kind: 'root' }) });
              }
              if (target.kind === 'folder') {
                const direct = directFolderRelevance(target.path);
                const effective = effectiveFolderRelevance(target.path);
                const inheritedFrom = effective && effective.fromFolder.toLowerCase() !== target.path.toLowerCase()
                  ? effective.fromFolder
                  : undefined;
                if (direct === 'ignore') {
                  items.push({ label: 'Include for workforce (clear ignore)', run: () => { setMenu(null); setFolderAgentRelevance(target.path, null); } });
                } else if (effective?.relevance === 'ignore' && inheritedFrom) {
                  items.push({ label: 'Override: include folder for workforce', run: () => { setMenu(null); setFolderAgentRelevance(target.path, 'normal'); } });
                } else {
                  items.push({ label: 'Human only (ignore folder & subfolders)', run: () => { setMenu(null); setFolderAgentRelevance(target.path, 'ignore'); } });
                }
                if (direct !== 'high') {
                  items.push({ label: 'Workforce priority: High (recursive)', run: () => { setMenu(null); setFolderAgentRelevance(target.path, 'high'); } });
                }
                if (direct !== 'low') {
                  items.push({ label: 'Workforce priority: Low (recursive)', run: () => { setMenu(null); setFolderAgentRelevance(target.path, 'low'); } });
                }
                if (direct) {
                  items.push({ label: 'Reset folder workforce rule', run: () => { setMenu(null); setFolderAgentRelevance(target.path, null); } });
                }
                const childFolders = directChildFolderPaths(catalogueTree, target.path);
                if (childFolders.length > 0) {
                  items.push({
                    label: 'Expand all',
                    run: () => {
                      setMenu(null);
                      setWikiView((prev) => ({ expandedFolderPaths: expandDirect(target.path, childFolders, prev.expandedFolderPaths ?? []) }));
                    },
                  });
                  items.push({
                    label: 'Collapse all',
                    run: () => {
                      setMenu(null);
                      setWikiView((prev) => ({ expandedFolderPaths: collapseDirect(target.path, childFolders, prev.expandedFolderPaths ?? []) }));
                    },
                  });
                }
              }
              if (target.kind === 'file') {
                const targetPage = pages.find((page) => page.path === target.path);
                if (targetPage) {
                  items.push({
                    label: targetPage.ownerRead ? 'Mark as unread' : 'Mark as read',
                    run: () => { setMenu(null); togglePageRead(targetPage); },
                  });
                  const effective = targetPage.agentRelevance ?? 'normal';
                  if (targetPage.explicitAgentRelevance === 'ignore') {
                    items.push({ label: 'Include for workforce (clear ignore)', run: () => { setMenu(null); setPageAgentRelevance(target.path, null); } });
                  } else if (effective === 'ignore' && targetPage.inheritedAgentRelevanceFrom) {
                    items.push({ label: 'Override: include page for workforce', run: () => { setMenu(null); setPageAgentRelevance(target.path, 'normal'); } });
                  } else {
                    items.push({ label: 'Human only (ignore by workforce)', run: () => { setMenu(null); setPageAgentRelevance(target.path, 'ignore'); } });
                  }
                  if (targetPage.explicitAgentRelevance !== 'high') {
                    items.push({ label: 'Workforce priority: High', run: () => { setMenu(null); setPageAgentRelevance(target.path, 'high'); } });
                  }
                  if (targetPage.explicitAgentRelevance !== 'low') {
                    items.push({ label: 'Workforce priority: Low', run: () => { setMenu(null); setPageAgentRelevance(target.path, 'low'); } });
                  }
                  if (targetPage.explicitAgentRelevance) {
                    items.push({ label: 'Reset page workforce rule (inherit)', run: () => { setMenu(null); setPageAgentRelevance(target.path, null); } });
                  }
                }
              }
              if (target.kind === 'potential') items.push({ label: 'Create page', run: () => { setMenu(null); void createNote(target.path); } });
              if (target.kind === 'file' || target.kind === 'folder') {
                const current = target.path.split('/').pop()?.replace(/\.md$/i, '') ?? '';
                items.push({ label: 'Rename', run: () => askName({ mode: 'rename', parent: parentFolder(target.path), path: target.path, value: current, kind: target.kind }) });
                items.push({ label: 'Delete', run: () => { setMenu(null); setPendingDelete(target); } });
                items.push({ label: 'Reveal', run: () => { setMenu(null); void run({ action: 'reveal', file: target.path }); } });
              }
              if (target.kind === 'file') items.push({ label: 'Open in Obsidian', run: () => { setMenu(null); void run({ action: 'openObsidian', file: target.path }); } });
              if (target.path) items.push({ label: 'Copy path', run: () => { setMenu(null); void navigator.clipboard.writeText(target.path).then(() => flashStatus('Path copied.', 'success')); } });
              return items.map((item) => (
                <button key={item.label} type="button" role="menuitem" onClick={item.run}>{item.label}</button>
              ));
            })()}
          </div>
        </div>
      ) : null}

      {nameRequest ? (
        <ModalBackdrop
          onClose={() => setNameRequest(null)}
          allowBackdropDismiss={nameValue === nameRequest.value}
          onBlockedDismiss={() => flashStatus('Clear the name or use Cancel.', 'warning')}
        >
          <form
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={nameRequest.mode === 'folder' ? 'New folder' : nameRequest.mode === 'rename' ? 'Rename' : 'New note'}
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => { event.preventDefault(); void submitName(); }}
          >
            <h2>{nameRequest.mode === 'folder' ? 'New folder' : nameRequest.mode === 'rename' ? 'Rename' : 'New note'}</h2>
            <label className="form-field">
              <span>Name</span>
              <input value={nameValue} autoFocus onChange={(event) => setNameValue(event.target.value)} />
            </label>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <button className="btn primary" type="submit" disabled={sending}>{nameRequest.mode === 'rename' ? 'Rename' : 'Create'}</button>
              <button className="btn" type="button" onClick={() => setNameRequest(null)}>Cancel</button>
            </div>
          </form>
        </ModalBackdrop>
      ) : null}

      {pendingDelete ? (
        <ModalBackdrop onClose={() => setPendingDelete(null)} allowBackdropDismiss>
          <div className="modal-dialog" role="dialog" aria-modal="true" aria-label="Delete" onClick={(event) => event.stopPropagation()}>
            <h2>Delete {pendingDelete.path.split('/').pop()}</h2>
            <p>This removes it from the vault. Links that pointed here stay in the other notes and become pages you can create.</p>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <button className="btn primary" type="button" disabled={sending} onClick={() => {
                const target = pendingDelete;
                setPendingDelete(null);
                void run({ action: 'deletePath', path: target.path }).then((ok) => {
                  if (ok && (selectedPath === target.path || shownPath === target.path)) {
                    setSelectedPath('');
                    setWikiView({ selectedPath: '' });
                  }
                });
              }}>Delete</button>
              <button className="btn" type="button" onClick={() => setPendingDelete(null)}>Cancel</button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}

      {addOpen ? (
        <ModalBackdrop
          onClose={() => setAddOpen(false)}
          allowBackdropDismiss={!addDirty}
          onBlockedDismiss={() => flashStatus('Clear the source fields or use Close. The form is still open.', 'warning')}
        >
          <form
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Add a source"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              void run({ action: 'ingestText', title: sourceTitle, text: sourceText }).then((ok) => {
                if (ok) {
                  setSourceTitle('');
                  setSourceText('');
                  setAddOpen(false);
                }
              });
            }}
          >
            <h2>Add a source</h2>
            <label className="form-field">
              <span>Title</span>
              <input value={sourceTitle} onChange={(event) => setSourceTitle(event.target.value)} />
            </label>
            <label className="form-field">
              <span>Text</span>
              <textarea value={sourceText} onChange={(event) => setSourceText(event.target.value)} rows={5} />
            </label>
            <label className="form-field">
              <span>Public URL</span>
              <input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://" />
            </label>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <button className="btn primary" type="submit" disabled={sending}>File text for review</button>
              <button className="btn" type="button" disabled={sending || !sourceUrl.trim()} onClick={() => void run({ action: 'ingestUrl', url: sourceUrl }).then((ok) => { if (ok) { setSourceUrl(''); setAddOpen(false); } })}>Ingest URL</button>
              <button className="btn" type="button" disabled={sending || !state?.ready} onClick={() => void window.mmg.shell.pickFiles({
                title: 'Ingest into the wiki',
                filters: [{ name: 'Sources', extensions: ['pdf', 'docx', 'txt', 'md', 'html'] }],
              }).then((files) => { const file = files[0]; if (file) return run({ action: 'ingestFile', path: file }).then((ok) => { if (ok) setAddOpen(false); }); return undefined; })}>Pick a file</button>
              <button className="btn" type="button" disabled={sending || !state?.ready} onClick={() => void window.mmg.shell.pickDirectory({ title: 'Register an existing vault' }).then((folder) => { if (folder) return run({ action: 'registerVault', path: folder }).then((ok) => { if (ok) setAddOpen(false); }); return undefined; })}>Register vault</button>
              <button className="btn" type="button" data-testid="wiki-ingest-context-seeds" disabled={sending || !state?.ready} onClick={() => void run({ action: 'ingestContextSeeds' }).then((ok) => { if (ok) setAddOpen(false); })}>Grasp Context Seeds</button>
              <button className="btn" type="button" onClick={() => setAddOpen(false)}>Close</button>
            </div>
          </form>
        </ModalBackdrop>
      ) : null}

      {curatorOpen ? (
        <ModalBackdrop
          onClose={() => setCuratorOpen(false)}
          allowBackdropDismiss={draft.trim().length === 0}
          onBlockedDismiss={() => flashStatus('Clear the message or use Close. The note is still open.', 'warning')}
        >
          <div className="modal-dialog wiki-curator-dialog" role="dialog" aria-modal="true" aria-label="Knowledge Curator" onClick={(event) => event.stopPropagation()}>
            <div className="panel-titlebar">
              <h2 style={{ margin: 0 }}>{curatorLabel}</h2>
              <button type="button" className="btn icon" title="Close" aria-label="Close" onClick={() => setCuratorOpen(false)}><X size={15} strokeWidth={1.75} aria-hidden /></button>
            </div>
            {curator && bench ? (
              <AgentWorkbench
                variant="embedded"
                employeeTitle={curatorLabel}
                employeeId={curator.id}
                modelId={curator.preferredModelId}
                events={bench.events}
                intents={bench.intents}
                openTask={bench.assignment}
                peers={[]}
                copilot={desk?.copilot}
                sending={sending}
                draft={draft}
                onDraft={setDraft}
                onSend={() => { void ask(); }}
                onReport={() => undefined}
                onSelectPeer={() => undefined}
                onCommand={async (input) => {
                  const result = await window.mmg.workforce.command(input);
                  flashStatus(result.ok ? result.message ?? 'Saved.' : result.message, result.ok ? 'success' : 'warning');
                  if (result.ok) await refresh();
                  return result.ok;
                }}
              />
            ) : (
              <div className="empty documents-preview-empty">
                <p>The curator is a Workforce employee.</p>
                <button type="button" className="btn primary" disabled={sending} onClick={() => void window.mmg.workforce.command({ action: 'applyTemplate', templateKey: 'knowledge_curator', staff: true }).then((result) => { flashStatus(result.ok ? result.message ?? 'Curator staffed.' : result.message, result.ok ? 'success' : 'warning'); void refresh(); })}>Staff curator</button>
              </div>
            )}
            {bench?.events.some((event) => event.category === 'reply') ? (
              <button type="button" className="btn" disabled={sending} onClick={() => {
                const reply = [...(bench?.events ?? [])].reverse().find((item) => item.category === 'reply');
                void run({ action: 'fileAnswer', title: draft.trim() || reply?.title || 'Answer', body: reply?.title || draft.trim(), assignmentId: bench?.assignment?.id });
              }}>File this answer</button>
            ) : null}
          </div>
        </ModalBackdrop>
      ) : null}

      {checksOpen ? (
        <ModalBackdrop onClose={() => setChecksOpen(false)} allowBackdropDismiss>
          <div className="modal-dialog" role="dialog" aria-modal="true" aria-label="Wiki checks" onClick={(event) => event.stopPropagation()}>
            <div className="wiki-actions-head">
              <h2>Checks</h2>
              <button type="button" className="btn icon" title="Close" aria-label="Close" onClick={() => setChecksOpen(false)}>
                <X size={15} strokeWidth={1.75} aria-hidden />
              </button>
            </div>
            <p className="page-sub" style={{ marginTop: 0 }}>
              Looks for broken links, pages nothing points to, a catalogue that has fallen behind, and research notes that state a fact without saying where it came from. A page that describes Control Centre is not asked for a source.
            </p>
            {findings.length === 0 ? <p>Nothing needs attention.</p> : (
              <ul>
                {findings.map((finding) => {
                  const title = pages.find((page) => page.path === finding.path)?.title;
                  return <li key={`${finding.path}-${finding.message}`}><strong>{title ?? finding.path}</strong> — {finding.message}</li>;
                })}
              </ul>
            )}
          </div>
        </ModalBackdrop>
      ) : null}

      {resultText ? (
        <ModalBackdrop onClose={() => setResultText('')} allowBackdropDismiss>
          <div className="modal-dialog" role="dialog" aria-modal="true" aria-label="Vault result" onClick={(event) => event.stopPropagation()}>
            <h2>Result</h2>
            <pre style={{ whiteSpace: 'pre-wrap' }}>{resultText}</pre>
            <button type="button" className="btn" onClick={() => setResultText('')}>Close</button>
          </div>
        </ModalBackdrop>
      ) : null}

      {reviewOpen ? (
        <ModalBackdrop
          onClose={() => { setReviewOpen(false); setReviewId(''); }}
          allowBackdropDismiss={note.trim().length === 0}
          onBlockedDismiss={() => flashStatus('Clear the note or use the X. The decision is still open.', 'warning')}
        >
          <div className="modal-dialog wiki-review-dialog" role="dialog" aria-modal="true" aria-label="Review" onClick={(event) => event.stopPropagation()}>
            <div className="wiki-actions-head">
              <h2>Review</h2>
              <button type="button" className="btn icon" title="Close" aria-label="Close" onClick={() => { setReviewOpen(false); setReviewId(''); }}>
                <X size={15} strokeWidth={1.75} aria-hidden />
              </button>
            </div>
            {pending.length === 0 ? (
              <p>Nothing is waiting. A source you add, or pages the curator prepares, show up here first. The vault changes only when you approve.</p>
            ) : (
              <>
                <div className="wiki-review-list" role="listbox" aria-label="Change sets waiting">
                  {pending.map((item) => (
                    <button key={item.id} type="button" className={`btn${item.id === proposal?.id ? ' primary' : ''}`} onClick={() => { setReviewId(item.id); setNote(''); }}>
                      {item.summary}
                    </button>
                  ))}
                </div>
                {proposal ? (
                  <>
                    <p className="page-sub">These pages are not in the vault yet.</p>
                    <ul>
                      {(proposal.pages ?? []).map((page) => <li key={page.relativePath}>{page.relativePath}</li>)}
                    </ul>
                    <label className="form-field">
                      <span>Note, if you are sending it back</span>
                      <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
                    </label>
                    <div className="toolbar" style={{ marginBottom: 0 }}>
                      <button className="btn primary" type="button" disabled={sending} onClick={() => { const id = proposal.id; setReviewOpen(false); setReviewId(''); void run({ action: 'approve', proposalId: id }); }}>Approve</button>
                      <button className="btn" type="button" disabled={sending} onClick={() => { const id = proposal.id; setReviewOpen(false); setReviewId(''); void run({ action: 'reject', proposalId: id }); }}>Reject</button>
                      <button className="btn" type="button" disabled={sending} onClick={() => void run({ action: 'revise', proposalId: proposal.id, note }).then(() => setNote(''))}>Save note</button>
                    </div>
                  </>
                ) : null}
              </>
            )}
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
