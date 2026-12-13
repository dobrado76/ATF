import { assignmentQueueBand } from './assignmentQueueBands.js';
import { employeeLabel } from './labels.js';
import type { AgentIntent } from './intents.js';
import type { CapabilityGap } from './improvement.js';
import { POSITION_TEMPLATES, type PositionTemplate } from './templates.js';

export type ActorKind = 'human' | 'virtual' | 'service';
export type EmployeeStatus = 'active' | 'paused' | 'disabled';
export type ProposalState =
  | 'draft'
  | 'awaiting_approval'
  | 'approved'
  | 'rejected'
  | 'revision_requested'
  | 'applied'
  | 'failed';
export type AssignmentLifecycle =
  | 'proposed'
  | 'accepted'
  | 'planned'
  | 'delegated'
  | 'executing'
  | 'awaiting_review'
  | 'revision_required'
  | 'failed'
  | 'completed'
  | 'paused'
  | 'blocked'
  | 'awaiting_credentials'
  | 'awaiting_approval'
  | 'canceled'
  | 'indeterminate';
export type Presence =
  | 'idle'
  | 'planning'
  | 'working'
  | 'queued'
  | 'waiting_for_dependency'
  | 'awaiting_your_approval'
  | 'awaiting_approval'
  | 'reviewing'
  | 'blocked'
  | 'stalled'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'unreachable'
  | 'unknown';
export type BillingKind = 'subscription' | 'metered' | 'local' | 'unknown';
export type WorkKind = 'software' | 'research' | 'writing' | 'marketing' | 'operations' | 'creative' | 'general';

export type OrgUnit = {
  id: string;
  title: string;
  organizationId: string;
  parentUnitId?: string;
  status: 'active' | 'inactive';
  /** Sibling order. When omitted for every sibling, titles sort A–Z. */
  sortOrder?: number;
};
export type Position = {
  id: string;
  title: string;
  organizationId: string;
  unitId: string;
  status: 'active' | 'inactive';
  responsibilities?: string[];
  requiredCapabilities?: string[];
  templateKey?: string;
};
export type Employee = {
  id: string;
  /** Personalized role. Empty means the attached position's title. */
  title: string;
  /** Display name shown for the person. */
  name?: string;
  organizationId: string;
  positionId: string;
  unitId: string;
  reportsToEmployeeId?: string;
  actorKind: ActorKind;
  status: EmployeeStatus;
  preferredProviderId?: string;
  preferredModelId?: string;
  /**
   * `fixed` (default) uses preferredModelId / Cursor auto.
   * `router` resolves a model per dispatch via Model Intelligence.
   */
  modelSelection?: 'fixed' | 'router';
  fallbackProviderId?: string;
  instructionsDocumentId?: string;
  allowedProjectIds?: string[];
  allowedBlogIds?: string[];
  allowedCapabilities?: string[];
  standingAuthority?: string[];
  knowledgeScope?: {
    organization?: boolean;
    projectIds?: string[];
    restricted?: boolean;
  };
  budgetPolicyId?: string;
  concurrencyLimit?: number;
  maxDelegationDepth?: number;
  operationalBoundaries?: string[];
  executionPolicyId?: string;
};
export type TeamMember = {
  employeeId: string;
  responsibility: 'author' | 'implementer' | 'reviewer' | 'approver' | 'coordinator' | 'other';
};
export type AssignmentTeam = {
  id: string;
  title: string;
  organizationId: string;
  objectiveTaskId: string;
  members: TeamMember[];
};
export type ProposalOp = {
  op:
    | 'create_unit'
    | 'create_position'
    | 'hire'
    | 'deactivate'
    | 'reparent'
    | 'set_permissions'
    | 'set_provider'
    | 'set_instructions'
    | 'increase_budget'
    | 'assign_recurring'
    | 'create_skill'
    | 'revise_skill'
    | 'retire_skill'
    | 'assign_skill'
    | 'unassign_skill'
    | 'edit_wiki_schema';
  name?: string;
  title?: string;
  unitId?: string;
  parentUnitId?: string;
  positionId?: string;
  employeeId?: string;
  reportsToEmployeeId?: string;
  actorKind?: string;
  providerId?: string;
  modelId?: string;
  instructionsDocumentId?: string;
  permissions?: string[];
  responsibilities?: string[];
  requiredCapabilities?: string[];
  amount?: number;
  templateKey?: string;
  skillId?: string;
  version?: string;
  skillMarkdown?: string;
  target?: 'employee' | 'position' | 'org_unit';
  targetId?: string;
  knowledgeScope?: Employee['knowledgeScope'];
  fallbackProviderId?: string;
  allowedProjectIds?: string[];
  allowedBlogIds?: string[];
  budgetPolicyId?: string;
  concurrencyLimit?: number;
  maxDelegationDepth?: number;
  operationalBoundaries?: string[];
  scope?: BudgetPolicy['scope'];
  scopeId?: string;
  policyId?: string;
  perAssignmentLimit?: number;
  perExecutionLimit?: number;
  allowPaidFallback?: boolean;
  allowedHighImpact?: string[];
};
export type WorkforceProposal = {
  id: string;
  title: string;
  organizationId: string;
  state: ProposalState;
  proposerEmployeeId?: string;
  rationale?: string;
  benefit?: string;
  risks?: string;
  costEstimate?: number;
  approvingAuthority?: string;
  operations: ProposalOp[];
  failure?: string;
  appliedSummary?: string;
};
export type PlanStage = {
  id: string;
  title: string;
  state: 'planned' | 'in_progress' | 'verified_completed' | 'blocked' | 'superseded';
  dependsOnStageIds?: string[];
};
export type WorkforcePlan = {
  id: string;
  title: string;
  organizationId: string;
  assignmentTaskId: string;
  revisionReason?: string;
  estimateNote?: string;
  nextMilestone?: string;
  stages: PlanStage[];
};
export type EvidenceItem = { kind: string; ref: string; note?: string; independent?: boolean };
export type TaskAssignment = {
  lifecycle?: AssignmentLifecycle;
  workKind?: WorkKind;
  requesterEmployeeId?: string;
  assigneeEmployeeId?: string;
  supervisorEmployeeId?: string;
  acceptanceCriteria?: string;
  instructionRevision?: string;
  budgetReserved?: number;
  objectiveHash?: string;
  cancelRequested?: boolean;
  cancelConfirmed?: boolean;
  inputRefs?: string[];
  outputRefs?: string[];
  evidence?: EvidenceItem[];
  capabilityId?: string;
  capabilityGapId?: string;
  implementationTaskId?: string;
  blockedReason?: string;
  acceptedAt?: string;
  routedFromEmployeeId?: string;
  routedReason?: string;
  resumePolicy?: 'after_verification';
  workSpecId?: string;
  workStepId?: string;
  /** FIFO order within an assignee’s status band (append to Active; drag reorder within band). */
  queueOrder?: number;
};
export type ChatAttachmentRef = {
  id: string;
  name?: string;
  kind?: string;
  mimeType?: string;
  byteSize?: number;
  stagedPath?: string;
  libraryRelativePath?: string;
};
export type OriginatingPromptSnapshot = {
  text: string;
  sentAt: string;
  employeeId?: string;
  attachments?: ChatAttachmentRef[];
};
export type WorkforceTask = {
  id: string;
  title: string;
  status: string;
  priority?: string;
  parentTaskId?: string;
  dependsOn?: string[];
  projectId?: string;
  assignment?: TaskAssignment;
  originatingPrompt?: OriginatingPromptSnapshot;
};
export type ExecutionUsage = {
  tokens?: number;
  reportedCost?: number;
  estimatedCost?: number;
  billingKind?: BillingKind;
  localMs?: number;
  costPrecision?: 'reported' | 'estimated' | 'unknown';
};
export type WorkforceExecution = {
  id: string;
  title: string;
  organizationId: string;
  assignmentTaskId: string;
  employeeId: string;
  providerId: string;
  modelId?: string;
  sessionId?: string;
  resumeRef?: string;
  processState: Presence | 'indeterminate';
  instructionRevision?: string;
  cancelRequested?: boolean;
  cancelConfirmed?: boolean;
  duplicateGuard?: string;
  missingTelemetry?: string[];
  liveVerified?: boolean;
  usage?: ExecutionUsage;
  evidenceRefs?: string[];
};
export type WorkforceEvent = {
  id: string;
  title: string;
  organizationId: string;
  at: string;
  category: string;
  description?: string;
  actorEmployeeId?: string;
  assignmentTaskId?: string;
  executionId?: string;
  correlationId?: string;
  severity?: 'info' | 'attention' | 'exception';
  confidentiality?: 'business' | 'technical';
  artifactRefs?: string[];
  evidenceRefs?: string[];
  projectId?: string;
  unitId?: string;
  /** JSON workbench payload. Absent when the provider did not supply one. */
  detail?: string;
};
export type BudgetPolicy = {
  id: string;
  title: string;
  organizationId: string;
  scope: 'organization' | 'unit' | 'employee' | 'assignment';
  scopeId: string;
  monthlyLimit?: number;
  perAssignmentLimit?: number;
  perExecutionLimit?: number;
  spent?: number;
  reserved?: number;
  allowPaidFallback?: boolean;
  allowedHighImpact?: string[];
};
export type WorkforceSnapshot = {
  units: OrgUnit[];
  positions: Position[];
  employees: Employee[];
  teams: AssignmentTeam[];
  proposals: WorkforceProposal[];
  plans: WorkforcePlan[];
  executions: WorkforceExecution[];
  events: WorkforceEvent[];
  policies: BudgetPolicy[];
  tasks: WorkforceTask[];
  gaps: CapabilityGap[];
  intents: AgentIntent[];
};
export type ProviderRoute = {
  id: string;
  capabilities: string[];
  billing: BillingKind;
  available: boolean;
};

