import { useEffect, useState } from 'react';
import type {
  MarketingBufferStatusDto,
  MarketingMetricsSchedulerStatusDto,
} from '../../../shared/contracts';
import { flashStatus } from '../../state/statusBar';
import { publishBufferStatus, subscribeBufferStatus } from './bufferStatusSync';

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Never';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function MarketingConnectionPanel({ backendMissing }: { backendMissing: boolean }) {
  const [status, setStatus] = useState<MarketingBufferStatusDto | null>(null);
  const [scheduler, setScheduler] =
    useState<MarketingMetricsSchedulerStatusDto | null>(null);
  const [schedulerInterval, setSchedulerInterval] = useState(60);
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);

  const applyStatus = (next: MarketingBufferStatusDto) => {
    setStatus(next);
    publishBufferStatus(next);
  };

  useEffect(() => subscribeBufferStatus(setStatus), []);

  useEffect(() => {
    if (backendMissing) return;
    let cancelled = false;
    const load = () => {
      void Promise.all([
        window.mmg.marketing.bufferStatus(),
        window.mmg.marketing.metricsSchedulerStatus(),
      ]).then(([buffer, schedulerStatus]) => {
        if (cancelled) return;
        applyStatus(buffer);
        setScheduler(schedulerStatus);
        setSchedulerInterval(schedulerStatus.intervalMinutes);
      });
    };
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [backendMissing]);

  const handleResult = (result: Awaited<ReturnType<typeof window.mmg.marketing.connectBuffer>>) => {
    applyStatus(result.status);
    flashStatus(
      result.message ?? (result.ok ? 'Buffer settings updated.' : 'Buffer operation failed.'),
      result.ok ? 'success' : 'error',
    );
  };

  const connect = async () => {
    setBusy(true);
    try {
      const result = await window.mmg.marketing.connectBuffer(apiKey);
      handleResult(result);
      if (result.ok) setApiKey('');
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!window.confirm('Disconnect Buffer and remove its encrypted credential and mappings?')) {
      return;
    }
    setBusy(true);
    try {
      handleResult(await window.mmg.marketing.disconnectBuffer());
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    setBusy(true);
    try {
      handleResult(await window.mmg.marketing.refreshBufferDestinations());
    } finally {
      setBusy(false);
    }
  };

  const configureScheduler = async (enabled: boolean) => {
    setBusy(true);
    try {
      const next = await window.mmg.marketing.configureMetricsScheduler({
        enabled,
        intervalMinutes: schedulerInterval,
      });
      setScheduler(next);
      setSchedulerInterval(next.intervalMinutes);
      flashStatus(
        next.enabled
          ? 'Automatic metrics refresh enabled.'
          : 'Automatic metrics refresh disabled.',
        'success',
      );
    } finally {
      setBusy(false);
    }
  };

  const runSchedulerNow = async () => {
    setBusy(true);
    try {
      const next = await window.mmg.marketing.runMetricsSchedulerNow();
      setScheduler(next);
      flashStatus(
        next.lastError || 'Automatic metrics queue completed.',
        next.lastError ? 'warning' : 'success',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel panel-titled" style={{ marginBottom: 16 }}>
      <div className="panel-titlebar">
        <h3>Marketing publishing · Buffer</h3>
      </div>
      <div className="panel-titled-body marketing-connection-panel">
        <p className="page-sub" style={{ marginTop: 0 }}>
          MMG remains canonical for strategy, copy, approvals, and schedules. Buffer is an
          optional transport. Connecting does not publish anything.
        </p>

        {!status ? (
          <div className="empty">Loading Buffer status…</div>
        ) : (
          <>
            <div className="marketing-connection-summary">
              <span className={`badge ${status.connected ? 'success' : 'warning'}`}>
                {status.connected ? 'Connected' : 'Disconnected'}
              </span>
              <span>
                OS encryption: {status.encryptionAvailable ? 'available' : 'unavailable'}
              </span>
              {status.accountId ? <span>Account: {status.accountId}</span> : null}
              <span>Verified: {formatDate(status.lastVerifiedAt)}</span>
            </div>
            {status.usage ? (
              <p className="topbar-meta">
                This session: {status.usage.sessionRequests} Buffer request{status.usage.sessionRequests === 1 ? '' : 's'}
                {status.usage.sessionSuppressed > 0 ? ` · ${status.usage.sessionSuppressed} skipped to protect quota` : ''}
                {status.usage.lastRequestAt ? ` · last request ${formatDate(status.usage.lastRequestAt)}` : ''}.
                {status.rateLimit?.windows.length
                  ? ` ${status.rateLimit.windows.map((window) => `${window.name} ${window.remaining ?? '—'}${window.limit != null ? `/${window.limit}` : ''} remaining, resets in ${window.resetSeconds ?? '—'}s`).join(' · ')}`
                  : ' Buffer has not reported a quota window yet.'}
              </p>
            ) : null}
            {status.rateLimit?.pausedUntil &&
            Date.parse(status.rateLimit.pausedUntil) > Date.now() ? (
              <div
                className="notice"
                role="status"
                aria-live="polite"
              >
                Buffer requests are paused until{' '}
                {formatDate(status.rateLimit.pausedUntil)}. Local planning and review
                remain available.
              </div>
            ) : null}

            <section className="panel">
              <h4>Automatic metrics refresh</h4>
              <p className="topbar-meta">
                Opt in to a bounded serial refresh queue. It pauses when Buffer is
                disconnected or rate limited. Manual refresh remains available.
              </p>
              {scheduler ? (
                <>
                  <div className="marketing-connection-summary">
                    <span className={`badge ${scheduler.enabled ? 'success' : 'info'}`}>
                      {scheduler.state}
                    </span>
                    <span>Last run: {formatDate(scheduler.lastRunAt)}</span>
                    <span>Next run: {formatDate(scheduler.nextRunAt)}</span>
                    <span>Last queue: {scheduler.lastCampaignCount} Campaign(s)</span>
                  </div>
                  {scheduler.lastError ? (
                    <div className="notice">{scheduler.lastError}</div>
                  ) : null}
                  <div className="form-grid">
                    <label className="form-field">
                      <span>Refresh interval (minutes)</span>
                      <input
                        type="number"
                        min={15}
                        max={1440}
                        value={schedulerInterval}
                        onChange={(event) =>
                          setSchedulerInterval(Number(event.target.value))
                        }
                      />
                    </label>
                    <div className="button-row">
                      <button
                        type="button"
                        className={scheduler.enabled ? 'btn danger' : 'btn primary'}
                        disabled={busy}
                        onClick={() => void configureScheduler(!scheduler.enabled)}
                      >
                        {scheduler.enabled ? 'Disable automatic refresh' : 'Enable automatic refresh'}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={busy || !status.connected || !scheduler.enabled}
                        onClick={() => void runSchedulerNow()}
                      >
                        Run queue now
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div className="empty">Loading scheduler status…</div>
              )}
            </section>

            {!status.connected ? (
              <div className="form-grid">
                <label className="form-field">
                  <span>Buffer API key</span>
                  <input
                    type="password"
                    autoComplete="off"
                    value={apiKey}
                    disabled={backendMissing || busy || !status.encryptionAvailable}
                    onChange={(event) => setApiKey(event.target.value)}
                    placeholder="Stored only with OS encryption"
                  />
                </label>
                <div className="button-row">
                  <button
                    type="button"
                    className="btn primary"
                    disabled={
                      backendMissing || busy || !status.encryptionAvailable || !apiKey.trim()
                    }
                    onClick={() => void connect()}
                  >
                    Verify & connect
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="button-row">
                  <button type="button" className="btn" disabled={busy} onClick={() => void refresh()}>
                    Refresh destinations
                  </button>
                  <button type="button" className="btn danger" disabled={busy} onClick={() => void disconnect()}>
                    Disconnect
                  </button>
                </div>
                <p className="topbar-meta">
                  Organizations: {status.organizations.map((item) => item.name).join(', ') || 'none'} ·
                  destination discovery: {formatDate(status.lastDiscoveryAt)}. Choose the account on each channel below.
                </p>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
