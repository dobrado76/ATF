import { useEffect } from 'react';
import { flushSync } from 'react-dom';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { PageBoundary } from './components/ErrorBoundary';
import { useAppStore } from './state/appStore';
import { AiPage } from './modules/ai/AiPage';
import { SettingsPage } from './modules/settings/SettingsPage';
import { WorkforcePage } from './modules/workforce/WorkforcePage';
import { SkillsBankPage } from './modules/skills/SkillsBankPage';
import { JarvisPage } from './modules/jarvis/JarvisPage';
import { JarvisGlobalProvider } from './modules/jarvis/JarvisGlobalContext';
import { WikiPage } from './modules/wiki/WikiPage';
import { TestsPage } from './modules/testing/TestsPage';
import { FlowsPage } from './modules/testing/FlowsPage';

function isDefaultEntry(pathname: string, hash: string): boolean {
  const path = pathname || '/';
  const route = hash.replace(/^#/, '') || '/';
  return (path === '/' || path === '') && (route === '/' || route === '');
}

export function App() {
  const boot = useAppStore((s) => s.boot);
  const persistRoute = useAppStore((s) => s.persistRoute);
  const markRouteHydrated = useAppStore((s) => s.markRouteHydrated);
  const routeHydrated = useAppStore((s) => s.routeHydrated);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const lastRoute = await boot();
      if (cancelled) return;
      if (
        lastRoute &&
        lastRoute !== location.pathname &&
        isDefaultEntry(location.pathname, window.location.hash)
      ) {
        flushSync(() => {
          navigate(lastRoute, { replace: true });
        });
      }
      if (!cancelled) markRouteHydrated();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boot, markRouteHydrated, navigate]);

  useEffect(() => {
    if (!routeHydrated) return;
    void persistRoute(`${location.pathname}${location.search}`);
  }, [location.pathname, location.search, persistRoute, routeHydrated]);

  return (
    <JarvisGlobalProvider>
      <AppShell>
        <Routes>
          <Route path="/" element={<Navigate to="/workforce" replace />} />
          <Route path="/tests" element={<PageBoundary name="Tests"><TestsPage /></PageBoundary>} />
          <Route path="/flows" element={<PageBoundary name="Flows"><FlowsPage /></PageBoundary>} />
          <Route path="/jarvis" element={<PageBoundary name="Jarvis"><JarvisPage /></PageBoundary>} />
          <Route path="/workforce" element={<PageBoundary name="Workforce"><WorkforcePage /></PageBoundary>} />
          <Route path="/wiki" element={<PageBoundary name="Wiki"><WikiPage /></PageBoundary>} />
          <Route path="/skills" element={<PageBoundary name="Skills"><SkillsBankPage /></PageBoundary>} />
          <Route path="/ai" element={<PageBoundary name="AI"><AiPage /></PageBoundary>} />
          <Route path="/settings" element={<PageBoundary name="Settings"><SettingsPage /></PageBoundary>} />
          <Route path="/settings/:tab" element={<PageBoundary name="Settings"><SettingsPage /></PageBoundary>} />
          <Route path="*" element={<Navigate to="/workforce" replace />} />
        </Routes>
      </AppShell>
    </JarvisGlobalProvider>
  );
}
