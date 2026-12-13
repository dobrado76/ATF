import { cloneItems, twinFingerprint } from './fingerprint.js';
import type {
  ScenarioDelta,
  ScenarioRun,
  ScheduleResult,
  SensitivityResult,
  SimulationMetrics,
  StrategicScenario,
  StrategicTwin,
  TwinWorkItem,
  UncertaintyReport,
} from './types.js';
import { STRATEGIC_RUN_SCHEMA, STRATEGIC_SCENARIO_SCHEMA_VERSION } from './types.js';

function topoSort(items: readonly TwinWorkItem[]): TwinWorkItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const indeg = new Map(items.map((item) => [item.id, 0]));
  for (const item of items) {
    for (const dep of item.dependsOn) {
      if (byId.has(dep)) indeg.set(item.id, (indeg.get(item.id) ?? 0) + 1);
    }
  }
  const queue = items.filter((item) => (indeg.get(item.id) ?? 0) === 0).map((item) => item.id);
  const ordered: TwinWorkItem[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    const item = byId.get(id);
    if (!item) continue;
    ordered.push(item);
    for (const next of items) {
      if (!next.dependsOn.includes(id)) continue;
      const nextDeg = (indeg.get(next.id) ?? 0) - 1;
      indeg.set(next.id, nextDeg);
      if (nextDeg === 0) queue.push(next.id);
    }
  }
  // Cycles / orphans: append remaining in input order.
  for (const item of items) {
    if (!ordered.some((row) => row.id === item.id)) ordered.push(item);
  }
  return ordered;
}

/**
 * Deterministic ASAP schedule with assignee capacity.
 * Critical path = items with zero slack on the longest dependency chain.
 */
export function scheduleTwin(twin: StrategicTwin): { schedule: ScheduleResult[]; metrics: SimulationMetrics } {
  const ordered = topoSort(twin.items);
  const finishById = new Map<string, number>();
  const startById = new Map<string, number>();
  const employeeLoad = new Map<string, number>();
  const employeeItems = new Map<string, string[]>();
  const horizonHours = Math.max(1, twin.horizonWeeks.value) * 40;

  for (const emp of twin.employees) {
    employeeLoad.set(emp.employeeId, 0);
    employeeItems.set(emp.employeeId, []);
  }

  const schedule: ScheduleResult[] = [];
  const unfinished: string[] = [];

  for (const item of ordered) {
    const depFinish = item.dependsOn.reduce((max, dep) => Math.max(max, finishById.get(dep) ?? 0), 0);
    const earliest = Math.max(depFinish, item.earliestStartHour?.value ?? 0);
    const effort = Math.max(0, item.effortHours.value);
    let start = earliest;
    let assignee = item.assigneeEmployeeId;
    if (assignee && employeeLoad.has(assignee)) {
      const loaded = employeeLoad.get(assignee) ?? 0;
      start = Math.max(start, loaded);
    }
    const finish = start + effort;
    if (finish > horizonHours) unfinished.push(item.id);
    startById.set(item.id, start);
    finishById.set(item.id, finish);
    if (assignee && employeeLoad.has(assignee)) {
      employeeLoad.set(assignee, finish);
      employeeItems.get(assignee)!.push(item.id);
    }
    schedule.push({
      itemId: item.id,
      startHour: start,
      finishHour: finish,
      slackHours: 0,
      onCriticalPath: false,
      ...(assignee ? { assigneeEmployeeId: assignee } : {}),
      ...(finish > horizonHours ? { deferred: true, note: 'Exceeds planning horizon.' } : {}),
    });
  }

  const makespan = schedule.reduce((max, row) => Math.max(max, row.finishHour), 0);
  // Backward pass for slack.
  const latestFinish = new Map<string, number>();
  for (const item of [...ordered].reverse()) {
    const successors = ordered.filter((row) => row.dependsOn.includes(item.id));
    const lf = successors.length
      ? Math.min(...successors.map((row) => (latestFinish.get(row.id) ?? makespan) - row.effortHours.value))
      : makespan;
    latestFinish.set(item.id, lf);
  }
  for (const row of schedule) {
    const item = ordered.find((entry) => entry.id === row.itemId)!;
    const lf = latestFinish.get(row.itemId) ?? makespan;
    row.slackHours = Math.max(0, Number((lf - row.finishHour).toFixed(2)));
    row.onCriticalPath = row.slackHours < 0.01;
  }

  const criticalPath = schedule
    .filter((row) => row.onCriticalPath)
    .sort((a, b) => a.startHour - b.startHour)
    .map((row) => row.itemId);

  const totalCost = twin.items.reduce((sum, item) => sum + Math.max(0, item.costUsd.value), 0);
  const conflicts = twin.employees
    .map((emp) => {
      const used = employeeLoad.get(emp.employeeId) ?? 0;
      const capacity = emp.availableHours.value;
      const overload = Math.max(0, used - capacity);
      return {
        employeeId: emp.employeeId,
        overloadHours: Number(overload.toFixed(2)),
        itemIds: employeeItems.get(emp.employeeId) ?? [],
      };
    })
    .filter((row) => row.overloadHours > 0);

  return {
    schedule,
    metrics: {
      makespanHours: Number(makespan.toFixed(2)),
      criticalPath,
      totalCostUsd: Number(totalCost.toFixed(2)),
      budgetRemainingUsd: Number((twin.budgetUsd.value - totalCost).toFixed(2)),
      resourceConflicts: conflicts,
      unfinishedItemIds: unfinished,
      strategicAlignmentNote: twin.objectives.length
        ? `Twin covers ${twin.objectives.length} objective(s); alignment is comparative, not a probability.`
        : 'No objectives attached — treat schedule results as delivery mechanics only.',
    },
  };
}

