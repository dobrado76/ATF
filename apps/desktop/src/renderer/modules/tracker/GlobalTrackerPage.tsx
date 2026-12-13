import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Loader2, Radar, RefreshCw, Trash2 } from 'lucide-react';
import type {
  DailyMotivationQuoteDto,
  GlobalTrackerFeedItemDto,
  GlobalTrackerSnapshotDto,
  GlobalTrackerTaskCloudItemDto,
  LibrarySummaryDto,
} from '../../../shared/contracts';
import { hasMmg } from '../../mmg/api';
import { PageTitle, SectionTitle } from '../../components/PageTitle';
import { useCalendarDayRefresh } from '../../hooks/useCalendarDayRefresh';
import { formatLabel } from '../../lib/formatLabel';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

function routeForEntity(entityType: string | undefined, entityId: string): string {
  switch (entityType) {
    case 'task':
      return `/tasks?focus=${encodeURIComponent(entityId)}`;
    case 'project':
      return `/projects?focus=${encodeURIComponent(entityId)}`;
    case 'asset':
      return `/assets/${encodeURIComponent(entityId)}`;
    case 'ip':
      return `/ip/${encodeURIComponent(entityId)}`;
    case 'campaign':
      return `/campaigns?focus=${encodeURIComponent(entityId)}`;
    default:
      return '/settings/validation';
  }
}

