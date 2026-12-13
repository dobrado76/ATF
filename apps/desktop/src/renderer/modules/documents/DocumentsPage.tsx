import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  Link2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DocumentCategoryDto,
  DocumentsCatalogueDto,
  DocumentsTreeNodeDto,
  LocalFilePreviewDto,
} from '../../../shared/contracts';
import { DocxPreviewFrame } from '../../components/DocxPreviewFrame';
import { DocumentFileTypeIcon } from '../../components/DocumentFileTypeIcon';
import { ExplorerFolderIcon } from '../../components/ExplorerFolderIcon';
import { HtmlPreviewFrame } from '../../components/HtmlPreviewFrame';
import { ImagePreviewFrame } from '../../components/ImagePreviewFrame';
import { MarkdownPreviewFrame } from '../../components/MarkdownPreviewFrame';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { PageTitle } from '../../components/PageTitle';
import { PdfPreviewFrame } from '../../components/PdfPreviewFrame';
import { PlainTextPreviewFrame } from '../../components/PlainTextPreviewFrame';
import type { SourceLanguage } from '../../components/sourceLanguage';
import { PsdPreviewFrame } from '../../components/PsdPreviewFrame';
import {
  DEFAULT_DOCUMENTS_VIEW,
  usePersistedView,
} from '../../hooks/usePersistedView';
import {
  documentLinkKey,
  encodeDocumentLinkValue,
  newAssetLinkId,
  parseAssetLinks,
  parseDocumentLinkValue,
} from '../../lib/assetLinks';
import { hasMmg } from '../../mmg/api';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import {
  DocumentAdsStatusStrip,
} from './DocumentAdsPanel';
import {
  ancestorFolderKeys,
  collectFolderRelativePaths,
  filterDocumentSearchHits,
  findDocumentNode,
  flattenDocumentFiles,
  folderKey,
  noteFolderDiscovery,
  searchHitSecondaryLine,
  type DocumentSearchHit,
  type DocumentSearchScope,
} from './documentsSearch';

