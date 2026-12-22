import type { Employee, Position, WorkKind, WorkforceEvent, WorkforceSnapshot, WorkforceTask } from './engine.js';
import { employeeLabel } from './labels.js';
import { requestsComputerUse } from './modelIntelligence/classify.js';
import { requestsDesktopExecutable, testAuthoringSubject } from './testAuthoring.js';
import { classifyWorkKind } from './workEngine/intake.js';

export type RoutingDecision =
  | {
      outcome: 'accepted';
      targetEmployee: Employee;
      workKind: WorkKind;
      routedFromEmployeeId?: undefined;
      routedReason?: undefined;
    }
  | {
      outcome: 'routed';
      targetEmployee: Employee;
      workKind: WorkKind;
      routedFromEmployeeId: string;
      routedReason: string;
      reply: string;
    }
  | {
      outcome: 'blocked_no_engineer';
      blockerEmployee: Employee;
      workKind: 'software';
      routedFromEmployeeId: string;
      routedReason: string;
      reply: string;
    };

export function workKindFromCapabilities(capabilities: readonly string[] = []): WorkKind {
  if (capabilities.includes('code') || capabilities.includes('tests')) return 'software';
  if (capabilities.includes('writing')) return 'writing';
  if (capabilities.includes('research')) return 'research';
  if (capabilities.includes('marketing')) return 'marketing';
  if (capabilities.includes('operations')) return 'operations';
  return 'general';
}

/** Non-software seats that Dispatch should run through the provider tool-loop. */
export const TOOL_LOOP_CAPABILITIES = ['marketing', 'knowledge', 'research', 'writing'] as const;

const COMPUTER_USE_TEMPLATE = 'computer_use_operator';

const TOOL_LOOP_WORK_KINDS: ReadonlySet<WorkKind> = new Set([
  'marketing',
  'research',
  'writing',
  'creative',
  'operations',
]);

/**
 * True when Dispatch should default to `executeDispatch` (tool-loop) for this assignee.
 * Standing authority such as `delegate_task` must not suppress this — Marketing Manager (Marq)
 * holds both marketing capability and delegate_task.
 * Software-engineer seats stay on the engineer path.
 */
export function assigneeDefaultsToToolLoop(input: {
  allowedCapabilities?: readonly string[];
  workKind?: WorkKind | string;
}): boolean {
  const caps = input.allowedCapabilities ?? [];
  const kind = input.workKind;
  // GUI passes stay on the tool loop so JEV can pick the model and Computer Use can run.
  // This wins over a "software" classification from words like "test" or "screen".
  if (caps.includes('computer_use')) return true;
  if (kind === 'software') return false;
  if (caps.includes('code') || caps.includes('tests')) return false;
  if (TOOL_LOOP_CAPABILITIES.some((cap) => caps.includes(cap))) return true;
  if (typeof kind === 'string' && TOOL_LOOP_WORK_KINDS.has(kind as WorkKind)) return true;
  return false;
}

export type DispatchExecutionPath =
  | 'tool_loop'
  | 'executive_copilot'
  | 'software_engineer'
  | 'blocked_provider_pin'
  | 'legacy_command';

/**
 * Single decision for workforce `dispatch()`: which execution adapter to start.
 * Missing `toolLoop` defaults to tool-loop for marketing / knowledge / research / writing seats
 * so Phone and Desktop both work without every caller remembering the flag.
 * CoS/CTO Copilot planning and the Softeng engineer queue stay separate.
 */
