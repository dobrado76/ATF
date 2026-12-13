import type { CampaignSpec, PlanningArtefact } from './types.js';

/**
 * Initial planning — workforce retrieves context, interprets objective, plans work.
 * Does not auto-expand authority; approval flagged when policy requires it.
 */
export function buildInitialPlan(input: {
  spec: CampaignSpec;
  contextAvailable: boolean;
  knownCapabilities: string[];
  missingCapabilities: string[];
  blockedTasks: string[];
}): PlanningArtefact {
  const constraints = [
    ...input.spec.forbiddenOperations.map((op) => `Forbidden: ${op}`),
    `Budget ≤ $${input.spec.budgetUsd}`,
    `Max model calls ${input.spec.maxModelCalls}`,
    `Max step runs ${input.spec.maxStepRuns}`,
    ...(input.blockedTasks.length ? [`Blocked: ${input.blockedTasks.join('; ')}`] : []),
  ];
  const assumptions = [
    'Organisational context seeds are authoritative when cited.',
    ...(input.missingCapabilities.length
      ? [`Missing capability may require Product Evolution: ${input.missingCapabilities.join(', ')}`]
      : []),
  ];
  const strategy = [
    `Pursue “${input.spec.strategicObjective}” within scope [${input.spec.organisationalScope.join(', ') || 'org'}].`,
    'Prefer verified outcomes over message volume.',
    input.missingCapabilities.length
      ? 'Diagnose missing software capability; propose improvement under approval — no unapproved deploy.'
      : 'Execute planned Work Specs with existing capabilities.',
    input.blockedTasks.length
      ? 'Detect blockers early; recover or propose remediation via Resilience/Work Engine.'
      : 'Monitor dependencies and recover interruptions without duplicate consequential work.',
  ].join(' ');

  const assignments = input.spec.availableEmployeeIds.slice(0, 6).map((employeeId, index) => ({
    employeeId,
    responsibility: index === 0
      ? 'Lead planning and coordination'
      : index === 1
        ? 'Execute primary delivery steps'
        : 'Support research, verification or recovery',
  }));

  return {
    contextRetrieved: input.contextAvailable,
    objectiveInterpreted: input.spec.strategicObjective,
    constraints,
    assumptions,
    requiredCapabilities: [...input.knownCapabilities, ...input.missingCapabilities],
    strategy,
    workSpecIds: [],
    dependencies: input.blockedTasks.map((t) => `Unblock: ${t}`),
    assignments,
    deliverables: input.spec.successMetrics.length
      ? [...input.spec.successMetrics]
      : ['Verified progress toward strategic objective', 'Final campaign report'],
  };
}

export function attachWorkSpecs(plan: PlanningArtefact, workSpecIds: string[]): PlanningArtefact {
  return {
    ...plan,
    workSpecIds: [...new Set([...plan.workSpecIds, ...workSpecIds])],
  };
}

export function approvePlan(plan: PlanningArtefact, now: string): PlanningArtefact {
  return { ...plan, approvedAt: now };
}
