import crypto from 'node:crypto';
import type { Employee, WorkforceSnapshot, WorkforceTask } from '../engine.js';
import { attachConflicts, findTextConflicts, makeClaim } from './claims.js';
import { readOrgBrief } from './orgBrief.js';
import {
  objectivesWithoutActiveWork,
  stalledProjects,
  strategicObjectives,
  tasksAdvancingObjective,
  threatenedDeadlines,
  workDisconnectedFromPriorities,
} from './queries.js';
import type {
  GoalNode,
  LibraryWorkRecord,
  OrgContextSnapshot,
  OrgContextSection,
  OrgDecisionRef,
} from './types.js';

export type BuildOrgContextInput = {
  libraryRoot?: string;
  libraryName?: string;
  employee: Pick<Employee, 'id' | 'title' | 'name' | 'knowledgeScope' | 'allowedProjectIds' | 'reportsToEmployeeId' | 'allowedCapabilities'>;
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'tasks' | 'events' | 'units' | 'positions'>;
  records?: readonly LibraryWorkRecord[];
  decisions?: readonly OrgDecisionRef[];
  /** Open assumptions/uncertainties for Advisor and consequential work — qualitative, not probabilities. */
  assumptions?: readonly { id: string; statement: string; status: string; impactIfIncorrect: string; sourceRef?: string }[];
  focusTaskId?: string;
  focusProjectId?: string;
  now?: string;
  summaryLimit?: number;
};

function allowedProject(employee: BuildOrgContextInput['employee'], projectId: string | undefined): boolean {
  if (!projectId) return true;
  if (employee.allowedProjectIds?.length) return employee.allowedProjectIds.includes(projectId);
  if (employee.knowledgeScope?.restricted && !(employee.knowledgeScope.projectIds ?? []).includes(projectId)) return false;
  return true;
}

function filterRecords(employee: BuildOrgContextInput['employee'], records: readonly LibraryWorkRecord[]): LibraryWorkRecord[] {
  return records.filter((record) => {
    if (record.entityType === 'project') return allowedProject(employee, record.id);
    if (record.projectId) return allowedProject(employee, record.projectId);
    return true;
  });
}

function buildGoalGraph(input: {
  briefTitle?: string;
  campaigns: readonly LibraryWorkRecord[];
  projects: readonly LibraryWorkRecord[];
  tasks: readonly LibraryWorkRecord[];
  workforceTasks: readonly WorkforceTask[];
}): GoalNode[] {
  const nodes: GoalNode[] = [];
  if (input.briefTitle) {
    nodes.push({
      layer: 'mission',
      id: 'mission:org-brief',
      title: input.briefTitle,
      sourceRef: 'workforce/org-brief.md',
    });
  }
  for (const campaign of input.campaigns) {
    if (!campaign.objective?.trim()) continue;
    nodes.push({
      layer: 'strategic_objective',
      id: campaign.id,
      title: campaign.objective.trim(),
      parentId: input.briefTitle ? 'mission:org-brief' : undefined,
      sourceRef: campaign.path ?? campaign.id,
      status: campaign.status,
    });
    if (campaign.projectId) {
      nodes.push({
        layer: 'initiative',
        id: `initiative:${campaign.id}`,
        title: campaign.title,
        parentId: campaign.id,
        sourceRef: campaign.path ?? campaign.id,
        status: campaign.status,
      });
    }
  }
  for (const project of input.projects) {
    const parentCampaign = input.campaigns.find((campaign) => campaign.projectId === project.id);
    nodes.push({
      layer: 'project',
      id: project.id,
      title: project.title,
      parentId: parentCampaign ? `initiative:${parentCampaign.id}` : undefined,
      sourceRef: project.path ?? project.id,
      status: project.status ?? project.health,
    });
  }
  for (const task of input.tasks) {
    nodes.push({
      layer: 'task',
      id: task.id,
      title: task.title,
      parentId: task.parentTaskId ?? task.projectId,
      sourceRef: task.path ?? task.id,
      status: task.status,
    });
  }
  for (const task of input.workforceTasks) {
    if (nodes.some((node) => node.id === task.id)) continue;
    nodes.push({
      layer: 'task',
      id: task.id,
      title: task.title,
      parentId: task.parentTaskId ?? task.projectId,
      sourceRef: `workforce-task:${task.id}`,
      status: task.assignment?.lifecycle ?? task.status,
    });
  }
  return nodes;
}

function summarise(sections: readonly OrgContextSection[], conflicts: OrgContextSnapshot['conflicts'], limit: number): string {
  const lines: string[] = ['# Organisational context', ''];
  for (const section of sections) {
    if (!section.claims.length) continue;
    lines.push(`## ${section.title}`);
    for (const claim of section.claims.slice(0, 8)) {
      lines.push(`- [${claim.kind}] ${claim.text} (${claim.sourceLabel})`);
    }
    lines.push('');
  }
  if (conflicts.length) {
    lines.push('## Conflicts');
    for (const conflict of conflicts) lines.push(`- ${conflict.detail}`);
    lines.push('');
  }
  const text = lines.join('\n').trim();
  return text.length > limit ? `${text.slice(0, limit)}\n…` : text;
}

