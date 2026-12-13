import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { useModuleMemory } from '../../hooks/useModuleMemory';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCheck,
  Code2,
  Download,
  FileText,
  FolderInput,
  Globe,
  RefreshCw,
  RotateCcw,
  Rss,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  needsFolioHeroImageDiscovery,
  upgradeFolioHeroImageUrl,
} from '@mmg/domain/newsFolio/heroImage';
import { subscribeDataChanged } from '../../mmg/api';
import {
  formatPhoneCacheAge,
  PHONE_CACHE_NEWS,
  readPhoneCachePayload,
  readPhoneCacheSavedAt,
  writePhoneCache,
} from '../../phone/phoneCache';
import { getPhoneHomeLinkState, subscribePhoneHomeLink } from '../../phone/phoneHomeLink';
import { PHONE_HOME_RECOVERED_EVENT } from '../../phone/phoneHomeRestartPopup';
import { flashStatus } from '../../state/statusBar';
import { NewsFolioBrowser } from './NewsFolioBrowser';
import { NewsFolioMarkdown } from './NewsFolioMarkdown';
import {
  NewsFolioTopicsModal,
  type FolioGeneratedTopicDraftDto,
  type FolioSourceDto,
  type FolioTopicDto,
} from './NewsFolioTopicsModal';

type FolioArticleDto = {
  id: string;
  canonicalUrl: string;
  title: string;
  sourceId: string;
  sourceName: string;
  officialSource: boolean;
  publishedAt: string;
  ingestedAt: string;
  updatedAt: string;
  revision: number;
  topics: string[];
  topicScores: Record<string, number>;
  relevanceScore: number;
  read: boolean;
  starred: boolean;
  imageUrl?: string;
  excerpt: string;
  savedContent: string;
  contentCompleteness: 'full' | 'excerpt' | 'headline-only';
  summary: string;
  summaryBasis?: 'full-text' | 'excerpt-only' | 'headline-only' | null;
  summaryModel?: string | null;
  summaryGeneratedAt?: string | null;
  userNotes: string;
};

type FolioVaultDto = {
  topics: FolioTopicDto[];
  sources: FolioSourceDto[];
  articles: FolioArticleDto[];
};

type NavView = 'unread' | 'starred' | 'archive';
type SortMode = 'relevance' | 'newest';

const FOLIO_NAV_VIEW_KEY = 'mmg.folio.navView';
const FOLIO_TOPIC_FILTER_KEY = 'mmg.folio.topicFilter';

function readStoredNavView(): NavView {
  if (typeof window === 'undefined') return 'unread';
  const saved = localStorage.getItem(FOLIO_NAV_VIEW_KEY);
  if (saved === 'unread' || saved === 'starred' || saved === 'archive') return saved;
  return 'unread';
}

function readStoredTopicFilter(): string | null {
  if (typeof window === 'undefined') return null;
  const saved = localStorage.getItem(FOLIO_TOPIC_FILTER_KEY);
  if (!saved) return null;
  return saved;
}

