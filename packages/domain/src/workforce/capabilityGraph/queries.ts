import { mergeCapabilityCatalog } from './catalog.js';
import { buildCapabilityGraph } from './graph.js';
import { proposeAcquisition, resolveCapability, resolveRequirementSet } from './resolve.js';
import type {
  CapEmployeeView,
  CapabilityGraphInput,
  CapabilityId,
  CapRequirement,
  CapResolutionStatus,
  CapSkillView,
  ExecutionPath,
  PlanningQueryResult,
} from './types.js';

function satisfied(status: CapResolutionStatus): boolean {
  return status === 'available_verified' || status === 'available_unverified' || status === 'partially_compatible';
}

function employeeCanCover(employee: CapEmployeeView, requirements: readonly CapRequirement[], input: CapabilityGraphInput): { ok: boolean; status: CapResolutionStatus; missing: CapabilityId[]; reasons: string[] } {
  const scoped: CapabilityGraphInput = {
    ...input,
    employees: [employee],
  };
  const resolved = resolveRequirementSet(requirements, scoped);
  return {
    ok: resolved.ready,
    status: resolved.ready
      ? (resolved.items.every((item) => item.status === 'available_verified') ? 'available_verified' : 'available_unverified')
      : (resolved.blocking[0]?.status ?? 'missing'),
    missing: resolved.blocking.map((item) => item.capabilityId),
    reasons: resolved.explanation,
  };
}

function costRank(employee: CapEmployeeView, status: CapResolutionStatus, input: CapabilityGraphInput): number {
  let rank = employee.openAssignmentCount * 10;
  if (status === 'available_verified') rank += 0;
  else if (status === 'available_unverified') rank += 2;
  else if (status === 'partially_compatible') rank += 5;
  else rank += 20;
  const model = input.models.find((item) => item.id === employee.preferredModelId || item.id.endsWith(`::${employee.preferredModelId}`));
  if (typeof model?.estimatedCostPer1k === 'number') rank += model.estimatedCostPer1k;
  if (employee.preferredProviderId === 'mock') rank += 50;
  return rank;
}

/** Planning queries over the live graph. Never invents free capacity when the employee is already loaded. */
export function queryCapabilityPlan(input: CapabilityGraphInput, requirements: CapRequirement[]): PlanningQueryResult {
  const set = resolveRequirementSet(requirements, input);
  const active = input.employees.filter((item) => item.status === 'active' && item.actorKind !== 'human');
  const whoCan = active
    .map((employee) => {
      const cover = employeeCanCover(employee, requirements, input);
      return {
        employeeId: employee.id,
        title: employee.name ?? employee.title,
        status: cover.status,
        openAssignments: employee.openAssignmentCount,
        ok: cover.ok,
        missing: cover.missing,
        reasons: cover.reasons,
        cost: costRank(employee, cover.status, input),
      };
    })
    .filter((item) => item.ok)
    .sort((a, b) => a.cost - b.cost || a.openAssignments - b.openAssignments || a.title.localeCompare(b.title));

  const cheapest: ExecutionPath | undefined = whoCan[0]
    ? {
        employeeId: whoCan[0].employeeId,
        employeeTitle: whoCan[0].title,
        providerId: active.find((item) => item.id === whoCan[0]!.employeeId)?.preferredProviderId,
        modelId: active.find((item) => item.id === whoCan[0]!.employeeId)?.preferredModelId,
        status: whoCan[0].status,
        costRank: whoCan[0].cost,
        openAssignments: whoCan[0].openAssignments,
        missing: [],
        reasons: whoCan[0].reasons,
      }
    : undefined;

  const inventory = mergeCapabilityCatalog(input.customCapabilities ?? []).map((def) => resolveCapability(def.id, input));
  const singlePointsOfFailure = inventory.flatMap((item) => {
    const people = item.providers.filter((provider) => provider.kind === 'employee');
    if (people.length !== 1) return [];
    if (!satisfied(item.status)) return [];
    return [{ capabilityId: item.capabilityId, title: item.title, onlyProvider: people[0]! }];
  });

  const unusedSkills: CapSkillView[] = input.skills.filter((skill) => skill.enabled !== false && skill.status !== 'retired' && skill.assignedTo.length === 0);

  const substitutes = active.map((employee) => {
    const chips = new Set((employee.allowedCapabilities ?? []).map((item) => item.toLowerCase()));
    if (!chips.size) return { forEmployeeId: employee.id, candidates: [] as Array<{ employeeId: string; title: string; overlap: number }> };
    const candidates = active
      .filter((other) => other.id !== employee.id)
      .map((other) => {
        const otherChips = new Set((other.allowedCapabilities ?? []).map((item) => item.toLowerCase()));
        let overlap = 0;
        for (const chip of chips) if (otherChips.has(chip)) overlap += 1;
        return { employeeId: other.id, title: other.name ?? other.title, overlap, load: other.openAssignmentCount };
      })
      .filter((item) => item.overlap > 0)
      .sort((a, b) => b.overlap - a.overlap || a.load - b.load)
      .slice(0, 3)
      .map(({ employeeId, title, overlap }) => ({ employeeId, title, overlap }));
    return { forEmployeeId: employee.id, candidates };
  }).filter((item) => item.candidates.length);

  const acquisition = set.blocking.flatMap((item) => proposeAcquisition(item, input)).slice(0, 12);

  const modelImpact = input.models
    .filter((model) => model.availability === 'temporarily_unavailable' || model.availability === 'retired')
    .map((model) => {
      const affectedEmployees = active.filter((item) => item.preferredModelId && (model.id === item.preferredModelId || model.id.endsWith(`::${item.preferredModelId}`))).map((item) => item.id);
      const affectedCapabilities = inventory
        .filter((item) => item.providers.some((provider) => provider.kind === 'model' && provider.id === model.id))
        .map((item) => item.capabilityId);
      return { modelId: model.id, affectedCapabilities, affectedEmployees };
    })
    .filter((item) => item.affectedCapabilities.length || item.affectedEmployees.length);

  const explanation = [
    ...set.explanation,
    whoCan.length
      ? `Feasible employees: ${whoCan.map((item) => `${item.title} (${item.openAssignments} open)`).join(', ')}.`
      : 'No active employee can cover every mandatory requirement without conflicts being ignored — loaded staff are still listed only when they can cover the work.',
    singlePointsOfFailure.length
      ? `Single points of failure: ${singlePointsOfFailure.map((item) => `${item.title} → ${item.onlyProvider.title ?? item.onlyProvider.id}`).join('; ')}.`
      : 'No single-employee capability bottlenecks detected in the current inventory.',
  ];

  return {
    ready: set.ready && whoCan.length > 0,
    explanation,
    missing: set.blocking,
    whoCan: whoCan.map(({ employeeId, title, status, openAssignments }) => ({ employeeId, title, status, openAssignments })),
    ...(cheapest ? { cheapestPath: cheapest } : {}),
    singlePointsOfFailure,
    unusedSkills,
    substitutes,
    acquisition,
    ...(modelImpact.length ? { modelImpact } : {}),
  };
}

export function readinessForRequirements(input: CapabilityGraphInput, requirements: CapRequirement[]) {
  const graph = buildCapabilityGraph(input, requirements);
  const plan = queryCapabilityPlan(input, requirements);
  return { graph, plan };
}
