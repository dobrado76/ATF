import { useCallback, useEffect, useState } from 'react';
import { useModuleMemory } from '../../hooks/useModuleMemory';
import { PageTitle } from '../../components/PageTitle';
import { flashStatus } from '../../state/statusBar';

type DeliverableRow = {
  id: string;
  title: string;
  type: string;
  lifecycle: string;
  verificationStatus: string;
  acceptanceStatus: string;
  responsibleEmployeeId?: string;
  workSpecId?: string;
  objectiveRef?: string;
  outcomeSummary?: string;
  updatedAt: string;
  criteria: Array<{ id: string; text: string; status: string }>;
  components: Array<{ kind: string; ref: string; title?: string }>;
};

type Metrics = {
  accepted: number;
  awaitingReview: number;
  awaitingAcceptance: number;
  inProduction: number;
  rejected: number;
  verifiedWithoutAcceptance: number;
  completedWithoutVerifiedOutput: number;
};

type Story = {
  key: string;
  title: string;
  startedAt: string;
  endedAt: string;
  entries: Array<{ at: string; title: string; type: string; description: string }>;
};

function statusTone(lifecycle: string, acceptance: string): string {
  if (acceptance === 'accepted' || lifecycle === 'accepted') return 'success';
  if (acceptance === 'rejected' || lifecycle === 'rejected') return 'danger';
  if (lifecycle === 'ready_for_review' || lifecycle === 'verified') return 'warning';
  return 'muted';
}

