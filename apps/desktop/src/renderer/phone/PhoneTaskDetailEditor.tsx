import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Calendar,
  Clock,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  TASK_STATUSES,
  formatTaskStatusLabel,
  normalizeTaskStatus,
} from '@mmg/domain/tasks/workflow';
import { isAssignmentAmendable } from '@mmg/domain/workforce/amendAssignment';
import {
  REMINDER_PRESETS_MINUTES,
  fromDatetimeLocalValue,
  reminderLabel,
  toDatetimeLocalValue,
} from '../lib/datetimeLocal';
import { formatLabel } from '../lib/formatLabel';
import { TASK_COLOR_DEFAULT, TASK_COLOR_PRESETS, normalizeTaskColor } from '../lib/taskColor';
import { useAssigneeDirectory } from '../lib/taskAssignee';
import {
  PHONE_TASK_EDITOR_TABS,
  TASK_PRIORITIES,
  TASK_REVIEW_STATES,
  TASK_URGENCIES,
  collectTaskPreviewAttachments,
  normalizeOriginatingPrompt,
  normalizeReminders,
  type PhoneTaskEditorTab,
  type RawPromptAttachment,
  type TaskAssignmentRecord,
  type TaskEditorDraft,
  type TaskReminder,
} from '../lib/taskFields';
import {
  ChatAttachmentLightbox,
  useChatAttachmentPreview,
  type LightboxAttachmentItem,
} from '../modules/workforce/ChatAttachmentLightbox';
import { flashStatus } from '../state/statusBar';

export type PhoneTaskEntityOption = {
  id: string;
  title: string;
  status?: string;
  ipId?: string;
};

export type PhoneTaskRecord = {
  id: string;
  title: string;
  description?: string;
  acceptanceCriteria?: string;
  originatingPromptText?: string;
  assignmentLifecycle?: string;
  hasAssignment?: boolean;
  status?: string;
  priority?: string;
  urgency?: string;
  assignee?: string;
  projectId?: string;
  sprintId?: string;
  ipId?: string;
  assetId?: string;
  dependsOn?: string[];
  dueAt?: string;
  scheduledStart?: string;
  scheduledEnd?: string;
  allDay?: boolean;
  isMilestone?: boolean;
  reminders?: TaskReminder[];
  reviewState?: string;
  taskType?: string;
  tags?: string[];
  color?: string;
  /** Full canonical record snapshot when available (preserves untouched fields & attachments). */
  rawRecord?: Record<string, unknown>;
};

export function taskToDraft(task: PhoneTaskRecord): TaskEditorDraft {
  const rec = task.rawRecord ?? {};
  const assignment =
    rec.assignment && typeof rec.assignment === 'object' && !Array.isArray(rec.assignment)
      ? (rec.assignment as TaskAssignmentRecord)
      : undefined;
  return {
    title: task.title,
    description: task.description ?? (typeof rec.description === 'string' ? rec.description : ''),
    status: normalizeTaskStatus(task.status ?? (typeof rec.status === 'string' ? rec.status : 'inbox')),
    priority: task.priority ?? (typeof rec.priority === 'string' ? rec.priority : 'medium'),
    urgency: task.urgency ?? (typeof rec.urgency === 'string' ? rec.urgency : ''),
    assignee: task.assignee ?? (typeof rec.assignee === 'string' ? rec.assignee : ''),
    projectId: task.projectId ?? (typeof rec.projectId === 'string' ? rec.projectId : ''),
    sprintId: task.sprintId ?? (typeof rec.sprintId === 'string' ? rec.sprintId : ''),
    ipId: task.ipId ?? (typeof rec.ipId === 'string' ? rec.ipId : ''),
    assetId: task.assetId ?? (typeof rec.assetId === 'string' ? rec.assetId : ''),
    dependsOn: task.dependsOn ?? (Array.isArray(rec.dependsOn) ? rec.dependsOn.map(String) : []),
    dueAt: task.dueAt ?? (typeof rec.dueAt === 'string' ? rec.dueAt : ''),
    scheduledStart: task.scheduledStart ?? (typeof rec.scheduledStart === 'string' ? rec.scheduledStart : ''),
    scheduledEnd: task.scheduledEnd ?? (typeof rec.scheduledEnd === 'string' ? rec.scheduledEnd : ''),
    allDay: task.allDay ?? Boolean(rec.allDay),
    isMilestone: task.isMilestone ?? Boolean(rec.isMilestone),
    reminders: task.reminders ?? normalizeReminders(rec.reminders),
    reviewState: task.reviewState ?? (typeof rec.reviewState === 'string' ? rec.reviewState : ''),
    taskType: task.taskType ?? (typeof rec.taskType === 'string' ? rec.taskType : ''),
    tags: task.tags ?? (Array.isArray(rec.tags) ? rec.tags.map(String) : []),
    color: normalizeTaskColor(task.color ?? rec.color) ?? '',
    acceptanceCriteria:
      task.acceptanceCriteria ??
      (typeof assignment?.acceptanceCriteria === 'string' ? assignment.acceptanceCriteria : ''),
  };
}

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

