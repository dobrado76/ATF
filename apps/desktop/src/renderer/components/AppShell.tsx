import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Bot,
  Briefcase,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  Users,
  FileBarChart,
  FolderInput,
  FolderKanban,
  Gauge,
  HardDrive,
  LayoutDashboard,
  Layers,
  Megaphone,
  FileText,
  BookOpen,
  Newspaper,
  Library,
  PlayCircle,
  Radar,
  Rss,
  MessagesSquare,
  Search,
  Settings,
  Sparkles,
  Globe2,
  Glasses,
  Clapperboard,
  Camera,
  Images,
  PackageCheck,
  Activity,
  Presentation,
  AppWindow,
  FlaskConical,
  Handshake,
  Waypoints,
  Sunrise,
  Mail,
  Building2,
  Compass,
  CircleHelp,
  MessageCircle,
  Timer,
  Mic,
  MicOff,
  type LucideIcon,
} from 'lucide-react';
import { useAppStore } from '../state/appStore';
import { useHoverScrollShortcuts } from '../hooks/useHoverScrollShortcuts';
import {
  clearRememberedModuleRoute,
  getRememberedModuleRoute,
  normalizeRememberedRoute,
  recordModuleRoute,
  resolveSidebarNavigationTarget,
} from '../hooks/routeMemory';
import {
  landingRoute,
  moduleForRoute,
  navGroupForModule,
  term,
} from '@mmg/domain/libraryProfile';
import { applyLibraryBrand, useLibraryProfile, useNavigationModules } from '../state/libraryProfile';
import { PasdSupportOverlay } from './PasdSupportOverlay';
import { CommandPalette } from './CommandPalette';
import { NotificationCenter } from './NotificationCenter';
import { ReminderWatcher } from './ReminderWatcher';
import { OwnerReviewNotificationWatcher } from './OwnerReviewNotificationWatcher';
import { DebugConsole } from './DebugConsole';
import { LibraryManagerDialog } from './LibraryManagerDialog';
import { notify } from '../state/notifications';
import { flashStatus } from '../state/statusBar';
import { hasMmg } from '../mmg/api';
import type { RemoteAppUpdateDto, RemoteAppUpdateProgressDto } from '../../shared/contracts';
import { StatusBar } from './StatusBar';
import { ComputerUseLiveBanner } from './ComputerUseLiveBanner';
import { JarvisGlobalHud } from '../modules/jarvis/JarvisGlobalHud';
import { WorkforceTopbarStrip } from './WorkforceTopbarStrip';
import { useOptionalJarvisShellChrome } from '../modules/jarvis/JarvisGlobalContext';
import headerLogoUrl from '@brand/mmg-logo-32.png';