export function applyScenarioDeltas(twin: StrategicTwin, deltas: readonly ScenarioDelta[]): StrategicTwin {
  const items = cloneItems(twin.items);
  const employees = twin.employees.map((emp) => ({
    ...emp,
    hoursPerWeek: { ...emp.hoursPerWeek },
    availableHours: { ...emp.availableHours },
  }));
  let budget = { ...twin.budgetUsd };

  for (const delta of deltas) {
    if (delta.kind === 'reallocate_effort' && delta.targetId && delta.amount != null) {
      const item = items.find((row) => row.id === delta.targetId);
      if (item) {
        item.effortHours = {
          value: Math.max(0, delta.amount),
          provenance: 'assumed',
          note: delta.note ?? 'Scenario reallocation — not an observed measurement.',
        };
      }
    }
    if (delta.kind === 'delay_item' && delta.targetId && delta.amount != null) {
      const item = items.find((row) => row.id === delta.targetId);
      if (item) {
        const base = item.earliestStartHour?.value ?? 0;
        item.earliestStartHour = {
          value: base + Math.max(0, delta.amount),
          provenance: 'assumed',
          note: delta.note ?? 'Scenario delay.',
        };
      }
    }
    if (delta.kind === 'accelerate_item' && delta.targetId && delta.amount != null) {
      const item = items.find((row) => row.id === delta.targetId);
      if (item) {
        item.effortHours = {
          value: Math.max(1, item.effortHours.value - Math.max(0, delta.amount)),
          provenance: 'assumed',
          note: delta.note ?? 'Scenario acceleration (reduced effort estimate).',
        };
      }
    }
    if (delta.kind === 'add_capacity' && delta.employeeId && delta.amount != null) {
      const emp = employees.find((row) => row.employeeId === delta.employeeId);
      if (emp) {
        emp.availableHours = {
          value: Math.max(0, emp.availableHours.value + delta.amount),
          provenance: 'assumed',
          note: delta.note ?? (delta.amount >= 0 ? 'Scenario added capacity.' : 'Scenario reduced capacity.'),
        };
      }
    }
    if (delta.kind === 'cut_budget' && delta.amount != null) {
      budget = {
        value: Math.max(0, budget.value - Math.max(0, delta.amount)),
        provenance: 'assumed',
        note: delta.note ?? 'Scenario budget cut.',
      };
    }
    if (delta.kind === 'remove_dependency' && delta.targetId && delta.fromId) {
      const item = items.find((row) => row.id === delta.targetId);
      if (item) item.dependsOn = item.dependsOn.filter((dep) => dep !== delta.fromId);
    }
    if (delta.kind === 'change_assignee' && delta.targetId && delta.employeeId) {
      const item = items.find((row) => row.id === delta.targetId);
      if (item) item.assigneeEmployeeId = delta.employeeId;
    }
    if (delta.kind === 'add_item' && delta.targetId && delta.title) {
      if (!items.some((row) => row.id === delta.targetId)) {
        items.push({
          id: delta.targetId,
          kind: 'task',
          title: delta.title,
          objectiveIds: [],
          dependsOn: delta.fromId ? [delta.fromId] : [],
          effortHours: { value: delta.amount ?? 8, provenance: 'assumed', note: 'Scenario-added item.' },
          costUsd: { value: 0, provenance: 'estimated' },
          ...(delta.employeeId ? { assigneeEmployeeId: delta.employeeId } : {}),
          constraints: [],
        });
      }
    }
    if (delta.kind === 'postpone_initiative' && delta.targetId && delta.amount != null) {
      const item = items.find((row) => row.id === delta.targetId);
      if (item) {
        item.earliestStartHour = {
          value: (item.earliestStartHour?.value ?? 0) + Math.max(0, delta.amount),
          provenance: 'assumed',
          note: delta.note ?? 'Postponed initiative.',
        };
      }
    }
    if (delta.kind === 'acquire_capability' && delta.capabilityId) {
      // Capability acquisition is recorded on the working twin only — never invents live capability rows.
      void delta.capabilityId;
    }
  }

  const capabilities = twin.capabilities.map((cap) => ({ ...cap }));
  for (const delta of deltas) {
    if (delta.kind === 'acquire_capability' && delta.capabilityId) {
      const existing = capabilities.find((cap) => cap.capabilityId === delta.capabilityId);
      if (existing) {
        existing.status = 'available';
        existing.note = delta.note ?? 'Scenario-assumed acquisition — not verified in production.';
      } else {
        capabilities.push({
          capabilityId: delta.capabilityId,
          status: 'unverified',
          note: delta.note ?? 'Scenario-assumed acquisition — not present in the live Capability Graph.',
        });
      }
    }
  }

  return {
    ...twin,
    items,
    employees,
    capabilities,
    budgetUsd: budget,
    sourceFingerprint: twin.sourceFingerprint,
  };
}

