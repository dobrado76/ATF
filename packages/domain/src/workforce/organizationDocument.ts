import type {
  ActorKind,
  Employee,
  EmployeeStatus,
  OrgUnit,
  Position,
  WorkforceSnapshot,
} from './engine.js';
import { reportCycle, unitCycle } from './engine.js';

export const ORGANIZATION_SCHEMA_ID = 'mmg://schemas/workforce-organization/1.0.0';
export const ORGANIZATION_SCHEMA_VERSION = '1.0.0';

export type OrganizationUnitDoc = {
  id?: string;
  title: string;
  parentUnitId?: string | null;
  status?: 'active' | 'inactive';
  sortOrder?: number;
};

export type OrganizationPositionDoc = {
  id?: string;
  title: string;
  unitId: string;
  templateKey?: string;
  status?: 'active' | 'inactive';
  responsibilities?: string[];
  requiredCapabilities?: string[];
};

export type OrganizationEmployeeDoc = {
  id?: string;
  title: string;
  name?: string;
  positionId: string;
  unitId?: string;
  reportsToEmployeeId?: string | null;
  actorKind?: ActorKind;
  status?: EmployeeStatus;
  preferredProviderId?: string;
  preferredModelId?: string;
  modelSelection?: 'fixed' | 'router';
  fallbackProviderId?: string;
  instructionsDocumentId?: string;
  allowedCapabilities?: string[];
  standingAuthority?: string[];
  allowedProjectIds?: string[];
  allowedBlogIds?: string[];
  concurrencyLimit?: number;
  maxDelegationDepth?: number;
};

export type OrganizationDocument = {
  $schema: typeof ORGANIZATION_SCHEMA_ID;
  schemaVersion: typeof ORGANIZATION_SCHEMA_VERSION;
  organizationId: string;
  units: OrganizationUnitDoc[];
  positions: OrganizationPositionDoc[];
  employees: OrganizationEmployeeDoc[];
};

const CANONICAL = {
  UNIT: /^MMG-UNIT-/i,
  POSITION: /^MMG-POSITION-/i,
  EMP: /^MMG-EMP-/i,
} as const;

export type OrganizationIdFactory = (kind: 'UNIT' | 'POSITION' | 'EMP') => string;

export function toOrganizationDocument(
  snapshot: WorkforceSnapshot,
  organizationId: string,
): OrganizationDocument {
  return {
    $schema: ORGANIZATION_SCHEMA_ID,
    schemaVersion: ORGANIZATION_SCHEMA_VERSION,
    organizationId,
    units: snapshot.units.map((unit) => ({
      id: unit.id,
      title: unit.title,
      ...(unit.parentUnitId ? { parentUnitId: unit.parentUnitId } : {}),
      status: unit.status,
      ...(typeof unit.sortOrder === 'number' ? { sortOrder: unit.sortOrder } : {}),
    })),
    positions: snapshot.positions.map((position) => ({
      id: position.id,
      title: position.title,
      unitId: position.unitId,
      ...(position.templateKey ? { templateKey: position.templateKey } : {}),
      status: position.status,
      ...(position.responsibilities?.length ? { responsibilities: [...position.responsibilities] } : {}),
      ...(position.requiredCapabilities?.length
        ? { requiredCapabilities: [...position.requiredCapabilities] }
        : {}),
    })),
    employees: snapshot.employees.map((employee) => ({
      id: employee.id,
      title: employee.title,
      ...(employee.name ? { name: employee.name } : {}),
      positionId: employee.positionId,
      unitId: employee.unitId,
      ...(employee.reportsToEmployeeId ? { reportsToEmployeeId: employee.reportsToEmployeeId } : {}),
      actorKind: employee.actorKind,
      status: employee.status,
      ...(employee.preferredProviderId ? { preferredProviderId: employee.preferredProviderId } : {}),
      ...(employee.preferredModelId ? { preferredModelId: employee.preferredModelId } : {}),
      ...(employee.modelSelection === 'router' ? { modelSelection: 'router' as const } : {}),
      ...(employee.fallbackProviderId ? { fallbackProviderId: employee.fallbackProviderId } : {}),
      ...(employee.instructionsDocumentId
        ? { instructionsDocumentId: employee.instructionsDocumentId }
        : {}),
      ...(employee.allowedCapabilities?.length
        ? { allowedCapabilities: [...employee.allowedCapabilities] }
        : {}),
      ...(employee.standingAuthority?.length
        ? { standingAuthority: [...employee.standingAuthority] }
        : {}),
      ...(employee.allowedProjectIds?.length
        ? { allowedProjectIds: [...employee.allowedProjectIds] }
        : {}),
      ...(employee.allowedBlogIds?.length ? { allowedBlogIds: [...employee.allowedBlogIds] } : {}),
      ...(typeof employee.concurrencyLimit === 'number'
        ? { concurrencyLimit: employee.concurrencyLimit }
        : {}),
      ...(typeof employee.maxDelegationDepth === 'number'
        ? { maxDelegationDepth: employee.maxDelegationDepth }
        : {}),
    })),
  };
}

