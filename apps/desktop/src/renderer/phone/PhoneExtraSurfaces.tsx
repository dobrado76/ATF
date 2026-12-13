import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import type {
  CoverageRow,
  DailyChecksSnapshotDto,
  EntitySummary,
  JobRecordDto,
  MetricAnalyticsDto,
} from '../../shared/contracts';
import { flashStatus } from '../state/statusBar';
import {
  extractPendingEngineeringReviews,
  PhoneEngineeringReviewCard,
  type PhoneDeskForReviews,
  type PhoneReviewTask,
} from './PhoneEngineeringReview';

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

function PhoneSurfaceShell({
  title,
  testId,
  onRefresh,
  busy,
  children,
}: {
  title: string;
  testId: string;
  onRefresh?: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="phone-page" data-testid={testId}>
      <div className="phone-page-head">
        <h1>{title}</h1>
        {onRefresh ? (
          <button
            type="button"
            className="kf-icon-btn"
            title={`Refresh ${title}`}
            aria-label={`Refresh ${title}`}
            disabled={busy}
            onClick={onRefresh}
          >
            <RefreshCw size={16} className={busy ? 'spin' : undefined} />
          </button>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function PhoneDailyChecks() {
  const [snap, setSnap] = useState<DailyChecksSnapshotDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const next = await window.mmg?.dailyChecks?.snapshot?.({});
      setSnap(next ?? null);
    } catch {
      setSnap(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const today = useMemo(() => snap?.days.find((d) => d.isToday && !d.isFuture) ?? null, [snap]);
  const checked = useMemo(() => new Set(today?.checkedActivityIds ?? []), [today]);

  const toggle = async (activityId: string) => {
    if (!snap || !today || busy) return;
    setBusy(true);
    try {
      const next = await window.mmg?.dailyChecks?.toggle?.({
        month: snap.monthKey,
        day: today.day,
        activityId,
        categoryId: snap.categoryId ?? undefined,
      });
      setSnap(next ?? null);
    } catch {
      flashStatus('Could not update daily check.', 'warning');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PhoneSurfaceShell title="Daily Checks" testId="phone-daily-checks" onRefresh={() => void load()} busy={loading || busy}>
      {loading ? <p className="topbar-meta">Loading…</p> : null}
      {!loading && !snap ? <p className="phone-muted">No daily checks available.</p> : null}
      {snap && !today ? <p className="phone-muted">No open day in this month view.</p> : null}
      {snap && today ? (
        <section className="phone-card">
          <div className="phone-card-title">
            Today · {snap.monthKey}-{String(today.day).padStart(2, '0')}
          </div>
          <div className="phone-list">
            {(snap.activities ?? []).map((act) => {
              const done = checked.has(act.id);
              return (
                <button
                  key={act.id}
                  type="button"
                  className="phone-tap-row"
                  disabled={busy || today.isFuture}
                  onClick={() => void toggle(act.id)}
                >
                  <span className="phone-tap-row-text">
                    <span className="phone-tap-row-title">{act.title}</span>
                    <span className="phone-tap-row-meta">{done ? 'Done' : 'Open'}</span>
                  </span>
                  <span className={`kf-badge${done ? ' is-ok' : ''}`}>{done ? '✓' : '○'}</span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
    </PhoneSurfaceShell>
  );
}

export function PhoneJobs() {
  const [rows, setRows] = useState<Array<JobRecordDto & { kind: string }>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const kinds = ['job_request', 'provider', 'engagement', 'job_proposal', 'submission', 'payment'] as const;
      const listed = await Promise.all(kinds.map((kind) => window.mmg?.jobs?.list?.(kind) ?? []));
      const next: Array<JobRecordDto & { kind: string }> = [];
      listed.forEach((group, index) => {
        const kind = kinds[index]!;
        for (const row of Array.isArray(group) ? group : []) {
          next.push({ ...row, kind });
        }
      });
      setRows(next);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PhoneSurfaceShell title="Jobs" testId="phone-jobs" onRefresh={() => void load()} busy={loading}>
      {loading ? <p className="topbar-meta">Loading…</p> : null}
      {!loading && rows.length === 0 ? <p className="phone-muted">No job records.</p> : null}
      <div className="phone-list">
        {rows.map((row) => (
          <div key={`${row.kind}-${row.id}`} className="phone-tap-row" style={{ cursor: 'default' }}>
            <span className="phone-tap-row-text">
              <span className="phone-tap-row-title">{str(row.record.title) || row.id}</span>
              <span className="phone-tap-row-meta">{row.kind.replace(/_/g, ' ')}</span>
            </span>
          </div>
        ))}
      </div>
    </PhoneSurfaceShell>
  );
}

export function PhoneCampaigns() {
  const [rows, setRows] = useState<EntitySummary[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const listed = await window.mmg?.entities?.query?.({ entityType: 'campaign' });
      setRows(Array.isArray(listed) ? listed : []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PhoneSurfaceShell title="Campaigns" testId="phone-campaigns" onRefresh={() => void load()} busy={loading}>
      {loading ? <p className="topbar-meta">Loading…</p> : null}
      {!loading && rows.length === 0 ? <p className="phone-muted">No campaigns.</p> : null}
      <div className="phone-list">
        {rows.map((row) => (
          <div key={row.id} className="phone-tap-row" style={{ cursor: 'default' }}>
            <span className="phone-tap-row-text">
              <span className="phone-tap-row-title">{row.title || row.id}</span>
              <span className="phone-tap-row-meta">{row.status ?? '—'}</span>
            </span>
          </div>
        ))}
      </div>
    </PhoneSurfaceShell>
  );
}

export function PhoneChannels() {
  const [rows, setRows] = useState<Array<{ id: string; label: string; meta: string }>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const overview = (await window.mmg?.workforce?.channelsOverview?.()) as {
        channels?: Array<{ id?: string; label?: string; platform?: string; status?: string }>;
      } | null;
      const channels = Array.isArray(overview?.channels) ? overview!.channels! : [];
      setRows(
        channels.map((ch, index) => ({
          id: String(ch.id ?? ch.label ?? `ch-${index}`),
          label: String(ch.label ?? ch.id ?? 'Channel'),
          meta: [ch.platform, ch.status].filter(Boolean).join(' · ') || '—',
        })),
      );
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PhoneSurfaceShell title="Channels" testId="phone-channels" onRefresh={() => void load()} busy={loading}>
      {loading ? <p className="topbar-meta">Loading…</p> : null}
      {!loading && rows.length === 0 ? <p className="phone-muted">No channels.</p> : null}
      <div className="phone-list">
        {rows.map((row) => (
          <div key={row.id} className="phone-tap-row" style={{ cursor: 'default' }}>
            <span className="phone-tap-row-text">
              <span className="phone-tap-row-title">{row.label}</span>
              <span className="phone-tap-row-meta">{row.meta}</span>
            </span>
          </div>
        ))}
      </div>
    </PhoneSurfaceShell>
  );
}

export function PhoneCoverage() {
  const [rows, setRows] = useState<CoverageRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const listed = await window.mmg?.coverage?.list?.();
      setRows(Array.isArray(listed) ? listed : []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PhoneSurfaceShell title="Coverage" testId="phone-coverage" onRefresh={() => void load()} busy={loading}>
      {loading ? <p className="topbar-meta">Loading…</p> : null}
      {!loading && rows.length === 0 ? <p className="phone-muted">No coverage rows.</p> : null}
      <div className="phone-list">
        {rows.slice(0, 80).map((row) => (
          <div key={`${row.assetId}-${row.kind}-${row.expectation}`} className="phone-tap-row" style={{ cursor: 'default' }}>
            <span className="phone-tap-row-text">
              <span className="phone-tap-row-title">{row.assetId}</span>
              <span className="phone-tap-row-meta">
                {row.kind} · {row.state}
              </span>
            </span>
          </div>
        ))}
      </div>
    </PhoneSurfaceShell>
  );
}

export function PhoneMetrics() {
  const [metrics, setMetrics] = useState<MetricAnalyticsDto[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const listed = await window.mmg?.metrics?.analytics?.();
      setMetrics(Array.isArray(listed) ? listed : []);
    } catch {
      setMetrics([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PhoneSurfaceShell title="Metrics" testId="phone-metrics" onRefresh={() => void load()} busy={loading}>
      {loading ? <p className="topbar-meta">Loading…</p> : null}
      {!loading && metrics.length === 0 ? <p className="phone-muted">No metrics.</p> : null}
      <div className="phone-list">
        {metrics.map((m) => (
          <div key={m.metricId} className="phone-tap-row" style={{ cursor: 'default' }}>
            <span className="phone-tap-row-text">
              <span className="phone-tap-row-title">{m.title || m.metricId}</span>
              <span className="phone-tap-row-meta">{m.latest != null ? String(m.latest) : '—'}</span>
            </span>
          </div>
        ))}
      </div>
    </PhoneSurfaceShell>
  );
}

export function PhoneReports() {
  const [rows, setRows] = useState<Array<{ path: string; title: string; month: string }>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const listed = await window.mmg?.reports?.listDailyChecks?.();
      setRows(Array.isArray(listed) ? listed : []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PhoneSurfaceShell title="Reports" testId="phone-reports" onRefresh={() => void load()} busy={loading}>
      <p className="phone-muted" style={{ marginBottom: 8 }}>
        Read-lean list of daily-check reports. Generate/edit stays on Desktop.
      </p>
      {loading ? <p className="topbar-meta">Loading…</p> : null}
      {!loading && rows.length === 0 ? <p className="phone-muted">No reports.</p> : null}
      <div className="phone-list">
        {rows.map((row) => (
          <div key={row.path} className="phone-tap-row" style={{ cursor: 'default' }}>
            <span className="phone-tap-row-text">
              <span className="phone-tap-row-title">{row.title || row.path}</span>
              <span className="phone-tap-row-meta">{row.month}</span>
            </span>
          </div>
        ))}
      </div>
    </PhoneSurfaceShell>
  );
}

export function PhoneReviewBoard() {
  const [reviews, setReviews] = useState<PhoneReviewTask[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const wfRes = await window.mmg?.workforce?.snapshot?.().catch(() => null);
      const typedWf = wfRes as { ok?: boolean; desk?: PhoneDeskForReviews } | null;
      const pending = typedWf?.ok === true ? extractPendingEngineeringReviews(typedWf.desk) : [];
      setReviews(pending);
    } catch {
      setReviews([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PhoneSurfaceShell title="Review Board" testId="phone-review-board" onRefresh={() => void load()} busy={loading}>
      {loading ? <p className="topbar-meta">Loading…</p> : null}
      {!loading && reviews.length === 0 ? (
        <p className="phone-muted">No engineering reviews waiting.</p>
      ) : null}
      {reviews.map((task) => (
        <PhoneEngineeringReviewCard key={task.id} task={task} onDone={() => void load()} />
      ))}
    </PhoneSurfaceShell>
  );
}

export function PhoneVideoStudioHint() {
  return (
    <PhoneSurfaceShell title="Video Studio" testId="phone-video-studio">
      <div className="phone-card">
        <p className="phone-item-sub" style={{ margin: 0 }}>
          Multitrack Video Studio stays Desktop-primary. Use the home computer for timeline editing;
          Phone keeps operational Work surfaces (Board, Gantt, Sprints) instead of a silent omission.
        </p>
      </div>
    </PhoneSurfaceShell>
  );
}
