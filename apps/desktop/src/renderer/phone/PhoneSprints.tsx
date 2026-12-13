import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  ChevronRight,
  Play,
  Plus,
  RefreshCw,
  UserMinus,
  Waypoints,
  X,
} from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useModuleMemory } from '../hooks/useModuleMemory';
import type { SprintRecordDto, TaskRecordDto } from '../../shared/contracts';
import { ModalBackdrop, blockedDismissMessage } from '../components/ModalBackdrop';
import { flashStatus } from '../state/statusBar';
import { phoneBoardDeepLink } from './phoneWorkDeepLinks';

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

export function PhoneSprints() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramSprintId = searchParams.get('sprintId');
  const [sprints, setSprints] = useState<SprintRecordDto[]>([]);
  const [tasks, setTasks] = useState<TaskRecordDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [phoneSprintsMemory, updatePhoneSprintsMemory] = useModuleMemory<{
    selectedId: string | null;
  }>('phone.sprints', { selectedId: null });
  const consumedParamSprintRef = useRef<string | null>(null);
  const pendingParamSprint = consumedParamSprintRef.current !== (paramSprintId ?? '') ? paramSprintId : null;
  const selectedId = pendingParamSprint ?? phoneSprintsMemory.selectedId;
  const setSelectedId = useCallback(
    (next: string | null) => {
      consumedParamSprintRef.current = paramSprintId ?? '';
      updatePhoneSprintsMemory({ selectedId: next });
      setSearchParams((prev) => {
        if (!prev.has('sprintId') && !next) return prev;
        if (prev.get('sprintId') === next) return prev;
        const updated = new URLSearchParams(prev);
        if (next) updated.set('sprintId', next);
        else updated.delete('sprintId');
        return updated;
      }, { replace: true });
    },
    [paramSprintId, updatePhoneSprintsMemory, setSearchParams],
  );
  useEffect(() => {
    const key = paramSprintId ?? '';
    if (consumedParamSprintRef.current === key) return;
    consumedParamSprintRef.current = key;
    if (paramSprintId) updatePhoneSprintsMemory({ selectedId: paramSprintId });
  }, [paramSprintId, updatePhoneSprintsMemory]);
  const resetAt = (location.state as { resetModule?: boolean; resetAt?: number } | null)?.resetAt;
  useEffect(() => {
    if (resetAt) setSelectedId(null);
  }, [resetAt, setSelectedId]);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [busy, setBusy] = useState(false);
  const [pickerTaskId, setPickerTaskId] = useState('');

  const createDirty = createOpen && Boolean(title.trim() || goal.trim() || startAt || endAt);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sprintListed, taskListed] = await Promise.all([
        window.mmg?.sprints?.list?.() ?? [],
        window.mmg?.tasks?.list?.() ?? [],
      ]);
      setSprints(Array.isArray(sprintListed) ? sprintListed : []);
      setTasks(Array.isArray(taskListed) ? taskListed : []);
    } catch {
      setSprints([]);
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeSprint = useMemo(
    () => sprints.find((s) => sprintStatus(s) === 'active') ?? null,
    [sprints],
  );

  const sorted = useMemo(
    () =>
      [...sprints].sort((a, b) => {
        const sa = sprintStatus(a);
        const sb = sprintStatus(b);
        if (sa === 'active' && sb !== 'active') return -1;
        if (sb === 'active' && sa !== 'active') return 1;
        return str(b.record.endAt).localeCompare(str(a.record.endAt));
      }),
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

  const pickerTasks = useMemo(() => {
    if (!selectedId || !selected) return [];
    const st = sprintStatus(selected);
    if (st !== 'planned' && st !== 'active') return [];
    return tasks.filter((t) => str(t.record.sprintId) !== selectedId);
  }, [selected, selectedId, tasks]);

  const openCreate = () => {
    setTitle('');
    setGoal('');
    setStartAt(new Date().toISOString().slice(0, 10));
    setEndAt('');
    setCreateOpen(true);
  };

  const createSprint = async () => {
    const t = title.trim();
    if (!t) {
      flashStatus('Title is required.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const result = await window.mmg?.sprints?.create?.({
        title: t,
        goal: goal.trim() || undefined,
        startAt: startAt ? `${startAt}T00:00:00.000Z` : undefined,
        endAt: endAt ? `${endAt}T23:59:59.999Z` : undefined,
      });
      if (!result || !result.ok) {
        flashStatus(result?.message ?? 'Could not create sprint.', 'warning');
        return;
      }
      flashStatus('Sprint created.', 'success');
      setCreateOpen(false);
      await load();
      const id = result.detail?.summary?.id;
      if (id) setSelectedId(id);
    } finally {
      setBusy(false);
    }
  };

  const activate = async (id: string) => {
    setBusy(true);
    try {
      const result = await window.mmg?.sprints?.activate?.(id);
      flashStatus(
        result?.ok ? 'Sprint activated.' : (result?.reason ?? 'Could not activate.'),
        result?.ok ? 'success' : 'warning',
      );
      if (result?.ok) await load();
    } finally {
      setBusy(false);
    }
  };

  const complete = async (id: string) => {
    setBusy(true);
    try {
      const result = await window.mmg?.sprints?.complete?.(id);
      flashStatus(
        result?.ok ? 'Sprint completed.' : (result?.reason ?? 'Could not complete.'),
        result?.ok ? 'success' : 'warning',
      );
      if (result?.ok) await load();
    } finally {
      setBusy(false);
    }
  };

  const addTask = async () => {
    if (!selectedId || !pickerTaskId) return;
    setBusy(true);
    try {
      const result = await window.mmg?.sprints?.setTaskSprint?.(pickerTaskId, selectedId);
      flashStatus(
        result?.ok ? 'Task added.' : (result?.reason ?? 'Could not add task.'),
        result?.ok ? 'success' : 'warning',
      );
      if (result?.ok) {
        setPickerTaskId('');
        await load();
      }
    } finally {
      setBusy(false);
    }
  };

  const removeTask = async (taskId: string) => {
    setBusy(true);
    try {
      const result = await window.mmg?.sprints?.setTaskSprint?.(taskId, null);
      flashStatus(
        result?.ok ? 'Task removed.' : (result?.reason ?? 'Could not remove.'),
        result?.ok ? 'success' : 'warning',
      );
      if (result?.ok) await load();
    } finally {
      setBusy(false);
    }
  };

  if (selected) {
    const status = sprintStatus(selected);
    return (
      <div className="phone-screen" data-testid="phone-sprint-detail">
        <div className="phone-detail-bar">
          <button type="button" className="phone-back-btn" onClick={() => setSelectedId(null)}>
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>
          <span className={`kf-badge${status === 'active' ? ' is-accent' : ''}`}>{status.replace('_', ' ')}</span>
        </div>

        <div className="phone-card">
          <h3 style={{ margin: '0 0 8px' }}>{str(selected.record.title)}</h3>
          {str(selected.record.goal) ? (
            <p className="phone-item-sub">{str(selected.record.goal)}</p>
          ) : null}
          <div className="phone-pill-wrap" style={{ marginTop: 8 }}>
            {dateSlice(selected.record.startAt) ? (
              <span className="kf-badge">{dateSlice(selected.record.startAt)}</span>
            ) : null}
            {dateSlice(selected.record.endAt) ? (
              <span className="kf-badge">→ {dateSlice(selected.record.endAt)}</span>
            ) : null}
          </div>
          <div className="phone-toolbar-row" style={{ marginTop: 12 }}>
            {status === 'planned' ? (
              <button
                type="button"
                className="kf-icon-btn is-accent"
                title="Activate sprint"
                aria-label="Activate sprint"
                disabled={busy}
                onClick={() => void activate(selected.id)}
              >
                <Play size={16} />
              </button>
            ) : null}
            {status === 'active' ? (
              <button
                type="button"
                className="kf-icon-btn is-ok"
                title="Complete sprint"
                aria-label="Complete sprint"
                disabled={busy}
                onClick={() => void complete(selected.id)}
              >
                <CheckCircle2 size={16} />
              </button>
            ) : null}
            <button
              type="button"
              className="kf-icon-btn"
              title="Open Board for this sprint"
              aria-label="Open Board for this sprint"
              onClick={() =>
                navigate(
                  phoneBoardDeepLink({
                    sprintId: selected.id,
                    projectId: str(selected.record.projectId) || undefined,
                  }),
                )
              }
            >
              <Briefcase size={16} />
            </button>
            <button
              type="button"
              className="kf-icon-btn"
              title="Open Gantt for this sprint"
              aria-label="Open Gantt for this sprint"
              onClick={() => {
                const params = new URLSearchParams();
                params.set('sprintId', selected.id);
                const projectId = str(selected.record.projectId);
                if (projectId) params.set('projectId', projectId);
                navigate(`/phone/gantt?${params.toString()}`);
              }}
            >
              <Waypoints size={16} />
            </button>
          </div>
        </div>

        <section className="phone-card">
          <div className="phone-card-head">
            <div className="phone-card-title">Sprint tasks</div>
            <span className="kf-badge">{memberTasks.length}</span>
          </div>
          {pickerTasks.length > 0 ? (
            <div className="phone-toolbar-row" style={{ marginBottom: 8 }}>
              <select
                className="kf-select"
                style={{ flex: 1 }}
                value={pickerTaskId}
                aria-label="Task to add"
                onChange={(e) => setPickerTaskId(e.target.value)}
              >
                <option value="">Add task…</option>
                {pickerTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {str(t.record.title) || t.id}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="kf-icon-btn is-accent"
                title="Add task"
                aria-label="Add task"
                disabled={!pickerTaskId || busy}
                onClick={() => void addTask()}
              >
                <Plus size={16} />
              </button>
            </div>
          ) : null}
          {memberTasks.length === 0 ? (
            <p className="phone-muted">No tasks in this sprint.</p>
          ) : (
            <div className="phone-list">
              {memberTasks.map((t) => (
                <div key={t.id} className="phone-tap-row" style={{ cursor: 'default' }}>
                  <span className="phone-tap-row-text">
                    <span className="phone-tap-row-title">{str(t.record.title) || t.id}</span>
                    <span className="phone-tap-row-meta">{str(t.record.status).replace('_', ' ')}</span>
                  </span>
                  {status === 'planned' || status === 'active' ? (
                    <button
                      type="button"
                      className="kf-icon-btn is-danger"
                      title="Remove from sprint"
                      aria-label="Remove from sprint"
                      disabled={busy}
                      onClick={() => void removeTask(t.id)}
                    >
                      <UserMinus size={15} />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="phone-screen" data-testid="phone-sprints">
      <div className="phone-toolbar-row">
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
          title="Refresh"
          aria-label="Refresh"
          onClick={() => void load()}
        >
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
        </button>
      </div>

      {activeSprint ? (
        <section className="phone-card" style={{ marginBottom: 10 }}>
          <div className="phone-card-head">
            <div className="phone-card-title">Active sprint</div>
            <span className="kf-badge is-accent">active</span>
          </div>
          <button
            type="button"
            className="phone-tap-row"
            onClick={() => setSelectedId(activeSprint.id)}
          >
            <span className="phone-tap-row-text">
              <span className="phone-tap-row-title">{str(activeSprint.record.title)}</span>
              {str(activeSprint.record.goal) ? (
                <span className="phone-tap-row-meta">{str(activeSprint.record.goal).slice(0, 80)}</span>
              ) : null}
            </span>
            <ChevronRight size={15} className="phone-muted" />
          </button>
        </section>
      ) : null}

      <section className="phone-card">
        <div className="phone-card-head">
          <div className="phone-card-title">All sprints</div>
          <span className="kf-badge">{sorted.length}</span>
        </div>
        {loading && sorted.length === 0 ? (
          <p className="phone-muted">Loading…</p>
        ) : sorted.length === 0 ? (
          <p className="phone-muted">No sprints yet.</p>
        ) : (
          <div className="phone-list">
            {sorted.map((sprint) => {
              const status = sprintStatus(sprint);
              return (
                <button
                  key={sprint.id}
                  type="button"
                  className="phone-tap-row"
                  onClick={() => setSelectedId(sprint.id)}
                >
                  <span className="phone-tap-row-text">
                    <span className="phone-tap-row-title">{str(sprint.record.title) || sprint.id}</span>
                    <span className="phone-tap-row-meta">
                      {status}
                      {dateSlice(sprint.record.endAt) ? ` · ends ${dateSlice(sprint.record.endAt)}` : ''}
                    </span>
                  </span>
                  <ChevronRight size={15} className="phone-muted" />
                </button>
              );
            })}
          </div>
        )}
      </section>

      {createOpen ? (
        <ModalBackdrop
          onClose={() => setCreateOpen(false)}
          allowBackdropDismiss={!createDirty}
          onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
        >
          <div
            className="phone-drawer-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Create sprint"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="phone-card-head" style={{ marginBottom: 12 }}>
              <strong>New sprint</strong>
              <button
                type="button"
                className="kf-icon-btn"
                aria-label="Close"
                onClick={() => setCreateOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <label className="form-field">
              <span>Title</span>
              <input
                className="kf-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="form-field">
              <span>Goal</span>
              <textarea
                className="kf-input"
                rows={2}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
              />
            </label>
            <label className="form-field">
              <span>Start</span>
              <input
                type="date"
                className="kf-input"
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
              />
            </label>
            <label className="form-field">
              <span>End</span>
              <input
                type="date"
                className="kf-input"
                value={endAt}
                onChange={(e) => setEndAt(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn primary phone-full-btn"
              style={{ marginTop: 12 }}
              disabled={busy}
              onClick={() => void createSprint()}
            >
              {busy ? 'Creating…' : 'Create sprint'}
            </button>
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}