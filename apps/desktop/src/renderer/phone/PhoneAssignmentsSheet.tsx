import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, ClipboardList, GripVertical, Pencil, Play, ShieldAlert, Trash2, X } from 'lucide-react';
import { isAssignmentAmendable } from '@mmg/domain/workforce/amendAssignment';
import { assigneeDefaultsToToolLoop } from '@mmg/domain/workforce/assignmentRouting';
import { employeeLabel } from '@mmg/domain/workforce/labels';
import { qaAutoMergedTasks } from '@mmg/domain/workforce/qaAutoApproval';
import { ModalBackdrop, blockedDismissMessage } from '../components/ModalBackdrop';
import { QaLoopBadge } from '../components/QaLoopBadge';
import {
  openAssignmentsFor,
  statusBandForAssignment,
  type DeskTaskRow,
} from '../modules/workforce/assignmentQueue';
import type { QueuedEmployeeIntent, QueuedEngineeringJob } from '../modules/workforce/QueueInspectorDialog';
export type { QueuedEmployeeIntent, QueuedEngineeringJob };
import { flashStatus } from '../state/statusBar';

export type PhoneAssignmentDesk = {
  snapshot: {
    employees: Array<{
      id: string;
      title?: string;
      name?: string;
      status?: string;
      positionId?: string;
      allowedCapabilities?: string[];
    }>;
    positions?: Array<{ id: string; title?: string }>;
    intents?: QueuedEmployeeIntent[];
    tasks: Array<DeskTaskRow & {
      status?: string;
      assignment?: {
        assigneeEmployeeId?: string;
        lifecycle?: string;
        queueOrder?: number;
        workKind?: string;
        acceptanceCriteria?: string;
        evidence?: Array<{ kind: string; ref: string; note?: string }>;
      };
    }>;
  };
  engineering?: {
    running?: string[];
    queued?: string[];
    queuedJobs?: QueuedEngineeringJob[];
    blockedBy?: {
      taskId: string;
      title: string;
      lifecycle: string;
      reason: string;
    };
  };
};

export type PhoneAssignmentRow = {
  id: string;
  title: string;
  state: string;
  employeeId: string;
  employeeName: string;
  band: number;
  awaitingReview: boolean;
  canResume: boolean;
  canEditQueuedJob: boolean;
  criteria?: string;
  feedback?: string;
  /** Assignment evidence, used for the QA tier / verdict badge. */
  evidence?: Array<{ kind: string; ref: string; note?: string }>;
};

export type PhoneQueuedIntentRow = QueuedEmployeeIntent & {
  employeeName: string;
};

/**
 * Pure helper: open assignments across one employee or the entire team,
 * matching Desktop Workforce -> Assignments ordering (status-banded FIFO).
 */
export function collectPhoneAssignments(
  desk: PhoneAssignmentDesk,
  employeeId?: string,
): PhoneAssignmentRow[] {
  const engineering = {
    running: desk.engineering?.running ?? [],
    queued: desk.engineering?.queued ?? [],
  };
  const positions = desk.snapshot.positions ?? [];
  const employees = (desk.snapshot.employees ?? []).filter((e) => e.status !== 'disabled');
  const targets = employeeId ? employees.filter((e) => e.id === employeeId) : employees;
  const tasksById = new Map((desk.snapshot.tasks ?? []).map((t) => [t.id, t]));
  const queuedJobsById = new Map((desk.engineering?.queuedJobs ?? []).map((j) => [j.taskId, j]));
  const rows: PhoneAssignmentRow[] = [];
  const seen = new Set<string>();

  for (const emp of targets) {
    const pos = positions.find((p) => p.id === emp.positionId);
    const label = employeeLabel(emp, pos?.title);
    const list = openAssignmentsFor({
      employeeId: emp.id,
      libraryTasks: [],
      deskTasks: desk.snapshot.tasks ?? [],
      engineering,
    });
    for (const item of list) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const raw = tasksById.get(item.id);
      const queuedJob = queuedJobsById.get(item.id);
      const awaitingReview = raw?.assignment?.lifecycle === 'awaiting_review';
      const isRunning = engineering.running.includes(item.id);
      const isQueued = engineering.queued.includes(item.id) || Boolean(queuedJob);
      const canEditQueuedJob = Boolean(
        isQueued
        && !isRunning
        && isAssignmentAmendable(raw?.assignment?.lifecycle, { isRunning, isQueued }),
      );
      const band = statusBandForAssignment(
        { id: item.id, status: raw?.status, assignment: raw?.assignment },
        engineering,
      );
      rows.push({
        id: item.id,
        title: item.title,
        state: item.state,
        employeeId: emp.id,
        employeeName: label,
        band,
        awaitingReview,
        canResume: !isRunning && !isQueued && !awaitingReview,
        canEditQueuedJob,
        criteria: queuedJob?.criteria ?? raw?.assignment?.acceptanceCriteria,
        feedback: queuedJob?.feedback,
        ...(raw?.assignment?.evidence ? { evidence: raw.assignment.evidence } : {}),
      });
    }
  }
  return rows;
}