function PhoneTaskAttachmentTile({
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
  const displayName = resolvedName ?? (preview === null ? 'Loading…' : 'Attachment');

  return (
    <button
      type="button"
      className="worklog-prompt-att-card"
      title={`Preview ${displayName}`}
      aria-label={`Preview ${displayName}`}
      data-testid={`phone-task-attachment-${att.id}`}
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
          data-testid={`phone-task-attachment-thumb-${att.id}`}
        />
      ) : (
        <span className="worklog-prompt-att-icon" aria-hidden="true">
          {isImage ? <ImageIcon size={16} /> : <Paperclip size={15} />}
        </span>
      )}
      <span className="worklog-prompt-att-name">{displayName}</span>
    </button>
  );
}

function tabIcon(id: PhoneTaskEditorTab) {
  switch (id) {
    case 'core':
      return <FileText size={13} aria-hidden="true" />;
    case 'scope':
      return <Users size={13} aria-hidden="true" />;
    case 'schedule':
      return <Calendar size={13} aria-hidden="true" />;
    case 'meta':
      return <SlidersHorizontal size={13} aria-hidden="true" />;
  }
}

export function PhoneTaskDetailEditor({
  task,
  allTasks,
  projects,
  sprints,
  ips,
  assets,
  queued,
  saving,
  initialTab = 'core',
  onBack,
  onSave,
  onArchive,
  onDelete,
}: {
  task: PhoneTaskRecord;
  allTasks: readonly PhoneTaskRecord[];
  projects: readonly PhoneTaskEntityOption[];
  sprints: readonly PhoneTaskEntityOption[];
  ips: readonly PhoneTaskEntityOption[];
  assets: readonly PhoneTaskEntityOption[];
  queued: boolean;
  saving: boolean;
  initialTab?: PhoneTaskEditorTab;
  onBack: () => void;
  onSave: (draft: TaskEditorDraft) => Promise<boolean>;
  onArchive: (draft: TaskEditorDraft) => Promise<void>;
  onDelete: (task: PhoneTaskRecord) => Promise<void>;
}) {
  const [activeTab, setActiveTab] = useState<PhoneTaskEditorTab>(initialTab);
  const [draft, setDraft] = useState<TaskEditorDraft>(() => taskToDraft(task));
  const [dirty, setDirty] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [customReminderMins, setCustomReminderMins] = useState('');
  const [lightboxItem, setLightboxItem] = useState<LightboxAttachmentItem | null>(null);

  const hydratedIdRef = useRef<string>(task.id);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // Re-hydrate when switching to a different task, or when a background detail
  // fetch enriches the current task while the user has not started editing yet.
  useEffect(() => {
    if (hydratedIdRef.current !== task.id) {
      hydratedIdRef.current = task.id;
      setDraft(taskToDraft(task));
      setDirty(false);
      setActiveTab(initialTab);
      setTagInput('');
      setCustomReminderMins('');
      return;
    }
    if (!dirtyRef.current) {
      setDraft(taskToDraft(task));
    }
  }, [task, initialTab]);

  const assignees = useAssigneeDirectory(true);

  const updateDraft = useCallback((patch: Partial<TaskEditorDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  }, []);

  const rawRecord = task.rawRecord ?? {};
  const assignment =
    rawRecord.assignment && typeof rawRecord.assignment === 'object' && !Array.isArray(rawRecord.assignment)
      ? (rawRecord.assignment as TaskAssignmentRecord)
      : undefined;
  const hasAssignment = Boolean(task.hasAssignment || assignment);
  const lifecycle = task.assignmentLifecycle ?? assignment?.lifecycle;
  const briefLocked = Boolean(hasAssignment && !isAssignmentAmendable(lifecycle));

  const originatingPrompt = useMemo(() => {
    const normalized = normalizeOriginatingPrompt(rawRecord, assignment);
    if (normalized) return normalized;
    if (task.originatingPromptText) {
      return { text: task.originatingPromptText, attachments: [] as RawPromptAttachment[] };
    }
    return null;
  }, [rawRecord, assignment, task.originatingPromptText]);

  const inputRefs = useMemo(
    () =>
      Array.isArray(assignment?.inputRefs)
        ? assignment.inputRefs.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : [],
    [assignment?.inputRefs],
  );

  const { previewAttachments, otherInputRefs } = useMemo(
    () => collectTaskPreviewAttachments(originatingPrompt, inputRefs),
    [originatingPrompt, inputRefs],
  );

  const hasPromptOrAttachments =
    Boolean(originatingPrompt?.text) || previewAttachments.length > 0 || otherInputRefs.length > 0;

  const assigneeChoices = useMemo(() => {
    const current = draft.assignee;
    const choices = assignees.people
      .filter((person) => person.status !== 'disabled' || person.id === current)
      .map((person) => ({ id: person.id, label: assignees.label(person.id) }))
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
    return choices;
  }, [assignees, draft.assignee]);

  const activeProjects = useMemo(
    () =>
      [...projects]
        .filter((p) => p.status !== 'archived' || p.id === draft.projectId)
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })),
    [projects, draft.projectId],
  );

  const activeIps = useMemo(
    () =>
      [...ips]
        .filter((ip) => ip.status !== 'archived' || ip.id === draft.ipId)
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })),
    [ips, draft.ipId],
  );

  const activeSprints = useMemo(
    () =>
      [...sprints]
        .filter((s) => s.status !== 'archived' || s.id === draft.sprintId)
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })),
    [sprints, draft.sprintId],
  );

  const assetSuggestions = useMemo(
    () =>
      [...assets]
        .filter((a) => a.status !== 'archived' && (!draft.ipId || !a.ipId || a.ipId === draft.ipId))
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })),
    [assets, draft.ipId],
  );

  const availablePredecessors = useMemo(
    () =>
      allTasks
        .filter((t) => t.id !== task.id && !draft.dependsOn.includes(t.id))
        .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })),
    [allTasks, task.id, draft.dependsOn],
  );

  const taskTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of allTasks) map.set(t.id, t.title);
    return map;
  }, [allTasks]);

  const customReminders = useMemo(
    () =>
      draft.reminders.filter(
        (r) => !(REMINDER_PRESETS_MINUTES as readonly number[]).includes(r.minutesBefore),
      ),
    [draft.reminders],
  );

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

  const handleAddTag = () => {
    const cleaned = tagInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (cleaned.length === 0) return;
    const next = [...draft.tags];
    for (const t of cleaned) {
      if (!next.includes(t)) next.push(t);
    }
    updateDraft({ tags: next });
    setTagInput('');
  };

  const handleAddCustomReminder = () => {
    const parsed = Number(customReminderMins);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 40320) {
      flashStatus('Enter reminder minutes between 0 and 40320.', 'warning');
      return;
    }
    const mins = Math.round(parsed);
    const next = [
      ...draft.reminders.filter((r) => r.minutesBefore !== mins),
      { minutesBefore: mins },
    ].sort((a, b) => a.minutesBefore - b.minutesBefore);
    updateDraft({ reminders: next });
    setCustomReminderMins('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) return;
    const ok = await onSave(draft);
    if (ok) setDirty(false);
  };

  return (
    <div className="phone-screen" data-testid="phone-task-detail">
      <div className="phone-detail-bar">
        <button
          type="button"
          className="phone-back-btn"
          data-testid="phone-tasks-back-btn"
          onClick={onBack}
        >
          <ArrowLeft size={16} />
          <span>Tasks</span>
        </button>
        <span className="kf-badge">{formatTaskStatusLabel(draft.status)}</span>
        {dirty ? (
          <span className="kf-badge is-warn" data-testid="phone-task-dirty-badge">
            Unsaved
          </span>
        ) : null}
        {queued ? (
          <span
            className="kf-badge is-warn"
            title="Not saved — home unreachable"
            data-testid="phone-task-queued-badge"
          >
            Queued
          </span>
        ) : null}
      </div>

      <div
        className="kf-subnav phone-task-subnav"
        role="tablist"
        aria-label="Task editor sections"
        data-testid="phone-task-subnav"
      >
        {PHONE_TASK_EDITOR_TABS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`folio-mode-tab${active ? ' is-active' : ''}`}
              data-testid={`phone-task-tab-${item.id}`}
              onClick={() => setActiveTab(item.id)}
            >
              {tabIcon(item.id)}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <form
        className="phone-card phone-task-detail-form"
        onSubmit={(e) => void handleSubmit(e)}
      >
        <div className="phone-task-tab-body" role="tabpanel" data-testid={`phone-task-panel-${activeTab}`}>
          {activeTab === 'core' ? (
            <>
              <label className="form-field">
                <span>Title</span>
                <input
                  className="phone-input"
                  value={draft.title}
                  onChange={(e) => updateDraft({ title: e.target.value })}
                  aria-label="Title"
                  data-testid="phone-task-field-title"
                  required
                />
              </label>

              <label className="form-field">
                <span>Status</span>
                <select
                  className="phone-input"
                  aria-label="Task status"
                  data-testid="phone-task-detail-status-select"
                  disabled={saving}
                  value={draft.status}
                  onChange={(e) => updateDraft({ status: e.target.value })}
                >
                  {TASK_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {formatTaskStatusLabel(st)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="phone-task-field-row">
                <label className="form-field">
                  <span>Priority</span>
                  <select
                    className="phone-input"
                    aria-label="Priority"
                    data-testid="phone-task-field-priority"
                    value={draft.priority}
                    onChange={(e) => updateDraft({ priority: e.target.value })}
                  >
                    <option value="">—</option>
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {formatLabel(p)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span>Urgency</span>
                  <select
                    className="phone-input"
                    aria-label="Urgency"
                    data-testid="phone-task-field-urgency"
                    value={draft.urgency}
                    onChange={(e) => updateDraft({ urgency: e.target.value })}
                  >
                    <option value="">—</option>
                    {TASK_URGENCIES.map((u) => (
                      <option key={u} value={u}>
                        {formatLabel(u)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="form-field phone-task-notes-field">
                <span>Description</span>
                <textarea
                  className="phone-input"
                  rows={5}
                  value={draft.description}
                  onChange={(e) => updateDraft({ description: e.target.value })}
                  aria-label="Description"
                  disabled={briefLocked}
                  data-testid="phone-task-description-input"
                />
              </label>

              {hasAssignment ? (
                <label className="form-field">
                  <span>Acceptance criteria</span>
                  <textarea
                    className="phone-input"
                    rows={4}
                    value={draft.acceptanceCriteria}
                    onChange={(e) => updateDraft({ acceptanceCriteria: e.target.value })}
                    aria-label="Acceptance criteria"
                    disabled={briefLocked}
                    data-testid="phone-task-acceptance-criteria-input"
                  />
                </label>
              ) : null}

              {briefLocked ? (
                <p className="phone-item-sub" role="status" data-testid="phone-task-brief-locked-note">
                  Brief edits are locked while this assignment is{' '}
                  {lifecycle?.replace(/_/g, ' ') ?? 'not amendable'}. Use Stop and amend on the desk if it is executing.
                </p>
              ) : null}

              {hasPromptOrAttachments ? (
                <section className="kf-section phone-task-prompt-section" data-testid="phone-task-original-prompt">
                  <div className="phone-card-head">
                    <span className="phone-card-title">Original prompt (read-only)</span>
                    {originatingPrompt?.sentAt ? (
                      <span className="kf-badge is-muted">
                        <Clock size={11} aria-hidden="true" /> {formatPromptTimestamp(originatingPrompt.sentAt)}
                      </span>
                    ) : null}
                  </div>
                  {originatingPrompt?.text ? (
                    <p className="phone-item-sub phone-task-prompt-prose" data-testid="phone-task-original-prompt-text">
                      {originatingPrompt.text}
                    </p>
                  ) : null}
                  {previewAttachments.length > 0 ? (
                    <div
                      className="worklog-prompt-attachments"
                      aria-label="Linked task attachments"
                      data-testid="phone-task-detail-attachments"
                    >
                      {previewAttachments.map((att) => (
                        <PhoneTaskAttachmentTile
                          key={att.id}
                          att={att}
                          onOpen={setLightboxItem}
                        />
                      ))}
                    </div>
                  ) : null}
                  {otherInputRefs.length > 0 ? (
                    <div className="kf-rel-chips">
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
            </>
          ) : null}

          {activeTab === 'scope' ? (
            <>
              <label className="form-field">
                <span>Assignee</span>
                <select
                  className="phone-input"
                  aria-label="Assignee"
                  data-testid="phone-task-field-assignee"
                  value={draft.assignee}
                  onChange={(e) => updateDraft({ assignee: e.target.value })}
                >
                  <option value="">Unassigned</option>
                  {draft.assignee && !assigneeChoices.some((c) => c.id === draft.assignee) ? (
                    <option value={draft.assignee}>{draft.assignee}</option>
                  ) : null}
                  {assigneeChoices.map((choice) => (
                    <option key={choice.id} value={choice.id}>
                      {choice.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>Project</span>
                <select
                  className="phone-input"
                  aria-label="Project"
                  data-testid="phone-task-field-projectId"
                  value={draft.projectId}
                  onChange={(e) => updateDraft({ projectId: e.target.value })}
                >
                  <option value="">No project</option>
                  {draft.projectId && !activeProjects.some((p) => p.id === draft.projectId) ? (
                    <option value={draft.projectId}>{draft.projectId}</option>
                  ) : null}
                  {activeProjects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>Sprint</span>
                {activeSprints.length > 0 ? (
                  <select
                    className="phone-input"
                    aria-label="Sprint"
                    data-testid="phone-task-field-sprintId"
                    value={draft.sprintId}
                    onChange={(e) => updateDraft({ sprintId: e.target.value })}
                  >
                    <option value="">No sprint</option>
                    {draft.sprintId && !activeSprints.some((s) => s.id === draft.sprintId) ? (
                      <option value={draft.sprintId}>{draft.sprintId}</option>
                    ) : null}
                    {activeSprints.map((sprint) => (
                      <option key={sprint.id} value={sprint.id}>
                        {sprint.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="phone-input"
                    aria-label="Sprint ID"
                    data-testid="phone-task-field-sprintId"
                    placeholder="Sprint ID"
                    value={draft.sprintId}
                    onChange={(e) => updateDraft({ sprintId: e.target.value })}
                  />
                )}
              </label>

              <label className="form-field">
                <span>IP class</span>
                <select
                  className="phone-input"
                  aria-label="IP class"
                  data-testid="phone-task-field-ipId"
                  value={draft.ipId}
                  onChange={(e) => {
                    const nextIp = e.target.value;
                    updateDraft({ ipId: nextIp, ...(nextIp ? {} : { assetId: '' }) });
                  }}
                >
                  <option value="">No IP</option>
                  {draft.ipId && !activeIps.some((ip) => ip.id === draft.ipId) ? (
                    <option value={draft.ipId}>{draft.ipId}</option>
                  ) : null}
                  {activeIps.map((ip) => (
                    <option key={ip.id} value={ip.id}>
                      {ip.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>Asset ID</span>
                <input
                  className="phone-input"
                  list="phone-task-asset-options"
                  aria-label="Asset ID"
                  data-testid="phone-task-field-assetId"
                  placeholder="Optional asset ID"
                  value={draft.assetId}
                  onChange={(e) => updateDraft({ assetId: e.target.value })}
                />
                {assetSuggestions.length > 0 ? (
                  <datalist id="phone-task-asset-options">
                    {assetSuggestions.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.title}
                      </option>
                    ))}
                  </datalist>
                ) : null}
              </label>

              <div className="form-field">
                <span>Predecessor tasks</span>
                {draft.dependsOn.length > 0 ? (
                  <div className="phone-task-chip-list" data-testid="phone-task-dependsOn-chips">
                    {draft.dependsOn.map((depId) => (
                      <span key={depId} className="phone-task-chip">
                        <span>{taskTitleById.get(depId) ?? depId}</span>
                        <button
                          type="button"
                          className="phone-task-chip-remove"
                          aria-label={`Remove predecessor ${taskTitleById.get(depId) ?? depId}`}
                          onClick={() =>
                            updateDraft({ dependsOn: draft.dependsOn.filter((id) => id !== depId) })
                          }
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}
                <select
                  className="phone-input"
                  aria-label="Add predecessor task"
                  data-testid="phone-task-field-dependsOn"
                  value=""
                  onChange={(e) => {
                    const picked = e.target.value;
                    if (!picked || draft.dependsOn.includes(picked)) return;
                    updateDraft({ dependsOn: [...draft.dependsOn, picked] });
                  }}
                >
                  <option value="">
                    {availablePredecessors.length > 0 ? 'Add predecessor task…' : 'No other tasks available'}
                  </option>
                  {availablePredecessors.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.title}
                    </option>
                  ))}
                </select>
              </div>
            </>
          ) : null}

          {activeTab === 'schedule' ? (
            <>
              <div className="form-field">
                <span>Due</span>
                <div className="phone-task-date-row">
                  <input
                    type="datetime-local"
                    className="phone-input"
                    aria-label="Due"
                    data-testid="phone-task-field-dueAt"
                    value={toDatetimeLocalValue(draft.dueAt)}
                    onChange={(e) => {
                      const v = e.target.value;
                      updateDraft({ dueAt: v ? fromDatetimeLocalValue(v) : '' });
                    }}
                  />
                  <button
                    type="button"
                    className="kf-icon-btn"
                    title="Clear due date"
                    aria-label="Clear due date"
                    disabled={!draft.dueAt}
                    onClick={() => updateDraft({ dueAt: '' })}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="form-field">
                <span>Start</span>
                <div className="phone-task-date-row">
                  <input
                    type="datetime-local"
                    className="phone-input"
                    aria-label="Start"
                    data-testid="phone-task-field-scheduledStart"
                    value={toDatetimeLocalValue(draft.scheduledStart)}
                    onChange={(e) => {
                      const v = e.target.value;
                      updateDraft({
                        scheduledStart: v ? fromDatetimeLocalValue(v) : '',
                        ...(v ? { allDay: false } : {}),
                      });
                    }}
                  />
                  <button
                    type="button"
                    className="kf-icon-btn"
                    title="Clear start"
                    aria-label="Clear start"
                    disabled={!draft.scheduledStart}
                    onClick={() => updateDraft({ scheduledStart: '' })}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="form-field">
                <span>End</span>
                <div className="phone-task-date-row">
                  <input
                    type="datetime-local"
                    className="phone-input"
                    aria-label="End"
                    data-testid="phone-task-field-scheduledEnd"
                    value={toDatetimeLocalValue(draft.scheduledEnd)}
                    onChange={(e) => {
                      const v = e.target.value;
                      updateDraft({
                        scheduledEnd: v ? fromDatetimeLocalValue(v) : '',
                        ...(v ? { allDay: false } : {}),
                      });
                    }}
                  />
                  <button
                    type="button"
                    className="kf-icon-btn"
                    title="Clear end"
                    aria-label="Clear end"
                    disabled={!draft.scheduledEnd}
                    onClick={() => updateDraft({ scheduledEnd: '' })}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="phone-task-field-row">
                <label className="phone-task-checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.allDay}
                    data-testid="phone-task-field-allDay"
                    onChange={(e) => {
                      const on = e.target.checked;
                      const patch: Partial<TaskEditorDraft> = { allDay: on };
                      if (on) {
                        const startDay = draft.scheduledStart.slice(0, 10);
                        const endDay = (draft.scheduledEnd || draft.scheduledStart).slice(0, 10);
                        if (startDay) {
                          patch.scheduledStart = `${startDay}T00:00:00.000Z`;
                          patch.scheduledEnd = `${endDay || startDay}T23:59:59.999Z`;
                        }
                      }
                      updateDraft(patch);
                    }}
                  />
                  <span>All-day</span>
                </label>

                <label className="phone-task-checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.isMilestone}
                    data-testid="phone-task-field-isMilestone"
                    onChange={(e) => updateDraft({ isMilestone: e.target.checked })}
                  />
                  <span>Milestone</span>
                </label>
              </div>

              <div className="form-field" data-testid="phone-task-field-reminders">
                <span>Reminders</span>
                <div className="reminder-preset-grid">
                  {REMINDER_PRESETS_MINUTES.map((mins) => {
                    const checked = draft.reminders.some((r) => r.minutesBefore === mins);
                    return (
                      <label key={mins} className="phone-task-checkbox-row">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [
                                  ...draft.reminders.filter((r) => r.minutesBefore !== mins),
                                  { minutesBefore: mins },
                                ].sort((a, b) => a.minutesBefore - b.minutesBefore)
                              : draft.reminders.filter((r) => r.minutesBefore !== mins);
                            updateDraft({ reminders: next });
                          }}
                        />
                        <span>{reminderLabel(mins)}</span>
                      </label>
                    );
                  })}
                </div>
                {customReminders.length > 0 ? (
                  <div className="phone-task-chip-list">
                    {customReminders.map((rem) => (
                      <span key={rem.minutesBefore} className="phone-task-chip">
                        <span>{reminderLabel(rem.minutesBefore)}</span>
                        <button
                          type="button"
                          className="phone-task-chip-remove"
                          aria-label={`Remove reminder ${reminderLabel(rem.minutesBefore)}`}
                          onClick={() =>
                            updateDraft({
                              reminders: draft.reminders.filter((r) => r.minutesBefore !== rem.minutesBefore),
                            })
                          }
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="phone-task-date-row">
                  <input
                    type="number"
                    min={0}
                    max={40320}
                    className="phone-input"
                    placeholder="Custom minutes before…"
                    aria-label="Custom reminder minutes before"
                    value={customReminderMins}
                    onChange={(e) => setCustomReminderMins(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomReminder();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="kf-icon-btn is-accent"
                    title="Add reminder"
                    aria-label="Add reminder"
                    onClick={handleAddCustomReminder}
                  >
                    <Plus size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </>
          ) : null}

          {activeTab === 'meta' ? (
            <>
              <label className="form-field">
                <span>Review state</span>
                <select
                  className="phone-input"
                  aria-label="Review state"
                  data-testid="phone-task-field-reviewState"
                  value={draft.reviewState}
                  onChange={(e) => updateDraft({ reviewState: e.target.value })}
                >
                  <option value="">—</option>
                  {TASK_REVIEW_STATES.map((state) => (
                    <option key={state} value={state}>
                      {formatLabel(state)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                <span>Job type</span>
                <input
                  className="phone-input"
                  aria-label="Job type"
                  data-testid="phone-task-field-taskType"
                  placeholder="e.g. software, research, writing…"
                  value={draft.taskType}
                  onChange={(e) => updateDraft({ taskType: e.target.value })}
                />
              </label>

              <div className="form-field" data-testid="phone-task-field-tags">
                <span>Tags</span>
                {draft.tags.length > 0 ? (
                  <div className="phone-task-chip-list">
                    {draft.tags.map((tag) => (
                      <span key={tag} className="phone-task-chip">
                        <span>{tag}</span>
                        <button
                          type="button"
                          className="phone-task-chip-remove"
                          aria-label={`Remove tag ${tag}`}
                          onClick={() => updateDraft({ tags: draft.tags.filter((t) => t !== tag) })}
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="phone-task-date-row">
                  <input
                    className="phone-input"
                    placeholder="Add tag…"
                    aria-label="Add tag"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="kf-icon-btn is-accent"
                    title="Add tag"
                    aria-label="Add tag"
                    onClick={handleAddTag}
                  >
                    <Plus size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="form-field" data-testid="phone-task-field-color">
                <span>Colour</span>
                <div className="color-field phone-task-color-field">
                  <input
                    type="color"
                    aria-label="Task colour"
                    value={normalizeTaskColor(draft.color) ?? TASK_COLOR_DEFAULT}
                    onChange={(e) => updateDraft({ color: e.target.value })}
                    title="Pick colour"
                  />
                  <div className="color-presets">
                    {TASK_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={`color-swatch${normalizeTaskColor(draft.color) === preset ? ' active' : ''}`}
                        style={{ background: preset }}
                        title={preset}
                        aria-label={`Colour ${preset}`}
                        onClick={() => updateDraft({ color: preset })}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn"
                    disabled={!draft.color}
                    onClick={() => updateDraft({ color: '' })}
                  >
                    Default
                  </button>
                </div>
              </div>

              <div className="phone-task-danger-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={saving}
                  data-testid="phone-task-archive-btn"
                  onClick={() => void onArchive(draft)}
                >
                  <Archive size={14} aria-hidden="true" />
                  <span>Archive</span>
                </button>
                <button
                  type="button"
                  className="btn danger"
                  disabled={saving}
                  data-testid="phone-task-delete-btn"
                  onClick={() => void onDelete(task)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </div>
            </>
          ) : null}
        </div>

        <div className="phone-task-save-bar" data-testid="phone-task-save-bar">
          <button
            type="submit"
            className="btn primary phone-full-btn"
            disabled={saving || !draft.title.trim()}
            data-testid="phone-task-save-btn"
          >
            <Save size={15} />
            <span>{saving ? 'Saving…' : dirty ? 'Save changes' : 'Save changes'}</span>
          </button>
        </div>
      </form>

      <ChatAttachmentLightbox
        item={lightboxItem}
        onClose={() => setLightboxItem(null)}
        onOpenExternal={handleOpenExternalAttachment}
      />
    </div>
  );
}
