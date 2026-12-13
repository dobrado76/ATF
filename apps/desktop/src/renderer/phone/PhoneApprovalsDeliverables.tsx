import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronRight, FileCheck2, RefreshCw, RotateCcw, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { ProgressiveMarkdownView } from '../components/ProgressiveMarkdownView';
import { flashStatus } from '../state/statusBar';
import {
  extractPendingEngineeringReviews,
  PhoneEngineeringReviewCard,
  type PhoneDeskForReviews,
  type PhoneReviewTask,
} from './PhoneEngineeringReview';
import {
  countPendingPhoneApprovals,
  emitPhoneWorkforceDeskUpdated,
  hitlPendingList,
} from './phoneApprovalsBadge';

type HitlItem = {
  id: string;
  title?: string;
  action?: string;
  category?: string;
  summary?: string;
  rationale?: string;
  requestedBy?: string;
  createdAt?: string;
  riskLevel?: string;
};

export function PhoneApprovals({ onCountChange }: { onCountChange?: (count: number) => void }) {
  const [searchParams] = useSearchParams();
  const focusReviewId = searchParams.get('review')?.trim() ?? '';
  const [items, setItems] = useState<HitlItem[]>([]);
  const [reviews, setReviews] = useState<PhoneReviewTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [hitlRes, wfRes] = await Promise.all([
        window.mmg?.workforce?.hitlListPending?.().catch(() => null),
        window.mmg?.workforce?.snapshot?.().catch(() => null),
      ]);
      const list = hitlPendingList(hitlRes) as HitlItem[];
      const typedWf = wfRes as { ok?: boolean; desk?: PhoneDeskForReviews } | null;
      const deskOk = typedWf?.ok === true;
      const pendingReviews = deskOk ? extractPendingEngineeringReviews(typedWf.desk) : [];
      const total = countPendingPhoneApprovals({
        hitlRes,
        desk: typedWf?.desk ?? null,
        deskOk,
      });
      setItems(list);
      setReviews(pendingReviews);
      // Keep topbar Shield aligned when Approvals load finishes (empty → gray).
      onCountChange?.(total);
      emitPhoneWorkforceDeskUpdated();
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (id: string, transition: 'approve' | 'reject') => {
    setBusyId(id);
    try {
      const res = await window.mmg?.workforce?.hitlDecide?.({
        id,
        transition,
        ...(notes[id]?.trim() ? { note: notes[id].trim() } : {}),
      }) as { ok?: boolean; message?: string };
      flashStatus(res?.message || (transition === 'approve' ? 'Approved.' : 'Rejected.'), res?.ok === false ? 'warning' : 'success');
      await load();
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Decision failed.', 'warning');
    } finally {
      setBusyId(null);
    }
  };

  const orderedReviews = useMemo(() => {
    if (!focusReviewId) return reviews;
    const focused = reviews.filter((task) => task.id === focusReviewId);
    const rest = reviews.filter((task) => task.id !== focusReviewId);
    return [...focused, ...rest];
  }, [reviews, focusReviewId]);

  const totalPending = reviews.length + items.length;

  return (
    <div className="phone-screen" data-testid="phone-approvals">
      <div className="phone-toolbar-row">
        <div className="phone-card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <ShieldCheck size={16} className="phone-accent-icon" />
          <span>Approvals &amp; Verify ({totalPending})</span>
        </div>
        <button type="button" className="kf-icon-btn" style={{ marginLeft: 'auto' }} title="Refresh" aria-label="Refresh" onClick={() => void load()}>
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
        </button>
      </div>

      {loading && totalPending === 0 ? (
        <p className="phone-muted" style={{ padding: 12 }}>Checking approvals…</p>
      ) : totalPending === 0 ? (
        <div className="phone-empty">
          <ShieldCheck size={24} className="phone-ok-icon" />
          <p>All clear — nothing waiting for verification or approval.</p>
        </div>
      ) : (
        <div className="phone-card-list">
          {orderedReviews.length > 0 ? (
            <>
              <div className="phone-section-label">
                <ShieldAlert size={13} aria-hidden="true" />
                <span>Verify runs ({orderedReviews.length}) — Approve, Suggest, or Discard</span>
              </div>
              {orderedReviews.map((task) => (
                <PhoneEngineeringReviewCard
                  key={task.id}
                  task={task}
                  onDone={() => load()}
                  defaultShowDiff={Boolean(focusReviewId && task.id === focusReviewId)}
                />
              ))}
            </>
          ) : null}

          {items.length > 0 ? (
            <>
              {reviews.length > 0 ? (
                <div className="phone-section-label">
                  <ShieldCheck size={13} aria-hidden="true" />
                  <span>Human approvals ({items.length})</span>
                </div>
              ) : null}
              {items.map((item) => (
                <div key={item.id} className="phone-card">
                  <div className="phone-item-head">
                    <strong className="phone-item-title">{item.title || item.action || item.id}</strong>
                    {item.riskLevel ? <span className="kf-badge">{item.riskLevel}</span> : null}
                  </div>
                  <div className="phone-tap-row-meta" style={{ marginBottom: 6 }}>
                    {[item.category, item.requestedBy, item.createdAt?.slice(0, 16).replace('T', ' ')].filter(Boolean).join(' · ')}
                  </div>
                  {item.summary || item.rationale ? (
                    <p className="phone-item-sub">{item.summary || item.rationale}</p>
                  ) : null}
                  <input
                    className="phone-input"
                    style={{ marginTop: 8 }}
                    placeholder="Optional note…"
                    value={notes[item.id] ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                  />
                  <div className="phone-modal-actions" style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn"
                      disabled={busyId === item.id}
                      onClick={() => void decide(item.id, 'reject')}
                    >
                      <X size={14} /> Reject
                    </button>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={busyId === item.id}
                      onClick={() => void decide(item.id, 'approve')}
                    >
                      <Check size={14} /> Approve
                    </button>
                  </div>
                </div>
              ))}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}

type DeliverableRow = {
  id: string;
  title?: string;
  status?: string;
  summary?: string;
  kind?: string;
  updatedAt?: string;
  body?: string;
  contentMarkdown?: string;
  ownerEmployeeId?: string;
};

const DEL_FILTERS = ['awaiting', 'all', 'accepted', 'rejected'] as const;

export function PhoneDeliverables() {
  const [items, setItems] = useState<DeliverableRow[]>([]);
  const [filter, setFilter] = useState<(typeof DEL_FILTERS)[number]>('awaiting');
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DeliverableRow | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await window.mmg?.deliverables?.list?.() as { ok?: boolean; deliverables?: DeliverableRow[]; items?: DeliverableRow[] } | DeliverableRow[] | null;
      const list = Array.isArray(res) ? res : (res?.deliverables ?? res?.items ?? []);
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    void window.mmg?.deliverables?.get?.(selectedId)
      .then((res) => {
        if (cancelled) return;
        const row = (res as { deliverable?: DeliverableRow } | null)?.deliverable ?? (res as DeliverableRow | null);
        setDetail(row ?? items.find((i) => i.id === selectedId) ?? null);
      })
      .catch(() => {
        if (!cancelled) setDetail(items.find((i) => i.id === selectedId) ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, items]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      const st = (item.status || '').toLowerCase();
      if (filter === 'all') return true;
      if (filter === 'awaiting') return st.includes('await') || st.includes('review') || st === 'verified';
      if (filter === 'accepted') return st === 'accepted' || st === 'in_production';
      if (filter === 'rejected') return st === 'rejected';
      return true;
    });
  }, [items, filter]);

  const counts = useMemo(() => {
    let awaiting = 0;
    let accepted = 0;
    let rejected = 0;
    for (const item of items) {
      const st = (item.status || '').toLowerCase();
      if (st === 'accepted' || st === 'in_production') accepted += 1;
      else if (st === 'rejected') rejected += 1;
      else awaiting += 1;
    }
    return { awaiting, accepted, rejected, total: items.length };
  }, [items]);

  const act = async (action: 'accept' | 'reject' | 'revise') => {
    if (!selectedId) return;
    setBusy(true);
    try {
      const payload = {
        id: selectedId,
        actorId: 'owner',
        reason: note.trim() || `${action}ed from mobile`,
      };
      const fn = action === 'accept'
        ? window.mmg?.deliverables?.accept
        : action === 'reject'
          ? window.mmg?.deliverables?.reject
          : window.mmg?.deliverables?.revise;
      const res = await fn?.(payload) as { ok?: boolean; message?: string };
      flashStatus(res?.message || `Deliverable ${action}ed.`, res?.ok === false ? 'warning' : 'success');
      setNote('');
      setSelectedId(null);
      await load();
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Action failed.', 'warning');
    } finally {
      setBusy(false);
    }
  };

  if (selectedId) {
    const row = detail ?? items.find((i) => i.id === selectedId);
    return (
      <div className="phone-screen" data-testid="phone-deliverable-detail">
        <div className="phone-detail-bar">
          <button type="button" className="phone-back-btn" onClick={() => setSelectedId(null)}>
            <ArrowLeft size={16} />
            <span>Deliverables</span>
          </button>
          {row?.status ? <span className="kf-badge">{row.status}</span> : null}
        </div>
        <div className="phone-card">
          <h3 style={{ margin: '0 0 6px' }}>{row?.title || selectedId}</h3>
          {row?.summary ? <p className="phone-item-sub">{row.summary}</p> : null}
          {row?.contentMarkdown || row?.body ? (
            <div className="phone-markdown" style={{ marginTop: 10 }}>
              <ProgressiveMarkdownView markdown={row.contentMarkdown || row.body || ''} />
            </div>
          ) : null}
          <textarea
            className="phone-input"
            style={{ marginTop: 12 }}
            rows={3}
            placeholder="Feedback or decision note…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="phone-modal-actions" style={{ marginTop: 10 }}>
            <button type="button" className="btn" disabled={busy} onClick={() => void act('reject')}>
              <X size={14} /> Reject
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void act('revise')}>
              <RotateCcw size={14} /> Revise
            </button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void act('accept')}>
              <Check size={14} /> Accept
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="phone-screen" data-testid="phone-deliverables">
      <div className="phone-toolbar-row">
        <div className="phone-card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <FileCheck2 size={16} className="phone-accent-icon" />
          <span>Deliverables</span>
        </div>
        <button type="button" className="kf-icon-btn" style={{ marginLeft: 'auto' }} title="Refresh" aria-label="Refresh" onClick={() => void load()}>
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
        </button>
      </div>

      {/* Compact 2x2 summary strip — zero horizontal overflow */}
      <div className="phone-kpi-grid">
        <button type="button" className={`phone-kpi-card${counts.awaiting > 0 ? ' is-accent' : ''}`} onClick={() => setFilter('awaiting')}>
          <div className="phone-kpi-head"><span>Awaiting you</span></div>
          <div className="phone-kpi-val">{counts.awaiting}</div>
        </button>
        <button type="button" className="phone-kpi-card" onClick={() => setFilter('accepted')}>
          <div className="phone-kpi-head"><span>Accepted</span></div>
          <div className="phone-kpi-val">{counts.accepted}</div>
        </button>
        <button type="button" className="phone-kpi-card" onClick={() => setFilter('rejected')}>
          <div className="phone-kpi-head"><span>Rejected</span></div>
          <div className="phone-kpi-val">{counts.rejected}</div>
        </button>
        <button type="button" className="phone-kpi-card" onClick={() => setFilter('all')}>
          <div className="phone-kpi-head"><span>Total</span></div>
          <div className="phone-kpi-val">{counts.total}</div>
        </button>
      </div>

      <div className="phone-filter-strip" role="tablist">
        {DEL_FILTERS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            className={`phone-filter-pill${filter === id ? ' is-active' : ''}`}
            onClick={() => setFilter(id)}
          >
            {id[0]!.toUpperCase() + id.slice(1)}
          </button>
        ))}
      </div>

      {loading && items.length === 0 ? (
        <p className="phone-muted" style={{ padding: 12 }}>Loading deliverables…</p>
      ) : filtered.length === 0 ? (
        <div className="phone-empty">
          <p>No deliverables in "{filter}".</p>
        </div>
      ) : (
        <div className="phone-card-list">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              className="phone-tap-row phone-list-card"
              onClick={() => setSelectedId(item.id)}
            >
              <span className="phone-tap-row-text">
                <span className="phone-tap-row-title">{item.title || item.id}</span>
                <span className="phone-tap-row-meta">{[item.status, item.kind, item.updatedAt?.slice(0, 10)].filter(Boolean).join(' · ')}</span>
              </span>
              <ChevronRight size={15} className="phone-muted" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
