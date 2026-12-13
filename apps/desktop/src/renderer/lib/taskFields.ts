import { TASK_STATUSES } from '@mmg/domain/tasks/workflow';
import { normalizeTaskColor } from './taskColor';

export const TASK_PRIORITIES = ['critical', 'high', 'medium', 'low', 'someday'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_URGENCIES = ['urgent', 'normal', 'someday'] as const;
export type TaskUrgency = (typeof TASK_URGENCIES)[number];

export const TASK_REVIEW_STATES = [
  'requires_review',
  'under_review',
  'changes_required',
  'approved',
  'final',
] as const;
export type TaskReviewState = (typeof TASK_REVIEW_STATES)[number];

export type TaskFieldDef =
  | {
      key: string;
      label: string;
      kind: 'text' | 'date' | 'datetime' | 'number' | 'ipSelect' | 'projectSelect' | 'color' | 'checkbox';
      fullWidth?: boolean;
    }
  | { key: string; label: string; kind: 'textarea'; rows?: number; fullWidth?: boolean }
  | { key: string; label: string; kind: 'select'; options: readonly string[] }
  | { key: string; label: string; kind: 'employeeSelect' }
  | { key: string; label: string; kind: 'stringArray' }
  | { key: string; label: string; kind: 'reminders' };

/**
 * Canonical task editor field definitions shared between Desktop (`EntityEditor`)
 * and Phone (`PhoneTasks`) so both surfaces stay in strict field-level parity.
 */
export const TASK_FIELD_DEFS: readonly TaskFieldDef[] = [
  { key: 'title', label: 'Title', kind: 'text', fullWidth: true },
  { key: 'description', label: 'Description', kind: 'textarea', rows: 6, fullWidth: true },
  { key: 'status', label: 'Status', kind: 'select', options: TASK_STATUSES },
  { key: 'assignee', label: 'Assignee', kind: 'employeeSelect' },
  { key: 'projectId', label: 'Project', kind: 'projectSelect' },
  { key: 'sprintId', label: 'Sprint ID', kind: 'text' },
  { key: 'ipId', label: 'IP class', kind: 'ipSelect' },
  { key: 'assetId', label: 'Asset ID', kind: 'text' },
  { key: 'priority', label: 'Priority', kind: 'select', options: TASK_PRIORITIES },
  { key: 'urgency', label: 'Urgency', kind: 'select', options: TASK_URGENCIES },
  { key: 'reviewState', label: 'Review state', kind: 'select', options: TASK_REVIEW_STATES },
  { key: 'taskType', label: 'Job type', kind: 'text' },
  { key: 'dueAt', label: 'Due', kind: 'datetime' },
  { key: 'scheduledStart', label: 'Start', kind: 'datetime' },
  { key: 'scheduledEnd', label: 'End', kind: 'datetime' },
  { key: 'allDay', label: 'All-day', kind: 'checkbox' },
  { key: 'isMilestone', label: 'Milestone', kind: 'checkbox' },
  { key: 'tags', label: 'Tags', kind: 'stringArray' },
  { key: 'reminders', label: 'Reminders', kind: 'reminders' },
  { key: 'color', label: 'Colour', kind: 'color' },
];

export const TASK_FIELD_KEYS = TASK_FIELD_DEFS.map((field) => field.key);

export type PhoneTaskEditorTab = 'core' | 'scope' | 'schedule' | 'meta';

export const PHONE_TASK_EDITOR_TABS: ReadonlyArray<{ id: PhoneTaskEditorTab; label: string }> = [
  { id: 'core', label: 'Core' },
  { id: 'scope', label: 'People & Scope' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'meta', label: 'Details & Meta' },
];

export const PHONE_TASK_FIELD_KEYS_BY_TAB: Record<PhoneTaskEditorTab, readonly string[]> = {
  core: ['title', 'status', 'priority', 'urgency', 'description'],
  scope: ['assignee', 'projectId', 'sprintId', 'ipId', 'assetId', 'dependsOn'],
  schedule: ['dueAt', 'scheduledStart', 'scheduledEnd', 'allDay', 'isMilestone', 'reminders'],
  meta: ['reviewState', 'taskType', 'tags', 'color'],
};

export type TaskReminder = {
  minutesBefore: number;
  firedAt?: string;
};

export type RawPromptAttachment = {
  id: string;
  name?: string;
  kind?: string;
  mimeType?: string;
  byteSize?: number;
};

export type RawOriginatingPrompt = {
  text?: string;
  sentAt?: string;
  employeeId?: string;
  attachments?: RawPromptAttachment[];
};

export type TaskAssignmentRecord = {
  lifecycle?: string;
  workKind?: string;
  acceptanceCriteria?: string;
  routedReason?: string;
  routedFromEmployeeId?: string;
  inputRefs?: string[];
  originatingPrompt?: string | RawOriginatingPrompt;
};

export type NormalizedOriginatingPrompt = {
  text: string;
  sentAt?: string;
  attachments: RawPromptAttachment[];
};

export function normalizeOriginatingPrompt(
  record: Record<string, unknown>,
  assignment?: TaskAssignmentRecord,
): NormalizedOriginatingPrompt | null {
  const candidate = (record.originatingPrompt ?? assignment?.originatingPrompt) as
    | string
    | RawOriginatingPrompt
    | undefined;
  if (!candidate) return null;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    return trimmed ? { text: trimmed, attachments: [] } : null;
  }
  const text = typeof candidate.text === 'string' ? candidate.text.trim() : '';
  const attachments = Array.isArray(candidate.attachments)
    ? candidate.attachments.filter((item): item is RawPromptAttachment =>
        Boolean(item && typeof item.id === 'string' && item.id.trim()),
      )
    : [];
  if (!text && attachments.length === 0) return null;
  return {
    text,
    sentAt: typeof candidate.sentAt === 'string' ? candidate.sentAt : undefined,
    attachments,
  };
}