export const HIGH_IMPACT = new Set([
  'hire',
  'deactivate',
  'remove_employee',
  'reparent',
  'set_permissions',
  'set_provider',
  'set_instructions',
  'increase_budget',
  'paid_fallback',
  'external_publish',
  'external_send',
  'destructive_change',
  'edit_wiki_schema',
  'manage_organization',
  'create_unit',
  'create_position',
]);

const BOARD: Record<AssignmentLifecycle, string> = {
  proposed: 'inbox',
  accepted: 'backlog',
  planned: 'planned',
  delegated: 'planned',
  executing: 'in_progress',
  awaiting_review: 'founder_review',
  revision_required: 'in_progress',
  failed: 'blocked',
  completed: 'completed',
  paused: 'blocked',
  blocked: 'blocked',
  awaiting_credentials: 'blocked',
  awaiting_approval: 'founder_review',
  canceled: 'cancelled',
  indeterminate: 'blocked',
};

export function emptySnapshot(): WorkforceSnapshot {
  return {
    units: [],
    positions: [],
    employees: [],
    teams: [],
    proposals: [],
    plans: [],
    executions: [],
    events: [],
    policies: [],
    tasks: [],
    gaps: [],
    intents: [],
  };
}

export function deriveBoardStatus(lifecycle: AssignmentLifecycle): string {
  return BOARD[lifecycle];
}

export function workforceBackgroundTick(): { providerCalls: number } {
  return { providerCalls: 0 };
}

export function unitCycle(units: readonly OrgUnit[], unitId: string, parentUnitId: string | undefined): boolean {
  if (!parentUnitId) return false;
  const seen = new Set<string>();
  let current: string | undefined = parentUnitId;
  while (current) {
    if (current === unitId || seen.has(current)) return true;
    seen.add(current);
    current = units.find((unit) => unit.id === current)?.parentUnitId;
  }
  return false;
}

/** Siblings without sortOrder sort by title. Any explicit sortOrder wins first. */
export function compareOrgUnits(a: OrgUnit, b: OrgUnit): number {
  const aOrder = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
  const bOrder = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
  if (aOrder !== bOrder) return aOrder - bOrder;
  return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
}

export function siblingsOfUnit(units: readonly OrgUnit[], unitId: string): OrgUnit[] {
  const unit = units.find((item) => item.id === unitId);
  if (!unit) return [];
  const parent = unit.parentUnitId ?? '';
  return units
    .filter((item) => (item.parentUnitId ?? '') === parent && item.status !== 'inactive')
    .slice()
    .sort(compareOrgUnits);
}

/**
 * Move a department among its siblings. First custom move assigns dense sortOrder values
 * from the current (usually alphabetical) order, then swaps with the neighbour.
 */
export function reorderOrgUnit(
  units: readonly OrgUnit[],
  unitId: string,
  direction: 'earlier' | 'later',
): { ok: true; units: OrgUnit[] } | { ok: false; message: string } {
  const siblings = siblingsOfUnit(units, unitId);
  const index = siblings.findIndex((item) => item.id === unitId);
  if (index < 0) return { ok: false, message: 'Department not found.' };
  const swapWith = direction === 'earlier' ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= siblings.length) {
    return { ok: true, units: [...units] };
  }
  const ordered = siblings.slice();
  const [moved] = ordered.splice(index, 1);
  if (!moved) return { ok: true, units: [...units] };
  ordered.splice(swapWith, 0, moved);
  const ranks = new Map(ordered.map((item, order) => [item.id, order]));
  return {
    ok: true,
    units: units.map((unit) => {
      const rank = ranks.get(unit.id);
      return rank === undefined ? unit : { ...unit, sortOrder: rank };
    }),
  };
}

/** Clear custom sibling order so titles sort A–Z again. */
export function sortOrgUnitSiblingsByTitle(
  units: readonly OrgUnit[],
  unitId: string,
): { ok: true; units: OrgUnit[] } | { ok: false; message: string } {
  const unit = units.find((item) => item.id === unitId);
  if (!unit) return { ok: false, message: 'Department not found.' };
  const parent = unit.parentUnitId ?? '';
  const siblingIds = new Set(
    units
      .filter((item) => (item.parentUnitId ?? '') === parent && item.status !== 'inactive')
      .map((item) => item.id),
  );
  return {
    ok: true,
    // null clears the field on library merge (see libraryService coerceEntityRecord).
    units: units.map((item) => {
      if (!siblingIds.has(item.id)) return item;
      return { ...item, sortOrder: null as unknown as undefined };
    }),
  };
}

export function reportCycle(
  employees: readonly Employee[],
  employeeId: string,
  reportsToEmployeeId: string | undefined,
): boolean {
  if (!reportsToEmployeeId) return false;
  if (reportsToEmployeeId === employeeId) return true;
  const seen = new Set<string>();
  let current: string | undefined = reportsToEmployeeId;
  while (current) {
    if (current === employeeId || seen.has(current)) return true;
    seen.add(current);
    current = employees.find((employee) => employee.id === current)?.reportsToEmployeeId;
  }
  return false;
}

export function dependencyCycle(tasks: readonly WorkforceTask[], taskId: string, dependsOn: readonly string[]): boolean {
  const edges = new Map(tasks.map((task) => [task.id, task.dependsOn ?? []]));
  edges.set(taskId, [...dependsOn]);
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const walk = (id: string): boolean => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const next of edges.get(id) ?? []) {
      if (walk(next)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };
  return walk(taskId);
}

