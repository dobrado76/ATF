import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useModuleMemory } from '../hooks/useModuleMemory';
import { CheckCircle2, ChevronRight, Plus, RefreshCw, Search, X } from 'lucide-react';
import { ModalBackdrop } from '../components/ModalBackdrop';
import { formatLabel } from '../lib/formatLabel';
import {
  TASK_PRIORITIES,
  buildTaskSaveRecord,
  normalizeReminders,
  type TaskEditorDraft,
} from '../lib/taskFields';
import { normalizeTaskColor } from '../lib/taskColor';
import { flashStatus } from '../state/statusBar';
import {
  formatPhoneCacheAge,
  PHONE_CACHE_TASKS,
  readPhoneCachePayload,
  readPhoneCacheSavedAt,
  writePhoneCache,
} from './phoneCache';
import { getPhoneHomeLinkState, subscribePhoneHomeLink } from './phoneHomeLink';
import { PHONE_HOME_RECOVERED_EVENT } from './phoneHomeRestartPopup';
import {
  enqueuePhoneOutbox,
  flushPhoneOutboxToHome,
  isPhoneEntityQueued,
  newPhoneLocalEntityId,
  newPhoneOutboxId,
  phoneOutboxQueuedCount,
  type PhoneOutboxTaskFieldsPatch,
} from './phoneOutbox';
import {
  formatTaskStatusLabel,
  normalizeTaskStatus,
} from '@mmg/domain/tasks/workflow';
import {
  DEFAULT_PHONE_TASKS_TAB,
  PHONE_TASKS_STATUS_FILTER_OPTIONS,
  nextPhoneTaskSelection,
  normalizePhoneTasksFilter,
  phoneTaskMatchesTab,
  resolvePhoneTaskSelectedId,
  type PhoneTasksStatusFilter,
} from './phoneTasksFilter';
import {
  PhoneTaskDetailEditor,
  type PhoneTaskEntityOption,
  type PhoneTaskRecord,
} from './PhoneTaskDetailEditor';

type TaskItem = PhoneTaskRecord;

const QUEUED_FLASH = 'Not saved — home unreachable. Retry when home is up.';

function normalizeOriginatingPromptText(rec: Record<string, unknown>): string | undefined {
  const candidate = rec.originatingPrompt;
  if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
    const text = (candidate as { text?: unknown }).text;
    if (typeof text === 'string' && text.trim()) return text.trim();
  }
  return undefined;
}

export function normalizePhoneTaskRow(raw: unknown): TaskItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const dto = raw as Record<string, unknown>;
  const rec = (dto.record && typeof dto.record === 'object' ? dto.record : dto) as Record<string, unknown>;
  const id = String(dto.id ?? rec.id ?? '').trim();
  if (!id) return null;
  const assignment =
    rec.assignment && typeof rec.assignment === 'object' && !Array.isArray(rec.assignment)
      ? (rec.assignment as { acceptanceCriteria?: unknown; lifecycle?: unknown })
      : undefined;
  const title =
    typeof rec.title === 'string' && rec.title.trim()
      ? rec.title.trim()
      : typeof dto.title === 'string' && dto.title.trim()
        ? dto.title.trim()
        : id;
  const description =
    typeof rec.description === 'string' && rec.description.trim()
      ? rec.description
      : undefined;
  const acceptanceCriteria =
    typeof assignment?.acceptanceCriteria === 'string' && assignment.acceptanceCriteria.trim()
      ? assignment.acceptanceCriteria
      : undefined;
  const originatingPromptText = normalizeOriginatingPromptText(rec);
  const assignmentLifecycle =
    typeof assignment?.lifecycle === 'string' ? assignment.lifecycle : undefined;
  const reminders = normalizeReminders(rec.reminders);
  const color = normalizeTaskColor(rec.color) ?? undefined;
  return {
    id,
    title,
    ...(description ? { description } : {}),
    ...(acceptanceCriteria ? { acceptanceCriteria } : {}),
    ...(originatingPromptText ? { originatingPromptText } : {}),
    ...(assignmentLifecycle ? { assignmentLifecycle } : {}),
    ...(assignment ? { hasAssignment: true } : {}),
    status: typeof rec.status === 'string' ? rec.status : typeof dto.status === 'string' ? dto.status : 'inbox',
    priority: typeof rec.priority === 'string' ? rec.priority : undefined,
    urgency: typeof rec.urgency === 'string' ? rec.urgency : undefined,
    assignee: typeof rec.assignee === 'string' ? rec.assignee : undefined,
    projectId: typeof rec.projectId === 'string' ? rec.projectId : undefined,
    sprintId: typeof rec.sprintId === 'string' ? rec.sprintId : undefined,
    ipId: typeof rec.ipId === 'string' ? rec.ipId : undefined,
    assetId: typeof rec.assetId === 'string' ? rec.assetId : undefined,
    dependsOn: Array.isArray(rec.dependsOn) ? rec.dependsOn.map(String) : undefined,
    dueAt: typeof rec.dueAt === 'string' ? rec.dueAt : undefined,
    scheduledStart: typeof rec.scheduledStart === 'string' ? rec.scheduledStart : undefined,
    scheduledEnd: typeof rec.scheduledEnd === 'string' ? rec.scheduledEnd : undefined,
    allDay: typeof rec.allDay === 'boolean' ? rec.allDay : undefined,
    isMilestone: typeof rec.isMilestone === 'boolean' ? rec.isMilestone : undefined,
    ...(reminders.length > 0 ? { reminders } : {}),
    reviewState: typeof rec.reviewState === 'string' ? rec.reviewState : undefined,
    taskType: typeof rec.taskType === 'string' ? rec.taskType : undefined,
    tags: Array.isArray(rec.tags) ? rec.tags.map(String) : undefined,
    ...(color ? { color } : {}),
    rawRecord: rec,
  };
}

