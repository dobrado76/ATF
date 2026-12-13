import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, ListChecks, Plus, X } from 'lucide-react';
import { addGanttDays, type GanttUndatedRow } from '@mmg/domain/gantt';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { formatLabel } from '../../lib/formatLabel';
import { flashStatus } from '../../state/statusBar';

type AddMode = 'existing' | 'new';

/** Only reset modal form fields on a closed -> open transition (never on background data reloads while open). */
export function shouldResetAddTaskModal(wasOpen: boolean, isOpen: boolean): boolean {
  return !wasOpen && isOpen;
}

/** Resolve the sprint selector value when picking an unscheduled task, falling back to `defaultSprintId`. */
export function resolveSelectedTaskSprintId(taskSprintId: string, defaultSprintId: string): string {
  return taskSprintId || defaultSprintId;
}

export function GanttAddTaskModal({
  open,
  onClose,
  unscheduledTasks,
  projects,
  sprints,
  defaultProjectId = '',
  defaultSprintId = '',
  defaultStartDay,
  busy = false,
  isPhone = false,
  onScheduleExisting,
  onCreateNew,
}: {
  open: boolean;
  onClose: () => void;
  unscheduledTasks: readonly GanttUndatedRow[];
  projects: readonly { id: string; title?: string }[];
  sprints: readonly { id: string; title?: string; status?: string; projectId?: string }[];
  defaultProjectId?: string;
  defaultSprintId?: string;
  defaultStartDay: string;
  busy?: boolean;
  isPhone?: boolean;
  onScheduleExisting: (input: {
    taskId: string;
    startDay: string;
    endDay: string;
    sprintId: string;
    isMilestone?: boolean;
  }) => Promise<boolean>;
  onCreateNew: (input: {
    title: string;
    startDay: string;
    endDay: string;
    projectId: string;
    sprintId: string;
    status: string;
    isMilestone?: boolean;
  }) => Promise<boolean>;
}) {
  const safeDefaultStart = /^\d{4}-\d{2}-\d{2}$/.test(defaultStartDay)
    ? defaultStartDay
    : new Date().toISOString().slice(0, 10);
  const safeDefaultEnd = addGanttDays(safeDefaultStart, 2);

  const [mode, setMode] = useState<AddMode>('existing');
  const [search, setSearch] = useState('');
  const [filterProjectId, setFilterProjectId] = useState(defaultProjectId);
  const [filterSprintId, setFilterSprintId] = useState(defaultSprintId);
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [startDay, setStartDay] = useState(safeDefaultStart);
  const [endDay, setEndDay] = useState(safeDefaultEnd);
  const [isMilestone, setIsMilestone] = useState(false);
  const [assignSprintId, setAssignSprintId] = useState(defaultSprintId);

  const [newTitle, setNewTitle] = useState('');
  const [newProjectId, setNewProjectId] = useState(defaultProjectId);
  const [newSprintId, setNewSprintId] = useState(defaultSprintId);
  const [newStatus, setNewStatus] = useState('planned');
  const wasOpenRef = useRef(false);

  // Reset fields ONLY on closed -> open transition so background reloads never wipe in-progress edits
  useEffect(() => {
    const justOpened = shouldResetAddTaskModal(wasOpenRef.current, open);
    wasOpenRef.current = open;
    if (!justOpened) return;
    const nextStart = /^\d{4}-\d{2}-\d{2}$/.test(defaultStartDay)
      ? defaultStartDay
      : new Date().toISOString().slice(0, 10);
    setMode(unscheduledTasks.length > 0 ? 'existing' : 'new');
    setSearch('');
    setFilterProjectId(defaultProjectId);
    setFilterSprintId(defaultSprintId);
    setSelectedTaskId('');
    setStartDay(nextStart);
    setEndDay(addGanttDays(nextStart, 2));
    setIsMilestone(false);
    setAssignSprintId(defaultSprintId);
    setNewTitle('');
    setNewProjectId(defaultProjectId);
    setNewSprintId(defaultSprintId);
    setNewStatus('planned');
  }, [defaultProjectId, defaultSprintId, defaultStartDay, open, unscheduledTasks.length]);

  const filteredExisting = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unscheduledTasks.filter((t) => {
      if (t.status === 'completed') return false;
      if (filterProjectId && t.projectId !== filterProjectId) return false;
      if (filterSprintId && t.sprintId !== filterSprintId) return false;
      if (q && !`${t.title} ${t.status}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [filterProjectId, filterSprintId, search, unscheduledTasks]);

  const dirty =
    mode === 'new'
      ? newTitle.trim().length > 0
      : selectedTaskId.length > 0 || search.trim().length > 0;

  if (!open) return null;

  const handleSubmitExisting = async () => {
    if (!selectedTaskId) {
      flashStatus('Select an unscheduled task first.', 'warning');
      return;
    }
    const effectiveEnd = isMilestone ? startDay : endDay;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDay) || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveEnd)) {
      flashStatus('Start and end dates are required (YYYY-MM-DD).', 'warning');
      return;
    }
    const ok = await onScheduleExisting({
      taskId: selectedTaskId,
      startDay,
      endDay: effectiveEnd,
      sprintId: assignSprintId,
      isMilestone,
    });
    if (ok) onClose();
  };

  const handleSubmitNew = async () => {
    const title = newTitle.trim();
    if (!title) {
      flashStatus('Task title is required.', 'warning');
      return;
    }
    const effectiveEnd = isMilestone ? startDay : endDay;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDay) || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveEnd)) {
      flashStatus('Start and end dates are required (YYYY-MM-DD).', 'warning');
      return;
    }
    const ok = await onCreateNew({
      title,
      startDay,
      endDay: effectiveEnd,
      projectId: newProjectId,
      sprintId: newSprintId,
      status: newStatus,
      isMilestone,
    });
    if (ok) onClose();
  };

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!dirty}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div
        className={`modal-dialog gantt-add-modal${isPhone ? ' phone-sheet' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="gantt-add-task-title"
        data-testid="gantt-add-task-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="kf-viewer-head">
          <h2 id="gantt-add-task-title" style={{ margin: 0, fontSize: 16 }}>
            Add Task to Gantt
          </h2>
          <button
            type="button"
            className="kf-icon-btn"
            title="Close"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="kf-subnav" role="tablist" aria-label="Add task mode" style={{ marginTop: 10 }}>
          <button
            type="button"
            role="tab"
            className={`kf-subnav-btn${mode === 'existing' ? ' is-active' : ''}`}
            aria-selected={mode === 'existing'}
            data-testid="gantt-add-tab-existing"
            onClick={() => setMode('existing')}
          >
            <ListChecks size={14} aria-hidden />
            <span>Schedule Existing ({unscheduledTasks.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            className={`kf-subnav-btn${mode === 'new' ? ' is-active' : ''}`}
            aria-selected={mode === 'new'}
            data-testid="gantt-add-tab-new"
            onClick={() => setMode('new')}
          >
            <Plus size={14} aria-hidden />
            <span>Create New</span>
          </button>
        </div>

        {mode === 'existing' ? (
          <div className="gantt-add-modal-body" data-testid="gantt-add-existing-pane">
            <div className="gantt-add-filter-row">
              <input
                type="search"
                className="kf-input"
                placeholder="Search unscheduled tasks…"
                aria-label="Search unscheduled tasks"
                data-testid="gantt-add-existing-search"
                value={search}
                onChange={(e) => setSearch(e.currentTarget.value)}
              />
              {projects.length > 0 ? (
                <select
                  className="kf-select"
                  value={filterProjectId}
                  aria-label="Filter by project"
                  data-testid="gantt-add-existing-project"
                  onChange={(e) => setFilterProjectId(e.currentTarget.value)}
                >
                  <option value="">All Projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title || p.id}
                    </option>
                  ))}
                </select>
              ) : null}
              {sprints.length > 0 ? (
                <select
                  className="kf-select"
                  value={filterSprintId}
                  aria-label="Filter by sprint"
                  data-testid="gantt-add-existing-sprint"
                  onChange={(e) => setFilterSprintId(e.currentTarget.value)}
                >
                  <option value="">All Sprints</option>
                  {sprints.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title || s.id}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            <div className="gantt-add-existing-list" data-testid="gantt-add-existing-list">
              {filteredExisting.length === 0 ? (
                <p className="topbar-meta" style={{ padding: 10, margin: 0 }}>
                  No matching unscheduled tasks. Switch to <strong>Create New</strong> to add one.
                </p>
              ) : (
                filteredExisting.map((t) => {
                  const selected = selectedTaskId === t.taskId;
                  return (
                    <button
                      key={t.taskId}
                      type="button"
                      className={`gantt-add-existing-row${selected ? ' is-selected' : ''}`}
                      data-testid={`gantt-add-existing-item-${t.taskId}`}
                      aria-pressed={selected}
                      onClick={() => {
                        setSelectedTaskId(t.taskId);
                        setAssignSprintId(resolveSelectedTaskSprintId(t.sprintId, defaultSprintId));
                        setIsMilestone(Boolean(t.isMilestone));
                      }}
                    >
                      <span className="gantt-add-existing-title">{t.title}</span>
                      <span className="kf-badge is-muted">{formatLabel(t.status)}</span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="gantt-add-dates-row">
              <label className="form-field" style={{ marginBottom: 0 }}>
                <span>{isMilestone ? 'Milestone date' : 'Start date'}</span>
                <input
                  type="date"
                  className="kf-input"
                  value={startDay}
                  aria-label={isMilestone ? 'Schedule milestone date' : 'Schedule start date'}
                  data-testid="gantt-add-start"
                  onChange={(e) => setStartDay(e.currentTarget.value)}
                />
              </label>
              {!isMilestone ? (
                <label className="form-field" style={{ marginBottom: 0 }}>
                  <span>End date</span>
                  <input
                    type="date"
                    className="kf-input"
                    value={endDay}
                    aria-label="Schedule end date"
                    data-testid="gantt-add-end"
                    onChange={(e) => setEndDay(e.currentTarget.value)}
                  />
                </label>
              ) : null}
              <label className="form-field" style={{ marginBottom: 0 }}>
                <span>Sprint (optional)</span>
                <select
                  className="kf-select"
                  value={assignSprintId}
                  aria-label="Assign sprint"
                  data-testid="gantt-add-sprint"
                  onChange={(e) => setAssignSprintId(e.currentTarget.value)}
                >
                  <option value="">No sprint</option>
                  {sprints.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title || s.id}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="form-field reminder-preset-option" style={{ marginTop: 8, marginBottom: 0 }}>
              <input
                type="checkbox"
                checked={isMilestone}
                data-testid="gantt-add-milestone"
                onChange={(e) => setIsMilestone(e.currentTarget.checked)}
              />
              <span>Milestone (single-date diamond marker)</span>
            </label>

            <div className="kf-card-action-bar" style={{ marginTop: 14 }}>
              <div className="kf-card-actions-left">
                <button
                  type="button"
                  className="btn primary"
                  data-testid="gantt-add-submit-existing"
                  disabled={busy || !selectedTaskId}
                  onClick={() => void handleSubmitExisting()}
                >
                  <CalendarPlus size={14} aria-hidden />
                  <span>Schedule on Gantt</span>
                </button>
              </div>
              <div className="kf-card-actions-right">
                <button type="button" className="btn" onClick={onClose}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="gantt-add-modal-body" data-testid="gantt-add-new-pane">
            <label className="form-field">
              <span>Title</span>
              <input
                type="text"
                className="kf-input"
                placeholder="e.g. Finalize 2027 roadmap"
                aria-label="New task title"
                data-testid="gantt-add-new-title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.currentTarget.value)}
              />
            </label>

            <div className="gantt-add-dates-row">
              <label className="form-field" style={{ marginBottom: 0 }}>
                <span>{isMilestone ? 'Milestone date' : 'Start date'}</span>
                <input
                  type="date"
                  className="kf-input"
                  value={startDay}
                  aria-label={isMilestone ? 'New milestone date' : 'New task start date'}
                  data-testid="gantt-add-new-start"
                  onChange={(e) => setStartDay(e.currentTarget.value)}
                />
              </label>
              {!isMilestone ? (
                <label className="form-field" style={{ marginBottom: 0 }}>
                  <span>End date</span>
                  <input
                    type="date"
                    className="kf-input"
                    value={endDay}
                    aria-label="New task end date"
                    data-testid="gantt-add-new-end"
                    onChange={(e) => setEndDay(e.currentTarget.value)}
                  />
                </label>
              ) : null}
              <label className="form-field" style={{ marginBottom: 0 }}>
                <span>Status</span>
                <select
                  className="kf-select"
                  value={newStatus}
                  aria-label="New task status"
                  data-testid="gantt-add-new-status"
                  onChange={(e) => setNewStatus(e.currentTarget.value)}
                >
                  <option value="planned">Planned</option>
                  <option value="in_progress">In Progress</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="backlog">Backlog</option>
                </select>
              </label>
            </div>

            <label className="form-field reminder-preset-option" style={{ marginTop: 8, marginBottom: 0 }}>
              <input
                type="checkbox"
                checked={isMilestone}
                data-testid="gantt-add-new-milestone"
                onChange={(e) => setIsMilestone(e.currentTarget.checked)}
              />
              <span>Milestone (single-date diamond marker)</span>
            </label>

            <div className="gantt-add-dates-row" style={{ marginTop: 10 }}>
              <label className="form-field" style={{ marginBottom: 0 }}>
                <span>Project (optional)</span>
                <select
                  className="kf-select"
                  value={newProjectId}
                  aria-label="New task project"
                  data-testid="gantt-add-new-project"
                  onChange={(e) => setNewProjectId(e.currentTarget.value)}
                >
                  <option value="">No project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title || p.id}
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field" style={{ marginBottom: 0 }}>
                <span>Sprint (optional)</span>
                <select
                  className="kf-select"
                  value={newSprintId}
                  aria-label="New task sprint"
                  data-testid="gantt-add-new-sprint"
                  onChange={(e) => setNewSprintId(e.currentTarget.value)}
                >
                  <option value="">No sprint</option>
                  {sprints.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title || s.id}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="kf-card-action-bar" style={{ marginTop: 14 }}>
              <div className="kf-card-actions-left">
                <button
                  type="button"
                  className="btn primary"
                  data-testid="gantt-add-submit-new"
                  disabled={busy || !newTitle.trim()}
                  onClick={() => void handleSubmitNew()}
                >
                  <Plus size={14} aria-hidden />
                  <span>Create &amp; Schedule</span>
                </button>
              </div>
              <div className="kf-card-actions-right">
                <button type="button" className="btn" onClick={onClose}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ModalBackdrop>
  );
}