export function buildUncertaintyReport(
  twin: StrategicTwin,
  scenario: StrategicScenario,
): UncertaintyReport {
  const knownInputs: string[] = [];
  const estimates: string[] = [];
  const uncertainAssumptions: string[] = [];
  const missingInformation: string[] = [];

  for (const item of twin.items) {
    if (item.effortHours.provenance === 'observed') knownInputs.push(`Effort for ${item.id} observed.`);
    if (item.effortHours.provenance === 'estimated') estimates.push(`Effort for ${item.id} estimated (${item.effortHours.value}h).`);
    if (item.effortHours.provenance === 'assumed') uncertainAssumptions.push(`Effort for ${item.id} assumed.`);
    if (item.effortHours.provenance === 'missing') missingInformation.push(`Effort for ${item.id} missing.`);
  }
  for (const assumption of [...twin.assumptions, ...scenario.requiredAssumptions]) {
    uncertainAssumptions.push(assumption.statement);
  }
  for (const item of twin.items) {
    if (item.effortHours.provenance === 'missing' || item.costUsd.provenance === 'missing') {
      missingInformation.push(`${item.id} has missing quantitative fields.`);
    }
  }

  return {
    knownInputs: [...new Set(knownInputs)].slice(0, 12),
    estimates: [...new Set(estimates)].slice(0, 12),
    uncertainAssumptions: [...new Set(uncertainAssumptions)].slice(0, 12),
    missingInformation: [...new Set(missingInformation)].slice(0, 12),
    modelLimitations: [
      'Deterministic critical-path and capacity model — not a forecast of the future.',
      'Does not invent source data; missing values stay missing.',
      'JEV is not used as a numerical simulation engine.',
      'Monte Carlo is omitted until empirical duration distributions exist.',
      ...twin.limitations,
    ],
  };
}

export function runSensitivity(twin: StrategicTwin): SensitivityResult[] {
  const baseline = scheduleTwin(twin).metrics.makespanHours;
  const results: SensitivityResult[] = [];
  for (const item of twin.items.filter((row) => row.effortHours.provenance !== 'missing').slice(0, 6)) {
    const lowTwin = applyScenarioDeltas(twin, [{
      kind: 'reallocate_effort',
      targetId: item.id,
      amount: Math.max(1, item.effortHours.value * 0.8),
      note: 'Sensitivity −20%.',
    }]);
    const highTwin = applyScenarioDeltas(twin, [{
      kind: 'reallocate_effort',
      targetId: item.id,
      amount: item.effortHours.value * 1.2,
      note: 'Sensitivity +20%.',
    }]);
    const low = scheduleTwin(lowTwin).metrics.makespanHours;
    const high = scheduleTwin(highTwin).metrics.makespanHours;
    const swing = Math.abs(high - low);
    results.push({
      parameter: `effort:${item.id}`,
      lowMakespanHours: low,
      baselineMakespanHours: baseline,
      highMakespanHours: high,
      robust: swing < baseline * 0.1 + 1,
      note: swing < baseline * 0.1 + 1
        ? 'Makespan relatively stable under ±20% effort on this item.'
        : 'Makespan sensitive to this effort estimate — treat conclusions as fragile.',
    });
  }
  return results;
}