export function resolveDispatchExecutionPath(input: {
  toolLoopFlag?: boolean;
  allowedCapabilities?: readonly string[];
  workKind?: WorkKind | string;
  isExecutiveOfficer: boolean;
  preferredProviderId?: string;
  copilotAvailable: boolean;
  softwareEngineerPathEligible: boolean;
}): DispatchExecutionPath {
  const providerPin = input.preferredProviderId?.trim().toLowerCase();
  const explicitNonCopilotPin = Boolean(providerPin && providerPin !== 'copilot');
  if (input.isExecutiveOfficer && explicitNonCopilotPin) return 'blocked_provider_pin';
  // Executive officers (Chief of Staff / CTO) run through GitHub Copilot CLI planning whenever available,
  // even if their capabilities include `knowledge` or `operations` (e.g. Cosner).
  if (input.isExecutiveOfficer && input.copilotAvailable) {
    return 'executive_copilot';
  }
  const defaultsToolLoop = assigneeDefaultsToToolLoop({
    allowedCapabilities: input.allowedCapabilities,
    workKind: input.workKind,
  });
  const wantToolLoop = input.toolLoopFlag === true || defaultsToolLoop;
  if (wantToolLoop) {
    return 'tool_loop';
  }
  if (input.softwareEngineerPathEligible && explicitNonCopilotPin) return 'blocked_provider_pin';
  if (input.softwareEngineerPathEligible && input.copilotAvailable) return 'software_engineer';
  return 'legacy_command';
}

/**
 * Derive workKind from the request text first, falling back to the assignee's
 * capabilities only when the request itself carries no strong work-kind signal.
 */
export function deriveWorkKindFromRequest(
  requestText: string,
  fallbackCapabilities: readonly string[] = [],
  explicitWorkKind?: WorkKind,
): WorkKind {
  const assigneeKind = workKindFromCapabilities(fallbackCapabilities);
  const classified = classifyWorkKind(requestText, assigneeKind);
  if (classified === 'software') return 'software';
  if (explicitWorkKind && explicitWorkKind !== 'general') return explicitWorkKind;
  if (classified !== 'general') return classified;
  return assigneeKind;
}

function positionOf(employee: Employee, positions: readonly Position[]): Position | undefined {
  return positions.find((item) => item.id === employee.positionId);
}

function isDelegatorOnly(employee: Employee): boolean {
  return Boolean(employee.standingAuthority?.includes('delegate_task'));
}

function isQaSeat(employee: Employee, position?: Position): boolean {
  if (position?.templateKey === 'qa_engineer') return true;
  return /\b(qa|quality assurance)\b/i.test(`${employee.title} ${position?.title ?? ''}`);
}

/**
 * True only when the employee is an active, non-human, non-delegator-only engineer
 * who actually holds code/test execution capability.
 */
export function canHandleSoftwareWork(
  employee: Employee | undefined,
  positions: readonly Position[] = [],
): boolean {
  if (!employee || employee.status !== 'active' || employee.actorKind === 'human') return false;
  if (isDelegatorOnly(employee)) return false;
  const pos = positionOf(employee, positions);
  if (pos?.templateKey === 'scripted_tester' || pos?.templateKey === 'computer_use_operator') return false;
  if (pos?.templateKey === 'software_engineer') return true;
  const caps = employee.allowedCapabilities ?? [];
  if (caps.includes('code') && !isQaSeat(employee, pos)) return true;
  if (caps.includes('tests') && !isQaSeat(employee, pos) && !/scripted tester/i.test(`${employee.title} ${pos?.title ?? ''}`)) return true;
  return /software engineer/i.test(employee.title) || /software engineer/i.test(pos?.title ?? '');
}

/**
 * Find the active Software Engineer who should receive routed software/UI work.
 * Prefers templateKey `software_engineer`, then title match, then `code` capability,
 * and avoids routing implementation work to QA-only seats when an engineer exists.
 */
export function findActiveSoftwareEngineer(
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'positions'>,
): Employee | undefined {
  const candidates = snapshot.employees.filter((employee) => canHandleSoftwareWork(employee, snapshot.positions));
  if (!candidates.length) return undefined;
  const byTemplate = candidates.find((emp) => positionOf(emp, snapshot.positions)?.templateKey === 'software_engineer');
  if (byTemplate) return byTemplate;
  const byTitle = candidates.find((emp) => /software engineer/i.test(emp.title));
  if (byTitle) return byTitle;
  const nonQaCode = candidates.find((emp) => !isQaSeat(emp, positionOf(emp, snapshot.positions)) && (emp.allowedCapabilities ?? []).includes('code'));
  if (nonQaCode) return nonQaCode;
  return candidates[0];
}

