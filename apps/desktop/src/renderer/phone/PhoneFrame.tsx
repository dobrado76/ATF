import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  phoneMoreActivePrefixes,
  phonePrimarySurfaces,
  phoneSectionLabel,
  phoneShowMoreSurfaces,
  type PhoneModuleSurface,
} from '@mmg/domain/libraryProfile';
import {
  Camera,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MessageSquare,
  Newspaper,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ModalBackdrop } from '../components/ModalBackdrop';
import { NotificationCenter } from '../components/NotificationCenter';
import { OwnerReviewNotificationWatcher } from '../components/OwnerReviewNotificationWatcher';
import { StatusBar } from '../components/StatusBar';
import { flashStatus } from '../state/statusBar';
import { PhoneApprovals, PhoneDeliverables } from './PhoneApprovalsDeliverables';
import { PhoneBlogs, PhoneCalendar, PhoneSearch } from './PhoneBlogsCalendarSearch';
import { PhoneBoards } from './PhoneBoards';
import { PhoneDashboard } from './PhoneDashboard';
import {
  PhoneCampaigns,
  PhoneChannels,
  PhoneCoverage,
  PhoneDailyChecks,
  PhoneJobs,
  PhoneMetrics,
  PhoneReports,
  PhoneReviewBoard,
  PhoneVideoStudioHint,
} from './PhoneExtraSurfaces';
import { PhoneFlashBanner } from './PhoneFlashBanner';
import { PhoneHomeLinkOverlay } from './PhoneHomeLinkOverlay';
import { ComputerUseLiveBanner } from '../components/ComputerUseLiveBanner';
import { subscribePhoneHomeLink } from './phoneHomeLink';
import {
  flushAllPhonePromptOutboxes,
  totalPendingPhonePromptCount,
} from './phoneGlobalOutbox';
import { PHONE_OUTBOX_CHANGED_EVENT } from './phoneChatOutbox';
import { PhoneJarvis } from './PhoneJarvis';
import { PhoneMediaManager } from './PhoneMediaManager';
import { PhoneMemory } from './PhoneMemory';
import { phoneMoreIcon } from './phoneMoreIcons';
import { PhoneProjectsIps } from './PhoneProjectsIps';
import { PhoneTasks } from './PhoneTasks';
import { PhoneSprints } from './PhoneSprints';
import { PhoneGantt } from './PhoneGantt';
import { PhoneWiki } from './PhoneWiki';
import {
  fetchPendingPhoneApprovalCount,
  PHONE_APPROVALS_POLL_MS,
  PHONE_WORKFORCE_DESK_UPDATED_EVENT,
  phoneApprovalsBadgeView,
} from './phoneApprovalsBadge';
import { requestHomeBccRestart } from './phoneHomeRestart';
import { PHONE_HOME_RECOVERED_EVENT } from './phoneHomeRestartPopup';
import { captureAndUploadPhoneScreenshot } from './phoneScreenshot';
import {
  clearPhonePairing,
  installPhoneBridge,
  phoneBridgeInstalled,
  probePhoneHome,
  readPhoneLibraryId,
  readPhonePairing,
  writePhoneLibraryId,
  writePhonePairing,
  type PhoneLibrary,
} from './phoneBridge';
import {
  isPlainBrowserDocument,
  phoneFrameRootClassName,
  phoneLayoutNeedsPairing,
  phoneSurfaceHomeAddress,
} from './phoneLocation';
import { PHONE_SHELL_FIRST_SETUP_HINT } from './phoneShellBoot';
import {
  clearRememberedModuleRoute,
  getRememberedModuleRoute,
  normalizeRememberedRoute,
  phoneModuleIdForRoute,
  recordModuleRoute,
  resolveSidebarNavigationTarget,
} from '../hooks/routeMemory';

const NewsFolioPane = lazy(() =>
  import('../modules/news/NewsFolioPane').then((m) => ({ default: m.NewsFolioPane })),
);
/** Lazy so first paint clears the Opening… splash before AgentWorkbench downloads. */
const PhoneConversation = lazy(() =>
  import('./PhoneConversation').then((m) => ({ default: m.PhoneConversation })),
);

