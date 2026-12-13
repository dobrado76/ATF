import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { usePersistedTab } from '../../hooks/useModuleMemory';
import type { EntityDetail, EntitySummary } from '../../../shared/contracts';
import { EntityEditor } from '../../components/EntityEditor';
import { PageTitle } from '../../components/PageTitle';
import { SortableTh } from '../../components/SortableTh';
import { formatLabel } from '../../lib/formatLabel';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import { campaignDetailPath } from '../campaigns/marketingRoutes';

type Tab = 'portfolio' | 'board' | 'review' | 'timeline';

type PortfolioSortColumn = 'title' | 'status' | 'priority' | 'health' | 'phase' | 'nextAction' | 'ip';

const PROJECT_STATUSES = ['planned', 'active', 'blocked', 'paused', 'completed', 'archived'] as const;
const PROJECT_PRIORITIES = ['critical', 'high', 'medium', 'low', 'someday'] as const;
const PROJECT_HEALTH = ['on_track', 'attention', 'at_risk', 'blocked', 'paused', 'completed'] as const;

const PRIORITY_ORDER: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  someday: 4,
};

const PROJECT_TABS = ['portfolio', 'board', 'review', 'timeline'] as const;

export function ProjectsPage() {
  const navigate = useNavigate();
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const projects = useAppStore((s) => s.projects);
  const campaigns = useAppStore((s) => s.campaigns);
  const tasks = useAppStore((s) => s.tasks);
  const ips = useAppStore((s) => s.ips);
  const pubs = useAppStore((s) => s.publications);
  const promos = useAppStore((s) => s.promotions);
  const refresh = useAppStore((s) => s.refresh);
  const [tab, setPersistedTab] = usePersistedTab<Tab>(
    'projects',
    'tab',
    PROJECT_TABS,
    'portfolio',
    { queryValue: searchParams.get('tab') },
  );
  const setTab = (next: Tab) => {
    setPersistedTab(next);
    if (searchParams.has('tab')) {
      const updated = new URLSearchParams(searchParams);
      updated.delete('tab');
      setSearchParams(updated, { replace: true });
    }
  };
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detail, setDetail] = useState<EntityDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [createIpId, setCreateIpId] = useState('');

  const openEdit = async (id: string) => {
    setEditingId(id);
    setDetail(await window.mmg.entities.get(id));
    if (projects.some((project) => project.id === id)) {
      navigate(`/projects/${encodeURIComponent(id)}`);
    }
  };

  const closeEdit = () => {
    setEditingId(null);
    setDetail(null);
    if (projectId) navigate('/projects');
  };

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    void window.mmg.entities.get(projectId).then((next) => {
      if (cancelled) return;
      setEditingId(projectId);
      setDetail(next);
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const createProject = async () => {
    setBusy(true);
    const ip = ips.find((row) => row.id === createIpId) ?? ips[0];
    if (!ip) {
      setBusy(false);
      flashStatus('No IP collection available.');
      return;
    }
    const ipSlug = ip.path.split('/')[1];
    const result = await window.mmg.entities.create({
      entityType: 'project',
      ipSlug,
      record: {
        title: 'New project',
        status: 'planned',
        priority: 'medium',
        health: 'on_track',
        ipId: ip.id,
      },
    });
    setBusy(false);
    if (!result.ok) {
      flashStatus(result.message);
      return;
    }
    await refresh();
    setEditingId(result.detail.summary.id);
    setDetail(result.detail);
    flashStatus(`Created project: ${result.detail.summary.id}`);
  };

  const reviewTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.status === 'founder_review' ||
          t.status === 'approved' ||
          t.priority === 'critical',
      ),
    [tasks],
  );

  const timeline = useMemo(() => {
    const rows: Array<{ when: string; label: string; kind: string; href?: string }> = [];
    for (const t of tasks) {
      if (t.dueAt) {
        rows.push({
          when: t.dueAt,
          label: t.title ?? t.id,
          kind: 'task due',
          href: undefined,
        });
      }
    }
    for (const p of pubs) {
      if (p.publishedAt) {
        rows.push({
          when: p.publishedAt,
          label: p.title ?? p.id,
          kind: 'publication',
          href: p.assetId ? `/assets/${p.assetId}` : undefined,
        });
      }
    }
    for (const campaign of campaigns) {
      if (campaign.startsAt) {
        rows.push({
          when: campaign.startsAt,
          label: campaign.title ?? campaign.id,
          kind: 'campaign start',
          href: campaignDetailPath(campaign.id),
        });
      }
      if (campaign.endsAt) {
        rows.push({
          when: campaign.endsAt,
          label: campaign.title ?? campaign.id,
          kind: 'campaign end',
          href: campaignDetailPath(campaign.id),
        });
      }
    }
    for (const p of promos) {
      if (p.scheduledAt) {
        rows.push({
          when: p.scheduledAt,
          label: p.title ?? p.id,
          kind: 'promotion scheduled',
          href: p.campaignId
            ? campaignDetailPath(p.campaignId)
            : p.assetId
              ? `/assets/${p.assetId}`
              : undefined,
        });
      }
      if (p.publishedAt) {
        rows.push({
          when: p.publishedAt,
          label: p.title ?? p.id,
          kind: 'promotion published',
          href: p.campaignId
            ? campaignDetailPath(p.campaignId)
            : p.assetId
              ? `/assets/${p.assetId}`
              : undefined,
        });
      }
    }
    return rows.sort((a, b) => a.when.localeCompare(b.when));
  }, [campaigns, tasks, pubs, promos]);

  const ipOptions = useMemo(
    () =>
      [...ips]
        .filter((ip) => ip.status !== 'archived')
        .sort((a, b) =>
          (a.title ?? a.id).localeCompare(b.title ?? b.id, undefined, { sensitivity: 'base' }),
        ),
    [ips],
  );

  return (
    <div>
      <PageTitle hint="Project portfolio, task workflow, review queue, and timeline.">Projects</PageTitle>

      <div className="toolbar">
        {(
          [
            ['portfolio', 'Portfolio'],
            ['board', 'Task board'],
            ['review', 'Founder review'],
            ['timeline', 'Timeline'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`btn${tab === id ? ' primary' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
        <span style={{ marginLeft: 'auto' }} />
        {tab === 'portfolio' ? (
          <label className="form-field" style={{ marginBottom: 0, minWidth: 180 }}>
            <span className="sr-only">IP collection</span>
            <select value={createIpId} onChange={(e) => setCreateIpId(e.target.value)} title="IP for new items">
              <option value="">Default first IP</option>
              {ipOptions.map((ip) => (
                <option key={ip.id} value={ip.id}>
                  {ip.title ?? ip.id}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {tab === 'portfolio' ? (
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={() => void createProject()}
          >
            Add project
          </button>
        ) : null}
      </div>

      {tab === 'portfolio' ? (
        <Portfolio projects={projects} tasks={tasks} ips={ips} onEdit={(id) => void openEdit(id)} />
      ) : null}
      {tab === 'board' ? <BoardLinks projects={projects} /> : null}
      {tab === 'review' ? (
        <ReviewQueue tasks={reviewTasks} onEdit={(id) => void openEdit(id)} />
      ) : null}
      {tab === 'timeline' ? <Timeline rows={timeline} /> : null}

      {editingId && detail ? (
        <>
          <EntityEditor
            detail={detail}
            closeAfterSave
            onCancel={closeEdit}
            onSaved={() => {
              closeEdit();
              void refresh();
            }}
            onRemoved={() => {
              closeEdit();
              void refresh();
            }}
          />
          {detail.summary.entityType === 'project' ? (
            <section className="panel" style={{ marginTop: 16 }}>
              <div className="panel-header-row">
                <h3>Linked Campaigns</h3>
                <span className="topbar-meta">
                  {campaigns.filter((campaign) => campaign.projectId === editingId).length}
                </span>
              </div>
              {campaigns.some((campaign) => campaign.projectId === editingId) ? (
                <ul className="media-list">
                  {campaigns
                    .filter((campaign) => campaign.projectId === editingId)
                    .map((campaign) => (
                      <li key={campaign.id}>
                        <Link to={campaignDetailPath(campaign.id)}>
                          {campaign.title ?? campaign.id}
                        </Link>
                        <span className="topbar-meta">
                          {formatLabel(campaign.status)}
                          {campaign.startsAt ? ` · starts ${campaign.startsAt.slice(0, 10)}` : ''}
                          {campaign.endsAt ? ` · ends ${campaign.endsAt.slice(0, 10)}` : ''}
                        </span>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="empty">No Campaigns link to this Project yet.</p>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

const CLOSED_TASK_STATUSES = new Set(['completed', 'cancelled', 'canceled', 'archived', 'rejected', 'done']);

function taskProgress(tasks: EntitySummary[], projectId: string): { open: number; total: number } {
  const related = tasks.filter((task) => task.projectId === projectId);
  const open = related.filter((task) => !CLOSED_TASK_STATUSES.has(task.status ?? '')).length;
  return { open, total: related.length };
}

function Portfolio({
  projects,
  tasks,
  ips,
  onEdit,
}: {
  projects: EntitySummary[];
  tasks: EntitySummary[];
  ips: EntitySummary[];
  onEdit: (id: string) => void;
}) {
  const [titleFilter, setTitleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [healthFilter, setHealthFilter] = useState('');
  const [ipFilter, setIpFilter] = useState('');
  const [phaseFilter, setPhaseFilter] = useState('');
  const [sortColumn, setSortColumn] = useState<PortfolioSortColumn>('title');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const ipName = useMemo(() => {
    const map = new Map<string, string>();
    for (const ip of ips) map.set(ip.id, ip.title ?? ip.id);
    return map;
  }, [ips]);

  const phaseOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of projects) {
      if (p.phase?.trim()) set.add(p.phase.trim());
    }
    return [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }, [projects]);

  const ipFilterOptions = useMemo(() => {
    const ids = new Set(projects.map((p) => p.ipId).filter(Boolean) as string[]);
    return [...ids]
      .map((id) => ({ id, title: ipName.get(id) ?? id }))
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
  }, [projects, ipName]);

  const filtersDirty =
    Boolean(titleFilter.trim()) ||
    Boolean(statusFilter) ||
    Boolean(priorityFilter) ||
    Boolean(healthFilter) ||
    Boolean(ipFilter) ||
    Boolean(phaseFilter) ||
    sortColumn !== 'title' ||
    sortDir !== 'asc';

  const clearFilters = () => {
    setTitleFilter('');
    setStatusFilter('');
    setPriorityFilter('');
    setHealthFilter('');
    setIpFilter('');
    setPhaseFilter('');
    setSortColumn('title');
    setSortDir('asc');
  };

  const onSort = (column: string) => {
    const next = column as PortfolioSortColumn;
    if (sortColumn === next) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortColumn(next);
    setSortDir('asc');
  };

  const displayed = useMemo(() => {
    const needle = titleFilter.toLowerCase().trim();
    const filtered = projects.filter((p) => {
      if (needle && !(p.title ?? p.id).toLowerCase().includes(needle)) return false;
      if (statusFilter && p.status !== statusFilter) return false;
      if (priorityFilter && p.priority !== priorityFilter) return false;
      if (healthFilter && p.health !== healthFilter) return false;
      if (ipFilter && p.ipId !== ipFilter) return false;
      if (phaseFilter && (p.phase ?? '') !== phaseFilter) return false;
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortColumn) {
        case 'status':
          return (a.status ?? '').localeCompare(b.status ?? '', undefined, { sensitivity: 'base' }) * dir;
        case 'priority': {
          const ap = PRIORITY_ORDER[a.priority ?? ''] ?? 99;
          const bp = PRIORITY_ORDER[b.priority ?? ''] ?? 99;
          return (ap - bp) * dir;
        }
        case 'health':
          return (a.health ?? '').localeCompare(b.health ?? '', undefined, { sensitivity: 'base' }) * dir;
        case 'phase':
          return (a.phase ?? '').localeCompare(b.phase ?? '', undefined, { sensitivity: 'base' }) * dir;
        case 'nextAction':
          return (a.nextAction ?? '').localeCompare(b.nextAction ?? '', undefined, { sensitivity: 'base' }) * dir;
        case 'ip': {
          const an = ipName.get(a.ipId ?? '') ?? a.ipId ?? '';
          const bn = ipName.get(b.ipId ?? '') ?? b.ipId ?? '';
          return an.localeCompare(bn, undefined, { sensitivity: 'base' }) * dir;
        }
        case 'title':
        default:
          return (a.title ?? a.id).localeCompare(b.title ?? b.id, undefined, { sensitivity: 'base' }) * dir;
      }
    });
  }, [
    projects,
    titleFilter,
    statusFilter,
    priorityFilter,
    healthFilter,
    ipFilter,
    phaseFilter,
    sortColumn,
    sortDir,
    ipName,
  ]);

  return (
    <section className="panel">
      <div className="toolbar" style={{ marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Project portfolio</h3>
        <span className="badge info">{displayed.length} shown</span>
      </div>

      <div className="filters">
        <input
          type="search"
          placeholder="Filter title…"
          value={titleFilter}
          onChange={(e) => setTitleFilter(e.target.value)}
          aria-label="Filter by title"
        />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {PROJECT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {formatLabel(s)}
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          aria-label="Filter by priority"
        >
          <option value="">All priorities</option>
          {PROJECT_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {formatLabel(p)}
            </option>
          ))}
        </select>
        <select value={healthFilter} onChange={(e) => setHealthFilter(e.target.value)} aria-label="Filter by health">
          <option value="">All health</option>
          {PROJECT_HEALTH.map((h) => (
            <option key={h} value={h}>
              {formatLabel(h)}
            </option>
          ))}
        </select>
        <select value={ipFilter} onChange={(e) => setIpFilter(e.target.value)} aria-label="Filter by IP">
          <option value="">All IP classes</option>
          {ipFilterOptions.map((ip) => (
            <option key={ip.id} value={ip.id}>
              {ip.title}
            </option>
          ))}
        </select>
        <select value={phaseFilter} onChange={(e) => setPhaseFilter(e.target.value)} aria-label="Filter by phase">
          <option value="">All phases</option>
          {phaseOptions.map((phase) => (
            <option key={phase} value={phase}>
              {formatLabel(phase)}
            </option>
          ))}
        </select>
        <button type="button" className="btn" disabled={!filtersDirty} onClick={clearFilters} title="Reset filters and sort">
          Reset
        </button>
      </div>

      {displayed.length === 0 ? (
        <div className="empty">No projects match these filters.</div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <SortableTh
                label="Title"
                column="title"
                activeColumn={sortColumn}
                direction={sortDir}
                onSort={onSort}
              />
              <th>Tasks</th>
              <SortableTh
                label="IP"
                column="ip"
                activeColumn={sortColumn}
                direction={sortDir}
                onSort={onSort}
              />
              <SortableTh
                label="Status"
                column="status"
                activeColumn={sortColumn}
                direction={sortDir}
                onSort={onSort}
              />
              <SortableTh
                label="Priority"
                column="priority"
                activeColumn={sortColumn}
                direction={sortDir}
                onSort={onSort}
              />
              <SortableTh
                label="Health"
                column="health"
                activeColumn={sortColumn}
                direction={sortDir}
                onSort={onSort}
              />
              <SortableTh
                label="Phase"
                column="phase"
                activeColumn={sortColumn}
                direction={sortDir}
                onSort={onSort}
              />
              <SortableTh
                label="Next action"
                column="nextAction"
                activeColumn={sortColumn}
                direction={sortDir}
                onSort={onSort}
              />
              <th />
            </tr>
          </thead>
          <tbody>
            {displayed.map((p) => {
              const progress = taskProgress(tasks, p.id);
              return (
              <tr key={p.id}>
                <td>{p.title ?? p.id}</td>
                <td>
                  <Link to={`/boards?projectId=${encodeURIComponent(p.id)}`}>
                    {progress.open} open / {progress.total}
                  </Link>
                </td>
                <td className="topbar-meta">{p.ipId ? ipName.get(p.ipId) ?? p.ipId : '—'}</td>
                <td>
                  <span className="badge info">{formatLabel(p.status)}</span>
                </td>
                <td>{formatLabel(p.priority)}</td>
                <td>
                  <span className={`badge ${healthClass(p.health)}`}>{formatLabel(p.health)}</span>
                </td>
                <td>{formatLabel(p.phase)}</td>
                <td>{p.nextAction?.trim() ? p.nextAction : '—'}</td>
                <td>
                  <button type="button" className="btn" onClick={() => onEdit(p.id)}>
                    Edit
                  </button>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

function BoardLinks({ projects }: { projects: EntitySummary[] }) {
  return (
    <section className="panel">
      <div className="panel-header-row">
        <div>
          <h3>Shared Task Board</h3>
          <p className="topbar-meta">
            This page opens the main Board so task moves stay on the same tasks.
          </p>
        </div>
        <Link className="btn primary" to="/boards">
          Open all Tasks
        </Link>
      </div>
      {projects.length === 0 ? (
        <p className="empty">No Projects are available.</p>
      ) : (
        <ul className="media-list">
          {projects.map((project) => (
            <li key={project.id}>
              <span>{project.title ?? project.id}</span>
              <Link
                className="btn"
                to={`/boards?projectId=${encodeURIComponent(project.id)}`}
              >
                Open Project Board
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ReviewQueue({
  tasks,
  onEdit,
}: {
  tasks: EntitySummary[];
  onEdit: (id: string) => void;
}) {
  return (
    <section className="panel">
      <h3>Founder review queue ({tasks.length})</h3>
      {tasks.length === 0 ? (
        <div className="empty">No review items.</div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Status</th>
              <th>Priority</th>
              <th>Asset</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.id}>
                <td>{t.title}</td>
                <td>
                  <span className="badge warning">{formatLabel(t.status)}</span>
                </td>
                <td>{formatLabel(t.priority)}</td>
                <td>
                  {t.assetId ? <Link to={`/assets/${t.assetId}`}>{t.assetId}</Link> : '—'}
                </td>
                <td>
                  <button type="button" className="btn" onClick={() => onEdit(t.id)}>
                    Open
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Timeline({
  rows,
}: {
  rows: Array<{ when: string; label: string; kind: string; href?: string }>;
}) {
  return (
    <section className="panel">
      <h3>Timeline</h3>
      {rows.length === 0 ? (
        <div className="empty">No dated publications, promotions, or task due dates yet.</div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>When</th>
              <th>Kind</th>
              <th>Item</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={`${row.when}-${row.label}-${i}`}>
                <td>{row.when.slice(0, 10)}</td>
                <td>{formatLabel(row.kind)}</td>
                <td>{row.href ? <Link to={row.href}>{row.label}</Link> : row.label}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function healthClass(health?: string): string {
  if (health === 'on_track' || health === 'completed') return 'success';
  if (health === 'attention' || health === 'paused') return 'warning';
  if (health === 'at_risk' || health === 'blocked') return 'danger';
  return 'info';
}
