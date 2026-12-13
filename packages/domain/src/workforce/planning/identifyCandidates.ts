import type { Employee, WorkforceSnapshot } from '../engine.js';
import type { LibraryWorkRecord } from '../orgContext/types.js';
import {
  objectivesWithoutActiveWork,
  stalledProjects,
  threatenedDeadlines,
  workDisconnectedFromPriorities,
} from '../orgContext/queries.js';
import type { GoalNode } from '../orgContext/types.js';
import type { PlanningCandidate } from './types.js';

function employeeByCapability(employees: readonly Employee[], needle: string): Employee | undefined {
  return employees.find((employee) =>
    employee.status === 'active'
    && (employee.allowedCapabilities?.some((capability) => capability.toLowerCase().includes(needle))
      || employee.title.toLowerCase().includes(needle)));
}

export function identifyPlanningCandidates(input: {
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'tasks' | 'events' | 'gaps'>;
  records?: readonly LibraryWorkRecord[];
  goalGraph?: readonly GoalNode[];
  unitId?: string;
  projectId?: string;
  cosEmployeeId?: string;
}): PlanningCandidate[] {
  const records = input.records ?? [];
  const campaigns = records.filter((item) => item.entityType === 'campaign');
  const projects = records.filter((item) => {
    if (item.entityType !== 'project') return false;
    if (input.projectId && item.id !== input.projectId) return false;
    return true;
  });
  const tasks = records.filter((item) => {
    if (item.entityType !== 'task') return false;
    if (input.projectId && item.projectId !== input.projectId) return false;
    return true;
  });
  const employees = input.unitId
    ? input.snapshot.employees.filter((employee) => employee.unitId === input.unitId)
    : input.snapshot.employees;
  const cos = input.cosEmployeeId
    ? employees.find((employee) => employee.id === input.cosEmployeeId)
    : employees.find((employee) => /chief of staff/i.test(employee.title));
  const engineer = employeeByCapability(employees, 'code') ?? employeeByCapability(employees, 'plan');
  const writer = employeeByCapability(employees, 'write');
  const out: PlanningCandidate[] = [];

  for (const objective of objectivesWithoutActiveWork({
    campaigns,
    tasks,
    projects,
    goalGraph: input.goalGraph ?? [],
  })) {
    out.push({
      title: `Advance objective: ${objective.title}`,
      description: `No open library tasks currently advance “${objective.objective}”.`,
      type: 'create_task',
      strategicObjective: objective.objective,
      strategicObjectiveRef: objective.id,
      problemOrOpportunity: 'Strategic objective has no active advancing work.',
      evidence: [{ kind: 'campaign_objective', ref: objective.id, note: objective.objective }],
      expectedBenefit: 'Restores progress against a recorded strategic objective.',
      priority: 'high',
      urgency: 'soon',
      effortEstimate: 'S',
      recommendedEmployeeId: engineer?.id ?? cos?.id,
      recommendedPositionId: engineer?.positionId ?? cos?.positionId,
      dependencies: [],
      risks: ['Without a concrete owner the objective stays idle.'],
      acceptanceCriteria: `At least one open task linked to objective ${objective.id} exists and has an assignee.`,
      proposedNextAction: 'Create a scoped task and assign a capable employee.',
      whyThisAction: 'An authorised campaign objective has no advancing open work.',
      whyNow: 'Idle objectives drift until an explicit next action is recorded.',
      ifNotDone: 'The organisation continues to claim a priority it is not pursuing.',
      alreadyBeingDone: 'No open advancing task was found for this objective.',
      verificationPlan: 'Confirm a new task with project/objective link and assignee appears in the library.',
      fingerprintSeed: `idle-objective:${objective.id}`,
      cosEmployeeId: cos?.id,
    });
  }

  for (const project of stalledProjects(projects, tasks)) {
    if (input.projectId && project.id !== input.projectId) continue;
    const linkedCampaign = campaigns.find((campaign) => campaign.projectId === project.id);
    out.push({
      title: `Unblock project: ${project.title}`,
      description: `Project “${project.title}” is stalled or has no open unblocked work.`,
      type: 'investigate_issue',
      strategicObjective: linkedCampaign?.objective ?? `Project continuity: ${project.title}`,
      strategicObjectiveRef: linkedCampaign?.id ?? project.id,
      problemOrOpportunity: 'Active project appears stalled.',
      evidence: [
        { kind: 'project', ref: project.path ?? project.id, note: project.health ?? project.status },
      ],
      expectedBenefit: 'Restores delivery on an active initiative.',
      priority: 'high',
      urgency: 'this_week',
      effortEstimate: 'M',
      recommendedEmployeeId: engineer?.id ?? cos?.id,
      recommendedPositionId: engineer?.positionId,
      dependencies: [],
      risks: ['Investigation may reveal missing dependencies or ownership.'],
      acceptanceCriteria: 'Root cause noted and either a blocker event is cleared or a next task is assigned.',
      proposedNextAction: 'Investigate blockers and propose a concrete next assignment.',
      whyThisAction: 'A project marked stalled/blocked is not advancing recorded work.',
      whyNow: 'Stalled projects threaten linked objectives and deadlines.',
      ifNotDone: 'Delivery remains blocked without a named recovery action.',
      alreadyBeingDone: 'Open child tasks are absent, completed, blocked, or paused.',
      verificationPlan: 'Project health improves or an open unblocked task exists under the project.',
      fingerprintSeed: `stalled-project:${project.id}`,
      cosEmployeeId: cos?.id,
    });
  }

  for (const event of input.snapshot.events.filter((item) => item.category === 'blocker').slice(-8)) {
    out.push({
      title: `Resolve blocker: ${event.title}`,
      description: event.description ?? event.title,
      type: 'investigate_issue',
      problemOrOpportunity: 'Recorded workforce blocker without a linked recovery proposal.',
      evidence: [{ kind: 'workforce_event', ref: event.id, note: event.title }],
      expectedBenefit: 'Clears a known operational obstruction.',
      priority: 'high',
      urgency: 'immediate',
      effortEstimate: 'S',
      recommendedEmployeeId: event.actorEmployeeId ?? cos?.id,
      dependencies: [],
      risks: ['Blocker may need credentials or external approval.'],
      acceptanceCriteria: 'Blocker is cleared or a deferred plan with owner is recorded.',
      proposedNextAction: 'Assign investigation or recovery work to the responsible employee.',
      whyThisAction: 'A blocker event is present in the organisational record.',
      whyNow: 'Open blockers stop in-flight assignments.',
      ifNotDone: 'Dependent work remains paused or fails.',
      alreadyBeingDone: 'No matching open recovery task was assumed; review must confirm.',
      verificationPlan: 'No active blocker event with the same title remains, or a recovery task is executing.',
      fingerprintSeed: `blocker:${event.title.toLowerCase()}`,
      cosEmployeeId: cos?.id,
    });
  }

  for (const record of threatenedDeadlines([...tasks, ...campaigns, ...projects])) {
    out.push({
      title: `Protect deadline: ${record.title}`,
      description: `Due ${record.dueAt ?? record.endsAt}.`,
      type: 'delegate_assignment',
      problemOrOpportunity: 'Open work sits inside the 14-day deadline horizon.',
      evidence: [{ kind: record.entityType, ref: record.path ?? record.id, note: record.dueAt ?? record.endsAt }],
      expectedBenefit: 'Reduces risk of a missed recorded deadline.',
      priority: 'medium',
      urgency: 'this_week',
      effortEstimate: 'S',
      recommendedEmployeeId: engineer?.id ?? cos?.id,
      dependencies: [],
      risks: ['Rushing may reduce quality.'],
      acceptanceCriteria: 'Owner confirms plan to meet or renegotiate the deadline.',
      proposedNextAction: 'Confirm owner and next deliverable before the due date.',
      whyThisAction: 'A recorded deadline is within two weeks and work is still open.',
      whyNow: 'Waiting further increases miss risk.',
      ifNotDone: 'Deadline may slip without an explicit recovery plan.',
      alreadyBeingDone: 'Item remains open in the library index.',
      verificationPlan: 'Task completed or deadline updated with rationale.',
      fingerprintSeed: `deadline:${record.id}`,
      cosEmployeeId: cos?.id,
    });
  }

  for (const task of workDisconnectedFromPriorities({ tasks, projects, campaigns })) {
    out.push({
      title: `Reconcile priority: ${task.title}`,
      description: 'Open work is not linked to a campaign-backed project.',
      type: 'evaluate_decision',
      problemOrOpportunity: 'Activity may be disconnected from current strategic priorities.',
      evidence: [{ kind: 'task', ref: task.path ?? task.id, note: task.title }],
      expectedBenefit: 'Either links work to a priority or stops low-value spend.',
      priority: 'medium',
      urgency: 'soon',
      effortEstimate: 'S',
      recommendedEmployeeId: cos?.id,
      recommendedPositionId: cos?.positionId,
      dependencies: [],
      risks: ['Stopping valid exploratory work too early.'],
      acceptanceCriteria: 'Task linked to a priority project or explicitly deferred/cancelled with reason.',
      proposedNextAction: 'CoS evaluates keep, link, or stop.',
      whyThisAction: 'Open work has no campaign-linked project.',
      whyNow: 'Capacity should favour current objectives.',
      ifNotDone: 'Effort may continue without strategic coverage.',
      alreadyBeingDone: 'Task is already open; decision is missing.',
      verificationPlan: 'Task gains a projectId under a campaign project, or is closed with reason.',
      fingerprintSeed: `unlinked-task:${task.id}`,
      cosEmployeeId: cos?.id,
    });
  }

  for (const gap of input.snapshot.gaps.filter((item) => item.status === 'identified' || item.status === 'assessed' || item.status === 'proposed')) {
    out.push({
      title: `Capability gap: ${gap.title}`,
      description: gap.observedNeed,
      type: 'improve_mcc_capability',
      problemOrOpportunity: gap.observedNeed,
      evidence: [{ kind: 'capability_gap', ref: gap.id, note: gap.title }],
      expectedBenefit: gap.expectedBenefit ?? 'Removes a recorded operational limitation.',
      priority: 'medium',
      urgency: 'soon',
      effortEstimate: 'L',
      recommendedEmployeeId: gap.reviewerEmployeeId ?? cos?.id,
      dependencies: gap.affectedAssignmentIds ?? [],
      risks: ['Implementation must stay in an isolated workspace until approved.'],
      acceptanceCriteria: 'Gap reviewed by an approving human; no silent code replace of the running app.',
      proposedNextAction: 'Route through existing capability-gap review, not silent execution.',
      whyThisAction: 'A capability gap is already recorded in MCC.',
      whyNow: 'Open gaps block or degrade assignments.',
      ifNotDone: 'Workarounds continue without a decision.',
      alreadyBeingDone: `Gap status is ${gap.status}.`,
      verificationPlan: 'Gap reaches a terminal reviewed state with justification.',
      fingerprintSeed: `gap:${gap.id}`,
      cosEmployeeId: cos?.id,
    });
  }

  if (writer && !input.snapshot.tasks.some((task) => /readme|documentation|docs/i.test(task.title) && task.assignment?.lifecycle && !['completed', 'canceled'].includes(task.assignment.lifecycle))) {
    const idleDocs = campaigns[0];
    if (idleDocs?.objective) {
      out.push({
        title: 'Update operational documentation',
        description: 'No open documentation assignment while strategic work is active.',
        type: 'update_documentation',
        strategicObjective: idleDocs.objective,
        strategicObjectiveRef: idleDocs.id,
        problemOrOpportunity: 'Operational docs may lag active objectives.',
        evidence: [{ kind: 'campaign_objective', ref: idleDocs.id, note: idleDocs.objective }],
        expectedBenefit: 'Keeps human and agents aligned on current priorities.',
        priority: 'low',
        urgency: 'whenever',
        effortEstimate: 'S',
        recommendedEmployeeId: writer.id,
        recommendedPositionId: writer.positionId,
        dependencies: [],
        risks: ['Docs work can distract from delivery if over-scoped.'],
        acceptanceCriteria: 'A short docs update task is completed or explicitly deferred.',
        proposedNextAction: 'Assign a bounded documentation update.',
        whyThisAction: 'Active strategy exists without an open docs assignment.',
        whyNow: 'Optional hygiene; only propose when capacity exists.',
        ifNotDone: 'Context drift increases for future assignments.',
        alreadyBeingDone: 'No open documentation-titled assignment found.',
        verificationPlan: 'Docs task completed with a library path in evidence.',
        fingerprintSeed: `docs-hygiene:${idleDocs.id}`,
        cosEmployeeId: cos?.id,
      });
    }
  }

  return out;
}
