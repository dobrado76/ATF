import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Brain,
  Check,
  CheckSquare,
  ChevronRight,
  Clock3,
  FileCheck2,
  FolderKanban,
  MessageCircle,
  MessageSquare,
  Newspaper,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Sunrise,
  Users,
} from 'lucide-react';
import { flashStatus } from '../state/statusBar';
import {
  PHONE_CACHE_DASHBOARD,
  readPhoneCachePayload,
  writePhoneCache,
} from './phoneCache';
import { type PhoneDeskForReviews } from './PhoneEngineeringReview';
import {
  countPendingPhoneApprovals,
  fetchPendingPhoneApprovalCount,
  PHONE_WORKFORCE_DESK_UPDATED_EVENT,
  phoneDashboardApprovalsKpi,
} from './phoneApprovalsBadge';
import { PHONE_HOME_RECOVERED_EVENT } from './phoneHomeRestartPopup';
import { mapWorkDesktopRouteToPhone } from './phoneWorkDeepLinks';

type ExecItem = {
  id: string;
  kind: string;
  title: string;
  summary: string;
  recommendation?: string;
  urgency?: string;
  fingerprint: string;
  changeKind?: string;
  actions?: Array<{ id: string; label: string; route: string }>;
};

type ExecSection = { id: string; title: string; items: ExecItem[] };

type Briefing = {
  id: string;
  headline: string;
  narrative: string;
  emptyActivity: boolean;
  items: ExecItem[];
  generatedAt: string;
  sourceSummary: string[];
};

type TaskSummary = {
  id: string;
  title: string;
  status?: string;
  priority?: string;
  dueAt?: string;
};

type PresenceRow = {
  employeeId: string;
  title?: string;
  name?: string;
  presence: string;
  note?: string;
};

type DashboardCache = {
  sections: ExecSection[];
  metrics: Record<string, number>;
  cosnerBrief: string;
  history: Array<{ id: string; headline: string; generatedAt: string; itemCount: number }>;
  openTasks: TaskSummary[];
  liveApprovals: number | null;
  liveDeliverables: number | null;
  presence: PresenceRow[];
};

function mapDesktopRouteToPhone(route: string): string {
  if (
    route.startsWith('/sprints') ||
    route.startsWith('/gantt') ||
    route.startsWith('/tasks') ||
    route.startsWith('/calendar')
  ) {
    return mapWorkDesktopRouteToPhone(route);
  }
  if (route.startsWith('/projects') || route.startsWith('/ip') || route.startsWith('/assets')) return '/phone/projects';
  if (route.startsWith('/wiki')) return '/phone/wiki';
  if (route.startsWith('/memory-explorer')) return '/phone/memory';
  if (route.startsWith('/deliverables')) return '/phone/deliverables';
  if (route.startsWith('/news')) return '/phone/news';
  if (route.startsWith('/blogs') || route.startsWith('/journal')) return '/phone/blogs';
  if (route.startsWith('/workforce')) {
    if (/section=approvals|hitl=/i.test(route)) return '/phone/approvals';
    return '/phone';
  }
  if (route.startsWith('/review-board') || route.startsWith('/approvals')) return '/phone/approvals';
  return '/phone/dashboard';
}

function attentionCategoryLabel(category?: string): string {
  switch (category) {
    case 'critical_operational_issue':
      return 'Critical';
    case 'urgent_intervention':
      return 'Urgent';
    case 'approval_required':
      return 'Approval';
    case 'review_recommended':
      return 'Review';
    case 'informational':
      return 'Info';
    default:
      return category ? category.replaceAll('_', ' ') : 'Attention';
  }
}

function isCriticalAttentionCategory(category?: string): boolean {
  return category === 'critical_operational_issue' || category === 'urgent_intervention';
}

function sectionItems(sections: ExecSection[], id: string): ExecItem[] {
  return sections.find((s) => s.id === id)?.items ?? [];
}

function readDashboardCache(): DashboardCache | null {
  return readPhoneCachePayload<DashboardCache>(PHONE_CACHE_DASHBOARD);
}

function formatExecutiveBrief(raw: string): string {
  const cleaned = raw
    .replace(/^Human attention optimisation\s*\([^)]*\):\s*/i, '')
    .replace(/\s*Policy:\s*digest=[^.]*\.\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || raw;
}