function normalizeEntityOption(raw: unknown): PhoneTaskEntityOption | null {
  if (!raw || typeof raw !== 'object') return null;
  const dto = raw as Record<string, unknown>;
  const rec = (dto.record && typeof dto.record === 'object' ? dto.record : dto) as Record<string, unknown>;
  const id = String(dto.id ?? rec.id ?? '').trim();
  if (!id) return null;
  const title =
    typeof rec.title === 'string' && rec.title.trim()
      ? rec.title.trim()
      : typeof dto.title === 'string' && dto.title.trim()
        ? dto.title.trim()
        : id;
  const status = typeof rec.status === 'string' ? rec.status : typeof dto.status === 'string' ? dto.status : undefined;
  const ipId = typeof rec.ipId === 'string' ? rec.ipId : undefined;
  return { id, title, ...(status ? { status } : {}), ...(ipId ? { ipId } : {}) };
}

export function draftToOutboxPatch(
  draft: TaskEditorDraft,
  hasAssignment: boolean,
): PhoneOutboxTaskFieldsPatch {
  return {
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
    ...(hasAssignment ? { acceptanceCriteria: draft.acceptanceCriteria } : {}),
  };
}

function applyDraftOptimistic(task: TaskItem, draft: TaskEditorDraft): TaskItem {
  const nextRaw = buildTaskSaveRecord(task.rawRecord ?? { id: task.id }, draft, Boolean(task.hasAssignment));
  return {
    ...task,
    title: draft.title.trim(),
    description: draft.description || undefined,
    status: draft.status || 'inbox',
    priority: draft.priority || undefined,
    urgency: draft.urgency || undefined,
    assignee: draft.assignee.trim() || undefined,
    projectId: draft.projectId.trim() || undefined,
    sprintId: draft.sprintId.trim() || undefined,
    ipId: draft.ipId.trim() || undefined,
    assetId: draft.assetId.trim() || undefined,
    dependsOn: draft.dependsOn.length > 0 ? draft.dependsOn : undefined,
    dueAt: draft.dueAt || undefined,
    scheduledStart: draft.scheduledStart || undefined,
    scheduledEnd: draft.scheduledEnd || undefined,
    allDay: draft.allDay,
    isMilestone: draft.isMilestone,
    reminders: draft.reminders.length > 0 ? draft.reminders : undefined,
    reviewState: draft.reviewState || undefined,
    taskType: draft.taskType.trim() || undefined,
    tags: draft.tags.length > 0 ? draft.tags : undefined,
    color: normalizeTaskColor(draft.color) ?? undefined,
    ...(task.hasAssignment ? { acceptanceCriteria: draft.acceptanceCriteria } : {}),
    rawRecord: nextRaw,
  };
}

