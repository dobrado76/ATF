import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BarChart3, ChevronDown, ChevronRight, Layers, LayoutGrid, List, Plus, RotateCcw, Sparkles, X } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import type { TaskRecordDto, TasksViewState } from '../../../shared/contracts';
import { asArray, hasMmg, subscribeDataChanged } from '../../mmg/api';
import { EntityLifecycleActions } from '../../components/EntityLifecycleActions';
import { PageTitle, SectionTitle } from '../../components/PageTitle';
import { SortableTh } from '../../components/SortableTh';
import { TaskEditorDialog } from '../../components/TaskEditorDialog';
import { DEFAULT_TASKS_VIEW, usePersistedView } from '../../hooks/usePersistedView';
import {
  TASK_STATUSES,
  formatTaskStatusLabel,
  normalizeTaskStatus,
} from '@mmg/domain/tasks/workflow';
import { formatLabel } from '../../lib/formatLabel';
import { useAssigneeDirectory } from '../../lib/taskAssignee';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';
import { WorkRequestComposer } from '../workforce/WorkRequestComposer';
import { isTaskStatusGroupCollapsed, toggleCollapsedStatus } from './taskGroupCollapse';

type ViewMode = TasksViewState['view'];
type SortColumn = TasksViewState['sortColumn'];

function statusOptions(current: string): string[] {
  const normalized = normalizeTaskStatus(current);
  if (!normalized || (TASK_STATUSES as readonly string[]).includes(normalized)) {
    return [...TASK_STATUSES];
  }
  return [normalized, ...TASK_STATUSES];
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v);
}

function tagsOf(record: Record<string, unknown>): string[] {
  return Array.isArray(record.tags) ? record.tags.map((t) => String(t)) : [];
}

function rankValue(record: Record<string, unknown>): number {
  return typeof record.rank === 'number' ? record.rank : Number.MAX_SAFE_INTEGER;
}

function sortByRank(list: TaskRecordDto[]): TaskRecordDto[] {
  return [...list].sort((a, b) => {
    const ar = rankValue(a.record);
    const br = rankValue(b.record);
    if (ar !== br) return ar - br;
    return str(a.record.title).localeCompare(str(b.record.title), undefined, { sensitivity: 'base' });
  });
}

function swapOrdered(ordered: TaskRecordDto[], id: string, direction: -1 | 1): TaskRecordDto[] | null {
  const idx = ordered.findIndex((row) => row.id === id);
  if (idx < 0) return null;
  const swap = idx + direction;
  if (swap < 0 || swap >= ordered.length) return null;
  const next = ordered.slice();
  const a = next[idx]!;
  next[idx] = next[swap]!;
  next[swap] = a;
  return next;
}

async function persistTaskRanks(next: TaskRecordDto[]): Promise<void> {
  for (let i = 0; i < next.length; i++) {
    const row = next[i]!;
    const detail = await window.mmg.entities.get(row.id);
    if (!detail) continue;
    const res = await window.mmg.entities.save({
      id: detail.summary.id,
      record: { rank: i * 10 },
      expectedRevision: detail.revision,
    });
    if (!res.ok) {
      const detailMsg = res.findings?.map((f) => f.message).filter(Boolean).join('; ');
      throw new Error(detailMsg || res.message || `Failed to reorder ${str(row.record.title) || row.id}`);
    }
  }
}

