import { useCallback, useEffect, useRef, useState } from 'react';
import type { InstallAuthRegistryViewDto } from '../../../shared/contracts';
import { ModalBackdrop } from '../../components/ModalBackdrop';
import { hasMmg } from '../../mmg/api';
import { flashStatus } from '../../state/statusBar';

type AuthStatus = Awaited<ReturnType<typeof window.mmg.app.installAuthStatus>>;
type ConfirmKind =
  | { kind: 'block'; fingerprint: string; computerName: string }
  | { kind: 'revoke'; fingerprint: string; computerName: string }
  | { kind: 'clear_key' }
  | { kind: 'break_glass'; fingerprint: string; decision: 'revoke' | 'block' | 'change_tier'; tier?: 'operator' | 'admin' };

function shortFp(fp: string): string {
  if (fp.length <= 12) return fp;
  return `${fp.slice(0, 6)}…${fp.slice(-4)}`;
}

/**
 * Device Access Manager — request access from a client; grant/block on the host (or admin device).
 * Clipboard / offline sign remain Advanced recovery only.
 */
export function InstallAuthPanel({ disabled }: { disabled?: boolean }) {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [homeUrl, setHomeUrl] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [registry, setRegistry] = useState<InstallAuthRegistryViewDto | null>(null);
  const [registrySource, setRegistrySource] = useState<'local' | 'remote' | null>(null);
  const [registryError, setRegistryError] = useState<string | null>(null);
  const [keyStatus, setKeyStatus] = useState<{ ready: boolean; importedAt?: string; encryptionAvailable: boolean } | null>(
    null,
  );
  const [keyPaste, setKeyPaste] = useState('');
  const [licencePaste, setLicencePaste] = useState('');
  const [peerRequest, setPeerRequest] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [blockNote, setBlockNote] = useState('');
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null);
  const [busy, setBusy] = useState(false);
  const pollRef = useRef<number | null>(null);

  const reloadStatus = useCallback(async () => {
    if (!hasMmg() || !window.mmg?.app?.installAuthStatus) {
      setStatus(null);
      return;
    }
    setStatus(await window.mmg.app.installAuthStatus());
  }, []);

  const reloadRegistry = useCallback(async () => {
    if (!hasMmg() || !window.mmg?.app?.installAuthRegistry) return;
    const result = await window.mmg.app.installAuthRegistry();
    if (!result.ok) {
      setRegistryError(result.error);
      setRegistry(null);
      setRegistrySource(null);
      return;
    }
    setRegistryError(null);
    setRegistry(result.registry as InstallAuthRegistryViewDto);
    setRegistrySource(result.source);
  }, []);

  const reloadKey = useCallback(async () => {
    if (!hasMmg() || !window.mmg?.app?.installAuthOwnerKeyStatus) return;
    setKeyStatus(await window.mmg.app.installAuthOwnerKeyStatus());
  }, []);

  useEffect(() => {
    void reloadStatus();
    void reloadRegistry();
    void reloadKey();
    if (!hasMmg() || !window.mmg?.libraryAccess?.status) return;
    void window.mmg.libraryAccess.status().then((access) => {
      if (access.paired?.baseUrl) setHomeUrl(access.paired.baseUrl);
      else if (access.server.running && access.server.listenHost) {
        setHomeUrl(`http://${access.server.listenHost}:${access.server.port || 47321}`);
      }
    });
  }, [reloadStatus, reloadRegistry, reloadKey]);

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearTimeout(pollRef.current);
    };
  }, []);

  const stopPolling = () => {
    if (pollRef.current) {
      window.clearTimeout(pollRef.current);
      pollRef.current = null;
    }
    setWaiting(false);
  };

  const schedulePoll = (baseUrl: string, delayMs: number) => {
    if (pollRef.current) window.clearTimeout(pollRef.current);
    pollRef.current = window.setTimeout(() => {
      void (async () => {
        const result = await window.mmg.app.installAuthPollTicket({ homeBaseUrl: baseUrl });
        if (!result.ok) {
          flashStatus(result.error, 'warning');
          schedulePoll(baseUrl, Math.min(delayMs + 2000, 30_000));
          return;
        }
        if (result.status === 'ready') {
          stopPolling();
          flashStatus('This device is authorised.', 'success');
          await reloadStatus();
          return;
        }
        if (result.status === 'blocked') {
          stopPolling();
          flashStatus(result.note ? `Access blocked: ${result.note}` : 'Access was blocked.', 'error');
          await reloadStatus();
          return;
        }
        schedulePoll(baseUrl, Math.min(delayMs + 2000, 30_000));
      })();
    }, delayMs);
  };

  const requestAccess = async () => {
    const url = homeUrl.trim().replace(/\/+$/, '');
    if (!url) {
      flashStatus('Enter the home computer address (http://…:47321).', 'warning');
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg.app.installAuthRequestAccess({ homeBaseUrl: url });
      if (!result.ok) {
        flashStatus(result.error, 'error');
        return;
      }
      if (result.status === 'ready') {
        flashStatus('This device is authorised.', 'success');
        await reloadStatus();
        return;
      }
      setWaiting(true);
      flashStatus('Access requested — waiting for an admin to grant it.', 'success');
      schedulePoll(url, 2000);
    } finally {
      setBusy(false);
    }
  };

  const decide = async (
    input: Parameters<typeof window.mmg.app.installAuthDecide>[0],
  ) => {
    setBusy(true);
    try {
      const result = await window.mmg.app.installAuthDecide(input);
      if (!result.ok) {
        if (result.code === 'last_admin') {
          setConfirm({
            kind: 'break_glass',
            fingerprint: input.fingerprint,
            decision: input.decision === 'change_tier' ? 'change_tier' : input.decision === 'block' ? 'block' : 'revoke',
            tier: input.tier,
          });
          return;
        }
        flashStatus(result.error, 'error');
        return;
      }
      setRegistry(result.registry as InstallAuthRegistryViewDto);
      flashStatus('Access Manager updated.', 'success');
      setConfirm(null);
      setBlockNote('');
    } finally {
      setBusy(false);
    }
  };

  if (!hasMmg() || !window.mmg?.app?.installAuthStatus) return null;

  const canManage = registry?.canManage || registrySource === 'local';
  const pendingCount = registry?.pending.length ?? 0;

  return (
    <section className="panel panel-titled" style={{ marginBottom: 16 }}>
      <div className="panel-titlebar">
        <h3>This device · Access Manager</h3>
      </div>
      <div className="panel-titled-body">
        <p className="page-sub" style={{ marginTop: 0 }}>
          MCC always works for <em>local</em> libraries and new businesses on this computer. A device licence is
          only required to <em>pair with a remote home library</em>. Request access from that home MCC when you
          need remote access — no file transfer. Employee roles are separate.
        </p>

        <p style={{ margin: '0 0 12px', fontSize: 13 }}>
          Status:{' '}
          <strong>
            {status?.authorised
              ? 'Authorised for remote home'
              : waiting
                ? 'Waiting for approval'
                : 'Local only (no remote licence)'}
          </strong>
          {status ? ` · ${status.diagnostic}` : ''}
          {status?.computerName ? ` · ${status.computerName}` : ''}
        </p>
        {status?.fingerprint ? (
          <p className="page-sub" style={{ marginTop: 0, wordBreak: 'break-all' }}>
            Fingerprint: <code>{status.fingerprint}</code>
          </p>
        ) : null}

        <h4 style={{ margin: '8px 0 6px', fontSize: 13 }}>Request access</h4>
        <div className="toolbar" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
          <label className="form-field" style={{ marginBottom: 0, minWidth: 280, flex: 1 }}>
            <span>Home address</span>
            <input
              value={homeUrl}
              disabled={disabled || busy}
              spellCheck={false}
              placeholder="http://100.x.y.z:47321"
              onChange={(e) => setHomeUrl(e.target.value)}
            />
          </label>
          <button type="button" className="btn primary" disabled={disabled || busy} onClick={() => void requestAccess()}>
            Request access
          </button>
          <button
            type="button"
            className="btn"
            disabled={disabled || busy || !waiting}
            onClick={() => {
              stopPolling();
              flashStatus('Stopped waiting.', 'warning');
            }}
          >
            Cancel wait
          </button>
          <button
            type="button"
            className="btn"
            disabled={disabled || busy || !homeUrl.trim()}
            onClick={() => {
              setWaiting(true);
              schedulePoll(homeUrl.trim().replace(/\/+$/, ''), 500);
            }}
          >
            Check now
          </button>
          <button type="button" className="btn" disabled={disabled || busy} onClick={() => void reloadStatus()}>
            Refresh status
          </button>
        </div>

        <h4 style={{ margin: '20px 0 6px', fontSize: 13 }}>
          Access Manager{pendingCount ? ` · ${pendingCount} pending` : ''}
        </h4>
        {registryError ? <p className="page-sub">{registryError}</p> : null}
        {registrySource ? (
          <p className="page-sub" style={{ marginTop: 0 }}>
            Source: {registrySource === 'local' ? 'This computer (host)' : 'Home computer (remote admin)'}
            {registry && !registry.canManage && registrySource === 'remote'
              ? ' · This device is not an Access Manager admin.'
              : null}
          </p>
        ) : null}

        {(registrySource === 'local' || keyStatus) && (
          <div style={{ marginBottom: 16 }}>
            <p style={{ margin: '0 0 8px', fontSize: 13 }}>
              Signing key:{' '}
              <strong>{keyStatus?.ready ? 'Ready on this host' : 'Not imported'}</strong>
              {keyStatus?.importedAt ? ` · imported ${keyStatus.importedAt.slice(0, 10)}` : ''}
            </p>
            {!keyStatus?.ready ? (
              <>
                <p className="page-sub" style={{ marginTop: 0 }}>
                  Create the signing key on this computer. It stays encrypted here. Laptops request access; you grant
                  them. No other program is required.
                </p>
                <div className="toolbar" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={disabled || busy}
                    onClick={() => {
                      setBusy(true);
                      void window.mmg.app
                        .installAuthGenerateOwnerKey()
                        .then((result) => {
                          if (!result.ok) {
                            flashStatus(result.error, 'error');
                            return;
                          }
                          flashStatus('Signing key created on this computer. You can grant waiting devices now.', 'success');
                          return Promise.all([reloadKey(), reloadRegistry()]);
                        })
                        .finally(() => setBusy(false));
                    }}
                  >
                    Create signing key
                  </button>
                </div>
                <details style={{ marginTop: 10 }}>
                  <summary className="page-sub">Use an existing key</summary>
                  <textarea
                    value={keyPaste}
                    disabled={disabled || busy}
                    rows={2}
                    spellCheck={false}
                    placeholder="Paste an existing organisation private key (base64 PKCS8)"
                    style={{ width: '100%', fontFamily: 'ui-monospace, monospace', fontSize: 12, marginTop: 8 }}
                    onChange={(e) => setKeyPaste(e.target.value)}
                  />
                  <div className="toolbar" style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="btn"
                      disabled={disabled || busy || !keyPaste.trim()}
                      onClick={() => {
                        setBusy(true);
                        void window.mmg.app
                          .installAuthImportOwnerKey(keyPaste)
                          .then((result) => {
                            if (!result.ok) {
                              flashStatus(result.error, 'error');
                              return;
                            }
                            flashStatus('Signing key imported on this host.', 'success');
                            setKeyPaste('');
                            return Promise.all([reloadKey(), reloadRegistry()]);
                          })
                          .finally(() => setBusy(false));
                      }}
                    >
                      Import signing key
                    </button>
                  </div>
                </details>
              </>
            ) : (
              <button
                type="button"
                className="btn danger"
                disabled={disabled || busy}
                onClick={() => setConfirm({ kind: 'clear_key' })}
              >
                Clear signing key
              </button>
            )}
            {registry && !registry.signingReady && registrySource === 'local' ? (
              <p className="page-sub" style={{ color: 'var(--color-warning)' }}>
                Create a signing key before granting access. Grant does not sign a licence until that key exists.
              </p>
            ) : null}
          </div>
        )}

        {canManage && registry ? (
          <>
            <h5 style={{ margin: '12px 0 6px', fontSize: 12 }}>Pending ({registry.pending.length})</h5>
            {registry.pending.length === 0 ? (
              <p className="page-sub">No devices waiting.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Computer</th>
                    <th>Fingerprint</th>
                    <th>Requested</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {registry.pending.map((row) => (
                    <tr key={row.id}>
                      <td>{row.computerName}</td>
                      <td>
                        <code title={row.fingerprint}>{shortFp(row.fingerprint)}</code>
                      </td>
                      <td>{row.requestedAt.slice(0, 19).replace('T', ' ')}</td>
                      <td>
                        <div className="toolbar" style={{ marginBottom: 0, gap: 4 }}>
                          <button
                            type="button"
                            className="btn"
                            disabled={disabled || busy}
                            onClick={() => {
                              if (!registry.signingReady) {
                                flashStatus(
                                  'Create a signing key on this computer before granting access.',
                                  'warning',
                                );
                                return;
                              }
                              void decide({ fingerprint: row.fingerprint, decision: 'grant', tier: 'operator' });
                            }}
                          >
                            Grant operator
                          </button>
                          <button
                            type="button"
                            className="btn primary"
                            disabled={disabled || busy}
                            onClick={() => {
                              if (!registry.signingReady) {
                                flashStatus(
                                  'Create a signing key on this computer before granting access.',
                                  'warning',
                                );
                                return;
                              }
                              void decide({ fingerprint: row.fingerprint, decision: 'grant', tier: 'admin' });
                            }}
                          >
                            Grant admin
                          </button>
                          <button
                            type="button"
                            className="btn danger"
                            disabled={disabled || busy}
                            onClick={() =>
                              setConfirm({
                                kind: 'block',
                                fingerprint: row.fingerprint,
                                computerName: row.computerName,
                              })
                            }
                          >
                            Block
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h5 style={{ margin: '16px 0 6px', fontSize: 12 }}>Granted ({registry.granted.length})</h5>
            {registry.granted.length === 0 ? (
              <p className="page-sub">No grants yet.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Computer</th>
                    <th>Tier</th>
                    <th>Granted</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {registry.granted.map((row) => (
                    <tr key={row.fingerprint}>
                      <td>
                        {row.computerName}{' '}
                        <code title={row.fingerprint} style={{ fontSize: 11 }}>
                          {shortFp(row.fingerprint)}
                        </code>
                      </td>
                      <td>{row.tier}</td>
                      <td>
                        {row.grantedAt.slice(0, 10)} · {row.grantedByLabel}
                      </td>
                      <td>
                        <div className="toolbar" style={{ marginBottom: 0, gap: 4 }}>
                          {row.tier === 'admin' ? (
                            <button
                              type="button"
                              className="btn"
                              disabled={disabled || busy}
                              onClick={() =>
                                void decide({
                                  fingerprint: row.fingerprint,
                                  decision: 'change_tier',
                                  tier: 'operator',
                                })
                              }
                            >
                              Demote
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn"
                              disabled={disabled || busy}
                              onClick={() =>
                                void decide({
                                  fingerprint: row.fingerprint,
                                  decision: 'change_tier',
                                  tier: 'admin',
                                })
                              }
                            >
                              Make admin
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn danger"
                            disabled={disabled || busy}
                            onClick={() =>
                              setConfirm({
                                kind: 'revoke',
                                fingerprint: row.fingerprint,
                                computerName: row.computerName,
                              })
                            }
                          >
                            Revoke
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h5 style={{ margin: '16px 0 6px', fontSize: 12 }}>Blocked ({registry.blocked.length})</h5>
            {registry.blocked.length === 0 ? (
              <p className="page-sub">No blocked devices.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Computer</th>
                    <th>Note</th>
                    <th>Blocked</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {registry.blocked.map((row) => (
                    <tr key={row.fingerprint}>
                      <td>
                        {row.computerName}{' '}
                        <code title={row.fingerprint} style={{ fontSize: 11 }}>
                          {shortFp(row.fingerprint)}
                        </code>
                      </td>
                      <td>{row.note || '—'}</td>
                      <td>{row.blockedAt.slice(0, 10)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn"
                          disabled={disabled || busy}
                          onClick={() => void decide({ fingerprint: row.fingerprint, decision: 'unblock' })}
                        >
                          Remove block
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="page-sub">Remove block does not grant access — the device must request again.</p>

            <h5 style={{ margin: '16px 0 6px', fontSize: 12 }}>Activity</h5>
            {registry.audit.length === 0 ? (
              <p className="page-sub">No activity yet.</p>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, maxHeight: 160, overflow: 'auto' }}>
                {registry.audit.slice(0, 40).map((entry, i) => (
                  <li key={`${entry.at}-${entry.targetFingerprint}-${i}`}>
                    {entry.at.slice(0, 19).replace('T', ' ')} · {entry.actorLabel} · {entry.action} ·{' '}
                    {shortFp(entry.targetFingerprint)}
                    {entry.detail ? ` · ${entry.detail}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}

        <div className="toolbar" style={{ marginTop: 12 }}>
          <button type="button" className="btn" disabled={disabled || busy} onClick={() => void reloadRegistry()}>
            Refresh Access Manager
          </button>
          <button type="button" className="btn" disabled={disabled || busy} onClick={() => setAdvancedOpen((v) => !v)}>
            {advancedOpen ? 'Hide advanced recovery' : 'Advanced recovery'}
          </button>
        </div>

        {advancedOpen ? (
          <div style={{ marginTop: 16 }}>
            <p className="page-sub">
              Use only when the home Access Manager is unreachable. Prefer Request access above.
            </p>
            <div className="toolbar" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className="btn"
                disabled={disabled || busy}
                onClick={() => {
                  setBusy(true);
                  void window.mmg.app
                    .installAuthExportRequest()
                    .then((result) =>
                      navigator.clipboard.writeText(result.text).then(
                        () => flashStatus('Device request copied.', 'success'),
                        () => flashStatus('Could not copy request', 'error'),
                      ),
                    )
                    .catch((err) =>
                      flashStatus(err instanceof Error ? err.message : 'Could not build request', 'error'),
                    )
                    .finally(() => setBusy(false));
                }}
              >
                Copy device request
              </button>
            </div>
            <h5 style={{ margin: '8px 0 6px', fontSize: 12 }}>Install signed licence</h5>
            <textarea
              value={licencePaste}
              disabled={disabled || busy}
              rows={4}
              spellCheck={false}
              placeholder='{ "payload": …, "signature": … }'
              style={{ width: '100%', fontFamily: 'ui-monospace, monospace', fontSize: 12 }}
              onChange={(e) => setLicencePaste(e.target.value)}
            />
            <div className="toolbar" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="btn primary"
                disabled={disabled || busy || !licencePaste.trim()}
                onClick={() => {
                  setBusy(true);
                  void window.mmg.app
                    .installAuthInstallLicence(licencePaste)
                    .then((result) => {
                      if (!result.ok) {
                        flashStatus(result.error, 'error');
                        return;
                      }
                      flashStatus(result.message, 'success');
                      setLicencePaste('');
                      return reloadStatus();
                    })
                    .finally(() => setBusy(false));
                }}
              >
                Install licence on this device
              </button>
            </div>
            <h5 style={{ margin: '16px 0 6px', fontSize: 12 }}>Offline sign (owner recovery)</h5>
            <textarea
              value={peerRequest}
              disabled={disabled || busy}
              rows={3}
              spellCheck={false}
              placeholder="Paste device request JSON"
              style={{ width: '100%', fontFamily: 'ui-monospace, monospace', fontSize: 12, marginBottom: 8 }}
              onChange={(e) => setPeerRequest(e.target.value)}
            />
            <textarea
              value={privateKey}
              disabled={disabled || busy}
              rows={2}
              spellCheck={false}
              placeholder="Paste owner private key for this signing only — not stored"
              style={{ width: '100%', fontFamily: 'ui-monospace, monospace', fontSize: 12 }}
              onChange={(e) => setPrivateKey(e.target.value)}
            />
            <div className="toolbar" style={{ marginTop: 8, gap: 8 }}>
              <button
                type="button"
                className="btn"
                disabled={disabled || busy || !peerRequest.trim() || !privateKey.trim()}
                onClick={() => {
                  setBusy(true);
                  void window.mmg.app
                    .installAuthSignRequest({
                      requestJson: peerRequest,
                      privateKeyPkcs8B64: privateKey,
                      purpose: 'production',
                    })
                    .then((result) => {
                      if (!result.ok) {
                        flashStatus(result.error, 'error');
                        return;
                      }
                      return navigator.clipboard.writeText(result.licenceText).then(
                        () => {
                          flashStatus('Signed licence copied.', 'success');
                          setPrivateKey('');
                        },
                        () => flashStatus('Signed, but clipboard copy failed', 'warning'),
                      );
                    })
                    .finally(() => setBusy(false));
                }}
              >
                Sign as production &amp; copy
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {confirm ? (
        <ModalBackdrop onClose={() => setConfirm(null)} allowBackdropDismiss={!busy}>
          <div
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 420, padding: 16 }}
          >
            {confirm.kind === 'block' ? (
              <>
                <h3 style={{ marginTop: 0 }}>Block {confirm.computerName}?</h3>
                <p className="page-sub">They cannot request access until you remove the block.</p>
                <label className="form-field">
                  <span>Note (optional)</span>
                  <input value={blockNote} onChange={(e) => setBlockNote(e.target.value)} disabled={busy} />
                </label>
                <div className="toolbar" style={{ marginBottom: 0 }}>
                  <button type="button" className="btn" disabled={busy} onClick={() => setConfirm(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy}
                    onClick={() =>
                      void decide({
                        fingerprint: confirm.fingerprint,
                        decision: 'block',
                        note: blockNote.trim() || undefined,
                      })
                    }
                  >
                    Block
                  </button>
                </div>
              </>
            ) : null}
            {confirm.kind === 'revoke' ? (
              <>
                <h3 style={{ marginTop: 0 }}>Revoke {confirm.computerName}?</h3>
                <p className="page-sub">Stops re-issuing a licence from Access Manager. They must request again.</p>
                <div className="toolbar" style={{ marginBottom: 0 }}>
                  <button type="button" className="btn" disabled={busy} onClick={() => setConfirm(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy}
                    onClick={() => void decide({ fingerprint: confirm.fingerprint, decision: 'revoke' })}
                  >
                    Revoke
                  </button>
                </div>
              </>
            ) : null}
            {confirm.kind === 'clear_key' ? (
              <>
                <h3 style={{ marginTop: 0 }}>Clear the host signing key?</h3>
                <p className="page-sub">New grants will fail until you import the key again. Existing device licences stay valid.</p>
                <div className="toolbar" style={{ marginBottom: 0 }}>
                  <button type="button" className="btn" disabled={busy} onClick={() => setConfirm(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      void window.mmg.app
                        .installAuthClearOwnerKey()
                        .then(() => {
                          flashStatus('Signing key cleared.', 'warning');
                          setConfirm(null);
                          return reloadKey();
                        })
                        .finally(() => setBusy(false));
                    }}
                  >
                    Clear key
                  </button>
                </div>
              </>
            ) : null}
            {confirm.kind === 'break_glass' ? (
              <>
                <h3 style={{ marginTop: 0 }}>Last admin — confirm?</h3>
                <p className="page-sub">This would remove or demote the last Access Manager admin.</p>
                <div className="toolbar" style={{ marginBottom: 0 }}>
                  <button type="button" className="btn" disabled={busy} onClick={() => setConfirm(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy}
                    onClick={() =>
                      void decide({
                        fingerprint: confirm.fingerprint,
                        decision: confirm.decision,
                        tier: confirm.tier,
                        breakGlassLastAdmin: true,
                      })
                    }
                  >
                    Confirm anyway
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </ModalBackdrop>
      ) : null}
    </section>
  );
}