function phoneWritesOffline(): boolean {
  return getPhoneHomeLinkState().status === 'offline';
}

function adoptTasks(next: TaskItem[]): void {
  writePhoneCache(PHONE_CACHE_TASKS, next);
}

export function PhoneTasks() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const deepTaskId = (searchParams.get('taskId') ?? '').trim();
  const [phoneTasksMemory, updatePhoneTasksMemory] = useModuleMemory<{
    tab: PhoneTasksStatusFilter;
    selectedId: string | null;
  }>('phone.tasks', { tab: DEFAULT_PHONE_TASKS_TAB, selectedId: null });
  const [tasks, setTasks] = useState<TaskItem[]>(() =>
    (readPhoneCachePayload<unknown[]>(PHONE_CACHE_TASKS) ?? [])
      .map(normalizePhoneTaskRow)
      .filter((item): item is TaskItem => item !== null),
  );
  const [projects, setProjects] = useState<PhoneTaskEntityOption[]>([]);
  const [sprints, setSprints] = useState<PhoneTaskEntityOption[]>([]);
  const [ips, setIps] = useState<PhoneTaskEntityOption[]>([]);
  const [assets, setAssets] = useState<PhoneTaskEntityOption[]>([]);
  const [detailSnapshot, setDetailSnapshot] = useState<{
    id: string;
    revision: string;
    task: TaskItem;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [staleAge, setStaleAge] = useState(() => formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_TASKS)));
  const [queuedCount, setQueuedCount] = useState(() => phoneOutboxQueuedCount());
  const tab = normalizePhoneTasksFilter(phoneTasksMemory.tab);
  const setTab = useCallback(
    (next: PhoneTasksStatusFilter) => updatePhoneTasksMemory({ tab: normalizePhoneTasksFilter(next) }),
    [updatePhoneTasksMemory],
  );
  const [query, setQuery] = useState('');
  const consumedDeepTaskRef = useRef<string | null>(null);
  const selectedId = resolvePhoneTaskSelectedId({
    deepTaskId,
    consumedDeepTaskId: consumedDeepTaskRef.current,
    memorySelectedId: phoneTasksMemory.selectedId,
  });

  const syncTaskIdParam = useCallback(
    (taskId: string | null) => {
      setSearchParams(
        (prev) => {
          const current = (prev.get('taskId') ?? '').trim();
          const target = (taskId ?? '').trim();
          if (current === target) return prev;
          const next = new URLSearchParams(prev);
          if (target) next.set('taskId', target);
          else next.delete('taskId');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setSelectedId = useCallback(
    (next: string | null) => {
      const transition = nextPhoneTaskSelection(deepTaskId, next);
      consumedDeepTaskRef.current = transition.consumedDeepTaskId;
      updatePhoneTasksMemory({ selectedId: transition.memorySelectedId });
      syncTaskIdParam(transition.memorySelectedId);
    },
    [deepTaskId, updatePhoneTasksMemory, syncTaskIdParam],
  );

  const closeDetail = useCallback(() => {
    setSelectedId(null);
  }, [setSelectedId]);

  const resetAt = (location.state as { resetModule?: boolean; resetAt?: number } | null)?.resetAt;
  useEffect(() => {
    if (resetAt) closeDetail();
  }, [resetAt, closeDetail]);

  const [saving, setSaving] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPriority, setNewPriority] = useState<string>('medium');

  const refreshQueued = useCallback(() => {
    setQueuedCount(phoneOutboxQueuedCount());
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (phoneWritesOffline()) {
        setStaleAge(formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_TASKS)));
        return;
      }
      const res = await window.mmg?.tasks?.list?.().catch(() => null);
      const list = Array.isArray(res)
        ? res
        : Array.isArray((res as unknown as { tasks?: unknown[] } | null)?.tasks)
          ? (res as unknown as { tasks: unknown[] }).tasks
          : await window.mmg?.entities?.query?.({ entityType: 'task' }).catch(() => null);
      if (!Array.isArray(list)) {
        setStaleAge(formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_TASKS)));
        return;
      }
      const normalized = list.map(normalizePhoneTaskRow).filter((item): item is TaskItem => item !== null);
      const cached = (readPhoneCachePayload<unknown[]>(PHONE_CACHE_TASKS) ?? [])
        .map(normalizePhoneTaskRow)
        .filter((item): item is TaskItem => item !== null);
      const localPending = cached.filter((t) => t.id.startsWith('local_') && isPhoneEntityQueued(t.id));
      const merged = [
        ...localPending.filter((local) => !normalized.some((n) => n.id === local.id)),
        ...normalized,
      ];
      setTasks(merged);
      adoptTasks(merged);
      setStaleAge('');
    } catch {
      setStaleAge(formatPhoneCacheAge(readPhoneCacheSavedAt(PHONE_CACHE_TASKS)));
    } finally {
      setLoading(false);
      refreshQueued();
    }
  }, [refreshQueued]);

  const loadReferenceLists = useCallback(async () => {
    if (phoneWritesOffline()) return;
    try {
      const [projectRows, sprintRows, ipRows, assetRows] = await Promise.all([
        window.mmg?.entities?.query?.({ entityType: 'project' }).catch(() => null),
        window.mmg?.sprints?.list?.().catch(() => null)
          ?? window.mmg?.entities?.query?.({ entityType: 'sprint' }).catch(() => null),
        window.mmg?.entities?.query?.({ entityType: 'ip' }).catch(() => null),
        window.mmg?.entities?.query?.({ entityType: 'asset' }).catch(() => null),
      ]);
      if (Array.isArray(projectRows)) {
        setProjects(projectRows.map(normalizeEntityOption).filter((x): x is PhoneTaskEntityOption => x !== null));
      }
      if (Array.isArray(sprintRows)) {
        setSprints(sprintRows.map(normalizeEntityOption).filter((x): x is PhoneTaskEntityOption => x !== null));
      }
      if (Array.isArray(ipRows)) {
        setIps(ipRows.map(normalizeEntityOption).filter((x): x is PhoneTaskEntityOption => x !== null));
      }
      if (Array.isArray(assetRows)) {
        setAssets(assetRows.map(normalizeEntityOption).filter((x): x is PhoneTaskEntityOption => x !== null));
      }
    } catch {
      /* best-effort reference lookups */
    }
  }, []);

  const flushQueued = useCallback(async () => {
    if (getPhoneHomeLinkState().status !== 'ok') return;
    if (!phoneOutboxQueuedCount()) return;
    const result = await flushPhoneOutboxToHome();
    refreshQueued();
    if (result.sent) {
      flashStatus(
        result.remaining
          ? `Sent ${result.sent} queued · ${result.remaining} left.`
          : `Sent ${result.sent} queued change(s).`,
        'success',
      );
      await load();
    }
  }, [load, refreshQueued]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const unsub = subscribePhoneHomeLink((next) => {
      if (next.status === 'ok') void flushQueued();
    });
    const onRecovered = () => { void flushQueued(); void load(); };
    window.addEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
    void flushQueued();
    return () => {
      unsub();
      window.removeEventListener(PHONE_HOME_RECOVERED_EVENT, onRecovered);
    };
  }, [flushQueued, load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks.filter((t) => {
      if (!phoneTaskMatchesTab(t.status, tab)) return false;
      if (q && !`${t.title} ${t.description ?? ''} ${(t.tags ?? []).join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tasks, tab, query]);

  const selectedFromList = useMemo(() => tasks.find((t) => t.id === selectedId) ?? null, [tasks, selectedId]);
  const selected = useMemo(() => {
    if (!selectedId) return null;
    if (detailSnapshot && detailSnapshot.id === selectedId) return detailSnapshot.task;
    return selectedFromList;
  }, [selectedId, detailSnapshot, selectedFromList]);

  useEffect(() => {
    if (consumedDeepTaskRef.current === deepTaskId) return;
    consumedDeepTaskRef.current = deepTaskId;
    if (deepTaskId) {
      updatePhoneTasksMemory({ selectedId: deepTaskId });
    }
  }, [deepTaskId, updatePhoneTasksMemory]);

  // Load canonical detail record + reference selectors whenever a task is opened.
  useEffect(() => {
    if (!selectedId) {
      setDetailSnapshot(null);
      return;
    }
    void loadReferenceLists();
    if (phoneWritesOffline() || selectedId.startsWith('local_')) return;
    let cancelled = false;
    void (async () => {
      try {
        const got = await window.mmg?.entities?.get?.(selectedId);
        if (cancelled || !got || typeof got !== 'object' || !('record' in got)) return;
        const normalized = normalizePhoneTaskRow(got);
        if (!normalized) return;
        const revision = typeof (got as { revision?: unknown }).revision === 'string'
          ? (got as { revision: string }).revision
          : '';
        setDetailSnapshot({ id: selectedId, revision, task: normalized });
      } catch {
        /* stay on cached list row */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, loadReferenceLists]);

  useEffect(() => {
    if (!deepTaskId || loading) return;
    if (consumedDeepTaskRef.current !== deepTaskId) return;
    if (selectedId !== deepTaskId) return;
    if (!tasks.some((t) => t.id === deepTaskId)) {
      flashStatus(`Task ${deepTaskId} was not found on Phone Tasks.`, 'warning');
    }
  }, [deepTaskId, loading, selectedId, tasks]);

  const handleTransition = async (taskId: string, to: string) => {
    setSaving(true);
    try {
      if (phoneWritesOffline()) {
        const outboxId = newPhoneOutboxId();
        enqueuePhoneOutbox({
          id: outboxId,
          kind: 'taskTransition',
          payload: { id: taskId, to },
        });
        setTasks((prev) => {
          const next = prev.map((t) => (t.id === taskId ? { ...t, status: to } : t));
          adoptTasks(next);
          return next;
        });
        refreshQueued();
        flashStatus(QUEUED_FLASH, 'warning', 8_000);
        return;
      }
      const res = await window.mmg?.tasks?.transition?.(taskId, to);
      if (res && typeof res === 'object' && 'ok' in res && !(res as { ok: boolean }).ok) {
        flashStatus(String((res as { message?: string }).message ?? 'Could not update status.'), 'warning');
        return;
      }
      flashStatus(`Moved to ${formatTaskStatusLabel(to)}.`, 'success');
      await load();
    } catch (err) {
      if (phoneWritesOffline() || getPhoneHomeLinkState().status === 'offline') {
        enqueuePhoneOutbox({
          id: newPhoneOutboxId(),
          kind: 'taskTransition',
          payload: { id: taskId, to },
        });
        setTasks((prev) => {
          const next = prev.map((t) => (t.id === taskId ? { ...t, status: to } : t));
          adoptTasks(next);
          return next;
        });
        refreshQueued();
        flashStatus(QUEUED_FLASH, 'warning', 8_000);
        return;
      }
      flashStatus(err instanceof Error ? err.message : 'Status update failed.', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const enqueueTaskDraft = useCallback(
    (target: TaskItem, draft: TaskEditorDraft) => {
      const outboxId = newPhoneOutboxId();
      const patch = draftToOutboxPatch(draft, Boolean(target.hasAssignment));
      if (target.id.startsWith('local_')) {
        enqueuePhoneOutbox({
          id: outboxId,
          kind: 'taskCreate',
          payload: {
            localId: target.id,
            title: draft.title.trim(),
            ...patch,
          },
        });
      } else {
        enqueuePhoneOutbox({
          id: outboxId,
          kind: 'taskSave',
          payload: {
            id: target.id,
            title: draft.title.trim(),
            ...patch,
          },
        });
      }
      const updated = applyDraftOptimistic(target, draft);
      setTasks((prev) => {
        const next = prev.map((t) => (t.id === target.id ? updated : t));
        adoptTasks(next);
        return next;
      });
      setDetailSnapshot((prev) => (prev && prev.id === target.id ? { ...prev, task: updated } : prev));
      refreshQueued();
      flashStatus(QUEUED_FLASH, 'warning', 8_000);
    },
    [refreshQueued],
  );

  const handleSaveDetail = useCallback(
    async (draft: TaskEditorDraft): Promise<boolean> => {
      if (!selected || !draft.title.trim()) return false;
      setSaving(true);
      try {
        if (phoneWritesOffline() || selected.id.startsWith('local_')) {
          enqueueTaskDraft(selected, draft);
          return true;
        }
        const got = await window.mmg?.entities?.get?.(selected.id);
        const record = (
          got && typeof got === 'object' && 'record' in got
            ? (got as { record: Record<string, unknown> }).record
            : selected.rawRecord ?? selected
        ) as Record<string, unknown>;
        const expectedRevision =
          got && typeof got === 'object' && 'revision' in got && typeof (got as { revision?: unknown }).revision === 'string'
            ? (got as { revision: string }).revision
            : detailSnapshot?.id === selected.id
              ? detailSnapshot.revision
              : '';
        const nextRecord = buildTaskSaveRecord(record, draft, Boolean(selected.hasAssignment));
        const res = await window.mmg?.entities?.save?.({
          id: selected.id,
          expectedRevision,
          record: nextRecord,
        });
        if (res && typeof res === 'object' && 'ok' in res && !(res as { ok: boolean }).ok) {
          flashStatus(String((res as { message?: string }).message ?? 'Save failed.'), 'warning');
          return false;
        }
        if (res && typeof res === 'object' && 'detail' in res) {
          const savedDetail = (res as { detail?: unknown }).detail;
          const normalized = normalizePhoneTaskRow(savedDetail);
          const nextRev =
            savedDetail && typeof savedDetail === 'object' && typeof (savedDetail as { revision?: unknown }).revision === 'string'
              ? (savedDetail as { revision: string }).revision
              : expectedRevision;
          if (normalized) {
            setDetailSnapshot({ id: selected.id, revision: nextRev, task: normalized });
          }
        }
        flashStatus('Task saved.', 'success');
        await load();
        return true;
      } catch (err) {
        if (getPhoneHomeLinkState().status === 'offline') {
          enqueueTaskDraft(selected, draft);
          return true;
        }
        flashStatus(err instanceof Error ? err.message : 'Could not save task.', 'warning');
        return false;
      } finally {
        setSaving(false);
      }
    },
    [selected, detailSnapshot, enqueueTaskDraft, load],
  );

  const handleArchiveTask = useCallback(
    async (draft: TaskEditorDraft) => {
      if (!selected) return;
      if (
        typeof window !== 'undefined' &&
        typeof window.confirm === 'function' &&
        !window.confirm(`Archive "${selected.title || selected.id}"? It will be hidden by default (status = archived).`)
      ) {
        return;
      }
      const ok = await handleSaveDetail({ ...draft, status: 'archived' });
      if (ok) closeDetail();
    },
    [selected, handleSaveDetail, closeDetail],
  );

  const handleDeleteTask = useCallback(
    async (target: TaskItem) => {
      if (
        typeof window !== 'undefined' &&
        typeof window.confirm === 'function' &&
        !window.confirm(`Delete "${target.title || target.id}"? It will be moved to the library .trash/ folder (recoverable).`)
      ) {
        return;
      }
      setSaving(true);
      try {
        if (target.id.startsWith('local_')) {
          setTasks((prev) => {
            const next = prev.filter((t) => t.id !== target.id);
            adoptTasks(next);
            return next;
          });
          closeDetail();
          flashStatus('Deleted.', 'success');
          return;
        }
        if (phoneWritesOffline()) {
          flashStatus('Cannot delete while home is unreachable.', 'warning');
          return;
        }
        const res = await window.mmg?.entities?.remove?.(target.id, 'delete');
        if (res && typeof res === 'object' && 'ok' in res && !(res as { ok: boolean }).ok) {
          flashStatus(String((res as { message?: string }).message ?? 'Delete failed.'), 'warning');
          return;
        }
        setTasks((prev) => {
          const next = prev.filter((t) => t.id !== target.id);
          adoptTasks(next);
          return next;
        });
        closeDetail();
        flashStatus('Deleted.', 'success');
      } catch (err) {
        flashStatus(err instanceof Error ? err.message : 'Delete failed.', 'warning');
      } finally {
        setSaving(false);
      }
    },
    [closeDetail],
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSaving(true);
    try {
      if (phoneWritesOffline()) {
        const localId = newPhoneLocalEntityId('local');
        const outboxId = newPhoneOutboxId();
        enqueuePhoneOutbox({
          id: outboxId,
          kind: 'taskCreate',
          payload: {
            localId,
            title: newTitle.trim(),
            ...(newDesc.trim() ? { description: newDesc.trim() } : {}),
            priority: newPriority,
            status: 'inbox',
          },
        });
        const optimistic: TaskItem = {
          id: localId,
          title: newTitle.trim(),
          ...(newDesc.trim() ? { description: newDesc.trim() } : {}),
          status: 'inbox',
          priority: newPriority,
        };
        setTasks((prev) => {
          const next = [optimistic, ...prev];
          adoptTasks(next);
          return next;
        });
        setNewTitle('');
        setNewDesc('');
        setNewPriority('medium');
        setCreateOpen(false);
        refreshQueued();
        flashStatus(QUEUED_FLASH, 'warning', 8_000);
        return;
      }
      const res = await window.mmg?.entities?.create?.({
        entityType: 'task',
        record: {
          title: newTitle.trim(),
          ...(newDesc.trim() ? { description: newDesc.trim() } : {}),
          status: 'inbox',
          priority: newPriority,
          urgency: 'normal',
        },
      });
      if (res && typeof res === 'object' && 'ok' in res && !(res as { ok: boolean }).ok) {
        flashStatus(String((res as { message?: string }).message ?? 'Could not create task.'), 'warning');
        return;
      }
      setNewTitle('');
      setNewDesc('');
      setNewPriority('medium');
      setCreateOpen(false);
      flashStatus('Task created.', 'success');
      await load();
    } catch (err) {
      if (getPhoneHomeLinkState().status === 'offline') {
        const localId = newPhoneLocalEntityId('local');
        enqueuePhoneOutbox({
          id: newPhoneOutboxId(),
          kind: 'taskCreate',
          payload: {
            localId,
            title: newTitle.trim(),
            ...(newDesc.trim() ? { description: newDesc.trim() } : {}),
            priority: newPriority,
            status: 'inbox',
          },
        });
        const optimistic: TaskItem = {
          id: localId,
          title: newTitle.trim(),
          ...(newDesc.trim() ? { description: newDesc.trim() } : {}),
          status: 'inbox',
          priority: newPriority,
        };
        setTasks((prev) => {
          const next = [optimistic, ...prev];
          adoptTasks(next);
          return next;
        });
        setNewTitle('');
        setNewDesc('');
        setNewPriority('medium');
        setCreateOpen(false);
        refreshQueued();
        flashStatus(QUEUED_FLASH, 'warning', 8_000);
        return;
      }
      flashStatus(err instanceof Error ? err.message : 'Could not create task.', 'warning');
    } finally {
      setSaving(false);
    }
  };

  // Full-screen mobile detail view (multi-tab Desktop-parity editor)
  if (selected) {
    return (
      <PhoneTaskDetailEditor
        task={selected}
        allTasks={tasks}
        projects={projects}
        sprints={sprints}
        ips={ips}
        assets={assets}
        queued={isPhoneEntityQueued(selected.id)}
        saving={saving}
        onBack={closeDetail}
        onSave={handleSaveDetail}
        onArchive={handleArchiveTask}
        onDelete={handleDeleteTask}
      />
    );
  }

  const createDirty = newTitle.trim().length > 0 || newDesc.trim().length > 0;

  return (
    <div className="phone-screen" data-testid="phone-tasks">
      <div className="phone-toolbar-row">
        <div className="phone-search-box">
          <Search size={15} className="phone-muted" aria-hidden />
          <input
            className="phone-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter tasks…"
            aria-label="Filter tasks"
          />
          {query ? (
            <button type="button" className="phone-clear-btn" aria-label="Clear" onClick={() => setQuery('')}>
              <X size={14} />
            </button>
          ) : null}
        </div>
        {queuedCount > 0 ? (
          <span
            className="kf-badge is-warn"
            title="Not saved — home unreachable"
            data-testid="phone-tasks-outbox-badge"
          >
            {queuedCount} queued
          </span>
        ) : null}
        <button
          type="button"
          className="kf-icon-btn is-accent"
          title="New task"
          aria-label="New task"
          onClick={() => setCreateOpen(true)}
        >
          <Plus size={16} />
        </button>
        <button
          type="button"
          className="kf-icon-btn"
          title="Refresh tasks"
          aria-label="Refresh tasks"
          onClick={() => void load()}
        >
          <RefreshCw size={15} className={loading ? 'spin' : undefined} />
        </button>
      </div>

      {staleAge ? (
        <p className="phone-item-sub" style={{ margin: '0 0 6px' }} data-testid="phone-tasks-stale">
          {staleAge} · showing cached tasks
        </p>
      ) : null}

      <select
        className="phone-input phone-filter-select"
        aria-label="Task status filter"
        data-testid="phone-tasks-status-select"
        value={tab}
        onChange={(e) => setTab(normalizePhoneTasksFilter(e.target.value))}
      >
        {PHONE_TASKS_STATUS_FILTER_OPTIONS.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>

      {loading && tasks.length === 0 ? (
        <p className="phone-muted" style={{ padding: 12 }}>Loading tasks…</p>
      ) : filtered.length === 0 ? (
        <div className="phone-empty">
          <p>{tasks.length === 0 && staleAge ? 'No cached tasks yet. Open Tasks while home is online once to warm the cache.' : 'No tasks in this view.'}</p>
          <button type="button" className="btn primary" onClick={() => setCreateOpen(true)}>
            <Plus size={15} /> Create task
          </button>
        </div>
      ) : (
        <div className="phone-card-list">
          {filtered.map((task) => {
            const isDone = normalizeTaskStatus(task.status) === 'completed';
            const queued = isPhoneEntityQueued(task.id);
            return (
              <div key={task.id} className="phone-task-card">
                <button
                  type="button"
                  className={`kf-icon-btn${isDone ? ' is-ok' : ''}`}
                  title={isDone ? 'Reopen task' : 'Mark completed'}
                  aria-label={isDone ? 'Reopen task' : 'Mark completed'}
                  onClick={() => void handleTransition(task.id, isDone ? 'in_progress' : 'completed')}
                >
                  <CheckCircle2 size={16} />
                </button>
                <button type="button" className="phone-task-main" onClick={() => setSelectedId(task.id)}>
                  <div className={`phone-tap-row-title${isDone ? ' is-done' : ''}`}>{task.title}</div>
                  <div className="phone-tap-row-meta">
                    <span className={`phone-dot priority-${task.priority || 'medium'}`} />
                    <span>{formatTaskStatusLabel(task.status || 'inbox')}</span>
                    {task.dueAt ? <span>· {task.dueAt.slice(0, 10)}</span> : null}
                    {queued ? <span className="kf-badge is-warn" style={{ marginLeft: 4 }}>Queued</span> : null}
                  </div>
                </button>
                <ChevronRight size={15} className="phone-muted" />
              </div>
            );
          })}
        </div>
      )}

      {createOpen ? (
        <ModalBackdrop
          onClose={() => setCreateOpen(false)}
          allowBackdropDismiss={!createDirty}
          onBlockedDismiss={() => flashStatus('Clear fields or tap Cancel.', 'warning')}
        >
          <form className="modal-dialog phone-modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => void handleCreate(e)}>
            <div className="phone-card-head">
              <h3 style={{ margin: 0 }}>New task</h3>
              <button type="button" className="kf-icon-btn" aria-label="Close" onClick={() => setCreateOpen(false)}>
                <X size={15} />
              </button>
            </div>
            <label className="form-field">
              <span>Title</span>
              <input className="phone-input" value={newTitle} autoFocus onChange={(e) => setNewTitle(e.target.value)} required />
            </label>
            <label className="form-field">
              <span>Priority</span>
              <select className="phone-input" value={newPriority} onChange={(e) => setNewPriority(e.target.value)}>
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {formatLabel(p)}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Notes</span>
              <textarea className="phone-input" rows={4} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
            </label>
            <div className="phone-modal-actions">
              <button type="button" className="btn" onClick={() => setCreateOpen(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={saving}>{saving ? 'Creating…' : 'Create'}</button>
            </div>
          </form>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
