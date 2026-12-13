import type { GoalNode, LibraryWorkRecord } from './types.js';

const OPEN_TASK = new Set(['inbox', 'planned', 'in_progress', 'blocked', 'review', 'active', 'accepted', 'delegated', 'executing', 'paused']);
const DONE_TASK = new Set(['completed', 'cancelled', 'canceled', 'archived', 'rejected']);

export function isOpenWorkStatus(status: string | undefined): boolean {
  if (!status) return true;
  if (DONE_TASK.has(status)) return false;
  return OPEN_TASK.has(status) || !DONE_TASK.has(status);
}

/** Strategic objectives drawn from campaign.objective and goal-graph strategic nodes. */
export function strategicObjectives(input: {
  campaigns: readonly LibraryWorkRecord[];
  goalGraph: readonly GoalNode[];
}): Array<{ id: string; title: string; objective: string; sourceRef: string }> {
  const fromCampaigns = input.campaigns
    .filter((item) => item.entityType === 'campaign' && item.objective?.trim())
    .map((item) => ({
      id: item.id,
      title: item.title,
      objective: item.objective!.trim(),
      sourceRef: item.path ?? item.id,
    }));
  const fromGraph = input.goalGraph
    .filter((node) => node.layer === 'strategic_objective')
    .map((node) => ({
      id: node.id,
      title: node.title,
      objective: node.title,
      sourceRef: node.sourceRef,
    }));
  const seen = new Set<string>();
  const out: Array<{ id: string; title: string; objective: string; sourceRef: string }> = [];
  for (const item of [...fromCampaigns, ...fromGraph]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export function tasksAdvancingObjective(input: {
  objectiveId: string;
  tasks: readonly LibraryWorkRecord[];
  projects: readonly LibraryWorkRecord[];
  campaigns: readonly LibraryWorkRecord[];
}): LibraryWorkRecord[] {
  const campaign = input.campaigns.find((item) => item.id === input.objectiveId);
  const projectIds = new Set<string>();
  if (campaign?.projectId) projectIds.add(campaign.projectId);
  for (const project of input.projects) {
    if (project.id === input.objectiveId) projectIds.add(project.id);
  }
  return input.tasks.filter((task) => {
    if (!isOpenWorkStatus(task.status)) return false;
    if (task.projectId && projectIds.has(task.projectId)) return true;
    if (task.parentTaskId === input.objectiveId) return true;
    return false;
  });
}

export function objectivesWithoutActiveWork(input: {
  campaigns: readonly LibraryWorkRecord[];
  tasks: readonly LibraryWorkRecord[];
  projects: readonly LibraryWorkRecord[];
  goalGraph: readonly GoalNode[];
}): Array<{ id: string; title: string; objective: string }> {
  return strategicObjectives(input).filter((objective) =>
    tasksAdvancingObjective({
      objectiveId: objective.id,
      tasks: input.tasks,
      projects: input.projects,
      campaigns: input.campaigns,
    }).length === 0);
}

export function stalledProjects(projects: readonly LibraryWorkRecord[], tasks: readonly LibraryWorkRecord[]): LibraryWorkRecord[] {
  return projects.filter((project) => {
    if (project.health === 'stalled' || project.status === 'blocked' || project.status === 'paused') return true;
    const children = tasks.filter((task) => task.projectId === project.id);
    if (!children.length) return project.status === 'active' || !project.status;
    return children.every((task) => !isOpenWorkStatus(task.status) || task.status === 'blocked' || task.status === 'paused');
  });
}

export function threatenedDeadlines(records: readonly LibraryWorkRecord[], now = new Date()): LibraryWorkRecord[] {
  const horizon = now.getTime() + 14 * 24 * 60 * 60 * 1000;
  return records.filter((record) => {
    const raw = record.dueAt ?? record.endsAt;
    if (!raw || !isOpenWorkStatus(record.status)) return false;
    const at = Date.parse(raw);
    return Number.isFinite(at) && at <= horizon;
  });
}

/** Open tasks that do not hang under any project linked to a campaign objective. */
export function workDisconnectedFromPriorities(input: {
  tasks: readonly LibraryWorkRecord[];
  projects: readonly LibraryWorkRecord[];
  campaigns: readonly LibraryWorkRecord[];
}): LibraryWorkRecord[] {
  const linkedProjects = new Set(
    input.campaigns.map((campaign) => campaign.projectId).filter((id): id is string => Boolean(id)),
  );
  return input.tasks.filter((task) => {
    if (!isOpenWorkStatus(task.status)) return false;
    if (!task.projectId) return true;
    return !linkedProjects.has(task.projectId);
  });
}