export function parseOrganizationBlocks(reply: string): unknown[] {
  const found: unknown[] = [];
  for (const match of reply.matchAll(/```organization\s*\n([\s\S]*?)```/g)) {
    const body = match[1]?.trim();
    if (!body) continue;
    try {
      found.push(JSON.parse(body));
    } catch {
      found.push({ __parseError: 'Organization block is not valid JSON.' });
    }
  }
  return found;
}

export function parseOrganizationDocument(
  value: unknown,
): { ok: true; document: OrganizationDocument } | { ok: false; message: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, message: 'Organization document must be a JSON object.' };
  }
  const row = value as Record<string, unknown>;
  if (row.__parseError && typeof row.__parseError === 'string') {
    return { ok: false, message: row.__parseError };
  }
  if (!Array.isArray(row.units) || !Array.isArray(row.positions) || !Array.isArray(row.employees)) {
    return { ok: false, message: 'Organization document needs units, positions, and employees arrays.' };
  }
  if (typeof row.organizationId !== 'string' || !row.organizationId.trim()) {
    return { ok: false, message: 'Organization document needs organizationId.' };
  }
  for (const unit of row.units) {
    if (!unit || typeof unit !== 'object' || typeof (unit as { title?: unknown }).title !== 'string') {
      return { ok: false, message: 'Each unit needs a title.' };
    }
  }
  for (const position of row.positions) {
    if (
      !position
      || typeof position !== 'object'
      || typeof (position as { title?: unknown }).title !== 'string'
      || typeof (position as { unitId?: unknown }).unitId !== 'string'
    ) {
      return { ok: false, message: 'Each position needs a title and unitId.' };
    }
  }
  for (const employee of row.employees) {
    if (
      !employee
      || typeof employee !== 'object'
      || (typeof (employee as { title?: unknown }).title !== 'undefined'
        && typeof (employee as { title?: unknown }).title !== 'string')
      || typeof (employee as { positionId?: unknown }).positionId !== 'string'
    ) {
      return { ok: false, message: 'Each employee needs a positionId (and optional string title).' };
    }
  }
  return {
    ok: true,
    document: {
      $schema: ORGANIZATION_SCHEMA_ID,
      schemaVersion: ORGANIZATION_SCHEMA_VERSION,
      organizationId: row.organizationId.trim(),
      units: row.units as OrganizationUnitDoc[],
      positions: row.positions as OrganizationPositionDoc[],
      employees: (row.employees as OrganizationEmployeeDoc[]).map((employee) => ({
        ...employee,
        title: typeof employee.title === 'string' ? employee.title : '',
      })),
    },
  };
}