function pulseCount(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

const PULSE_STATS = [
  { key: 'openTasks' as const, label: 'Open tasks' },
  { key: 'openCoverageGaps' as const, label: 'Coverage gaps' },
  { key: 'overdueTasks' as const, label: 'Overdue' },
  { key: 'wipTasks' as const, label: 'WIP' },
  { key: 'attentionItems' as const, label: 'Needs attention' },
];

const CLOUD_PILL_BACKGROUNDS = [
  'color-mix(in srgb, var(--color-accent) 26%, var(--color-surface-raised))',
  'color-mix(in srgb, var(--color-info) 30%, var(--color-surface-raised))',
  'color-mix(in srgb, var(--color-success) 28%, var(--color-surface-raised))',
  'color-mix(in srgb, var(--color-warning) 26%, var(--color-surface-raised))',
  'color-mix(in srgb, var(--color-danger) 18%, var(--color-surface-raised))',
  'color-mix(in srgb, var(--color-border) 55%, var(--color-surface-raised))',
];

function hashTone(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function cloudPillStyle(item: GlobalTrackerTaskCloudItemDto): CSSProperties {
  const tone = CLOUD_PILL_BACKGROUNDS[hashTone(item.id) % CLOUD_PILL_BACKGROUNDS.length]!;
  const len = item.title.length;
  // Size to the text — longer titles read slightly larger; short ones stay compact.
  const fontSize = Math.min(15, Math.max(11, 10 + Math.round(len / 10)));
  return {
    fontSize: `${fontSize}px`,
    background: tone,
  };
}

function sevBadge(s: GlobalTrackerFeedItemDto['severity']): string {
  if (s === 'critical' || s === 'urgent') return 'danger';
  if (s === 'attention') return 'warning';
  return 'info';
}

export function GlobalTrackerPage() {
  const navigate = useNavigate();
  const openLibrary = useAppStore((s) => s.openLibrary);
  const activeRoot = useAppStore((s) => s.status?.root ?? null);

  const [snapshot, setSnapshot] = useState<GlobalTrackerSnapshotDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyRoot, setBusyRoot] = useState<string | null>(null);
  const [available, setAvailable] = useState<LibrarySummaryDto[]>([]);
  const [editTracked, setEditTracked] = useState(false);
  const [draftTracked, setDraftTracked] = useState<string[]>([]);
  const [quote, setQuote] = useState<DailyMotivationQuoteDto | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(true);

  const reloadQuote = useCallback(async (refresh = false) => {
    if (!hasMmg()) {
      setQuote(null);
      setQuoteLoading(false);
      return;
    }
    setQuoteLoading(true);
    try {
      const next = await window.mmg.motivation.dailyQuote({ refresh });
      setQuote(next);
    } catch (err) {
      setQuote(null);
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setQuoteLoading(false);
    }
  }, []);

  const deleteQuote = async () => {
    if (!quote?.id || quoteLoading || !hasMmg()) return;
    setQuoteLoading(true);
    try {
      const next = await window.mmg.motivation.deleteQuote(quote.id);
      setQuote(next);
      flashStatus('Quote removed from the daily rotation.', 'success');
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setQuoteLoading(false);
    }
  };

  const reload = useCallback(async (refresh = false) => {
    if (!hasMmg()) {
      setSnapshot(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [snap, listed] = await Promise.all([
        window.mmg.globalTracker.snapshot({ refresh }),
        window.mmg.library.listAvailable(),
      ]);
      setSnapshot(snap);
      setAvailable(listed.libraries ?? []);
      setDraftTracked(snap.trackedLibraryRoots);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload(true);
    // Re-read quotes.json and re-apply today's index whenever this section is opened.
    void reloadQuote(true);
  }, [reload, reloadQuote, activeRoot]);

  /** While this section is open overnight, refresh quote + tracker for the new local day. */
  useCalendarDayRefresh(() => {
    void reload(true);
    void reloadQuote(true);
  });

  const setActive = async (root: string) => {
    setBusyRoot(root);
    try {
      const ok = await openLibrary(root);
      if (ok) {
        flashStatus('Library set active.');
        await reload(true);
      }
    } finally {
      setBusyRoot(null);
    }
  };

  const openItem = async (item: GlobalTrackerFeedItemDto) => {
    if (!item.entityId) {
      navigate('/settings/validation');
      return;
    }
    setBusyRoot(item.libraryRoot);
    try {
      const needsSwitch =
        !activeRoot ||
        activeRoot.replaceAll('\\', '/').toLowerCase() !==
          item.libraryRoot.replaceAll('\\', '/').toLowerCase();
      if (needsSwitch) {
        const ok = await openLibrary(item.libraryRoot);
        if (!ok) return;
      }
      navigate(routeForEntity(item.entityType, item.entityId));
    } finally {
      setBusyRoot(null);
    }
  };

  const openCloudTask = async (item: GlobalTrackerTaskCloudItemDto) => {
    setBusyRoot(item.libraryRoot);
    try {
      const needsSwitch =
        !activeRoot ||
        activeRoot.replaceAll('\\', '/').toLowerCase() !==
          item.libraryRoot.replaceAll('\\', '/').toLowerCase();
      if (needsSwitch) {
        const ok = await openLibrary(item.libraryRoot);
        if (!ok) return;
      }
      navigate(routeForEntity('task', item.entityId));
    } finally {
      setBusyRoot(null);
    }
  };

  const saveTracked = async () => {
    if (!hasMmg()) return;
    setLoading(true);
    try {
      const snap = await window.mmg.globalTracker.setTrackedRoots(draftTracked);
      setSnapshot(snap);
      setEditTracked(false);
      flashStatus('Tracked libraries updated.');
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const toggleDraft = (root: string) => {
    setDraftTracked((prev) =>
      prev.some((r) => r.toLowerCase() === root.toLowerCase())
        ? prev.filter((r) => r.toLowerCase() !== root.toLowerCase())
        : [...prev, root],
    );
  };

  return (
    <div className="page tracker-page">
      <div className="tracker-header">
        <PageTitle hint="Cross-library WIP and urgency, including paired home libraries. Set Active to switch the open library.">
          Global Tracker
        </PageTitle>
        <div className="toolbar">
          <button type="button" className="btn" onClick={() => setEditTracked((v) => !v)}>
            {editTracked ? 'Cancel' : 'Tracked libraries'}
          </button>
          <button
            type="button"
            className="kf-icon-btn"
            title="Refresh Global Tracker"
            aria-label="Refresh Global Tracker"
            disabled={loading}
            onClick={() => {
              void reload(true);
              void reloadQuote(true);
            }}
          >
            <RefreshCw size={15} className={loading ? 'spin' : undefined} />
          </button>
        </div>
      </div>

      {editTracked ? (
        <div className="panel tracker-tracked-editor">
          <SectionTitle hint="Choose which libraries appear on this page.">Tracked set</SectionTitle>
          {available.length === 0 ? (
            <p className="dash-empty">No libraries yet. Use Select library, or pair with the home MCC.</p>
          ) : (
            <ul className="tracker-tracked-list">
              {available.filter((lib) => (lib.location === 'remote' ? Boolean(lib.id) : Boolean(lib.root))).map((lib) => {
                const key = lib.location === 'remote' ? `remote:${lib.id}` : lib.root;
                const checked = draftTracked.some(
                  (r) => r.replaceAll('\\', '/').toLowerCase() === key.replaceAll('\\', '/').toLowerCase(),
                );
                return (
                  <li key={lib.id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDraft(key)}
                      />
                      <span>{lib.name}</span>
                      <span className="topbar-meta">{lib.location === 'remote' ? (lib.ownerLabel || 'Home server') : lib.root}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="toolbar">
            <button type="button" className="btn primary" onClick={() => void saveTracked()}>
              Save tracked set
            </button>
          </div>
        </div>
      ) : null}

      {loading && !snapshot ? (
        <p className="dash-empty">
          <Loader2 size={16} className="spin" /> Loading tracker…
        </p>
      ) : null}

      {snapshot ? (
        <>
          <section className="tracker-libraries">
            <SectionTitle hint="Double-click a library, or use Set Active, to switch the session library.">
              Libraries
            </SectionTitle>
            <div className="tracker-lib-grid">
              {snapshot.libraries.length === 0 ? (
                <p className="dash-empty">No tracked libraries yet.</p>
              ) : (
                snapshot.libraries.map((lib) => (
                  <article
                    key={lib.root}
                    className={`tracker-lib-card${lib.active ? ' is-active' : ''}${lib.ok ? '' : ' is-error'}`}
                    title={lib.active ? 'Currently open library' : 'Double-click to set active'}
                    onDoubleClick={(event) => {
                      if (lib.active || busyRoot) return;
                      if ((event.target as HTMLElement).closest('button')) return;
                      void setActive(lib.root);
                    }}
                  >
                    <header className="tracker-lib-card-head">
                      <div>
                        <strong>{lib.name}</strong>
                        {lib.active ? <span className="tracker-active-chip">Active</span> : null}
                      </div>
                      {!lib.active ? (
                        <button
                          type="button"
                          className="btn primary"
                          disabled={busyRoot === lib.root}
                          onClick={() => void setActive(lib.root)}
                        >
                          {busyRoot === lib.root ? 'Opening…' : 'Set Active'}
                        </button>
                      ) : (
                        <span className="tracker-active-mark" title="Currently open library">
                          <CheckCircle2 size={16} />
                        </span>
                      )}
                    </header>
                    {lib.error ? (
                      <p className="tracker-lib-error">
                        <AlertTriangle size={14} /> {lib.error}
                      </p>
                    ) : (
                      <dl className="tracker-pulse">
                        {PULSE_STATS.map(({ key, label }) => (
                          <div key={key} className="tracker-pulse-stat">
                            <dt>{label}</dt>
                            <dd>{pulseCount(lib.pulse[key])}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </article>
                ))
              )}
            </div>
          </section>

          <div className="tracker-feeds">
            <section className="panel tracker-feed">
              <SectionTitle hint="Scheduled, planned, in progress, blocked, and review across tracked libraries.">
                Now working on
              </SectionTitle>
              {snapshot.wip.length === 0 ? (
                <p className="dash-empty">No active board work across tracked libraries.</p>
              ) : (
                <ul className="dash-attention">
                  {snapshot.wip.map((item) => (
                    <li key={item.id}>
                      <span className={`badge ${sevBadge(item.severity)}`}>
                        {formatLabel(item.status ?? item.kind)}
                      </span>
                      <span className="dash-attention-body">
                        <strong>{item.title}</strong>
                        <span className="topbar-meta">
                          {item.libraryName} · {item.reason}
                        </span>
                      </span>
                      <button type="button" className="btn" onClick={() => void openItem(item)}>
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="panel tracker-feed">
              <SectionTitle hint="Overdue, urgent work, ops signals, and coverage gaps across tracked libraries.">
                Urgent / needs attention
              </SectionTitle>
              {snapshot.attention.length === 0 ? (
                <p className="dash-empty">Nothing urgent across tracked libraries.</p>
              ) : (
                <ul className="dash-attention">
                  {snapshot.attention.map((item) => (
                    <li key={item.id}>
                      <span className={`badge ${sevBadge(item.severity)}`}>
                        {formatLabel(item.severity)}
                      </span>
                      <span className="dash-attention-body">
                        <strong>{item.title}</strong>
                        <span className="topbar-meta">
                          {item.libraryName} · {item.reason}
                        </span>
                      </span>
                      <button type="button" className="btn" onClick={() => void openItem(item)}>
                        Open
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="panel tracker-task-cloud-panel">
            <SectionTitle hint="Every open task across tracked libraries — no priority, no ranking. Click a pill to open it.">
              Task Cloud
            </SectionTitle>
            {(snapshot.taskCloud ?? []).length === 0 ? (
              <p className="dash-empty">No open tasks across tracked libraries.</p>
            ) : (
              <div className="tracker-task-cloud" role="list" aria-label="Task cloud">
                {(snapshot.taskCloud ?? []).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="listitem"
                    className="tracker-cloud-pill"
                    style={cloudPillStyle(item)}
                    title={`${item.title} · ${item.libraryName}${item.status ? ` · ${formatLabel(item.status)}` : ''}`}
                    disabled={busyRoot === item.libraryRoot}
                    onClick={() => void openCloudTask(item)}
                  >
                    <span className="tracker-cloud-pill-label">{item.title}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="tracker-motivation" aria-label="Daily motivation">
            <p className="tracker-motivation-eyebrow">Daily motivation</p>
            {quote?.id ? (
              <button
                type="button"
                className="btn icon tracker-motivation-delete"
                title="Delete this quote and show the next one"
                aria-label="Delete this quote and show the next one"
                disabled={quoteLoading}
                onClick={() => void deleteQuote()}
              >
                {quoteLoading ? <Loader2 size={15} className="spin" /> : <Trash2 size={15} />}
              </button>
            ) : null}
            {quoteLoading && !quote ? (
              <p className="tracker-motivation-loading">
                <Loader2 size={16} className="spin" /> Fetching today’s quote…
              </p>
            ) : quote ? (
              <>
                <blockquote className="tracker-motivation-quote">
                  <span className="tracker-motivation-mark" aria-hidden>
                    “
                  </span>
                  {quote.text}
                  <span className="tracker-motivation-mark is-close" aria-hidden>
                    ”
                  </span>
                </blockquote>
                <footer className="tracker-motivation-footer">
                  <cite className="tracker-motivation-author">— {quote.author}</cite>
                  {quote.work ? (
                    <span className="tracker-motivation-work">{quote.work}</span>
                  ) : null}
                </footer>
              </>
            ) : (
              <p className="dash-empty">Quote unavailable right now.</p>
            )}
          </section>

          <p className="topbar-meta tracker-meta">
            <Radar size={12} /> Updated {new Date(snapshot.generatedAt).toLocaleString()}
          </p>
        </>
      ) : null}
    </div>
  );
}
