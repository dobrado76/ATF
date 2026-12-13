import { useEffect, useState } from 'react';
import { flashStatus } from '../../state/statusBar';

type Snapshot = Awaited<ReturnType<NonNullable<Window['mmg']>['marketing']['readMailingList']>>;

function countFor(rows: Array<{ status: string; count: number }> | undefined, status: string): number {
  return rows?.find((row) => row.status === status)?.count ?? 0;
}

async function readList(query = '', status = ''): Promise<Snapshot | null> {
  if (!window.mmg?.marketing?.readMailingList) return null;
  const result = await window.mmg.marketing.readMailingList({ query, status });
  return result && typeof result === 'object' ? result : null;
}

function figures(snapshot: Snapshot | null) {
  const summary = snapshot?.ok ? snapshot.summary : undefined;
  const show = (value: number) => (summary ? value : '—');
  const active = countFor(summary?.subscribers, 'subscribed');
  const pending = countFor(summary?.subscribers, 'pending');
  const unsubscribed = countFor(summary?.subscribers, 'unsubscribed');
  const bounced = countFor(summary?.subscribers, 'bounced') + countFor(summary?.subscribers, 'complained');
  const delivered = countFor(summary?.deliveries, 'delivered') + countFor(summary?.deliveries, 'sent');
  return [
    { label: 'Active', value: show(active), caption: 'subscribers' },
    { label: 'This month', value: show(summary?.createdThisMonth ?? 0), caption: 'new subscribers' },
    { label: 'Pending', value: show(pending), caption: 'awaiting confirmation' },
    { label: 'Unsubscribed', value: show(unsubscribed), caption: 'left the list' },
    { label: 'Bounced', value: show(bounced), caption: 'bounced or complained' },
    { label: 'Sent', value: show(delivered), caption: 'sent or delivered' },
  ];
}

export function MailingListSummary({ onOpen }: { onOpen: () => void }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readList().then((result) => {
      if (!cancelled) setSnapshot(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="panel marketing-operations-summary mailing-list-summary">
      <div className="panel-header-row">
        <div>
          <h3>Mailing list</h3>
          <p className="topbar-meta">
            {snapshot && !snapshot.ok ? snapshot.message : 'Subscribers, read from the website set in Journal publishing.'}
          </p>
        </div>
        <button type="button" className="btn" onClick={onOpen}>Open mailing list</button>
      </div>
      <div className="mailing-list-figures">
        {figures(snapshot).map((item) => (
          <div key={item.label}>
            <strong>{item.label}</strong>
            <div className="metric">{item.value}</div>
            <span className="topbar-meta">{item.caption}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function MailingListPanel() {
  const [token, setToken] = useState('');
  const [configured, setConfigured] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async (nextQuery = query, nextStatus = status) => {
    setBusy(true);
    try {
      setSnapshot(await readList(nextQuery, nextStatus));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void window.mmg.settings.get().then((settings) => {
      setConfigured(settings.newsletterAdminTokenConfigured);
    }).catch(() => setConfigured(false));
    void load('', '');
  }, []);

  const saveToken = async () => {
    setBusy(true);
    try {
      const saved = await window.mmg.settings.set({ newsletterAdminToken: token });
      setToken('');
      setConfigured(saved.newsletterAdminTokenConfigured);
      flashStatus(saved.newsletterAdminTokenConfigured ? 'Newsletter admin token saved on this computer.' : 'Newsletter admin token removed.', 'success');
      await load();
    } catch (error) {
      flashStatus(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const summary = snapshot?.ok ? snapshot.summary : undefined;

  return (
    <div className="marketing-insights-stack">
      <section className="panel marketing-operations-summary">
        <div className="panel-header-row">
          <div>
            <h3>Mailing list</h3>
            <p className="topbar-meta">
              {snapshot && !snapshot.ok
                ? snapshot.message
                : 'Subscribers, read from the website set in Journal publishing. This does not change subscriptions.'}
            </p>
          </div>
          <button type="button" className="btn" disabled={busy} onClick={() => void load()}>Refresh</button>
        </div>
        <div className="mailing-list-figures">
          {figures(snapshot).map((item) => (
            <div key={item.label}>
              <strong>{item.label}</strong>
              <div className="metric">{item.value}</div>
              <span className="topbar-meta">{item.caption}</span>
            </div>
          ))}
        </div>
        {summary && !summary.signupSourceAvailable ? (
          <p className="topbar-meta">Sign-up source is not recorded by the website.</p>
        ) : null}
        {summary?.activeByFrequency.length ? (
          <p className="topbar-meta">
            Active preferences: {summary.activeByFrequency.map((row) => `${row.frequency} ${row.count}`).join(' · ')}
          </p>
        ) : null}
      </section>

      <section className="panel">
        <h3>Connection</h3>
        <div className="toolbar">
          <label className="form-field">
            <span>Newsletter admin token</span>
            <input
              type="password"
              value={token}
              autoComplete="off"
              placeholder={configured ? 'Token saved on this computer' : 'Paste the token you stored in Replit Secrets'}
              aria-label="Newsletter admin token"
              onChange={(event) => setToken(event.target.value)}
            />
          </label>
          <button type="button" className="btn" disabled={busy || !token.trim()} onClick={() => void saveToken()}>Save token</button>
          <button type="button" className="btn" disabled={busy || !configured} onClick={() => void window.mmg.settings.set({ newsletterAdminToken: '' }).then(() => { setConfigured(false); setSnapshot(null); })}>Clear</button>
        </div>
        <div className="toolbar">
          <label className="form-field">
            <span>Search email</span>
            <input value={query} aria-label="Search subscribers" onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label className="form-field">
            <span>Status</span>
            <select aria-label="Subscriber status" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Any</option>
              <option value="subscribed">Active</option>
              <option value="pending">Pending</option>
              <option value="unsubscribed">Unsubscribed</option>
              <option value="bounced">Bounced</option>
              <option value="complained">Complained</option>
            </select>
          </label>
          <button type="button" className="btn" disabled={busy} onClick={() => void load(query, status)}>Apply</button>
        </div>
        {snapshot?.ok && snapshot.subscribers?.length ? (
          <table className="table">
            <thead>
              <tr><th>Email</th><th>Status</th><th>Preference</th><th>Confirmed</th></tr>
            </thead>
            <tbody>
              {snapshot.subscribers.map((row) => (
                <tr key={row.id}>
                  <td>{row.email}</td>
                  <td>{row.status}</td>
                  <td>{row.frequency}</td>
                  <td>{row.confirmedAt ? row.confirmedAt.slice(0, 10) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : snapshot?.ok ? (
          <p className="topbar-meta">No subscribers in this view.</p>
        ) : null}
        {snapshot?.deliveries?.length ? (
          <>
            <h3>Recent deliveries</h3>
            <table className="table">
              <thead>
                <tr><th>Email</th><th>Kind</th><th>Status</th><th>Sent</th></tr>
              </thead>
              <tbody>
                {snapshot.deliveries.map((row) => (
                  <tr key={row.id}>
                    <td>{row.email}</td>
                    <td>{row.frequency}</td>
                    <td>{row.status}{row.errorCode ? ` · ${row.errorCode}` : ''}</td>
                    <td>{row.sentAt ? row.sentAt.slice(0, 16) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}
      </section>
    </div>
  );
}