function parseTags(input: string): string[] {
  return input
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

export function TasksPage() {
  const navigate = useNavigate();
  const { taskId } = useParams<{ taskId: string }>();
  const refresh = useAppStore((s) => s.refresh);
  const ips = useAppStore((s) => s.ips);
  const assets = useAppStore((s) => s.assets);
  const [tasks, setTasks] = useState<TaskRecordDto[]>([]);
  const [filters, setFilters, clearFilters] = usePersistedView('tasksView', DEFAULT_TASKS_VIEW);
  const {
    showArchived,
    titleFilter,
    taskTypeFilter,
    tagsFilter,
    statusFilter,
    view,
    sortColumn,
    sortDir,
    collapsedStatusIds,
  } = filters;
  const collapsedStatusList = Array.isArray(collapsedStatusIds)
    ? collapsedStatusIds
    : DEFAULT_TASKS_VIEW.collapsedStatusIds;
  const toggleStatusGroupCollapsed = (statusId: string) => {
    setFilters({ collapsedStatusIds: toggleCollapsedStatus(collapsedStatusList, statusId) });
  };
  const assignees = useAssigneeDirectory();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkField, setBulkField] = useState('priority');
  const [bulkValue, setBulkValue] = useState('');
  const [createIpId, setCreateIpId] = useState('');
  const [createAssetId, setCreateAssetId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newTaskType, setNewTaskType] = useState('');
  const [newTags, setNewTags] = useState('');
  const [openComposer, setOpenComposer] = useState<'none' | 'add' | 'ask'>('none');
  const [busy, setBusy] = useState(false);
  const [reorderBusy, setReorderBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(taskId ?? null);

  const reloadGen = useRef(0);
  const recentlyRemovedRef = useRef<Map<string, number>>(new Map());

  const handleTaskRemoved = (id: string) => {
    recentlyRemovedRef.current.set(id, Date.now() + 5000);
    setTasks((prev) => prev.filter((t) => t.id !== id));
    setSelected((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const reload = async () => {
    const gen = ++reloadGen.current;
    if (!hasMmg()) {
      if (gen === reloadGen.current) setTasks([]);
      return;
    }
    const listed = asArray<TaskRecordDto>(await window.mmg.tasks.list());
    if (gen !== reloadGen.current) return;
    const now = Date.now();
    for (const [removedId, expiresAt] of recentlyRemovedRef.current) {
      if (expiresAt <= now) recentlyRemovedRef.current.delete(removedId);
    }
    const filteredListed = recentlyRemovedRef.current.size > 0
      ? listed.filter((t) => !recentlyRemovedRef.current.has(t.id))
      : listed;
    setTasks(filteredListed);
  };

  useEffect(() => {
    void reload();
    return subscribeDataChanged(() => void reload());
  }, []);

  useEffect(() => {
    setEditingId(taskId ?? null);
  }, [taskId]);

  /** Canonical rank order (ignore search filters so Move up/down stays stable). */
  const orderedTasks = useMemo(() => {
    return sortByRank(
      tasks.filter((t) => {
        const status = str(t.record.status);
        if (!showArchived && status === 'archived') return false;
        return true;
      }),
    );
  }, [tasks, showArchived]);

  const taskTypes = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      const typ = str(t.record.taskType).trim();
      if (typ) set.add(typ);
    }
    return [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }, [tasks]);

  const filtered = useMemo(() => {
    const titleNeedle = titleFilter.toLowerCase().trim();
    const tagsNeedle = tagsFilter.toLowerCase().trim();
    const typeNeedle = taskTypeFilter.toLowerCase().trim();
    return orderedTasks.filter((t) => {
      const status = normalizeTaskStatus(str(t.record.status));
      if (statusFilter && status !== normalizeTaskStatus(statusFilter)) return false;
      if (typeNeedle && !str(t.record.taskType).toLowerCase().includes(typeNeedle)) return false;
      if (titleNeedle && !str(t.record.title).toLowerCase().includes(titleNeedle)) return false;
      if (tagsNeedle) {
        const joined = tagsOf(t.record).join(' ').toLowerCase();
        if (!joined.includes(tagsNeedle)) return false;
      }
      return true;
    });
  }, [orderedTasks, titleFilter, taskTypeFilter, tagsFilter, statusFilter]);

  const toggleSort = (column: string) => {
    const next = column as SortColumn;
    if (sortColumn === next) {
      setFilters({ sortDir: sortDir === 'asc' ? 'desc' : 'asc' });
      return;
    }
    setFilters({ sortColumn: next, sortDir: 'asc' });
  };

  const sortRows = (rows: TaskRecordDto[]): TaskRecordDto[] => {
    const dir = sortDir === 'asc' ? 1 : -1;
    const rankIndex = (id: string) => {
      const idx = orderedTasks.findIndex((row) => row.id === id);
      return idx < 0 ? Number.MAX_SAFE_INTEGER : idx;
    };
    return [...rows].sort((a, b) => {
      switch (sortColumn) {
        case 'rank':
          return (rankIndex(a.id) - rankIndex(b.id)) * dir;
        case 'title':
          return str(a.record.title).localeCompare(str(b.record.title), undefined, { sensitivity: 'base' }) * dir;
        case 'assignee':
          return assignees.label(str(a.record.assignee)).localeCompare(assignees.label(str(b.record.assignee)), undefined, { sensitivity: 'base' }) * dir;
        case 'status':
          return str(a.record.status).localeCompare(str(b.record.status), undefined, { sensitivity: 'base' }) * dir;
        case 'priority':
          return str(a.record.priority).localeCompare(str(b.record.priority), undefined, { sensitivity: 'base' }) * dir;
        case 'start': {
          const as = Date.parse(str(a.record.scheduledStart)) || Number.MAX_SAFE_INTEGER;
          const bs = Date.parse(str(b.record.scheduledStart)) || Number.MAX_SAFE_INTEGER;
          return (as - bs) * dir;
        }
        case 'due': {
          const ad = Date.parse(str(a.record.dueAt)) || Number.MAX_SAFE_INTEGER;
          const bd = Date.parse(str(b.record.dueAt)) || Number.MAX_SAFE_INTEGER;
          return (ad - bd) * dir;
        }
        case 'deps': {
          const ad = Array.isArray(a.record.dependsOn) ? a.record.dependsOn.length : 0;
          const bd = Array.isArray(b.record.dependsOn) ? b.record.dependsOn.length : 0;
          return (ad - bd) * dir;
        }
        case 'taskType':
          return str(a.record.taskType).localeCompare(str(b.record.taskType), undefined, { sensitivity: 'base' }) * dir;
        case 'tags':
          return tagsOf(a.record).join(', ').localeCompare(tagsOf(b.record).join(', '), undefined, { sensitivity: 'base' }) * dir;
        default:
          return 0;
      }
    });
  };

  const displayed = useMemo(() => sortRows(filtered), [filtered, orderedTasks, sortColumn, sortDir, assignees.people, assignees.positions]);

  const transition = async (id: string, to: string) => {
    const result = await window.mmg.tasks.transition(id, to);
    flashStatus(result.ok ? `Status → ${formatTaskStatusLabel(to)}` : `Blocked: ${result.reason}`);
    await reload();
    await refresh();
  };

  const moveTask = async (taskId: string, direction: -1 | 1) => {
    const next = swapOrdered(orderedTasks, taskId, direction);
    if (!next) return;
    setReorderBusy(true);
    try {
      await persistTaskRanks(next);
      await reload();
      await refresh();
    } catch (e) {
      flashStatus(e instanceof Error ? e.message : 'Reorder failed');
    } finally {
      setReorderBusy(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const applyBulk = async () => {
    if (selected.size === 0) return;
    let value: unknown = bulkValue;
    if (bulkField === 'estimateHours') value = Number(bulkValue);
    if (bulkField === 'tags') value = parseTags(bulkValue);
    if (bulkField === 'assignee') value = bulkValue.trim() || null;
    const results = await window.mmg.tasks.bulkPatch([...selected], { [bulkField]: value });
    const failed = results.filter((r) => !r.ok);
    flashStatus(
      failed.length
        ? `Updated ${results.length - failed.length}/${results.length}; ${failed.length} failed`
        : `Updated ${results.length} tasks`,
    );
    setSelected(new Set());
    await reload();
    await refresh();
  };

  const createTask = async () => {
    if (!hasMmg()) {
      flashStatus('Backend unavailable — restart the desktop app.');
      return;
    }
    const title = newTitle.trim();
    if (!title) {
      flashStatus('Enter a task name.');
      return;
    }
    const ip = createIpId ? ips.find((row) => row.id === createIpId) : undefined;
    const ipSlug = ip?.path.split('/')[1];
    if (createIpId && !ipSlug) {
      flashStatus('Could not resolve IP slug for task creation.');
      return;
    }
    setBusy(true);
    try {
      const tags = parseTags(newTags);
      const nextRank =
        orderedTasks.length === 0
          ? 0
          : Math.max(
              ...orderedTasks.map((t) => (typeof t.record.rank === 'number' ? t.record.rank : -10)),
              -10,
            ) + 10;
      const result = await window.mmg.entities.create({
        entityType: 'task',
        ...(ipSlug ? { ipSlug } : {}),
        record: {
          title,
          status: 'inbox',
          rank: nextRank,
          ...(newTaskType.trim() ? { taskType: newTaskType.trim() } : {}),
          ...(tags.length ? { tags } : {}),
          ...(ip ? { ipId: ip.id } : {}),
          ...(createAssetId && ip ? { assetId: createAssetId } : {}),
        },
      });
      if (!result.ok) {
        flashStatus(result.message ?? 'Create failed');
        return;
      }
      setNewTitle('');
      setNewTaskType('');
      setNewTags('');
      setCreateAssetId('');
      flashStatus(`Created task: ${result.detail.summary.title ?? result.detail.summary.id}`);
      await reload();
      await refresh();
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (id: string) => {
    setEditingId(id);
    navigate(`/tasks/${encodeURIComponent(id)}`);
  };

  const closeEdit = () => {
    setEditingId(null);
    navigate('/tasks');
  };

  const assetsForIp = useMemo(() => {
    if (!createIpId) return [];
    const ip = ips.find((row) => row.id === createIpId);
    if (!ip) return [];
    return assets.filter((a) => a.ipId === ip.id || a.path.startsWith(`${ip.path.split('/')[0]}/${ip.path.split('/')[1]}/`));
  }, [assets, createIpId, ips]);

  const grouped = useMemo(() => {
    const map = new Map<string, TaskRecordDto[]>();
    for (const status of TASK_STATUSES) map.set(status, []);
    for (const t of displayed) {
      const status = normalizeTaskStatus(str(t.record.status));
      map.set(status, [...(map.get(status) ?? []), t]);
    }
    return [...map.entries()].filter(([, rows]) => rows.length > 0);
  }, [displayed]);

  const filtersDirty =
    showArchived !== DEFAULT_TASKS_VIEW.showArchived ||
    titleFilter !== DEFAULT_TASKS_VIEW.titleFilter ||
    taskTypeFilter !== DEFAULT_TASKS_VIEW.taskTypeFilter ||
    tagsFilter !== DEFAULT_TASKS_VIEW.tagsFilter ||
    statusFilter !== DEFAULT_TASKS_VIEW.statusFilter ||
    sortColumn !== DEFAULT_TASKS_VIEW.sortColumn ||
    sortDir !== DEFAULT_TASKS_VIEW.sortDir;

  const viewModes: Array<{ id: ViewMode; label: string; icon: typeof Layers }> = [
    { id: 'grouped', label: 'Grouped view', icon: Layers },
    { id: 'grid', label: 'Grid view', icon: LayoutGrid },
    { id: 'list', label: 'List view', icon: List },
    { id: 'summary', label: 'Summary view', icon: BarChart3 },
  ];

  return (
    <div>
      <div className="kf-card-head" style={{ marginBottom: 10, alignItems: 'center' }}>
        <PageTitle hint="Configurable task workspace. Status changes route through the workflow engine (guards on checklist, dependencies, and review).">
          Tasks
        </PageTitle>
        <div className="kf-toolbar-actions">
          <button
            type="button"
            className={`kf-icon-btn${openComposer === 'add' ? ' is-accent' : ''}`}
            title={openComposer === 'add' ? 'Close Add task' : 'Add task'}
            aria-label="Add task"
            aria-expanded={openComposer === 'add'}
            onClick={() => setOpenComposer((prev) => (prev === 'add' ? 'none' : 'add'))}
          >
            <Plus size={15} />
          </button>
          <button
            type="button"
            className={`kf-icon-btn${openComposer === 'ask' ? ' is-accent' : ''}`}
            title={openComposer === 'ask' ? 'Close Ask the workforce' : 'Ask the workforce'}
            aria-label="Ask the workforce"
            aria-expanded={openComposer === 'ask'}
            onClick={() => setOpenComposer((prev) => (prev === 'ask' ? 'none' : 'ask'))}
          >
            <Sparkles size={15} />
          </button>
        </div>
      </div>

      {openComposer === 'ask' ? (
        <section className="panel" style={{ marginBottom: 12 }} data-testid="tasks-ask-workforce">
          <div className="kf-card-head" style={{ marginBottom: 6 }}>
            <h3 style={{ margin: 0 }}>Ask the workforce</h3>
            <button
              type="button"
              className="kf-icon-btn"
              title="Close"
              aria-label="Close Ask the workforce"
              onClick={() => setOpenComposer('none')}
            >
              <X size={14} />
            </button>
          </div>
          <p className="page-sub" style={{ marginTop: 0 }}>
            Describe the outcome. BCC writes a Work Specification, assigns the work, verifies it from evidence, and asks before consequential changes.
          </p>
          <WorkRequestComposer
            compact
            onSubmitted={(spec) => navigate(`/workforce?work=${encodeURIComponent(spec.id)}`)}
          />
        </section>
      ) : null}

      {openComposer === 'add' ? (
        <section className="panel" style={{ marginBottom: 12 }} data-testid="tasks-add-panel">
          <div className="kf-card-head" style={{ marginBottom: 8 }}>
            <h3 style={{ margin: 0 }}>Add task</h3>
            <button
              type="button"
              className="kf-icon-btn"
              title="Close"
              aria-label="Close Add task"
              onClick={() => setOpenComposer('none')}
            >
              <X size={14} />
            </button>
          </div>
          <div className="toolbar" style={{ flexWrap: 'wrap', marginBottom: 0 }}>
            <input
              placeholder="Task name"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void createTask();
              }}
              autoFocus
            />
            <input
              placeholder="Job type (optional)"
              value={newTaskType}
              onChange={(e) => setNewTaskType(e.target.value)}
            />
            <input
              placeholder="Tags (optional)"
              value={newTags}
              onChange={(e) => setNewTags(e.target.value)}
            />
            {ips.length > 0 ? (
              <select
                value={createIpId}
                onChange={(e) => {
                  setCreateIpId(e.target.value);
                  setCreateAssetId('');
                }}
              >
                <option value="">No IP</option>
                {ips.map((ip) => (
                  <option key={ip.id} value={ip.id}>
                    {ip.title ?? ip.id}
                  </option>
                ))}
              </select>
            ) : null}
            {createIpId ? (
              <select value={createAssetId} onChange={(e) => setCreateAssetId(e.target.value)}>
                <option value="">Asset (optional)</option>
                {assetsForIp.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title ?? a.id}
                  </option>
                ))}
              </select>
            ) : null}
            <button
              type="button"
              className="btn primary"
              disabled={busy || !newTitle.trim()}
              onClick={() => void createTask()}
            >
              Add task
            </button>
          </div>
        </section>
      ) : null}

      <section className="panel" style={{ marginBottom: 12, padding: '10px 12px' }}>
        <div className="filters" style={{ marginBottom: 0, alignItems: 'center' }}>
          <input
            placeholder="Filter by title"
            value={titleFilter}
            onChange={(e) => setFilters({ titleFilter: e.target.value })}
          />
          <select
            value={statusFilter}
            onChange={(e) => setFilters({ statusFilter: e.target.value })}
            title="Filter by status"
            aria-label="Filter by status"
            data-testid="desktop-tasks-status-select"
          >
            <option value="">All statuses</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {formatTaskStatusLabel(s)}
              </option>
            ))}
          </select>
          <input
            list="task-type-options"
            placeholder="Filter by job type"
            value={taskTypeFilter}
            onChange={(e) => setFilters({ taskTypeFilter: e.target.value })}
          />
          <datalist id="task-type-options">
            {taskTypes.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <input
            placeholder="Filter by tags"
            value={tagsFilter}
            onChange={(e) => setFilters({ tagsFilter: e.target.value })}
          />
          <label className="filter-toggle">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setFilters({ showArchived: e.target.checked })}
            />
            Archived
          </label>
          <button
            type="button"
            className="kf-icon-btn"
            disabled={!filtersDirty}
            title="Reset filters and sort to defaults"
            aria-label="Reset filters and sort to defaults"
            onClick={clearFilters}
          >
            <RotateCcw size={14} />
          </button>
          <span className="badge info">{filtered.length} shown</span>
          <div className="kf-toolbar-actions" style={{ marginLeft: 'auto' }} role="group" aria-label="Task view mode">
            {viewModes.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={`kf-icon-btn${view === id ? ' is-accent' : ''}`}
                title={label}
                aria-label={label}
                aria-pressed={view === id}
                onClick={() => setFilters({ view: id })}
              >
                <Icon size={14} />
              </button>
            ))}
          </div>
        </div>
        {selected.size > 0 ? (
          <div className="toolbar" style={{ marginBottom: 0, marginTop: 8 }}>
            <span className="badge warning">{selected.size} selected</span>
            <select value={bulkField} onChange={(e) => { setBulkField(e.target.value); setBulkValue(''); }}>
              <option value="priority">Priority</option>
              <option value="urgency">Urgency</option>
              <option value="assignee">Assignee</option>
              <option value="estimateHours">Estimate hours</option>
              <option value="taskType">Job type</option>
              <option value="tags">Tags</option>
            </select>
            {bulkField === 'assignee' ? (
              <select value={bulkValue} onChange={(e) => setBulkValue(e.target.value)}>
                <option value="">Unassigned</option>
                {assignees.people
                  .filter((person) => person.status !== 'disabled')
                  .map((person) => ({ id: person.id, label: assignees.label(person.id) }))
                  .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
                  .map((person) => (
                    <option key={person.id} value={person.id}>{person.label}</option>
                  ))}
              </select>
            ) : (
              <input
                placeholder={bulkField === 'tags' ? 'tag1, tag2' : 'New value'}
                value={bulkValue}
                onChange={(e) => setBulkValue(e.target.value)}
              />
            )}
            <button type="button" className="btn primary" onClick={() => void applyBulk()}>
              Apply to selected
            </button>
            <button type="button" className="btn" onClick={() => setSelected(new Set())}>
              Clear selection
            </button>
          </div>
        ) : null}
      </section>

      <TaskEditorDialog
        taskId={editingId}
        onClose={closeEdit}
        onRemoved={handleTaskRemoved}
        onChanged={() => {
          void reload();
          void refresh();
        }}
      />

      {view === 'summary' ? (
        <SummaryView tasks={filtered} />
      ) : view === 'grouped' ? (
        <section className="panel">
          <TaskTable
            rows={displayed}
            groups={grouped.map(([status, rows]) => ({
              id: status,
              label: formatTaskStatusLabel(status),
              rows,
            }))}
            collapsedStatusIds={collapsedStatusList}
            statusFilter={statusFilter}
            onToggleGroupCollapsed={toggleStatusGroupCollapsed}
            orderedTasks={orderedTasks}
            selected={selected}
            sortColumn={sortColumn}
            sortDir={sortDir}
            onSort={toggleSort}
            onToggle={toggleSelect}
            onTransition={transition}
            onMove={(id, dir) => void moveTask(id, dir)}
            onEdit={(id) => void openEdit(id)}
            reorderBusy={reorderBusy}
            onChanged={() => void reload().then(() => refresh())}
            onRemoved={handleTaskRemoved}
            assigneeLabel={assignees.label}
            dense={false}
          />
        </section>
      ) : (
        <section className="panel">
          <TaskTable
            rows={displayed}
            orderedTasks={orderedTasks}
            selected={selected}
            sortColumn={sortColumn}
            sortDir={sortDir}
            onSort={toggleSort}
            onToggle={toggleSelect}
            onTransition={transition}
            onMove={(id, dir) => void moveTask(id, dir)}
            onEdit={(id) => void openEdit(id)}
            reorderBusy={reorderBusy}
            onChanged={() => void reload().then(() => refresh())}
            onRemoved={handleTaskRemoved}
            assigneeLabel={assignees.label}
            dense={view === 'list'}
          />
        </section>
      )}
    </div>
  );
}