function formatRelativeTime(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  if (Number.isNaN(diffMs)) return '';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(isoDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isElectronShell(): boolean {
  return typeof navigator !== 'undefined' && /\bElectron\//i.test(navigator.userAgent);
}

function isRealRemoteArticleUrl(url?: string): boolean {
  if (!isSafeHttpUrl(url)) return false;
  try {
    const host = new URL(url!).hostname.toLowerCase();
    return !host.endsWith('.invalid') && !host.endsWith('.example') && host !== 'example.com' && host !== 'example.org';
  } catch {
    return false;
  }
}

function shortUrlKey(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function resolveFolioImageSrc(
  article: Pick<FolioArticleDto, 'id' | 'imageUrl' | 'canonicalUrl'>,
  role: 'list' | 'hero' = 'list',
): string | undefined {
  if (isElectronShell()) {
    const hasRealImage = isRealRemoteArticleUrl(article.imageUrl);
    const hasRealCanonical = isRealRemoteArticleUrl(article.canonicalUrl);
    if (!hasRealImage && !hasRealCanonical) return undefined;
    // List cards keep the compact folio-thumb cache. The reader hero must not reuse that
    // cache when a remote imageUrl exists — fetch/display via folio-img (upgraded URL).
    if (role === 'hero' && hasRealImage && article.imageUrl) {
      // Stuck low-res URL with no safe rewrite: wait for og:image discovery (do not stretch).
      if (needsFolioHeroImageDiscovery(article.imageUrl)) return undefined;
      const heroUrl = upgradeFolioHeroImageUrl(article.imageUrl);
      const ref = article.canonicalUrl ? `&ref=${encodeURIComponent(article.canonicalUrl)}` : '';
      return `mmg-media://folio-img/?url=${encodeURIComponent(heroUrl)}${ref}`;
    }
    // No stored imageUrl yet: folio-thumb may discover og:image and persist it.
    const suffix = article.imageUrl ? `?u=${shortUrlKey(article.imageUrl)}` : '';
    return `mmg-media://folio-thumb/${encodeURIComponent(article.id)}${suffix}`;
  }
  if (!isSafeHttpUrl(article.imageUrl)) return undefined;
  if (role === 'hero') {
    if (needsFolioHeroImageDiscovery(article.imageUrl)) return undefined;
    return upgradeFolioHeroImageUrl(article.imageUrl!);
  }
  return article.imageUrl;
}

function FeedThumbnail({ src }: { src?: string }) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  useEffect(() => {
    setStatus('loading');
  }, [src]);
  if (!src || status === 'error') return null;
  const isLocalMedia = src.startsWith('mmg-media:');
  if (!isLocalMedia && !isSafeHttpUrl(src)) return null;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy={isLocalMedia ? undefined : 'no-referrer'}
      onLoad={() => setStatus('loaded')}
      onError={() => setStatus('error')}
      className="folio-card-thumb"
      style={status === 'loaded' ? undefined : { opacity: 0, borderColor: 'transparent', background: 'transparent' }}
    />
  );
}

export function NewsFolioPane({ phoneMode = false }: { phoneMode?: boolean } = {}) {
  const cachedNews = phoneMode
    ? readPhoneCachePayload<{ vault?: FolioVaultDto; vaultDir?: string }>(PHONE_CACHE_NEWS)
    : null;
  const [vault, setVault] = useState<FolioVaultDto>(() => cachedNews?.vault ?? { topics: [], sources: [], articles: [] });
  const [vaultDir, setVaultDir] = useState(cachedNews?.vaultDir ?? 'workforce/news-folio');
  const [loading, setLoading] = useState(() => !(phoneMode && cachedNews?.vault));
  const [staleAge, setStaleAge] = useState(() => (
    phoneMode ? formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_NEWS)) : ''
  ));
  const [navView, setNavView] = useState<NavView>(() => readStoredNavView());
  const [topicFilter, setTopicFilter] = useState<string | null>(() => readStoredTopicFilter());
  const [folioMemory, updateFolioMemory] = useModuleMemory<{
    sortMode: SortMode;
    selectedArticleId: string | null;
  }>('news.folio', { sortMode: 'relevance', selectedArticleId: null });
  const sortMode = folioMemory.sortMode;
  const setSortMode = useCallback((next: SortMode) => updateFolioMemory({ sortMode: next }), [updateFolioMemory]);
  const [searchQuery, setSearchQuery] = useState('');
  const selectedArticleId = folioMemory.selectedArticleId;
  const setSelectedArticleId = useCallback(
    (next: string | null) => updateFolioMemory({ selectedArticleId: next }),
    [updateFolioMemory],
  );
  const [mobileView, setMobileView] = useState<'list' | 'reader'>('list');

  const [refreshing, setRefreshing] = useState(false);
  const [markingAllRead, setMarkingAllRead] = useState(false);
  const [summarizingId, setSummarizingId] = useState<string | null>(null);
  const [fetchingFullId, setFetchingFullId] = useState<string | null>(null);
  const attemptedFullFetchRef = useRef<Set<string>>(new Set());
  const attemptedHeroDiscoverRef = useRef<Set<string>>(new Set());
  const [seeding, setSeeding] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [topicsModalOpen, setTopicsModalOpen] = useState(false);

  const [notesDraft, setNotesDraft] = useState('');
  const [notesSaving, setNotesSaving] = useState(false);
  const [notesSavedNotice, setNotesSavedNotice] = useState(false);
  const [showMarkdown, setShowMarkdown] = useState(false);
  const [rawMarkdown, setRawMarkdown] = useState<{ relativePath: string; markdown: string } | null>(null);
  const [readerMode, setReaderMode] = useState<'preview' | 'browser'>('preview');
  const [heroImageState, setHeroImageState] = useState<'loading' | 'loaded' | 'error'>('loading');

  const [feedWidth, setFeedWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 420;
    const saved = Number(localStorage.getItem('mmg.folio.feedWidth'));
    return Number.isFinite(saved) && saved >= 300 && saved <= 860 ? saved : 420;
  });
  const [isResizing, setIsResizing] = useState(false);
  const feedPaneRef = useRef<HTMLElement | null>(null);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const readerScrollRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    if (!window.mmg?.workforce?.newsFolioOverview) {
      setLoading(false);
      if (phoneMode) setStaleAge(formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_NEWS)));
      return;
    }
    try {
      const result = (await window.mmg.workforce.newsFolioOverview()) as {
        vault?: FolioVaultDto;
        vaultDir?: string;
      };
      if (result.vault) {
        setVault(result.vault);
        if (phoneMode) {
          writePhoneCache(PHONE_CACHE_NEWS, {
            vault: result.vault,
            vaultDir: result.vaultDir ?? vaultDir,
          });
          setStaleAge('');
        }
      }
      if (result.vaultDir) setVaultDir(result.vaultDir);
    } catch {
      if (phoneMode) setStaleAge(formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_NEWS)));
    } finally {
      setLoading(false);
    }
  }, [phoneMode, vaultDir]);

  useEffect(() => {
    void load();
    const unsubData = subscribeDataChanged(() => {
      void load();
    });
    const onRecovered = () => { void load(); };
    if (phoneMode) window.addEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
    return () => {
      unsubData();
      if (phoneMode) window.removeEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
    };
  }, [load, phoneMode]);

  useEffect(() => {
    if (!isResizing) return;
    const onMove = (e: PointerEvent) => {
      const feedEl = feedPaneRef.current;
      const wsEl = workspaceRef.current;
      if (!feedEl || !wsEl) return;
      const feedRect = feedEl.getBoundingClientRect();
      const wsRect = wsEl.getBoundingClientRect();
      const minFeed = 300;
      const minReader = 360;
      const maxFeed = Math.max(minFeed, wsRect.right - feedRect.left - minReader);
      setFeedWidth(Math.round(Math.min(maxFeed, Math.max(minFeed, e.clientX - feedRect.left))));
    };
    const onUp = () => setIsResizing(false);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isResizing]);

  useEffect(() => {
    if (!isResizing && typeof window !== 'undefined') {
      localStorage.setItem('mmg.folio.feedWidth', String(feedWidth));
    }
  }, [feedWidth, isResizing]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(FOLIO_NAV_VIEW_KEY, navView);
  }, [navView]);

  useEffect(() => {
    // Only persist topic while on Unread so Starred/Archive do not wipe the last topic.
    if (typeof window === 'undefined' || navView !== 'unread') return;
    if (topicFilter) localStorage.setItem(FOLIO_TOPIC_FILTER_KEY, topicFilter);
    else localStorage.setItem(FOLIO_TOPIC_FILTER_KEY, '');
  }, [navView, topicFilter]);

  const persistPhoneVault = useCallback((nextVault: FolioVaultDto, nextDir?: string) => {
    if (!phoneMode) return;
    writePhoneCache(PHONE_CACHE_NEWS, {
      vault: nextVault,
      vaultDir: nextDir ?? vaultDir,
    });
  }, [phoneMode, vaultDir]);

  const applyResult = useCallback(
    (result: { ok?: boolean; vault?: FolioVaultDto; message?: string; cancelled?: boolean }) => {
      if (result.vault) {
        setVault(result.vault);
        persistPhoneVault(result.vault);
      }
      if (result.cancelled) return;
      if (result.message) {
        setBannerMessage(result.message);
        flashStatus(result.message, result.ok ? 'success' : 'warning');
      }
    },
    [persistPhoneVault],
  );

  const [phoneHomeOffline, setPhoneHomeOffline] = useState(
    () => phoneMode && getPhoneHomeLinkState().status === 'offline',
  );

  useEffect(() => {
    if (!phoneMode) return;
    return subscribePhoneHomeLink((next) => {
      setPhoneHomeOffline(next.status === 'offline');
    });
  }, [phoneMode]);

  const topicsById = useMemo(() => new Map(vault.topics.map((t) => [t.id, t])), [vault.topics]);

  // After vault load: drop a persisted topic id that no longer exists (fall back to All).
  useEffect(() => {
    if (loading) return;
    if (topicFilter && !topicsById.has(topicFilter)) {
      setTopicFilter(null);
    }
  }, [loading, topicFilter, topicsById]);

  const scrollActivePhoneTopicPill = useCallback((node: HTMLButtonElement | null) => {
    if (!node) return;
    node.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'auto' });
  }, []);

  const { productTrackerTopics, broadTopics } = useMemo(() => {
    const byPriority = (a: FolioTopicDto, b: FolioTopicDto) =>
      b.priority !== a.priority ? b.priority - a.priority : a.name.localeCompare(b.name);
    return {
      productTrackerTopics: vault.topics.filter((t) => t.mode === 'product-tracker').sort(byPriority),
      broadTopics: vault.topics.filter((t) => t.mode !== 'product-tracker').sort(byPriority),
    };
  }, [vault.topics]);

  const unreadCountsByTopic = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const a of vault.articles) {
      if (!a.read) {
        for (const tid of a.topics) counts[tid] = (counts[tid] || 0) + 1;
      }
    }
    return counts;
  }, [vault.articles]);

  const totalUnread = useMemo(() => vault.articles.filter((a) => !a.read).length, [vault.articles]);
  const totalStarred = useMemo(() => vault.articles.filter((a) => a.starred).length, [vault.articles]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = vault.articles.filter((a) => {
      if (navView === 'unread' && a.read) return false;
      if (navView === 'starred' && !a.starred) return false;
      if (navView === 'archive' && !a.read) return false;
      if (topicFilter && navView === 'unread' && !a.topics.includes(topicFilter)) return false;
      if (q) {
        const hay = `${a.title}\n${a.sourceName}\n${a.excerpt}\n${a.summary}\n${a.userNotes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      if (sortMode === 'newest') {
        return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
      }
      if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
      return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
    });
  }, [vault.articles, navView, topicFilter, searchQuery, sortMode]);

  const unreadInCurrentView = useMemo(
    () => filteredArticles.filter((a) => !a.read),
    [filteredArticles],
  );

  const selectedArticle = useMemo(
    () => vault.articles.find((a) => a.id === selectedArticleId) ?? filteredArticles[0] ?? null,
    [vault.articles, selectedArticleId, filteredArticles],
  );

  useEffect(() => {
    setNotesDraft(selectedArticle?.userNotes ?? '');
    setShowMarkdown(false);
    setRawMarkdown(null);
    setNotesSavedNotice(false);
  }, [selectedArticle?.id, selectedArticle?.userNotes]);

  useEffect(() => {
    setHeroImageState('loading');
  }, [selectedArticle?.id, selectedArticle?.imageUrl]);

  useEffect(() => {
    setReaderMode('preview');
    if (readerScrollRef.current) readerScrollRef.current.scrollTop = 0;
  }, [selectedArticle?.id]);

  const handleFetchFullArticle = useCallback(async (article: FolioArticleDto, force = false) => {
    if (!window.mmg?.workforce?.newsFolioFetchFullArticle || !isRealRemoteArticleUrl(article.canonicalUrl)) return;
    if (phoneMode && getPhoneHomeLinkState().status === 'offline') {
      if (force) {
        const message = 'Home BCC is offline. Full-article fetch waits until home returns. Starred and cached text stay readable.';
        setBannerMessage(message);
        flashStatus(message, 'warning');
      }
      return;
    }
    attemptedFullFetchRef.current.add(article.id);
    setFetchingFullId(article.id);
    try {
      const res = (await window.mmg.workforce.newsFolioFetchFullArticle({
        id: article.id,
        force,
      })) as {
        ok?: boolean;
        updated?: boolean;
        article?: FolioArticleDto;
        vault?: FolioVaultDto;
        message?: string;
      };
      if (res.vault) {
        setVault(res.vault);
        persistPhoneVault(res.vault);
      } else if (res.updated && res.article) {
        const updatedArticle = res.article;
        setVault((prev) => {
          const next = {
            ...prev,
            articles: prev.articles.map((a) => (a.id === updatedArticle.id ? updatedArticle : a)),
          };
          persistPhoneVault(next);
          return next;
        });
      }
      if (force && res.message) {
        setBannerMessage(res.message);
        flashStatus(res.message, res.updated ? 'success' : 'warning');
      }
    } finally {
      setFetchingFullId((curr) => (curr === article.id ? null : curr));
    }
  }, [persistPhoneVault, phoneMode]);

  // Automatically fetch and persist full readable text when opening an excerpt-only / headline-only article
  useEffect(() => {
    if (
      (phoneMode && mobileView !== 'reader')
      || (phoneMode && getPhoneHomeLinkState().status === 'offline')
      || !selectedArticle
      || !isRealRemoteArticleUrl(selectedArticle.canonicalUrl)
      || selectedArticle.contentCompleteness === 'full'
      || attemptedFullFetchRef.current.has(selectedArticle.id)
    ) {
      return;
    }
    void handleFetchFullArticle(selectedArticle, false);
  }, [
    phoneMode,
    mobileView,
    selectedArticle,
    selectedArticle?.id,
    selectedArticle?.contentCompleteness,
    selectedArticle?.canonicalUrl,
    handleFetchFullArticle,
  ]);

  // When the stored card URL is still tiny and cannot be rewritten, discover a better
  // og:image from the canonical page and persist it — never stretch the list thumb.
  useEffect(() => {
    if (
      (phoneMode && mobileView !== 'reader')
      || (phoneMode && getPhoneHomeLinkState().status === 'offline')
      || !selectedArticle
      || !isRealRemoteArticleUrl(selectedArticle.canonicalUrl)
      || !needsFolioHeroImageDiscovery(selectedArticle.imageUrl)
      || attemptedHeroDiscoverRef.current.has(selectedArticle.id)
    ) {
      return;
    }
    attemptedHeroDiscoverRef.current.add(selectedArticle.id);
    void handleFetchFullArticle(selectedArticle, false);
  }, [
    phoneMode,
    mobileView,
    selectedArticle,
    selectedArticle?.id,
    selectedArticle?.imageUrl,
    selectedArticle?.canonicalUrl,
    handleFetchFullArticle,
  ]);

  const handleRefresh = async () => {
    if (refreshing || !window.mmg?.workforce?.newsFolioRefresh) return;
    if (phoneMode && getPhoneHomeLinkState().status === 'offline') {
      const message = 'Home BCC is offline. Refresh waits until home returns. Starred and cached articles stay readable.';
      setBannerMessage(message);
      flashStatus(message, 'warning');
      return;
    }
    setRefreshing(true);
    setBannerMessage(null);
    try {
      const res = (await window.mmg.workforce.newsFolioRefresh()) as {
        ok?: boolean;
        vault?: FolioVaultDto;
        message?: string;
      };
      applyResult(res);
    } finally {
      setRefreshing(false);
    }
  };

  const handleSeedDefaults = async (refresh = true) => {
    if (seeding || !window.mmg?.workforce?.newsFolioSeedDefaults) return;
    setSeeding(true);
    setBannerMessage(refresh ? 'Loading starter topics and fetching live feeds…' : 'Loading starter pack…');
    try {
      const res = (await window.mmg.workforce.newsFolioSeedDefaults({ refresh })) as {
        ok?: boolean;
        vault?: FolioVaultDto;
        message?: string;
      };
      applyResult(res);
    } finally {
      setSeeding(false);
    }
  };

  const handleImportVault = async () => {
    if (!window.mmg?.workforce?.newsFolioImportVault) return;
    const res = (await window.mmg.workforce.newsFolioImportVault({})) as {
      ok?: boolean;
      vault?: FolioVaultDto;
      cancelled?: boolean;
      message?: string;
    };
    applyResult(res);
  };

  const handleRecategorize = async () => {
    if (!window.mmg?.workforce?.newsFolioRecategorize) return;
    const res = (await window.mmg.workforce.newsFolioRecategorize()) as {
      ok?: boolean;
      vault?: FolioVaultDto;
      message?: string;
    };
    applyResult(res);
  };

  const handleToggleRead = async (article: FolioArticleDto, e?: MouseEvent) => {
    e?.stopPropagation();
    if (!window.mmg?.workforce?.newsFolioSetArticle) return;
    const nextRead = !article.read;
    if (nextRead && selectedArticle?.id === article.id) {
      const idx = filteredArticles.findIndex((a) => a.id === article.id);
      if (idx !== -1) {
        const nextArticle =
          filteredArticles[idx + 1]
          ?? (navView === 'unread' ? filteredArticles[idx - 1] : undefined)
          ?? null;
        if (navView === 'unread') {
          setSelectedArticleId(nextArticle ? nextArticle.id : null);
          if (phoneMode && !nextArticle) setMobileView('list');
        } else if (nextArticle) {
          setSelectedArticleId(nextArticle.id);
        }
      }
    }
    setVault((prev) => {
      const next = {
        ...prev,
        articles: prev.articles.map((a) => (a.id === article.id ? { ...a, read: nextRead } : a)),
      };
      persistPhoneVault(next);
      return next;
    });
    const res = (await window.mmg.workforce.newsFolioSetArticle({
      id: article.id,
      read: nextRead,
    })) as { ok?: boolean; vault?: FolioVaultDto; message?: string };
    if (res.vault) applyResult(res);
    else if (!res.ok && res.message) flashStatus(res.message, 'warning');
  };

  const handleToggleStar = async (article: FolioArticleDto, e?: MouseEvent) => {
    e?.stopPropagation();
    if (!window.mmg?.workforce?.newsFolioSetArticle) return;
    const nextStar = !article.starred;
    setVault((prev) => {
      const next = {
        ...prev,
        articles: prev.articles.map((a) => (a.id === article.id ? { ...a, starred: nextStar } : a)),
      };
      persistPhoneVault(next);
      return next;
    });
    const res = (await window.mmg.workforce.newsFolioSetArticle({
      id: article.id,
      starred: nextStar,
    })) as { ok?: boolean; vault?: FolioVaultDto; message?: string };
    if (res.vault) applyResult(res);
    else if (!res.ok && res.message) flashStatus(res.message, 'warning');
  };

  const handleSaveNotes = async () => {
    if (!selectedArticle || !window.mmg?.workforce?.newsFolioSetArticle) return;
    setNotesSaving(true);
    try {
      const res = (await window.mmg.workforce.newsFolioSetArticle({
        id: selectedArticle.id,
        userNotes: notesDraft,
      })) as { ok?: boolean; vault?: FolioVaultDto; message?: string };
      if (res.vault) setVault(res.vault);
      if (res.ok) {
        setNotesSavedNotice(true);
        setTimeout(() => setNotesSavedNotice(false), 2000);
      } else if (res.message) {
        flashStatus(res.message, 'warning');
      }
    } finally {
      setNotesSaving(false);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAllRead || unreadInCurrentView.length === 0 || !window.mmg?.workforce?.newsFolioMarkAllRead) return;
    setMarkingAllRead(true);
    try {
      const res = (await window.mmg.workforce.newsFolioMarkAllRead({
        topicId: topicFilter,
        articleIds: unreadInCurrentView.map((a) => a.id),
      })) as { ok?: boolean; vault?: FolioVaultDto; message?: string };
      applyResult(res);
    } finally {
      setMarkingAllRead(false);
    }
  };

  const handleSummarize = async (article: FolioArticleDto, force = false) => {
    if (summarizingId || !window.mmg?.workforce?.newsFolioSummarizeArticle) return;
    setSummarizingId(article.id);
    try {
      const res = (await window.mmg.workforce.newsFolioSummarizeArticle({
        id: article.id,
        force,
      })) as { ok?: boolean; vault?: FolioVaultDto; message?: string };
      applyResult(res);
    } finally {
      setSummarizingId(null);
    }
  };

  const handleToggleMarkdown = async () => {
    if (!selectedArticle) return;
    if (showMarkdown) {
      setShowMarkdown(false);
      return;
    }
    setShowMarkdown(true);
    if (!window.mmg?.workforce?.newsFolioGetMarkdown) return;
    const res = (await window.mmg.workforce.newsFolioGetMarkdown({ id: selectedArticle.id })) as {
      ok?: boolean;
      relativePath?: string;
      markdown?: string;
    };
    if (res.ok && res.markdown) {
      setRawMarkdown({ relativePath: res.relativePath || `${vaultDir}/articles/${selectedArticle.id}.md`, markdown: res.markdown });
    }
  };

  const handleDownloadMarkdown = () => {
    if (!selectedArticle || !rawMarkdown) return;
    const blob = new Blob([rawMarkdown.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedArticle.id}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const vaultIsUnconfigured = vault.topics.length === 0 && vault.sources.length === 0 && vault.articles.length === 0;

  const selectedPublishedStr = selectedArticle
    ? new Date(selectedArticle.publishedAt).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';
  const selectedTopicNames = selectedArticle
    ? selectedArticle.topics.map((id) => topicsById.get(id)?.name || id).join(' · ')
    : '';
  const summaryBasisLabel =
    selectedArticle?.summaryBasis === 'full-text'
      ? 'Based on full article text'
      : selectedArticle?.summaryBasis === 'excerpt-only'
        ? 'Based on headline & excerpt only'
        : selectedArticle?.summaryBasis === 'headline-only'
          ? 'Based on headline only'
          : '';

  const allOrderedTopics = useMemo(
    () => [...productTrackerTopics, ...broadTopics],
    [productTrackerTopics, broadTopics],
  );

  return (
    <section className={`folio-app${phoneMode ? ' is-phone' : ''}`} data-testid="news-folio">
      {/* Top Bar: Folio 3-zone contract */}
      <header className="folio-topbar">
        {!phoneMode ? (
          <button
            type="button"
            className="folio-brand"
            onClick={() => {
              setNavView('unread');
              setTopicFilter(null);
              setSelectedArticleId(null);
            }}
          >
            Folio
          </button>
        ) : null}

        {phoneMode && (staleAge || phoneHomeOffline) ? (
          <p className="phone-item-sub" style={{ margin: '0 0 6px' }} data-testid="phone-news-stale">
            {phoneHomeOffline
              ? `${staleAge ? `${staleAge} · ` : ''}Offline — starred and cached articles only`
              : `${staleAge} · showing cached news`}
          </p>
        ) : null}

        <nav className="folio-topnav" aria-label="Folio views">
          {(
            [
              { id: 'unread' as const, label: 'Unread', count: totalUnread },
              { id: 'starred' as const, label: 'Starred', count: totalStarred },
              { id: 'archive' as const, label: 'Archive' },
            ]
          ).map((item) => {
            const active = navView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`folio-topnav-btn${active ? ' is-active' : ''}`}
                onClick={() => {
                  setNavView(item.id);
                  setTopicFilter(null);
                  setSelectedArticleId(null);
                  if (phoneMode) setMobileView('list');
                }}
              >
                <span>{item.label}</span>
                {typeof item.count === 'number' && item.count > 0 ? (
                  <span className="folio-count">{item.count}</span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="folio-topbar-right">
          {phoneMode ? (
            <button
              type="button"
              className="folio-icon-btn"
              title="Topics & Sources"
              aria-label="Topics & Sources"
              onClick={() => setTopicsModalOpen(true)}
            >
              <SlidersHorizontal size={15} />
            </button>
          ) : null}
          <button
            type="button"
            className="folio-refresh-btn"
            disabled={refreshing || seeding || phoneHomeOffline}
            title={phoneHomeOffline ? 'Refresh unavailable while home is offline' : 'Refresh feeds'}
            aria-label={phoneHomeOffline ? 'Refresh unavailable while home is offline' : 'Refresh feeds'}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw size={14} className={refreshing ? 'is-spinning' : ''} />
            <span>{refreshing ? 'Refreshing' : 'Refresh'}</span>
          </button>
        </div>
      </header>

      {bannerMessage ? (
        <div className="folio-banner">
          <span>{bannerMessage}</span>
          <button type="button" className="folio-banner-dismiss" onClick={() => setBannerMessage(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Phone horizontal topic filter strip */}
      {phoneMode && mobileView === 'list' && navView === 'unread' && allOrderedTopics.length > 0 ? (
        <div className="folio-phone-topics" role="region" aria-label="Topics">
          <button
            type="button"
            className={`folio-phone-topic-pill${!topicFilter ? ' is-active' : ''}`}
            onClick={() => setTopicFilter(null)}
          >
            <span>All</span>
            <span className="folio-count">{totalUnread}</span>
          </button>
          {allOrderedTopics.map((topic) => {
            const count = unreadCountsByTopic[topic.id] || 0;
            const active = topicFilter === topic.id;
            return (
              <button
                key={topic.id}
                type="button"
                ref={active ? scrollActivePhoneTopicPill : undefined}
                className={`folio-phone-topic-pill${active ? ' is-active' : ''}`}
                onClick={() => setTopicFilter(topic.id)}
              >
                <span>{topic.name}</span>
                {count > 0 ? <span className="folio-count">{count}</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {/* Main 3-Pane Workspace (single active pane on phone) */}
      <div ref={workspaceRef} className="folio-workspace">
        {/* Left Sidebar: Topics (desktop only) */}
        {!phoneMode ? (
        <aside className="folio-sidebar" aria-label="Folio topics">
          <div className="folio-sidebar-scroll">
            <div className="folio-sidebar-head">
              <span>Topics</span>
              <button type="button" className="folio-link-btn" onClick={() => setTopicsModalOpen(true)}>
                Edit
              </button>
            </div>

            <button
              type="button"
              className={`folio-topic-item${navView === 'unread' && !topicFilter ? ' is-active' : ''}`}
              onClick={() => {
                setNavView('unread');
                setTopicFilter(null);
              }}
            >
              <span>All Topics</span>
              <span className="folio-count">{totalUnread}</span>
            </button>

            {productTrackerTopics.length > 0 ? (
              <div className="folio-topic-group">
                <div className="folio-topic-group-label">Product Trackers</div>
                {productTrackerTopics.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    className={`folio-topic-item${navView === 'unread' && topicFilter === topic.id ? ' is-active' : ''}`}
                    onClick={() => {
                      setNavView('unread');
                      setTopicFilter(topic.id);
                    }}
                  >
                    <span>{topic.name}</span>
                    <span className="folio-count">{unreadCountsByTopic[topic.id] || 0}</span>
                  </button>
                ))}
              </div>
            ) : null}

            {broadTopics.length > 0 ? (
              <div className="folio-topic-group">
                <div className="folio-topic-group-label">Broad Topics</div>
                {broadTopics.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    className={`folio-topic-item${navView === 'unread' && topicFilter === topic.id ? ' is-active' : ''}`}
                    onClick={() => {
                      setNavView('unread');
                      setTopicFilter(topic.id);
                    }}
                  >
                    <span>{topic.name}</span>
                    <span className="folio-count">{unreadCountsByTopic[topic.id] || 0}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="folio-sidebar-foot">
            <button type="button" className="folio-foot-btn" onClick={() => setTopicsModalOpen(true)}>
              <SlidersHorizontal size={14} />
              <span>Topics &amp; Sources</span>
            </button>
            <button type="button" className="folio-foot-btn" onClick={() => void handleImportVault()}>
              <FolderInput size={14} />
              <span>Import NewsFolio Vault…</span>
            </button>
            <button
              type="button"
              className="folio-foot-btn"
              disabled={seeding}
              onClick={() => void handleSeedDefaults(true)}
            >
              <Rss size={14} />
              <span>{seeding ? 'Loading feeds…' : 'Load Starter Feeds'}</span>
            </button>
          </div>
        </aside>
        ) : null}

        {/* Middle Feed Column */}
        {!phoneMode || mobileView === 'list' ? (
        <section
          ref={feedPaneRef}
          className="folio-feed"
          style={phoneMode ? undefined : ({ '--folio-feed-w': `${feedWidth}px` } as CSSProperties)}
        >
          <div className="folio-feed-toolbar">
            <div className="folio-search-wrap">
              <Search size={14} className="folio-search-icon" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search articles, sources, notes…"
                aria-label="Search articles, sources, notes"
                className="folio-search-input"
              />
            </div>

            <div className="folio-feed-controls">
              <span className="folio-feed-label">
                {topicFilter
                  ? `${topicsById.get(topicFilter)?.name || topicFilter} · ${filteredArticles.length}`
                  : `${filteredArticles.length} item${filteredArticles.length === 1 ? '' : 's'}`}
              </span>
              <div className="folio-feed-actions">
                {unreadInCurrentView.length > 0 && navView !== 'archive' ? (
                  <button
                    type="button"
                    className="folio-mark-all-btn"
                    disabled={markingAllRead}
                    onClick={() => void handleMarkAllRead()}
                  >
                    <CheckCheck size={13} />
                    <span>{markingAllRead ? 'Archiving…' : 'Mark all read'}</span>
                  </button>
                ) : null}
                <div className="folio-seg">
                  <button
                    type="button"
                    className={sortMode === 'relevance' ? 'is-active' : ''}
                    onClick={() => setSortMode('relevance')}
                  >
                    Relevance
                  </button>
                  <button
                    type="button"
                    className={sortMode === 'newest' ? 'is-active' : ''}
                    onClick={() => setSortMode('newest')}
                  >
                    Newest
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="folio-feed-list">
            {loading && vault.articles.length === 0 ? (
              <div className="folio-empty">Loading Folio vault…</div>
            ) : vaultIsUnconfigured ? (
              <div className="folio-onboarding">
                <h3>Your Folio vault is ready</h3>
                <p>
                  Load the NewsFolio starter topics (GitHub Copilot, Atlassian Rovo, AI, Science &amp; Technology) and
                  12 live feeds, or import an existing NewsFolio <code>vault/</code> folder from disk.
                </p>
                <div className="folio-onboarding-actions">
                  <button
                    type="button"
                    className="folio-btn-primary"
                    disabled={seeding}
                    onClick={() => void handleSeedDefaults(true)}
                  >
                    <Rss size={14} />
                    <span>{seeding ? 'Loading & fetching…' : 'Load Starter Topics & Fetch News'}</span>
                  </button>
                  {!phoneMode ? (
                    <button type="button" className="folio-btn-subtle" onClick={() => void handleImportVault()}>
                      <FolderInput size={14} />
                      <span>Import Existing NewsFolio Vault…</span>
                    </button>
                  ) : null}
                  <button type="button" className="folio-btn-subtle" onClick={() => setTopicsModalOpen(true)}>
                    <SlidersHorizontal size={14} />
                    <span>Configure Topics &amp; Sources</span>
                  </button>
                </div>
              </div>
            ) : filteredArticles.length === 0 ? (
              <div className="folio-empty">
                <strong>
                  {phoneHomeOffline && vault.articles.length === 0
                    ? 'No cached news offline'
                    : navView === 'starred'
                      ? 'No starred articles yet'
                      : navView === 'archive'
                        ? 'Archive is empty'
                        : 'All caught up'}
                </strong>
                <p>
                  {phoneHomeOffline && vault.articles.length === 0
                    ? 'Open News while home is online once so starred and downloaded articles can be read offline. Refresh and full-article fetch stay unavailable until home returns.'
                    : phoneHomeOffline && navView === 'starred'
                      ? 'No starred articles were cached before home went offline.'
                      : phoneHomeOffline
                        ? 'Showing the last cached vault only. Refresh and full-article fetch wait until home returns.'
                        : navView === 'starred'
                          ? 'Star any article to save its readable content and summary for offline reading.'
                          : navView === 'archive'
                            ? 'Articles you mark as read appear here and remain searchable.'
                            : 'No unread articles match this view right now. Refresh feeds to pull new updates.'}
                </p>
                {navView === 'unread' && !phoneHomeOffline ? (
                  <button
                    type="button"
                    className="folio-btn-primary"
                    disabled={refreshing}
                    onClick={() => void handleRefresh()}
                  >
                    Refresh feeds now
                  </button>
                ) : null}
              </div>
            ) : (
              filteredArticles.map((article) => {
                const isSelected = selectedArticle?.id === article.id;
                const topicLabels = article.topics.map((id) => topicsById.get(id)?.name || id).join(', ');
                return (
                  <div
                    key={article.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedArticleId(article.id);
                      if (phoneMode) setMobileView('reader');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedArticleId(article.id);
                        if (phoneMode) setMobileView('reader');
                      }
                    }}
                    className={`folio-card${isSelected ? ' is-selected' : ''}${article.read ? ' is-read' : ''}`}
                  >
                    <div className="folio-card-body">
                      <div className="folio-card-meta">
                        <span className="folio-card-source">{article.sourceName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="folio-card-time">{formatRelativeTime(article.publishedAt)}</span>
                        {topicLabels ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="folio-card-topic">{topicLabels}</span>
                          </>
                        ) : null}
                      </div>
                      <h3 className="folio-card-title">{article.title}</h3>
                      {article.excerpt ? <p className="folio-card-excerpt">{article.excerpt}</p> : null}
                      {article.summary ? (
                        <p className="folio-card-tldr-tag">
                          TL;DR cached{article.starred ? ' · Saved offline' : ''}
                        </p>
                      ) : null}
                    </div>
                    <div className="folio-card-side">
                      <div className="folio-card-actions">
                        <button
                          type="button"
                          className={`folio-card-act${article.starred ? ' is-starred' : ''}`}
                          title={article.starred ? 'Unstar article' : 'Star & save offline'}
                          aria-label={article.starred ? 'Unstar article' : 'Star article'}
                          onClick={(e) => void handleToggleStar(article, e)}
                        >
                          <Star size={14} fill={article.starred ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          type="button"
                          className="folio-card-act"
                          title={article.read ? 'Mark as unread' : 'Mark as read'}
                          aria-label={article.read ? 'Mark as unread' : 'Mark as read'}
                          onClick={(e) => void handleToggleRead(article, e)}
                        >
                          {article.read ? <RotateCcw size={14} /> : <Check size={14} />}
                        </button>
                      </div>
                      <FeedThumbnail src={resolveFolioImageSrc(article)} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
        ) : null}

        {/* Draggable Splitter (desktop only) */}
        {!phoneMode ? (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="Resize article list and reading pane"
          aria-valuenow={feedWidth}
          aria-valuemin={300}
          aria-valuemax={860}
          title="Drag to resize · Double-click to reset"
          className={`folio-splitter${isResizing ? ' is-resizing' : ''}`}
          onPointerDown={(e) => {
            e.preventDefault();
            setIsResizing(true);
          }}
          onDoubleClick={() => setFeedWidth(420)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              setFeedWidth((w) => Math.max(300, w - 24));
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              setFeedWidth((w) => Math.min(860, w + 24));
            }
          }}
        >
          <div className="folio-splitter-pill" />
        </div>
        ) : null}

        {/* Right Reading Pane */}
        {!phoneMode || mobileView === 'reader' ? (
        <main className="folio-reader-pane">
          {!selectedArticle ? (
            <div className="folio-reader-empty">
              <FileText size={32} strokeWidth={1.4} />
              <p className="folio-reader-empty-title">Select an article to read</p>
              <p className="folio-reader-empty-sub">
                Read full saved content, generate an AI TL;DR cached into your Markdown vault, or add personal notes
                that stay compatible with Obsidian.
              </p>
            </div>
          ) : (
            <>
              <div className="folio-reader-bar">
                {phoneMode ? (
                  <button
                    type="button"
                    className="folio-btn-subtle"
                    onClick={() => {
                      if (readerMode === 'browser') {
                        setReaderMode('preview');
                        return;
                      }
                      setMobileView('list');
                    }}
                    data-testid="folio-phone-back"
                  >
                    <ArrowLeft size={14} />
                    <span>{readerMode === 'browser' ? 'Back to preview' : 'Back'}</span>
                  </button>
                ) : (
                  <span className="folio-reader-source">
                    {selectedArticle.sourceName}
                    {selectedArticle.officialSource ? ' · Official' : ''}
                  </span>
                )}
                <div className="folio-reader-bar-actions">
                  {isSafeHttpUrl(selectedArticle.canonicalUrl) ? (
                    <div className="folio-seg folio-reader-mode-seg" role="tablist" aria-label="Article view mode">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={readerMode === 'preview'}
                        className={readerMode === 'preview' ? 'is-active' : ''}
                        onClick={() => setReaderMode('preview')}
                        data-testid="folio-mode-preview"
                      >
                        <BookOpen size={12} />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={readerMode === 'browser'}
                        className={readerMode === 'browser' ? 'is-active' : ''}
                        onClick={() => setReaderMode('browser')}
                        data-testid="folio-mode-browser"
                      >
                        <Globe size={12} />
                        <span>Browser</span>
                      </button>
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className="folio-btn-subtle"
                    onClick={() => void handleToggleRead(selectedArticle)}
                  >
                    {selectedArticle.read ? <RotateCcw size={14} /> : <Check size={14} />}
                    <span>{phoneMode ? (selectedArticle.read ? 'Unread' : 'Read') : (selectedArticle.read ? 'Mark Unread' : 'Mark Read')}</span>
                  </button>
                  <button
                    type="button"
                    className={`folio-btn-subtle${selectedArticle.starred ? ' is-starred' : ''}`}
                    onClick={() => void handleToggleStar(selectedArticle)}
                  >
                    <Star size={14} fill={selectedArticle.starred ? 'currentColor' : 'none'} />
                    {!phoneMode ? <span>{selectedArticle.starred ? 'Starred' : 'Star'}</span> : null}
                  </button>
                  <button
                    type="button"
                    className={`folio-btn-subtle${showMarkdown && readerMode === 'preview' ? ' is-accent' : ''}`}
                    onClick={() => {
                      if (readerMode !== 'preview') setReaderMode('preview');
                      void handleToggleMarkdown();
                    }}
                    title="Inspect Markdown file"
                  >
                    <Code2 size={14} />
                    {!phoneMode ? <span>Vault .md</span> : null}
                  </button>
                </div>
              </div>

              {readerMode === 'browser' && isSafeHttpUrl(selectedArticle.canonicalUrl) ? (
                <NewsFolioBrowser
                  url={selectedArticle.canonicalUrl}
                  onBackToPreview={phoneMode ? () => setReaderMode('preview') : undefined}
                  onFrameBlocked={() => {
                    setBannerMessage(
                      'This publisher blocks in-app viewing. Use Back to preview, or External for the system browser.',
                    );
                  }}
                />
              ) : (
                <div ref={readerScrollRef} className="folio-reader-scroll">
                  <article className="folio-article">
                    <header className="folio-article-head">
                      <div className="folio-article-meta">
                        <span className="folio-card-source">{selectedArticle.sourceName}</span>
                        <span aria-hidden="true">·</span>
                        <time dateTime={selectedArticle.publishedAt}>{selectedPublishedStr}</time>
                        {selectedTopicNames ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="folio-card-topic">{selectedTopicNames}</span>
                          </>
                        ) : null}
                      </div>
                      <h1>{selectedArticle.title}</h1>
                      <div className="folio-article-links">
                        {isSafeHttpUrl(selectedArticle.canonicalUrl) ? (
                          <button
                            type="button"
                            className="folio-orig-link"
                            onClick={() => setReaderMode('browser')}
                            data-testid="folio-open-original"
                          >
                            <span>Open original article</span>
                            <Globe size={13} />
                          </button>
                        ) : null}
                    {fetchingFullId === selectedArticle.id ? (
                      <span className="folio-fetch-inline">
                        <RefreshCw size={12} className="is-spinning" />
                        <span>Fetching full article…</span>
                      </span>
                    ) : (
                      <>
                        <span className="folio-completeness">
                          {selectedArticle.contentCompleteness === 'full'
                            ? 'Full text saved in vault'
                            : selectedArticle.contentCompleteness === 'excerpt'
                              ? 'Feed excerpt saved'
                              : 'Headline only'}
                          {selectedArticle.starred ? ' · Available offline' : ''}
                        </span>
                        {isRealRemoteArticleUrl(selectedArticle.canonicalUrl) && !phoneHomeOffline ? (
                          <button
                            type="button"
                            className="folio-fetch-link"
                            onClick={() => void handleFetchFullArticle(selectedArticle, true)}
                          >
                            {selectedArticle.contentCompleteness === 'full' ? 'Re-fetch text' : 'Fetch full article'}
                          </button>
                        ) : null}
                        {phoneHomeOffline && selectedArticle.contentCompleteness !== 'full' ? (
                          <span className="folio-completeness">Full-article fetch unavailable offline</span>
                        ) : null}
                      </>
                    )}
                  </div>
                </header>

                {(() => {
                  const heroSrc = resolveFolioImageSrc(selectedArticle, 'hero');
                  if (!heroSrc || heroImageState === 'error') return null;
                  const isLocalMedia = heroSrc.startsWith('mmg-media:');
                  return (
                    <figure
                      className="folio-hero"
                      style={
                        heroImageState === 'loaded'
                          ? undefined
                          : { maxHeight: 0, borderWidth: 0, margin: 0, opacity: 0, overflow: 'hidden' }
                      }
                    >
                      <img
                        src={heroSrc}
                        alt={selectedArticle.title}
                        decoding="async"
                        referrerPolicy={isLocalMedia ? undefined : 'no-referrer'}
                        onLoad={() => setHeroImageState('loaded')}
                        onError={() => setHeroImageState('error')}
                      />
                    </figure>
                  );
                })()}

                {showMarkdown && rawMarkdown ? (
                  <section className="folio-panel">
                    <div className="folio-panel-head">
                      <span className="folio-mono">{rawMarkdown.relativePath}</span>
                      <button type="button" className="folio-btn-subtle" onClick={handleDownloadMarkdown}>
                        <Download size={13} />
                        <span>Download .md</span>
                      </button>
                    </div>
                    <pre className="folio-raw-md">{rawMarkdown.markdown}</pre>
                  </section>
                ) : null}

                <section className="folio-panel">
                  <div className="folio-panel-head">
                    <div>
                      <h2>TL;DR Summary</h2>
                      {selectedArticle.summary && (summaryBasisLabel || selectedArticle.summaryModel) ? (
                        <p className="folio-panel-sub">
                          {summaryBasisLabel}
                          {selectedArticle.summaryModel ? ` · ${selectedArticle.summaryModel}` : ''}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="folio-btn-subtle"
                      disabled={summarizingId === selectedArticle.id}
                      onClick={() => void handleSummarize(selectedArticle, Boolean(selectedArticle.summary))}
                    >
                      {summarizingId === selectedArticle.id ? (
                        <>
                          <RefreshCw size={14} className="is-spinning" />
                          <span>Summarizing…</span>
                        </>
                      ) : selectedArticle.summary ? (
                        <>
                          <RefreshCw size={14} />
                          <span>Regenerate</span>
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} />
                          <span>Summarize</span>
                        </>
                      )}
                    </button>
                  </div>
                  {selectedArticle.summary ? (
                    <NewsFolioMarkdown content={selectedArticle.summary} />
                  ) : (
                    <p className="folio-panel-hint">
                      Generate a concise TL;DR covering what happened and why it matters. Summaries are cached directly
                      inside this article’s Markdown file.
                    </p>
                  )}
                </section>

                <section className="folio-body">
                  {fetchingFullId === selectedArticle.id && selectedArticle.contentCompleteness !== 'full' ? (
                    <div className="folio-fetch-banner">
                      <RefreshCw size={13} className="is-spinning" />
                      <span>Loading full readable article from publisher…</span>
                    </div>
                  ) : null}
                  {selectedArticle.savedContent ? (
                    <NewsFolioMarkdown
                      content={selectedArticle.savedContent}
                      prose
                      refererUrl={selectedArticle.canonicalUrl}
                    />
                  ) : selectedArticle.excerpt ? (
                    <p className="folio-prose-fallback">{selectedArticle.excerpt}</p>
                  ) : (
                    <p className="folio-panel-hint">
                      No body text was included in this feed item. Use “Fetch full article” above while online, or open
                      the original URL.
                    </p>
                  )}
                </section>

                <section className="folio-notes">
                  <div className="folio-notes-head">
                    <label htmlFor="folio-user-notes">Personal Notes (saved to ## Notes in Markdown)</label>
                    {notesSavedNotice ? <span className="folio-saved-pill">Saved to vault</span> : null}
                  </div>
                  <textarea
                    id="folio-user-notes"
                    rows={4}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Write notes here or edit ## Notes directly in Obsidian…"
                  />
                  <div className="folio-notes-foot">
                    <span>External Obsidian edits &amp; unfamiliar front-matter fields are preserved automatically.</span>
                    <button
                      type="button"
                      className="folio-btn-save"
                      disabled={notesSaving || notesDraft === (selectedArticle.userNotes || '')}
                      onClick={() => void handleSaveNotes()}
                    >
                      {notesSaving ? 'Saving…' : 'Save Notes'}
                    </button>
                  </div>
                </section>
              </article>
            </div>
              )}
            </>
          )}
        </main>
        ) : null}
      </div>

      <NewsFolioTopicsModal
        open={topicsModalOpen}
        topics={vault.topics}
        sources={vault.sources}
        vaultDir={vaultDir}
        allowVaultImport={!phoneMode}
        onClose={() => setTopicsModalOpen(false)}
        onSaveTopic={async (topic) => {
          if (!window.mmg?.workforce?.newsFolioSaveTopic) return false;
          const res = (await window.mmg.workforce.newsFolioSaveTopic(topic)) as {
            ok?: boolean;
            vault?: FolioVaultDto;
            message?: string;
          };
          applyResult(res);
          return Boolean(res.ok);
        }}
        onDeleteTopic={async (id) => {
          if (!window.mmg?.workforce?.newsFolioDeleteTopic) return;
          const res = (await window.mmg.workforce.newsFolioDeleteTopic({ id })) as {
            ok?: boolean;
            vault?: FolioVaultDto;
            message?: string;
          };
          applyResult(res);
        }}
        onReorderTopics={async (orderedIds) => {
          if (!window.mmg?.workforce?.newsFolioReorderTopics) return;
          const res = (await window.mmg.workforce.newsFolioReorderTopics({ orderedIds })) as {
            ok?: boolean;
            vault?: FolioVaultDto;
            message?: string;
          };
          applyResult(res);
        }}
        onGenerateTopicWithAi={async (prompt) => {
          if (!window.mmg?.workforce?.newsFolioGenerateTopic) {
            return { ok: false, message: 'AI topic generation is unavailable.' };
          }
          return (await window.mmg.workforce.newsFolioGenerateTopic({ prompt })) as {
            ok: boolean;
            suggestion?: FolioGeneratedTopicDraftDto;
            message?: string;
          };
        }}
        onCreateTopicFromAi={async (payload) => {
          if (!window.mmg?.workforce?.newsFolioCreateTopicFromAi) return false;
          const res = (await window.mmg.workforce.newsFolioCreateTopicFromAi(payload)) as {
            ok?: boolean;
            vault?: FolioVaultDto;
            message?: string;
          };
          applyResult(res);
          return Boolean(res.ok);
        }}
        onSaveSource={async (source) => {
          if (!window.mmg?.workforce?.newsFolioSaveSource) return false;
          const res = (await window.mmg.workforce.newsFolioSaveSource(source)) as {
            ok?: boolean;
            vault?: FolioVaultDto;
            message?: string;
          };
          applyResult(res);
          return Boolean(res.ok);
        }}
        onDeleteSource={async (id) => {
          if (!window.mmg?.workforce?.newsFolioRemoveSource) return;
          const res = (await window.mmg.workforce.newsFolioRemoveSource({ id })) as {
            ok?: boolean;
            vault?: FolioVaultDto;
            message?: string;
          };
          applyResult(res);
        }}
        onTestSource={async (id) => {
          if (!window.mmg?.workforce?.newsFolioTestSource) return { ok: false, error: 'Unavailable' };
          return (await window.mmg.workforce.newsFolioTestSource({ id })) as {
            ok: boolean;
            itemCount?: number;
            sampleTitles?: string[];
            error?: string;
          };
        }}
        onImportVault={handleImportVault}
        onSeedDefaults={() => handleSeedDefaults(true)}
        onRecategorize={handleRecategorize}
      />
    </section>
  );
}
