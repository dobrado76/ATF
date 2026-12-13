import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, ListOrdered, Paperclip, Pencil, ShieldAlert, Trash2, X } from 'lucide-react';
import { employeeLabel, formerEmployeeLabel } from '@mmg/domain/workforce/labels';
import { ModalBackdrop, blockedDismissMessage } from '../../components/ModalBackdrop';
import { flashStatus } from '../../state/statusBar';

export type QueuedEngineeringJob = {
  taskId: string;
  title: string;
  employeeId?: string;
  criteria?: string;
  feedback?: string;
  attachments?: Array<{ id: string; name: string; kind: string }>;
};

export type QueuedEmployeeIntent = {
  id: string;
  employeeId: string;
  kind: string;
  state: string;
  sortOrder: number;
  text: string;
};

export type QueueInspectorDesk = {
  snapshot: {
    employees: Array<{ id: string; name?: string; title?: string; positionId?: string }>;
    positions: Array<{ id: string; title?: string }>;
    tasks: Array<{
      id: string;
      title: string;
      assignment?: { assigneeEmployeeId?: string; acceptanceCriteria?: string };
    }>;
    intents?: QueuedEmployeeIntent[];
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

export function extractQueueCounts(desk: QueueInspectorDesk | null | undefined): {
  engineeringCount: number;
  intentsCount: number;
  total: number;
} {
  const engineeringCount = desk?.engineering?.queuedJobs?.length ?? desk?.engineering?.queued?.length ?? 0;
  const intentsCount = (desk?.snapshot?.intents ?? []).filter((item) => item.state === 'queued').length;
  return { engineeringCount, intentsCount, total: engineeringCount + intentsCount };
}

function DetailsToggle({
  open,
  onToggle,
  label,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className="queue-inspector-details-toggle"
      aria-expanded={open}
      aria-label={open ? `Hide details for ${label}` : `Show details for ${label}`}
      onClick={onToggle}
    >
      {open ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
      <span>{open ? 'Show less' : 'Show more'}</span>
    </button>
  );
}

export function QueueInspectorDialog({
  desk,
  onClose,
  onCommand,
  onOpenReview,
  phoneSheet = false,
}: {
  desk: QueueInspectorDesk;
  onClose: () => void;
  onCommand: (input: Record<string, unknown>) => Promise<boolean>;
  onOpenReview?: (taskId: string) => void;
  /** Phone Chat: edge-to-edge bottom sheet instead of centred desktop modal. */
  phoneSheet?: boolean;
}) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [jobTitle, setJobTitle] = useState('');
  const [jobCriteria, setJobCriteria] = useState('');
  const [jobFeedback, setJobFeedback] = useState('');
  const [editingIntentId, setEditingIntentId] = useState<string | null>(null);
  const [intentText, setIntentText] = useState('');
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});

  const personName = (employeeId?: string): string => {
    if (!employeeId) return 'Unassigned';
    const emp = desk.snapshot.employees.find((item) => item.id === employeeId);
    if (!emp) return formerEmployeeLabel(employeeId);
    const pos = desk.snapshot.positions.find((item) => item.id === emp.positionId);
    return employeeLabel(emp, pos?.title);
  };

  const jobs: QueuedEngineeringJob[] = useMemo(() => {
    if (desk.engineering?.queuedJobs?.length) return desk.engineering.queuedJobs;
    return (desk.engineering?.queued ?? []).map((taskId) => {
      const task = desk.snapshot.tasks.find((t) => t.id === taskId);
      return {
        taskId,
        title: task?.title ?? taskId,
        employeeId: task?.assignment?.assigneeEmployeeId,
        criteria: task?.assignment?.acceptanceCriteria,
      };
    });
  }, [desk]);

  const queuedIntents = useMemo(() => {
    const map = new Map<string, QueuedEmployeeIntent[]>();
    for (const intent of desk.snapshot.intents ?? []) {
      if (intent.state !== 'queued') continue;
      const list = map.get(intent.employeeId) ?? [];
      list.push(intent);
      map.set(intent.employeeId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
    }
    return [...map.entries()];
  }, [desk.snapshot.intents]);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const hasUnsavedEdit = editingJobId !== null || editingIntentId !== null;

  const runAction = async (key: string, payload: Record<string, unknown>, onSuccess?: () => void) => {
    setBusyKey(key);
    try {
      const ok = await onCommand(payload);
      if (ok && mountedRef.current) onSuccess?.();
    } finally {
      if (mountedRef.current) {
        setBusyKey((current) => (current === key ? null : current));
      }
    }
  };

  const beginEditJob = (job: QueuedEngineeringJob) => {
    setEditingIntentId(null);
    setEditingJobId(job.taskId);
    setJobTitle(job.title);
    setJobCriteria(job.criteria ?? '');
    setJobFeedback(job.feedback ?? '');
  };

  const beginEditIntent = (intent: QueuedEmployeeIntent) => {
    setEditingJobId(null);
    setEditingIntentId(intent.id);
    setIntentText(intent.text);
  };

  const toggleDetails = (key: string) => {
    setExpandedDetails((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const totalCount = jobs.length + queuedIntents.reduce((sum, [, list]) => sum + list.length, 0);

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!hasUnsavedEdit}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
      ignoreDismissMs={phoneSheet ? 450 : 0}
      className={phoneSheet ? 'modal-backdrop queue-inspector-phone-backdrop' : 'modal-backdrop'}
    >
      <div
        className={
          phoneSheet
            ? 'queue-inspector-dialog is-phone-sheet'
            : 'modal-dialog queue-inspector-dialog'
        }
        role="dialog"
        aria-modal="true"
        aria-label="Workforce queue"
        data-testid={phoneSheet ? 'phone-queue-inspector-sheet' : 'queue-inspector-dialog'}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="queue-inspector-head">
          <div className="queue-inspector-title">
            <ListOrdered size={16} aria-hidden="true" />
            <h2>Queue ({totalCount})</h2>
          </div>
          <button type="button" className="kf-icon-btn" title="Close" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </header>

        <div className="queue-inspector-body">
          {desk.engineering?.blockedBy ? (
            <div className="queue-blocker-banner" data-testid="queue-blocker-banner" role="status">
              <ShieldAlert size={15} aria-hidden="true" />
              <span className="queue-blocker-reason">{desk.engineering.blockedBy.reason}</span>
              {onOpenReview ? (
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
              ) : null}
            </div>
          ) : null}

          {totalCount === 0 ? (
            <p className="page-sub queue-inspector-empty">Nothing is queued right now.</p>
          ) : null}

          {jobs.length > 0 ? (
            <section className="queue-inspector-section">
              <h3>Engineering runs ({jobs.length})</h3>
              <ol className="queue-inspector-list">
                {jobs.map((job, idx) => {
                  const editing = editingJobId === job.taskId;
                  const busy = busyKey !== null;
                  const detailsKey = `job-${job.taskId}`;
                  const detailsOpen = Boolean(expandedDetails[detailsKey]);
                  const criteriaPreview = job.criteria && job.criteria !== job.title ? job.criteria : undefined;
                  const hasDetails = Boolean(criteriaPreview || job.feedback);
                  const canExpand = hasDetails || job.title.length > 80 || job.title.includes('\n');
                  return (
                    <li key={job.taskId} className="queue-inspector-item">
                      {editing ? (
                        <div className="queue-inspector-editor">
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
                              onClick={() => void runAction(
                                `edit-${job.taskId}`,
                                {
                                  action: 'editQueuedJob',
                                  taskId: job.taskId,
                                  title: jobTitle.trim(),
                                  criteria: jobCriteria,
                                  feedback: jobFeedback,
                                },
                                () => setEditingJobId(null),
                              )}
                            >
                              <Check size={14} /> Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="queue-inspector-item-head">
                            <div className="queue-inspector-item-meta-row">
                              <span className="queue-inspector-pos">#{idx + 1}</span>
                              <span className="queue-inspector-meta">{personName(job.employeeId)}</span>
                            </div>
                            <div className="queue-inspector-item-actions">
                              <button
                                type="button"
                                className="kf-icon-btn"
                                title="Move up"
                                aria-label={`Move ${job.title} up`}
                                disabled={busy || idx === 0}
                                onClick={() => void runAction(`up-${job.taskId}`, { action: 'reorderQueue', taskId: job.taskId, direction: 'up' })}
                              >
                                <ArrowUp size={14} />
                              </button>
                              <button
                                type="button"
                                className="kf-icon-btn"
                                title="Move down"
                                aria-label={`Move ${job.title} down`}
                                disabled={busy || idx === jobs.length - 1}
                                onClick={() => void runAction(`down-${job.taskId}`, { action: 'reorderQueue', taskId: job.taskId, direction: 'down' })}
                              >
                                <ArrowDown size={14} />
                              </button>
                              <button
                                type="button"
                                className="kf-icon-btn"
                                title="Edit queued run"
                                aria-label={`Edit ${job.title}`}
                                disabled={busy}
                                onClick={() => beginEditJob(job)}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className="kf-icon-btn is-danger"
                                title="Remove from queue"
                                aria-label={`Remove ${job.title}`}
                                disabled={busy}
                                onClick={() => void runAction(`rm-${job.taskId}`, { action: 'removeQueuedJob', taskId: job.taskId, cancelTask: true })}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                          <div className="queue-inspector-item-body">
                            <strong className={detailsOpen ? 'queue-inspector-item-title is-expanded' : 'queue-inspector-item-title'}>
                              {job.title}
                            </strong>
                            {job.attachments?.length ? (
                              <ul className="workforce-msg-attachments" aria-label="Queued job attachments" data-testid={`queue-job-attachments-${job.taskId}`}>
                                {job.attachments.map((att) => (
                                  <li key={att.id} className="workforce-msg-attachment" title={`${att.name} (${att.id})`}>
                                    <Paperclip size={11} aria-hidden="true" />
                                    <span>{att.name}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                            {hasDetails && detailsOpen ? (
                              <>
                                {criteriaPreview ? (
                                  <p className="queue-inspector-sub">{criteriaPreview}</p>
                                ) : null}
                                {job.feedback ? (
                                  <p className="queue-inspector-feedback">Note: {job.feedback}</p>
                                ) : null}
                              </>
                            ) : null}
                            {canExpand ? (
                              <DetailsToggle
                                open={detailsOpen}
                                onToggle={() => toggleDetails(detailsKey)}
                                label={job.title}
                              />
                            ) : null}
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ) : null}

          {queuedIntents.length > 0 ? (
            <section className="queue-inspector-section">
              <h3>Employee follow-ups</h3>
              {queuedIntents.map(([empId, list]) => (
                <div key={empId} className="queue-inspector-group">
                  <div className="queue-inspector-group-title">{personName(empId)} ({list.length})</div>
                  <ol className="queue-inspector-list">
                    {list.map((intent, idx) => {
                      const editing = editingIntentId === intent.id;
                      const busy = busyKey !== null;
                      const detailsKey = `intent-${intent.id}`;
                      const detailsOpen = Boolean(expandedDetails[detailsKey]);
                      const longText = intent.text.length > 80 || intent.text.includes('\n');
                      return (
                        <li key={intent.id} className="queue-inspector-item">
                          {editing ? (
                            <div className="queue-inspector-editor">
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
                                  onClick={() => void runAction(
                                    `edit-int-${intent.id}`,
                                    { action: 'editIntent', intentId: intent.id, text: intentText.trim() },
                                    () => setEditingIntentId(null),
                                  )}
                                >
                                  <Check size={14} /> Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="queue-inspector-item-head">
                                <div className="queue-inspector-item-meta-row">
                                  <span className="queue-inspector-pos">#{idx + 1}</span>
                                  <span className="queue-inspector-meta">{intent.kind.replaceAll('_', ' ')}</span>
                                </div>
                                <div className="queue-inspector-item-actions">
                                  <button
                                    type="button"
                                    className="kf-icon-btn"
                                    title="Move earlier"
                                    aria-label="Move earlier"
                                    disabled={busy || idx === 0}
                                    onClick={() => void runAction(`up-int-${intent.id}`, { action: 'reorderIntent', intentId: intent.id, direction: 'earlier' })}
                                  >
                                    <ArrowUp size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className="kf-icon-btn"
                                    title="Move later"
                                    aria-label="Move later"
                                    disabled={busy || idx === list.length - 1}
                                    onClick={() => void runAction(`down-int-${intent.id}`, { action: 'reorderIntent', intentId: intent.id, direction: 'later' })}
                                  >
                                    <ArrowDown size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className="kf-icon-btn"
                                    title="Edit queued message"
                                    aria-label="Edit queued message"
                                    disabled={busy}
                                    onClick={() => beginEditIntent(intent)}
                                  >
                                    <Pencil size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className="kf-icon-btn is-danger"
                                    title="Remove from queue"
                                    aria-label="Remove from queue"
                                    disabled={busy}
                                    onClick={() => void runAction(`rm-int-${intent.id}`, { action: 'withdrawIntent', intentId: intent.id })}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </div>
                              <div className="queue-inspector-item-body">
                                <strong className={detailsOpen ? 'queue-inspector-item-title is-expanded' : 'queue-inspector-item-title'}>
                                  {intent.text}
                                </strong>
                                {longText ? (
                                  <DetailsToggle
                                    open={detailsOpen}
                                    onToggle={() => toggleDetails(detailsKey)}
                                    label="queued message"
                                  />
                                ) : null}
                              </div>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </section>
          ) : null}
        </div>
      </div>
    </ModalBackdrop>
  );
}
