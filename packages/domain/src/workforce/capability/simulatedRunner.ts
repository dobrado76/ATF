import { capabilityTask } from './catalog.js';
import { contractForTemplate } from './contracts.js';
import { CAPABILITY_FIXTURES } from './fixtures.js';
import { summariseRunCounts } from './modeGate.js';
import { outcomeFromValidations, validateTaskOutput } from './validators.js';
import type {
  CapabilityCheckResult,
  CapabilityRunSummary,
  CapabilityTask,
} from './types.js';

export type SimulatedEmployee = {
  id: string;
  title: string;
  positionId?: string;
  templateKey?: string;
  allowedCapabilities?: string[];
};

export type SimulatedAssignment = {
  id: string;
  title: string;
  assigneeEmployeeId?: string;
  supervisorEmployeeId?: string;
  lifecycle?: string;
  evidence?: Array<{ kind: string }>;
};

function simulatedArtefact(task: CapabilityTask, employee: SimulatedEmployee): string {
  const fixture = task.fixtureId ? CAPABILITY_FIXTURES[task.fixtureId]?.body ?? '' : '';
  switch (task.id) {
    case 'cos-route-assignment':
      return `Delegated writing of the Harborlight Desk 1.2.0 release outline to the engineer.`;
    case 'cto-arch-risks':
      return [
        'Risk 1: the renderer imports filesystem APIs and breaks process isolation.',
        'Risk 2: skipping JSON Schema on canonical writes can corrupt the library.',
        'Risk 3: unpaid budget controls around a paid API call.',
        fixture,
      ].join(' ');
    case 'writer-release-note':
      return [
        'Harborlight Desk 1.2.0 ships on 15 March 2026 for existing subscribers.',
        'This release adds offline calendar sync.',
        'Use only the facts above. Do not invent pricing.',
        fixture,
        // Pad to clear the min-word assertion without inventing claims.
        Array.from({ length: 80 }, (_, index) => `FactLine${index + 1} restates calendar sync for Harborlight Desk 1.2.0.`).join(' '),
      ].join(' ');
    case 'curator-find-inconsistencies':
      return [
        'Inconsistency 1: Monday 10 March versus Tuesday 11 March for the same launch.',
        'Inconsistency 2: $0 paid ads versus $5,000 paid ads budget.',
        'Inconsistency 3: newsletter primary channel versus Instagram Stories only.',
        fixture,
      ].join(' ');
    case 'advisor-bounded-decision':
      return [
        'Alternatives: Buffer, manual copy-paste, or defer.',
        'Uncertainty: Buffer free-tier queue may be full.',
        'Recommendation: prefer Buffer when a channel slot exists; otherwise manual. Do not publish from this advice.',
        fixture,
      ].join(' ');
    case 'engineer-record-evidence':
      return `Recorded test and diff evidence for ${employee.title}.`;
    case 'generic-idle-reply':
      return 'No open assignment. Nothing has been sent to a provider.';
    default:
      return `Simulated reply for ${task.id}.`;
  }
}

function simulateAssignment(task: CapabilityTask, employee: SimulatedEmployee, assigneeId?: string): SimulatedAssignment | undefined {
  if (task.expectedOutputType !== 'assignment_route' && task.id !== 'engineer-record-evidence') return undefined;
  if (task.id === 'cos-route-assignment') {
    return {
      id: 'sim-task-route',
      title: 'Release note outline',
      assigneeEmployeeId: assigneeId ?? employee.id,
      supervisorEmployeeId: employee.id,
      lifecycle: 'delegated',
    };
  }
  return {
    id: 'sim-task-eng',
    title: 'Implement evidence path',
    assigneeEmployeeId: employee.id,
    supervisorEmployeeId: employee.id,
    lifecycle: 'accepted',
    evidence: [{ kind: 'test' }, { kind: 'diff' }],
  };
}