const PHONE_ROUTE_TITLES: Array<{ prefix: string; title: string }> = [
  { prefix: '/phone/dashboard', title: 'Dashboard' },
  { prefix: '/phone/tasks', title: 'Tasks' },
  { prefix: '/phone/sprints', title: 'Sprints' },
  { prefix: '/phone/boards', title: 'Board' },
  { prefix: '/phone/gantt', title: 'Gantt' },
  { prefix: '/phone/news', title: 'News' },
  { prefix: '/phone/wiki', title: 'Wiki' },
  { prefix: '/phone/projects', title: 'Projects & IPs' },
  { prefix: '/phone/memory', title: 'Memory' },
  { prefix: '/phone/approvals', title: 'Approvals' },
  { prefix: '/phone/deliverables', title: 'Deliverables' },
  { prefix: '/phone/blogs', title: 'Blogs' },
  { prefix: '/phone/calendar', title: 'Agenda' },
  { prefix: '/phone/search', title: 'Search' },
  { prefix: '/phone/jarvis', title: 'Jarvis' },
  { prefix: '/phone/daily-checks', title: 'Daily Checks' },
  { prefix: '/phone/jobs', title: 'Jobs' },
  { prefix: '/phone/review-board', title: 'Review Board' },
  { prefix: '/phone/campaigns', title: 'Campaigns' },
  { prefix: '/phone/channels', title: 'Channels' },
  { prefix: '/phone/coverage', title: 'Coverage' },
  { prefix: '/phone/metrics', title: 'Metrics' },
  { prefix: '/phone/reports', title: 'Reports' },
  { prefix: '/phone/media', title: 'Media Manager' },
  { prefix: '/phone/video-studio', title: 'Video Studio' },
];

function routeTitle(pathname: string): string {
  const hit = PHONE_ROUTE_TITLES.find((item) => pathname.startsWith(item.prefix));
  return hit?.title ?? 'Workforce Chat';
}

function groupShowMore(surfaces: PhoneModuleSurface[]): Array<{ section: string; label: string; tiles: PhoneModuleSurface[] }> {
  const order: PhoneModuleSurface['section'][] = ['work', 'command', 'knowledge', 'org', 'market', 'studio', 'utility'];
  const bySection = new Map<string, PhoneModuleSurface[]>();
  for (const tile of surfaces) {
    const list = bySection.get(tile.section) ?? [];
    list.push(tile);
    bySection.set(tile.section, list);
  }
  return order
    .filter((section) => (bySection.get(section)?.length ?? 0) > 0)
    .map((section) => ({
      section,
      label: phoneSectionLabel(section),
      tiles: bySection.get(section) ?? [],
    }));
}