export function PhoneDashboard() {
  const navigate = useNavigate();
  const cached = readDashboardCache();
  const [sections, setSections] = useState<ExecSection[]>(() => cached?.sections ?? []);
  const [metrics, setMetrics] = useState<Record<string, number>>(() => cached?.metrics ?? {});
  const [cosnerBrief, setCosnerBrief] = useState(() => cached?.cosnerBrief ?? '');
  const [briefing, setBriefing] = useState<Briefing | null>(null);
  const [history, setHistory] = useState<Array<{ id: string; headline: string; generatedAt: string; itemCount: number }>>(
    () => cached?.history ?? [],
  );
  const [openTasks, setOpenTasks] = useState<TaskSummary[]>(() => cached?.openTasks ?? []);
  const [liveApprovals, setLiveApprovals] = useState<number | null>(() => cached?.liveApprovals ?? null);
  const [liveDeliverables, setLiveDeliverables] = useState<number | null>(() => cached?.liveDeliverables ?? null);
  const [presence, setPresence] = useState<PresenceRow[]>(() => cached?.presence ?? []);
  const [focusQuery, setFocusQuery] = useState('');
  const [focusAnswer, setFocusAnswer] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyBriefing, setBusyBriefing] = useState(false);
  const [busyFocus, setBusyFocus] = useState(false);
  const [showAttentionInbox, setShowAttentionInbox] = useState(false);
  const hasCache = Boolean(cached);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [homeRes, histRes, tasksRes, wfRes, hitlRes, delivRes] = await Promise.all([
        window.mmg?.executiveCommand?.home?.().catch(() => null),
        window.mmg?.executiveCommand?.listBriefings?.().catch(() => null),
        window.mmg?.tasks?.list?.().catch(() => null),
        window.mmg?.workforce?.snapshot?.().catch(() => null),
        window.mmg?.workforce?.hitlListPending?.().catch(() => null),
        window.mmg?.deliverables?.list?.().catch(() => null),
      ]);

      const prev = readDashboardCache();
      const next: DashboardCache = {
        sections: prev?.sections ?? [],
        metrics: prev?.metrics ?? {},
        cosnerBrief: prev?.cosnerBrief ?? '',
        history: prev?.history ?? [],
        openTasks: prev?.openTasks ?? [],
        liveApprovals: prev?.liveApprovals ?? null,
        liveDeliverables: prev?.liveDeliverables ?? null,
        presence: prev?.presence ?? [],
      };

      if (homeRes && (homeRes as { ok?: boolean }).ok) {
        const home = (homeRes as { home?: { sections?: ExecSection[]; metrics?: Record<string, number>; cosnerBrief?: string } }).home;
        next.sections = home?.sections ?? [];
        next.metrics = home?.metrics ?? {};
        next.cosnerBrief = String(home?.cosnerBrief ?? '');
        setSections(next.sections);
        setMetrics(next.metrics);
        setCosnerBrief(next.cosnerBrief);
      }
      if (histRes && (histRes as { ok?: boolean }).ok) {
        next.history = (histRes as { briefings?: DashboardCache['history'] }).briefings ?? [];
        setHistory(next.history);
      }
      const wf = wfRes as { ok?: boolean; desk?: PhoneDeskForReviews & { presence?: PresenceRow[] } } | null;
      const hitlOk = Array.isArray(hitlRes)
        || Array.isArray((hitlRes as { items?: unknown[] } | null)?.items)
        || Array.isArray((hitlRes as { pending?: unknown[] } | null)?.pending);
      const deskOk = wf?.ok === true;
      // Live HITL + Verify only — never fall back to stale metrics.pendingApprovals for warn.
      if (hitlOk || deskOk) {
        next.liveApprovals = countPendingPhoneApprovals({
          hitlRes,
          desk: wf?.desk ?? null,
          deskOk,
        });
        setLiveApprovals(next.liveApprovals);
      }
      if (Array.isArray(delivRes)) {
        const waiting = (delivRes as Array<{ status?: string }>).filter((d) => {
          const s = (d.status || '').toLowerCase();
          return s !== 'accepted' && s !== 'rejected';
        }).length;
        next.liveDeliverables = waiting;
        setLiveDeliverables(waiting);
      }
      const rawTasks = Array.isArray(tasksRes)
        ? tasksRes
        : Array.isArray((tasksRes as unknown as { tasks?: unknown[] } | null)?.tasks)
          ? (tasksRes as unknown as { tasks: unknown[] }).tasks
          : [];
      next.openTasks = rawTasks
        .map((item): TaskSummary | null => {
          if (!item || typeof item !== 'object') return null;
          const dto = item as Record<string, unknown>;
          const rec = (dto.record && typeof dto.record === 'object' ? dto.record : dto) as Record<string, unknown>;
          const id = String(dto.id ?? rec.id ?? '').trim();
          if (!id) return null;
          const title = typeof rec.title === 'string' && rec.title.trim()
            ? rec.title.trim()
            : (typeof dto.title === 'string' && dto.title.trim() ? dto.title.trim() : id);
          return {
            id,
            title,
            status: typeof rec.status === 'string' ? rec.status : (typeof dto.status === 'string' ? dto.status : 'inbox'),
            priority: typeof rec.priority === 'string' ? rec.priority : undefined,
            dueAt: typeof rec.dueAt === 'string' ? rec.dueAt : undefined,
          };
        })
        .filter((t): t is TaskSummary => {
          if (!t) return false;
          const st = (t.status || '').toLowerCase();
          return st !== 'done' && st !== 'completed' && st !== 'archived' && st !== 'canceled' && st !== 'cancelled';
        })
        .slice(0, 5);
      setOpenTasks(next.openTasks);

      if (wf?.ok && Array.isArray(wf.desk?.presence)) {
        next.presence = wf.desk.presence.slice(0, 6);
        setPresence(next.presence);
      }

      writePhoneCache(PHONE_CACHE_DASHBOARD, next);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Keep Approvals KPI on the live queue while Home stays mounted (Chat/Verify / reconnect).
  useEffect(() => {
    const refreshLiveApprovals = () => {
      void fetchPendingPhoneApprovalCount()
        .then((count) => setLiveApprovals(count))
        .catch(() => undefined);
    };
    window.addEventListener(PHONE_HOME_RECOVERED_EVENT, refreshLiveApprovals);
    window.addEventListener(PHONE_WORKFORCE_DESK_UPDATED_EVENT, refreshLiveApprovals);
    return () => {
      window.removeEventListener(PHONE_HOME_RECOVERED_EVENT, refreshLiveApprovals);
      window.removeEventListener(PHONE_WORKFORCE_DESK_UPDATED_EVENT, refreshLiveApprovals);
    };
  }, []);

  const handlePrepareBriefing = async () => {
    setBusyBriefing(true);
    try {
      const got = await window.mmg?.executiveCommand?.prepareBriefing?.({});
      if (!got?.ok) {
        flashStatus(String(got?.message ?? 'Could not prepare briefing.'), 'warning');
        return;
      }
      const next = (got as { briefing?: Briefing }).briefing ?? null;
      setBriefing(next);
      flashStatus(next?.emptyActivity ? 'No new activity in window.' : 'Briefing prepared.', 'success');
      await loadAll();
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Briefing failed.', 'warning');
    } finally {
      setBusyBriefing(false);
    }
  };

  const handleOpenBriefing = async (id: string) => {
    try {
      const got = await window.mmg?.executiveCommand?.getBriefing?.(id);
      if (got?.ok && (got as { briefing?: Briefing }).briefing) {
        setBriefing((got as { briefing: Briefing }).briefing);
      }
    } catch {
      flashStatus('Could not load briefing.', 'warning');
    }
  };

  const handleAck = async (fingerprint: string, state: 'acknowledged' | 'deferred' | 'resolved') => {
    try {
      const got = await window.mmg?.executiveCommand?.ack?.({ fingerprint, state });
      if (!got?.ok) {
        flashStatus(String(got?.message ?? 'Could not update item.'), 'warning');
        return;
      }
      flashStatus(state === 'deferred' ? 'Deferred.' : state === 'resolved' ? 'Resolved.' : 'Acknowledged.', 'success');
      await loadAll();
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Update failed.', 'warning');
    }
  };

  const handleFocusSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = focusQuery.trim() || 'What should I focus on today?';
    setBusyFocus(true);
    try {
      const got = await window.mmg?.executiveCommand?.searchFocus?.(q);
      if (!got?.ok) {
        flashStatus(String(got?.message ?? 'Search failed.'), 'warning');
        return;
      }
      setFocusAnswer(String((got as { answer?: string }).answer ?? 'No focus items matched.'));
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Focus search failed.', 'warning');
    } finally {
      setBusyFocus(false);
    }
  };

  const pendingApprovals = phoneDashboardApprovalsKpi(liveApprovals);
  const awaitingDeliverables = liveDeliverables ?? metrics.awaitingDeliverables ?? metrics.deliverablesPending ?? 0;
  const attentionOpen = metrics.attentionOpen ?? 0;
  const attentionCritical = metrics.attentionCritical ?? 0;
  const attentionInbox = sectionItems(sections, 'attention_inbox');
  const watchingItems = sectionItems(sections, 'watching');
  const homeSections = sections.filter((s) => s.id !== 'attention_inbox' && s.id !== 'watching');

  if (showAttentionInbox) {
    return (
      <div className="phone-screen" data-testid="phone-attention-inbox">
        <div className="phone-dash-hero">
          <div className="phone-dash-hero-top">
            <div className="phone-dash-title">
              <AlertTriangle size={18} className="phone-accent-icon" aria-hidden />
              <h2>Needs you</h2>
            </div>
            <button
              type="button"
              className="kf-icon-btn"
              title="Back to Home"
              aria-label="Back to Home"
              onClick={() => setShowAttentionInbox(false)}
            >
              <ChevronRight size={15} style={{ transform: 'rotate(180deg)' }} />
            </button>
          </div>
          <p className="phone-dash-brief">
            Same inbox as the Cosner brief — decisions and attention only. Watching is listed separately.
          </p>
        </div>

        <section className="phone-card">
          <div className="phone-card-head">
            <div className="phone-card-title">Attention inbox</div>
            <span className="kf-badge">{attentionInbox.length}</span>
          </div>
          {attentionInbox.length === 0 ? (
            <p className="phone-muted" data-testid="phone-attention-empty">Nothing needs you now.</p>
          ) : (
            <div className="phone-list">
              {attentionInbox.map((item) => {
                const critical = isCriticalAttentionCategory(item.urgency);
                const openRoute = mapDesktopRouteToPhone(item.actions?.[0]?.route ?? '/phone');
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="phone-tap-row phone-list-card"
                    onClick={() => navigate(openRoute)}
                  >
                    <span className="phone-tap-row-text">
                      <span className="phone-tap-row-title">{item.title}</span>
                      <span className="phone-tap-row-meta">
                        {attentionCategoryLabel(item.urgency)}
                        {critical ? ' · crit' : ''}
                        {item.summary ? ` · ${item.summary}` : ''}
                      </span>
                    </span>
                    <ChevronRight size={15} className="phone-muted" />
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {watchingItems.length > 0 ? (
          <section className="phone-card">
            <div className="phone-card-head">
              <div className="phone-card-title">Watching</div>
              <span className="kf-badge">{watchingItems.length}</span>
            </div>
            <div className="phone-list">
              {watchingItems.map((item) => {
                const openRoute = mapDesktopRouteToPhone(item.actions?.[0]?.route ?? '/phone');
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="phone-tap-row phone-list-card"
                    onClick={() => navigate(openRoute)}
                  >
                    <span className="phone-tap-row-text">
                      <span className="phone-tap-row-title">{item.title}</span>
                      <span className="phone-tap-row-meta">
                        {attentionCategoryLabel(item.urgency)}
                        {item.summary ? ` · ${item.summary}` : ''}
                      </span>
                    </span>
                    <ChevronRight size={15} className="phone-muted" />
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <div className="phone-screen" data-testid="phone-dashboard">
      {/* Greeting / Header bar */}
      <div className="phone-dash-hero">
        <div className="phone-dash-hero-top">
          <div className="phone-dash-title">
            <Sunrise size={18} className="phone-accent-icon" aria-hidden />
            <h2>Executive Command</h2>
          </div>
          <div className="phone-inline-actions">
            <button
              type="button"
              className="kf-icon-btn is-accent"
              title="Prepare executive briefing"
              aria-label="Prepare executive briefing"
              disabled={busyBriefing}
              onClick={() => void handlePrepareBriefing()}
            >
              <Sparkles size={15} />
            </button>
            <button
              type="button"
              className="kf-icon-btn"
              title="Refresh dashboard"
              aria-label="Refresh dashboard"
              disabled={loading}
              onClick={() => void loadAll()}
            >
              <RefreshCw size={15} className={loading ? 'spin' : undefined} />
            </button>
          </div>
        </div>
        {cosnerBrief ? <p className="phone-dash-brief">{formatExecutiveBrief(cosnerBrief)}</p> : null}
        {loading && hasCache ? <p className="phone-dash-refreshing" aria-live="polite">Updating…</p> : null}
      </div>

      {/* 2x2 KPI Grid — tappable shortcuts */}
      <div className={`phone-kpi-grid${loading && hasCache ? ' is-refreshing' : ''}`}>
        <button
          type="button"
          className={`phone-kpi-card${pendingApprovals > 0 ? ' is-warn' : ''}`}
          onClick={() => navigate('/phone/approvals')}
        >
          <div className="phone-kpi-head">
            <ShieldCheck size={15} />
            <span>Approvals</span>
          </div>
          <div className="phone-kpi-val">{pendingApprovals}</div>
        </button>

        <button
          type="button"
          className={`phone-kpi-card${awaitingDeliverables > 0 ? ' is-accent' : ''}`}
          onClick={() => navigate('/phone/deliverables')}
        >
          <div className="phone-kpi-head">
            <FileCheck2 size={15} />
            <span>Deliverables</span>
          </div>
          <div className="phone-kpi-val">{awaitingDeliverables}</div>
        </button>

        <button
          type="button"
          className="phone-kpi-card"
          onClick={() => navigate('/phone/tasks')}
        >
          <div className="phone-kpi-head">
            <CheckSquare size={15} />
            <span>Active Tasks</span>
          </div>
          <div className="phone-kpi-val">{openTasks.length}</div>
        </button>

        <button
          type="button"
          className={`phone-kpi-card${attentionCritical > 0 ? ' is-danger' : attentionOpen > 0 ? ' is-warn' : ''}`}
          title="Needs you — Human Attention inbox"
          aria-label={`Needs you: ${attentionOpen}${attentionCritical > 0 ? `, ${attentionCritical} critical` : ''}`}
          onClick={() => setShowAttentionInbox(true)}
        >
          <div className="phone-kpi-head">
            <AlertTriangle size={15} />
            <span>Needs you</span>
          </div>
          <div className="phone-kpi-val">
            {attentionOpen}
            {attentionCritical > 0 ? <small className="phone-kpi-sub"> ({attentionCritical} crit)</small> : null}
          </div>
        </button>
      </div>

      {/* Quick Jump Strip */}
      <div className="phone-quick-strip" role="navigation" aria-label="Quick jump">
        <button type="button" className="phone-quick-chip" onClick={() => navigate('/phone')}>
          <MessageSquare size={14} />
          <span>Chief</span>
        </button>
        <button type="button" className="phone-quick-chip" onClick={() => navigate('/phone/jarvis')}>
          <MessageCircle size={14} />
          <span>Jarvis</span>
        </button>
        <button type="button" className="phone-quick-chip" onClick={() => navigate('/phone/wiki')}>
          <BookOpen size={14} />
          <span>Wiki</span>
        </button>
        <button type="button" className="phone-quick-chip" onClick={() => navigate('/phone/projects')}>
          <FolderKanban size={14} />
          <span>Projects &amp; IPs</span>
        </button>
        <button type="button" className="phone-quick-chip" onClick={() => navigate('/phone/memory')}>
          <Brain size={14} />
          <span>Memory</span>
        </button>
        <button type="button" className="phone-quick-chip" onClick={() => navigate('/phone/news')}>
          <Newspaper size={14} />
          <span>News</span>
        </button>
        <button type="button" className="phone-quick-chip" onClick={() => navigate('/phone/search')}>
          <Search size={14} />
          <span>Search</span>
        </button>
      </div>

      {/* Ask Focus Search Card */}
      <form className="phone-card" onSubmit={(e) => void handleFocusSearch(e)}>
        <div className="phone-card-title">Ask Cosner · Focus</div>
        <div className="phone-search-row">
          <input
            className="phone-input"
            value={focusQuery}
            onChange={(e) => setFocusQuery(e.target.value)}
            placeholder="What should I focus on today?"
            aria-label="Ask focus question"
          />
          <button type="submit" className="btn primary phone-compact-btn" disabled={busyFocus}>
            {busyFocus ? '…' : 'Ask'}
          </button>
        </div>
        {focusAnswer ? <p className="phone-answer-box">{focusAnswer}</p> : null}
      </form>

      {/* Priority Attention Sections (exclude Needs you / Watching — opened from KPI) */}
      {homeSections.filter((s) => s.items.length > 0).map((section) => (
        <section key={section.id} className="phone-card">
          <div className="phone-card-head">
            <div className="phone-card-title">{section.title}</div>
            <span className="kf-badge">{section.items.length}</span>
          </div>
          <div className="phone-list">
            {section.items.map((item) => (
              <div key={item.id} className="phone-list-item">
                <div className="phone-item-head">
                  <strong className="phone-item-title">{item.title}</strong>
                  {item.changeKind ? <span className="kf-badge">{item.changeKind}</span> : null}
                </div>
                {item.summary ? <p className="phone-item-sub">{item.summary}</p> : null}
                {item.recommendation ? <p className="phone-item-rec">{item.recommendation}</p> : null}
                <div className="phone-item-actions">
                  {(item.actions ?? []).slice(0, 2).map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      className="btn small-btn"
                      onClick={() => navigate(mapDesktopRouteToPhone(act.route))}
                    >
                      {act.label}
                    </button>
                  ))}
                  <div className="phone-inline-actions" style={{ marginLeft: 'auto' }}>
                    <button
                      type="button"
                      className="kf-icon-btn is-ok"
                      title="Acknowledge"
                      aria-label="Acknowledge"
                      onClick={() => void handleAck(item.fingerprint, 'acknowledged')}
                    >
                      <Check size={14} />
                    </button>
                    <button
                      type="button"
                      className="kf-icon-btn is-warn"
                      title="Defer"
                      aria-label="Defer"
                      onClick={() => void handleAck(item.fingerprint, 'deferred')}
                    >
                      <Clock3 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      {/* Active Tasks Snapshot */}
      <section className="phone-card">
        <div className="phone-card-head">
          <div className="phone-card-title">Active Tasks</div>
          <button type="button" className="phone-link-btn" onClick={() => navigate('/phone/tasks')}>
            All tasks <ChevronRight size={14} />
          </button>
        </div>
        {openTasks.length === 0 ? (
          <p className="phone-muted">No open tasks right now.</p>
        ) : (
          <div className="phone-list">
            {openTasks.map((task) => (
              <button
                key={task.id}
                type="button"
                className="phone-tap-row"
                onClick={() => navigate('/phone/tasks')}
              >
                <span className={`phone-dot priority-${task.priority || 'medium'}`} aria-hidden />
                <span className="phone-tap-row-text">
                  <span className="phone-tap-row-title">{task.title}</span>
                  <span className="phone-tap-row-meta">{(task.status || 'inbox').replace(/_/g, ' ')}{task.dueAt ? ` · Due ${task.dueAt.slice(0, 10)}` : ''}</span>
                </span>
                <ChevronRight size={15} className="phone-muted" />
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Workforce Presence */}
      {presence.length > 0 ? (
        <section className="phone-card">
          <div className="phone-card-head">
            <div className="phone-card-title"><Users size={14} style={{ marginRight: 6, verticalAlign: -2 }} />Workforce</div>
            <button type="button" className="phone-link-btn" onClick={() => navigate('/phone')}>
              Open chat <ChevronRight size={14} />
            </button>
          </div>
          <div className="phone-pill-wrap">
            {presence.map((row) => (
              <button
                key={row.employeeId}
                type="button"
                className="phone-presence-pill"
                onClick={() => navigate(`/phone?employee=${encodeURIComponent(row.employeeId)}`)}
              >
                <span className={`phone-status-dot status-${row.presence || 'idle'}`} aria-hidden />
                <span>{row.title || row.name || row.employeeId}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Latest Briefing + History */}
      <section className="phone-card">
        <div className="phone-card-head">
          <div className="phone-card-title">Executive Briefings</div>
          <button
            type="button"
            className="btn small-btn"
            disabled={busyBriefing}
            onClick={() => void handlePrepareBriefing()}
          >
            {busyBriefing ? 'Preparing…' : 'Prepare'}
          </button>
        </div>
        {briefing ? (
          <div className="phone-briefing-body">
            <div className="phone-item-title">{briefing.headline}</div>
            <div className="phone-muted" style={{ fontSize: 11, marginBottom: 6 }}>
              {briefing.generatedAt.slice(0, 16).replace('T', ' ')}
            </div>
            <p className="phone-item-sub" style={{ whiteSpace: 'pre-wrap' }}>{briefing.narrative}</p>
          </div>
        ) : (
          <p className="phone-muted">Tap Prepare to capture a briefing for the current window.</p>
        )}
        {history.length > 0 ? (
          <div className="phone-list" style={{ marginTop: 10 }}>
            {history.slice(0, 5).map((item) => (
              <button
                key={item.id}
                type="button"
                className="phone-tap-row"
                onClick={() => void handleOpenBriefing(item.id)}
              >
                <span className="phone-tap-row-text">
                  <span className="phone-tap-row-title">{item.headline}</span>
                  <span className="phone-tap-row-meta">{item.generatedAt.slice(0, 16).replace('T', ' ')} · {item.itemCount} items</span>
                </span>
                <ChevronRight size={15} className="phone-muted" />
              </button>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