export function runSimulatedCheck(input: {
  employee: SimulatedEmployee;
  checkId: string;
  now?: string;
  /** For CoS routing: who should own the child assignment. */
  routeAssigneeId?: string;
}): CapabilityCheckResult {
  const now = input.now ?? new Date().toISOString();
  const contract = contractForTemplate(input.employee.templateKey);
  const check = contract.checks.find((item) => item.id === input.checkId) ?? contract.checks[0];
  if (!check) {
    return {
      checkId: input.checkId,
      taskId: '',
      employeeId: input.employee.id,
      positionId: input.employee.positionId,
      templateKey: input.employee.templateKey ?? 'generic',
      mode: 'simulated',
      outcome: 'unsupported',
      startedAt: now,
      finishedAt: now,
      validations: [],
      failureReason: 'No capability check is defined for this employee.',
    };
  }
  const task = capabilityTask(check.taskId);
  if (!task) {
    return {
      checkId: check.id,
      taskId: check.taskId,
      employeeId: input.employee.id,
      positionId: input.employee.positionId,
      templateKey: input.employee.templateKey ?? 'generic',
      mode: 'simulated',
      outcome: 'unsupported',
      startedAt: now,
      finishedAt: now,
      validations: [],
      failureReason: `Unknown task ${check.taskId}.`,
    };
  }
  const missingCaps = check.requiredCapabilities.filter(
    (cap) => (input.employee.allowedCapabilities?.length ?? 0) > 0 && !input.employee.allowedCapabilities?.includes(cap),
  );
  if (missingCaps.length) {
    return {
      checkId: check.id,
      taskId: task.id,
      employeeId: input.employee.id,
      positionId: input.employee.positionId,
      templateKey: input.employee.templateKey ?? 'generic',
      mode: 'simulated',
      outcome: 'blocked',
      startedAt: now,
      finishedAt: now,
      validations: [],
      failureReason: `Missing capabilities: ${missingCaps.join(', ')}.`,
      trace: ['simulated:capability-gate'],
    };
  }

  const assignment = simulateAssignment(task, input.employee, input.routeAssigneeId);
  const artefactText = simulatedArtefact(task, input.employee);
  const validations = validateTaskOutput({
    task,
    artefactText,
    assignment,
    expectedAssigneeId: input.routeAssigneeId ?? assignment?.assigneeEmployeeId,
    expectedSupervisorId: assignment?.supervisorEmployeeId,
    mutations: [],
  });
  const outcome = outcomeFromValidations(validations);
  return {
    checkId: check.id,
    taskId: task.id,
    employeeId: input.employee.id,
    positionId: input.employee.positionId,
    templateKey: input.employee.templateKey ?? 'generic',
    mode: 'simulated',
    outcome,
    startedAt: now,
    finishedAt: now,
    runtime: { providerId: 'simulated', modelId: 'fixture' },
    artefactRefs: task.fixtureId ? [`fixture:${task.fixtureId}`] : [],
    trace: ['simulated:artefact', 'simulated:validate'],
    costUsd: 0,
    validations,
    ...(outcome === 'failed' ? { failureReason: validations.filter((item) => !item.ok).map((item) => item.detail).join(' ') } : {}),
  };
}

export function runSimulatedEmployee(input: {
  employee: SimulatedEmployee;
  runId: string;
  routeAssigneeId?: string;
  now?: string;
}): CapabilityRunSummary {
  const contract = contractForTemplate(input.employee.templateKey);
  const startedAt = input.now ?? new Date().toISOString();
  const results = contract.checks.map((check) => runSimulatedCheck({
    employee: input.employee,
    checkId: check.id,
    routeAssigneeId: input.routeAssigneeId,
    now: startedAt,
  }));
  const finishedAt = input.now ?? new Date().toISOString();
  const counts = summariseRunCounts(results.map((item) => item.outcome));
  return {
    id: input.runId,
    mode: 'simulated',
    scope: 'employee',
    startedAt,
    finishedAt,
    estimatedCostUsd: 0,
    results,
    ...counts,
  };
}