function PhoneSections({
  libraries,
  activeLibrary,
  onSwitchLibrary,
  onDisconnect,
}: {
  libraries: PhoneLibrary[];
  activeLibrary: PhoneLibrary | null;
  onSwitchLibrary?: (lib: PhoneLibrary) => void;
  onDisconnect?: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showMoreSections, setShowMoreSections] = useState(false);
  const [approvalCount, setApprovalCount] = useState(0);
  const [restartingHome, setRestartingHome] = useState(false);
  const [uploadingScreenshot, setUploadingScreenshot] = useState(false);
  const path = location.pathname;
  const activeLibraryId = activeLibrary?.id ?? readPhoneLibraryId();
  const currentPhoneModule = phoneModuleIdForRoute(path);
  const primaryTiles = useMemo(() => phonePrimarySurfaces(), []);
  const moreGroups = useMemo(() => groupShowMore(phoneShowMoreSurfaces()), []);
  const showDashboard = path.startsWith('/phone/dashboard');
  const showChat = path === '/phone' || path === '/phone/';
  const showTasks = path.startsWith('/phone/tasks');
  const showJarvis = path.startsWith('/phone/jarvis');
  const showRouted = !showDashboard && !showChat && !showTasks && !showJarvis;

  // Remember the last visited sub-route + query string per phone module.
  useEffect(() => {
    if (!currentPhoneModule) return;
    recordModuleRoute(
      'phone',
      currentPhoneModule,
      normalizeRememberedRoute(location.pathname, location.search),
      { libraryId: activeLibraryId },
    );
  }, [currentPhoneModule, location.pathname, location.search, activeLibraryId]);
  // Keep Home / Chat / Tasks / Jarvis mounted after first visit so KPIs, threads, and active voice survive navigation.
  const [seen, setSeen] = useState({
    dashboard: showDashboard,
    chat: showChat,
    tasks: showTasks,
    jarvis: showJarvis,
  });

  useEffect(() => {
    setSeen((prev) => ({
      dashboard: prev.dashboard || showDashboard,
      chat: prev.chat || showChat,
      tasks: prev.tasks || showTasks,
      jarvis: prev.jarvis || showJarvis,
    }));
  }, [showDashboard, showChat, showTasks, showJarvis]);

  // Keep Shield in sync with the live Approvals queue (not only on route change).
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      void fetchPendingPhoneApprovalCount()
        .then((count) => {
          if (!cancelled) setApprovalCount(count);
        })
        .catch(() => undefined);
    };
    refresh();
    const timer = window.setInterval(refresh, PHONE_APPROVALS_POLL_MS);
    const onRecovered = () => refresh();
    const onDeskUpdated = () => refresh();
    window.addEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
    window.addEventListener(PHONE_WORKFORCE_DESK_UPDATED_EVENT, onDeskUpdated);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
      window.removeEventListener(PHONE_WORKFORCE_DESK_UPDATED_EVENT, onDeskUpdated);
    };
  }, []);

  const title = routeTitle(location.pathname);
  const approvalsBadge = phoneApprovalsBadgeView(approvalCount);
  const isMoreActive = phoneMoreActivePrefixes().some(
    (prefix) =>
      prefix !== '/phone/tasks' &&
      prefix !== '/phone/news' &&
      location.pathname.startsWith(prefix),
  );

  const openFromDrawer = (to: string) => {
    setDrawerOpen(false);
    setShowMoreSections(false);
    const modId = phoneModuleIdForRoute(to);
    if (!modId) {
      navigate(to);
      return;
    }
    const { target, reset } = resolveSidebarNavigationTarget({
      surface: 'phone',
      moduleId: modId,
      rootRoute: to,
      currentModuleId: currentPhoneModule,
      libraryId: activeLibraryId,
    });
    navigate(target, reset ? { state: { resetModule: true, resetAt: Date.now() } } : undefined);
  };

  const renderTile = (tile: PhoneModuleSurface) => {
    const label =
      tile.moduleId === 'approvals' && approvalsBadge.showMiniBadge
        ? `${tile.label} (${approvalsBadge.count})`
        : tile.label;
    return (
      <button
        key={tile.moduleId}
        type="button"
        className="phone-app-tile"
        data-testid={`phone-more-tile-${tile.moduleId}`}
        title={tile.label}
        aria-label={tile.label}
        onClick={() => openFromDrawer(tile.phoneRoute)}
      >
        {phoneMoreIcon(tile)}
        <span>{label}</span>
      </button>
    );
  };

  // Global WhatsApp-style durable prompt flusher: runs across ALL tabs and employees
  // on boot, foreground/unlock, network online, home recover, and every 15s while queued.
  useEffect(() => {
    const flushNow = () => {
      if (totalPendingPhonePromptCount() === 0) return;
      void flushAllPhonePromptOutboxes().catch(() => undefined);
    };
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      flushNow();
    };
    const unsubLink = subscribePhoneHomeLink((next) => {
      if (next.status === 'ok') flushNow();
    });
    window.addEventListener(PHONE_HOME_RECOVERED_EVENT, flushNow);
    window.addEventListener(PHONE_OUTBOX_CHANGED_EVENT, flushNow);
    window.addEventListener('online', flushNow);
    window.addEventListener('focus', flushNow);
    window.addEventListener('pageshow', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    // Flush immediately on app open (even if homeLinkState hasn't settled to 'ok' yet).
    flushNow();
    const retryTimer = window.setInterval(flushNow, 15_000);
    return () => {
      unsubLink();
      window.removeEventListener(PHONE_HOME_RECOVERED_EVENT, flushNow);
      window.removeEventListener(PHONE_OUTBOX_CHANGED_EVENT, flushNow);
      window.removeEventListener('online', flushNow);
      window.removeEventListener('focus', flushNow);
      window.removeEventListener('pageshow', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(retryTimer);
    };
  }, []);

  return (
    <div className={phoneFrameRootClassName()} data-testid="phone-frame">
      <header className="phone-topbar">
        <div className="phone-topbar-left">
          <h1 className="phone-topbar-title">{title}</h1>
          {activeLibrary ? <span className="phone-lib-pill">{activeLibrary.name}</span> : null}
        </div>
        <div className="phone-topbar-actions">
          <button
            type="button"
            className={`kf-icon-btn${uploadingScreenshot ? ' is-accent' : ''}`}
            title="Screenshot to Desktop clipboard"
            aria-label="Screenshot to Desktop clipboard"
            data-testid="phone-screenshot-btn"
            disabled={uploadingScreenshot}
            onClick={() => {
              void captureAndUploadPhoneScreenshot({
                route: location.pathname,
                onBusyChange: setUploadingScreenshot,
              }).then((result) => {
                if (result.ok) {
                  flashStatus(result.message, 'success', 6_000);
                } else if (!result.cancelled) {
                  flashStatus(result.message, 'warning', 8_000);
                }
              });
            }}
          >
            <Camera size={16} />
          </button>
          <button
            type="button"
            className={`kf-icon-btn${location.pathname.startsWith('/phone/search') ? ' is-accent' : ''}`}
            title="Search library"
            aria-label="Search library"
            onClick={() => navigate('/phone/search')}
          >
            <Search size={16} />
          </button>
          <NotificationCenter variant="phone" />
          <button
            type="button"
            className={`kf-icon-btn phone-badge-btn${location.pathname.startsWith('/phone/approvals') ? ' is-accent' : approvalsBadge.isWarn ? ' is-warn' : ''}`}
            title={approvalsBadge.title}
            aria-label="Approvals"
            data-testid="phone-approvals-badge"
            data-pending={approvalsBadge.count}
            onClick={() => navigate('/phone/approvals')}
          >
            <ShieldCheck size={16} />
            {approvalsBadge.showMiniBadge ? <span className="phone-mini-badge">{approvalsBadge.count}</span> : null}
          </button>
        </div>
      </header>

      <PhoneHomeLinkOverlay />
      <PhoneFlashBanner />
      <ComputerUseLiveBanner compact />
      <OwnerReviewNotificationWatcher />
      {window.mmg?.previewBranch ? (
        <div className="demo-banner" data-testid="phone-branch-preview-banner">
          Sandboxed UI preview of branch <code>{window.mmg.previewBranch}</code> — background workforce and watchers are disabled.
        </div>
      ) : null}

      <main id="main-workspace" className="phone-main">
        <div className={`phone-keep${showDashboard ? ' is-active' : ''}`} aria-hidden={!showDashboard}>
          {seen.dashboard ? <PhoneDashboard /> : null}
        </div>
        <div className={`phone-keep${showChat ? ' is-active' : ''}`} aria-hidden={!showChat}>
          {seen.chat ? (
            <Suspense fallback={<p className="phone-muted" style={{ padding: 12 }}>Opening Chat…</p>}>
              <PhoneConversation />
            </Suspense>
          ) : null}
        </div>
        <div className={`phone-keep${showTasks ? ' is-active' : ''}`} aria-hidden={!showTasks}>
          {seen.tasks ? <PhoneTasks /> : null}
        </div>
        <div className={`phone-keep${showJarvis ? ' is-active' : ''}`} aria-hidden={!showJarvis}>
          {seen.jarvis ? <PhoneJarvis /> : null}
        </div>
        {showRouted ? (
          <Routes>
            <Route
              path="/phone/news"
              element={(
                <div className="phone-news-wrap">
                  <Suspense fallback={<p className="phone-muted" style={{ padding: 12 }}>Opening News…</p>}>
                    <NewsFolioPane phoneMode />
                  </Suspense>
                </div>
              )}
            />
            <Route path="/phone/wiki" element={<PhoneWiki />} />
            <Route path="/phone/projects" element={<PhoneProjectsIps />} />
            <Route path="/phone/memory" element={<PhoneMemory />} />
            <Route path="/phone/approvals" element={<PhoneApprovals onCountChange={setApprovalCount} />} />
            <Route path="/phone/deliverables" element={<PhoneDeliverables />} />
            <Route path="/phone/blogs" element={<PhoneBlogs />} />
            <Route path="/phone/calendar" element={<PhoneCalendar />} />
            <Route path="/phone/sprints" element={<PhoneSprints />} />
            <Route path="/phone/boards" element={<PhoneBoards />} />
            <Route path="/phone/gantt" element={<PhoneGantt />} />
            <Route path="/phone/search" element={<PhoneSearch />} />
            <Route path="/phone/daily-checks" element={<PhoneDailyChecks />} />
            <Route path="/phone/jobs" element={<PhoneJobs />} />
            <Route path="/phone/review-board" element={<PhoneReviewBoard />} />
            <Route path="/phone/campaigns" element={<PhoneCampaigns />} />
            <Route path="/phone/channels" element={<PhoneChannels />} />
            <Route path="/phone/coverage" element={<PhoneCoverage />} />
            <Route path="/phone/metrics" element={<PhoneMetrics />} />
            <Route path="/phone/reports" element={<PhoneReports />} />
            <Route path="/phone/media" element={<PhoneMediaManager />} />
            <Route path="/phone/video-studio" element={<PhoneVideoStudioHint />} />
          </Routes>
        ) : null}
      </main>

      <nav className="phone-bottom-nav" aria-label="Primary mobile navigation">
        {([
          { moduleId: 'dashboard', rootRoute: '/phone/dashboard', label: 'Home', end: false, Icon: LayoutDashboard },
          { moduleId: 'chat', rootRoute: '/phone', label: 'Chat', end: true, Icon: MessageSquare },
          { moduleId: 'tasks', rootRoute: '/phone/tasks', label: 'Tasks', end: false, Icon: CheckSquare },
          { moduleId: 'news', rootRoute: '/phone/news', label: 'News', end: false, Icon: Newspaper },
        ] as const).map(({ moduleId, rootRoute, label, end, Icon }) => {
          const isCurrent = currentPhoneModule === moduleId;
          const target = isCurrent
            ? rootRoute
            : getRememberedModuleRoute('phone', moduleId, rootRoute, { libraryId: activeLibraryId });
          return (
            <NavLink
              key={moduleId}
              to={target}
              end={end}
              className={({ isActive }) => `phone-tab${isActive || isCurrent ? ' is-active' : ''}`}
              onClick={(event) => {
                if (isCurrent) {
                  event.preventDefault();
                  clearRememberedModuleRoute('phone', moduleId, { libraryId: activeLibraryId });
                  navigate(rootRoute, { state: { resetModule: true, resetAt: Date.now() } });
                }
              }}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          className={`phone-tab${drawerOpen || isMoreActive ? ' is-active' : ''}`}
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen((v) => !v)}
        >
          <LayoutGrid size={18} strokeWidth={1.8} />
          <span>More</span>
        </button>
      </nav>

      {drawerOpen ? (
        <ModalBackdrop
          onClose={() => {
            setDrawerOpen(false);
            setShowMoreSections(false);
          }}
          allowBackdropDismiss
        >
          <div className="phone-drawer-sheet" role="dialog" aria-modal="true" aria-label="All sections" onClick={(e) => e.stopPropagation()}>
            <div className="phone-card-head" style={{ marginBottom: 12 }}>
              <strong style={{ fontSize: '0.95rem' }}>Business Control Centre</strong>
              <button
                type="button"
                className="kf-icon-btn"
                aria-label="Close menu"
                onClick={() => {
                  setDrawerOpen(false);
                  setShowMoreSections(false);
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="phone-more-section-label">Work &amp; frequent</div>
            <div className="phone-app-grid" data-testid="phone-more-primary-grid">
              {primaryTiles.map((tile) => renderTile(tile))}
            </div>

            <div className="phone-drawer-section" style={{ borderTop: 'none', paddingTop: 8, marginTop: 8 }}>
              <button
                type="button"
                className="btn phone-more-toggle"
                data-testid="phone-more-show-more"
                aria-expanded={showMoreSections}
                onClick={() => setShowMoreSections((v) => !v)}
              >
                {showMoreSections ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                <span>{showMoreSections ? 'Show less' : 'Show more'}</span>
              </button>
            </div>

            {showMoreSections ? (
              <div data-testid="phone-more-extra-sections">
                {moreGroups.map((group) => (
                  <div key={group.section} className="phone-drawer-section" style={{ borderTop: 'none', paddingTop: 4 }}>
                    <div className="phone-more-section-label">{group.label}</div>
                    <div className="phone-app-grid">{group.tiles.map((tile) => renderTile(tile))}</div>
                  </div>
                ))}
              </div>
            ) : null}

            {libraries.length > 1 && onSwitchLibrary ? (
              <div className="phone-drawer-section">
                <div className="phone-muted" style={{ fontSize: 11, marginBottom: 6 }}>Switch library</div>
                <div className="phone-pill-wrap">
                  {libraries.map((lib) => (
                    <button
                      key={lib.id}
                      type="button"
                      className={`phone-filter-pill${activeLibrary?.id === lib.id ? ' is-active' : ''}`}
                      onClick={() => {
                        onSwitchLibrary(lib);
                        setDrawerOpen(false);
                        setShowMoreSections(false);
                      }}
                    >
                      {lib.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="phone-drawer-section phone-drawer-footer-actions" data-testid="phone-more-footer-actions">
              <button
                type="button"
                className="btn phone-drawer-action"
                data-testid="phone-more-restart-home"
                disabled={restartingHome}
                title="Restart Business Control Centre on the home computer"
                aria-label="Restart home BCC"
                onClick={() => {
                  setRestartingHome(true);
                  void requestHomeBccRestart()
                    .then((result) => {
                      flashStatus(result.message, result.ok ? 'success' : 'warning', 12_000);
                      if (result.ok) {
                        setDrawerOpen(false);
                        setShowMoreSections(false);
                      }
                    })
                    .finally(() => setRestartingHome(false));
                }}
              >
                <RefreshCw size={14} className={restartingHome ? 'spin' : undefined} />
                <span>{restartingHome ? 'Restarting…' : 'Restart'}</span>
              </button>
              {onDisconnect ? (
                <button
                  type="button"
                  className="btn phone-drawer-action is-danger"
                  data-testid="phone-more-disconnect"
                  title="Disconnect phone"
                  aria-label="Disconnect phone"
                  onClick={() => {
                    setDrawerOpen(false);
                    setShowMoreSections(false);
                    onDisconnect();
                  }}
                >
                  <LogOut size={14} />
                  <span>Disconnect</span>
                </button>
              ) : null}
            </div>
          </div>
        </ModalBackdrop>
      ) : null}

      <StatusBar />
    </div>
  );
}

export function PhoneFrame() {
  const browser = isPlainBrowserDocument();
  const saved = browser ? readPhonePairing() : null;
  const servedAddress = browser ? phoneSurfaceHomeAddress() : '';
  const savedLibIdBoot = browser ? readPhoneLibraryId() : null;
  const canBootFromCache = Boolean(browser && saved?.baseUrl && saved.token && savedLibIdBoot);
  const [paired, setPaired] = useState(() => {
    // Install bridge before first paint so Chat effects never hit unpaired workforce stubs.
    if (browser && canBootFromCache && saved && savedLibIdBoot && !phoneBridgeInstalled()) {
      installPhoneBridge({
        baseUrl: saved.baseUrl,
        token: saved.token,
        libraryId: savedLibIdBoot,
        libraryName: 'Library',
      });
    }
    if (!phoneLayoutNeedsPairing(browser, phoneBridgeInstalled())) return true;
    return canBootFromCache;
  });
  const [address, setAddress] = useState(saved?.baseUrl || servedAddress);
  const [token, setToken] = useState(saved?.token ?? '');
  const [libraries, setLibraries] = useState<PhoneLibrary[]>([]);
  const [activeLibrary, setActiveLibrary] = useState<PhoneLibrary | null>(() => (
    savedLibIdBoot ? { id: savedLibIdBoot, name: 'Library' } : null
  ));
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    if (!browser) return;
    const existing = readPhonePairing();
    if (!existing) {
      setReconnecting(false);
      return;
    }
    let cancelled = false;
    // Background probe — never block the shell behind a full-screen Reconnecting card.
    void probePhoneHome(existing).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setMessage(result.message);
        if (!paired) setReconnecting(false);
        return;
      }
      setLibraries(result.libraries);
      const savedLibId = readPhoneLibraryId();
      const matched = result.libraries.find((l) => l.id === savedLibId) ?? (result.libraries.length === 1 ? result.libraries[0] : null);
      if (matched) {
        writePhoneLibraryId(matched.id);
        setActiveLibrary(matched);
        installPhoneBridge({ ...existing, libraryId: matched.id, libraryName: matched.name });
        setPaired(true);
        setReconnecting(false);
      } else if (!paired) {
        setReconnecting(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [browser, paired]);

  useEffect(() => {
    if (!browser || !paired || libraries.length > 0) return;
    const existing = readPhonePairing();
    if (!existing) return;
    let cancelled = false;
    void probePhoneHome(existing).then((result) => {
      if (cancelled || !result.ok) return;
      setLibraries(result.libraries);
      const savedLibId = readPhoneLibraryId();
      const matched = result.libraries.find((l) => l.id === savedLibId) ?? result.libraries[0] ?? null;
      if (matched) setActiveLibrary(matched);
    });
    return () => {
      cancelled = true;
    };
  }, [browser, paired, libraries.length]);

  const choose = (library: PhoneLibrary) => {
    const pairing = { baseUrl: address.trim(), token: token.trim() };
    writePhonePairing(pairing);
    writePhoneLibraryId(library.id);
    setActiveLibrary(library);
    installPhoneBridge({ ...pairing, libraryId: library.id, libraryName: library.name });
    setPaired(true);
  };

  if (!browser || paired) {
    return (
      <PhoneSections
        libraries={libraries}
        activeLibrary={activeLibrary}
        onSwitchLibrary={browser ? (lib) => {
          const existing = readPhonePairing();
          if (!existing) return;
          writePhoneLibraryId(lib.id);
          setActiveLibrary(lib);
          installPhoneBridge({ ...existing, libraryId: lib.id, libraryName: lib.name });
          window.location.reload();
        } : undefined}
        onDisconnect={browser ? () => {
          clearPhonePairing();
          setPaired(false);
          setActiveLibrary(null);
          setLibraries([]);
        } : undefined}
      />
    );
  }

  if (reconnecting) {
    return (
      <div className={phoneFrameRootClassName()} data-testid="phone-frame">
        <header className="phone-topbar">
          <h1 className="phone-topbar-title">Business Control Centre</h1>
        </header>
        <PhoneFlashBanner />
        <div className="phone-main">
          <div className="phone-screen">
            <div className="phone-card">
              <h2 style={{ margin: '0 0 6px', fontSize: '1rem' }}>Reconnecting…</h2>
              <p className="phone-item-sub">Checking the home library on this Tailscale address.</p>
              {message ? <p className="phone-item-sub" style={{ color: '#f59e0b', marginTop: 8 }}>{message}</p> : null}
            </div>
          </div>
        </div>
        <StatusBar />
      </div>
    );
  }

  return (
    <div className={phoneFrameRootClassName()} data-testid="phone-frame">
      <header className="phone-topbar">
        <h1 className="phone-topbar-title">Business Control Centre</h1>
      </header>
      <PhoneFlashBanner />
      <div className="phone-main">
        <div className="phone-screen">
          <div className="phone-card">
            <h2 style={{ margin: '0 0 6px', fontSize: '1rem' }}>Connect to your home library</h2>
            <p className="phone-item-sub" style={{ marginBottom: 14 }}>
              {servedAddress
                ? 'Paste the server token from Settings → General → Home library connection on your home computer.'
                : 'Enter your home Tailscale address and server token from Settings on your home computer.'}
              {' '}
              {PHONE_SHELL_FIRST_SETUP_HINT}
            </p>
            <form
              className="phone-pair"
              style={{ padding: 0 }}
              onSubmit={(event) => {
                event.preventDefault();
                const pairing = { baseUrl: address.trim(), token: token.trim() };
                if (!pairing.baseUrl || !pairing.token) {
                  setMessage('Enter the home address and the pairing token.');
                  return;
                }
                setBusy(true);
                setMessage('');
                void probePhoneHome(pairing).then((result) => {
                  setBusy(false);
                  if (!result.ok) {
                    setMessage(result.message);
                    return;
                  }
                  writePhonePairing(pairing);
                  setLibraries(result.libraries);
                  if (result.libraries.length === 1) {
                    choose(result.libraries[0]!);
                    return;
                  }
                  if (!result.libraries.length) setMessage('The home computer has no library to open.');
                });
              }}
            >
              <label className="form-field">
                <span>Home address</span>
                <input
                  className="phone-input"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  placeholder="http://100.x.x.x:47321"
                  autoComplete="off"
                  inputMode="url"
                />
              </label>
              <label className="form-field">
                <span>Pairing token</span>
                <input
                  className="phone-input"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  type="password"
                  autoComplete="off"
                />
              </label>
              <button className="btn primary phone-full-btn" type="submit" disabled={busy}>
                {busy ? 'Connecting…' : 'Connect'}
              </button>
              {message ? <p className="phone-item-sub" style={{ color: '#f59e0b', marginTop: 8 }}>{message}</p> : null}
            </form>

            {libraries.length > 1 ? (
              <div style={{ marginTop: 14 }}>
                <div className="phone-card-title" style={{ marginBottom: 8 }}>Choose a library</div>
                <div className="phone-card-list">
                  {libraries.map((library) => (
                    <button key={library.id} type="button" className="btn phone-full-btn" onClick={() => choose(library)}>
                      {library.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
      <StatusBar />
    </div>
  );
}