/** Active Computer Use operator. GUI passes go here even when the wording also looks like software work. */
export function findActiveComputerUseOperator(
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'positions'>,
): Employee | undefined {
  const active = snapshot.employees.filter((employee) => employee.status === 'active' && employee.actorKind !== 'human');
  return active.find((employee) => positionOf(employee, snapshot.positions)?.templateKey === COMPUTER_USE_TEMPLATE)
    ?? active.find((employee) => (employee.allowedCapabilities ?? []).includes('computer_use'));
}

export function findActiveScriptedTester(
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'positions'>,
): Employee | undefined {
  const active = snapshot.employees.filter((employee) => employee.status === 'active' && employee.actorKind !== 'human');
  return active.find((employee) => positionOf(employee, snapshot.positions)?.templateKey === 'scripted_tester')
    ?? active.find((employee) => /scripted tester/i.test(employee.title));
}

/** Scripted Tester for algorithmic cases; Computer Use Operator for GUI / .exe cases. */
export function findActiveTestDeskAuthor(
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'positions'>,
  requestText: string,
): Employee | undefined {
  const operator = findActiveComputerUseOperator(snapshot);
  const tester = findActiveScriptedTester(snapshot);
  if (requestsComputerUse(requestText) || requestsDesktopExecutable(requestText)) {
    return operator ?? tester;
  }
  return tester ?? operator;
}

export function findActiveChiefOfStaff(
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'positions'>,
): Employee | undefined {
  const active = snapshot.employees.filter((item) => item.status === 'active');
  return active.find((emp) => positionOf(emp, snapshot.positions)?.templateKey === 'chief_of_staff')
    ?? active.find((emp) => /chief of staff/i.test(emp.title))
    ?? active.find((emp) => emp.standingAuthority?.includes('manage_organization'));
}

function labelFor(employee: Employee, positions: readonly Position[]): string {
  return employeeLabel(employee, positionOf(employee, positions)?.title);
}

/**
 * Single source of truth for routing an owner instruction or assignment request.
 * Never lets a non-capable employee hold a `software` assignment.
 */