export function collectTaskPreviewAttachments(
  originatingPrompt: NormalizedOriginatingPrompt | null,
  inputRefs: readonly string[],
): { previewAttachments: RawPromptAttachment[]; otherInputRefs: string[] } {
  const previewAttachments: RawPromptAttachment[] = [];
  const otherInputRefs: string[] = [];
  const seen = new Set<string>();
  for (const att of originatingPrompt?.attachments ?? []) {
    if (!seen.has(att.id)) {
      seen.add(att.id);
      previewAttachments.push(att);
    }
  }
  for (const ref of inputRefs) {
    if (ref.startsWith('catt_')) {
      if (!seen.has(ref)) {
        seen.add(ref);
        previewAttachments.push({ id: ref });
      }
    } else if (!seen.has(ref)) {
      seen.add(ref);
      otherInputRefs.push(ref);
    }
  }
  return { previewAttachments, otherInputRefs };
}

export function normalizeReminders(raw: unknown): TaskReminder[] {
  if (!Array.isArray(raw)) return [];
  const out: TaskReminder[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const mins = (item as { minutesBefore?: unknown }).minutesBefore;
    if (typeof mins !== 'number' || !Number.isFinite(mins) || mins < 0) continue;
    const firedAt = (item as { firedAt?: unknown }).firedAt;
    out.push({
      minutesBefore: Math.round(mins),
      ...(typeof firedAt === 'string' && firedAt ? { firedAt } : {}),
    });
  }
  return out;
}

/**
 * Drop blank / invalid optional values so AJV accepts the record.
 * Null marks intentional clears for the main-process merge.
 */
export function pruneTaskRecord(record: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...record };
  for (const key of Object.keys(next)) {
    const value = next[key];
    if (value == null || value === '') {
      next[key] = null;
      continue;
    }
    if (key === 'color') {
      const normalized = normalizeTaskColor(value);
      next[key] = normalized ?? null;
    }
    if (typeof value === 'number' && !Number.isFinite(value)) {
      next[key] = null;
    }
  }
  return next;
}

export type TaskEditorDraft = {
  title: string;
  description: string;
  status: string;
  priority: string;
  urgency: string;
  assignee: string;
  projectId: string;
  sprintId: string;
  ipId: string;
  assetId: string;
  dependsOn: string[];
  dueAt: string;
  scheduledStart: string;
  scheduledEnd: string;
  allDay: boolean;
  isMilestone: boolean;
  reminders: TaskReminder[];
  reviewState: string;
  taskType: string;
  tags: string[];
  color: string;
  acceptanceCriteria: string;
};

export function buildTaskSaveRecord(
  baseRecord: Record<string, unknown>,
  draft: TaskEditorDraft,
  hasAssignment: boolean,
): Record<string, unknown> {
  const next: Record<string, unknown> = {
    ...baseRecord,
    title: draft.title.trim(),
    description: draft.description,
    status: draft.status || 'inbox',
    priority: draft.priority || null,
    urgency: draft.urgency || null,
    assignee: draft.assignee.trim() || null,
    projectId: draft.projectId.trim() || null,
    sprintId: draft.sprintId.trim() || null,
    ipId: draft.ipId.trim() || null,
    assetId: draft.assetId.trim() || null,
    dependsOn: draft.dependsOn.length > 0 ? draft.dependsOn : null,
    dueAt: draft.dueAt || null,
    scheduledStart: draft.scheduledStart || null,
    scheduledEnd: draft.scheduledEnd || null,
    allDay: draft.allDay,
    isMilestone: draft.isMilestone,
    reminders: draft.reminders.length > 0 ? draft.reminders : null,
    reviewState: draft.reviewState || null,
    taskType: draft.taskType.trim() || null,
    tags: draft.tags.length > 0 ? draft.tags : null,
    color: normalizeTaskColor(draft.color) ?? null,
  };
  if (hasAssignment || (baseRecord.assignment && typeof baseRecord.assignment === 'object')) {
    const baseAssignment =
      baseRecord.assignment && typeof baseRecord.assignment === 'object' && !Array.isArray(baseRecord.assignment)
        ? { ...(baseRecord.assignment as Record<string, unknown>) }
        : {};
    next.assignment = {
      ...baseAssignment,
      acceptanceCriteria: draft.acceptanceCriteria,
    };
  }
  return pruneTaskRecord(next);
}
