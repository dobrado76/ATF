import { useEffect, useState } from 'react';
import type { LibraryAccessStatusDto } from '../../../shared/contracts';
import { hasMmg } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

export function LibraryAccessPanel({ disabled }: { disabled: boolean }) {
  const [access, setAccess] = useState<LibraryAccessStatusDto | null>(null);
  const [listenHost, setListenHost] = useState('127.0.0.1');
  const [port, setPort] = useState('47321');
  const [baseUrl, setBaseUrl] = useState('');
  const [token, setToken] = useState('');
  const [revealed, setRevealed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!hasMmg()) return;
    const next = await window.mmg.libraryAccess.status();
    setAccess(next);
    setListenHost(next.server.listenHost || '127.0.0.1');
    setPort(String(next.server.port || 47321));
    setBaseUrl(next.paired?.baseUrl ?? '');
  };

  useEffect(() => {
    void load();
  }, []);

  const configure = async (enabled: boolean) => {
    setBusy(true);
    try {
      const result = await window.mmg.libraryAccess.configureServer({
        enabled,
        listenHost: listenHost.trim(),
        port: Number(port) || 47321,
      });
      if (!result.ok) {
        flashStatus(result.message, 'error');
        return;
      }
      setAccess(result.status);
      setRevealed(null);
      flashStatus(enabled ? 'Home library server is listening.' : 'Home library server stopped.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel panel-titled" style={{ marginBottom: 16 }}>
      <div className="panel-titlebar">
        <h3>Home library connection</h3>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          Pair this computer with the home MCC once. Libraries registered there appear automatically.
          A library created on this computer stays on this computer.
        </p>
        <h4 style={{ marginBottom: 8 }}>This computer as the home server</h4>
        <div className="toolbar" style={{ marginBottom: 12 }}>
          <label className="form-field" style={{ marginBottom: 0, minWidth: 180 }}>
            <span>Tailscale address</span>
            <input
              value={listenHost}
              disabled={disabled || busy}
              spellCheck={false}
              onChange={(e) => setListenHost(e.target.value)}
            />
          </label>
          <label className="form-field" style={{ marginBottom: 0, width: 110 }}>
            <span>Port</span>
            <input
              value={port}
              disabled={disabled || busy}
              spellCheck={false}
              onChange={(e) => setPort(e.target.value)}
            />
          </label>
        </div>
        <div className="toolbar" style={{ marginBottom: 8 }}>
          <button type="button" className="btn" disabled={disabled || busy} onClick={() => void configure(true)}>
            {access?.server.running ? 'Restart server' : 'Start server'}
          </button>
          <button type="button" className="btn" disabled={disabled || busy || !access?.server.running} onClick={() => void configure(false)}>
            Stop
          </button>
          <button
            type="button"
            className="btn"
            disabled={disabled || busy}
            onClick={() => {
              void (async () => {
                const found = await window.mmg.libraryAccess.detectTailscale();
                if (!found.ipv4) {
                  flashStatus('Tailscale did not report an IPv4 address on this computer.', 'warning');
                  return;
                }
                setListenHost(found.ipv4);
                flashStatus(`Tailscale address ${found.ipv4}.`);
              })();
            }}
          >
            Detect Tailscale
          </button>
          <button
            type="button"
            className="btn"
            disabled={disabled || busy}
            onClick={() => {
              void window.mmg.libraryAccess.addFirewallRule().then((result) => {
                flashStatus(result.message, result.ok ? 'success' : 'warning');
              });
            }}
          >
            Allow Tailscale firewall
          </button>
        </div>
        <p className="page-sub">
          {access?.server.running
            ? `Listening on ${access.server.listenHost}:${access.server.port}.`
            : 'Server is stopped.'}
          {access?.server.error ? ` ${access.server.error}` : ''}
        </p>
        {access?.server.running ? (
          <p className="page-sub">
            {access.server.listenHost.startsWith('100.')
              ? `On the phone, open http://${access.server.listenHost}:${access.server.port}/#/phone in the browser. Nothing else is installed on the phone.`
              : `On the phone, open the Tailscale address, for example http://100.x.y.z:${access.server.port}/#/phone. Use Detect Tailscale and start the server on that address. 127.0.0.1 stays on this computer.`}
          </p>
        ) : null}
        <div className="toolbar" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className="btn"
            disabled={disabled || busy || !access?.server.tokenConfigured}
            onClick={() => {
              void (async () => {
                const result = await window.mmg.libraryAccess.revealServerToken();
                setRevealed(result.token);
                if (result.token) {
                  await navigator.clipboard.writeText(result.token).catch(() => undefined);
                  flashStatus('Server token copied. It is not stored in the page after you leave settings.');
                }
              })();
            }}
          >
            Copy server token
          </button>
          {revealed ? <span className="topbar-meta">Token copied. Paste it on the laptop, then clear this screen.</span> : null}
        </div>

        <h4 style={{ marginBottom: 8 }}>Connect to a home server</h4>
        <label className="form-field">
          <span>Home address</span>
          <input
            value={baseUrl}
            disabled={disabled || busy}
            spellCheck={false}
            placeholder="http://100.x.y.z:47321"
            onChange={(e) => setBaseUrl(e.target.value)}
          />
        </label>
        <label className="form-field">
          <span>Token</span>
          <input
            type="password"
            value={token}
            disabled={disabled || busy}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => setToken(e.target.value)}
          />
        </label>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className="btn primary"
            disabled={disabled || busy}
            onClick={() => {
              void (async () => {
                setBusy(true);
                try {
                  const result = await window.mmg.libraryAccess.pair({ baseUrl, token });
                  if (!result.ok) {
                    flashStatus(result.message, 'error');
                    return;
                  }
                  setToken('');
                  setAccess(result.status);
                  flashStatus('Paired. Home libraries are now in Select library.');
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Pair
          </button>
          <button
            type="button"
            className="btn"
            disabled={disabled || busy || !access?.paired}
            onClick={() => {
              void (async () => {
                setBusy(true);
                try {
                  setAccess(await window.mmg.libraryAccess.unpair());
                  setToken('');
                  flashStatus('Disconnected from the home server. Local libraries are unchanged.');
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            Unpair
          </button>
          <button
            type="button"
            className="btn"
            disabled={disabled || busy || !access?.paired}
            onClick={() => {
              void window.mmg.libraryAccess.refresh().then((listed) => {
                flashStatus(listed.serverConnected ? 'Home libraries refreshed.' : (listed.connectionMessage || 'Home server is unavailable.'), listed.serverConnected ? 'success' : 'warning');
              });
            }}
          >
            Refresh libraries
          </button>
        </div>
        {access?.paired ? (
          <p className="page-sub" style={{ marginBottom: 0 }}>
            {access.paired.label} · {access.paired.baseUrl} · {access.paired.connected ? 'connected' : 'unavailable'}
            {access.paired.message ? ` · ${access.paired.message}` : ''}
          </p>
        ) : null}
      </div>
    </section>
  );
}
