import {
  evaluateTransition,
  detectConflicts,
  flowAnalytics,
  type TaskStatus,
  type ScheduleConflict,
  type FlowAnalytics,
  type SchedulableTask,
} from '@mmg/domain';
import { libraryService } from './libraryService.js';
import type { SaveEntityResult } from '../shared/contracts.js';

export interface TaskRecordDto {
  id: string;
  path: string;
  revision: string;
  record: Record<string, unknown>;
}

export interface TransitionOutcome {
  ok: boolean;
  reason?: string;
  detail?: SaveEntityResult;
}

class TaskService {
  /** Full task records (needed for boards/checklists/dependencies, which the index summarises only). */
  list(): TaskRecordDto[] {
    const summaries = libraryService.query({ entityType: 'task' });
    const rows: TaskRecordDto[] = [];
    for (const summary of summaries) {
      const detail = libraryService.get(summary.id);
      if (!detail) continue;
      rows.push({
        id: detail.summary.id,
        path: detail.summary.path,
        revision: detail.revision,
        record: detail.record,
      });
    }
    return rows;
  }

  /** Change a task's status. Any → any is allowed; rejections are save/validation only. */
  transition(id: string, to: TaskStatus): TransitionOutcome {
    const detail = libraryService.get(id);
    if (!detail) return { ok: false, reason: `Task not found: ${id}` };
    if (detail.summary.entityType !== 'task') return { ok: false, reason: 'Not a task' };

    const from = typeof detail.record.status === 'string' ? detail.record.status : '';
    const result = evaluateTransition({ status: from }, to);
    if (!result.ok) return { ok: false, reason: result.reason };

    const nextRecord: Record<string, unknown> = { ...detail.record, status: to };
    if (to === 'completed' && typeof nextRecord.completedAt !== 'string') {
      nextRecord.completedAt = new Date().toISOString();
    }
    const saved = libraryService.save({
      id,
      record: nextRecord,
      expectedRevision: detail.revision,
    });
    return { ok: saved.ok, reason: saved.ok ? undefined : saved.message, detail: saved };
  }

  /** Scheduling conflicts + flow analytics over all task records (reuses tested domain helpers). */
  analytics(): { conflicts: ScheduleConflict[]; flow: FlowAnalytics } {
    const schedulable: SchedulableTask[] = this.list().map((t) => ({
      id: t.id,
      title: typeof t.record.title === 'string' ? t.record.title : undefined,
      status: typeof t.record.status === 'string' ? t.record.status : undefined,
      scheduledStart: typeof t.record.scheduledStart === 'string' ? t.record.scheduledStart : undefined,
      scheduledEnd: typeof t.record.scheduledEnd === 'string' ? t.record.scheduledEnd : undefined,
      allDay: typeof t.record.allDay === 'boolean' ? t.record.allDay : undefined,
      dueAt: typeof t.record.dueAt === 'string' ? t.record.dueAt : undefined,
      startAt: typeof t.record.startAt === 'string' ? t.record.startAt : undefined,
      completedAt: typeof t.record.completedAt === 'string' ? t.record.completedAt : undefined,
      assignee: typeof t.record.assignee === 'string' ? t.record.assignee : undefined,
    }));
    return { conflicts: detectConflicts(schedulable), flow: flowAnalytics(schedulable) };
  }

  /** Apply a shallow field patch to many tasks (bulk edit). Returns per-id results. */
  bulkPatch(
    ids: string[],
    patch: Record<string, unknown>,
  ): Array<{ id: string; ok: boolean; message?: string }> {
    const results: Array<{ id: string; ok: boolean; message?: string }> = [];
    for (const id of ids) {
      const detail = libraryService.get(id);
      if (!detail) {
        results.push({ id, ok: false, message: 'not found' });
        continue;
      }
      const saved = libraryService.save({
        id,
        record: { ...detail.record, ...patch },
        expectedRevision: detail.revision,
      });
      results.push({ id, ok: saved.ok, message: saved.ok ? undefined : saved.message });
    }
    return results;
  }
}

export const taskService = new TaskService();