export function DeliverablesPage() {
  const [rows, setRows] = useState<DeliverableRow[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [stories, setStories] = useState<Story[]>([]);
  const [delivMemory, updateDelivMemory] = useModuleMemory<{
    selectedId: string | null;
    filter: 'all' | 'awaiting' | 'accepted' | 'rejected';
  }>('deliverables', { selectedId: null, filter: 'all' });
  const selectedId = delivMemory.selectedId;
  const setSelectedId = useCallback((next: string | null) => updateDelivMemory({ selectedId: next }), [updateDelivMemory]);
  const filter = delivMemory.filter;
  const setFilter = useCallback(
    (next: 'all' | 'awaiting' | 'accepted' | 'rejected') => updateDelivMemory({ filter: next }),
    [updateDelivMemory],
  );
  const [busy, setBusy] = useState(false);
  const [registerTitle, setRegisterTitle] = useState('');

  const reload = useCallback(async () => {
    if (!window.mmg?.deliverables) return;
    const [list, m, s] = await Promise.all([
      window.mmg.deliverables.list(),
      window.mmg.deliverables.metrics().catch(() => null),
      window.mmg.deliverables.stories().catch(() => []),
    ]);
    setRows(Array.isArray(list) ? (list as DeliverableRow[]) : []);
    setMetrics(m && typeof m === 'object' ? m : null);
    setStories(Array.isArray(s) ? (s as Story[]) : []);
  }, []);

  useEffect(() => {
    void reload().catch((err) =>
      flashStatus(err instanceof Error ? err.message : 'Could not load deliverables', 'error'),
    );
  }, [reload]);

  const selected = rows.find((r) => r.id === selectedId) ?? null;

  const filtered = rows.filter((r) => {
    if (filter === 'accepted') return r.acceptanceStatus === 'accepted';
    if (filter === 'rejected') return r.acceptanceStatus === 'rejected' || r.lifecycle === 'rejected';
    if (filter === 'awaiting') {
      return (
        r.lifecycle === 'ready_for_review' ||
        r.lifecycle === 'verified' ||
        r.acceptanceStatus === 'pending'
      );
    }
    return true;
  });

  return (
    <div className="page">
      <PageTitle hint="Tangible organisational outputs — not task counters">Deliverables</PageTitle>

      <div className="toolbar" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void window.mmg.deliverables
              .sync()
              .then((result) => {
                flashStatus(
                  `Synced ${result.deliverables} deliverables · ${result.journalEntries} journal entries`,
                  'success',
                );
                return reload();
              })
              .catch((err) =>
                flashStatus(err instanceof Error ? err.message : 'Sync failed', 'error'),
              )
              .finally(() => setBusy(false));
          }}
        >
          Rebuild from Work Engine
        </button>
        <div className="toolbar" style={{ gap: 4 }}>
          {(['all', 'awaiting', 'accepted', 'rejected'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`btn${filter === f ? ' primary' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {metrics ? (
        <div
          className="panel"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
            gap: 12,
            padding: 12,
            marginBottom: 16,
          }}
        >
          <Metric label="Accepted" value={metrics.accepted} />
          <Metric label="In review" value={metrics.awaitingReview} />
          <Metric label="Awaiting you" value={metrics.awaitingAcceptance} />
          <Metric label="In production" value={metrics.inProduction} />
          <Metric label="Rejected" value={metrics.rejected} />
          <Metric label="Verified, not accepted" value={metrics.verifiedWithoutAcceptance} />
          <Metric
            label="Claimed without verified output"
            value={metrics.completedWithoutVerifiedOutput}
          />
        </div>
      ) : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr) minmax(320px, 1.2fr)', gap: 16 }}>
        <section className="panel panel-titled">
          <div className="panel-titlebar">
            <h3>Registry</h3>
          </div>
          <div className="panel-titled-body">
            <div className="toolbar" style={{ marginBottom: 8 }}>
              <input
                value={registerTitle}
                onChange={(e) => setRegisterTitle(e.target.value)}
                placeholder="Register existing output…"
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn"
                disabled={!registerTitle.trim() || busy}
                onClick={() => {
                  setBusy(true);
                  void window.mmg.deliverables
                    .register({ title: registerTitle.trim() })
                    .then(() => {
                      setRegisterTitle('');
                      flashStatus('Deliverable registered (acceptance still pending)', 'success');
                      return reload();
                    })
                    .catch((err) =>
                      flashStatus(err instanceof Error ? err.message : 'Register failed', 'error'),
                    )
                    .finally(() => setBusy(false));
                }}
              >
                Register
              </button>
            </div>
            {filtered.length === 0 ? (
              <p className="empty">No deliverables yet. Sync from Work Engine or register manually.</p>
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {filtered.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className={`btn${selectedId === row.id ? ' primary' : ''}`}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        marginBottom: 6,
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                      onClick={() => setSelectedId(row.id)}
                    >
                      <span>
                        <strong>{row.title}</strong>
                        <br />
                        <span className="page-sub">
                          {row.type} · verification {row.verificationStatus}
                        </span>
                      </span>
                      <span className={`badge ${statusTone(row.lifecycle, row.acceptanceStatus)}`}>
                        {row.acceptanceStatus === 'accepted'
                          ? 'Accepted'
                          : row.lifecycle.replace(/_/g, ' ')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel panel-titled">
          <div className="panel-titlebar">
            <h3>{selected ? selected.title : 'Detail'}</h3>
          </div>
          <div className="panel-titled-body">
            {!selected ? (
              <p className="empty">Select a deliverable. Acceptance is never inferred from task completion.</p>
            ) : (
              <>
                <p className="page-sub">{selected.objectiveRef || selected.outcomeSummary || 'No objective summary.'}</p>
                <p>
                  Lifecycle: <strong>{selected.lifecycle}</strong> · Verification:{' '}
                  <strong>{selected.verificationStatus}</strong> · Acceptance:{' '}
                  <strong>{selected.acceptanceStatus}</strong>
                </p>
                {selected.workSpecId ? <p className="page-sub">Work: {selected.workSpecId}</p> : null}
                <h4>Acceptance criteria</h4>
                {selected.criteria.length === 0 ? (
                  <p className="page-sub">No criteria attached yet.</p>
                ) : (
                  <ul>
                    {selected.criteria.map((c) => (
                      <li key={c.id}>
                        [{c.status}] {c.text}
                      </li>
                    ))}
                  </ul>
                )}
                <h4>Components</h4>
                {selected.components.length === 0 ? (
                  <p className="page-sub">No linked resources.</p>
                ) : (
                  <ul>
                    {selected.components.map((c) => (
                      <li key={`${c.kind}:${c.ref}`}>
                        {c.kind}: {c.title ?? c.ref}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="toolbar" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={busy || selected.acceptanceStatus === 'accepted'}
                    onClick={() => {
                      setBusy(true);
                      void window.mmg.deliverables
                        .accept({
                          id: selected.id,
                          actorId: 'principal',
                          reason: 'Accepted from Deliverables UI',
                        })
                        .then((result) => {
                          if (!result.ok) {
                            flashStatus(result.message, 'warning');
                            return;
                          }
                          flashStatus('Accomplishment recorded (not a publish authorisation)', 'success');
                          return reload();
                        })
                        .finally(() => setBusy(false));
                    }}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      void window.mmg.deliverables
                        .reject({
                          id: selected.id,
                          actorId: 'principal',
                          reason: 'Rejected from Deliverables UI',
                        })
                        .then(() => reload())
                        .finally(() => setBusy(false));
                    }}
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      void window.mmg.deliverables
                        .revise({
                          id: selected.id,
                          actorId: 'principal',
                          reason: 'Revision requested',
                        })
                        .then(() => reload())
                        .finally(() => setBusy(false));
                    }}
                  >
                    Revise
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>

      <section className="panel panel-titled" style={{ marginTop: 16 }}>
        <div className="panel-titlebar">
          <h3>Activity Journal</h3>
        </div>
        <div className="panel-titled-body">
          {stories.length === 0 ? (
            <p className="empty">No significant activity projected yet.</p>
          ) : (
            stories.slice(0, 12).map((story) => (
              <details key={story.key} style={{ marginBottom: 8 }}>
                <summary>
                  <strong>{story.title}</strong>{' '}
                  <span className="page-sub">
                    {new Date(story.startedAt).toLocaleString()} → {new Date(story.endedAt).toLocaleString()} ·{' '}
                    {story.entries.length} events
                  </span>
                </summary>
                <ul>
                  {story.entries.map((e, i) => (
                    <li key={`${story.key}-${i}`}>
                      <span className="page-sub">{new Date(e.at).toLocaleString()}</span> — {e.title}
                      {e.description ? `: ${e.description}` : ''}
                    </li>
                  ))}
                </ul>
              </details>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

function Metric(props: { label: string; value: number }) {
  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 600 }}>{props.value}</div>
      <div className="page-sub">{props.label}</div>
    </div>
  );
}
