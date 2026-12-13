import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TASK_STATUSES, TASK_STATUS_LABELS } from '@mmg/domain/tasks/workflow';
import { TASK_FIELDS } from '../components/EntityEditor';
import {
  PHONE_TASK_EDITOR_TABS,
  PHONE_TASK_FIELD_KEYS_BY_TAB,
  TASK_FIELD_KEYS,
  TASK_PRIORITIES,
  TASK_REVIEW_STATES,
  TASK_URGENCIES,
  buildTaskSaveRecord,
  type TaskEditorDraft,
} from '../lib/taskFields';
import {
  PhoneTaskDetailEditor,
  taskToDraft,
  type PhoneTaskRecord,
} from './PhoneTaskDetailEditor';
import { draftToOutboxPatch, normalizePhoneTaskRow } from './PhoneTasks';
import { applyPhoneOutboxItem, type PhoneOutboxItem } from './phoneOutbox';

function makeFullTask(overrides: Partial<PhoneTaskRecord> = {}): PhoneTaskRecord {
  const rawRecord: Record<string, unknown> = {
    $schema: 'mmg://schemas/task/1.0.0',
    schemaVersion: '1.0.0',
    id: 'task-parity-1',
    entityType: 'task',
    title: 'Full parity task',
    description: 'Detailed working brief',
    status: 'planned',
    priority: 'high',
    urgency: 'urgent',
    assignee: 'emp-softeng',
    projectId: 'proj-1',
    sprintId: 'sprint-1',
    ipId: 'ip-1',
    assetId: 'asset-1',
    dependsOn: ['task-pred-1'],
    dueAt: '2026-12-20T15:00:00.000Z',
    scheduledStart: '2026-12-18T09:00:00.000Z',
    scheduledEnd: '2026-12-18T11:00:00.000Z',
    allDay: false,
    isMilestone: true,
    reminders: [{ minutesBefore: 15 }, { minutesBefore: 45 }],
    reviewState: 'under_review',
    taskType: 'software',
    tags: ['mobile', 'parity'],
    color: '#4cc9f0',
    boardId: 'board-1',
    boardColumn: 'planned',
    rank: 42,
    checklist: [{ id: 'c1', text: 'Keep untouched', done: false }],
    originatingPrompt: {
      text: 'Bring Phone task editor to full Desktop parity.',
      sentAt: '2026-12-10T07:00:00.000Z',
      attachments: [
        { id: 'catt_img_1', name: 'mockup.png', kind: 'image', mimeType: 'image/png', byteSize: 2048 },
      ],
    },
    assignment: {
      lifecycle: 'delegated',
      workKind: 'software',
      acceptanceCriteria: 'Every canonical field is editable and persisted.',
      inputRefs: ['catt_img_1', 'catt_extra_2'],
    },
  };
  return {
    ...(normalizePhoneTaskRow(rawRecord) as PhoneTaskRecord),
    ...overrides,
  };
}

