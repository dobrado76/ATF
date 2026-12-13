import { useEffect, useState } from 'react';
import { flashStatus } from '../../state/statusBar';
import { hasMmg } from '../../mmg/api';

export function JevSettingsPanel() {
  const [configured, setConfigured] = useState(false);
  const [baseUrl, setBaseUrl] = useState('https://thejevai.com');
  const [model, setModel] = useState('typesafe/jev-1.14');
  const [endpoint, setEndpoint] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    if (!hasMmg() || !window.mmg.jev) return;
    const status = await window.mmg.jev.status();
    setConfigured(status.configured);
    setBaseUrl(status.baseUrl);
    setModel(status.model);
    setEndpoint(status.endpoint);
  };

  useEffect(() => {
    void reload();
  }, []);

  return (
    <section className="panel panel-titled" style={{ marginBottom: 16 }}>
      <div className="panel-titlebar">
        <h3>JEV Decision Service</h3>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          Shared MCC adapter for Choice / Score / Noul judgments. The API key stays in OS-encrypted user data.
          Skills and employees never receive the secret. Default model follows current docs (`typesafe/jev-1.14`).
        </p>
        <p className="page-sub">
          Status: {configured ? 'API key saved' : 'Not configured'} · {endpoint || '—'}
        </p>
        <div className="form-grid">
          <label className="form-field">
            <span>API key</span>
            <input
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={configured ? '•••••••• (leave blank to clear)' : 'Paste JEV_API_KEY'}
              autoComplete="off"
            />
          </label>
          <label className="form-field">
            <span>Base URL</span>
            <input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} />
          </label>
          <label className="form-field">
            <span>Model</span>
            <input value={model} onChange={(event) => setModel(event.target.value)} />
          </label>
        </div>
        <div className="toolbar" style={{ marginTop: 12, marginBottom: 0 }}>
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={() => {
              void (async () => {
                setBusy(true);
                try {
                  const options = await window.mmg.jev.setOptions({ baseUrl, model });
                  if (!options.ok) {
                    flashStatus(options.message, 'warning');
                    return;
                  }
                  const keyResult = await window.mmg.jev.setApiKey(apiKey);
                  if (!keyResult.ok) {
                    flashStatus(keyResult.message, 'warning');
                    return;
                  }
                  setApiKey('');
                  flashStatus('JEV settings saved.', 'success');
                  await reload();
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Save JEV settings
          </button>
        </div>
      </div>
    </section>
  );
}
