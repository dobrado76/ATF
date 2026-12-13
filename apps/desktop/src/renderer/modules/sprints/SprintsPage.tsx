import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useModuleMemory } from '../../hooks/useModuleMemory';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle2,
  LayoutGrid,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Timer,
  UserMinus,
  UserPlus,
  Waypoints,
} from 'lucide-react';
import type { SprintRecordDto, TaskRecordDto } from '../../../shared/contracts';
import { asArray, hasMmg, subscribeDataChanged } from '../../mmg/api';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { PageTitle } from '../../components/PageTitle';
import { formatLabel } from '../../lib/formatLabel';
import { useAppStore } from '../../state/appStore';
import { flashStatus } from '../../state/statusBar';

function str(v: unknown): string {
  return typeof v === 'string' ? v : v == null ? '' : String(v);
}

function sprintStatus(sprint: SprintRecordDto): string {
  return str(sprint.record.status) || 'planned';
}

function dateSlice(v: unknown): string {
  const s = str(v);
  return s ? s.slice(0, 10) : '';
}

type SprintFormState = {
  title: string;
  goal: string;
  projectId: string;
  startAt: string;
  endAt: string;
  capacityHours: string;
};

const EMPTY_FORM: SprintFormState = {
  title: '',
  goal: '',
  projectId: '',
  startAt: '',
  endAt: '',
  capacityHours: '',
};

function statusBadgeClass(status: string): string {
  if (status === 'active') return 'kf-badge is-accent';
  if (status === 'completed') return 'kf-badge is-ok';
  if (status === 'archived') return 'kf-badge';
  return 'kf-badge is-warn';
}