describe('Phone Tasks — full Desktop parity editor', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('covers 100% of Desktop EntityEditor TASK_FIELDS keys across Phone sub-tabs plus dependsOn', () => {
    const desktopKeys = TASK_FIELDS.map((f) => f.key);
    expect(desktopKeys).toEqual(TASK_FIELD_KEYS);

    const phoneKeys = new Set(
      PHONE_TASK_EDITOR_TABS.flatMap((tab) => PHONE_TASK_FIELD_KEYS_BY_TAB[tab.id]),
    );
    for (const key of desktopKeys) {
      expect(phoneKeys.has(key), `missing Desktop TASK_FIELDS key "${key}" on Phone`).toBe(true);
    }
    expect(phoneKeys.has('dependsOn')).toBe(true);
  });

  it('renders every canonical field, sub-tab, attachments preview, and archive/delete action across tabs', () => {
    const task = makeFullTask();
    const otherTask: PhoneTaskRecord = { id: 'task-pred-1', title: 'Predecessor task', status: 'in_progress' };
    const extraTask: PhoneTaskRecord = { id: 'task-pred-2', title: 'Another task', status: 'backlog' };

    const renderTab = (initialTab: 'core' | 'scope' | 'schedule' | 'meta') =>
      renderToStaticMarkup(
        createElement(PhoneTaskDetailEditor, {
          task,
          allTasks: [task, otherTask, extraTask],
          projects: [{ id: 'proj-1', title: 'BCC Core' }],
          sprints: [{ id: 'sprint-1', title: 'Sprint 12' }],
          ips: [{ id: 'ip-1', title: 'MMG IP' }],
          assets: [{ id: 'asset-1', title: 'Desktop App', ipId: 'ip-1' }],
          queued: false,
          saving: false,
          initialTab,
          onBack: vi.fn(),
          onSave: vi.fn(async () => true),
          onArchive: vi.fn(async () => undefined),
          onDelete: vi.fn(async () => undefined),
        }),
      );

    // Core tab
    const coreHtml = renderTab('core');
    expect(coreHtml).toContain('data-testid="phone-task-subnav"');
    expect(coreHtml).toContain('data-testid="phone-task-save-bar"');
    expect(coreHtml).toContain('data-testid="phone-task-field-title"');
    expect(coreHtml).toContain('data-testid="phone-task-detail-status-select"');
    for (const st of TASK_STATUSES) {
      expect(coreHtml).toContain(TASK_STATUS_LABELS[st]);
    }
    expect(coreHtml).toContain('data-testid="phone-task-field-priority"');
    for (const p of TASK_PRIORITIES) {
      expect(coreHtml).toContain(`value="${p}"`);
    }
    expect(coreHtml).toContain('data-testid="phone-task-field-urgency"');
    for (const u of TASK_URGENCIES) {
      expect(coreHtml).toContain(`value="${u}"`);
    }
    expect(coreHtml).toContain('data-testid="phone-task-description-input"');
    expect(coreHtml).toContain('data-testid="phone-task-acceptance-criteria-input"');
    expect(coreHtml).toContain('data-testid="phone-task-original-prompt"');
    expect(coreHtml).toContain('Bring Phone task editor to full Desktop parity.');
    expect(coreHtml).toContain('data-testid="phone-task-detail-attachments"');
    expect(coreHtml).toContain('data-testid="phone-task-attachment-catt_img_1"');
    expect(coreHtml).toContain('data-testid="phone-task-attachment-catt_extra_2"');

    // People & Scope tab
    const scopeHtml = renderTab('scope');
    expect(scopeHtml).toContain('data-testid="phone-task-field-assignee"');
    expect(scopeHtml).toContain('data-testid="phone-task-field-projectId"');
    expect(scopeHtml).toContain('BCC Core');
    expect(scopeHtml).toContain('data-testid="phone-task-field-sprintId"');
    expect(scopeHtml).toContain('Sprint 12');
    expect(scopeHtml).toContain('data-testid="phone-task-field-ipId"');
    expect(scopeHtml).toContain('MMG IP');
    expect(scopeHtml).toContain('data-testid="phone-task-field-assetId"');
    expect(scopeHtml).toContain('data-testid="phone-task-field-dependsOn"');
    expect(scopeHtml).toContain('data-testid="phone-task-dependsOn-chips"');
    expect(scopeHtml).toContain('Predecessor task');

    // Schedule tab
    const scheduleHtml = renderTab('schedule');
    expect(scheduleHtml).toContain('data-testid="phone-task-field-dueAt"');
    expect(scheduleHtml).toContain('data-testid="phone-task-field-scheduledStart"');
    expect(scheduleHtml).toContain('data-testid="phone-task-field-scheduledEnd"');
    expect(scheduleHtml).toContain('data-testid="phone-task-field-allDay"');
    expect(scheduleHtml).toContain('data-testid="phone-task-field-isMilestone"');
    expect(scheduleHtml).toContain('data-testid="phone-task-field-reminders"');
    expect(scheduleHtml).toContain('15 min before');
    expect(scheduleHtml).toContain('45 min before');

    // Details & Meta tab
    const metaHtml = renderTab('meta');
    expect(metaHtml).toContain('data-testid="phone-task-field-reviewState"');
    for (const r of TASK_REVIEW_STATES) {
      expect(metaHtml).toContain(`value="${r}"`);
    }
    expect(metaHtml).toContain('data-testid="phone-task-field-taskType"');
    expect(metaHtml).toContain('data-testid="phone-task-field-tags"');
    expect(metaHtml).toContain('mobile');
    expect(metaHtml).toContain('parity');
    expect(metaHtml).toContain('data-testid="phone-task-field-color"');
    expect(metaHtml).toContain('data-testid="phone-task-archive-btn"');
    expect(metaHtml).toContain('data-testid="phone-task-delete-btn"');
  });

  it('locks description and acceptanceCriteria when assignment is executing', () => {
    const task = makeFullTask({ assignmentLifecycle: 'executing' });
    const html = renderToStaticMarkup(
      createElement(PhoneTaskDetailEditor, {
        task,
        allTasks: [task],
        projects: [],
        sprints: [],
        ips: [],
        assets: [],
        queued: false,
        saving: false,
        initialTab: 'core',
        onBack: vi.fn(),
        onSave: vi.fn(async () => true),
        onArchive: vi.fn(async () => undefined),
        onDelete: vi.fn(async () => undefined),
      }),
    );

    expect(html).toContain('data-testid="phone-task-brief-locked-note"');
    expect(html).toMatch(/<textarea[^>]*disabled[^>]*data-testid="phone-task-description-input"/);
    expect(html).toMatch(/<textarea[^>]*disabled[^>]*data-testid="phone-task-acceptance-criteria-input"/);
  });

  it('persists every canonical field via buildTaskSaveRecord while preserving untouched fields on record', () => {
    const task = makeFullTask();
    const draft: TaskEditorDraft = {
      ...taskToDraft(task),
      title: 'Updated title',
      description: 'Updated brief',
      status: 'in_progress',
      priority: 'critical',
      urgency: 'normal',
      assignee: 'emp-quade',
      projectId: 'proj-2',
      sprintId: 'sprint-2',
      ipId: 'ip-2',
      assetId: 'asset-2',
      dependsOn: ['task-pred-1', 'task-pred-2'],
      dueAt: '2026-12-22T12:00:00.000Z',
      scheduledStart: '2026-12-21T09:00:00.000Z',
      scheduledEnd: '2026-12-21T10:30:00.000Z',
      allDay: true,
      isMilestone: false,
      reminders: [{ minutesBefore: 30 }],
      reviewState: 'approved',
      taskType: 'qa',
      tags: ['parity', 'verified'],
      color: '#e76f51',
      acceptanceCriteria: 'Updated acceptance criteria',
    };

    const saved = buildTaskSaveRecord(task.rawRecord!, draft, true);

    // Every Desktop TASK_FIELDS key + dependsOn is persisted
    expect(saved.title).toBe('Updated title');
    expect(saved.description).toBe('Updated brief');
    expect(saved.status).toBe('in_progress');
    expect(saved.priority).toBe('critical');
    expect(saved.urgency).toBe('normal');
    expect(saved.assignee).toBe('emp-quade');
    expect(saved.projectId).toBe('proj-2');
    expect(saved.sprintId).toBe('sprint-2');
    expect(saved.ipId).toBe('ip-2');
    expect(saved.assetId).toBe('asset-2');
    expect(saved.dependsOn).toEqual(['task-pred-1', 'task-pred-2']);
    expect(saved.dueAt).toBe('2026-12-22T12:00:00.000Z');
    expect(saved.scheduledStart).toBe('2026-12-21T09:00:00.000Z');
    expect(saved.scheduledEnd).toBe('2026-12-21T10:30:00.000Z');
    expect(saved.allDay).toBe(true);
    expect(saved.isMilestone).toBe(false);
    expect(saved.reminders).toEqual([{ minutesBefore: 30 }]);
    expect(saved.reviewState).toBe('approved');
    expect(saved.taskType).toBe('qa');
    expect(saved.tags).toEqual(['parity', 'verified']);
    expect(saved.color).toBe('#e76f51');
    expect((saved.assignment as Record<string, unknown>).acceptanceCriteria).toBe(
      'Updated acceptance criteria',
    );

    // Untouched canonical fields are preserved
    expect(saved.$schema).toBe('mmg://schemas/task/1.0.0');
    expect(saved.boardId).toBe('board-1');
    expect(saved.boardColumn).toBe('planned');
    expect(saved.rank).toBe(42);
    expect(saved.checklist).toEqual([{ id: 'c1', text: 'Keep untouched', done: false }]);
    expect((saved.assignment as Record<string, unknown>).workKind).toBe('software');
  });

  it('carries all modified canonical fields in offline outbox taskSave and merges them on flush', async () => {
    const task = makeFullTask();
    const draft: TaskEditorDraft = {
      ...taskToDraft(task),
      title: 'Offline edited task',
      status: 'founder_review',
      priority: 'critical',
      urgency: 'urgent',
      assignee: 'emp-quade',
      projectId: 'proj-9',
      sprintId: 'sprint-9',
      ipId: 'ip-9',
      assetId: '',
      dependsOn: ['task-pred-2'],
      dueAt: '2026-12-25T10:00:00.000Z',
      scheduledStart: '2026-12-24T08:00:00.000Z',
      scheduledEnd: '2026-12-24T09:00:00.000Z',
      allDay: false,
      isMilestone: true,
      reminders: [{ minutesBefore: 60 }],
      reviewState: 'requires_review',
      taskType: 'operations',
      tags: ['offline-sync'],
      color: '#f72585',
      acceptanceCriteria: 'Flushes cleanly after reconnect',
    };

    const patch = draftToOutboxPatch(draft, true);
    const outboxItem: PhoneOutboxItem = {
      id: 'mut_full_1',
      kind: 'taskSave',
      createdAt: '2026-12-10T08:00:00.000Z',
      payload: {
        id: task.id,
        title: draft.title,
        ...patch,
      },
    };

    const saveMock = vi.fn(
      async (
        _arg: { id: string; expectedRevision: string; record: Record<string, unknown> },
        _opts?: { idempotencyKey?: string },
      ) => ({ ok: true }),
    );
    (globalThis as { window?: unknown }).window = {
      mmg: {
        entities: {
          get: vi.fn(async () => ({ revision: 'rev-7', record: task.rawRecord })),
          save: saveMock,
          create: vi.fn(async () => ({ ok: true })),
        },
        tasks: {
          transition: vi.fn(async () => ({ ok: true })),
        },
      },
    };

    const ok = await applyPhoneOutboxItem(outboxItem);
    expect(ok).toBe(true);
    expect(saveMock).toHaveBeenCalledTimes(1);
    const [arg, opts] = saveMock.mock.calls[0]!;
    expect(arg.id).toBe(task.id);
    expect(arg.expectedRevision).toBe('rev-7');
    expect(opts?.idempotencyKey).toBe('mut_full_1');
    expect(arg.record.title).toBe('Offline edited task');
    expect(arg.record.status).toBe('founder_review');
    expect(arg.record.priority).toBe('critical');
    expect(arg.record.urgency).toBe('urgent');
    expect(arg.record.assignee).toBe('emp-quade');
    expect(arg.record.projectId).toBe('proj-9');
    expect(arg.record.sprintId).toBe('sprint-9');
    expect(arg.record.ipId).toBe('ip-9');
    expect(arg.record.assetId).toBeNull();
    expect(arg.record.dependsOn).toEqual(['task-pred-2']);
    expect(arg.record.dueAt).toBe('2026-12-25T10:00:00.000Z');
    expect(arg.record.scheduledStart).toBe('2026-12-24T08:00:00.000Z');
    expect(arg.record.scheduledEnd).toBe('2026-12-24T09:00:00.000Z');
    expect(arg.record.allDay).toBe(false);
    expect(arg.record.isMilestone).toBe(true);
    expect(arg.record.reminders).toEqual([{ minutesBefore: 60 }]);
    expect(arg.record.reviewState).toBe('requires_review');
    expect(arg.record.taskType).toBe('operations');
    expect(arg.record.tags).toEqual(['offline-sync']);
    expect(arg.record.color).toBe('#f72585');
    expect((arg.record.assignment as Record<string, unknown>).acceptanceCriteria).toBe(
      'Flushes cleanly after reconnect',
    );
    // Untouched field preserved
    expect(arg.record.boardId).toBe('board-1');
  });
});