/**
 * Pure helper: queued employee follow-up intents across one employee or the entire team.
 */
export function collectPhoneQueuedIntents(
  desk: PhoneAssignmentDesk | null | undefined,
  employeeId?: string,
): PhoneQueuedIntentRow[] {
  if (!desk?.snapshot?.intents?.length) return [];
  const positions = desk.snapshot.positions ?? [];
  const employees = desk.snapshot.employees ?? [];
  const empName = (id: string): string => {
    const emp = employees.find((item) => item.id === id);
    if (!emp) return id;
    const pos = positions.find((item) => item.id === emp.positionId);
    return employeeLabel(emp, pos?.title);
  };
  return desk.snapshot.intents
    .filter((intent) => intent.state === 'queued' && (!employeeId || intent.employeeId === employeeId))
    .slice()
    .sort((a, b) => a.employeeId.localeCompare(b.employeeId) || a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
    .map((intent) => ({
      ...intent,
      employeeName: empName(intent.employeeId),
    }));
}

/**
 * Pure helper: compute the reordered task-id list for an employee when dragging
 * `sourceId` onto `targetId` within the same status band.
 */
export function reorderSameBandIds(
  rows: readonly Pick<PhoneAssignmentRow, 'id' | 'employeeId' | 'band'>[],
  sourceId: string,
  targetId: string,
): { employeeId: string; orderedTaskIds: string[] } | null {
  if (!sourceId || !targetId || sourceId === targetId) return null;
  const source = rows.find((item) => item.id === sourceId);
  const target = rows.find((item) => item.id === targetId);
  if (!source || !target) return null;
  if (source.employeeId !== target.employeeId) return null;
  if (source.band !== target.band) return null;
  const employeeOrder = rows
    .filter((item) => item.employeeId === source.employeeId)
    .map((item) => item.id);
  const fromIndex = employeeOrder.indexOf(sourceId);
  const toIndex = employeeOrder.indexOf(targetId);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return null;
  const reordered = employeeOrder.slice();
  reordered.splice(fromIndex, 1);
  reordered.splice(toIndex, 0, sourceId);
  return { employeeId: source.employeeId, orderedTaskIds: reordered };
}

/**
 * Pure helper: compute step-by-step `reorderIntent` calls when dragging
 * `sourceId` onto `targetId` within the same employee's queued follow-ups.
 */
export function intentReorderSteps(
  intents: readonly Pick<PhoneQueuedIntentRow, 'id' | 'employeeId'>[],
  sourceId: string,
  targetId: string,
): Array<{ intentId: string; direction: 'up' | 'down' }> | null {
  if (!sourceId || !targetId || sourceId === targetId) return null;
  const source = intents.find((item) => item.id === sourceId);
  const target = intents.find((item) => item.id === targetId);
  if (!source || !target || source.employeeId !== target.employeeId) return null;
  const sameEmployee = intents.filter((item) => item.employeeId === source.employeeId);
  const fromIdx = sameEmployee.findIndex((item) => item.id === sourceId);
  const toIdx = sameEmployee.findIndex((item) => item.id === targetId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return null;
  const direction: 'up' | 'down' = toIdx > fromIdx ? 'down' : 'up';
  const count = Math.abs(toIdx - fromIdx);
  return Array.from({ length: count }, () => ({ intentId: sourceId, direction }));
}

function findDragTargetIdAtPoint(
  container: HTMLElement | null,
  attrName: string,
  clientX: number,
  clientY: number,
): string | null {
  if (typeof document !== 'undefined' && typeof document.elementFromPoint === 'function') {
    const hit = document.elementFromPoint(clientX, clientY);
    const matched = hit?.closest?.(`[${attrName}]`);
    const id = matched?.getAttribute(attrName);
    if (id) return id;
  }
  if (!container) return null;
  const nodes = container.querySelectorAll<HTMLElement>(`[${attrName}]`);
  let closestId: string | null = null;
  let closestDist = Infinity;
  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (clientY >= rect.top && clientY <= rect.bottom) {
      return node.getAttribute(attrName);
    }
    const mid = (rect.top + rect.bottom) / 2;
    const dist = Math.abs(clientY - mid);
    if (dist < closestDist) {
      closestDist = dist;
      closestId = node.getAttribute(attrName);
    }
  }
  return closestId;
}

export function PhoneAssignmentsSheet({
  open,
  desk,
  activeEmployeeId,
  activeEmployeeLabel,
  onClose,
  onCommand,
  onOpenReview,
}: {
  open: boolean;
  desk: PhoneAssignmentDesk;
  activeEmployeeId: string;
  activeEmployeeLabel: string;
  onClose: () => void;
  onCommand: (cmd: Record<string, unknown>) => Promise<boolean>;
  onOpenReview: (taskId: string) => void;
}) {
  const [busyId, setBusyId] = useState('');
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [jobTitle, setJobTitle] = useState('');
  const [jobCriteria, setJobCriteria] = useState('');
  const [jobFeedback, setJobFeedback] = useState('');
  const [editingIntentId, setEditingIntentId] = useState<string | null>(null);
  const [intentText, setIntentText] = useState('');
  const [dragAssignmentId, setDragAssignmentId] = useState<string | null>(null);
  const [dropAssignmentId, setDropAssignmentId] = useState<string | null>(null);
  const [dragIntentId, setDragIntentId] = useState<string | null>(null);
  const [dropIntentId, setDropIntentId] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const assignmentListRef = useRef<HTMLUListElement | null>(null);
  const assignmentDragRef = useRef<{ pointerId: number; sourceId: string; dropTargetId: string | null } | null>(null);
  const intentListRef = useRef<HTMLUListElement | null>(null);
  const intentDragRef = useRef<{ pointerId: number; sourceId: string; dropTargetId: string | null } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const mine = useMemo(
    () => collectPhoneAssignments(desk, activeEmployeeId),
    [desk, activeEmployeeId],
  );
  const all = useMemo(() => collectPhoneAssignments(desk), [desk]);
  const mineIntents = useMemo(
    () => collectPhoneQueuedIntents(desk, activeEmployeeId),
    [desk, activeEmployeeId],
  );
  const allIntents = useMemo(() => collectPhoneQueuedIntents(desk), [desk]);
  const [scope, setScope] = useState<'mine' | 'all'>(() => (mine.length + mineIntents.length ? 'mine' : 'all'));

  useEffect(() => {
    if (!open) {
      setBusyId('');
      setEditingJobId(null);
      setEditingIntentId(null);
      setDragAssignmentId(null);
      setDropAssignmentId(null);
      setDragIntentId(null);
      setDropIntentId(null);
      assignmentDragRef.current = null;
      intentDragRef.current = null;
      return;
    }
    setScope(mine.length + mineIntents.length ? 'mine' : 'all');
  }, [open, activeEmployeeId, mine.length, mineIntents.length]);

  if (!open) return null;

  const rows = scope === 'mine' ? mine : all;
  const visibleIntents = scope === 'mine' ? mineIntents : allIntents;
  const qaMerged = qaAutoMergedTasks(desk.snapshot.tasks ?? [], scope === 'mine' ? activeEmployeeId : undefined, 3);
  const hasUnsavedEdit = editingJobId !== null || editingIntentId !== null;

  const clearBusy = (id?: string) => {
    if (!mountedRef.current) return;
    setBusyId((current) => (!id || current === id ? '' : current));
  };

  const resume = (task: PhoneAssignmentRow) => {
    const emp = desk.snapshot.employees.find((item) => item.id === task.employeeId);
    const raw = desk.snapshot.tasks.find((item) => item.id === task.id);
    const toolLoop = assigneeDefaultsToToolLoop({
      allowedCapabilities: emp?.allowedCapabilities,
      workKind: raw?.assignment?.workKind,
    });
    void onCommand({
      action: 'dispatch',
      taskId: task.id,
      ...(toolLoop ? { toolLoop: true } : {}),
    });
    onClose();
  };

  const complete = async (task: PhoneAssignmentRow) => {
    setBusyId(task.id);
    try {
      await onCommand({ action: 'discardRun', taskId: task.id, asCompleted: true });
    } finally {
      clearBusy(task.id);
    }
  };

  const discard = async (task: PhoneAssignmentRow) => {
    if (!window.confirm(`Discard “${task.title}”? Its temporary branch is deleted.`)) return;
    setBusyId(task.id);
    try {
      await onCommand({ action: 'discardRun', taskId: task.id });
    } finally {
      clearBusy(task.id);
    }
  };

  const beginEditJob = (task: PhoneAssignmentRow) => {
    setEditingIntentId(null);
    setEditingJobId(task.id);
    setJobTitle(task.title);
    setJobCriteria(task.criteria ?? '');
    setJobFeedback(task.feedback ?? '');
  };

  const saveEditJob = async (taskId: string) => {
    if (!jobTitle.trim()) return;
    setBusyId(taskId);
    try {
      const ok = await onCommand({
        action: 'editQueuedJob',
        taskId,
        title: jobTitle.trim(),
        criteria: jobCriteria,
        feedback: jobFeedback,
      });
      if (ok && mountedRef.current) setEditingJobId(null);
    } finally {
      clearBusy(taskId);
    }
  };

  const beginEditIntent = (intent: PhoneQueuedIntentRow) => {
    setEditingJobId(null);
    setEditingIntentId(intent.id);
    setIntentText(intent.text);
  };

  const saveEditIntent = async (intentId: string) => {
    if (!intentText.trim()) return;
    setBusyId(intentId);
    try {
      const ok = await onCommand({
        action: 'editIntent',
        intentId,
        text: intentText.trim(),
      });
      if (ok && mountedRef.current) setEditingIntentId(null);
    } finally {
      clearBusy(intentId);
    }
  };

  const withdrawIntent = async (intentId: string) => {
    setBusyId(intentId);
    try {
      await onCommand({ action: 'withdrawIntent', intentId });
    } finally {
      clearBusy(intentId);
    }
  };

  const onAssignmentHandlePointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    taskId: string,
  ) => {
    if (busyId || editingJobId !== null) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    assignmentDragRef.current = { pointerId: event.pointerId, sourceId: taskId, dropTargetId: null };
    setDragAssignmentId(taskId);
    setDropAssignmentId(null);
  };

  const onAssignmentHandlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = assignmentDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const hitId = findDragTargetIdAtPoint(
      assignmentListRef.current,
      'data-assignment-drag-id',
      event.clientX,
      event.clientY,
    );
    const validTarget = hitId && reorderSameBandIds(rows, drag.sourceId, hitId) ? hitId : null;
    if (drag.dropTargetId !== validTarget) {
      drag.dropTargetId = validTarget;
      setDropAssignmentId(validTarget);
    }
  };

  const finishAssignmentPointerDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    commit: boolean,
  ) => {
    const drag = assignmentDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {
      /* ignore if capture already released */
    }
    assignmentDragRef.current = null;
    setDragAssignmentId(null);
    setDropAssignmentId(null);
    if (!commit || !drag.dropTargetId) return;
    const plan = reorderSameBandIds(rows, drag.sourceId, drag.dropTargetId);
    if (!plan) return;
    setBusyId(drag.sourceId);
    void onCommand({
      action: 'reorderAssignments',
      employeeId: plan.employeeId,
      orderedTaskIds: plan.orderedTaskIds,
    }).finally(() => clearBusy(drag.sourceId));
  };

  const onIntentHandlePointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    intentId: string,
  ) => {
    if (busyId || editingIntentId !== null) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    intentDragRef.current = { pointerId: event.pointerId, sourceId: intentId, dropTargetId: null };
    setDragIntentId(intentId);
    setDropIntentId(null);
  };

  const onIntentHandlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = intentDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const hitId = findDragTargetIdAtPoint(
      intentListRef.current,
      'data-intent-drag-id',
      event.clientX,
      event.clientY,
    );
    const validTarget = hitId && intentReorderSteps(visibleIntents, drag.sourceId, hitId) ? hitId : null;
    if (drag.dropTargetId !== validTarget) {
      drag.dropTargetId = validTarget;
      setDropIntentId(validTarget);
    }
  };

  const finishIntentPointerDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    commit: boolean,
  ) => {
    const drag = intentDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    try {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    } catch {
      /* ignore if capture already released */
    }
    intentDragRef.current = null;
    setDragIntentId(null);
    setDropIntentId(null);
    if (!commit || !drag.dropTargetId) return;
    const steps = intentReorderSteps(visibleIntents, drag.sourceId, drag.dropTargetId);
    if (!steps?.length) return;
    setBusyId(drag.sourceId);
    void (async () => {
      try {
        for (const step of steps) {
          const ok = await onCommand({
            action: 'reorderIntent',
            intentId: step.intentId,
            direction: step.direction,
          });
          if (!ok) break;
        }
      } finally {
        clearBusy(drag.sourceId);
      }
    })();
  };

  const mineCount = mine.length + mineIntents.length;
  const allCount = all.length + allIntents.length;

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!hasUnsavedEdit}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div
        className="phone-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Open assignments"
        data-testid="phone-assignments-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="phone-sheet-head">
          <div>
            <h2 className="phone-sheet-title">
              <ClipboardList size={16} aria-hidden="true" />
              <span>Assignments</span>
            </h2>
            <p className="phone-muted" style={{ margin: '4px 0 0' }}>
              Drag the grip to reorder within a band, edit queued runs, or mark completed.
            </p>
          </div>
          <button
            type="button"
            className="kf-icon-btn phone-sheet-close-btn"
            title="Close"
            aria-label="Close"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
          >
            <X size={16} />
          </button>
        </header>

        <div className="phone-sheet-body">
          {desk.engineering?.blockedBy ? (
            <div className="queue-blocker-banner" data-testid="phone-assignments-blocker-banner" role="status">
              <ShieldAlert size={15} aria-hidden="true" />
              <span className="queue-blocker-reason">{desk.engineering.blockedBy.reason}</span>
              <button
                type="button"
                className="kf-icon-btn is-warn"
                title={`Open Verify for ${desk.engineering.blockedBy.title}`}
                aria-label={`Open Verify for ${desk.engineering.blockedBy.title}`}
                onClick={() => {
                  const id = desk.engineering?.blockedBy?.taskId;
                  if (!id) return;
                  onClose();
                  onOpenReview(id);
                }}
              >
                <ShieldAlert size={13} aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <div className="kf-subnav" role="tablist" aria-label="Assignment scope">
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'mine'}
              className={scope === 'mine' ? 'is-active' : undefined}
              onClick={() => setScope('mine')}
            >
              {activeEmployeeLabel} ({mineCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'all'}
              className={scope === 'all' ? 'is-active' : undefined}
              onClick={() => setScope('all')}
            >
              All team ({allCount})
            </button>
          </div>

          {rows.length ? (
            <ul
              ref={assignmentListRef}
              className="workforce-assignment-list"
              data-testid="phone-assignments-list"
            >
              {rows.map((task) => {
                const busy = Boolean(busyId);
                const editing = editingJobId === task.id;
                const isDragging = dragAssignmentId === task.id;
                const isDropTarget = dropAssignmentId === task.id;
                return (
                  <li
                    key={task.id}
                    className={[
                      'workforce-assignment-row',
                      isDragging ? 'is-dragging' : '',
                      isDropTarget ? 'is-drag-over' : '',
                    ].filter(Boolean).join(' ')}
                    data-testid={`phone-assignment-${task.id}`}
                    data-assignment-drag-id={task.id}
                    data-assignment-lifecycle={task.state}
                  >
                    {editing ? (
                      <div className="queue-inspector-editor" style={{ flex: '1 1 auto' }}>
                        <label className="form-field">
                          <span>Title</span>
                          <input
                            className="phone-input"
                            value={jobTitle}
                            onChange={(e) => setJobTitle(e.target.value)}
                            placeholder="Task title"
                          />
                        </label>
                        <label className="form-field">
                          <span>Instructions / acceptance criteria</span>
                          <textarea
                            className="phone-input"
                            rows={3}
                            value={jobCriteria}
                            onChange={(e) => setJobCriteria(e.target.value)}
                            placeholder="What should be built or checked?"
                          />
                        </label>
                        <label className="form-field">
                          <span>Follow-up feedback (optional)</span>
                          <textarea
                            className="phone-input"
                            rows={2}
                            value={jobFeedback}
                            onChange={(e) => setJobFeedback(e.target.value)}
                            placeholder="Additional guidance for this run"
                          />
                        </label>
                        <div className="queue-inspector-editor-actions">
                          <button type="button" className="btn" disabled={busy} onClick={() => setEditingJobId(null)}>
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="btn primary"
                            disabled={busy || !jobTitle.trim()}
                            onClick={() => void saveEditJob(task.id)}
                          >
                            <Check size={14} /> Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="kf-icon-btn workforce-assignment-drag-handle"
                          style={{ touchAction: 'none' }}
                          title="Drag to reorder within this status band"
                          aria-label={`Drag to reorder ${task.title}`}
                          data-testid={`phone-assignment-drag-${task.id}`}
                          disabled={busy || editingJobId !== null}
                          onPointerDown={(e) => onAssignmentHandlePointerDown(e, task.id)}
                          onPointerMove={onAssignmentHandlePointerMove}
                          onPointerUp={(e) => finishAssignmentPointerDrag(e, true)}
                          onPointerCancel={(e) => finishAssignmentPointerDrag(e, false)}
                        >
                          <GripVertical size={13} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <div className="workforce-assignment-row-main">
                          <div className="workforce-assignment-row-title" title={task.title}>
                            {task.title}
                          </div>
                          {scope === 'all' ? (
                            <small className="phone-muted">{task.employeeName}</small>
                          ) : null}
                          <QaLoopBadge evidence={task.evidence} testId={`phone-assignment-qa-${task.id}`} />
                        </div>
                        <div className="workforce-assignment-row-actions">
                          <div className="workforce-assignment-row-actions-primary">
                            {task.canResume ? (
                              <button
                                type="button"
                                className="kf-icon-btn is-accent"
                                title={task.state === 'Failed' || task.state === 'Paused' ? 'Resume on existing branch' : 'Dispatch assignment'}
                                aria-label={`Resume or dispatch: ${task.title}`}
                                disabled={busy}
                                onClick={() => resume(task)}
                              >
                                <Play size={13} strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            ) : null}
                            {task.canEditQueuedJob ? (
                              <button
                                type="button"
                                className="kf-icon-btn"
                                title="Edit queued run"
                                aria-label={`Edit ${task.title}`}
                                data-testid={`phone-assignment-edit-${task.id}`}
                                disabled={busy}
                                onClick={() => beginEditJob(task)}
                              >
                                <Pencil size={13} strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            ) : null}
                            {task.awaitingReview ? (
                              <button
                                type="button"
                                className="kf-icon-btn is-warn"
                                title="Approve, Suggest, or Discard this review"
                                aria-label={`Review: ${task.title}`}
                                disabled={busy}
                                data-testid={`phone-assignment-review-${task.id}`}
                                onClick={() => {
                                  onClose();
                                  onOpenReview(task.id);
                                }}
                              >
                                <ShieldAlert size={13} strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            ) : null}
                            {!task.awaitingReview ? (
                              <button
                                type="button"
                                className="kf-icon-btn is-ok"
                                title="Mark completed and clear from the desk"
                                aria-label={`Mark completed: ${task.title}`}
                                disabled={busy}
                                onClick={() => void complete(task)}
                              >
                                <Check size={13} strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            ) : null}
                            {!task.awaitingReview ? (
                              <button
                                type="button"
                                className="kf-icon-btn is-danger"
                                title="Discard assignment and delete its temporary branch"
                                aria-label={`Discard: ${task.title}`}
                                disabled={busy}
                                onClick={() => void discard(task)}
                              >
                                <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                          <div className="workforce-assignment-row-actions-secondary">
                            <small>{task.state}</small>
                          </div>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : visibleIntents.length === 0 ? (
            <p className="workforce-assignment-empty" data-testid="phone-assignments-empty">
              No open assignments.
            </p>
          ) : null}

          {visibleIntents.length > 0 ? (
            <section className="phone-assignments-followups" data-testid="phone-queued-followups">
              <h3 className="phone-assignments-followups-title">
                Queued follow-ups ({visibleIntents.length})
              </h3>
              <ul ref={intentListRef} className="workforce-assignment-list">
                {visibleIntents.map((intent) => {
                  const busy = Boolean(busyId);
                  const editing = editingIntentId === intent.id;
                  const isDragging = dragIntentId === intent.id;
                  const isDropTarget = dropIntentId === intent.id;
                  return (
                    <li
                      key={intent.id}
                      className={[
                        'workforce-assignment-row',
                        isDragging ? 'is-dragging' : '',
                        isDropTarget ? 'is-drag-over' : '',
                      ].filter(Boolean).join(' ')}
                      data-testid={`phone-intent-${intent.id}`}
                      data-intent-drag-id={intent.id}
                    >
                      {editing ? (
                        <div className="queue-inspector-editor" style={{ flex: '1 1 auto' }}>
                          <textarea
                            className="phone-input"
                            rows={3}
                            value={intentText}
                            onChange={(e) => setIntentText(e.target.value)}
                          />
                          <div className="queue-inspector-editor-actions">
                            <button type="button" className="btn" disabled={busy} onClick={() => setEditingIntentId(null)}>
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn primary"
                              disabled={busy || !intentText.trim()}
                              onClick={() => void saveEditIntent(intent.id)}
                            >
                              <Check size={14} /> Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="kf-icon-btn workforce-assignment-drag-handle"
                            style={{ touchAction: 'none' }}
                            title="Drag to reorder queued follow-up"
                            aria-label="Drag to reorder queued follow-up"
                            data-testid={`phone-intent-drag-${intent.id}`}
                            disabled={busy || editingIntentId !== null}
                            onPointerDown={(e) => onIntentHandlePointerDown(e, intent.id)}
                            onPointerMove={onIntentHandlePointerMove}
                            onPointerUp={(e) => finishIntentPointerDrag(e, true)}
                            onPointerCancel={(e) => finishIntentPointerDrag(e, false)}
                          >
                            <GripVertical size={13} strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          <div className="workforce-assignment-row-main">
                            <div className="workforce-assignment-row-title" title={intent.text}>
                              {intent.text}
                            </div>
                            {scope === 'all' ? (
                              <small className="phone-muted">{intent.employeeName}</small>
                            ) : null}
                          </div>
                          <div className="workforce-assignment-row-actions">
                            <div className="workforce-assignment-row-actions-primary">
                              <button
                                type="button"
                                className="kf-icon-btn"
                                title="Edit queued follow-up"
                                aria-label="Edit queued follow-up"
                                data-testid={`phone-intent-edit-${intent.id}`}
                                disabled={busy}
                                onClick={() => beginEditIntent(intent)}
                              >
                                <Pencil size={13} strokeWidth={1.75} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="kf-icon-btn is-danger"
                                title="Remove queued follow-up"
                                aria-label="Remove queued follow-up"
                                data-testid={`phone-intent-remove-${intent.id}`}
                                disabled={busy}
                                onClick={() => void withdrawIntent(intent.id)}
                              >
                                <Trash2 size={13} strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            </div>
                            <div className="workforce-assignment-row-actions-secondary">
                              <small>{intent.kind.replaceAll('_', ' ')}</small>
                            </div>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {qaMerged.length ? (
            <ul className="workforce-assignment-list" data-testid="phone-qa-merged" aria-label="Recently QA auto-merged">
              {qaMerged.map((task) => (
                <li key={task.id} className="workforce-assignment-row" data-testid={`phone-qa-merged-${task.id}`}>
                  <div className="workforce-assignment-row-main">
                    <div className="workforce-assignment-row-title" title={task.title}>
                      {task.title}
                    </div>
                    <QaLoopBadge evidence={task.assignment?.evidence} />
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </ModalBackdrop>
  );
}
