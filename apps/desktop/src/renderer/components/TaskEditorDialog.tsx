import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, ExternalLink, Image as ImageIcon, Paperclip, X } from 'lucide-react';
import type { EntityDetail } from '../../shared/contracts';
import { hasMmg } from '../mmg/api';
import {
  fromDatetimeLocalValue,
  REMINDER_PRESETS_MINUTES,
  reminderLabel,
} from '../lib/datetimeLocal';
import { formatLabel } from '../lib/formatLabel';
import { TASK_COLOR_DEFAULT, TASK_COLOR_PRESETS } from '../lib/taskColor';
import {
  TASK_PRIORITIES,
  collectTaskPreviewAttachments,
  normalizeOriginatingPrompt,
  type RawPromptAttachment,
  type TaskAssignmentRecord,
} from '../lib/taskFields';
import { useAppStore } from '../state/appStore';
import { flashStatus } from '../state/statusBar';
import {
  ChatAttachmentLightbox,
  useChatAttachmentPreview,
  type LightboxAttachmentItem,
} from '../modules/workforce/ChatAttachmentLightbox';
import { isAssignmentAmendable } from '@mmg/domain/workforce/amendAssignment';
import { EntityEditor, type EntityEditorDraftApi } from './EntityEditor';
import { ModalBackdrop, blockedDismissMessage } from './ModalBackdrop';

function allDayIsoBounds(startDay: string, endDay: string): { start: string; end: string } {
  return {
    start: `${startDay}T00:00:00.000Z`,
    end: `${endDay}T23:59:59.999Z`,
  };
}

export type TaskCreateDefaults = {
  /** ISO date `YYYY-MM-DD` — pre-fills Start/Finish. */
  date: string;
};