/** Icon per module id. Labels, order and visibility come from the library profile. */
const MODULE_ICONS: Record<string, { icon: LucideIcon; iconColor: string }> = {
  tracker: { icon: Globe2, iconColor: '#5eb8ff' },
  dashboard: { icon: LayoutDashboard, iconColor: '#7aa2ff' },
  scenarios: { icon: PlayCircle, iconColor: '#facc15' },
  ip: { icon: Layers, iconColor: '#a78bfa' },
  documents: { icon: FileText, iconColor: '#94a3b8' },
  deliverables: { icon: PackageCheck, iconColor: '#86efac' },
  'mission-control': { icon: Activity, iconColor: '#5eead4' },
  wiki: { icon: BookOpen, iconColor: '#d6b370' },
  tests: { icon: FlaskConical, iconColor: '#34d399' },
  flows: { icon: Waypoints, iconColor: '#38bdf8' },
  blogs: { icon: Newspaper, iconColor: '#e8b86d' },
  soe: { icon: Library, iconColor: '#7dd3fc' },
  workforce: { icon: Users, iconColor: '#c084fc' },
  skills: { icon: Sparkles, iconColor: '#f0abfc' },
  'review-board': { icon: Glasses, iconColor: '#fda4af' },
  creative: { icon: Clapperboard, iconColor: '#f9a8d4' },
  media: { icon: Images, iconColor: '#7dd3fc' },
  'video-studio': { icon: Clapperboard, iconColor: '#f472b6' },
  'meeting-room': { icon: Presentation, iconColor: '#a5b4fc' },
  'application-studio': { icon: AppWindow, iconColor: '#5eead4' },
  'scenario-lab': { icon: FlaskConical, iconColor: '#fbbf24' },
  'external-portal': { icon: Handshake, iconColor: '#67e8f9' },
  'memory-explorer': { icon: Waypoints, iconColor: '#a5b4fc' },
  jarvis: { icon: MessageCircle, iconColor: '#67e8f9' },
  'executive-command': { icon: Sunrise, iconColor: '#fcd34d' },
  'email-intelligence': { icon: Mail, iconColor: '#7dd3fc' },
  'business-operations': { icon: Building2, iconColor: '#c4b5fd' },
  'advanced-operations': { icon: BookOpen, iconColor: '#f9a8d4' },
  'capability-discovery': { icon: Compass, iconColor: '#5eead4' },
  screenshots: { icon: Camera, iconColor: '#94a3b8' },
  projects: { icon: FolderKanban, iconColor: '#fbbf24' },
  tasks: { icon: ClipboardList, iconColor: '#fb923c' },
  sprints: { icon: Timer, iconColor: '#4ade80' },
  boards: { icon: Briefcase, iconColor: '#c4a484' },
  gantt: { icon: Waypoints, iconColor: '#38bdf8' },
  calendar: { icon: CalendarClock, iconColor: '#f472b6' },
  'daily-checks': { icon: CheckSquare, iconColor: '#4ade80' },
  jobs: { icon: HardDrive, iconColor: '#67e8f9' },
  campaigns: { icon: Megaphone, iconColor: '#f87171' },
  news: { icon: Rss, iconColor: '#38bdf8' },
  channels: { icon: MessagesSquare, iconColor: '#67e8f9' },
  coverage: { icon: Radar, iconColor: '#2dd4bf' },
  metrics: { icon: Gauge, iconColor: '#34d399' },
  reports: { icon: FileBarChart, iconColor: '#60a5fa' },
  import: { icon: FolderInput, iconColor: '#86efac' },
  search: { icon: Search, iconColor: '#38bdf8' },
  ai: { icon: Bot, iconColor: '#e879f9' },
  settings: { icon: Settings, iconColor: '#a8b0bd' },
};

