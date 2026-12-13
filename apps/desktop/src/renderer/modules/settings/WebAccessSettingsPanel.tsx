import { useEffect, useState } from 'react';
import { Globe, Search, Trash2 } from 'lucide-react';
import type {
  WebAccessConfig,
  WebAccessPreferredProvider,
  WebSearchResponse,
} from '@mmg/domain/webAccess';
import { hasMmg } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

const PROVIDER_LABELS: Record<WebAccessPreferredProvider, string> = {
  auto: 'Auto (Tavily → Brave → DuckDuckGo)',
  duckduckgo: 'DuckDuckGo (zero-config fallback)',
  brave: 'Brave Search API',
  tavily: 'Tavily Search API',
};

export function WebAccessSettingsPanel() {
  const [config, setConfig] = useState<WebAccessConfig | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [preferredProvider, setPreferredProvider] = useState<WebAccessPreferredProvider>('auto');
  const [braveApiKey, setBraveApiKey] = useState('');
  const [tavilyApiKey, setTavilyApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [testQuery, setTestQuery] = useState('TypeScript release notes');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<WebSearchResponse | null>(null);

  const reload = async () => {
    if (!hasMmg() || !window.mmg.webAccess) return;
    const res = await window.mmg.webAccess.getConfig();
    if (res.ok) {
      setConfig(res.config);
      setEnabled(res.config.enabled);
      setPreferredProvider(res.config.preferredProvider);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  const handleSave = async () => {
    if (!hasMmg() || !window.mmg.webAccess) return;
    setSaving(true);
    try {
      const payload: {
        enabled: boolean;
        preferredProvider: WebAccessPreferredProvider;
        braveApiKey?: string;
        tavilyApiKey?: string;
      } = {
        enabled,
        preferredProvider,
      };
      if (braveApiKey.trim()) payload.braveApiKey = braveApiKey.trim();
      if (tavilyApiKey.trim()) payload.tavilyApiKey = tavilyApiKey.trim();
      const res = await window.mmg.webAccess.saveConfig(payload);
      if (!res.ok) {
        flashStatus(res.message, 'warning');
        return;
      }
      setConfig(res.config);
      setBraveApiKey('');
      setTavilyApiKey('');
      flashStatus('Live Web Access settings saved.', 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async (which: 'brave' | 'tavily') => {
    if (!hasMmg() || !window.mmg.webAccess) return;
    setSaving(true);
    try {
      const res = await window.mmg.webAccess.saveConfig(
        which === 'brave' ? { braveApiKey: '' } : { tavilyApiKey: '' },
      );
      if (!res.ok) {
        flashStatus(res.message, 'warning');
        return;
      }
      setConfig(res.config);
      flashStatus(`${which === 'brave' ? 'Brave Search' : 'Tavily'} API key cleared.`, 'success');
    } finally {
      setSaving(false);
    }
  };

  const handleTestSearch = async () => {
    if (!hasMmg() || !window.mmg.webAccess) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await window.mmg.webAccess.testSearch({
        query: testQuery.trim() || 'TypeScript release notes',
        maxResults: 3,
      });
      setTestResult(res);
      if (res.ok) {
        flashStatus(
          `Web search succeeded via ${res.provider} (${res.results.length} results).`,
          'success',
        );
      } else {
        flashStatus(res.message, 'warning');
      }
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="panel panel-titled" style={{ marginBottom: 16 }}>
      <div className="panel-titlebar">
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Globe size={15} />
          <span>Live Web Access</span>
        </h3>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          SSRF-guarded live web search (<code>searchWeb</code>) and page reading (<code>fetchWebPage</code>) for
          Jarvis across Desktop and Phone (text chat and Live Voice). Works out of the box with DuckDuckGo; add a
          Tavily or Brave Search API key to upgrade search quality. Keys are stored in OS-encrypted user data and
          never written to your library or repository.
        </p>
        <p className="page-sub">
          Status: {config?.enabled !== false ? 'Enabled' : 'Disabled'} · Active backend:{' '}
          <strong>{config?.effectiveProvider ?? 'duckduckgo'}</strong>
          {config?.tavilyApiKeyConfigured ? ' · Tavily key saved' : ''}
          {config?.braveApiKeyConfigured ? ' · Brave key saved' : ''}
        </p>

        <div className="form-grid">
          <label className="form-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            <span>Enable Live Web Access for Jarvis</span>
          </label>

          <label className="form-field">
            <span>Preferred search provider</span>
            <select
              value={preferredProvider}
              onChange={(event) =>
                setPreferredProvider(event.target.value as WebAccessPreferredProvider)
              }
            >
              {(Object.keys(PROVIDER_LABELS) as WebAccessPreferredProvider[]).map((key) => (
                <option key={key} value={key}>
                  {PROVIDER_LABELS[key]}
                </option>
              ))}
            </select>
          </label>

          <label className="form-field">
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span>Tavily API key (optional)</span>
              {config?.tavilyApiKeyConfigured ? (
                <button
                  type="button"
                  className="kf-icon-btn"
                  title="Clear saved Tavily API key"
                  aria-label="Clear saved Tavily API key"
                  disabled={saving}
                  onClick={() => void handleClearKey('tavily')}
                >
                  <Trash2 size={13} />
                </button>
              ) : null}
            </span>
            <input
              type="password"
              value={tavilyApiKey}
              onChange={(event) => setTavilyApiKey(event.target.value)}
              placeholder={
                config?.tavilyApiKeyConfigured
                  ? '•••••••• (saved — enter new key to replace)'
                  : 'tvly-...'
              }
              autoComplete="off"
            />
          </label>

          <label className="form-field">
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span>Brave Search API key (optional)</span>
              {config?.braveApiKeyConfigured ? (
                <button
                  type="button"
                  className="kf-icon-btn"
                  title="Clear saved Brave Search API key"
                  aria-label="Clear saved Brave Search API key"
                  disabled={saving}
                  onClick={() => void handleClearKey('brave')}
                >
                  <Trash2 size={13} />
                </button>
              ) : null}
            </span>
            <input
              type="password"
              value={braveApiKey}
              onChange={(event) => setBraveApiKey(event.target.value)}
              placeholder={
                config?.braveApiKeyConfigured
                  ? '•••••••• (saved — enter new key to replace)'
                  : 'BSA...'
              }
              autoComplete="off"
            />
          </label>
        </div>

        <div className="toolbar" style={{ marginTop: 12, marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? 'Saving…' : 'Save Web Access settings'}
          </button>
          <input
            type="text"
            value={testQuery}
            onChange={(event) => setTestQuery(event.target.value)}
            placeholder="Test search query"
            aria-label="Test search query"
            style={{ minWidth: 220 }}
          />
          <button
            type="button"
            className="btn"
            disabled={testing || saving}
            onClick={() => void handleTestSearch()}
            title="Run a live test search with the saved settings"
          >
            <Search size={14} style={{ marginRight: 6 }} />
            {testing ? 'Searching…' : 'Test search'}
          </button>
        </div>

        {testResult ? (
          testResult.ok ? (
            <div className="page-sub" style={{ marginTop: 0 }}>
              <div>
                <strong>{testResult.provider}</strong> returned {testResult.results.length} result(s) for “
                {testResult.query}”:
              </div>
              <ul style={{ margin: '6px 0 0 18px', padding: 0 }}>
                {testResult.results.map((item) => (
                  <li key={item.url} style={{ marginBottom: 4 }}>
                    <strong>{item.title}</strong> — <code>{item.url}</code>
                    {item.snippet ? <div>{item.snippet}</div> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="page-sub" style={{ marginTop: 0, color: 'var(--color-danger, #f87171)' }}>
              Test search failed: {testResult.message}
            </p>
          )
        ) : null}
      </div>
    </section>
  );
}