export function interpretForAdvisor(
  metrics: SimulationMetrics,
  uncertainty: UncertaintyReport,
  scenario: StrategicScenario,
): string[] {
  const notes = [
    `Question: ${scenario.question}`,
    `Makespan ${metrics.makespanHours}h; critical path ${metrics.criticalPath.join(' → ') || '(none)'}.`,
    `Cost $${metrics.totalCostUsd}; budget remaining $${metrics.budgetRemainingUsd}.`,
  ];
  if (metrics.resourceConflicts.length) {
    notes.push(`Resource conflicts: ${metrics.resourceConflicts.map((row) => `${row.employeeId} +${row.overloadHours}h`).join('; ')}.`);
  }
  if (metrics.unfinishedItemIds.length) {
    notes.push(`Unfinished within horizon: ${metrics.unfinishedItemIds.join(', ')}.`);
  }
  if (uncertainty.uncertainAssumptions.length) {
    notes.push(`Fragile assumptions to challenge: ${uncertainty.uncertainAssumptions.slice(0, 3).join(' | ')}`);
  }
  notes.push('Compare alternatives; do not treat a single favourable run as authority to change live projects.');
  return notes;
}

export function buildRecommendations(
  scenario: StrategicScenario,
  metrics: SimulationMetrics,
): ScenarioRun['recommendations'] {
  const recs: ScenarioRun['recommendations'] = [
    {
      id: 'rec-investigate',
      title: 'Investigate fragile assumptions',
      rationale: 'Confirm estimated efforts and capacity before committing.',
      kind: 'further_investigation',
      requiresApproval: true,
    },
  ];
  if (metrics.resourceConflicts.length) {
    recs.push({
      id: 'rec-capacity',
      title: 'Propose capacity or reassignment',
      rationale: 'Simulation shows overload on one or more employees.',
      kind: 'resource_allocation',
      proposedRequest: `Rebalance assignments to relieve overload on ${metrics.resourceConflicts.map((row) => row.employeeId).join(', ')} while preserving critical path ${metrics.criticalPath.join(' → ')}.`,
      requiresApproval: true,
    });
  }
  if (scenario.deltas.some((delta) => delta.kind === 'acquire_capability' || delta.kind === 'add_capacity')) {
    recs.push({
      id: 'rec-work',
      title: 'Draft Work Specification for the preferred change',
      rationale: 'If the scenario remains favourable after assumption review, use Work Engine preview — do not mutate the twin baseline.',
      kind: 'work_specification',
      proposedRequest: scenario.question,
      requiresApproval: true,
    });
  } else {
    recs.push({
      id: 'rec-plan',
      title: 'Raise a planning proposal if action is desired',
      rationale: 'Approved recommendations become live work only through existing MCC workflows.',
      kind: 'planning_proposal',
      proposedRequest: `From strategic scenario “${scenario.title}”: ${scenario.question}`,
      requiresApproval: true,
    });
  }
  return recs;
}

export function simulateScenario(input: {
  twin: StrategicTwin;
  scenario: StrategicScenario;
  runId: string;
  now: string;
}): ScenarioRun {
  const working = applyScenarioDeltas(input.twin, input.scenario.deltas);
  const { schedule, metrics } = scheduleTwin(working);
  const uncertainty = buildUncertaintyReport(working, input.scenario);
  const sensitivity = runSensitivity(working);
  return {
    schema: STRATEGIC_RUN_SCHEMA,
    schemaVersion: STRATEGIC_SCENARIO_SCHEMA_VERSION,
    id: input.runId,
    twinId: input.twin.id,
    scenarioId: input.scenario.id,
    ranAt: input.now,
    workingTwinFingerprint: twinFingerprint(working),
    schedule,
    metrics,
    uncertainty,
    sensitivity,
    advisorNotes: interpretForAdvisor(metrics, uncertainty, input.scenario),
    recommendations: buildRecommendations(input.scenario, metrics),
    reproducible: true,
  };
}