/**
 * Replace chart entities from an organization document.
 * Rows missing from the document are deactivated (units/positions) or disabled (employees).
 * Omitting a person still means disable only — permanent removal is a UI/command path
 * (`removeEmployee`), not an organization.json omit.
 * Non-canonical ids are treated as aliases and remapped to new MMG ids.
 */
export function applyOrganizationDocument(
  snapshot: WorkforceSnapshot,
  raw: unknown,
  organizationId: string,
  generateId: OrganizationIdFactory,
  options?: {
    /**
     * Standing authority ids this caller may not change (agent-authored documents).
     * Existing grants are kept and new grants are dropped — only the owner can alter them.
     */
    protectedAuthority?: readonly string[];
    /**
     * When true (agent-authored ```organization blocks), existing units/positions/employees
     * omitted from the block are preserved at their current status instead of being
     * deactivated/disabled. Explicit `"status": "inactive"` / `"disabled"` is required
     * to deactivate an existing row.
     */
    preserveOmitted?: boolean;
    /**
     * Employee id authoring this block. When set, the block cannot disable the author
     * themselves (prevents a Chief of Staff from locking itself out of the company).
     */
    actorEmployeeId?: string;
  },
): { ok: true; snapshot: WorkforceSnapshot; summary: string } | { ok: false; message: string } {
  const parsed = parseOrganizationDocument(raw);
  if (!parsed.ok) return parsed;
  if (parsed.document.organizationId !== organizationId) {
    return {
      ok: false,
      message: `Organization document is for ${parsed.document.organizationId}, but this library is ${organizationId}.`,
    };
  }

  const unitAliases = new Map<string, string>();
  const positionAliases = new Map<string, string>();
  const employeeAliases = new Map<string, string>();

  const units: OrgUnit[] = parsed.document.units.map((unit, index) => {
    const alias = unit.id?.trim() || `unit-${index}-${unit.title}`;
    const id = unit.id && CANONICAL.UNIT.test(unit.id) ? unit.id : generateId('UNIT');
    unitAliases.set(alias, id);
    if (unit.id) unitAliases.set(unit.id, id);
    unitAliases.set(unit.title, id);
    return {
      id,
      title: unit.title.trim(),
      organizationId,
      status: unit.status === 'inactive' ? 'inactive' : 'active',
      ...(unit.parentUnitId && unit.parentUnitId !== null
        ? { parentUnitId: String(unit.parentUnitId) }
        : {}),
      ...(typeof unit.sortOrder === 'number' && Number.isFinite(unit.sortOrder)
        ? { sortOrder: Math.floor(unit.sortOrder) }
        : {}),
    };
  });

  for (const unit of units) {
    if (!unit.parentUnitId) continue;
    const resolved = unitAliases.get(unit.parentUnitId) ?? unit.parentUnitId;
    unit.parentUnitId = CANONICAL.UNIT.test(resolved) ? resolved : unitAliases.get(resolved);
    if (unit.parentUnitId && unitCycle(units, unit.id, unit.parentUnitId)) {
      return { ok: false, message: `Unit “${unit.title}” parent would create a cycle.` };
    }
  }

  const preserveOmitted = options?.preserveOmitted === true;
  const knownUnitIds = new Set([
    ...units.map((unit) => unit.id),
    ...(preserveOmitted ? snapshot.units.map((unit) => unit.id) : []),
  ]);

  const positions: Position[] = parsed.document.positions.map((position, index) => {
    const alias = position.id?.trim() || `position-${index}-${position.title}`;
    const id = position.id && CANONICAL.POSITION.test(position.id) ? position.id : generateId('POSITION');
    positionAliases.set(alias, id);
    if (position.id) positionAliases.set(position.id, id);
    const unitId = unitAliases.get(position.unitId) ?? position.unitId;
    if (!knownUnitIds.has(unitId)) {
      return null as unknown as Position;
    }
    return {
      id,
      title: position.title.trim(),
      organizationId,
      unitId,
      status: position.status === 'inactive' ? 'inactive' : 'active',
      ...(position.templateKey ? { templateKey: position.templateKey.trim() } : {}),
      ...(Array.isArray(position.responsibilities)
        ? { responsibilities: position.responsibilities.map(String).filter(Boolean) }
        : {}),
      ...(Array.isArray(position.requiredCapabilities)
        ? { requiredCapabilities: position.requiredCapabilities.map(String).filter(Boolean) }
        : {}),
    };
  });
  if (positions.some((item) => !item)) {
    return { ok: false, message: 'A position points at a unit that is not in the organization document.' };
  }

  const employees: Employee[] = parsed.document.employees.map((employee, index) => {
    const positionId = positionAliases.get(employee.positionId) ?? employee.positionId;
    const position = positions.find((item) => item.id === positionId)
      ?? (preserveOmitted ? snapshot.positions.find((item) => item.id === positionId) : undefined);
    if (!position) return null as unknown as Employee;
    const alias = employee.id?.trim() || `employee-${index}-${employee.title.trim() || position.title}`;
    const id = employee.id && CANONICAL.EMP.test(employee.id) ? employee.id : generateId('EMP');
    employeeAliases.set(alias, id);
    if (employee.id) employeeAliases.set(employee.id, id);
    const existing = snapshot.employees.find((item) => item.id === id);
    const unitId = employee.unitId
      ? (unitAliases.get(employee.unitId) ?? employee.unitId)
      : position.unitId;
    if (!knownUnitIds.has(unitId)) {
      return null as unknown as Employee;
    }
    const status: EmployeeStatus = employee.status === 'paused' || employee.status === 'disabled'
      ? employee.status
      : 'active';
    const actorKind: ActorKind = employee.actorKind === 'human' || employee.actorKind === 'service'
      ? employee.actorKind
      : (existing?.actorKind ?? 'virtual');
    return {
      id,
      title: (employee.title ?? '').trim(),
      ...(typeof employee.name === 'string' && employee.name.trim()
        ? { name: employee.name.trim() }
        : {}),
      organizationId,
      positionId,
      unitId,
      ...(employee.reportsToEmployeeId && employee.reportsToEmployeeId !== null
        ? { reportsToEmployeeId: String(employee.reportsToEmployeeId) }
        : {}),
      actorKind,
      status,
      ...(typeof employee.preferredProviderId === 'string' && employee.preferredProviderId.trim()
        ? { preferredProviderId: employee.preferredProviderId.trim() }
        : {}),
      ...(typeof employee.preferredModelId === 'string' && employee.preferredModelId.trim()
        ? { preferredModelId: employee.preferredModelId.trim() }
        : {}),
      modelSelection: employee.modelSelection === 'router' ? 'router' : 'fixed',
      fallbackProviderId: employee.fallbackProviderId ?? existing?.fallbackProviderId,
      instructionsDocumentId: employee.instructionsDocumentId ?? existing?.instructionsDocumentId,
      allowedCapabilities: Array.isArray(employee.allowedCapabilities)
        ? employee.allowedCapabilities.map(String)
        : (existing?.allowedCapabilities ?? position.requiredCapabilities ?? []),
      standingAuthority: (() => {
        const requested = Array.isArray(employee.standingAuthority)
          ? employee.standingAuthority.map(String)
          : (existing?.standingAuthority ?? []);
        const locked = new Set(options?.protectedAuthority ?? []);
        if (!locked.size) return requested;
        return [
          ...requested.filter((item) => !locked.has(item)),
          ...(existing?.standingAuthority ?? []).filter((item) => locked.has(item)),
        ];
      })(),
      ...(Array.isArray(employee.allowedProjectIds)
        ? { allowedProjectIds: employee.allowedProjectIds.map(String).filter(Boolean) }
        : existing?.allowedProjectIds
          ? { allowedProjectIds: existing.allowedProjectIds }
          : {}),
      ...(Array.isArray(employee.allowedBlogIds)
        ? { allowedBlogIds: employee.allowedBlogIds.map(String).filter(Boolean) }
        : existing?.allowedBlogIds
          ? { allowedBlogIds: existing.allowedBlogIds }
          : {}),
      ...(typeof employee.concurrencyLimit === 'number'
        ? { concurrencyLimit: employee.concurrencyLimit }
        : existing?.concurrencyLimit != null
          ? { concurrencyLimit: existing.concurrencyLimit }
          : {}),
      ...(typeof employee.maxDelegationDepth === 'number'
        ? { maxDelegationDepth: employee.maxDelegationDepth }
        : existing?.maxDelegationDepth != null
          ? { maxDelegationDepth: existing.maxDelegationDepth }
          : {}),
      ...(existing?.knowledgeScope ? { knowledgeScope: existing.knowledgeScope } : {}),
      ...(existing?.budgetPolicyId ? { budgetPolicyId: existing.budgetPolicyId } : {}),
      ...(existing?.executionPolicyId ? { executionPolicyId: existing.executionPolicyId } : {}),
      ...(existing?.operationalBoundaries
        ? { operationalBoundaries: existing.operationalBoundaries }
        : {}),
    };
  });
  if (employees.some((item) => !item)) {
    return { ok: false, message: 'An employee points at a position or unit that is not in the organization document.' };
  }

  for (const employee of employees) {
    if (!employee.reportsToEmployeeId) continue;
    const resolved = employeeAliases.get(employee.reportsToEmployeeId) ?? employee.reportsToEmployeeId;
    employee.reportsToEmployeeId = CANONICAL.EMP.test(resolved)
      ? resolved
      : employeeAliases.get(resolved);
    if (employee.reportsToEmployeeId && reportCycle(employees, employee.id, employee.reportsToEmployeeId)) {
      return { ok: false, message: `Employee “${employee.title}” supervisor would create a reporting cycle.` };
    }
  }

  const keptUnitIds = new Set(units.map((item) => item.id));
  const keptPositionIds = new Set(positions.map((item) => item.id));
  const keptEmployeeIds = new Set(employees.map((item) => item.id));

  for (const unit of snapshot.units) {
    if (keptUnitIds.has(unit.id)) continue;
    units.push(preserveOmitted ? { ...unit } : { ...unit, status: 'inactive' });
  }
  for (const position of snapshot.positions) {
    if (keptPositionIds.has(position.id)) continue;
    positions.push(preserveOmitted ? { ...position } : { ...position, status: 'inactive' });
  }
  for (const employee of snapshot.employees) {
    if (keptEmployeeIds.has(employee.id)) continue;
    employees.push(preserveOmitted ? { ...employee } : { ...employee, status: 'disabled' });
  }

  if (options?.actorEmployeeId) {
    const beforeActor = snapshot.employees.find((item) => item.id === options.actorEmployeeId);
    const afterActor = employees.find((item) => item.id === options.actorEmployeeId);
    if (beforeActor?.status === 'active' && afterActor?.status !== 'active') {
      return {
        ok: false,
        message: 'An agent-authored organization block cannot disable the agent authoring it.',
      };
    }
  }

  const next: WorkforceSnapshot = {
    ...snapshot,
    units,
    positions,
    employees,
  };
  const summary = `Organization reloaded: ${units.filter((item) => item.status === 'active').length} active departments, ${positions.filter((item) => item.status === 'active').length} active positions, ${employees.filter((item) => item.status === 'active').length} active people.`;
  return { ok: true, snapshot: next, summary };
}

/** Standing authority that may rewrite the organization chart. */
export const MANAGE_ORGANIZATION = 'manage_organization';

export const ORGANIZATION_STRUCTURE_ACTIONS = new Set([
  'create_unit',
  'create_position',
  'hire',
  'deactivate',
  'remove_employee',
  'reparent',
  'set_permissions',
  MANAGE_ORGANIZATION,
]);