export function AppShell({ children }: { children: ReactNode }) {
  useHoverScrollShortcuts();
  const status = useAppStore((s) => s.status);
  const ready = useAppStore((s) => s.ready);
  const rebuild = useAppStore((s) => s.rebuild);
  const userTheme = useAppStore((s) => s.theme);
  const profileDto = useLibraryProfile((s) => s.dto);
  const loadProfile = useLibraryProfile((s) => s.load);
  const modules = useNavigationModules();
  const profile = profileDto?.profile ?? null;
  const identity = profile?.identity;
  const demo = profileDto?.demo ?? null;
  const presenting = !!demo?.settings.presentationMode;
  const setTheme = useAppStore((s) => s.setTheme);
  const logo =
    (userTheme === 'light' ? profileDto?.assets.logoLight : undefined) ?? profileDto?.assets.logo;
  useEffect(() => {
    void loadProfile(status?.open ? status.libraryId : null);
  }, [status?.libraryId, status?.open, loadProfile]);
  useEffect(() => {
    applyLibraryBrand(profileDto, userTheme);
  }, [profileDto, userTheme]);
  const navigate = useNavigate();
  const location = useLocation();
  // Coarse chrome only — must not subscribe to voice meter ticks (audioLevel).
  const jarvis = useOptionalJarvisShellChrome();
  const settingsActive = location.pathname === '/settings' || location.pathname.startsWith('/settings/');
  const routeModule = moduleForRoute(location.pathname);
  const activeLibraryId = status?.libraryId ?? null;

  // Record last visited sub-route + query string per module so returning via the sidebar
  // restores where the user left off.
  useEffect(() => {
    if (!routeModule) return;
    recordModuleRoute(
      'desktop',
      routeModule.id,
      normalizeRememberedRoute(location.pathname, location.search),
      { libraryId: activeLibraryId },
    );
  }, [routeModule, location.pathname, location.search, activeLibraryId]);
  const profileLibraryId = useLibraryProfile((s) => s.libraryId);
  const shownLibrary = useRef<string | null>(null);
  const themeSeededForLibrary = useRef<string | null>(null);
  useEffect(() => {
    if (!profileLibraryId) {
      themeSeededForLibrary.current = null;
      return;
    }
    const previous = shownLibrary.current;
    shownLibrary.current = profileLibraryId;
    // A cold start keeps the restored route; only a switch goes to the library's landing page.
    if (previous && previous !== profileLibraryId) navigate(landingRoute(profile), { replace: true });
    // Wait for the profile fetch so themePreference is known; then seed once per open.
    if (!profileDto || themeSeededForLibrary.current === profileLibraryId) return;
    themeSeededForLibrary.current = profileLibraryId;
    const preferred = identity?.themePreference;
    if (preferred === 'dark' || preferred === 'light') void setTheme(preferred);
  }, [profileLibraryId, profileDto, profile, identity?.themePreference, navigate, setTheme]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [pasdSupportOpen, setPasdSupportOpen] = useState(false);
  const [libraryManagerOpen, setLibraryManagerOpen] = useState(false);
  const [remoteUpdate, setRemoteUpdate] = useState<RemoteAppUpdateDto | null>(null);
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<RemoteAppUpdateProgressDto | null>(null);
  useEffect(() => {
    if (!hasMmg() || !window.mmg?.app?.onRemoteUpdateProgress) return;
    return window.mmg.app.onRemoteUpdateProgress((progress) => {
      setDownloadProgress(progress.phase === 'done' || progress.phase === 'error' ? null : progress);
    });
  }, []);
  useEffect(() => {
    if (!hasMmg() || !window.mmg?.screenshots?.onNotice) return;
    return window.mmg.screenshots.onNotice((payload) => {
      if (payload?.message) {
        flashStatus(payload.message, payload.tone ?? 'success', 7_000);
      }
    });
  }, []);
  useEffect(() => {
    if (!hasMmg() || !window.mmg?.app?.checkRemoteUpdate) return;
    let stop = false;
    let timer: number | null = null;
    const schedule = (ms: number) => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(tick, ms);
    };
    const tick = () => {
      void window.mmg.app
        .checkRemoteUpdate()
        .then((result) => {
          if (stop) return;
          setRemoteUpdate(result);
          const hot =
            result.phase === 'outdated' ||
            result.phase === 'building' ||
            result.phase === 'available' ||
            result.phase === 'failed';
          schedule(hot ? 8_000 : 60_000);
        })
        .catch(() => {
          if (!stop) schedule(60_000);
        });
    };
    tick();
    return () => {
      stop = true;
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === 'F1') {
        e.preventDefault();
        setPasdSupportOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-workspace">
        Skip to main content
      </a>
      <header className="topbar">
        <div className="topbar-brand">
          {logo ? (
            <img className="topbar-brand-logo" src={logo} alt={identity?.displayName ?? status?.name ?? ''} height={32} decoding="async" data-testid="library-logo" />
          ) : (
            <img
              className="topbar-logo"
              src={headerLogoUrl}
              alt=""
              width={32}
              height={32}
              decoding="async"
            />
          )}
          <div>
            <div className="topbar-title" data-testid="library-display-name">
              {identity?.displayName ?? (status?.open && status.name ? status.name : 'Automated Testing Framework')}
            </div>
            <div className="topbar-meta">
              {demo ? (
                <span className="demo-badge" data-testid="demo-badge" title="This organisation, its people and its history are fictional.">
                  Fictional demo
                </span>
              ) : null}
              {status?.libraryId
                ? `${status.name ?? 'Library'} · ${status.placeLabel || status.ownerLabel || 'This computer'} · ${
                    status.availability === 'ready'
                      ? `${status.entityCount} entities`
                      : status.availability === 'denied'
                        ? 'access denied'
                        : status.availability === 'offline'
                          ? 'folder missing'
                          : 'not open'
                  }`
                : 'No library open'}
            </div>
          </div>
        </div>
        {presenting ? null : <WorkforceTopbarStrip libraryId={status?.libraryId ?? undefined} />}
        <div className="toolbar" style={{ marginBottom: 0 }}>
          {jarvis ? (
            <>
              <button
                type="button"
                className={`btn icon topbar-jarvis-toggle${jarvis.isVoiceActive ? ' is-active' : ''}`}
                onClick={() => jarvis.summonJarvis()}
                title={
                  jarvis.isVoiceActive
                    ? `Stop Jarvis voice (${jarvis.voicePhase})`
                    : 'Summon Jarvis voice'
                }
                aria-label={jarvis.isVoiceActive ? 'Stop Jarvis voice' : 'Summon Jarvis voice'}
                aria-pressed={jarvis.isVoiceActive}
                data-testid="topbar-jarvis-toggle"
              >
                {jarvis.isVoiceActive ? (
                  <MicOff size={15} strokeWidth={1.75} aria-hidden />
                ) : (
                  <Mic size={15} strokeWidth={1.75} aria-hidden />
                )}
              </button>
              <button
                type="button"
                className={`btn icon topbar-jarvis-snap${jarvis.pendingSnapshot ? ' is-active' : ''}`}
                onClick={() => void jarvis.captureScreenSnapshot()}
                title={
                  jarvis.pendingSnapshot
                    ? `Screenshot attached (${jarvis.pendingSnapshot.screenLabel}) — click to retake (copies to clipboard, saves to Screenshots, and attaches to Jarvis)`
                    : 'Capture BCC screenshot (copies to clipboard, saves to Screenshots, and attaches to Jarvis)'
                }
                aria-label="Capture BCC screenshot (copies to clipboard, saves to Screenshots, and attaches to Jarvis)"
                data-testid="topbar-jarvis-snapshot"
              >
                <Camera size={15} strokeWidth={1.75} aria-hidden />
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="btn icon"
            onClick={() => setPaletteOpen(true)}
            title="Search"
            aria-label="Search"
          >
            <Search size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className="btn icon"
            onClick={() => setPasdSupportOpen(true)}
            title="Support Assistant (F1)"
            aria-label="Support Assistant"
            data-testid="pasd-support-open"
            data-pasd-target="pasd.support.open"
          >
            <CircleHelp size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            className={`btn icon${settingsActive ? ' active' : ''}`}
            onClick={() => {
              const { target, reset } = resolveSidebarNavigationTarget({
                surface: 'desktop',
                moduleId: 'settings',
                rootRoute: '/settings',
                currentModuleId: routeModule?.id ?? null,
                libraryId: activeLibraryId,
              });
              navigate(target, reset ? { state: { resetModule: true, resetAt: Date.now() } } : undefined);
            }}
            title={term(profile, 'nav.settings')}
            aria-label={term(profile, 'nav.settings')}
            aria-current={settingsActive ? 'page' : undefined}
            data-testid="topbar-settings"
            data-chrome-only="true"
            data-pasd-target="settings.root"
          >
            <Settings size={15} strokeWidth={1.75} aria-hidden />
          </button>
          <NotificationCenter />
          {presenting ? null : <DebugConsole />}
          <button
            type="button"
            className="btn"
            onClick={() => setLibraryManagerOpen(true)}
          >
            Select library
          </button>
          {remoteUpdate?.role === 'client' &&
          (remoteUpdate.phase === 'outdated' || remoteUpdate.phase === 'failed') &&
          remoteUpdate.canRequestPublish !== false ? (
            <button
              type="button"
              className="btn primary"
              disabled={remoteBusy}
              title={remoteUpdate.message}
              onClick={() => {
                setRemoteBusy(true);
                void window.mmg.app
                  .requestRemoteUpdate()
                  .then((result) => {
                    setRemoteUpdate(result);
                    flashStatus(
                      result.message || (result.ok ? 'Home is building an update.' : 'Could not request update.'),
                      result.ok ? 'success' : 'error',
                    );
                  })
                  .catch((error: unknown) =>
                    flashStatus(error instanceof Error ? error.message : 'Could not request update.', 'error'),
                  )
                  .finally(() => setRemoteBusy(false));
              }}
            >
              {remoteBusy ? 'Requesting…' : 'Request update'}
            </button>
          ) : null}
          {remoteUpdate?.role === 'client' && remoteUpdate.phase === 'building' ? (
            <span className="topbar-meta" title={remoteUpdate.message}>
              Building on home…
            </span>
          ) : null}
          {remoteUpdate?.phase === 'available' ? (
            <button
              type="button"
              className="btn primary"
              disabled={remoteBusy}
              title={downloadProgress?.message ?? remoteUpdate.message}
              onClick={() => {
                setRemoteBusy(true);
                setDownloadProgress({
                  phase: 'starting',
                  receivedBytes: 0,
                  totalBytes: 0,
                  percent: 0,
                  message: 'Starting download from the home computer…',
                });
                void window.mmg.app
                  .installRemoteUpdate()
                  .then((result) =>
                    flashStatus(
                      result.message ?? (result.ok ? 'Installer launched.' : 'Update did not start.'),
                      result.ok ? 'success' : 'error',
                    ),
                  )
                  .catch((error: unknown) =>
                    flashStatus(error instanceof Error ? error.message : 'Update did not start.', 'error'),
                  )
                  .finally(() => {
                    setRemoteBusy(false);
                    setDownloadProgress(null);
                  });
              }}
            >
              {remoteBusy
                ? downloadProgress?.percent != null
                  ? `Downloading ${downloadProgress.percent}%…`
                  : downloadProgress?.phase === 'verifying'
                    ? 'Checking…'
                    : downloadProgress?.phase === 'launching'
                      ? 'Opening installer…'
                      : 'Downloading…'
                : 'Update from home'}
            </button>
          ) : null}
          {presenting ? null : (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                void rebuild().then(() => notify('success', 'Index rebuilt'));
              }}
            >
              Rebuild index
            </button>
          )}
        </div>
      </header>
      <nav className="sidebar" aria-label="Library sections">
        <div className="sidebar-nav">
          {modules.map((module) => {
            const modLook = MODULE_ICONS[module.id] ?? MODULE_ICONS.dashboard!;
            const ModIcon = modLook.icon;
            const isCurrentModule = routeModule?.id === module.id;
            const rememberedTarget = isCurrentModule
              ? module.route
              : getRememberedModuleRoute('desktop', module.id, module.route, {
                  libraryId: activeLibraryId,
                });
            const groupId = navGroupForModule(module.id);
            return (
              <NavLink
                key={module.id}
                to={rememberedTarget}
                end={module.route === '/'}
                className={({ isActive }) => `nav-link${isActive || isCurrentModule ? ' active' : ''}`}
                style={{ '--nav-icon-color': modLook.iconColor } as CSSProperties}
                data-module={module.id}
                data-nav-group={groupId}
                data-pasd-target={`${module.id}.root`}
                onClick={(event) => {
                  if (isCurrentModule) {
                    event.preventDefault();
                    clearRememberedModuleRoute('desktop', module.id, {
                      libraryId: activeLibraryId,
                    });
                    navigate(module.route, {
                      state: { resetModule: true, resetAt: Date.now() },
                    });
                  }
                }}
              >
                <ModIcon size={18} strokeWidth={1.75} className="nav-link-icon" aria-hidden />
                <span>{term(profile, module.termKey)}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
      <main id="main-workspace" className="workspace" tabIndex={-1}>
        {document.documentElement.getAttribute('data-preload') === 'missing' ? (
          <div className="fixture-banner">
            Electron preload did not load — close all app instances and run{' '}
            <code>npm run dev -w @mmg/desktop</code> again.
          </div>
        ) : null}
        {window.mmg?.previewBranch ? (
          <div className="demo-banner" data-testid="branch-preview-banner">
            Sandboxed UI preview of branch <code>{window.mmg.previewBranch}</code> — background workforce agents, file watchers, and schedulers are disabled.
          </div>
        ) : null}
        {demo && !presenting ? (
          <div className="demo-banner" data-testid="demo-banner">
            {identity?.organisationName ?? status?.name} is a fictional demo organisation. Its people, records and history are invented. MCC never
            publishes, sends or buys anything from a demo{demo.settings.liveAi ? '' : ', and employees use the offline mock provider'}.
          </div>
        ) : null}
        {status?.availability === 'offline' || status?.availability === 'denied' || status?.availability === 'closed' ? (
          <div className="fixture-banner">
            {status.availabilityMessage
              || (status.availability === 'closed'
                ? 'This library is registered but not open. Choose Open in Select library.'
                : 'That library is unavailable. Unsaved work stays in the editor. Other libraries on this computer can still be opened.')}
          </div>
        ) : null}
        {!ready ? <div className="empty">Loading…</div> : (
          <>
            <ComputerUseLiveBanner />
            {children}
          </>
        )}
      </main>
      <StatusBar />
      <JarvisGlobalHud />
      <ReminderWatcher />
      <OwnerReviewNotificationWatcher />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <PasdSupportOverlay open={pasdSupportOpen} onClose={() => setPasdSupportOpen(false)} />
      <LibraryManagerDialog
        open={libraryManagerOpen}
        onClose={() => setLibraryManagerOpen(false)}
      />
    </div>
  );
}