export function SprintsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const paramSprintId = searchParams.get('sprintId') ?? '';
  const paramProjectId = searchParams.get('projectId') ?? '';
  const projects = useAppStore((s) => s.projects);
  const refresh = useAppStore((s) => s.refresh);

  const [sprintsMemory, updateSprintsMemory] = useModuleMemory('sprints', { selectedId: '' });
  const [sprints, setSprints] = useState<SprintRecordDto[]>([]);
  const [tasks, setTasks] = useState<TaskRecordDto[]>([]);
  const selectedId = paramSprintId || sprintsMemory.selectedId;
  const setSelectedId = useCallback((next: string) => {
    updateSprintsMemory({ selectedId: next });
  }, [updateSprintsMemory]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<SprintFormState>(EMPTY_FORM);
  const [formBaseline, setFormBaseline] = useState('');
  const [busy, setBusy] = useState(false);
  const [addTaskId, setAddTaskId] = useState('');
  const reloadGen = useRef(0);

  const reload = useCallback(async () => {
    const gen = ++reloadGen.current;
    if (!hasMmg()) {
      if (gen === reloadGen.current) {
        setSprints([]);
        setTasks([]);
      }
      return;
    }
    const [sprintListed, taskListed] = await Promise.all([
      window.mmg.sprints.list(),
      window.mmg.tasks.list(),
    ]);
    if (gen !== reloadGen.current) return;
    setSprints(asArray<SprintRecordDto>(sprintListed));
    setTasks(asArray<TaskRecordDto>(taskListed));
  }, []);

  useEffect(() => {
    void reload();
    return subscribeDataChanged(() => void reload());
  }, [reload]);

  useEffect(() => {
    if (paramSprintId) setSelectedId(paramSprintId);
  }, [paramSprintId, setSelectedId]);

  const filteredSprints = useMemo(() => {
    let rows = [...sprints];
    if (paramProjectId) {
      rows = rows.filter((s) => str(s.record.projectId) === paramProjectId);
    }
    return rows.sort((a, b) => {
      const sa = sprintStatus(a);
      const sb = sprintStatus(b);
      if (sa === 'active' && sb !== 'active') return -1;
      if (sb === 'active' && sa !== 'active') return 1;
      const ea = str(a.record.endAt) || str(a.record.startAt);
      const eb = str(b.record.endAt) || str(b.record.startAt);
      return eb.localeCompare(ea);
    });
  }, [paramProjectId, sprints]);

  const activeSprint = useMemo(
    () => sprints.find((s) => sprintStatus(s) === 'active'),
    [sprints],
  );

  const selected = useMemo(
    () => sprints.find((s) => s.id === selectedId) ?? null,
    [selectedId, sprints],
  );

  const memberTasks = useMemo(() => {
    if (!selectedId) return [];
    return tasks.filter((t) => str(t.record.sprintId) === selectedId);
  }, [selectedId, tasks]);

  const addableTasks = useMemo(() => {
    if (!selectedId) return [];
    const status = selected ? sprintStatus(selected) : '';
    if (status !== 'planned' && status !== 'active') return [];
    return tasks.filter((t) => {
      const sid = str(t.record.sprintId);
      return !sid || sid !== selectedId;
    });
  }, [selected, selectedId, tasks]);

  const selectSprint = (id: string) => {
    setSelectedId(id);
    const next = new URLSearchParams(searchParams);
    if (id) next.set('sprintId', id);
    else next.delete('sprintId');
    setSearchParams(next, { replace: true });
  };

  const openCreate = () => {
    const initial: SprintFormState = {
      ...EMPTY_FORM,
      projectId: paramProjectId,
      startAt: new Date().toISOString().slice(0, 10),
    };
    setEditingId(null);
    setForm(initial);
    setFormBaseline(JSON.stringify(initial));
    setDialogOpen(true);
  };

  const openEdit = (sprint: SprintRecordDto) => {
    const initial: SprintFormState = {
      title: str(sprint.record.title),
      goal: str(sprint.record.goal),
      projectId: str(sprint.record.projectId),
      startAt: dateSlice(sprint.record.startAt),
      endAt: dateSlice(sprint.record.endAt),
      capacityHours:
        typeof sprint.record.capacityHours === 'number'
          ? String(sprint.record.capacityHours)
          : '',
    };
    setEditingId(sprint.id);
    setForm(initial);
    setFormBaseline(JSON.stringify(initial));
    setDialogOpen(true);
  };

  const formDirty = dialogOpen && JSON.stringify(form) !== formBaseline;

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const saveSprint = async () => {
    const title = form.title.trim();
    if (!title) {
      flashStatus('Sprint title is required.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const capacity =
        form.capacityHours.trim() === ''
          ? undefined
          : Number(form.capacityHours);
      const payload = {
        title,
        goal: form.goal.trim() || undefined,
        projectId: form.projectId.trim() || undefined,
        startAt: form.startAt ? `${form.startAt}T00:00:00.000Z` : undefined,
        endAt: form.endAt ? `${form.endAt}T23:59:59.999Z` : undefined,
        capacityHours: Number.isFinite(capacity) ? capacity : undefined,
      };
      const result = editingId
        ? await window.mmg.sprints.update(editingId, {
            ...payload,
            projectId: form.projectId.trim() || null,
            goal: form.goal.trim() || null,
            startAt: form.startAt ? payload.startAt : null,
            endAt: form.endAt ? payload.endAt : null,
            capacityHours: Number.isFinite(capacity) ? capacity : null,
          })
        : await window.mmg.sprints.create(payload);
      if (!result.ok) {
        flashStatus(result.message ?? 'Could not save sprint.', 'error');
        return;
      }
      flashStatus(editingId ? 'Sprint updated.' : 'Sprint created.', 'success');
      closeDialog();
      await reload();
      await refresh();
      if (!editingId && result.detail?.summary?.id) {
        selectSprint(result.detail.summary.id);
      }
    } finally {
      setBusy(false);
    }
  };

  const activateSprint = async (id: string) => {
    setBusy(true);
    try {
      const result = await window.mmg.sprints.activate(id);
      flashStatus(
        result.ok ? 'Sprint activated.' : (result.reason ?? 'Could not activate.'),
        result.ok ? 'success' : 'warning',
      );
      if (result.ok) {
        await reload();
        await refresh();
        selectSprint(id);
      }
    } finally {
      setBusy(false);
    }
  };

  const completeSprint = async (id: string) => {
    setBusy(true);
    try {
      const result = await window.mmg.sprints.complete(id);
      flashStatus(
        result.ok ? 'Sprint completed.' : (result.reason ?? 'Could not complete.'),
        result.ok ? 'success' : 'warning',
      );
      if (result.ok) {
        await reload();
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const assignTask = async (taskId: string) => {
    if (!selectedId || !taskId) return;
    setBusy(true);
    try {
      const result = await window.mmg.sprints.setTaskSprint(taskId, selectedId);
      flashStatus(
        result.ok ? 'Task added to sprint.' : (result.reason ?? 'Could not assign task.'),
        result.ok ? 'success' : 'warning',
      );
      if (result.ok) {
        setAddTaskId('');
        await reload();
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const removeTask = async (taskId: string) => {
    setBusy(true);
    try {
      const result = await window.mmg.sprints.setTaskSprint(taskId, null);
      flashStatus(
        result.ok ? 'Task removed from sprint.' : (result.reason ?? 'Could not remove task.'),
        result.ok ? 'success' : 'warning',
      );
      if (result.ok) {
        await reload();
        await refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const projectTitle = (id: string) =>
    projects.find((p) => p.id === id)?.title ?? id;

  return (
    <div className="kf-root" data-testid="sprints-page">
      <PageTitle hint="Plan time-boxed sprints, assign backlog tasks, activate one sprint per project scope, and jump to Board or Calendar filtered by sprint.">
        Sprints
      </PageTitle>

      {activeSprint ? (
        <section className="kf-section" style={{ marginBottom: 12 }}>
          <div className="kf-card" data-active-sprint>
            <div className="kf-viewer-head">
              <div>
                <span className="topbar-meta">Current active sprint</span>
                <h3 style={{ margin: '4px 0 0' }}>{str(activeSprint.record.title) || activeSprint.id}</h3>
              </div>
              <button
                type="button"
                className="kf-icon-btn is-accent"
                title="Open active sprint"
                aria-label="Open active sprint"
                onClick={() => selectSprint(activeSprint.id)}
              >
                <Timer size={16} />
              </button>
            </div>
            {str(activeSprint.record.goal) ? (
              <p className="topbar-meta" style={{ marginTop: 8 }}>{str(activeSprint.record.goal)}</p>
            ) : null}
          </div>
        </section>
      ) : null}

      <div className="kf-toolbar">
        <button
          type="button"
          className="kf-icon-btn is-accent"
          title="Create sprint"
          aria-label="Create sprint"
          onClick={openCreate}
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          className="kf-icon-btn"
          title="Refresh sprints"
          aria-label="Refresh sprints"
          disabled={busy}
          onClick={() => void reload()}
        >
          <RefreshCw size={16} className={busy ? 'spin' : undefined} />
        </button>
        {paramProjectId ? (
          <span className="kf-badge" title="Filtered by project">
            Project: {projectTitle(paramProjectId)}
          </span>
        ) : null}
      </div>

      <div className="kf-browser-split">
        <div className="kf-browser">
          <div className="kf-entry-list">
            {filteredSprints.length === 0 ? (
              <p className="topbar-meta" style={{ padding: 12 }}>No sprints yet. Create one to get started.</p>
            ) : (
              filteredSprints.map((sprint) => {
                const status = sprintStatus(sprint);
                const isSelected = sprint.id === selectedId;
                const isActive = status === 'active';
                return (
                  <button
                    key={sprint.id}
                    type="button"
                    className={`kf-entry-row${isSelected ? ' is-selected' : ''}${isActive ? ' is-accent' : ''}`}
                    onClick={() => selectSprint(sprint.id)}
                  >
                    <span className="kf-entry-row-title">{str(sprint.record.title) || sprint.id}</span>
                    <span className={statusBadgeClass(status)}>{formatLabel(status)}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="kf-entry-viewer">
          {selected ? (
            <>
              <div className="kf-viewer-head">
                <p className="topbar-meta">Sprint detail</p>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {sprintStatus(selected) === 'planned' ? (
                    <button
                      type="button"
                      className="kf-icon-btn is-accent"
                      title="Activate sprint"
                      aria-label="Activate sprint"
                      disabled={busy}
                      onClick={() => void activateSprint(selected.id)}
                    >
                      <Play size={16} />
                    </button>
                  ) : null}
                  {sprintStatus(selected) === 'active' ? (
                    <button
                      type="button"
                      className="kf-icon-btn is-ok"
                      title="Complete sprint"
                      aria-label="Complete sprint"
                      disabled={busy}
                      onClick={() => void completeSprint(selected.id)}
                    >
                      <CheckCircle2 size={16} />
                    </button>
                  ) : null}
                  {sprintStatus(selected) !== 'completed' && sprintStatus(selected) !== 'archived' ? (
                    <button
                      type="button"
                      className="kf-icon-btn"
                      title="Edit sprint"
                      aria-label="Edit sprint"
                      disabled={busy}
                      onClick={() => openEdit(selected)}
                    >
                      <Pencil size={16} />
                    </button>
                  ) : null}
                  <Link
                    className="kf-icon-btn"
                    title="Open board for this sprint"
                    aria-label="Open board for this sprint"
                    to={`/boards?sprintId=${encodeURIComponent(selected.id)}`}
                  >
                    <LayoutGrid size={16} />
                  </Link>
                  <Link
                    className="kf-icon-btn"
                    title="Open Gantt for this sprint"
                    aria-label="Open Gantt for this sprint"
                    to={`/gantt?sprintId=${encodeURIComponent(selected.id)}${
                      str(selected.record.projectId)
                        ? `&projectId=${encodeURIComponent(str(selected.record.projectId))}`
                        : ''
                    }`}
                  >
                    <Waypoints size={16} />
                  </Link>
                  <Link
                    className="kf-icon-btn"
                    title="Open calendar for this sprint"
                    aria-label="Open calendar for this sprint"
                    to={`/calendar?sprintId=${encodeURIComponent(selected.id)}`}
                  >
                    <CalendarClock size={16} />
                  </Link>
                </div>
              </div>

              <h2 style={{ margin: '0 0 8px' }}>{str(selected.record.title)}</h2>
              <div className="kf-meta-strip">
                <span className={statusBadgeClass(sprintStatus(selected))}>
                  {formatLabel(sprintStatus(selected))}
                </span>
                {str(selected.record.projectId) ? (
                  <span className="kf-badge">{projectTitle(str(selected.record.projectId))}</span>
                ) : (
                  <span className="kf-badge">Library-wide</span>
                )}
                {dateSlice(selected.record.startAt) || dateSlice(selected.record.endAt) ? (
                  <span className="kf-badge">
                    {dateSlice(selected.record.startAt) || '—'} → {dateSlice(selected.record.endAt) || '—'}
                  </span>
                ) : null}
                {typeof selected.record.capacityHours === 'number' ? (
                  <span className="kf-badge">{selected.record.capacityHours}h capacity</span>
                ) : null}
              </div>

              {str(selected.record.goal) ? (
                <p className="topbar-meta" style={{ marginTop: 12 }}>{str(selected.record.goal)}</p>
              ) : null}

              <section className="kf-section" style={{ marginTop: 16 }}>
                <div className="kf-toolbar">
                  <strong>Sprint backlog</strong>
                  <span className="kf-badge">{memberTasks.length}</span>
                </div>
                {addableTasks.length > 0 ? (
                  <div className="kf-toolbar" style={{ marginTop: 8 }}>
                    <label className="form-field" style={{ marginBottom: 0, flex: 1 }}>
                      <span className="sr-only">Add task to sprint</span>
                      <select
                        className="kf-select"
                        value={addTaskId}
                        aria-label="Add task to sprint"
                        onChange={(e) => setAddTaskId(e.target.value)}
                      >
                        <option value="">Add task…</option>
                        {addableTasks.map((t) => (
                          <option key={t.id} value={t.id}>
                            {str(t.record.title) || t.id}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="kf-icon-btn is-accent"
                      title="Add selected task"
                      aria-label="Add selected task"
                      disabled={!addTaskId || busy}
                      onClick={() => void assignTask(addTaskId)}
                    >
                      <UserPlus size={16} />
                    </button>
                  </div>
                ) : null}
                <div className="kf-entry-list" style={{ marginTop: 8 }}>
                  {memberTasks.length === 0 ? (
                    <p className="topbar-meta">No tasks in this sprint yet.</p>
                  ) : (
                    memberTasks.map((t) => (
                      <div key={t.id} className="kf-entry-row" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ flex: 1, minWidth: 0 }}>{str(t.record.title) || t.id}</span>
                        <span className="kf-badge">{formatLabel(str(t.record.status))}</span>
                        {sprintStatus(selected) === 'planned' || sprintStatus(selected) === 'active' ? (
                          <button
                            type="button"
                            className="kf-icon-btn is-danger"
                            title="Remove from sprint"
                            aria-label="Remove from sprint"
                            disabled={busy}
                            onClick={() => void removeTask(t.id)}
                          >
                            <UserMinus size={16} />
                          </button>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              </section>
            </>
          ) : (
            <p className="topbar-meta" style={{ padding: 16 }}>Select a sprint to manage its backlog and lifecycle.</p>
          )}
        </div>
      </div>

      {dialogOpen ? (
        <ModalBackdrop
          onClose={closeDialog}
          allowBackdropDismiss={!formDirty}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <div
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={editingId ? 'Edit sprint' : 'Create sprint'}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ marginTop: 0 }}>{editingId ? 'Edit sprint' : 'Create sprint'}</h3>
            <div className="form-stack">
              <label className="form-field">
                <span>Title</span>
                <input
                  className="kf-input"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  autoFocus
                />
              </label>
              <label className="form-field">
                <span>Goal</span>
                <textarea
                  className="kf-input"
                  rows={3}
                  value={form.goal}
                  onChange={(e) => setForm((f) => ({ ...f, goal: e.target.value }))}
                />
              </label>
              <label className="form-field">
                <span>Project</span>
                <select
                  className="kf-select"
                  value={form.projectId}
                  onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value }))}
                >
                  <option value="">Library-wide (no project)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title ?? p.id}
                    </option>
                  ))}
                </select>
              </label>
              <div style={{ display: 'flex', gap: 12 }}>
                <label className="form-field" style={{ flex: 1 }}>
                  <span>Start</span>
                  <input
                    type="date"
                    className="kf-input"
                    value={form.startAt}
                    onChange={(e) => setForm((f) => ({ ...f, startAt: e.target.value }))}
                  />
                </label>
                <label className="form-field" style={{ flex: 1 }}>
                  <span>End</span>
                  <input
                    type="date"
                    className="kf-input"
                    value={form.endAt}
                    onChange={(e) => setForm((f) => ({ ...f, endAt: e.target.value }))}
                  />
                </label>
              </div>
              <label className="form-field">
                <span>Capacity (hours, advisory)</span>
                <input
                  type="number"
                  className="kf-input"
                  min={0}
                  step={0.5}
                  value={form.capacityHours}
                  onChange={(e) => setForm((f) => ({ ...f, capacityHours: e.target.value }))}
                />
              </label>
            </div>
            <div className="modal-actions" style={{ marginTop: 16, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={closeDialog} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="btn primary" disabled={busy} onClick={() => void saveSprint()}>
                {busy ? 'Saving…' : editingId ? 'Save' : 'Create'}
              </button>
            </div>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}