export function TaskTable({
  rows,
  groups,
  collapsedStatusIds,
  statusFilter = '',
  onToggleGroupCollapsed,
  orderedTasks,
  selected,
  sortColumn,
  sortDir,
  onSort,
  onToggle,
  onTransition,
  onMove,
  onEdit,
  reorderBusy,
  onChanged,
  onRemoved,
  assigneeLabel,
  dense,
}: {
  rows: TaskRecordDto[];
  groups?: Array<{ id: string; label: string; rows: TaskRecordDto[] }>;
  collapsedStatusIds?: readonly string[];
  statusFilter?: string;
  onToggleGroupCollapsed?: (statusId: string) => void;
  orderedTasks: TaskRecordDto[];
  selected: Set<string>;
  sortColumn: SortColumn;
  sortDir: 'asc' | 'desc';
  onSort: (column: string) => void;
  onToggle: (id: string) => void;
  onTransition: (id: string, to: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onEdit: (id: string) => void;
  reorderBusy: boolean;
  onChanged: () => void;
  onRemoved: (id: string) => void;
  assigneeLabel: (value: string) => string;
  dense?: boolean;
}) {
  const bodyGroups = groups ?? [{ id: 'all', label: '', rows }];
  if (!bodyGroups.some((group) => group.rows.length > 0)) return <div className="empty">No tasks.</div>;
  const canReorder = sortColumn === 'rank';
  const columnCount = dense ? 6 : 12;
  const collapsedIds = collapsedStatusIds ?? [];

  return (
    <div className="task-table-wrap">
    <table className="table task-table">
      <thead>
        <tr>
          <th />
          <SortableTh label="Rank" column="rank" activeColumn={sortColumn} direction={sortDir} onSort={onSort} />
          <SortableTh label="Title" column="title" activeColumn={sortColumn} direction={sortDir} onSort={onSort} />
          <SortableTh label="Assignee" column="assignee" activeColumn={sortColumn} direction={sortDir} onSort={onSort} />
          {!dense ? (
            <SortableTh
              label="Job type"
              column="taskType"
              activeColumn={sortColumn}
              direction={sortDir}
              onSort={onSort}
            />
          ) : null}
          {!dense ? (
            <SortableTh label="Tags" column="tags" activeColumn={sortColumn} direction={sortDir} onSort={onSort} />
          ) : null}
          <SortableTh label="Status" column="status" activeColumn={sortColumn} direction={sortDir} onSort={onSort} />
          {!dense ? (
            <SortableTh
              label="Priority"
              column="priority"
              activeColumn={sortColumn}
              direction={sortDir}
              onSort={onSort}
            />
          ) : null}
          {!dense ? (
            <SortableTh label="Start" column="start" activeColumn={sortColumn} direction={sortDir} onSort={onSort} />
          ) : null}
          {!dense ? (
            <SortableTh label="Due" column="due" activeColumn={sortColumn} direction={sortDir} onSort={onSort} />
          ) : null}
          {!dense ? (
            <SortableTh label="Deps" column="deps" activeColumn={sortColumn} direction={sortDir} onSort={onSort} />
          ) : null}
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        {bodyGroups.map((group) => {
          const collapsible = Boolean(group.label && onToggleGroupCollapsed);
          const collapsed = collapsible
            ? isTaskStatusGroupCollapsed(collapsedIds, group.id, statusFilter)
            : false;
          const countLabel = `(${group.rows.length})`;
          const toggleTitle = `${group.label} ${countLabel} — click to ${collapsed ? 'expand' : 'collapse'}`;
          return (
          <Fragment key={group.id}>
            {group.label ? (
              <tr className={`task-group-row${collapsed ? ' is-collapsed' : ''}`}>
                <td colSpan={columnCount}>
                  {collapsible ? (
                    <button
                      type="button"
                      className="task-group-toggle"
                      data-testid={`task-group-toggle-${group.id}`}
                      aria-expanded={!collapsed}
                      aria-label={toggleTitle}
                      title={toggleTitle}
                      onClick={() => onToggleGroupCollapsed?.(group.id)}
                    >
                      {collapsed ? (
                        <ChevronRight size={16} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={16} aria-hidden="true" />
                      )}
                      <h3 className="task-group-title">
                        {group.label}
                        <span className="task-group-count">{countLabel}</span>
                      </h3>
                    </button>
                  ) : (
                    <h3 className="task-group-title">
                      {group.label}
                      <span className="task-group-count">{countLabel}</span>
                    </h3>
                  )}
                </td>
              </tr>
            ) : null}
            {collapsed
              ? null
              : group.rows.map((t) => {
              const status = normalizeTaskStatus(str(t.record.status));
              const deps = Array.isArray(t.record.dependsOn) ? t.record.dependsOn.length : 0;
              const checklist = Array.isArray(t.record.checklist) ? t.record.checklist : [];
              const doneCount = checklist.filter((c) => (c as { done?: boolean }).done).length;
              const assetOrderIndex = orderedTasks.findIndex((row) => row.id === t.id);
              const rank = assetOrderIndex < 0 ? '—' : String(assetOrderIndex + 1);
              const tags = tagsOf(t.record);
              const title = str(t.record.title);
              const assignee = assigneeLabel(str(t.record.assignee)) || '—';
              return (
                <tr
                  key={t.id}
                  className="task-row"
                  data-testid={`task-row-${t.id}`}
                  onClick={() => onEdit(t.id)}
                >
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selected.has(t.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => onToggle(t.id)}
                    />
                  </td>
                  <td className="task-rank-cell">{rank}</td>
                  <td className="task-title-cell" title={title}>
                    {title}
                    {checklist.length > 0 ? (
                      <span className="topbar-meta">
                        {' '}
                        · {doneCount}/{checklist.length} checklist
                      </span>
                    ) : null}
                  </td>
                  <td className="task-clip-cell" title={assignee}>{assignee}</td>
                  {!dense ? <td>{formatLabel(str(t.record.taskType))}</td> : null}
                  {!dense ? (
                    <td className="topbar-meta task-clip-cell" title={tags.map((tag) => formatLabel(tag)).join(', ')}>
                      {tags.length ? tags.map((tag) => formatLabel(tag)).join(', ') : '—'}
                    </td>
                  ) : null}
                  <td className="task-status-cell" onClick={(e) => e.stopPropagation()}>
                    <select
                      className="task-status-select"
                      data-testid={`task-status-select-${t.id}`}
                      aria-label={`Status for ${title || t.id}`}
                      value={status}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        const next = e.target.value;
                        if (next && next !== status) onTransition(t.id, next);
                      }}
                    >
                      {statusOptions(status).map((opt) => (
                        <option key={opt} value={opt}>
                          {formatTaskStatusLabel(opt)}
                        </option>
                      ))}
                    </select>
                  </td>
                  {!dense ? <td>{formatLabel(str(t.record.priority))}</td> : null}
                  {!dense ? <td>{str(t.record.scheduledStart).slice(0, 10) || '—'}</td> : null}
                  {!dense ? <td>{str(t.record.dueAt).slice(0, 10) || '—'}</td> : null}
                  {!dense ? <td>{deps || '—'}</td> : null}
                  <td className="task-actions-cell" onClick={(e) => e.stopPropagation()}>
                    <div className="asset-row-actions">
                      <EntityLifecycleActions
                        id={t.id}
                        onRemoved={onRemoved}
                        onDone={onChanged}
                        compact
                      />
                      {canReorder ? (
                        <span className="reorder-actions">
                          <button
                            type="button"
                            className="btn icon"
                            title="Move up"
                            aria-label="Move up"
                            disabled={reorderBusy || assetOrderIndex <= 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              onMove(t.id, -1);
                            }}
                          >
                            <ArrowUp size={15} strokeWidth={1.75} aria-hidden />
                          </button>
                          <button
                            type="button"
                            className="btn icon"
                            title="Move down"
                            aria-label="Move down"
                            disabled={
                              reorderBusy ||
                              assetOrderIndex < 0 ||
                              assetOrderIndex >= orderedTasks.length - 1
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              onMove(t.id, 1);
                            }}
                          >
                            <ArrowDown size={15} strokeWidth={1.75} aria-hidden />
                          </button>
                        </span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </Fragment>
          );
        })}
      </tbody>
    </table>
    </div>
  );
}

function SummaryView({ tasks }: { tasks: TaskRecordDto[] }) {
  const counts = new Map<string, number>();
  let overdue = 0;
  const now = Date.now();
  for (const t of tasks) {
    const status = normalizeTaskStatus(str(t.record.status));
    counts.set(status, (counts.get(status) ?? 0) + 1);
    const due = Date.parse(str(t.record.dueAt));
    if (!Number.isNaN(due) && due < now && status !== 'completed' && status !== 'cancelled') overdue++;
  }
  return (
    <section className="panel">
      <SectionTitle hint="Add a task with just a name, or attach an IP/Asset when useful.">Summary</SectionTitle>
      <div className="toolbar" style={{ flexWrap: 'wrap' }}>
        {[...counts.entries()].map(([status, n]) => (
          <span key={status} className="badge">
            {formatTaskStatusLabel(status)}: {n}
          </span>
        ))}
        <span className="badge danger">Overdue: {overdue}</span>
      </div>
    </section>
  );
}