export function resolveAssignmentRouting(input: {
  snapshot: Pick<WorkforceSnapshot, 'employees' | 'positions'>;
  requestedEmployee: Employee;
  requestText: string;
  explicitWorkKind?: WorkKind;
}): RoutingDecision {
  const { snapshot, requestedEmployee, requestText, explicitWorkKind } = input;
  const title = requestText.split(/\r?\n/, 1)[0]?.trim() ?? '';
  const caseRequest = testAuthoringSubject(title);
  const capabilityChange = !caseRequest
    && /^(?:(?:please|can you|could you)\s+)*(?:implement|build|develop|add|extend|fix|repair|enable|integrate|upgrade)\b[^\r\n]*\b(?:framework|capabilit(?:y|ies)|modality|connector|driver|recorder|runner|computer use|desktop automation|uia)\b/i.test(title);
  if (!capabilityChange && (requestsComputerUse(requestText) || caseRequest)) {
    const desk = findActiveTestDeskAuthor(snapshot, requestText);
    if (desk) {
      if (desk.id === requestedEmployee.id) {
        return { outcome: 'accepted', targetEmployee: requestedEmployee, workKind: 'general' };
      }
      const deskLabel = labelFor(desk, snapshot.positions);
      const reason = caseRequest
        ? 'the Test Desk authors and runs tests. Engineering only changes software when Test Desk cannot perform this test.'
        : 'this is a Computer Use pass. JEV chooses the model, and the session still waits for your approval.';
      return {
        outcome: 'routed',
        targetEmployee: desk,
        workKind: 'general',
        routedFromEmployeeId: requestedEmployee.id,
        routedReason: reason,
        reply: `Routed to ${deskLabel} because ${reason}`,
      };
    }
    if (caseRequest) {
      const reason = 'Test Desk has no active Scripted Tester or Computer Use Operator. Engineering is not used until Test Desk exists and cannot perform the test.';
      return {
        outcome: 'blocked_no_engineer',
        blockerEmployee: requestedEmployee,
        workKind: 'software',
        routedFromEmployeeId: requestedEmployee.id,
        routedReason: reason,
        reply: reason,
      };
    }
  }
  const workKind = capabilityChange ? 'software' : deriveWorkKindFromRequest(
    requestText,
    requestedEmployee.allowedCapabilities ?? [],
    explicitWorkKind,
  );

  if (workKind !== 'software' || canHandleSoftwareWork(requestedEmployee, snapshot.positions)) {
    return {
      outcome: 'accepted',
      targetEmployee: requestedEmployee,
      workKind,
    };
  }

  const requestedLabel = labelFor(requestedEmployee, snapshot.positions);
  const engineer = findActiveSoftwareEngineer(snapshot);
  if (engineer) {
    const engineerLabel = labelFor(engineer, snapshot.positions);
    const reason = `this request is software/UI work and ${requestedLabel} does not have software engineering capability.`;
    return {
      outcome: 'routed',
      targetEmployee: engineer,
      workKind: 'software',
      routedFromEmployeeId: requestedEmployee.id,
      routedReason: reason,
      reply: `Routed to ${engineerLabel} because ${reason}`,
    };
  }

  const cos = findActiveChiefOfStaff(snapshot);
  const blockerEmployee = cos ?? requestedEmployee;
  const blockerLabel = cos ? labelFor(cos, snapshot.positions) : 'Chief of Staff';
  const reason = `this request is software/UI work, ${requestedLabel} cannot hold software assignments, and no active Software Engineer is available.`;
  return {
    outcome: 'blocked_no_engineer',
    blockerEmployee,
    workKind: 'software',
    routedFromEmployeeId: requestedEmployee.id,
    routedReason: reason,
    reply: `Routed to ${blockerLabel} as a blocker because ${reason}`,
  };
}

export type AntiLossViolation = {
  eventId: string;
  title: string;
  reason: string;
};

/**
 * Anti-loss invariant: every owner `instruction` event must link to a task
 * (`assignmentTaskId` referencing a task) OR to a logged `decision` event
 * (via `correlationId === instruction.id` or `detail.decisionEventId`).
 */
export function verifyInstructionAntiLoss(
  events: readonly WorkforceEvent[],
  tasks: readonly WorkforceTask[],
): { ok: boolean; violations: AntiLossViolation[] } {
  const taskIds = new Set(tasks.map((task) => task.id));
  const decisionByCorrelation = new Set(
    events
      .filter((item) => item.category === 'decision' && item.correlationId)
      .map((item) => item.correlationId!),
  );
  const decisionIds = new Set(
    events.filter((item) => item.category === 'decision').map((item) => item.id),
  );

  const violations: AntiLossViolation[] = [];
  for (const item of events) {
    if (item.category !== 'instruction') continue;
    if (item.assignmentTaskId && taskIds.has(item.assignmentTaskId)) continue;
    if (decisionByCorrelation.has(item.id)) continue;
    if (item.detail) {
      try {
        const parsed = JSON.parse(item.detail) as { decisionEventId?: string };
        if (parsed.decisionEventId && decisionIds.has(parsed.decisionEventId)) continue;
      } catch {
        // Non-JSON detail does not link to a decision.
      }
    }
    violations.push({
      eventId: item.id,
      title: item.title,
      reason: 'Owner instruction event is linked to neither a task nor a logged decision.',
    });
  }
  return { ok: violations.length === 0, violations };
}