function emptyCatalogue(): DocumentsCatalogueDto {
  return {
    $schema: 'mmg://schemas/documents-catalogue/2.0.0',
    schemaVersion: '2.0.0',
    categories: [],
  };
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const SPLIT_LIST_MIN = 25;
const SPLIT_LIST_MAX = 70;

function clampSplitListPercent(value: number): number {
  if (!Number.isFinite(value)) return 42;
  return Math.min(SPLIT_LIST_MAX, Math.max(SPLIT_LIST_MIN, Math.round(value * 10) / 10));
}

function displayName(node: DocumentsTreeNodeDto): string {
  return node.title?.trim() || node.name;
}

/** On-disk basename from relative path — never the cosmetic overlay title. */
function diskBaseNameFromRelative(relativePath: string, fallback = ''): string {
  const normalised = relativePath.replace(/\\/g, '/').replace(/\/+$/, '');
  if (!normalised) return fallback;
  const slash = normalised.lastIndexOf('/');
  return (slash >= 0 ? normalised.slice(slash + 1) : normalised) || fallback;
}

/** Nesting indent per depth — icons (folder + file) share the same column. */
const TREE_INDENT_PX = 24;

type NameDialog =
  | { kind: 'category'; value: string; rootFolder: string }
  | { kind: 'rename-cat'; value: string; rootFolder: string }
  | { kind: 'folder'; parentRelativePath: string; value: string }
  | { kind: 'rename-entry'; entryId: string; value: string; categoryId?: string }
  | {
      kind: 'rename-disk';
      relativePath: string;
      value: string;
      itemKind: 'file' | 'folder';
    };

type ConfirmDialog = {
  message: string;
  action: () => void | Promise<void>;
};

type LinkAssetDialog = {
  categoryId: string;
  entryId: string;
  defaultLabel: string;
  assetId: string;
  label: string;
};

type PropertiesDialog = {
  name: string;
  kind: 'file' | 'folder';
  absolutePath: string;
  relativePath: string;
  sizeBytes: number | null;
  createdAt: string | null;
  modifiedAt: string | null;
  accessedAt: string | null;
};

function nameDialogKey(d: NameDialog): string {
  if (d.kind === 'category' || d.kind === 'rename-cat') {
    return `${d.kind}|${d.value}|${d.rootFolder}`;
  }
  if (d.kind === 'folder') return `${d.kind}|${d.parentRelativePath}|${d.value}`;
  if (d.kind === 'rename-entry') {
    return `${d.kind}|${d.entryId}|${d.categoryId ?? ''}|${d.value}`;
  }
  return `${d.kind}|${d.relativePath}|${d.itemKind}|${d.value}`;
}

function linkAssetDialogKey(d: LinkAssetDialog): string {
  return `${d.assetId}|${d.label}`;
}

function isCodePreview(kind: string): kind is 'text' | 'json' | 'css' | 'xml' | 'csv' | 'javascript' {
  return kind === 'text' || kind === 'json' || kind === 'css' || kind === 'xml' || kind === 'csv' || kind === 'javascript';
}

function codeLanguage(kind: 'text' | 'json' | 'css' | 'xml' | 'csv' | 'javascript'): SourceLanguage {
  return kind === 'text' ? 'text' : kind;
}

/**
 * Folder-backed Documents explorer: category rootFolder is authoritative;
 * catalogue stores overlay metadata (title, hidden, fingerprints).
 */
export function DocumentsPage() {
  const assets = useAppStore((s) => s.assets);
  const [searchParams, setSearchParams] = useSearchParams();
  const openDoc = searchParams.get('open');
  const [catalogue, setCatalogue] = useState<DocumentsCatalogueDto>(emptyCatalogue);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tree, setTree] = useState<DocumentsTreeNodeDto[]>([]);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const treeCategoryRef = useRef<string | null>(null);
  const loadTokenRef = useRef(0);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [selectedAbs, setSelectedAbs] = useState<string | null>(null);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [selectedName, setSelectedName] = useState<string>('');
  const [preview, setPreview] = useState<LocalFilePreviewDto | null>(null);
  const textRevisionRef = useRef<{ path: string; revision?: string }>({ path: '' });
  const [previewBusy, setPreviewBusy] = useState(false);
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [nameDialogBaseline, setNameDialogBaseline] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialog | null>(null);
  const [linkAssetDialog, setLinkAssetDialog] = useState<LinkAssetDialog | null>(null);
  const [linkAssetBaseline, setLinkAssetBaseline] = useState<string | null>(null);
  const [propertiesDialog, setPropertiesDialog] = useState<PropertiesDialog | null>(null);
  const [linkedDocAssets, setLinkedDocAssets] = useState<Map<string, string[]>>(() => new Map());
  const [dragPath, setDragPath] = useState<string | null>(null);
  const [dropHighlight, setDropHighlight] = useState<string | null>(null);
  const [searchScope, setSearchScope] = useState<DocumentSearchScope | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCaseSensitive, setSearchCaseSensitive] = useState(false);
  const [searchIndex, setSearchIndex] = useState<
    Array<{ categoryId: string; categoryTitle: string; files: DocumentsTreeNodeDto[] }>
  >([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [documentsView, setDocumentsView, , documentsViewReady] = usePersistedView(
    'documentsView',
    DEFAULT_DOCUMENTS_VIEW,
  );
  const splitRef = useRef<HTMLDivElement | null>(null);
  const splitPercentRef = useRef(DEFAULT_DOCUMENTS_VIEW.splitListPercent);
  const [splitDragging, setSplitDragging] = useState(false);
  const [splitDragPercent, setSplitDragPercent] = useState<number | null>(null);

  const splitListPercent = clampSplitListPercent(
    splitDragPercent ?? documentsView.splitListPercent ?? DEFAULT_DOCUMENTS_VIEW.splitListPercent,
  );
  splitPercentRef.current = splitListPercent;

  const collapsedFolders = useMemo(
    () => new Set((documentsView.collapsedFolderPaths ?? []).map(folderKey)),
    [documentsView.collapsedFolderPaths],
  );
  const wordWrap = documentsView.wordWrap !== false;
  const showHidden = Boolean(documentsView.showHidden);
  const markdownViewMode =
    documentsView.markdownViewMode === 'source' ? 'source' : 'preview';
  const htmlViewMode = documentsView.htmlViewMode === 'source' ? 'source' : 'preview';

  const active = useMemo(
    () => catalogue.categories.find((c) => c.id === activeId) ?? null,
    [catalogue, activeId],
  );

  const openNameDialog = (next: NameDialog) => {
    setNameDialogBaseline(nameDialogKey(next));
    setNameDialog(next);
  };

  const closeNameDialog = () => {
    setNameDialog(null);
    setNameDialogBaseline(null);
  };

  const closeLinkAssetDialog = () => {
    setLinkAssetDialog(null);
    setLinkAssetBaseline(null);
  };

  const selectCategory = (id: string | null) => {
    setSearchScope(null);
    setSearchQuery('');
    setSearchIndex([]);
    setActiveId(id);
    setDocumentsView({ selectedCategoryId: id, selectedRelativePath: null });
    setSelectedPath(null);
    setSelectedAbs(null);
    setSelectedEntryId(null);
    setSelectedName('');
    setPreview(null);
  };

  const clearPreview = () => {
    setSelectedPath(null);
    setSelectedAbs(null);
    setSelectedEntryId(null);
    setSelectedName('');
    setPreview(null);
    setPreviewBusy(false);
    setDocumentsView({ selectedRelativePath: null });
  };

  const reloadCatalogue = async () => {
    if (!hasMmg()) {
      setCatalogue(emptyCatalogue());
      setTree([]);
      return;
    }
    const next = await window.mmg.documents.get();
    setCatalogue(next);
    const preferred = documentsView.selectedCategoryId;
    if (preferred && next.categories.some((c) => c.id === preferred)) {
      setActiveId(preferred);
      return;
    }
    if (preferred && !next.categories.some((c) => c.id === preferred)) {
      const fallback = next.categories[0]?.id ?? null;
      selectCategory(fallback);
      return;
    }
    setActiveId((prev) => {
      if (prev && next.categories.some((c) => c.id === prev)) return prev;
      return next.categories[0]?.id ?? null;
    });
  };

  const scanActive = async (
    categoryId: string | null = activeId,
    opts?: { background?: boolean },
  ) => {
    if (!categoryId || !hasMmg()) {
      setTree([]);
      treeCategoryRef.current = null;
      return;
    }
    const token = ++loadTokenRef.current;
    let hasVisibleTree = treeCategoryRef.current === categoryId;

    // Prefer cache unless this is an explicit background refresh for the open tree.
    if (!(opts?.background && hasVisibleTree)) {
      const cached = await window.mmg.documents.getCategoryTree(categoryId, showHidden);
      if (token !== loadTokenRef.current) return;
      if (cached.ok) {
        setCatalogue(cached.catalogue);
        setTree(cached.tree);
        treeCategoryRef.current = categoryId;
        hasVisibleTree = true;
      }
    }

    if (hasVisibleTree) setRefreshing(true);
    else setBusy(true);

    try {
      const result = await window.mmg.documents.scanCategory(categoryId, showHidden);
      if (token !== loadTokenRef.current) return;
      if (!result.ok) {
        flashStatus(result.message, 'warning');
        if (!hasVisibleTree) {
          setTree([]);
          treeCategoryRef.current = null;
        }
        return;
      }
      setCatalogue(result.catalogue);
      setTree(result.tree);
      treeCategoryRef.current = categoryId;
    } finally {
      if (token === loadTokenRef.current) {
        setBusy(false);
        setRefreshing(false);
      }
    }
  };

  const selectedPathRef = useRef(selectedPath);
  selectedPathRef.current = selectedPath;
  const selectedAbsRef = useRef(selectedAbs);
  selectedAbsRef.current = selectedAbs;
  const selectFileRef = useRef<(node: DocumentsTreeNodeDto) => Promise<void>>(async () => {});

  const buildSearchIndex = async (scope: DocumentSearchScope) => {
    if (!hasMmg()) {
      setSearchIndex([]);
      return;
    }
    setSearchBusy(true);
    try {
      const targets =
        scope.kind === 'all'
          ? catalogue.categories
          : catalogue.categories.filter((c) => c.id === scope.categoryId);
      const next: Array<{
        categoryId: string;
        categoryTitle: string;
        files: DocumentsTreeNodeDto[];
      }> = [];
      let latestCatalogue: DocumentsCatalogueDto | null = null;
      for (const cat of targets) {
        if (!cat.rootFolder?.trim()) continue;
        const result = await window.mmg.documents.scanCategory(cat.id, showHidden);
        if (!result.ok) {
          flashStatus(result.message, 'warning');
          continue;
        }
        latestCatalogue = result.catalogue;
        const title =
          result.catalogue.categories.find((c) => c.id === cat.id)?.title ?? cat.title;
        next.push({
          categoryId: cat.id,
          categoryTitle: title,
          files: flattenDocumentFiles(result.tree),
        });
        if (cat.id === activeId) {
          setTree(result.tree);
        }
      }
      if (latestCatalogue) setCatalogue(latestCatalogue);
      setSearchIndex(next);
    } finally {
      setSearchBusy(false);
    }
  };

  const openSearch = (scope: DocumentSearchScope) => {
    setSearchScope(scope);
    setSearchQuery('');
    setSearchCaseSensitive(false);
    void buildSearchIndex(scope);
    requestAnimationFrame(() => searchInputRef.current?.focus());
  };

  const closeSearch = () => {
    setSearchScope(null);
    setSearchQuery('');
    setSearchIndex([]);
    setSearchBusy(false);
  };

  const searchHits = useMemo(() => {
    if (!searchScope) return [] as DocumentSearchHit[];
    return filterDocumentSearchHits(searchIndex, searchQuery, searchCaseSensitive);
  }, [searchScope, searchIndex, searchQuery, searchCaseSensitive]);

  const searchScopeLabel = useMemo(() => {
    if (!searchScope) return '';
    if (searchScope.kind === 'all') return 'All documents';
    const cat = catalogue.categories.find((c) => c.id === searchScope.categoryId);
    return cat ? `In “${cat.title}”` : 'This category';
  }, [searchScope, catalogue.categories]);

  useEffect(() => {
    if (!documentsViewReady) return;
    void reloadCatalogue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentsViewReady]);

  useEffect(() => {
    if (!documentsViewReady) return;
    const folderPaths = collectFolderRelativePaths(tree);
    setDocumentsView((prev) => noteFolderDiscovery(prev, folderPaths));
  }, [documentsViewReady, tree]);

  useEffect(() => {
    if (!documentsViewReady || !openDoc || !hasMmg()) return;
    let cancelled = false;
    void (async () => {
      const resolved = await window.mmg.documents.resolveEntryLink(openDoc);
      if (cancelled) return;
      if (!resolved.ok) {
        flashStatus(resolved.message || 'Could not open that document', 'error');
        setSearchParams({}, { replace: true });
        return;
      }
      setSearchScope(null);
      setSearchQuery('');
      setSearchIndex([]);
      setDocumentsView({
        selectedCategoryId: resolved.categoryId,
        selectedRelativePath: resolved.relativePath,
      });
      setActiveId(resolved.categoryId);
      setSearchParams({}, { replace: true });
    })();
    return () => {
      cancelled = true;
    };
    // setDocumentsView is a new function each render; openDoc is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentsViewReady, openDoc]);

  useEffect(() => {
    if (!documentsViewReady || searchScope || openDoc) return;
    const wanted = documentsView.selectedRelativePath;
    if (!wanted) return;
    const node = findDocumentNode(tree, wanted);
    if (!node) return;
    const parents = new Set(ancestorFolderKeys(node.relativePath));
    if (node.kind === 'folder') parents.add(folderKey(node.relativePath));
    setDocumentsView((prev) => {
      const collapsed = (prev.collapsedFolderPaths ?? []).map(folderKey);
      const next = collapsed.filter((path) => !parents.has(path));
      if (next.length === collapsed.length) return null;
      return { collapsedFolderPaths: next };
    });
    if (selectedPathRef.current && folderKey(selectedPathRef.current) === folderKey(node.relativePath)) return;
    if (node.kind === 'file') {
      void selectFileRef.current(node);
      return;
    }
    setSelectedPath(node.relativePath);
    setSelectedAbs(node.absolutePath);
    setSelectedEntryId(node.entryId ?? null);
    setSelectedName(displayName(node));
    setPreview(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentsViewReady, openDoc, searchScope, tree, documentsView.selectedRelativePath]);

  useEffect(() => {
    if (!selectedPath) return;
    const row = document.querySelector('.documents-tree-row.is-selected');
    row?.scrollIntoView({ block: 'nearest' });
  }, [selectedPath, tree]);

  const refreshDocumentLinkIndex = async () => {
    if (!hasMmg()) {
      setLinkedDocAssets(new Map());
      return;
    }
    const linked = new Map<string, string[]>();
    for (const asset of assets) {
      const detail = await window.mmg.entities.get(asset.id);
      if (!detail) continue;
      for (const link of parseAssetLinks(detail.record.links)) {
        if (link.kind !== 'document') continue;
        const parsed = parseDocumentLinkValue(link.value);
        if (!parsed) continue;
        const key = documentLinkKey(parsed.categoryId, parsed.entryId);
        const ids = linked.get(key) ?? [];
        if (!ids.includes(asset.id)) ids.push(asset.id);
        linked.set(key, ids);
      }
    }
    setLinkedDocAssets(linked);
  };

  useEffect(() => {
    void refreshDocumentLinkIndex();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assets]);

  useEffect(() => {
    if (!hasMmg()) return;
    return window.mmg.onDocumentsFsChanged((payload) => {
      const ids = payload.categoryIds ?? [];
      if (ids.length === 0) return;
      if (searchScope) {
        const relevant =
          searchScope.kind === 'all' ||
          (searchScope.kind === 'category' && ids.includes(searchScope.categoryId));
        if (relevant) void buildSearchIndex(searchScope);
        return;
      }
      if (activeId && ids.includes(activeId)) {
        void scanActive(activeId, { background: true });
        const abs = selectedAbsRef.current;
        if (abs) {
          void window.mmg.shell.previewLocalFile(abs).then((result) => {
            if (selectedAbsRef.current !== abs || !result.ok) return;
            setPreview((current) => (current && current.ok && current.dataUrl === result.dataUrl ? current : result));
          });
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, searchScope, showHidden]);

  useEffect(() => {
    const preferred = documentsView.selectedCategoryId;
    if (!preferred) return;
    if (!catalogue.categories.some((c) => c.id === preferred)) return;
    setActiveId((prev) => (prev === preferred ? prev : preferred));
  }, [documentsView.selectedCategoryId, catalogue.categories]);

  useEffect(() => {
    if (searchScope) {
      void buildSearchIndex(searchScope);
      return;
    }
    void scanActive(activeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, showHidden]);

  useEffect(() => {
    if (!searchScope) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchScope]);

  const persistCatalogue = async (next: DocumentsCatalogueDto) => {
    setBusy(true);
    try {
      const result = await window.mmg.documents.save(next);
      if (!result.ok) {
        flashStatus(result.message, 'error');
        return false;
      }
      setCatalogue(result.catalogue);
      flashStatus('Documents saved.', 'success');
      return true;
    } finally {
      setBusy(false);
    }
  };

  const onSplitPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const splitEl = splitRef.current;
    if (!splitEl) return;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    setSplitDragging(true);
    const updateFromClientX = (clientX: number) => {
      const rect = splitEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const next = clampSplitListPercent(((clientX - rect.left) / rect.width) * 100);
      splitPercentRef.current = next;
      setSplitDragPercent(next);
    };
    updateFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = (ev: PointerEvent) => {
      handle.releasePointerCapture(ev.pointerId);
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      setDocumentsView({ splitListPercent: splitPercentRef.current });
      setSplitDragPercent(null);
      setSplitDragging(false);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };

  const toggleFolder = (relativePath: string) => {
    const key = folderKey(relativePath);
    setDocumentsView((prev) => {
      const ids = new Set((prev.collapsedFolderPaths ?? []).map(folderKey));
      if (ids.has(key)) ids.delete(key);
      else ids.add(key);
      return { collapsedFolderPaths: [...ids] };
    });
  };

  const selectFile = async (node: DocumentsTreeNodeDto) => {
    if (node.kind !== 'file') return;
    setSelectedPath(node.relativePath);
    setSelectedAbs(node.absolutePath);
    setSelectedEntryId(node.entryId ?? null);
    setSelectedName(displayName(node));
    setDocumentsView({ selectedRelativePath: node.relativePath });
    setPreview(null);
    setPreviewBusy(true);
    try {
      const result = await window.mmg.shell.previewLocalFile(node.absolutePath);
      setPreview(result);
      textRevisionRef.current = {
        path: node.absolutePath,
        revision: result.ok ? result.revision : undefined,
      };
      if (!result.ok && !result.unsupported) flashStatus(result.message, 'error');
    } finally {
      setPreviewBusy(false);
    }
  };
  selectFileRef.current = selectFile;

  const selectSearchHit = async (hit: DocumentSearchHit) => {
    if (hit.categoryId !== activeId) {
      setActiveId(hit.categoryId);
      setDocumentsView({ selectedCategoryId: hit.categoryId });
    }
    await selectFile(hit.node);
  };

  const refreshCatalogue = () => {
    if (searchScope) void buildSearchIndex(searchScope);
    else void scanActive();
  };

  const isDocumentLinked = (categoryId: string, entryId: string | undefined) =>
    Boolean(entryId && linkedDocAssets.has(documentLinkKey(categoryId, entryId)));

  const removeDocumentAssetLink = async (categoryId: string, entryId: string) => {
    const assetIds = linkedDocAssets.get(documentLinkKey(categoryId, entryId)) ?? [];
    if (assetIds.length === 0) {
      flashStatus('That document is not linked to an asset.', 'warning');
      return;
    }
    if (!window.confirm('Remove this document link from the asset?')) return;
    setBusy(true);
    try {
      for (const assetId of assetIds) {
        const detail = await window.mmg.entities.get(assetId);
        if (!detail) {
          flashStatus('Asset not found', 'error');
          return;
        }
        const nextLinks = parseAssetLinks(detail.record.links).filter((link) => {
          if (link.kind !== 'document') return true;
          const parsed = parseDocumentLinkValue(link.value);
          return !(parsed && parsed.categoryId === categoryId && parsed.entryId === entryId);
        });
        const result = await window.mmg.entities.save({
          id: assetId,
          record: { ...detail.record, links: nextLinks.length ? nextLinks : null },
          expectedRevision: detail.revision,
        });
        if (!result.ok) {
          flashStatus(result.message ?? 'Save failed', 'error');
          return;
        }
      }
      flashStatus('Document link removed.', 'success');
      await refreshDocumentLinkIndex();
    } finally {
      setBusy(false);
    }
  };

  const openCreateDocumentAssetLink = (node: DocumentsTreeNodeDto, categoryId: string) => {
    if (!node.entryId) {
      flashStatus('Refresh the category so this item has a catalogue entry id.', 'warning');
      return;
    }
    if (isDocumentLinked(categoryId, node.entryId)) {
      flashStatus('An Asset Link of type Document already exists for this item.', 'warning');
      return;
    }
    if (assets.length === 0) {
      flashStatus('Create an asset first, then attach a Document link to it.', 'warning');
      return;
    }
    const defaultLabel = displayName(node);
    const next: LinkAssetDialog = {
      categoryId,
      entryId: node.entryId,
      defaultLabel,
      assetId: assets[0]!.id,
      label: defaultLabel,
    };
    setLinkAssetBaseline(linkAssetDialogKey(next));
    setLinkAssetDialog(next);
  };

  const submitLinkAssetDialog = async () => {
    if (!linkAssetDialog) return;
    const assetId = linkAssetDialog.assetId.trim();
    if (!assetId) {
      flashStatus('Select an asset.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const detail = await window.mmg.entities.get(assetId);
      if (!detail) {
        flashStatus('Asset not found', 'error');
        return;
      }
      const links = parseAssetLinks(detail.record.links);
      const value = encodeDocumentLinkValue(linkAssetDialog.categoryId, linkAssetDialog.entryId);
      if (
        links.some(
          (l) =>
            l.kind === 'document' &&
            parseDocumentLinkValue(l.value)?.entryId === linkAssetDialog.entryId &&
            parseDocumentLinkValue(l.value)?.categoryId === linkAssetDialog.categoryId,
        )
      ) {
        flashStatus('An Asset Link of type Document already exists for this item.', 'warning');
        closeLinkAssetDialog();
        setLinkAssetBaseline(null);
        await refreshDocumentLinkIndex();
        return;
      }
      const label = linkAssetDialog.label.trim() || linkAssetDialog.defaultLabel;
      const nextLinks = [
        ...links,
        {
          id: newAssetLinkId(),
          kind: 'document' as const,
          value,
          label,
        },
      ];
      const result = await window.mmg.entities.save({
        id: assetId,
        record: { ...detail.record, links: nextLinks },
        expectedRevision: detail.revision,
      });
      if (!result.ok) {
        flashStatus(result.message ?? 'Save failed', 'error');
        return;
      }
      flashStatus('Document Asset Link created.', 'success');
      closeLinkAssetDialog();
      await refreshDocumentLinkIndex();
    } finally {
      setBusy(false);
    }
  };

  const openSelectedExternally = async () => {
    if (!selectedAbs) return;
    const opened = await window.mmg.shell.openAbsolute(selectedAbs);
    if (!opened.ok) flashStatus(opened.message ?? 'Could not open file', 'error');
    else if (opened.message) flashStatus(opened.message, 'info');
  };

  const saveDocumentText = async (fileKey: string, text: string) => {
    const expected = textRevisionRef.current.path === fileKey ? textRevisionRef.current.revision : undefined;
    const result = await window.mmg.documents.writeTextFile(fileKey, text, expected);
    if (result.ok && result.revision) textRevisionRef.current = { path: fileKey, revision: result.revision };
    if (!result.ok) flashStatus(result.message, 'warning');
    return result;
  };

  const submitNameDialog = async () => {
    if (!nameDialog || !nameDialog.value.trim()) {
      flashStatus(
        nameDialog?.kind === 'rename-disk' || nameDialog?.kind === 'folder'
          ? 'Enter a name.'
          : 'Enter a title.',
        'warning',
      );
      return;
    }
    const title = nameDialog.value.trim();
    if (nameDialog.kind === 'category') {
      const root = nameDialog.rootFolder.trim();
      if (!root) {
        flashStatus('Choose a root folder for the category.', 'warning');
        return;
      }
      const cat: DocumentCategoryDto = {
        id: newId('cat'),
        title,
        rootFolder: root,
        entries: [],
      };
      const ok = await persistCatalogue({
        ...catalogue,
        categories: [...catalogue.categories, cat],
      });
      if (ok) selectCategory(cat.id);
      closeNameDialog();
      return;
    }
    if (nameDialog.kind === 'rename-entry') {
      const catId = nameDialog.categoryId ?? active?.id;
      if (!catId) return;
      const result = await window.mmg.documents.setEntryMeta(catId, nameDialog.entryId, {
        title,
      });
      if (!result.ok) {
        flashStatus(result.message, 'error');
        return;
      }
      setCatalogue(result.catalogue);
      closeNameDialog();
      if (selectedAbs) setSelectedName(title);
      if (searchScope) void buildSearchIndex(searchScope);
      else if (active) void scanActive(active.id);
      return;
    }
    if (!active) return;
    if (nameDialog.kind === 'rename-cat') {
      const root = nameDialog.rootFolder.trim();
      await persistCatalogue({
        ...catalogue,
        categories: catalogue.categories.map((c) =>
          c.id === active.id
            ? {
                ...c,
                title,
                ...(root ? { rootFolder: root } : { rootFolder: undefined }),
              }
            : c,
        ),
      });
      closeNameDialog();
      void scanActive(active.id);
      return;
    }
    if (nameDialog.kind === 'folder') {
      const result = await window.mmg.documents.mkdir(
        active.id,
        nameDialog.parentRelativePath,
        title,
      );
      if (!result.ok) {
        flashStatus(result.message, 'error');
        return;
      }
      setCatalogue(result.catalogue);
      closeNameDialog();
      flashStatus('Folder created.', 'success');
      void scanActive(active.id);
      return;
    }
    if (nameDialog.kind === 'rename-disk') {
      setBusy(true);
      try {
        const result = await window.mmg.documents.renameOnDisk(
          active.id,
          nameDialog.relativePath,
          title,
        );
        if (!result.ok) {
          flashStatus(result.message, 'error');
          return;
        }
        closeNameDialog();
        flashStatus('Renamed on disk.', 'success');
        if (searchScope) void buildSearchIndex(searchScope);
        else void scanActive(active.id);
      } finally {
        setBusy(false);
      }
    }
  };

  const doRemoveCategory = async () => {
    if (!active) return;
    clearPreview();
    const categories = catalogue.categories.filter((c) => c.id !== active.id);
    const ok = await persistCatalogue({ ...catalogue, categories });
    if (ok) selectCategory(categories[0]?.id ?? null);
  };

  const applyMove = async (sourceRelativePath: string, destDirRelativePath: string) => {
    if (!active) return;
    setBusy(true);
    try {
      const result = await window.mmg.documents.move(
        active.id,
        sourceRelativePath,
        destDirRelativePath,
      );
      if (!result.ok) {
        flashStatus(result.message, 'error');
        return;
      }
      setCatalogue(result.catalogue);
      flashStatus('Moved on disk.', 'success');
      await scanActive(active.id);
    } finally {
      setBusy(false);
      setDragPath(null);
      setDropHighlight(null);
    }
  };

  const allowDrop = (e: DragEvent) => {
    if (!dragPath) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const parentDirOf = (relativePath: string): string => {
    const normalised = relativePath.replace(/\\/g, '/');
    const slash = normalised.lastIndexOf('/');
    if (slash <= 0) return '';
    return normalised.slice(0, slash);
  };

  const handleDocumentsContextMenu = async (
    e: ReactMouseEvent,
    opts: {
      target?: DocumentsTreeNodeDto | null;
      pasteDirectoryRelativePath: string;
      categoryId: string;
    },
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (!hasMmg() || busy) return;
    const target = opts.target;
    const result = await window.mmg.documents.showContextMenu({
      categoryId: opts.categoryId,
      pasteDirectoryRelativePath: opts.pasteDirectoryRelativePath,
      documentLinked: Boolean(target?.entryId && isDocumentLinked(opts.categoryId, target.entryId)),
      target: target
        ? {
            relativePath: target.relativePath,
            absolutePath: target.absolutePath,
            kind: target.kind,
            name: diskBaseNameFromRelative(target.relativePath, target.name),
            title: target.title?.trim() || undefined,
            entryId: target.entryId,
          }
        : null,
    });
    if (result.action === 'error') {
      flashStatus(result.message, 'error');
      return;
    }
    if (result.action === 'notice') {
      flashStatus(result.message, 'info');
      return;
    }
    if (result.action === 'refresh') {
      if (searchScope) void buildSearchIndex(searchScope);
      else void scanActive(opts.categoryId);
      return;
    }
    if (result.action === 'rename-disk') {
      openNameDialog({
        kind: 'rename-disk',
        relativePath: result.relativePath,
        value: diskBaseNameFromRelative(result.relativePath, result.currentName),
        itemKind: result.itemKind,
      });
      return;
    }
    if (result.action === 'rename-cosmetic') {
      openNameDialog({
        kind: 'rename-entry',
        entryId: result.entryId,
        value: result.currentTitle,
        categoryId: opts.categoryId,
      });
      return;
    }
    if (result.action === 'link-asset') {
      if (!target?.entryId) return;
      if (isDocumentLinked(opts.categoryId, target.entryId)) {
        void removeDocumentAssetLink(opts.categoryId, target.entryId);
        return;
      }
      openCreateDocumentAssetLink(target, opts.categoryId);
      return;
    }
    if (result.action === 'properties') {
      setPropertiesDialog(result.properties);
    }
  };

  const renderTree = (nodes: DocumentsTreeNodeDto[], depth: number) =>
    nodes.map((node) => {
      if (node.kind === 'folder') {
        const expanded = !collapsedFolders.has(folderKey(node.relativePath));
        const isDrop = dropHighlight === node.relativePath;
        return (
          <div key={node.relativePath} className="documents-tree-folder">
            <div
              className={`documents-tree-row documents-tree-folder-row${
                isDrop ? ' is-drag-over' : ''
              }${
                selectedPath != null && folderKey(selectedPath) === folderKey(node.relativePath)
                  ? ' is-selected'
                  : ''
              }`}
              style={{ paddingLeft: 8 + depth * TREE_INDENT_PX }}
              onContextMenu={(e) => {
                if (!active) return;
                void handleDocumentsContextMenu(e, {
                  categoryId: active.id,
                  target: node,
                  pasteDirectoryRelativePath: node.relativePath,
                });
              }}
              onDragOver={(e) => {
                allowDrop(e);
                if (dragPath && dragPath !== node.relativePath) setDropHighlight(node.relativePath);
              }}
              onDragLeave={() =>
                setDropHighlight((h) => (h === node.relativePath ? null : h))
              }
              onDrop={(e) => {
                e.preventDefault();
                if (!dragPath || dragPath === node.relativePath) return;
                void applyMove(dragPath, node.relativePath);
              }}
            >
              <button
                type="button"
                className="documents-folder-toggle"
                aria-expanded={expanded}
                title={node.absolutePath}
                onClick={() => toggleFolder(node.relativePath)}
              >
                <ExplorerFolderIcon
                  open={expanded}
                  size={22}
                  className="documents-folder-icon"
                />
                <span className="documents-folder-title">{displayName(node)}</span>
              </button>
              <div
                className="toolbar icon-action-group documents-row-actions"
                style={{ marginBottom: 0 }}
              >
                {node.entryId ? (
                  <>
                    <button
                      type="button"
                      className="btn icon"
                      title="Rename (cosmetic)"
                      aria-label="Rename"
                      onClick={() =>
                        openNameDialog({
                          kind: 'rename-entry',
                          entryId: node.entryId!,
                          value: displayName(node),
                        })
                      }
                    >
                      <Pencil size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="btn icon"
                      title={
                        active && isDocumentLinked(active.id, node.entryId)
                          ? 'Remove the document link from the asset'
                          : 'Link this document to an asset'
                      }
                      aria-label={
                        active && isDocumentLinked(active.id, node.entryId)
                          ? 'Remove the document link'
                          : 'Link this document to an asset'
                      }
                      disabled={!active || busy}
                      onClick={() => {
                        if (!active || !node.entryId) return;
                        if (isDocumentLinked(active.id, node.entryId)) {
                          void removeDocumentAssetLink(active.id, node.entryId);
                          return;
                        }
                        openCreateDocumentAssetLink(node, active.id);
                      }}
                    >
                      <Link2 size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="btn icon"
                      title={node.hidden ? 'Unhide' : 'Hide'}
                      aria-label={node.hidden ? 'Unhide' : 'Hide'}
                      onClick={() => {
                        if (!active || !node.entryId) return;
                        void window.mmg.documents
                          .setEntryMeta(active.id, node.entryId, { hidden: !node.hidden })
                          .then((res) => {
                            if (!res.ok) flashStatus(res.message, 'error');
                            else void scanActive(active.id);
                          });
                      }}
                    >
                      {node.hidden ? (
                        <Eye size={14} strokeWidth={1.75} aria-hidden />
                      ) : (
                        <EyeOff size={14} strokeWidth={1.75} aria-hidden />
                      )}
                    </button>
                  </>
                ) : null}
              </div>
            </div>
            {expanded ? renderTree(node.children ?? [], depth + 1) : null}
          </div>
        );
      }

      const isSelected = selectedPath === node.relativePath;
      return (
        <div
          key={node.relativePath}
          className={`toolbar documents-doc-row documents-tree-row${
            isSelected ? ' is-selected' : ''
          }`}
          style={{
            paddingLeft: 8 + depth * TREE_INDENT_PX,
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 4,
          }}
          draggable={!busy}
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', node.relativePath);
            e.dataTransfer.effectAllowed = 'move';
            setDragPath(node.relativePath);
          }}
          onDragEnd={() => {
            setDragPath(null);
            setDropHighlight(null);
          }}
          onContextMenu={(e) => {
            if (!active) return;
            void handleDocumentsContextMenu(e, {
              categoryId: active.id,
              target: node,
              pasteDirectoryRelativePath: parentDirOf(node.relativePath),
            });
          }}
        >
          <button
            type="button"
            className="documents-doc-title"
            title={node.absolutePath}
            onClick={() => void selectFile(node)}
          >
            <DocumentFileTypeIcon filePath={node.absolutePath} size={22} />
            <span>{displayName(node)}</span>
            {node.missing ? <span className="documents-missing-badge">missing</span> : null}
          </button>
          <div
            className="toolbar icon-action-group documents-row-actions"
            style={{ marginBottom: 0 }}
          >
            <button
              type="button"
              className="btn icon"
              title="Reveal in My File Explorer"
              aria-label="Reveal"
              onClick={() => {
                void window.mmg.shell.revealAbsolute(node.absolutePath).then((res) => {
                  if (!res.ok) flashStatus(res.message ?? 'Could not reveal', 'error');
                });
              }}
            >
              <FolderOpen size={14} strokeWidth={1.75} aria-hidden />
            </button>
            {node.entryId ? (
              <>
                <button
                  type="button"
                  className="btn icon"
                  title="Rename (cosmetic)"
                  aria-label="Rename"
                  onClick={() =>
                    openNameDialog({
                      kind: 'rename-entry',
                      entryId: node.entryId!,
                      value: displayName(node),
                    })
                  }
                >
                  <Pencil size={14} strokeWidth={1.75} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn icon"
                  title={
                    active && isDocumentLinked(active.id, node.entryId)
                      ? 'Remove the document link from the asset'
                      : 'Link this document to an asset'
                  }
                  aria-label={
                    active && isDocumentLinked(active.id, node.entryId)
                      ? 'Remove the document link'
                      : 'Link this document to an asset'
                  }
                  disabled={!active || busy}
                  onClick={() => {
                    if (!active || !node.entryId) return;
                    if (isDocumentLinked(active.id, node.entryId)) {
                      void removeDocumentAssetLink(active.id, node.entryId);
                      return;
                    }
                    openCreateDocumentAssetLink(node, active.id);
                  }}
                >
                  <Link2 size={14} strokeWidth={1.75} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn icon"
                  title={node.hidden ? 'Unhide' : 'Hide'}
                  aria-label={node.hidden ? 'Unhide' : 'Hide'}
                  onClick={() => {
                    if (!active || !node.entryId) return;
                    void window.mmg.documents
                      .setEntryMeta(active.id, node.entryId, { hidden: !node.hidden })
                      .then((res) => {
                        if (!res.ok) flashStatus(res.message, 'error');
                        else void scanActive(active.id);
                      });
                  }}
                >
                  {node.hidden ? (
                    <Eye size={14} strokeWidth={1.75} aria-hidden />
                  ) : (
                    <EyeOff size={14} strokeWidth={1.75} aria-hidden />
                  )}
                </button>
              </>
            ) : null}
          </div>
        </div>
      );
    });


  const nameDialogTitle =
    nameDialog?.kind === 'category'
      ? 'New category'
      : nameDialog?.kind === 'rename-cat'
        ? 'Edit category'
        : nameDialog?.kind === 'folder'
          ? 'New folder'
          : nameDialog?.kind === 'rename-disk'
            ? nameDialog.itemKind === 'folder'
              ? 'Rename Folder'
              : 'Rename File'
            : 'Rename Title';

  return (
    <div className="documents-page">
      <div
        ref={splitRef}
        className={`documents-split${splitDragging ? ' is-resizing' : ''}`}
        style={{
          gridTemplateColumns: `minmax(220px, ${splitListPercent}%) 16px minmax(240px, 1fr)`,
        }}
      >
        <section className="panel panel-titled documents-split-main" aria-label="Document catalogue">
          <div className="panel-titlebar documents-catalogue-header">
            <PageTitle
              className="documents-page-title"
              hint="Folder-backed Documents: each category mounts a root folder. Overlay titles are cosmetic; hide does not delete files."
              style={{ marginBottom: 0 }}
            >
              Documents
            </PageTitle>
            <div className="toolbar icon-action-group" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className={`btn icon${searchScope?.kind === 'all' ? ' primary' : ''}`}
                title="Search all documents"
                aria-label="Search all documents"
                aria-pressed={searchScope?.kind === 'all'}
                disabled={busy || catalogue.categories.length === 0}
                onClick={() => openSearch({ kind: 'all' })}
              >
                <Search size={15} strokeWidth={1.75} aria-hidden />
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => openNameDialog({ kind: 'category', value: '', rootFolder: '' })}
              >
                + Category
              </button>
              <button
                type="button"
                className={`btn icon${refreshing || busy ? ' is-busy' : ''}`}
                title={refreshing || busy ? 'Refreshing file tree…' : 'Refresh'}
                aria-label={refreshing || busy ? 'Refreshing file tree' : 'Refresh'}
                disabled={busy || searchBusy}
                onClick={() => refreshCatalogue()}
              >
                <RefreshCw size={15} strokeWidth={1.75} aria-hidden />
              </button>
            </div>
          </div>

          <div className="documents-catalogue-body">
            {catalogue.categories.length === 0 ? (
              <div className="empty documents-catalogue-empty">
                No categories yet. Add one and choose a root folder.
              </div>
            ) : (
              <>
                <div className="documents-catalogue-toolbar">
                  <div className="documents-category-tabs toolbar">
                    {catalogue.categories.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`btn documents-category-tab${
                          c.id === activeId ? ' primary' : ''
                        }`}
                        onClick={() => selectCategory(c.id)}
                      >
                        {c.title}
                      </button>
                    ))}
                  </div>
                  {active ? (
                    <div className="documents-catalogue-actions toolbar icon-action-group">
                      <button
                        type="button"
                        className={`btn icon${
                          searchScope?.kind === 'category' &&
                          searchScope.categoryId === active.id
                            ? ' primary'
                            : ''
                        }`}
                        title={`Search in “${active.title}”`}
                        aria-label={`Search in ${active.title}`}
                        aria-pressed={
                          searchScope?.kind === 'category' &&
                          searchScope.categoryId === active.id
                        }
                        disabled={busy || !active.rootFolder}
                        onClick={() =>
                          openSearch({ kind: 'category', categoryId: active.id })
                        }
                      >
                        <Search size={15} strokeWidth={1.75} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={`btn icon${showHidden ? ' primary' : ''}`}
                        title="Show hidden"
                        aria-label="Show hidden"
                        aria-pressed={showHidden}
                        onClick={() => setDocumentsView({ showHidden: !showHidden })}
                      >
                        {showHidden ? (
                          <Eye size={15} strokeWidth={1.75} aria-hidden />
                        ) : (
                          <EyeOff size={15} strokeWidth={1.75} aria-hidden />
                        )}
                      </button>
                      <button
                        type="button"
                        className="btn icon success"
                        title="New folder at root"
                        aria-label="New folder"
                        disabled={busy || !active.rootFolder}
                        onClick={() =>
                          openNameDialog({ kind: 'folder', parentRelativePath: '', value: '' })
                        }
                      >
                        <FolderPlus size={16} strokeWidth={2.25} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="btn icon"
                        title="Edit category"
                        aria-label="Edit category"
                        disabled={busy}
                        onClick={() =>
                          openNameDialog({
                            kind: 'rename-cat',
                            value: active.title,
                            rootFolder: active.rootFolder ?? '',
                          })
                        }
                      >
                        <Pencil size={15} strokeWidth={1.75} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="btn icon"
                        title="Open root folder"
                        aria-label="Open root folder"
                        disabled={!active.rootFolder?.trim()}
                        onClick={() => {
                          if (!active.rootFolder) return;
                          void window.mmg.shell.revealAbsolute(active.rootFolder).then((res) => {
                            if (!res.ok) flashStatus(res.message ?? 'Could not open', 'error');
                          });
                        }}
                      >
                        <FolderOpen size={15} strokeWidth={1.75} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="btn icon danger"
                        title="Remove category"
                        aria-label="Remove category"
                        disabled={busy}
                        onClick={() =>
                          setConfirmDialog({
                            message: `Remove category "${active.title}" from the catalogue? Files on disk are not deleted.`,
                            action: () => doRemoveCategory(),
                          })
                        }
                      >
                        <Trash2 size={15} strokeWidth={1.75} aria-hidden />
                      </button>
                    </div>
                  ) : null}
                </div>

                {searchScope ? (
                  <>
                    <div className="documents-search-toolbar" role="search">
                      <div className="documents-search-field">
                        <Search
                          className="documents-search-field-icon"
                          size={16}
                          strokeWidth={1.75}
                          aria-hidden
                        />
                        <input
                          ref={searchInputRef}
                          type="search"
                          className="documents-search-input"
                          placeholder={
                            searchScope.kind === 'all'
                              ? 'Search titles and filenames in all categories…'
                              : 'Search titles and filenames in this category…'
                          }
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          aria-label="Search documents"
                          autoComplete="off"
                          spellCheck={false}
                        />
                        {searchQuery ? (
                          <button
                            type="button"
                            className="btn icon documents-search-clear"
                            title="Clear search"
                            aria-label="Clear search"
                            onClick={() => {
                              setSearchQuery('');
                              searchInputRef.current?.focus();
                            }}
                          >
                            <X size={14} strokeWidth={1.75} aria-hidden />
                          </button>
                        ) : null}
                      </div>
                      <div className="documents-search-meta">
                        <span className="documents-search-scope" title={searchScopeLabel}>
                          {searchScopeLabel}
                        </span>
                        <label className="filter-toggle documents-search-case">
                          <input
                            type="checkbox"
                            checked={searchCaseSensitive}
                            onChange={(e) => setSearchCaseSensitive(e.target.checked)}
                          />
                          Match case
                        </label>
                        <span className="documents-search-count" aria-live="polite">
                          {searchBusy
                            ? 'Indexing…'
                            : !searchQuery.trim()
                              ? 'Type to search'
                              : `${searchHits.length} result${searchHits.length === 1 ? '' : 's'}`}
                        </span>
                        <button
                          type="button"
                          className="btn icon"
                          title="Close search (Esc)"
                          aria-label="Close search"
                          onClick={() => closeSearch()}
                        >
                          <X size={15} strokeWidth={1.75} aria-hidden />
                        </button>
                      </div>
                    </div>
                    <div className="documents-catalogue-list documents-search-results">
                      {searchBusy && searchIndex.length === 0 ? (
                        <div className="empty documents-drop-empty">Indexing documents…</div>
                      ) : !searchQuery.trim() ? (
                        <div className="empty documents-drop-empty">
                          Search cosmetic titles and real filenames.
                          <br />
                          Results appear as a flat list (Explorer-style).
                        </div>
                      ) : searchHits.length === 0 ? (
                        <div className="empty documents-drop-empty">No matching documents.</div>
                      ) : (
                        searchHits.map((hit) => {
                          const isSelected = selectedAbs === hit.node.absolutePath;
                          return (
                            <div
                              key={hit.key}
                              className={`toolbar documents-doc-row documents-tree-row documents-search-row${
                                isSelected ? ' is-selected' : ''
                              }`}
                              style={{
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginBottom: 4,
                              }}
                              onContextMenu={(e) => {
                                void handleDocumentsContextMenu(e, {
                                  categoryId: hit.categoryId,
                                  target: hit.node,
                                  pasteDirectoryRelativePath: parentDirOf(hit.node.relativePath),
                                });
                              }}
                            >
                              <button
                                type="button"
                                className="documents-doc-title documents-search-hit"
                                title={hit.node.absolutePath}
                                onClick={() => void selectSearchHit(hit)}
                              >
                                <DocumentFileTypeIcon
                                  filePath={hit.node.absolutePath}
                                  size={22}
                                />
                                <span className="documents-search-hit-text">
                                  <span className="documents-search-hit-name">
                                    {displayName(hit.node)}
                                  </span>
                                  <span className="documents-search-hit-path">
                                    {searchHitSecondaryLine(hit, searchScope)}
                                  </span>
                                </span>
                                {hit.node.missing ? (
                                  <span className="documents-missing-badge">missing</span>
                                ) : null}
                              </button>
                              <div
                                className="toolbar icon-action-group documents-row-actions"
                                style={{ marginBottom: 0 }}
                              >
                                <button
                                  type="button"
                                  className="btn icon"
                                  title="Reveal in My File Explorer"
                                  aria-label="Reveal"
                                  onClick={() => {
                                    void window.mmg.shell
                                      .revealAbsolute(hit.node.absolutePath)
                                      .then((res) => {
                                        if (!res.ok) {
                                          flashStatus(
                                            res.message ?? 'Could not reveal',
                                            'error',
                                          );
                                        }
                                      });
                                  }}
                                >
                                  <FolderOpen size={14} strokeWidth={1.75} aria-hidden />
                                </button>
                                {hit.node.entryId ? (
                                  <>
                                    <button
                                      type="button"
                                      className="btn icon"
                                      title="Rename (cosmetic)"
                                      aria-label="Rename"
                                      onClick={() =>
                                        openNameDialog({
                                          kind: 'rename-entry',
                                          entryId: hit.node.entryId!,
                                          value: displayName(hit.node),
                                          categoryId: hit.categoryId,
                                        })
                                      }
                                    >
                                      <Pencil size={14} strokeWidth={1.75} aria-hidden />
                                    </button>
                                    <button
                                      type="button"
                                      className="btn icon"
                                      title={
                                        isDocumentLinked(hit.categoryId, hit.node.entryId)
                                          ? 'Remove the document link from the asset'
                                          : 'Link this document to an asset'
                                      }
                                      aria-label={
                                        isDocumentLinked(hit.categoryId, hit.node.entryId)
                                          ? 'Remove the document link'
                                          : 'Link this document to an asset'
                                      }
                                      disabled={busy}
                                      onClick={() => {
                                        if (!hit.node.entryId) return;
                                        if (isDocumentLinked(hit.categoryId, hit.node.entryId)) {
                                          void removeDocumentAssetLink(hit.categoryId, hit.node.entryId);
                                          return;
                                        }
                                        openCreateDocumentAssetLink(hit.node, hit.categoryId);
                                      }}
                                    >
                                      <Link2 size={14} strokeWidth={1.75} aria-hidden />
                                    </button>
                                    <button
                                      type="button"
                                      className="btn icon"
                                      title={hit.node.hidden ? 'Unhide' : 'Hide'}
                                      aria-label={hit.node.hidden ? 'Unhide' : 'Hide'}
                                      onClick={() => {
                                        if (!hit.node.entryId) return;
                                        void window.mmg.documents
                                          .setEntryMeta(hit.categoryId, hit.node.entryId, {
                                            hidden: !hit.node.hidden,
                                          })
                                          .then((res) => {
                                            if (!res.ok) flashStatus(res.message, 'error');
                                            else if (searchScope) {
                                              void buildSearchIndex(searchScope);
                                            }
                                          });
                                      }}
                                    >
                                      {hit.node.hidden ? (
                                        <Eye size={14} strokeWidth={1.75} aria-hidden />
                                      ) : (
                                        <EyeOff size={14} strokeWidth={1.75} aria-hidden />
                                      )}
                                    </button>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                ) : !active ? (
                  <div className="empty documents-catalogue-empty">Select a category.</div>
                ) : !active.rootFolder ? (
                  <div className="empty documents-catalogue-empty">
                    Set a root folder in Edit category to browse files.
                  </div>
                ) : (
                  <div
                    className={`documents-catalogue-list documents-drop-target${
                      dropHighlight === '' ? ' is-drag-over' : ''
                    }`}
                    onContextMenu={(e) => {
                      if (!active) return;
                      void handleDocumentsContextMenu(e, {
                        categoryId: active.id,
                        target: null,
                        pasteDirectoryRelativePath: '',
                      });
                    }}
                    onDragOver={(e) => {
                      allowDrop(e);
                      if (dragPath) setDropHighlight('');
                    }}
                    onDragLeave={() => setDropHighlight((h) => (h === '' ? null : h))}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (!dragPath) return;
                      void applyMove(dragPath, '');
                    }}
                  >
                    {tree.length === 0 ? (
                      <div className="empty documents-drop-empty">
                        {busy ? 'Scanning…' : 'Root folder is empty.'}
                      </div>
                    ) : (
                      renderTree(tree, 0)
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        <div
          className="documents-split-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize catalogue and preview"
          aria-valuemin={SPLIT_LIST_MIN}
          aria-valuemax={SPLIT_LIST_MAX}
          aria-valuenow={Math.round(splitListPercent)}
          tabIndex={0}
          onPointerDown={onSplitPointerDown}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            const delta = e.key === 'ArrowLeft' ? -2 : 2;
            const next = clampSplitListPercent(splitPercentRef.current + delta);
            splitPercentRef.current = next;
            setDocumentsView({ splitListPercent: next });
          }}
        />

        <aside className="panel panel-titled documents-preview-pane" aria-label="Document preview">
          <div className="panel-titlebar">
            <h3 className="documents-preview-heading">
              {selectedName || 'Preview'}
            </h3>
            {selectedAbs ? (
              <div className="toolbar icon-action-group" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className="btn icon"
                  title="Open with system app"
                  aria-label="Open with system app"
                  onClick={() => void openSelectedExternally()}
                >
                  <ExternalLink size={15} strokeWidth={1.75} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn icon"
                  title="Reveal in My File Explorer"
                  aria-label="Reveal"
                  onClick={() => {
                    void window.mmg.shell.revealAbsolute(selectedAbs).then((res) => {
                      if (!res.ok) flashStatus(res.message ?? 'Could not reveal', 'error');
                    });
                  }}
                >
                  <FolderOpen size={15} strokeWidth={1.75} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn icon"
                  title="Close preview"
                  aria-label="Close preview"
                  onClick={clearPreview}
                >
                  <X size={15} strokeWidth={1.75} aria-hidden />
                </button>
              </div>
            ) : null}
          </div>
          {selectedAbs ? (
            <DocumentAdsStatusStrip entryId={selectedEntryId} categoryId={active?.id ?? null} />
          ) : null}
          <div className="panel-titled-body documents-preview-body">
            {!selectedAbs ? (
              <div className="empty documents-preview-empty">
                Select a file to preview it here.
              </div>
            ) : previewBusy ? (
              <div className="empty documents-preview-empty">Loading preview…</div>
            ) : preview && preview.ok && preview.kind === 'pdf' ? (
              <PdfPreviewFrame dataUrl={preview.dataUrl} title={preview.fileName} />
            ) : preview && preview.ok && preview.kind === 'docx' ? (
              <DocxPreviewFrame dataUrl={preview.dataUrl} fileName={preview.fileName} />
            ) : preview && preview.ok && preview.kind === 'psd' ? (
              <PsdPreviewFrame
                dataUrl={preview.dataUrl}
                fileName={preview.fileName}
                sizeBytes={preview.sizeBytes}
              />
            ) : preview && preview.ok && isCodePreview(preview.kind) ? (
              <PlainTextPreviewFrame
                key={selectedAbs ?? preview.fileName}
                dataUrl={preview.dataUrl}
                fileName={preview.fileName}
                language={codeLanguage(preview.kind)}
                saveKey={selectedAbs ?? preview.fileName}
                wordWrap={wordWrap}
                onWordWrapChange={(wrap) => setDocumentsView({ wordWrap: wrap })}
                onSave={saveDocumentText}
              />
            ) : preview && preview.ok && preview.kind === 'html' ? (
              <HtmlPreviewFrame
                key={selectedAbs ?? preview.fileName}
                dataUrl={preview.dataUrl}
                fileName={preview.fileName}
                viewMode={htmlViewMode}
                onViewModeChange={(mode) => setDocumentsView({ htmlViewMode: mode })}
                saveKey={selectedAbs ?? preview.fileName}
                wordWrap={wordWrap}
                onWordWrapChange={(wrap) => setDocumentsView({ wordWrap: wrap })}
                onSave={saveDocumentText}
              />
            ) : preview && preview.ok && preview.kind === 'markdown' ? (
              <MarkdownPreviewFrame
                key={selectedAbs ?? preview.fileName}
                dataUrl={preview.dataUrl}
                fileName={preview.fileName}
                viewMode={markdownViewMode}
                onViewModeChange={(mode) => setDocumentsView({ markdownViewMode: mode })}
                saveKey={selectedAbs ?? preview.fileName}
                wordWrap={wordWrap}
                onWordWrapChange={(wrap) => setDocumentsView({ wordWrap: wrap })}
                onSave={saveDocumentText}
              />
            ) : preview && preview.ok && preview.kind === 'image' ? (
              <ImagePreviewFrame
                dataUrl={preview.dataUrl}
                fileName={preview.fileName}
                sizeBytes={preview.sizeBytes}
              />
            ) : (
              <div className="empty documents-preview-empty">
                <p style={{ marginTop: 0 }}>
                  {preview && !preview.ok
                    ? preview.message
                    : 'In-app preview is not available for this file type.'}
                </p>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => void openSelectedExternally()}
                >
                  Open with system app
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {nameDialog ? (
        <ModalBackdrop
          className="palette-backdrop"
          onClose={closeNameDialog}
          allowBackdropDismiss={
            nameDialogBaseline == null || nameDialogKey(nameDialog) === nameDialogBaseline
          }
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <form
            className="panel documents-name-dialog"
            role="dialog"
            aria-label={nameDialogTitle}
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void submitNameDialog();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                closeNameDialog();
              }
            }}
          >
            <h3 style={{ marginTop: 0 }}>{nameDialogTitle}</h3>
            <label className="form-field">
              <span>
                {nameDialog.kind === 'folder'
                  ? 'Folder name'
                  : nameDialog.kind === 'rename-disk'
                    ? nameDialog.itemKind === 'folder'
                      ? 'Folder name'
                      : 'File name'
                    : nameDialog.kind === 'rename-entry'
                      ? 'Display title'
                      : 'Title'}
              </span>
              <input
                autoFocus
                value={nameDialog.value}
                onChange={(e) => setNameDialog({ ...nameDialog, value: e.target.value })}
              />
            </label>
            {nameDialog.kind === 'category' || nameDialog.kind === 'rename-cat' ? (
              <label className="form-field" style={{ marginTop: 12 }}>
                <span>Root folder</span>
                <div className="path-field-row">
                  <input
                    value={nameDialog.rootFolder}
                    onChange={(e) =>
                      setNameDialog({ ...nameDialog, rootFolder: e.target.value })
                    }
                    placeholder="Absolute path…"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="btn icon"
                    title="Browse folder"
                    aria-label="Browse folder"
                    onClick={() => {
                      void (async () => {
                        const picked = await window.mmg.shell.pickDirectory({
                          title: 'Select category root folder',
                          defaultPath: nameDialog.rootFolder || undefined,
                        });
                        if (picked) setNameDialog({ ...nameDialog, rootFolder: picked });
                      })();
                    }}
                  >
                    <FolderSearch size={15} strokeWidth={1.75} aria-hidden />
                  </button>
                </div>
              </label>
            ) : null}
            <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
              <button type="submit" className="btn primary" disabled={busy}>
                Save
              </button>
              <button type="button" className="btn" onClick={() => closeNameDialog()}>
                Cancel
              </button>
            </div>
          </form>
        </ModalBackdrop>
      ) : null}

      {linkAssetDialog ? (
        <ModalBackdrop
          className="palette-backdrop"
          onClose={closeLinkAssetDialog}
          allowBackdropDismiss={
            linkAssetBaseline == null || linkAssetDialogKey(linkAssetDialog) === linkAssetBaseline
          }
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <form
            className="panel documents-name-dialog"
            role="dialog"
            aria-label="Create Document Asset Link"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void submitLinkAssetDialog();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                closeLinkAssetDialog();
        setLinkAssetBaseline(null);
              }
            }}
          >
            <h3 style={{ marginTop: 0 }}>Create Document Asset Link</h3>
            <p className="topbar-meta" style={{ marginTop: 0 }}>
              Attaches a Document-kind asset link to the selected asset. The link stores the Documents
              entry id (not a path), so moves stay in sync.
            </p>
            <label className="form-field">
              <span>Asset</span>
              <select
                value={linkAssetDialog.assetId}
                onChange={(e) =>
                  setLinkAssetDialog({ ...linkAssetDialog, assetId: e.target.value })
                }
                autoFocus
              >
                {assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title?.trim() || a.id}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Link label</span>
              <input
                value={linkAssetDialog.label}
                onChange={(e) =>
                  setLinkAssetDialog({ ...linkAssetDialog, label: e.target.value })
                }
                placeholder={linkAssetDialog.defaultLabel}
              />
            </label>
            <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
              <button type="submit" className="btn primary" disabled={busy}>
                Create link
              </button>
              <button type="button" className="btn" onClick={() => closeLinkAssetDialog()}>
                Cancel
              </button>
            </div>
          </form>
        </ModalBackdrop>
      ) : null}

      {propertiesDialog ? (
        <ModalBackdrop
          className="palette-backdrop"
          onClose={() => setPropertiesDialog(null)}
        >
          <div
            className="panel documents-name-dialog"
            role="dialog"
            aria-label="Properties"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setPropertiesDialog(null);
              }
            }}
          >
            <h3 style={{ marginTop: 0 }}>Properties</h3>
            <dl className="documents-properties-list">
              <div>
                <dt>Name</dt>
                <dd>{propertiesDialog.name}</dd>
              </div>
              <div>
                <dt>Type</dt>
                <dd>{propertiesDialog.kind === 'folder' ? 'Folder' : 'File'}</dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd title={propertiesDialog.absolutePath}>{propertiesDialog.absolutePath}</dd>
              </div>
              <div>
                <dt>Relative path</dt>
                <dd>{propertiesDialog.relativePath}</dd>
              </div>
              {propertiesDialog.sizeBytes != null ? (
                <div>
                  <dt>Size</dt>
                  <dd>
                    {propertiesDialog.sizeBytes < 1024
                      ? `${propertiesDialog.sizeBytes} B`
                      : propertiesDialog.sizeBytes < 1024 * 1024
                        ? `${(propertiesDialog.sizeBytes / 1024).toFixed(1)} KB`
                        : `${(propertiesDialog.sizeBytes / (1024 * 1024)).toFixed(2)} MB`}
                  </dd>
                </div>
              ) : null}
              {propertiesDialog.createdAt ? (
                <div>
                  <dt>Created</dt>
                  <dd>{new Date(propertiesDialog.createdAt).toLocaleString()}</dd>
                </div>
              ) : null}
              {propertiesDialog.modifiedAt ? (
                <div>
                  <dt>Modified</dt>
                  <dd>{new Date(propertiesDialog.modifiedAt).toLocaleString()}</dd>
                </div>
              ) : null}
              {propertiesDialog.accessedAt ? (
                <div>
                  <dt>Accessed</dt>
                  <dd>{new Date(propertiesDialog.accessedAt).toLocaleString()}</dd>
                </div>
              ) : null}
            </dl>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <button type="button" className="btn primary" onClick={() => setPropertiesDialog(null)}>
                Close
              </button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}

      {confirmDialog ? (
        <ModalBackdrop
          className="palette-backdrop"
          onClose={() => setConfirmDialog(null)}
        >
          <div
            className="panel documents-name-dialog"
            role="dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <p style={{ marginTop: 0 }}>{confirmDialog.message}</p>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  const action = confirmDialog.action;
                  setConfirmDialog(null);
                  void action();
                }}
              >
                Confirm
              </button>
              <button type="button" className="btn" onClick={() => setConfirmDialog(null)}>
                Cancel
              </button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
