export const SPRINT_STATUSES = ['planned', 'active', 'completed', 'archived'] as const;

export type SprintStatus = (typeof SPRINT_STATUSES)[number];

export type SprintLike = {
  id?: string;
  status?: string;
  projectId?: string | null;
  title?: string;
  startAt?: string;
  endAt?: string;
  capacityHours?: number;
  completedAt?: string;
  summary?: string;
  goal?: string;
};

export type SprintTaskLike = {
  id?: string;
  status?: string;
  sprintId?: string | null;
  estimateHours?: number;
  title?: string;
};

export type SprintOutcome = { ok: true } | { ok: false; reason: string };

export function isSprintStatus(value: unknown): value is SprintStatus {
  return typeof value === 'string' && (SPRINT_STATUSES as readonly string[]).includes(value);
}

/** Normalise project scope key: missing/empty → null (library-wide). */
export function sprintProjectScope(projectId: string | null | undefined): string | null {
  if (typeof projectId !== 'string') return null;
  const trimmed = projectId.trim();
  return trimmed ? trimmed : null;
}

/**
 * At most one active sprint per project scope (including library-wide null scope).
 * `existingActive` should be other sprints already active in the same scope (excluding the candidate).
 */
export function assertSprintActivate(
  existingActiveInScope: readonly SprintLike[],
  candidate: SprintLike,
): SprintOutcome {
  const status = candidate.status ?? 'planned';
  if (status === 'active') return { ok: true };
  if (status === 'completed' || status === 'archived') {
    return { ok: false, reason: `Cannot activate a ${status} sprint` };
  }
  const scope = sprintProjectScope(candidate.projectId);
  const blockers = existingActiveInScope.filter(
    (sprint) => sprintProjectScope(sprint.projectId) === scope && sprint.id !== candidate.id,
  );
  if (blockers.length > 0) {
    const label = blockers[0]?.title || blockers[0]?.id || 'another sprint';
    return {
      ok: false,
      reason: `Another sprint is already active in this scope (${label}). Complete or archive it first.`,
    };
  }
  return { ok: true };
}

export function canAssignTaskToSprint(sprint: SprintLike): SprintOutcome {
  const status = sprint.status ?? '';
  if (status === 'planned' || status === 'active') return { ok: true };
  if (!status) return { ok: false, reason: 'Sprint status is missing' };
  return { ok: false, reason: `Cannot add tasks to a ${status} sprint` };
}

export type SprintCommitment = {
  taskCount: number;
  estimateHours: number;
};

/** MVP commitment = member task count + Σ estimateHours (capacity is advisory only). */
export function sprintCommitment(tasks: readonly SprintTaskLike[]): SprintCommitment {
  let estimateHours = 0;
  for (const task of tasks) {
    if (typeof task.estimateHours === 'number' && Number.isFinite(task.estimateHours)) {
      estimateHours += Math.max(0, task.estimateHours);
    }
  }
  return { taskCount: tasks.length, estimateHours };
}

export type SprintMilestoneMapped = {
  id: string;
  title: string;
  projectId?: string;
  status?: string;
  completedAt?: string;
  updatedAt?: string;
  summary?: string;
};

export function mapSprintToMilestoneInput(
  sprint: SprintLike & { id: string; title: string; updatedAt?: string },
): SprintMilestoneMapped {
  return {
    id: sprint.id,
    title: sprint.title,
    ...(sprint.projectId ? { projectId: sprint.projectId } : {}),
    ...(sprint.status ? { status: sprint.status } : {}),
    ...(sprint.completedAt ? { completedAt: sprint.completedAt } : {}),
    ...(sprint.updatedAt ? { updatedAt: sprint.updatedAt } : {}),
    ...(sprint.summary ? { summary: sprint.summary } : sprint.goal ? { summary: sprint.goal } : {}),
  };
}

export function applySprintComplete(
  sprint: SprintLike,
  completedAt = new Date().toISOString(),
): Record<string, unknown> {
  return {
    status: 'completed',
    completedAt,
    updatedAt: completedAt,
  };
}

export function applySprintActivate(sprint: SprintLike, activatedAt = new Date().toISOString()): Record<string, unknown> {
  return {
    status: 'active',
    updatedAt: activatedAt,
  };
}