function formatPromptTimestamp(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function TaskAttachmentPreviewTile({
  att,
  onOpen,
}: {
  att: RawPromptAttachment;
  onOpen: (item: LightboxAttachmentItem) => void;
}) {
  const preview = useChatAttachmentPreview(att.id, true);
  const isImage = Boolean(
    (preview?.ok && preview.isImage) ||
      att.kind === 'image' ||
      att.mimeType?.startsWith('image/'),
  );
  const thumbUrl = preview?.ok && preview.isImage ? preview.dataUrl : undefined;
  const resolvedName =
    (preview?.ok && preview.name ? preview.name : undefined) ||
    (att.name && !att.name.startsWith('catt_') ? att.name : undefined);
  const displayName = resolvedName ?? (preview === null ? 'Loading attachment…' : 'Attachment');

  return (
    <button
      type="button"
      className="worklog-prompt-att-card"
      title={`Preview ${displayName}`}
      aria-label={`Preview ${displayName}`}
      data-testid={`task-attachment-${att.id}`}
      onClick={() =>
        onOpen({
          id: att.id,
          name: resolvedName,
          kind: att.kind,
          byteSize: preview?.byteSize ?? att.byteSize,
        })
      }
    >
      {thumbUrl ? (
        <img
          src={thumbUrl}
          alt={displayName}
          className="worklog-prompt-att-thumb"
          data-testid={`task-attachment-thumb-${att.id}`}
        />
      ) : (
        <span className="worklog-prompt-att-icon" aria-hidden="true">
          {isImage ? <ImageIcon size={18} /> : <Paperclip size={16} />}
        </span>
      )}
      <span className="worklog-prompt-att-name">{displayName}</span>
    </button>
  );
}

/**
 * Shared modal task editor used by Tasks, Board, and Calendar.
 * Edit mode: `taskId` set.
 * Create mode: `createDefaults` set — nothing is written until Save; Cancel discards.
 */
export function TaskEditorDialog({
  taskId,
  createDefaults = null,
  onClose,
  onChanged,
  onRemoved,
}: {
  taskId: string | null;
  createDefaults?: TaskCreateDefaults | null;
  onClose: () => void;
  onChanged?: () => void;
  /** Fired after a successful delete (id of the removed task). */
  onRemoved?: (id: string) => void;
}) {
  const open = Boolean(taskId) || Boolean(createDefaults);
  const [dirty, setDirty] = useState(Boolean(createDefaults));

  useEffect(() => {
    setDirty(Boolean(createDefaults));
  }, [taskId, createDefaults]);

  if (!open) return null;

  return (
    <ModalBackdrop
      onClose={onClose}
      allowBackdropDismiss={!dirty}
      onBlockedDismiss={() => flashStatus(blockedDismissMessage(), 'warning')}
    >
      <div
        className="modal-dialog task-editor-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={createDefaults ? 'New task' : 'Edit task'}
        onClick={(e) => e.stopPropagation()}
      >
        {createDefaults ? (
          <TaskCreateForm
            defaults={createDefaults}
            onClose={onClose}
            onChanged={onChanged}
            onDirtyChange={setDirty}
          />
        ) : (
          <TaskEditForm
            taskId={taskId!}
            onClose={onClose}
            onChanged={onChanged}
            onRemoved={onRemoved}
            onDirtyChange={setDirty}
          />
        )}
      </div>
    </ModalBackdrop>
  );
}

function TaskEditForm({
  taskId,
  onClose,
  onChanged,
  onRemoved,
  onDirtyChange,
}: {
  taskId: string;
  onClose: () => void;
  onChanged?: () => void;
  onRemoved?: (id: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const navigate = useNavigate();
  const campaigns = useAppStore((s) => s.campaigns);
  const [detail, setDetail] = useState<EntityDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [lightboxItem, setLightboxItem] = useState<LightboxAttachmentItem | null>(null);
  const closedRef = useRef(false);
  const lightboxOpenRef = useRef(false);
  lightboxOpenRef.current = Boolean(lightboxItem);

  const closeOnce = (discardDraft: boolean) => {
    if (closedRef.current) return;
    closedRef.current = true;
    if (discardDraft) {
      void window.mmg.drafts.discard(taskId);
    }
    onClose();
  };
  const closeOnceRef = useRef(closeOnce);
  closeOnceRef.current = closeOnce;

  const handleOpenExternalAttachment = useCallback((attachmentId: string) => {
    const openFn = window.mmg?.workforce?.chatAttachmentsOpenPreview;
    if (!openFn) {
      flashStatus('Attachment viewer unavailable.', 'warning');
      return;
    }
    void openFn({ attachmentId }).then((res) => {
      if (!res.ok) flashStatus(String(res.message ?? 'Could not open attachment.'), 'warning');
    });
  }, []);

  useEffect(() => {
    closedRef.current = false;
    onDirtyChange(false);
    if (!hasMmg()) {
      setDetail(null);
      setLoading(false);
      flashStatus('Backend unavailable', 'error');
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const next = await window.mmg.entities.get(taskId);
        if (cancelled) return;
        if (!next || next.summary.entityType !== 'task') {
          setDetail(null);
          flashStatus('Task not found', 'error');
          return;
        }
        setDetail(next);
      } catch (err) {
        if (!cancelled) {
          setDetail(null);
          flashStatus(err instanceof Error ? err.message : String(err), 'error');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [taskId, onDirtyChange]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !lightboxOpenRef.current) {
        closeOnceRef.current(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [taskId]);

  if (loading) return <div className="empty">Loading task…</div>;
  if (!detail) return <div className="empty">Task not found.</div>;

  return (
    <TaskEditView
      taskId={taskId}
      detail={detail}
      campaigns={campaigns}
      lightboxItem={lightboxItem}
      onOpenLightbox={setLightboxItem}
      onCloseLightbox={() => setLightboxItem(null)}
      onOpenExternalAttachment={handleOpenExternalAttachment}
      onDirtyChange={onDirtyChange}
      onCancel={() => closeOnce(true)}
      onSaved={() => {
        closeOnce(false);
        onChanged?.();
      }}
      onRemoved={() => {
        onRemoved?.(taskId);
        closeOnce(true);
      }}
      onOpenWorkLog={() => {
        closeOnce(true);
        navigate(`/workforce?worklog=${encodeURIComponent(taskId)}`);
      }}
    />
  );
}

export function TaskEditView({
  taskId,
  detail,
  campaigns,
  lightboxItem,
  onOpenLightbox,
  onCloseLightbox,
  onOpenExternalAttachment,
  onDirtyChange,
  onCancel,
  onSaved,
  onRemoved,
  onOpenWorkLog,
}: {
  taskId: string;
  detail: EntityDetail;
  campaigns: Array<{ id: string; title?: string; status?: string; projectId?: string }>;
  lightboxItem: LightboxAttachmentItem | null;
  onOpenLightbox: (item: LightboxAttachmentItem) => void;
  onCloseLightbox: () => void;
  onOpenExternalAttachment: (attachmentId: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
  onRemoved: () => void;
  onOpenWorkLog: () => void;
}) {
  const projectId = typeof detail.record.projectId === 'string' ? detail.record.projectId : '';
  const linkedCampaigns = projectId
    ? campaigns.filter((campaign) => campaign.projectId === projectId)
    : [];
  const assignment = detail.record.assignment as TaskAssignmentRecord | undefined;
  const originatingPrompt = normalizeOriginatingPrompt(detail.record, assignment);
  const inputRefs = Array.isArray(assignment?.inputRefs)
    ? assignment.inputRefs.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];

  // Merge originatingPrompt.attachments and catt_... inputRefs (deduplicated by id).
  const { previewAttachments, otherInputRefs } = collectTaskPreviewAttachments(
    originatingPrompt,
    inputRefs,
  );

  const hasPromptOrAttachments =
    Boolean(originatingPrompt?.text) || previewAttachments.length > 0 || otherInputRefs.length > 0;
  const isWorkforceAssignment = Boolean(assignment);
  const briefAmendable = isAssignmentAmendable(assignment?.lifecycle);
  const briefLocked = isWorkforceAssignment && !briefAmendable;
  const briefLockMessage = briefLocked
    ? assignment?.lifecycle === 'executing'
      ? 'This assignment is executing. Stop the run and use Stop and amend before changing the description or acceptance criteria.'
      : `This assignment (${formatLabel(assignment?.lifecycle ?? 'unknown')}) can only have its brief amended while accepted, planned, delegated, or queued.`
    : null;

  const afterTitleSlot = (api: EntityEditorDraftApi) => {
    if (!hasPromptOrAttachments && !isWorkforceAssignment) return null;
    const draftAssignment =
      api.draft.assignment && typeof api.draft.assignment === 'object' && !Array.isArray(api.draft.assignment)
        ? (api.draft.assignment as TaskAssignmentRecord)
        : assignment;
    const criteriaValue =
      typeof draftAssignment?.acceptanceCriteria === 'string' ? draftAssignment.acceptanceCriteria : '';

    return (
      <div className="task-editor-context">
        {hasPromptOrAttachments ? (
          <section className="kf-section task-editor-prompt-section" data-testid="task-original-prompt">
            <div className="task-editor-section-head">
              <h4>Original Prompt &amp; Attachments</h4>
              {originatingPrompt?.sentAt ? (
                <span className="kf-badge is-muted">
                  <Clock size={11} aria-hidden="true" /> {formatPromptTimestamp(originatingPrompt.sentAt)}
                </span>
              ) : null}
            </div>
            <p className="task-editor-subnote" data-testid="task-original-prompt-readonly-note">
              Read-only audit of the owner chat prompt that created this task.
            </p>
            {originatingPrompt?.text ? (
              <p className="task-editor-prose" data-testid="task-original-prompt-text">
                {originatingPrompt.text}
              </p>
            ) : null}
            {previewAttachments.length > 0 ? (
              <div
                className="worklog-prompt-attachments"
                aria-label="Linked task attachments"
                data-testid="task-detail-attachments"
              >
                {previewAttachments.map((att) => (
                  <TaskAttachmentPreviewTile
                    key={att.id}
                    att={att}
                    onOpen={onOpenLightbox}
                  />
                ))}
              </div>
            ) : null}
            {otherInputRefs.length > 0 ? (
              <div className="kf-rel-chips task-editor-ref-chips">
                {otherInputRefs.map((ref) => (
                  <span key={ref} className="kf-rel-chip" title={ref}>
                    <Paperclip size={11} aria-hidden="true" />
                    <span>{ref}</span>
                  </span>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        {isWorkforceAssignment ? (
          <details className="kf-section task-editor-brief" open data-testid="task-assignment-brief">
            <summary className="task-editor-section-summary">
              Assignment Brief &amp; Acceptance Criteria
            </summary>
            <div className="kf-meta-strip task-editor-brief-meta">
              {assignment?.workKind ? (
                <span className="kf-badge">Work kind: {formatLabel(assignment.workKind)}</span>
              ) : null}
              {assignment?.lifecycle ? (
                <span className="kf-badge is-accent">Lifecycle: {formatLabel(assignment.lifecycle)}</span>
              ) : null}
            </div>
            {briefLockMessage ? (
              <p className="task-editor-subnote" role="status" data-testid="task-brief-locked-note">
                {briefLockMessage}
              </p>
            ) : (
              <p className="task-editor-subnote" data-testid="task-brief-editable-note">
                Saving revises the working brief in place (same task id) and logs an amend audit when criteria or description change.
              </p>
            )}
            {assignment?.routedReason ? (
              <p className="task-editor-subnote" data-testid="task-routed-reason">
                <strong>Routing:</strong> {assignment.routedReason}
              </p>
            ) : null}
            <label className="form-field" style={{ gridColumn: '1 / -1' }}>
              <span>Acceptance criteria</span>
              <textarea
                value={criteriaValue}
                rows={5}
                disabled={briefLocked}
                data-testid="task-acceptance-criteria-input"
                aria-label="Acceptance criteria"
                onChange={(e) => api.setAssignmentField('acceptanceCriteria', e.target.value)}
              />
            </label>
          </details>
        ) : null}
      </div>
    );
  };

  const beforeFooterSlot =
    linkedCampaigns.length > 0 ? (
      <section className="kf-section task-editor-campaigns">
        <h4>Linked Campaigns</h4>
        <ul className="media-list">
          {linkedCampaigns.map((campaign) => (
            <li key={campaign.id}>
              <Link to={`/campaigns/${encodeURIComponent(campaign.id)}`} onClick={onCancel}>
                {campaign.title ?? campaign.id}
              </Link>
              {campaign.status ? <span className="topbar-meta">{formatLabel(campaign.status)}</span> : null}
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  const footerExtra = isWorkforceAssignment ? (
    <button
      type="button"
      className="btn"
      data-testid="task-open-worklog"
      title="Open this assignment in Work Log"
      onClick={onOpenWorkLog}
    >
      <ExternalLink size={14} aria-hidden="true" /> Open in Work Log
    </button>
  ) : null;

  return (
    <>
      <EntityEditor
        key={`${taskId}:${detail.revision}`}
        detail={detail}
        closeAfterSave
        compactLayout
        hideRawJson
        hideOpenInEditor
        detailsLabel="Details & Schedule"
        afterTitleSlot={afterTitleSlot}
        beforeFooterSlot={beforeFooterSlot}
        footerExtra={footerExtra}
        disabledFieldKeys={briefLocked ? ['description'] : []}
        onDirtyChange={onDirtyChange}
        onCancel={onCancel}
        onSaved={onSaved}
        onRemoved={onRemoved}
      />
      <ChatAttachmentLightbox
        item={lightboxItem}
        onClose={onCloseLightbox}
        onOpenExternal={onOpenExternalAttachment}
      />
    </>
  );
}

function TaskCreateForm({
  defaults,
  onClose,
  onChanged,
  onDirtyChange,
}: {
  defaults: TaskCreateDefaults;
  onClose: () => void;
  onChanged?: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const ips = useAppStore((s) => s.ips);
  const [title, setTitle] = useState('New task');
  const [allDay, setAllDay] = useState(true);
  const [isMilestone, setIsMilestone] = useState(false);
  const [startDay, setStartDay] = useState(defaults.date);
  const [endDay, setEndDay] = useState(defaults.date);
  const [startLocal, setStartLocal] = useState(`${defaults.date}T09:00`);
  const [endLocal, setEndLocal] = useState(`${defaults.date}T10:00`);
  const [due, setDue] = useState('');
  const [reminderMins, setReminderMins] = useState<number[]>([15]);
  const [color, setColor] = useState(TASK_COLOR_DEFAULT);
  const [priority, setPriority] = useState('medium');
  const [status, setStatus] = useState('scheduled');
  const [ipId, setIpId] = useState('');
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    onDirtyChange(true);
  }, [onDirtyChange]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeIps = useMemo(
    () =>
      [...ips]
        .filter((ip) => ip.status !== 'archived')
        .sort((a, b) =>
          (a.title ?? a.id).localeCompare(b.title ?? b.id, undefined, { sensitivity: 'base' }),
        ),
    [ips],
  );

  const save = async () => {
    setCreateError(null);
    if (!hasMmg()) {
      const msg = 'Backend unavailable';
      setCreateError(msg);
      flashStatus(msg, 'error');
      return;
    }
    const titleTrimmed = title.trim();
    if (!titleTrimmed) {
      const msg = 'Enter a task name.';
      setCreateError(msg);
      flashStatus(msg, 'error');
      return;
    }
    const ip = ipId ? activeIps.find((row) => row.id === ipId) : undefined;
    const ipSlug = ip?.path.split('/')[1];
    if (ipId && !ipSlug) {
      const msg = 'Could not resolve IP slug for task creation.';
      setCreateError(msg);
      flashStatus(msg, 'error');
      return;
    }
    setSaving(true);
    try {
      const record: Record<string, unknown> = {
        title: titleTrimmed,
        status,
        priority,
        urgency: 'normal',
        color,
        allDay,
        ...(isMilestone ? { isMilestone: true } : {}),
      };
      if (ip) record.ipId = ip.id;
      if (allDay) {
        if (startDay) {
          const bounds = allDayIsoBounds(startDay, endDay || startDay);
          record.scheduledStart = bounds.start;
          record.scheduledEnd = bounds.end;
        }
      } else {
        if (startLocal) record.scheduledStart = fromDatetimeLocalValue(startLocal);
        if (endLocal) record.scheduledEnd = fromDatetimeLocalValue(endLocal);
      }
      if (due) record.dueAt = `${due}T12:00:00.000Z`;
      if (reminderMins.length > 0) {
        record.reminders = reminderMins.map((minutesBefore) => ({ minutesBefore }));
      }

      const result = await window.mmg.entities.create({
        entityType: 'task',
        ...(ipSlug ? { ipSlug } : {}),
        record,
      });
      if (!result.ok) {
        const msg =
          result.findings?.map((f) => f.message).filter(Boolean).join('; ') ||
          result.message ||
          'Create failed';
        setCreateError(msg);
        flashStatus(msg, 'error');
        return;
      }
      flashStatus(`Created task: ${result.detail.summary.title ?? result.detail.summary.id}`, 'success');
      onClose();
      onChanged?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setCreateError(msg);
      flashStatus(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel task-editor-shell">
      <div className="task-editor-header">
        <h3>New task</h3>
        <button
          type="button"
          className="kf-icon-btn"
          title="Close"
          aria-label="Close"
          data-testid="task-editor-close"
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="task-editor-body">
        <div className="form-grid task-editor-meta-grid">
          <label className="form-field" style={{ gridColumn: '1 / -1' }}>
            <span>Title</span>
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void save();
              }}
            />
          </label>
          {activeIps.length > 0 ? (
            <label className="form-field">
              <span>IP class (optional)</span>
              <select value={ipId} onChange={(e) => setIpId(e.target.value)}>
                <option value="">No IP</option>
                {activeIps.map((ip) => (
                  <option key={ip.id} value={ip.id}>
                    {ip.title ?? ip.id}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="form-field">
            <span>Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {['inbox', 'backlog', 'planned', 'in_progress', 'scheduled', 'blocked'].map((s) => (
                <option key={s} value={s}>
                  {formatLabel(s)}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Priority</span>
            <select value={priority} onChange={(e) => setPriority(e.target.value)}>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {formatLabel(p)}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field reminder-preset-option">
            <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
            <span>All-day</span>
          </label>
          <label className="form-field reminder-preset-option">
            <input
              type="checkbox"
              checked={isMilestone}
              onChange={(e) => {
                setIsMilestone(e.target.checked);
                if (e.target.checked) setEndDay(startDay);
              }}
            />
            <span>Milestone</span>
          </label>
          {allDay ? (
            <>
              <label className="form-field">
                <span>Start date</span>
                <input type="date" value={startDay} onChange={(e) => setStartDay(e.target.value)} />
              </label>
              <label className="form-field">
                <span>End date</span>
                <input type="date" value={endDay} onChange={(e) => setEndDay(e.target.value)} />
              </label>
            </>
          ) : (
            <>
              <label className="form-field">
                <span>Start</span>
                <input
                  type="datetime-local"
                  value={startLocal}
                  onChange={(e) => setStartLocal(e.target.value)}
                />
              </label>
              <label className="form-field">
                <span>End</span>
                <input type="datetime-local" value={endLocal} onChange={(e) => setEndLocal(e.target.value)} />
              </label>
            </>
          )}
          <label className="form-field">
            <span>Due date</span>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <div className="form-field" style={{ gridColumn: '1 / -1' }}>
            <span>Reminders</span>
            <div className="reminder-preset-grid">
              {REMINDER_PRESETS_MINUTES.map((mins) => (
                <label key={mins} className="form-field reminder-preset-option">
                  <input
                    type="checkbox"
                    checked={reminderMins.includes(mins)}
                    onChange={(e) => {
                      setReminderMins((prev) =>
                        e.target.checked ? [...prev, mins].sort((a, b) => a - b) : prev.filter((m) => m !== mins),
                      );
                    }}
                  />
                  <span>{reminderLabel(mins)}</span>
                </label>
              ))}
            </div>
          </div>
          <label className="form-field" style={{ gridColumn: '1 / -1' }}>
            <span>Colour</span>
            <div className="color-field">
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} title="Pick colour" />
              <div className="color-presets">
                {TASK_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`color-swatch${color === preset ? ' active' : ''}`}
                    style={{ background: preset }}
                    title={preset}
                    aria-label={`Colour ${preset}`}
                    onClick={() => setColor(preset)}
                  />
                ))}
              </div>
            </div>
          </label>
        </div>
        {createError ? (
          <div className="fixture-banner" role="alert">
            {createError}
          </div>
        ) : null}
      </div>
      <div className="toolbar task-editor-footer">
        <button type="button" className="btn primary" disabled={saving} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn" disabled={saving} onClick={onClose}>
          Cancel
        </button>
      </div>
    </section>
  );
}
