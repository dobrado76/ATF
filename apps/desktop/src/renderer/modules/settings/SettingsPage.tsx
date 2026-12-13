import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { usePersistedTab } from '../../hooks/useModuleMemory';
import { Palette, Plug, SlidersHorizontal } from 'lucide-react';
import type { AppInfo, AppSettings } from '../../../shared/contracts';
import {
  DEFAULT_EDITOR_SAVE_DELAY_MS,
  MAX_EDITOR_SAVE_DELAY_MS,
  MIN_EDITOR_SAVE_DELAY_MS,
  normalizeEditorSaveDelayMs,
} from '../../../shared/contracts';
import { setEditorSaveDelayMs } from '../../components/diskEdit';
import { normalizeAiConnectionsSettings } from '../../../shared/aiConnections';
import { FALLBACK_APP_INFO, FALLBACK_SETTINGS, hasMmg } from '../../mmg/api';
import { PageTitle } from '../../components/PageTitle';
import { LibraryManagerDialog } from '../../components/LibraryManagerDialog';
import { LibraryBrandPanel } from './LibraryBrandPanel';
import { WebAccessSettingsPanel } from './WebAccessSettingsPanel';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

function coerceSettings(raw: AppSettings): AppSettings {
  return normalizeAiConnectionsSettings(raw) as AppSettings;
}

const SETTINGS_TABS = ['general', 'branding', 'integrations'] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