export function buildOrgContextSnapshot(input: BuildOrgContextInput): OrgContextSnapshot {
  const now = input.now ?? new Date().toISOString();
  const brief = input.libraryRoot ? readOrgBrief(input.libraryRoot) : undefined;
  const records = filterRecords(input.employee, input.records ?? []);
  const campaigns = records.filter((item) => item.entityType === 'campaign');
  const projects = records.filter((item) => item.entityType === 'project');
  const libraryTasks = records.filter((item) => item.entityType === 'task');
  const focusTask = input.focusTaskId
    ? (input.snapshot.tasks.find((task) => task.id === input.focusTaskId)
      ?? libraryTasks.find((task) => task.id === input.focusTaskId))
    : undefined;
  const focusProjectId = input.focusProjectId
    ?? (focusTask && 'projectId' in focusTask ? focusTask.projectId : undefined);

  const goalGraph = buildGoalGraph({
    briefTitle: brief?.title,
    campaigns,
    projects,
    tasks: libraryTasks,
    workforceTasks: input.snapshot.tasks,
  });

  const identityClaims = [
    makeClaim({
      kind: 'fact',
      text: `Library: ${input.libraryName ?? 'open library'}.`,
      sourceRef: 'mmg.json',
      sourceLabel: 'Library manifest',
    }),
    ...(brief
      ? [makeClaim({
        kind: 'fact',
        text: brief.sections.find((section) => /purpose|mission|why/i.test(section.heading))?.body.slice(0, 400)
          ?? `Organisation brief: ${brief.title}`,
        sourceRef: brief.path,
        sourceLabel: 'Organisation brief',
      })]
      : [makeClaim({
        kind: 'assumption',
        text: 'No workforce/org-brief.md is recorded yet. Mission text is unknown.',
        sourceRef: 'workforce/org-brief.md',
        sourceLabel: 'Organisation brief (missing)',
      })]),
    makeClaim({
      kind: 'fact',
      text: `Employee in focus: ${input.employee.name?.trim() || input.employee.title} (${input.employee.id}).`,
      sourceRef: input.employee.id,
      sourceLabel: 'Employee record',
    }),
  ];

  const strategyClaims = strategicObjectives({ campaigns, goalGraph }).map((objective) => makeClaim({
    kind: 'fact',
    text: `Strategic objective (${objective.title}): ${objective.objective}`,
    sourceRef: objective.sourceRef,
    sourceLabel: objective.title,
  }));

  const openAssignments = input.snapshot.tasks.filter((task) => {
    const life = task.assignment?.lifecycle;
    if (!life || life === 'completed' || life === 'canceled') return false;
    return task.assignment?.assigneeEmployeeId === input.employee.id;
  });
  const blockers = input.snapshot.events
    .filter((event) => event.category === 'blocker')
    .slice(-5)
    .map((event) => makeClaim({
      kind: 'fact',
      text: `Blocker: ${event.title}`,
      sourceRef: event.id,
      sourceLabel: 'Workforce event',
      at: event.at,
    }));

  const operationsClaims = [
    ...stalledProjects(projects, libraryTasks).slice(0, 5).map((project) => makeClaim({
      kind: 'fact',
      text: `Stalled or blocked project: ${project.title}`,
      sourceRef: project.path ?? project.id,
      sourceLabel: 'Project',
      at: project.updatedAt,
    })),
    ...threatenedDeadlines([...libraryTasks, ...campaigns, ...projects], new Date(now)).slice(0, 5).map((record) => makeClaim({
      kind: 'fact',
      text: `Deadline within 14 days: ${record.title} (${record.dueAt ?? record.endsAt})`,
      sourceRef: record.path ?? record.id,
      sourceLabel: record.entityType,
    })),
    ...objectivesWithoutActiveWork({ campaigns, tasks: libraryTasks, projects, goalGraph }).slice(0, 5).map((objective) => makeClaim({
      kind: 'fact',
      text: `Objective has no open advancing tasks: ${objective.objective}`,
      sourceRef: objective.id,
      sourceLabel: objective.title,
    })),
    ...workDisconnectedFromPriorities({ tasks: libraryTasks, projects, campaigns }).slice(0, 5).map((task) => makeClaim({
      kind: 'hypothesis',
      text: `Open work may be disconnected from campaign priorities: ${task.title}`,
      sourceRef: task.path ?? task.id,
      sourceLabel: 'Task',
    })),
    ...openAssignments.slice(0, 5).map((task) => makeClaim({
      kind: 'fact',
      text: `Open assignment for this employee: ${task.title} (${task.assignment?.lifecycle ?? task.status ?? 'open'})`,
      sourceRef: task.id,
      sourceLabel: 'Workforce task',
    })),
  ];

  if (focusTask && 'title' in focusTask) {
    const title = focusTask.title;
    const objective = strategicObjectives({ campaigns, goalGraph })[0];
    operationsClaims.unshift(makeClaim({
      kind: 'fact',
      text: objective
        ? `Focus assignment “${title}” relates to objective: ${objective.objective}`
        : `Focus assignment “${title}”. No campaign objective is recorded.`,
      sourceRef: 'id' in focusTask ? String(focusTask.id) : input.focusTaskId ?? 'focus',
      sourceLabel: 'Focus task',
    }));
    if (objective) {
      const advancing = tasksAdvancingObjective({
        objectiveId: objective.id,
        tasks: libraryTasks,
        projects,
        campaigns,
      });
      operationsClaims.push(makeClaim({
        kind: 'fact',
        text: `${advancing.length} open library task(s) advance “${objective.title}”.`,
        sourceRef: objective.id,
        sourceLabel: objective.title,
      }));
    }
  }

  const assumptionClaims = (input.assumptions ?? []).slice(0, 8).map((item) => makeClaim({
    kind: item.status === 'contradicted' ? 'outdated' : 'assumption',
    text: `Assumption (${item.status}, ${item.impactIfIncorrect} if wrong): ${item.statement}`,
    sourceRef: item.sourceRef ?? `workforce/assumptions/registry.json#${item.id}`,
    sourceLabel: 'Assumptions registry',
  }));

  const historyClaims = (input.decisions ?? [])
    .filter((decision) => !focusProjectId || !decision.projectId || decision.projectId === focusProjectId || allowedProject(input.employee, decision.projectId))
    .slice(0, 8)
    .map((decision) => makeClaim({
      kind: decision.status === 'superseded' ? 'outdated' : 'fact',
      text: `Decision: ${decision.title} — ${decision.summary}`,
      sourceRef: decision.sourceRef,
      sourceLabel: 'Decision record',
      at: decision.at,
    }));

  const supervisor = input.employee.reportsToEmployeeId
    ? input.snapshot.employees.find((item) => item.id === input.employee.reportsToEmployeeId)
    : undefined;
  const capacityClaims = [
    makeClaim({
      kind: 'fact',
      text: supervisor
        ? `Reports to ${supervisor.name?.trim() || supervisor.title} (${supervisor.id}).`
        : 'No supervisor recorded on this employee.',
      sourceRef: input.employee.id,
      sourceLabel: 'Reporting line',
    }),
    makeClaim({
      kind: 'fact',
      text: `Open assignments for this employee: ${openAssignments.length}.`,
      sourceRef: input.employee.id,
      sourceLabel: 'Workload',
    }),
    ...(input.employee.allowedCapabilities?.length
      ? [makeClaim({
        kind: 'fact',
        text: `Capabilities: ${input.employee.allowedCapabilities.join(', ')}.`,
        sourceRef: input.employee.id,
        sourceLabel: 'Employee capabilities',
      })]
      : []),
  ];

  let allClaims = [
    ...identityClaims,
    ...strategyClaims,
    ...operationsClaims,
    ...historyClaims,
    ...assumptionClaims,
    ...capacityClaims,
    ...blockers,
  ];
  const conflicts = findTextConflicts(allClaims);
  allClaims = attachConflicts(allClaims, conflicts);

  const byId = new Map(allClaims.map((claim) => [claim.id, claim]));
  const pick = (seeds: { id: string }[]) => seeds.map((seed) => byId.get(seed.id)).filter((claim): claim is NonNullable<typeof claim> => Boolean(claim));
  const sections: OrgContextSection[] = [
    { id: 'identity', title: 'Identity and purpose', claims: pick(identityClaims) },
    { id: 'strategy', title: 'Strategy', claims: pick(strategyClaims) },
    { id: 'operations', title: 'Operations', claims: pick([...operationsClaims, ...blockers]) },
    { id: 'history', title: 'History', claims: pick(historyClaims) },
    { id: 'uncertainty', title: 'Assumptions and uncertainty', claims: pick(assumptionClaims) },
    { id: 'capacity', title: 'Current capacity', claims: pick(capacityClaims) },
  ];

  const summaryLimit = input.summaryLimit ?? 1800;
  const summaryText = summarise(sections, conflicts, summaryLimit);
  const revisionKey = crypto.createHash('sha256').update(summaryText).digest('hex').slice(0, 16);

  return {
    generatedAt: now,
    libraryName: input.libraryName,
    employeeId: input.employee.id,
    focusTaskId: input.focusTaskId,
    focusProjectId,
    sections,
    goalGraph,
    conflicts,
    summaryText,
    revisionKey,
  };
}
