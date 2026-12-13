import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AttentionItem } from '@mmg/domain/workforce';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FolderKanban,
  Gauge,
  HardDrive,
  Layers,
  Megaphone,
  Radar,
  ShieldAlert,
  Sparkles,
  Building2,
  PlayCircle,
  Link2,
  Contact,
} from 'lucide-react';
import type {
  JobRecordDto,
  MetricAnalyticsDto,
  RecommendationDto,
  TaskAnalyticsDto,
  TaskRecordDto,
} from '../../../shared/contracts';
import { asArray, hasMmg, subscribeDataChanged } from '../../mmg/api';
import { PageTitle } from '../../components/PageTitle';
import { formatLabel } from '../../lib/formatLabel';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import { useDashboardWidgets, useLibraryProfile } from '../../state/libraryProfile';

const CLOSED = new Set(['completed', 'cancelled', 'archived', 'rejected']);
const ACTIVE = new Set(['in_progress']);
const BLOCKED = new Set(['blocked']);
const REVIEW = new Set(['founder_review']);

/** Board columns — keep aligned with BoardsPage. */
const BOARD_COLUMNS = [
  'inbox',
  'backlog',
  'planned',
  'in_progress',
  'blocked',
  'founder_review',
  'approved',
  'scheduled',
  'completed',
] as const;

type DistRow = { key: string; label: string; count: number; tone?: 'danger' | 'warning' | 'ok' };

/** Where a configured widget sits. `null` means the library hides it. */
type WidgetSlot = { id: string; order: number; title?: string };

