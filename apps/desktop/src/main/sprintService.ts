import {
  applySprintActivate,
  applySprintComplete,
  assertSprintActivate,
  canAssignTaskToSprint,
  sprintProjectScope,
} from '@mmg/domain';
import { libraryService } from './libraryService.js';
import type {
  SaveEntityResult,
  SprintActionResultDto,
  SprintCreateInput,
  SprintRecordDto,
  SprintUpdatePatch,
} from '../shared/contracts.js';

function asSprintDto(id: string): SprintRecordDto | null {
  const detail = libraryService.get(id);
  if (!detail || detail.summary.entityType !== 'sprint') return null;
  return {
    id: detail.summary.id,
    path: detail.summary.path,
    revision: detail.revision,
    record: detail.record,
  };
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

class SprintService {
  list(): SprintRecordDto[] {
    const summaries = libraryService.query({ entityType: 'sprint' });
    const rows: SprintRecordDto[] = [];
    for (const summary of summaries) {
      const dto = asSprintDto(summary.id);
      if (dto) rows.push(dto);
    }
    return rows;
  }

  get(id: string): SprintRecordDto | null {
    return asSprintDto(id);
  }

  create(input: SprintCreateInput): SaveEntityResult {
    const title = input.title?.trim();
    if (!title) {
      return { ok: false, code: 'validation_failed', message: 'Sprint title is required' };
    }
    const now = new Date().toISOString();
    const status = input.status === 'active' ? 'active' : 'planned';
    const record: Record<string, unknown> = {
      title,
      status,
      createdAt: now,
      updatedAt: now,
      ...(input.goal?.trim() ? { goal: input.goal.trim() } : {}),
      ...(input.projectId?.trim() ? { projectId: input.projectId.trim() } : {}),
      ...(input.ipId?.trim() ? { ipId: input.ipId.trim() } : {}),
      ...(input.startAt ? { startAt: input.startAt } : {}),
      ...(input.endAt ? { endAt: input.endAt } : {}),
      ...(typeof input.capacityHours === 'number' ? { capacityHours: input.capacityHours } : {}),
    };

    if (status === 'active') {
      const gate = this.activateGate(record);
      if (!gate.ok) return { ok: false, code: 'validation_failed', message: gate.reason ?? 'Cannot activate sprint' };
    }

    return libraryService.create({ entityType: 'sprint', record });
  }

  update(id: string, patch: SprintUpdatePatch): SaveEntityResult {
    const detail = libraryService.get(id);
    if (!detail) return { ok: false, code: 'not_found', message: `Sprint not found: ${id}` };
    if (detail.summary.entityType !== 'sprint') {
      return { ok: false, code: 'validation_failed', message: 'Not a sprint' };
    }

    const next: Record<string, unknown> = { ...detail.record };
    if (typeof patch.title === 'string') next.title = patch.title.trim();
    if (typeof patch.goal === 'string') next.goal = patch.goal;
    if (patch.goal === null) delete next.goal;
    if (typeof patch.projectId === 'string') next.projectId = patch.projectId;
    if (patch.projectId === null) delete next.projectId;
    if (typeof patch.ipId === 'string') next.ipId = patch.ipId;
    if (patch.ipId === null) delete next.ipId;
    if (typeof patch.startAt === 'string') next.startAt = patch.startAt;
    if (patch.startAt === null) delete next.startAt;
    if (typeof patch.endAt === 'string') next.endAt = patch.endAt;
    if (patch.endAt === null) delete next.endAt;
    if (typeof patch.capacityHours === 'number') next.capacityHours = patch.capacityHours;
    if (patch.capacityHours === null) delete next.capacityHours;
    if (typeof patch.summary === 'string') next.summary = patch.summary;
    if (patch.summary === null) delete next.summary;
    if (patch.status) next.status = patch.status;
    next.updatedAt = new Date().toISOString();

    return libraryService.save({
      id,
      record: next,
      expectedRevision: detail.revision,
    });
  }

  activate(id: string): SprintActionResultDto {
    const detail = libraryService.get(id);
    if (!detail) return { ok: false, reason: `Sprint not found: ${id}` };
    if (detail.summary.entityType !== 'sprint') return { ok: false, reason: 'Not a sprint' };

    const gate = this.activateGate(detail.record, id);
    if (!gate.ok) return gate;

    const saved = libraryService.save({
      id,
      record: { ...detail.record, ...applySprintActivate(detail.record) },
      expectedRevision: detail.revision,
    });
    return { ok: saved.ok, reason: saved.ok ? undefined : saved.message, detail: saved };
  }

  complete(id: string): SprintActionResultDto {
    const detail = libraryService.get(id);
    if (!detail) return { ok: false, reason: `Sprint not found: ${id}` };
    if (detail.summary.entityType !== 'sprint') return { ok: false, reason: 'Not a sprint' };
    const status = str(detail.record.status);
    if (status === 'completed' || status === 'archived') {
      return { ok: false, reason: `Sprint is already ${status}` };
    }

    const saved = libraryService.save({
      id,
      record: { ...detail.record, ...applySprintComplete(detail.record) },
      expectedRevision: detail.revision,
    });
    return { ok: saved.ok, reason: saved.ok ? undefined : saved.message, detail: saved };
  }

  setTaskSprint(taskId: string, sprintId: string | null): SprintActionResultDto {
    const task = libraryService.get(taskId);
    if (!task) return { ok: false, reason: `Task not found: ${taskId}` };
    if (task.summary.entityType !== 'task') return { ok: false, reason: 'Not a task' };

    if (sprintId) {
      const sprint = libraryService.get(sprintId);
      if (!sprint || sprint.summary.entityType !== 'sprint') {
        return { ok: false, reason: `Sprint not found: ${sprintId}` };
      }
      const allowed = canAssignTaskToSprint(sprint.record);
      if (!allowed.ok) return allowed;
    }

    const next: Record<string, unknown> = { ...task.record };
    if (sprintId) next.sprintId = sprintId;
    else delete next.sprintId;
    next.updatedAt = new Date().toISOString();

    const saved = libraryService.save({
      id: taskId,
      record: next,
      expectedRevision: task.revision,
    });
    return { ok: saved.ok, reason: saved.ok ? undefined : saved.message, detail: saved };
  }

  private activateGate(
    candidate: Record<string, unknown>,
    candidateId?: string,
  ): SprintActionResultDto {
    const scope = sprintProjectScope(typeof candidate.projectId === 'string' ? candidate.projectId : null);
    const existingActive = this.list()
      .filter((row) => str(row.record.status) === 'active')
      .filter((row) => row.id !== candidateId)
      .filter((row) => sprintProjectScope(str(row.record.projectId) || null) === scope)
      .map((row) => ({
        id: row.id,
        status: str(row.record.status),
        projectId: typeof row.record.projectId === 'string' ? row.record.projectId : null,
        title: str(row.record.title),
      }));
    const result = assertSprintActivate(existingActive, {
      id: candidateId,
      status: str(candidate.status) || 'planned',
      projectId: typeof candidate.projectId === 'string' ? candidate.projectId : null,
      title: str(candidate.title),
    });
    return result.ok ? { ok: true } : { ok: false, reason: result.reason };
  }
}

export const sprintService = new SprintService();