export function reportsUpTo(employees: readonly Employee[], employeeId: string, supervisorId: string): boolean {
  const seen = new Set<string>();
  let current = employees.find((employee) => employee.id === employeeId)?.reportsToEmployeeId;
  while (current) {
    if (current === supervisorId) return true;
    if (seen.has(current)) return false;
    seen.add(current);
    current = employees.find((employee) => employee.id === current)?.reportsToEmployeeId;
  }
  return false;
}

export function isApprovingHuman(employee: Employee): boolean {
  return employee.actorKind === 'human' && !employee.reportsToEmployeeId && employee.status === 'active';
}

/** Chart edits covered by standing authority `manage_organization`. */
const MANAGE_ORGANIZATION_ACTIONS = new Set([
  'manage_organization',
  'create_unit',
  'create_position',
  'hire',
  'deactivate',
  'remove_employee',
  'reparent',
  'set_permissions',
]);

export function authorize(input: {
  actor: Employee;
  action: string;
  policies?: readonly BudgetPolicy[];
}): { ok: true } | { ok: false; message: string } {
  if (input.actor.status === 'disabled') {
    return { ok: false, message: 'Disabled employees cannot act.' };
  }
  if (isApprovingHuman(input.actor)) return { ok: true };
  if (input.actor.standingAuthority?.includes(input.action)) return { ok: true };
  if (
    input.actor.standingAuthority?.includes('manage_organization')
    && MANAGE_ORGANIZATION_ACTIONS.has(input.action)
  ) {
    return { ok: true };
  }
  const policy = (input.policies ?? []).find((item) => item.id === input.actor.budgetPolicyId);
  if (policy?.allowedHighImpact?.includes(input.action)) return { ok: true };
  if (HIGH_IMPACT.has(input.action)) {
    return { ok: false, message: `Action requires approval: ${input.action}` };
  }
  return { ok: false, message: `No standing authority for ${input.action}` };
}