function distFromMap(map: Map<string, number>, order?: string[]): DistRow[] {
  const keys = order ?? [...map.keys()].sort((a, b) => (map.get(b)! - map.get(a)!) || a.localeCompare(b));
  return keys
    .filter((k) => (map.get(k) ?? 0) > 0 || order?.includes(k))
    .map((k) => ({ key: k, label: formatLabel(k), count: map.get(k) ?? 0 }));
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

export function DashboardPage() {
  const status = useAppStore((s) => s.status);
  const ips = useAppStore((s) => s.ips);
  const assets = useAppStore((s) => s.assets);
  const projects = useAppStore((s) => s.projects);
  const tasks = useAppStore((s) => s.tasks);
  const campaigns = useAppStore((s) => s.campaigns);
  const publications = useAppStore((s) => s.publications);
  const promotions = useAppStore((s) => s.promotions);
  const coverage = useAppStore((s) => s.coverage);
  const findings = useAppStore((s) => s.findings);

  const [attention, setAttention] = useState<RecommendationDto[]>([]);
  const [attentionItems, setAttentionItems] = useState<AttentionItem[] | null>(null);
  const [taskAnalytics, setTaskAnalytics] = useState<TaskAnalyticsDto | null>(null);
  const [metrics, setMetrics] = useState<MetricAnalyticsDto[]>([]);
  const [boardTasks, setBoardTasks] = useState<TaskRecordDto[]>([]);
  const [jobPulse, setJobPulse] = useState({
    requests: 0,
    providers: 0,
    engagements: 0,
    proposals: 0,
    submissions: 0,
    payments: 0,
  });
  const navigate = useNavigate();
  const profileDto = useLibraryProfile((s) => s.dto);
  const configured = useDashboardWidgets();
  const slot = (id: string): WidgetSlot | null => {
    const index = configured.findIndex((item) => item.id === id);
    return index < 0 ? null : { id, order: index, title: configured[index]!.title };
  };
  const [records, setRecords] = useState({ organisations: 0, people: 0, decisions: 0 });
  const [scenarioCount, setScenarioCount] = useState(0);
  const wantsRecords = configured.some((item) => item.id === 'records');
  const wantsScenarios = configured.some((item) => item.id === 'scenarios');
  useEffect(() => {
    if (!hasMmg()) return;
    let stop = false;
    const load = async () => {
      if (wantsRecords) {
        const [orgs, people, decisions] = await Promise.all(
          ['organisation', 'contact', 'decision'].map((entityType) => window.mmg.entities.query({ entityType }).catch(() => [])),
        );
        if (!stop) setRecords({ organisations: orgs!.length, people: people!.length, decisions: decisions!.length });
      }
      if (wantsScenarios && window.mmg.demo) {
        const result = await window.mmg.demo.scenarios().catch(() => null);
        if (!stop) setScenarioCount(result?.ok ? result.scenarios.length : 0);
      }
    };
    void load();
    const off = subscribeDataChanged(() => void load());
    return () => {
      stop = true;
      off();
    };
  }, [wantsRecords, wantsScenarios, status?.libraryId]);

  const reloadExtras = async () => {
    if (!hasMmg()) {
      setAttention([]);
      setAttentionItems(null);
      setTaskAnalytics(null);
      setMetrics([]);
      setBoardTasks([]);
      setJobPulse({
        requests: 0,
        providers: 0,
        engagements: 0,
        proposals: 0,
        submissions: 0,
        payments: 0,
      });
      return;
    }
    try {
      const [recs, attentionList, analytics, metricRows, fullTasks, req, prov, eng, prop, sub, pay] =
        await Promise.all([
          window.mmg.intelligence.recommendations(),
          window.mmg.workforce.attentionList().catch(() => ({ ok: false })) as Promise<{ ok: boolean; items?: AttentionItem[] }>,
          window.mmg.tasks.analytics().catch(() => null),
          window.mmg.metrics.analytics().catch(() => []),
          window.mmg.tasks.list().catch(() => []),
          window.mmg.jobs.list('job_request').catch(() => []),
          window.mmg.jobs.list('provider').catch(() => []),
          window.mmg.jobs.list('engagement').catch(() => []),
          window.mmg.jobs.list('job_proposal').catch(() => []),
          window.mmg.jobs.list('submission').catch(() => []),
          window.mmg.jobs.list('payment').catch(() => []),
        ]);
      const items = Array.isArray(recs?.items) ? recs.items : [];
      setAttention(items.filter((r) => r.category !== 'coverage').slice(0, 8));
      setAttentionItems(attentionList.ok ? (attentionList.items ?? []).filter((item) => item.state === 'open' || item.state === 'acknowledged').slice(0, 6) : null);
      setTaskAnalytics(analytics);
      setMetrics(Array.isArray(metricRows) ? metricRows.slice(0, 6) : []);
      setBoardTasks(asArray<TaskRecordDto>(fullTasks));
      setJobPulse({
        requests: asArray<JobRecordDto>(req).length,
        providers: asArray<JobRecordDto>(prov).length,
        engagements: asArray<JobRecordDto>(eng).length,
        proposals: asArray<JobRecordDto>(prop).length,
        submissions: asArray<JobRecordDto>(sub).length,
        payments: asArray<JobRecordDto>(pay).length,
      });
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    void reloadExtras();
    return subscribeDataChanged(() => void reloadExtras());
  }, []);

  const now = Date.now();
  const week = now + 7 * 24 * 60 * 60 * 1000;
  const monthEnd = new Date();
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
  monthEnd.setUTCHours(23, 59, 59, 999);
  const monthEndMs = monthEnd.getTime();

  const portfolio = useMemo(() => {
    const activeIps = ips.filter((i) => i.status !== 'archived');
    const activeAssets = assets.filter((a) => a.status !== 'archived');
    const typeMap = new Map<string, number>();
    for (const a of activeAssets) {
      const t = a.assetType ?? 'other';
      typeMap.set(t, (typeMap.get(t) ?? 0) + 1);
    }
    return {
      ips: activeIps.length,
      assets: activeAssets.length,
      projects: projects.length,
      campaigns: campaigns.length,
      types: distFromMap(typeMap).slice(0, 6),
    };
  }, [ips, assets, projects, campaigns]);

  const work = useMemo(() => {
    const overdue = tasks.filter((t) => {
      if (CLOSED.has(t.status ?? '') || !t.dueAt) return false;
      return Date.parse(t.dueAt) < now;
    });
    const dueSoon = tasks.filter((t) => {
      if (CLOSED.has(t.status ?? '') || !t.dueAt) return false;
      const d = Date.parse(t.dueAt);
      return d >= now && d <= week;
    });
    let pending = 0;
    let inProgress = 0;
    let blocked = 0;
    let review = 0;
    let closed = 0;
    for (const t of tasks) {
      const s = t.status ?? '';
      if (CLOSED.has(s)) closed += 1;
      else if (REVIEW.has(s)) review += 1;
      else if (BLOCKED.has(s)) blocked += 1;
      else if (ACTIVE.has(s)) inProgress += 1;
      else pending += 1;
    }
    const buckets: DistRow[] = [
      { key: 'pending', label: 'Pending', count: pending },
      { key: 'in_progress', label: 'In progress', count: inProgress, tone: 'ok' },
      { key: 'blocked', label: 'Blocked', count: blocked, tone: 'danger' },
      { key: 'review', label: 'In review', count: review, tone: 'warning' },
      { key: 'closed', label: 'Closed', count: closed },
    ];
    return {
      total: tasks.length,
      open: tasks.length - closed,
      overdue: overdue.length,
      dueSoon: dueSoon.length,
      buckets,
      throughput: taskAnalytics?.flow.throughput ?? null,
      cycleDays: taskAnalytics?.flow.avgCycleTimeDays ?? null,
      conflicts: taskAnalytics?.conflicts.length ?? 0,
    };
  }, [tasks, taskAnalytics, now, week]);

  const boardPulse = useMemo(() => {
    const colMap = new Map<string, number>();
    for (const col of BOARD_COLUMNS) colMap.set(col, 0);
    let wip = 0;
    for (const t of boardTasks) {
      const status = str(t.record.status) || 'inbox';
      const col = (BOARD_COLUMNS as readonly string[]).includes(status) ? status : 'inbox';
      colMap.set(col, (colMap.get(col) ?? 0) + 1);
      if (status === 'in_progress' || status === 'founder_review' || status === 'blocked') wip += 1;
    }
    const activeCols = BOARD_COLUMNS.filter((c) => (colMap.get(c) ?? 0) > 0);
    return {
      total: boardTasks.length,
      wip,
      blocked: colMap.get('blocked') ?? 0,
      review: colMap.get('founder_review') ?? 0,
      columns: distFromMap(colMap, [...activeCols]),
    };
  }, [boardTasks]);

  const calendarPulse = useMemo(() => {
    const source = boardTasks.length > 0 ? boardTasks : [];
    let overdue = 0;
    let dueThisMonth = 0;
    let unscheduled = 0;
    for (const t of source) {
      if (CLOSED.has(str(t.record.status))) continue;
      const due = str(t.record.dueAt);
      if (!due) {
        unscheduled += 1;
        continue;
      }
      const d = Date.parse(due);
      if (!Number.isFinite(d)) {
        unscheduled += 1;
        continue;
      }
      if (d < now) overdue += 1;
      else if (d <= monthEndMs) dueThisMonth += 1;
    }
    return {
      overdue,
      dueThisMonth,
      unscheduled,
      conflicts: taskAnalytics?.conflicts.length ?? 0,
    };
  }, [boardTasks, taskAnalytics, now, monthEndMs]);

  const coveragePulse = useMemo(() => {
    const open = coverage.filter((c) =>
      c.state === 'missing' || c.state === 'planned' || c.state === 'unassessed',
    );
    const byKind = new Map<string, number>();
    for (const c of open) byKind.set(c.kind, (byKind.get(c.kind) ?? 0) + 1);
    const satisfied = coverage.filter((c) => c.state === 'satisfied').length;
    return {
      open: open.length,
      missing: coverage.filter((c) => c.state === 'missing').length,
      satisfied,
      byKind: distFromMap(byKind, ['publication', 'promotion', 'media']),
    };
  }, [coverage]);

  const campaignsPulse = useMemo(() => {
    const campMap = new Map<string, number>();
    for (const c of campaigns) campMap.set(c.status ?? 'unknown', (campMap.get(c.status ?? 'unknown') ?? 0) + 1);
    const pubPublished = publications.filter((p) => p.status === 'published').length;
    const promoPublished = promotions.filter((p) => p.status === 'published').length;
    return {
      campaigns: campaigns.length,
      campaignDist: distFromMap(campMap),
      publications: publications.length,
      pubPublished,
      promotions: promotions.length,
      promoPublished,
    };
  }, [campaigns, publications, promotions]);

  const operationsPulse = useMemo(() => {
    const healthMap = new Map<string, number>();
    for (const p of projects) {
      const h = p.health ?? p.status ?? 'unknown';
      healthMap.set(h, (healthMap.get(h) ?? 0) + 1);
    }
    const atRisk = projects.filter((p) => p.health === 'at_risk' || p.health === 'blocked').length;
    return { total: projects.length, atRisk, health: distFromMap(healthMap) };
  }, [projects]);

  const validationPulse = useMemo(() => {
    const bySev = new Map<string, number>();
    for (const f of findings) bySev.set(f.severity, (bySev.get(f.severity) ?? 0) + 1);
    const critical = (bySev.get('critical') ?? 0) + (bySev.get('error') ?? 0);
    return {
      total: findings.length,
      critical,
      rows: distFromMap(bySev, ['critical', 'error', 'warning', 'information', 'info']),
    };
  }, [findings]);

  const jobsTotal =
    jobPulse.requests +
    jobPulse.providers +
    jobPulse.engagements +
    jobPulse.proposals +
    jobPulse.submissions +
    jobPulse.payments;

  const act = async (rec: RecommendationDto) => {
    if (rec.action.type === 'create_task' && rec.action.taskDraft) {
      const draft = rec.action.taskDraft;
      const res = await window.mmg.intelligence.createTask(draft);
      flashStatus(res.ok ? `Created task: ${draft.title}` : res.message ?? 'Create failed');
      await reloadExtras();
      return;
    }
    if ((rec.action.type === 'open_entity' || rec.action.type === 'review') && rec.action.entityId) {
      const id = rec.action.entityId;
      if (id.includes('-ASSET-')) navigate(`/assets/${id}`);
      else if (id.includes('-TASK-')) navigate('/tasks');
      else navigate('/projects');
    }
  };

  return (
    <div className="dash">
      <div className="dash-header">
        <PageTitle
          hint="Portfolio pulse across each major workspace. Deep lists live on each section’s own tab."
          style={{ marginBottom: 0 }}
        >
          Executive Dashboard
        </PageTitle>
        <div className="dash-header-meta">
          {status?.libraryId ? (
            <span className="topbar-meta">{status.placeLabel || (status.location === 'remote' ? 'Home server' : 'This computer')}</span>
          ) : null}
          <span className="badge info">{status?.entityCount ?? 0} entities</span>
        </div>
      </div>

      <div className="dash-grid">
        <Widget slot={slot('identity')} title={profileDto?.profile.identity.organisationName ?? 'About this organisation'} icon={<Building2 size={15} />} className="dash-span-2">
          {profileDto?.assets.banner ? <img className="dash-identity-banner" src={profileDto.assets.banner} alt="" /> : null}
          {profileDto?.profile.identity.tagline ? <p className="dash-identity-tagline">{profileDto.profile.identity.tagline}</p> : null}
          {profileDto?.profile.identity.mission ? <p>{profileDto.profile.identity.mission}</p> : null}
          {profileDto?.profile.identity.description ? <p className="topbar-meta">{profileDto.profile.identity.description}</p> : null}
          {profileDto?.profile.identity.industry ? <span className="badge info">{profileDto.profile.identity.industry}</span> : null}
          {profileDto?.demo ? (
            <p className="topbar-meta">Fictional demo organisation. Its people, records and history are invented.</p>
          ) : null}
        </Widget>

        <Widget slot={slot('scenarios')} title="Demo scenarios" icon={<PlayCircle size={15} />} to="/scenarios">
          <StatStrip items={[{ label: 'Scenarios', value: scenarioCount }]} />
          <p className="topbar-meta">Guided and scripted walkthroughs. Scripted runs use the offline mock provider.</p>
        </Widget>

        <Widget slot={slot('shortcuts')} title="Shortcuts" icon={<Link2 size={15} />}>
          {(profileDto?.profile.navigation.shortcuts ?? []).length === 0 ? (
            <p className="dash-empty">Add shortcuts in Settings › Library identity.</p>
          ) : (
            <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 0 }}>
              {profileDto!.profile.navigation.shortcuts!.map((item) => (
                <Link key={`${item.route}-${item.label}`} className="btn" to={item.route}>
                  {item.label}
                </Link>
              ))}
            </div>
          )}
        </Widget>

        <Widget slot={slot('records')} title="Records" icon={<Contact size={15} />} to="/search">
          <StatStrip
            items={[
              { label: 'Organisations', value: records.organisations },
              { label: 'Contacts', value: records.people },
              { label: 'Decisions', value: records.decisions },
            ]}
          />
        </Widget>

        <Widget
          slot={slot('library')}
          title="Library"
          icon={<Layers size={15} />}
          to="/ip"
          footer={`${portfolio.ips} IP · ${portfolio.assets} assets`}
        >
          <StatStrip
            items={[
              { label: 'IP', value: portfolio.ips },
              { label: 'Assets', value: portfolio.assets },
              { label: 'Projects', value: portfolio.projects },
              { label: 'Campaigns', value: portfolio.campaigns },
            ]}
          />
          <DistList title="Asset mix" rows={portfolio.types} total={portfolio.assets} />
        </Widget>

        <Widget
          slot={slot('tasks')}
          title="Tasks"
          icon={<ClipboardList size={15} />}
          to="/tasks"
          footer={
            work.throughput != null
              ? `30d throughput ${work.throughput} · cycle ${work.cycleDays?.toFixed(1) ?? '—'}d`
              : undefined
          }
        >
          <StatStrip
            items={[
              { label: 'Open', value: work.open },
              { label: 'Overdue', value: work.overdue, tone: work.overdue ? 'danger' : undefined },
              { label: 'Due 7d', value: work.dueSoon, tone: work.dueSoon ? 'warning' : undefined },
              { label: 'Conflicts', value: work.conflicts, tone: work.conflicts ? 'danger' : undefined },
            ]}
          />
          <DistList title="Flow" rows={work.buckets} total={work.total} />
        </Widget>

        <Widget
          slot={slot('board')}
          title="Board"
          icon={<Briefcase size={15} />}
          to="/boards"
          footer={`${boardPulse.wip} in active columns`}
        >
          <StatStrip
            items={[
              { label: 'Cards', value: boardPulse.total },
              { label: 'WIP', value: boardPulse.wip, tone: boardPulse.wip ? 'ok' : undefined },
              { label: 'Blocked', value: boardPulse.blocked, tone: boardPulse.blocked ? 'danger' : undefined },
              { label: 'Review', value: boardPulse.review, tone: boardPulse.review ? 'warning' : undefined },
            ]}
          />
          <DistList title="Columns" rows={boardPulse.columns} total={boardPulse.total} />
        </Widget>

        <Widget
          slot={slot('calendar')}
          title="Calendar"
          icon={<CalendarClock size={15} />}
          to="/calendar"
          footer={
            calendarPulse.conflicts
              ? `${calendarPulse.conflicts} scheduling conflict(s)`
              : 'Schedule pulse'
          }
        >
          <StatStrip
            items={[
              {
                label: 'Overdue',
                value: calendarPulse.overdue,
                tone: calendarPulse.overdue ? 'danger' : undefined,
              },
              {
                label: 'This month',
                value: calendarPulse.dueThisMonth,
                tone: calendarPulse.dueThisMonth ? 'warning' : undefined,
              },
              { label: 'Unscheduled', value: calendarPulse.unscheduled },
              {
                label: 'Conflicts',
                value: calendarPulse.conflicts,
                tone: calendarPulse.conflicts ? 'danger' : undefined,
              },
            ]}
          />
        </Widget>

        <Widget
          slot={slot('coverage')}
          title="Coverage"
          icon={<Radar size={15} />}
          to="/coverage"
          footer={`${coveragePulse.satisfied} satisfied`}
        >
          <StatStrip
            items={[
              { label: 'Open gaps', value: coveragePulse.open, tone: coveragePulse.open ? 'warning' : undefined },
              { label: 'Missing', value: coveragePulse.missing, tone: coveragePulse.missing ? 'danger' : undefined },
              { label: 'Satisfied', value: coveragePulse.satisfied, tone: 'ok' },
            ]}
          />
          <DistList title="Open by kind" rows={coveragePulse.byKind} total={coveragePulse.open} />
        </Widget>

        <Widget
          slot={slot('projects')}
          title="Projects"
          icon={<FolderKanban size={15} />}
          to="/projects"
          footer={operationsPulse.atRisk ? `${operationsPulse.atRisk} at risk` : 'All clear'}
        >
          <StatStrip
            items={[
              { label: 'Projects', value: operationsPulse.total },
              {
                label: 'At risk',
                value: operationsPulse.atRisk,
                tone: operationsPulse.atRisk ? 'danger' : undefined,
              },
            ]}
          />
          <DistList title="Health" rows={operationsPulse.health} total={operationsPulse.total} />
        </Widget>

        <Widget
          slot={slot('campaigns')}
          title="Campaigns"
          icon={<Megaphone size={15} />}
          to="/campaigns"
          footer={`${campaignsPulse.pubPublished}/${campaignsPulse.publications} pubs · ${campaignsPulse.promoPublished}/${campaignsPulse.promotions} promos`}
        >
          <StatStrip
            items={[
              { label: 'Campaigns', value: campaignsPulse.campaigns },
              { label: 'Pubs live', value: campaignsPulse.pubPublished },
              { label: 'Promos live', value: campaignsPulse.promoPublished },
            ]}
          />
          <DistList title="Campaign status" rows={campaignsPulse.campaignDist} total={campaignsPulse.campaigns} />
        </Widget>

        <Widget
          slot={slot('jobs')}
          title="Jobs"
          icon={<HardDrive size={15} />}
          to="/jobs"
          footer={jobsTotal ? `${jobsTotal} records` : 'No job records yet'}
        >
          <StatStrip
            items={[
              { label: 'Requests', value: jobPulse.requests },
              { label: 'Providers', value: jobPulse.providers },
              { label: 'Engagements', value: jobPulse.engagements },
              { label: 'Proposals', value: jobPulse.proposals },
            ]}
          />
          <DistList
            title="Pipeline"
            rows={[
              { key: 'submissions', label: 'Submissions', count: jobPulse.submissions },
              { key: 'payments', label: 'Payments', count: jobPulse.payments },
            ]}
            total={jobPulse.submissions + jobPulse.payments}
          />
        </Widget>

        <Widget
          slot={slot('validation')}
          title="Validation"
          icon={<ShieldAlert size={15} />}
          to="/settings/validation"
          footer={
            validationPulse.critical
              ? `${validationPulse.critical} critical/error`
              : 'No critical findings'
          }
        >
          <StatStrip
            items={[
              { label: 'Findings', value: validationPulse.total },
              {
                label: 'Critical',
                value: validationPulse.critical,
                tone: validationPulse.critical ? 'danger' : undefined,
              },
            ]}
          />
          <DistList title="By severity" rows={validationPulse.rows} total={validationPulse.total} />
        </Widget>

        <Widget slot={slot('metrics')} title="Metrics" icon={<Gauge size={15} />} to="/metrics">
          {metrics.length === 0 ? (
            <p className="dash-empty">No metric observations yet.</p>
          ) : (
            <ul className="dash-metric-list">
              {metrics.map((m) => (
                <li key={m.metricId}>
                  <span className="dash-metric-title">{m.title ?? m.key ?? m.metricId}</span>
                  <span className="dash-metric-value">
                    {m.latest == null ? '—' : m.latest}
                    {m.unit ? <span className="topbar-meta"> {m.unit}</span> : null}
                  </span>
                  <span
                    className={`dash-metric-delta${m.delta != null && m.delta < 0 ? ' is-down' : m.delta != null && m.delta > 0 ? ' is-up' : ''}`}
                  >
                    {m.deltaPct == null ? '—' : `${m.deltaPct > 0 ? '+' : ''}${m.deltaPct.toFixed(1)}%`}
                  </span>
                  {m.meetsTarget == null ? null : m.meetsTarget ? (
                    <CheckCircle2 size={14} className="dash-ok" aria-label="On target" />
                  ) : (
                    <AlertTriangle size={14} className="dash-warn" aria-label="Off target" />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Widget>

        <Widget
          slot={slot('attention')}
          title="Needs attention"
          icon={<Sparkles size={15} />}
          to={attentionItems ? '/workforce?attention=1' : '/tasks'}
          className="dash-span-2"
          footer={attentionItems ? 'Ranked by consequence, not frequency. Open Workforce › Work to act.' : 'Ops signals — not coverage gaps'}
        >
          {attentionItems ? (
            attentionItems.length === 0 ? (
              <p className="dash-empty" data-testid="dash-attention-empty">Nothing needs attention.</p>
            ) : (
              <ul className="dash-attention" data-testid="dash-attention">
                {attentionItems.map((item) => (
                  <li key={item.id}>
                    <span className={`badge ${priorityBadge(item.priority)}`}>{formatLabel(item.priority)}</span>
                    <span className="dash-attention-body">
                      <strong>{item.title}</strong>
                      <span className="topbar-meta">{item.scoreReasons.slice(0, 2).join(' · ')}</span>
                    </span>
                    <button type="button" className="btn" onClick={() => navigate(`/workforce?attention=${encodeURIComponent(item.id)}`)}>
                      Review
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : attention.length === 0 ? (
            <p className="dash-empty">Nothing operational needs attention.</p>
          ) : (
            <ul className="dash-attention">
              {attention.map((r) => (
                <li key={r.id}>
                  <span className={`badge ${sevBadge(r.severity)}`}>{formatLabel(r.severity)}</span>
                  <span className="dash-attention-body">
                    <strong>{r.title}</strong>
                    <span className="topbar-meta">{r.reason}</span>
                  </span>
                  {r.action.type === 'none' ? null : (
                    <button type="button" className="btn" onClick={() => void act(r)}>
                      {r.action.label}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Widget>
      </div>
    </div>
  );
}

function priorityBadge(priority: AttentionItem['priority']): string {
  if (priority === 'critical') return 'danger';
  if (priority === 'high') return 'warning';
  return 'info';
}

function sevBadge(s: RecommendationDto['severity']): string {
  if (s === 'critical' || s === 'urgent') return 'danger';
  if (s === 'attention') return 'warning';
  return 'info';
}

function Widget({
  title,
  icon,
  to,
  footer,
  children,
  className = '',
  slot,
}: {
  title: string;
  icon: ReactNode;
  to?: string;
  footer?: string;
  children: ReactNode;
  className?: string;
  slot?: WidgetSlot | null;
}) {
  if (slot === null) return null;
  return (
    <section className={`dash-widget ${className}`.trim()} style={slot ? { order: slot.order } : undefined} data-widget={slot?.id}>
      <header className="dash-widget-head">
        <span className="dash-widget-icon" aria-hidden>
          {icon}
        </span>
        <h3>{slot?.title ?? title}</h3>
        {to ? (
          <Link
            to={to}
            className="btn icon dash-widget-open"
            title={`Open ${title}`}
            aria-label={`Open ${title}`}
          >
            <ArrowUpRight size={14} />
          </Link>
        ) : null}
      </header>
      <div className="dash-widget-body">{children}</div>
      {footer ? <footer className="dash-widget-foot">{footer}</footer> : null}
    </section>
  );
}

function StatStrip({
  items,
}: {
  items: Array<{ label: string; value: number; tone?: 'danger' | 'warning' | 'ok' }>;
}) {
  return (
    <div className="dash-stat-strip">
      {items.map((it) => (
        <div key={it.label} className="dash-stat">
          <span className="dash-stat-label">{it.label}</span>
          <span
            className={`dash-stat-value${it.tone === 'danger' && it.value > 0 ? ' is-danger' : ''}${it.tone === 'warning' && it.value > 0 ? ' is-warning' : ''}${it.tone === 'ok' ? ' is-ok' : ''}`}
          >
            {it.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function DistList({ title, rows, total }: { title: string; rows: DistRow[]; total: number }) {
  if (rows.length === 0 || total === 0) {
    return <p className="dash-empty">No data yet.</p>;
  }
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <div className="dash-dist">
      <div className="dash-dist-title">{title}</div>
      <ul>
        {rows.map((r) => (
          <li key={r.key}>
            <span className="dash-dist-label">{r.label}</span>
            <span className="dash-dist-track" aria-hidden>
              <span
                className={`dash-dist-fill${r.tone === 'danger' ? ' is-danger' : ''}${r.tone === 'warning' ? ' is-warning' : ''}${r.tone === 'ok' ? ' is-ok' : ''}`}
                style={{ width: `${Math.max(6, (r.count / max) * 100)}%` }}
              />
            </span>
            <span className="dash-dist-count">{r.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