export function SettingsPage() {
  const { tab } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const resetRequested = Boolean((location.state as { resetModule?: boolean } | null)?.resetModule);
  const [persistedTab, setPersistedTab] = usePersistedTab<SettingsTab>(
    'settings',
    'tab',
    SETTINGS_TABS,
    'general',
    { queryValue: resetRequested ? 'general' : tab },
  );
  const active: SettingsTab = tab && SETTINGS_TABS.includes(tab as SettingsTab)
    ? (tab as SettingsTab)
    : resetRequested
      ? 'general'
      : persistedTab;
  useEffect(() => {
    if (resetRequested) {
      setPersistedTab('general');
    } else if (tab && SETTINGS_TABS.includes(tab as SettingsTab)) {
      setPersistedTab(tab as SettingsTab);
    }
  }, [tab, resetRequested, setPersistedTab]);
  const setTheme = useAppStore((s) => s.setTheme);
  const theme = useAppStore((s) => s.theme);
  const status = useAppStore((s) => s.status);
  const [libraryManagerOpen, setLibraryManagerOpen] = useState(false);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [backendMissing, setBackendMissing] = useState(false);

  useEffect(() => {
    if (!hasMmg()) {
      setBackendMissing(true);
      setSettings(FALLBACK_SETTINGS);
      setAppInfo(FALLBACK_APP_INFO);
      return;
    }
    void window.mmg.settings
      .get()
      .then((s) => {
        const next = coerceSettings(s);
        setEditorSaveDelayMs(next.editorSaveDelayMs);
        setSettings(next);
      })
      .catch(() => setSettings(FALLBACK_SETTINGS));
    void window.mmg.app
      .getInfo()
      .then(setAppInfo)
      .catch(() => setAppInfo(FALLBACK_APP_INFO));
  }, []);

  const patch = async (next: Partial<AppSettings>) => {
    if (!hasMmg()) {
      flashStatus('Backend unavailable — restart the desktop app.');
      return;
    }
    const saved = await window.mmg.settings.set(next);
    setEditorSaveDelayMs(saved.editorSaveDelayMs);
    setSettings(coerceSettings(saved));
    flashStatus('Settings saved.');
  };

  if (!settings) return <div className="empty">Loading settings…</div>;

  return (
    <div className="settings-root">
      <PageTitle hint="Library, appearance, and web search for Jarvis. AI providers live under AI.">
        Settings
      </PageTitle>
      <div className="kf-subnav" role="tablist" aria-label="Settings">
        {([
          ['general', 'General', SlidersHorizontal],
          ['branding', 'Branding', Palette],
          ['integrations', 'Web access', Plug],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active === id}
            className={`folio-mode-tab${active === id ? ' is-active' : ''}`}
            onClick={() => navigate(id === 'general' ? '/settings' : `/settings/${id}`)}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {backendMissing ? (
        <div className="fixture-banner">
          Preload bridge unavailable — settings are read-only until you restart the desktop app.
        </div>
      ) : null}

      {active === 'branding' ? (
        <>
          <section className="panel panel-titled" style={{ marginBottom: 16 }}>
            <div className="panel-titlebar">
              <h3>Appearance</h3>
            </div>
            <div className="panel-titled-body">
              <p className="page-sub" style={{ marginTop: 0 }}>
                Dark is the default ATF theme. Light is available for bright rooms.
              </p>
              <label className="settings-field" style={{ maxWidth: 220 }}>
                <span>Theme</span>
                <select
                  value={theme}
                  disabled={backendMissing}
                  onChange={(event) => {
                    const next = event.target.value === 'light' ? 'light' : 'dark';
                    setTheme(next);
                    void patch({ theme: next });
                  }}
                >
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                </select>
              </label>
            </div>
          </section>
          <LibraryBrandPanel disabled={backendMissing} />
        </>
      ) : null}

      {active === 'integrations' ? (
        <WebAccessSettingsPanel />
      ) : null}

      {active === 'general' ? (
        <>
          <section className="panel panel-titled" style={{ marginBottom: 16 }}>
            <div className="panel-titlebar">
              <h3>AI Providers, Models &amp; API Keys</h3>
              <Link to="/ai" className="btn primary">Open AI</Link>
            </div>
            <div className="panel-titled-body">
              <p className="page-sub" style={{ margin: 0 }}>
                Configure LM Studio (default, local, no token cost) and optional frontier providers under{' '}
                <strong>AI</strong>. Computer Use sessions always wait for human approval — they are long-running
                and can spend many tokens on frontier models.
              </p>
            </div>
          </section>

          <section className="panel panel-titled" style={{ marginBottom: 16 }}>
            <div className="panel-titlebar">
              <h3>Library</h3>
            </div>
            <div className="panel-titled-body">
              <p className="page-sub" style={{ marginTop: 0 }}>
                Active library: {status?.name ?? '—'}
                {status?.placeLabel ? ` · ${status.placeLabel}` : ''}
                {status?.root ? ` · ${status.root}` : ''}
              </p>
              {status?.libraryId && (status.open || status.location === 'remote') ? (
                <label className="form-field" style={{ marginBottom: 12 }}>
                  <span>Library display name</span>
                  <input
                    key={status.libraryId}
                    defaultValue={status.name ?? ''}
                    disabled={backendMissing}
                    spellCheck={false}
                    onBlur={(e) => {
                      const name = e.target.value.trim();
                      if (!name || name === status.name) return;
                      void (async () => {
                        const result = status.location === 'remote'
                          ? await window.mmg.library.rename({ id: status.libraryId!, name })
                          : await window.mmg.library.rename({ root: status.root!, name });
                        if (!result.ok) {
                          flashStatus(result.error);
                          return;
                        }
                        await useAppStore.getState().refresh();
                        flashStatus('Library renamed.');
                      })();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    }}
                  />
                </label>
              ) : null}
              <div className="toolbar" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className="btn primary"
                  disabled={backendMissing}
                  onClick={() => setLibraryManagerOpen(true)}
                >
                  Library Manager…
                </button>
              </div>
            </div>
          </section>

          <section className="panel panel-titled">
            <div className="panel-titlebar">
              <h3>Editing</h3>
            </div>
            <div className="panel-titled-body">
              <p className="page-sub">Files save after you stop typing.</p>
              <label className="settings-field" style={{ maxWidth: 220 }}>
                <span>Save delay (milliseconds)</span>
                <input
                  type="number"
                  min={MIN_EDITOR_SAVE_DELAY_MS}
                  max={MAX_EDITOR_SAVE_DELAY_MS}
                  step={50}
                  value={settings.editorSaveDelayMs ?? DEFAULT_EDITOR_SAVE_DELAY_MS}
                  aria-label="Save delay in milliseconds"
                  disabled={backendMissing}
                  onChange={(event) => setSettings({ ...settings, editorSaveDelayMs: Number(event.target.value) })}
                  onBlur={() => {
                    const next = normalizeEditorSaveDelayMs(settings.editorSaveDelayMs);
                    setSettings({ ...settings, editorSaveDelayMs: next });
                    setEditorSaveDelayMs(next);
                    void patch({ editorSaveDelayMs: next });
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
                  }}
                />
              </label>
            </div>
          </section>

          <section className="panel panel-titled" style={{ marginTop: 16 }}>
            <div className="panel-titlebar">
              <h3>About</h3>
            </div>
            <div className="panel-titled-body">
              <p className="page-sub" style={{ marginTop: 0 }}>
                Automated Testing Framework {appInfo?.version ? `v${appInfo.version}` : ''}
              </p>
            </div>
          </section>
        </>
      ) : null}

      <LibraryManagerDialog
        open={libraryManagerOpen}
        onClose={() => {
          setLibraryManagerOpen(false);
          if (hasMmg()) {
            void window.mmg.settings
              .get()
              .then((s) => setSettings(coerceSettings(s)))
              .catch(() => undefined);
          }
        }}
      />
    </div>
  );
}