export function preferExistingEmployee(
  employees: readonly Employee[],
  requiredCapabilities: readonly string[],
): Employee | undefined {
  return employees.find(
    (employee) =>
      employee.status === 'active' &&
      requiredCapabilities.every((capability) => employee.allowedCapabilities?.includes(capability)),
  );
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function draftStaffingProposal(input: {
  snapshot: WorkforceSnapshot;
  id: string;
  organizationId: string;
  proposerEmployeeId?: string;
  title: string;
  requiredCapabilities: string[];
  unitId: string;
  positionId: string;
  reportsToEmployeeId?: string;
  hireId: string;
  hireTitle: string;
}): WorkforceProposal {
  const existing = preferExistingEmployee(input.snapshot.employees, input.requiredCapabilities);
  return {
    id: input.id,
    title: input.title,
    organizationId: input.organizationId,
    state: 'draft',
    proposerEmployeeId: input.proposerEmployeeId,
    rationale: existing
      ? `Use existing employee ${employeeLabel(existing, input.snapshot.positions.find((item) => item.id === existing.positionId)?.title)} (${existing.id}).`
      : 'No active employee has the required capabilities.',
    benefit: existing ? 'Avoids an extra employee.' : 'Covers a missing capability.',
    risks: existing ? 'None beyond ordinary assignment load.' : 'Adds a virtual employee and a provider preference.',
    approvingAuthority: 'human-without-supervisor',
    operations: existing
      ? []
      : [
          {
            op: 'hire',
            employeeId: input.hireId,
            title: input.hireTitle,
            unitId: input.unitId,
            positionId: input.positionId,
            reportsToEmployeeId: input.reportsToEmployeeId,
            actorKind: 'virtual',
            requiredCapabilities: input.requiredCapabilities,
          },
        ],
  };
}

const EDITABLE: ProposalState[] = ['draft', 'awaiting_approval', 'revision_requested'];

export function editProposal(
  proposal: WorkforceProposal,
  patch: Partial<Pick<WorkforceProposal, 'title' | 'rationale' | 'benefit' | 'risks' | 'costEstimate' | 'operations'>>,
): { ok: true; proposal: WorkforceProposal } | { ok: false; message: string } {
  if (!EDITABLE.includes(proposal.state)) {
    return { ok: false, message: 'This proposal can no longer be edited.' };
  }
  return { ok: true, proposal: { ...proposal, ...patch } };
}

export function transitionProposal(
  proposal: WorkforceProposal,
  to: ProposalState,
): { ok: true; proposal: WorkforceProposal } | { ok: false; message: string } {
  const allowed: Record<ProposalState, ProposalState[]> = {
    draft: ['awaiting_approval', 'rejected'],
    awaiting_approval: ['approved', 'rejected', 'revision_requested'],
    revision_requested: ['awaiting_approval', 'rejected'],
    approved: ['applied', 'failed'],
    rejected: [],
    applied: [],
    failed: [],
  };
  if (!allowed[proposal.state].includes(to)) {
    return { ok: false, message: `Cannot move a ${proposal.state} proposal to ${to}.` };
  }
  return { ok: true, proposal: { ...proposal, state: to } };
}

export function applyProposal(
  snapshot: WorkforceSnapshot,
  proposalId: string,
): { ok: true; snapshot: WorkforceSnapshot } | { ok: false; message: string; snapshot: WorkforceSnapshot } {
  const current = snapshot.proposals.find((proposal) => proposal.id === proposalId);
  if (!current) return { ok: false, message: 'Proposal not found.', snapshot };
  if (current.state !== 'approved') {
    return { ok: false, message: 'Only an approved proposal can be applied.', snapshot };
  }
  const next = clone(snapshot);
  const proposal = next.proposals.find((item) => item.id === proposalId)!;
  try {
    for (const operation of proposal.operations) {
      applyOperation(next, proposal, operation);
    }
    proposal.state = 'applied';
    proposal.appliedSummary = proposal.operations.map((operation) => operation.op).join(', ') || 'No structural change.';
    proposal.failure = undefined;
    return { ok: true, snapshot: next };
  } catch (error) {
    const failed = clone(snapshot);
    const target = failed.proposals.find((item) => item.id === proposalId)!;
    target.state = 'failed';
    target.failure = error instanceof Error ? error.message : String(error);
    return { ok: false, message: target.failure, snapshot: failed };
  }
}

function applyOperation(snapshot: WorkforceSnapshot, proposal: WorkforceProposal, operation: ProposalOp): void {
  if (operation.op === 'create_unit') {
    const id = operation.unitId ?? `unit-${snapshot.units.length + 1}`;
    if (unitCycle(snapshot.units, id, operation.parentUnitId)) throw new Error('Organizational cycle.');
    snapshot.units.push({
      id,
      title: operation.name ?? operation.title ?? 'Unit',
      organizationId: proposal.organizationId,
      parentUnitId: operation.parentUnitId,
      status: 'active',
    });
    return;
  }
  if (operation.op === 'create_position') {
    snapshot.positions.push({
      id: operation.positionId ?? `position-${snapshot.positions.length + 1}`,
      title: operation.title ?? 'Position',
      organizationId: proposal.organizationId,
      unitId: required(operation.unitId, 'unitId'),
      status: 'active',
      responsibilities: operation.responsibilities,
      requiredCapabilities: operation.requiredCapabilities,
      templateKey: operation.templateKey,
    });
    return;
  }
  if (operation.op === 'hire') {
    const id = required(operation.employeeId, 'employeeId');
    if (snapshot.employees.some((employee) => employee.id === id)) throw new Error('Employee already exists.');
    if (reportCycle(snapshot.employees, id, operation.reportsToEmployeeId)) throw new Error('Reporting cycle.');
    snapshot.employees.push({
      id,
      title: operation.title ?? 'Employee',
      ...(operation.name ? { name: operation.name } : {}),
      organizationId: proposal.organizationId,
      positionId: required(operation.positionId, 'positionId'),
      unitId: required(operation.unitId, 'unitId'),
      reportsToEmployeeId: operation.reportsToEmployeeId,
      actorKind: operation.actorKind === 'human' || operation.actorKind === 'service' ? operation.actorKind : 'virtual',
      status: 'active',
      allowedCapabilities: operation.requiredCapabilities,
      preferredProviderId: operation.providerId,
      preferredModelId: operation.modelId,
      ...(operation.fallbackProviderId ? { fallbackProviderId: operation.fallbackProviderId } : {}),
      ...(operation.instructionsDocumentId ? { instructionsDocumentId: operation.instructionsDocumentId } : {}),
      ...(operation.allowedProjectIds ? { allowedProjectIds: operation.allowedProjectIds } : {}),
      ...(operation.permissions ? { standingAuthority: operation.permissions } : {}),
      ...(operation.knowledgeScope ? { knowledgeScope: operation.knowledgeScope } : {}),
      ...(operation.budgetPolicyId ? { budgetPolicyId: operation.budgetPolicyId } : {}),
      ...(operation.concurrencyLimit != null ? { concurrencyLimit: operation.concurrencyLimit } : {}),
      ...(operation.maxDelegationDepth != null ? { maxDelegationDepth: operation.maxDelegationDepth } : {}),
      ...(operation.operationalBoundaries ? { operationalBoundaries: operation.operationalBoundaries } : {}),
    });
    return;
  }
  if (operation.op === 'deactivate') {
    const employee = findEmployee(snapshot, required(operation.employeeId, 'employeeId'));
    employee.status = 'disabled';
    return;
  }
  if (operation.op === 'reparent') {
    const employee = findEmployee(snapshot, required(operation.employeeId, 'employeeId'));
    if (reportCycle(snapshot.employees, employee.id, operation.reportsToEmployeeId)) throw new Error('Reporting cycle.');
    employee.reportsToEmployeeId = operation.reportsToEmployeeId;
    return;
  }
  if (operation.op === 'set_permissions') {
    const employee = findEmployee(snapshot, required(operation.employeeId, 'employeeId'));
    employee.standingAuthority = operation.permissions ?? [];
    if (operation.knowledgeScope) employee.knowledgeScope = operation.knowledgeScope;
    return;
  }
  if (operation.op === 'set_provider') {
    const employee = findEmployee(snapshot, required(operation.employeeId, 'employeeId'));
    employee.preferredProviderId = operation.providerId || undefined;
    if (operation.modelId !== undefined) employee.preferredModelId = operation.modelId || undefined;
    if (operation.fallbackProviderId !== undefined) employee.fallbackProviderId = operation.fallbackProviderId || undefined;
    return;
  }
  if (operation.op === 'set_instructions') {
    const employee = findEmployee(snapshot, required(operation.employeeId, 'employeeId'));
    employee.instructionsDocumentId = operation.instructionsDocumentId;
    return;
  }
  if (operation.op === 'increase_budget') {
    const policy = snapshot.policies.find((item) => {
      if (operation.policyId) return item.id === operation.policyId;
      if (operation.scope && operation.scopeId) return item.scope === operation.scope && item.scopeId === operation.scopeId;
      return false;
    });
    if (!policy) throw new Error('Budget policy not found.');
    if (operation.amount != null) policy.monthlyLimit = (policy.monthlyLimit ?? 0) + operation.amount;
    if (operation.perAssignmentLimit != null) policy.perAssignmentLimit = operation.perAssignmentLimit;
    if (operation.perExecutionLimit != null) policy.perExecutionLimit = operation.perExecutionLimit;
    if (operation.allowPaidFallback != null) policy.allowPaidFallback = operation.allowPaidFallback;
    if (operation.allowedHighImpact) policy.allowedHighImpact = operation.allowedHighImpact;
    return;
  }
  if (operation.op === 'assign_recurring') {
    return;
  }
  if (
    operation.op === 'create_skill'
    || operation.op === 'revise_skill'
    || operation.op === 'retire_skill'
    || operation.op === 'assign_skill'
    || operation.op === 'unassign_skill'
  ) {
    return;
  }
  throw new Error(`Unsupported operation ${operation.op}`);
}

function required(value: string | undefined, name: string): string {
  if (!value) throw new Error(`Missing ${name}.`);
  return value;
}

function findEmployee(snapshot: WorkforceSnapshot, id: string): Employee {
  const employee = snapshot.employees.find((item) => item.id === id);
  if (!employee) throw new Error(`Employee not found: ${id}`);
  return employee;
}

export function objectiveHash(parentTaskId: string, assigneeEmployeeId: string, title: string): string {
  return `${parentTaskId}|${assigneeEmployeeId}|${title.trim().toLowerCase()}`;
}

export function proposeDelegation(input: {
  snapshot: WorkforceSnapshot;
  supervisorId: string;
  assigneeId: string;
  task: WorkforceTask;
  estimatedCost?: number;
}): { ok: true; task: WorkforceTask } | { ok: false; message: string } {
  const supervisor = input.snapshot.employees.find((employee) => employee.id === input.supervisorId);
  const assignee = input.snapshot.employees.find((employee) => employee.id === input.assigneeId);
  if (!supervisor || !assignee) return { ok: false, message: 'Supervisor or assignee is missing.' };
  if (assignee.status !== 'active') return { ok: false, message: 'Assignee is not active.' };
  if (!reportsUpTo(input.snapshot.employees, assignee.id, supervisor.id) && assignee.id !== supervisor.id) {
    return { ok: false, message: 'Assignee does not report to this supervisor.' };
  }
  const auth = authorize({ actor: supervisor, action: 'delegate_task', policies: input.snapshot.policies });
  if (!auth.ok && !isApprovingHuman(supervisor)) return auth;
  const depth = chainDepth(input.snapshot.tasks, input.task.parentTaskId);
  if (depth > (supervisor.maxDelegationDepth ?? 3)) {
    return { ok: false, message: 'Maximum delegation depth reached.' };
  }
  const active = input.snapshot.executions.filter(
    (execution) => execution.employeeId === assignee.id && execution.processState === 'working',
  ).length;
  if (active >= (assignee.concurrencyLimit ?? 2)) {
    return { ok: false, message: 'Assignee is at the concurrency limit.' };
  }
  if (input.task.projectId && assignee.allowedProjectIds?.length && !assignee.allowedProjectIds.includes(input.task.projectId)) {
    return { ok: false, message: 'Assignee cannot access this project.' };
  }
  const hash = objectiveHash(input.task.parentTaskId ?? '', assignee.id, input.task.title);
  // Only an *open* Softeng/assignee row with the same hash blocks. Completed, canceled,
  // archived, and rejected rows must not stop CEO re-orders of the same title.
  const openDuplicate = input.snapshot.tasks.find(
    (task) => task.assignment?.objectiveHash === hash && isOpenAssignmentForEmployee(task, assignee.id),
  );
  if (openDuplicate) {
    return {
      ok: false,
      message: `Identical work is already assigned (open TaskId: ${openDuplicate.id}).`,
    };
  }
  if (dependencyCycle(input.snapshot.tasks, input.task.id, input.task.dependsOn ?? [])) {
    return { ok: false, message: 'Circular assignment dependency.' };
  }
  const reservation = reserveBudget(input.snapshot, assignee, input.estimatedCost ?? 0);
  if (!reservation.ok) return reservation;
  const existingOrder = input.task.assignment?.queueOrder;
  const queueOrder = typeof existingOrder === 'number' && Number.isFinite(existingOrder)
    ? existingOrder
    : nextAssignmentQueueOrder(input.snapshot.tasks, assignee.id);
  return {
    ok: true,
    task: {
      ...input.task,
      status: deriveBoardStatus('delegated'),
      assignment: {
        ...input.task.assignment,
        lifecycle: 'delegated',
        assigneeEmployeeId: assignee.id,
        supervisorEmployeeId: supervisor.id,
        requesterEmployeeId: supervisor.id,
        objectiveHash: hash,
        budgetReserved: input.estimatedCost ?? 0,
        queueOrder,
      },
    },
  };
}

function chainDepth(tasks: readonly WorkforceTask[], parentTaskId: string | undefined): number {
  let depth = 0;
  let current = parentTaskId;
  const seen = new Set<string>();
  while (current) {
    if (seen.has(current)) return depth;
    seen.add(current);
    depth += 1;
    current = tasks.find((task) => task.id === current)?.parentTaskId;
  }
  return depth;
}

export function reserveBudget(
  snapshot: WorkforceSnapshot,
  employee: Employee,
  amount: number,
): { ok: true } | { ok: false; message: string } {
  if (amount < 0) return { ok: false, message: 'Cost cannot be negative.' };
  const policies = snapshot.policies.filter(
    (policy) =>
      policy.scopeId === employee.organizationId ||
      policy.scopeId === employee.unitId ||
      policy.scopeId === employee.id ||
      policy.id === employee.budgetPolicyId,
  );
  for (const policy of policies) {
    if (policy.perExecutionLimit != null && amount > policy.perExecutionLimit) {
      return { ok: false, message: `Per-execution limit exceeded for ${policy.title}.` };
    }
    if (policy.perAssignmentLimit != null && amount > policy.perAssignmentLimit) {
      return { ok: false, message: `Per-assignment limit exceeded for ${policy.title}.` };
    }
    const limit = policy.monthlyLimit;
    if (limit == null) continue;
    const used = (policy.spent ?? 0) + (policy.reserved ?? 0) + amount;
    if (used > limit) return { ok: false, message: `Budget exhausted for ${policy.title}.` };
  }
  return { ok: true };
}

export function dependenciesMet(snapshot: WorkforceSnapshot, task: WorkforceTask): boolean {
  return (task.dependsOn ?? []).every((id) => {
    const dependency = snapshot.tasks.find((item) => item.id === id);
    return dependency?.assignment?.lifecycle === 'completed' || dependency?.status === 'completed';
  });
}

export function evaluateDispatch(
  snapshot: WorkforceSnapshot,
  taskId: string,
): { callProvider: boolean; reason: string; processState: Presence | 'indeterminate' } {
  const task = snapshot.tasks.find((item) => item.id === taskId);
  if (!task?.assignment?.assigneeEmployeeId) {
    return { callProvider: false, reason: 'No workforce assignee.', processState: 'idle' };
  }
  const lifecycle = task.assignment.lifecycle;
  if (lifecycle === 'paused') return { callProvider: false, reason: 'Assignment is paused.', processState: 'paused' };
  if (lifecycle === 'canceled') return { callProvider: false, reason: 'Assignment is canceled.', processState: 'completed' };
  if (lifecycle === 'completed') return { callProvider: false, reason: 'Assignment is already complete.', processState: 'completed' };
  if (lifecycle === 'awaiting_approval' || lifecycle === 'awaiting_credentials') {
    return { callProvider: false, reason: 'Assignment is waiting for a person or credentials.', processState: lifecycle === 'awaiting_approval' ? 'awaiting_approval' : 'blocked' };
  }
  if (!dependenciesMet(snapshot, task)) {
    return { callProvider: false, reason: 'Waiting for a dependency.', processState: 'waiting_for_dependency' };
  }
  const guard = `${task.id}:${task.assignment.objectiveHash ?? task.title}`;
  const open = snapshot.executions.find(
    (execution) => execution.duplicateGuard === guard && ['working', 'planning', 'indeterminate'].includes(execution.processState),
  );
  if (open) return { callProvider: false, reason: 'An execution is already open for this assignment.', processState: open.processState === 'indeterminate' ? 'unknown' : (open.processState as Presence) };
  const mutex = findBlockingJobInSnapshot(snapshot, task);
  if (mutex) {
    const leader = mutex.leaderLabel ? `${mutex.leaderLabel}'s` : 'the lead';
    return {
      callProvider: false,
      reason: `Waiting on ${leader} run (“${mutex.title}”) before this ${task.assignment.workKind ?? 'work'} assignment can start.`,
      processState: 'queued',
    };
  }
  return { callProvider: true, reason: 'Dispatch is allowed.', processState: 'working' };
}

const EVIDENCE: Record<WorkKind, string[]> = {
  software: ['test', 'diff'],
  research: ['source'],
  writing: ['revision', 'review'],
  marketing: ['campaign'],
  operations: ['observation'],
  creative: ['document', 'review'],
  general: ['note'],
};

export function completionAllowed(task: WorkforceTask, assigneeIsHuman: boolean): { ok: true } | { ok: false; message: string } {
  const kind = task.assignment?.workKind ?? 'general';
  const evidence = task.assignment?.evidence ?? [];
  const kinds = new Set(evidence.map((item) => item.kind));
  for (const requiredKind of EVIDENCE[kind]) {
    if (!kinds.has(requiredKind)) return { ok: false, message: `Missing ${requiredKind} evidence.` };
  }
  if (!assigneeIsHuman && !evidence.some((item) => item.independent)) {
    return { ok: false, message: 'Virtual work needs an independent review before completion.' };
  }
  return { ok: true };
}

export function addIndependentReview(
  task: WorkforceTask,
  review: EvidenceItem,
): WorkforceTask {
  return {
    ...task,
    assignment: {
      ...task.assignment,
      lifecycle: 'awaiting_review',
      evidence: [...(task.assignment?.evidence ?? []), { ...review, independent: true }],
    },
  };
}

export function routeProvider(input: {
  employee: Employee;
  requiredCapabilities: readonly string[];
  providers: readonly ProviderRoute[];
  allowPaidFallback: boolean;
  /** Dispatch passes false so an unset preference does not hop to another provider. */
  allowImplicit?: boolean;
}): { ok: true; providerId: string } | { ok: false; message: string } {
  const preferred = input.providers.find((provider) => provider.id === input.employee.preferredProviderId);
  if (preferred?.available && covers(preferred, input.requiredCapabilities)) {
    return { ok: true, providerId: preferred.id };
  }
  const fallback = input.providers.find((provider) => provider.id === input.employee.fallbackProviderId);
  if (fallback) {
    if (fallback.billing === 'metered' && !input.allowPaidFallback) {
      return { ok: false, message: 'Paid fallback is not authorized.' };
    }
    if (!fallback.available || !covers(fallback, input.requiredCapabilities)) {
      return { ok: false, message: 'Fallback provider cannot meet the required capabilities.' };
    }
    return { ok: true, providerId: fallback.id };
  }
  if (input.allowImplicit === false) {
    if (!input.employee.preferredProviderId) return { ok: false, message: 'No provider is configured for this employee.' };
    if (preferred?.available) {
      const missing = input.requiredCapabilities.filter((cap) => !preferred.capabilities.includes(cap));
      if (missing.length > 0) {
        return {
          ok: false,
          message: `Configured provider "${preferred.id}" does not advertise required capabilities: ${missing.join(', ')}.`,
        };
      }
    }
    return { ok: false, message: 'The configured provider is not available. No other provider was selected.' };
  }
  const eligible = input.providers.find(
    (provider) => provider.available && provider.billing !== 'metered' && covers(provider, input.requiredCapabilities),
  );
  if (eligible) return { ok: true, providerId: eligible.id };
  return { ok: false, message: 'No eligible provider is available.' };
}

function covers(provider: ProviderRoute, required: readonly string[]): boolean {
  return required.every((capability) => provider.capabilities.includes(capability));
}

export const DEFAULT_PRESENCE_STALL_THRESHOLD_MS = 15 * 60 * 1000;

/** Terminal assignment lifecycles — identical-work guard and open-desk filters must agree. */
export const CLOSED_ASSIGNMENT_LIFECYCLES = new Set(['completed', 'canceled']);
/**
 * Terminal board statuses. Includes `done` / US `canceled` so legacy Softeng rows that
 * closed on status alone never look “open” to Cosner’s identical-work guard.
 */
export const CLOSED_TASK_STATUSES = new Set([
  'completed',
  'cancelled',
  'canceled',
  'archived',
  'rejected',
  'done',
]);
const PRESENCE_STALL_WATCH_LIFECYCLES = new Set(['accepted', 'delegated', 'queued']);

export type DerivedPresence = {
  presence: Presence;
  note: string;
  reason: string;
  nextAction?: string;
  assignmentCount: number;
  assignmentTaskId?: string;
  executionId?: string;
  lastActivityAt?: string;
};

export type DerivePresenceOptions = {
  /** Reference timestamp for stall detection (ISO-8601). Defaults to `new Date().toISOString()`. */
  now?: string;
  /** Threshold in milliseconds before an undispatched accepted/queued/delegated assignment is stalled. */
  stallThresholdMs?: number;
  /** Live runtime context supplied by the desktop host so domain remains the single owner of presence. */
  runtime?: {
    liveConverseLine?: string;
    qaReviewTask?: { taskId: string; taskTitle: string };
    awaitingQaTask?: { taskId: string; taskTitle: string; qaName: string };
    liveRunTaskId?: string;
    queuedTaskIds?: readonly string[];
    blockingJob?: {
      taskId: string;
      title: string;
      lifecycle?: string;
      leaderEmployeeId?: string;
      leaderLabel?: string;
    };
  };
};

/** True when a task is an open (non-terminal) assignment owned by `employeeId`. */
export function isOpenAssignmentForEmployee(task: WorkforceTask, employeeId: string): boolean {
  if (task.assignment?.assigneeEmployeeId !== employeeId) return false;
  const life = task.assignment?.lifecycle ?? '';
  if (CLOSED_ASSIGNMENT_LIFECYCLES.has(life)) return false;
  const status = task.status ?? '';
  if (CLOSED_TASK_STATUSES.has(status)) return false;
  return true;
}

/**
 * Highest `assignment.queueOrder` among an employee’s open assignments in the
 * Active status band (not Executing, not Failed), or `-1` when none.
 * Used so appends / Resume land at the bottom of the active band.
 */
export function maxOpenAssignmentQueueOrder(
  tasks: readonly WorkforceTask[],
  employeeId: string,
  runningTaskIds: readonly string[] = [],
): number {
  let max = -1;
  for (const task of tasks) {
    if (!isOpenAssignmentForEmployee(task, employeeId)) continue;
    const band = assignmentQueueBand({
      id: task.id,
      status: task.status,
      lifecycle: task.assignment?.lifecycle,
      runningTaskIds,
    });
    if (band !== 1) continue;
    const order = task.assignment?.queueOrder;
    if (typeof order === 'number' && Number.isFinite(order) && order > max) max = order;
  }
  return max;
}

/**
 * Next monotonic queueOrder for appending to this employee’s Active band
 * (below Executing, above Failed).
 */
export function nextAssignmentQueueOrder(
  tasks: readonly WorkforceTask[],
  employeeId: string,
  runningTaskIds: readonly string[] = [],
): number {
  return maxOpenAssignmentQueueOrder(tasks, employeeId, runningTaskIds) + 1;
}

export function derivePresence(
  snapshot: WorkforceSnapshot,
  employeeId: string,
  options?: DerivePresenceOptions,
): DerivedPresence {
  const openTasks = snapshot.tasks.filter((task) => isOpenAssignmentForEmployee(task, employeeId));
  const assignmentCount = openTasks.length;
  const employee = snapshot.employees.find((item) => item.id === employeeId);
  if (!employee || employee.status === 'disabled') {
    return {
      presence: 'paused',
      note: 'Employee is not active.',
      reason: 'Employee is not active.',
      assignmentCount,
    };
  }
  if (employee.status === 'paused') {
    return {
      presence: 'paused',
      note: 'Employee is suspended.',
      reason: 'Employee is suspended.',
      assignmentCount,
    };
  }

  const latestExecFor = (taskId: string) =>
    [...snapshot.executions].reverse().find((item) => item.employeeId === employeeId && item.assignmentTaskId === taskId);

  const employeeEvents = snapshot.events.filter((event) => event.actorEmployeeId === employeeId);
  const lastEmployeeEvent = employeeEvents.at(-1);
  const runtime = options?.runtime;

  if (runtime?.liveConverseLine !== undefined) {
    return {
      presence: 'working',
      note: 'Working on your message.',
      reason: 'Active conversation turn in progress.',
      assignmentCount,
      lastActivityAt: lastEmployeeEvent?.at,
    };
  }
  if (runtime?.qaReviewTask) {
    const qaLine = `Reviewing “${runtime.qaReviewTask.taskTitle}” (QA)`;
    return {
      presence: 'working',
      note: qaLine,
      reason: `Independent QA verification in progress for “${runtime.qaReviewTask.taskTitle}”.`,
      assignmentCount,
      assignmentTaskId: runtime.qaReviewTask.taskId,
      lastActivityAt: lastEmployeeEvent?.at,
    };
  }
  if (runtime?.awaitingQaTask) {
    const waitingLine = `Waiting for QA review by ${runtime.awaitingQaTask.qaName} on “${runtime.awaitingQaTask.taskTitle}”.`;
    return {
      presence: 'waiting_for_dependency',
      note: waitingLine,
      reason: waitingLine,
      nextAction: `Wait for ${runtime.awaitingQaTask.qaName} to finish QA review on “${runtime.awaitingQaTask.taskTitle}”.`,
      assignmentCount,
      assignmentTaskId: runtime.awaitingQaTask.taskId,
      lastActivityAt: lastEmployeeEvent?.at,
    };
  }
  if (runtime?.liveRunTaskId) {
    const liveTask = snapshot.tasks.find((task) => task.id === runtime.liveRunTaskId);
    const liveTitle = liveTask?.title ?? runtime.liveRunTaskId;
    return {
      presence: 'working',
      note: `Working on “${liveTitle}”.`,
      reason: `Live execution in progress for “${liveTitle}”.`,
      assignmentCount,
      assignmentTaskId: runtime.liveRunTaskId,
      lastActivityAt: lastEmployeeEvent?.at,
    };
  }

  if (assignmentCount === 0) {
    return {
      presence: 'idle',
      note: 'No open assignment.',
      reason: 'Zero open assignments.',
      assignmentCount: 0,
      lastActivityAt: lastEmployeeEvent?.at,
    };
  }

  const lifecycleRank = (task: WorkforceTask): number => {
    const execState = latestExecFor(task.id)?.processState;
    if (execState === 'working') return 0;
    const lifecycle = task.assignment?.lifecycle;
    if (lifecycle === 'executing') return 1;
    if (lifecycle === 'awaiting_approval' || lifecycle === 'awaiting_review') return 2;
    if (
      lifecycle === 'blocked'
      || lifecycle === 'awaiting_credentials'
      || lifecycle === 'failed'
      || lifecycle === 'revision_required'
      || lifecycle === 'paused'
      || lifecycle === 'indeterminate'
    ) {
      return 3;
    }
    if (!dependenciesMet(snapshot, task)) return 5;
    return 4;
  };

  const openTask = [...openTasks].sort((a, b) => lifecycleRank(a) - lifecycleRank(b))[0]!;
  const execution = latestExecFor(openTask.id);
  const events = snapshot.events.filter((event) => event.actorEmployeeId === employeeId || (execution && event.executionId === execution.id));
  const last = events.at(-1);
  const life = openTask.assignment?.lifecycle;

  if (!dependenciesMet(snapshot, openTask)) {
    const unmetDepId = (openTask.dependsOn ?? []).find((depId) => {
      const dep = snapshot.tasks.find((item) => item.id === depId);
      return dep?.assignment?.lifecycle !== 'completed' && dep?.status !== 'completed';
    });
    const unmetDep = unmetDepId ? snapshot.tasks.find((item) => item.id === unmetDepId) : undefined;
    const depLabel = unmetDep ? `“${unmetDep.title}”` : (unmetDepId ?? 'another assignment');
    return {
      presence: 'waiting_for_dependency',
      note: `Waiting on ${depLabel}.`,
      reason: `Assignment “${openTask.title}” is waiting on ${depLabel}.`,
      nextAction: `Complete ${depLabel} so “${openTask.title}” can start.`,
      assignmentCount,
      assignmentTaskId: openTask.id,
      lastActivityAt: last?.at,
    };
  }

  if (life === 'awaiting_approval' || life === 'awaiting_review') {
    const isReview = life === 'awaiting_review';
    return {
      presence: 'awaiting_your_approval',
      note: isReview
        ? `Waiting for your review on “${openTask.title}”.`
        : `Waiting for your approval on “${openTask.title}”.`,
      reason: isReview
        ? `Assignment “${openTask.title}” is ready for your review.`
        : `Assignment “${openTask.title}” requires your approval before continuing.`,
      nextAction: isReview
        ? `Review and approve or request changes on “${openTask.title}”.`
        : `Approve or decline “${openTask.title}”.`,
      assignmentCount,
      assignmentTaskId: openTask.id,
      executionId: execution?.id,
      lastActivityAt: last?.at,
    };
  }

  if (
    life === 'blocked'
    || life === 'awaiting_credentials'
    || life === 'failed'
    || life === 'revision_required'
    || life === 'paused'
    || life === 'indeterminate'
  ) {
    const blockedReason = openTask.assignment?.blockedReason?.trim();
    const defaultReason =
      life === 'awaiting_credentials'
        ? `Assignment “${openTask.title}” is waiting for credentials.`
        : life === 'failed'
          ? `Assignment “${openTask.title}” failed.`
          : life === 'revision_required'
            ? `Changes were requested on “${openTask.title}”.`
            : life === 'paused'
              ? `Assignment “${openTask.title}” is paused.`
              : life === 'indeterminate'
                ? `Assignment “${openTask.title}” is in an indeterminate state.`
                : `Assignment “${openTask.title}” is blocked.`;
    const reason = blockedReason || defaultReason;
    const nextAction =
      life === 'awaiting_credentials'
        ? 'Provide the required credentials and resume the assignment.'
        : life === 'failed'
          ? `Inspect the failure and retry or cancel “${openTask.title}”.`
          : life === 'revision_required'
            ? `Dispatch the revision or discard “${openTask.title}”.`
            : life === 'paused'
              ? `Resume or cancel “${openTask.title}”.`
              : `Resolve the blocker or reroute “${openTask.title}”.`;
    return {
      presence: 'blocked',
      note: reason,
      reason,
      nextAction,
      assignmentCount,
      assignmentTaskId: openTask.id,
      executionId: execution?.id,
      lastActivityAt: last?.at,
    };
  }

  if (execution && execution.processState !== 'idle' && execution.processState !== 'completed') {
    if (
      execution.processState === 'working'
      && events.filter((event) => event.executionId === execution.id && event.confidentiality === 'technical').length === 0
    ) {
      return {
        presence: 'unknown',
        note: 'Execution is open and has not emitted telemetry.',
        reason: `Execution ${execution.id} is marked working without technical telemetry.`,
        nextAction: 'Inspect the execution log or retry if unresponsive.',
        assignmentCount,
        assignmentTaskId: openTask.id,
        executionId: execution.id,
        lastActivityAt: last?.at,
      };
    }
    const mapped: Presence =
      execution.processState === 'indeterminate'
        ? 'unknown'
        : execution.processState === 'awaiting_approval'
          ? 'awaiting_your_approval'
          : execution.processState;
    return {
      presence: mapped,
      note: 'Taken from the execution record.',
      reason: `Execution ${execution.id} for “${openTask.title}” reports ${mapped}.`,
      assignmentCount,
      assignmentTaskId: openTask.id,
      executionId: execution.id,
      lastActivityAt: last?.at,
    };
  }

  // Open assignment with no active execution: check blocking job, then stall threshold, else queued.
  const isQueuedInRuntime = Boolean(runtime?.queuedTaskIds?.includes(openTask.id));
  const blockingJob = runtime?.blockingJob ?? findBlockingJobInSnapshot(snapshot, openTask);
  if (isQueuedInRuntime && runtime?.blockingJob) {
    const isAwaitingReview =
      runtime.blockingJob.lifecycle === 'awaiting_review'
      || runtime.blockingJob.lifecycle === 'awaiting_approval';
    if (isAwaitingReview) {
      const msg = `Waiting on Verify: “${runtime.blockingJob.title}” — approve or discard to start “${openTask.title}”.`;
      return {
        presence: 'awaiting_your_approval',
        note: msg,
        reason: msg,
        nextAction: `Approve or discard “${runtime.blockingJob.title}” so “${openTask.title}” can start.`,
        assignmentCount,
        assignmentTaskId: openTask.id,
        lastActivityAt: last?.at,
      };
    }
    const msg = `Queued behind “${runtime.blockingJob.title}” to start “${openTask.title}”.`;
    return {
      presence: 'queued',
      note: msg,
      reason: msg,
      nextAction: `Finish or discard “${runtime.blockingJob.title}” to start “${openTask.title}”.`,
      assignmentCount,
      assignmentTaskId: openTask.id,
      lastActivityAt: last?.at,
    };
  }

  const nowMs = Date.parse(options?.now ?? new Date().toISOString());
  const threshold =
    typeof options?.stallThresholdMs === 'number'
    && Number.isFinite(options.stallThresholdMs)
    && options.stallThresholdMs >= 0
      ? options.stallThresholdMs
      : DEFAULT_PRESENCE_STALL_THRESHOLD_MS;

  if (!blockingJob && (!life || PRESENCE_STALL_WATCH_LIFECYCLES.has(life))) {
    const acceptedAt =
      openTask.assignment?.acceptedAt
      ?? snapshot.events.find((ev) => ev.assignmentTaskId === openTask.id && (ev.category === 'objective_created' || ev.category === 'instruction'))?.at
      ?? snapshot.events.find((ev) => ev.category === 'objective_created' && ev.actorEmployeeId === employeeId && ev.title.includes(openTask.title))?.at;
    const acceptedMs = acceptedAt ? Date.parse(acceptedAt) : Number.NaN;
    if (Number.isFinite(acceptedMs) && Number.isFinite(nowMs) && nowMs - acceptedMs >= threshold) {
      const stalledMinutes = Math.max(1, Math.round((nowMs - acceptedMs) / 60_000));
      const msg = `Stalled: “${openTask.title}” has not been dispatched for ${stalledMinutes} min.`;
      return {
        presence: 'stalled',
        note: msg,
        reason: `Assignment “${openTask.title}” has been ${life ?? 'accepted'} without dispatch past the ${Math.max(1, Math.round(threshold / 60_000))}-minute threshold.`,
        nextAction: `Dispatch, reroute, or cancel “${openTask.title}”.`,
        assignmentCount,
        assignmentTaskId: openTask.id,
        lastActivityAt: last?.at,
      };
    }
  }

  if (blockingJob) {
    const leader = blockingJob.leaderLabel ? `${blockingJob.leaderLabel}'s ` : '';
    const msg = `Queued behind ${leader}“${blockingJob.title}” to start “${openTask.title}”.`;
    return {
      presence: 'queued',
      note: msg,
      reason: msg,
      nextAction: blockingJob.leaderLabel
        ? `Wait for ${blockingJob.leaderLabel} to finish “${blockingJob.title}” so “${openTask.title}” can start.`
        : `Wait for “${blockingJob.title}” to finish so “${openTask.title}” can start.`,
      assignmentCount,
      assignmentTaskId: openTask.id,
      lastActivityAt: last?.at,
    };
  }

  const queuedNote = `Queued: “${openTask.title}” — waiting for dispatch.`;
  return {
    presence: 'queued',
    note: queuedNote,
    reason: `Assignment “${openTask.title}” is ${life ?? 'open'} with no execution yet.`,
    nextAction: `Dispatch “${openTask.title}” when ready.`,
    assignmentCount,
    assignmentTaskId: openTask.id,
    lastActivityAt: last?.at,
  };
}

export type WorkKindMutexBlocker = {
  taskId: string;
  title: string;
  lifecycle?: string;
  leaderEmployeeId?: string;
  leaderLabel?: string;
};

/**
 * Same-workKind mutex: when another marketing (or peer) assignment is already executing,
 * subordinates stay queued behind that leader instead of looking identically stalled.
 */
export function findBlockingJobInSnapshot(
  snapshot: WorkforceSnapshot,
  openTask: WorkforceTask,
): WorkKindMutexBlocker | undefined {
  const workKind = openTask.assignment?.workKind;
  if (!workKind) return undefined;
  const active = snapshot.tasks.find((other) => {
    if (other.id === openTask.id) return false;
    if (other.assignment?.workKind !== workKind) return false;
    const life = other.assignment?.lifecycle;
    if (!life || CLOSED_ASSIGNMENT_LIFECYCLES.has(life)) return false;
    if (life === 'executing') return true;
    return snapshot.executions.some(
      (exec) => exec.assignmentTaskId === other.id && exec.processState === 'working',
    );
  });
  if (!active) return undefined;
  const leaderId = active.assignment?.assigneeEmployeeId;
  const leader = leaderId ? snapshot.employees.find((item) => item.id === leaderId) : undefined;
  const positionTitle = leader
    ? snapshot.positions.find((item) => item.id === leader.positionId)?.title
    : undefined;
  const leaderLabel = leader ? employeeLabel(leader, positionTitle) : undefined;
  return {
    taskId: active.id,
    title: active.title,
    lifecycle: active.assignment?.lifecycle,
    ...(leaderId ? { leaderEmployeeId: leaderId } : {}),
    ...(leaderLabel ? { leaderLabel } : {}),
  };
}

export function explain(snapshot: WorkforceSnapshot, employeeId: string, question: string): {
  facts: string[];
  explanation: string;
  reasoningAvailable: false;
} {
  const employee = snapshot.employees.find((item) => item.id === employeeId);
  const presence = derivePresence(snapshot, employeeId);
  const task = snapshot.tasks.find((item) => item.id === presence.assignmentTaskId);
  const plan = snapshot.plans.find((item) => item.assignmentTaskId === task?.id);
  const positionTitle = (id?: string) => snapshot.positions.find((item) => item.id === id)?.title;
  const supervisor = snapshot.employees.find((item) => item.id === task?.assignment?.supervisorEmployeeId);
  const facts = [
    employee ? `${employeeLabel(employee, positionTitle(employee.positionId))} is ${presence.presence}. ${presence.note}` : 'Employee not found.',
    task ? `Assignment: ${task.title}. Lifecycle: ${task.assignment?.lifecycle ?? 'unset'}.` : 'No open assignment.',
    supervisor ? `Supervisor: ${employeeLabel(supervisor, positionTitle(supervisor.positionId))}.` : 'No supervisor is recorded on the assignment.',
    plan?.nextMilestone ? `Next milestone (not a guaranteed time): ${plan.nextMilestone}.` : 'No completion estimate is recorded.',
    plan?.revisionReason ? `Plan change: ${plan.revisionReason}.` : 'No plan revision is recorded.',
    `Question noted: ${question}`,
  ];
  const blockers = snapshot.events.filter((event) => event.actorEmployeeId === employeeId && event.category === 'blocker');
  if (blockers.length) facts.push(`Latest blocker: ${blockers.at(-1)?.title}`);
  return {
    facts,
    explanation: 'This answer uses canonical assignments, plans, and events. It is not a claim about hidden model reasoning.',
    reasoningAvailable: false,
  };
}

export function assembleContext(input: {
  instructions: string;
  task: WorkforceTask;
  events: readonly WorkforceEvent[];
  limit?: number;
  /** Bounded organisational context summary (cited claims); not a full library dump. */
  orgContextSummary?: string;
}): { text: string; truncated: boolean } {
  const recent = input.events.slice(-8).map((event) => `${event.at} ${event.category}: ${event.title}`);
  const body = [
    input.instructions.slice(0, 1200),
    input.orgContextSummary?.trim() ? input.orgContextSummary.trim().slice(0, 1800) : '',
    `Assignment: ${input.task.title}`,
    input.task.assignment?.acceptanceCriteria ?? '',
    ...recent,
  ].filter(Boolean).join('\n');
  const limit = input.limit ?? 4000;
  return { text: body.slice(0, limit), truncated: body.length > limit };
}

export function criticalPath(tasks: readonly WorkforceTask[]): string[] {
  const memo = new Map<string, string[]>();
  const walk = (id: string, seen: Set<string>): string[] => {
    if (memo.has(id)) return memo.get(id)!;
    if (seen.has(id)) return [];
    const task = tasks.find((item) => item.id === id);
    if (!task || task.assignment?.lifecycle === 'completed') {
      memo.set(id, []);
      return [];
    }
    const nextSeen = new Set(seen);
    nextSeen.add(id);
    let best: string[] = [];
    for (const dependency of task.dependsOn ?? []) {
      const path = walk(dependency, nextSeen);
      if (path.length > best.length) best = path;
    }
    const result = [...best, id];
    memo.set(id, result);
    return result;
  };
  let longest: string[] = [];
  for (const task of tasks) {
    const path = walk(task.id, new Set());
    if (path.length > longest.length) longest = path;
  }
  return longest;
}

/** Drops old technical telemetry only. Business events and decisions stay. */
export function compactTechnicalEvents(events: readonly WorkforceEvent[], keep = 200): WorkforceEvent[] {
  const business = events.filter((event) => event.confidentiality !== 'technical');
  const technical = events.filter((event) => event.confidentiality === 'technical').slice(-keep);
  return [...business, ...technical];
}

export function templateByKey(key: string, templates: readonly PositionTemplate[] = POSITION_TEMPLATES): PositionTemplate | undefined {
  return templates.find((template) => template.key === key);
}

export function positionFromTemplate(input: {
  id: string;
  organizationId: string;
  unitId: string;
  templateKey: string;
  templates?: readonly PositionTemplate[];
}): Position | undefined {
  const template = templateByKey(input.templateKey, input.templates);
  if (!template) return undefined;
  return {
    id: input.id,
    title: template.title,
    organizationId: input.organizationId,
    unitId: input.unitId,
    status: 'active',
    responsibilities: template.responsibilities,
    requiredCapabilities: template.requiredCapabilities,
    templateKey: template.key,
  };
}
