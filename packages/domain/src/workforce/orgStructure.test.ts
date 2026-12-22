import { describe, expect, it } from 'vitest';
import { generateEntityId } from '@mmg/schemas';
import {
  applyProposal,
  compareOrgUnits,
  emptySnapshot,
  reorderOrgUnit,
  reportCycle,
  sortOrgUnitSiblingsByTitle,
  unitCycle,
  type Employee,
  type WorkforceProposal,
  type WorkforceSnapshot,
} from './engine.js';

function person(partial: Partial<Employee> & Pick<Employee, 'id' | 'title'>): Employee {
  return {
    organizationId: 'org',
    positionId: 'position',
    unitId: 'unit',
    actorKind: 'virtual',
    status: 'active',
    ...partial,
  };
}

function approved(snapshot: WorkforceSnapshot, operations: WorkforceProposal['operations']): WorkforceSnapshot {
  snapshot.proposals.push({
    id: 'proposal',
    title: 'Change',
    organizationId: 'org',
    state: 'approved',
    operations,
  });
  return snapshot;
}

describe('organization structure', () => {
  it('orders departments by title until a custom sibling order is set', () => {
    const engineering = generateEntityId('UNIT');
    const management = generateEntityId('UNIT');
    const research = generateEntityId('UNIT');
    const units = [
      { id: engineering, title: 'Engineering', organizationId: 'org', status: 'active' as const },
      { id: research, title: 'Research', organizationId: 'org', status: 'active' as const },
      { id: management, title: 'Management', organizationId: 'org', status: 'active' as const },
    ];
    expect([...units].sort(compareOrgUnits).map((item) => item.title)).toEqual([
      'Engineering',
      'Management',
      'Research',
    ]);
    const moved = reorderOrgUnit(units, management, 'earlier');
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.units.slice().sort(compareOrgUnits).map((item) => item.title)).toEqual([
      'Management',
      'Engineering',
      'Research',
    ]);
    const reset = sortOrgUnitSiblingsByTitle(moved.units, management);
    expect(reset.ok).toBe(true);
    if (!reset.ok) return;
    expect(reset.units.slice().sort(compareOrgUnits).map((item) => item.title)).toEqual([
      'Engineering',
      'Management',
      'Research',
    ]);
  });

  it('detects a department cycle and a reporting cycle', () => {
    const parent = generateEntityId('UNIT');
    const child = generateEntityId('UNIT');
    const units = [
      { id: parent, title: 'Parent', organizationId: 'org', status: 'active' as const, parentUnitId: child },
      { id: child, title: 'Child', organizationId: 'org', status: 'active' as const, parentUnitId: parent },
    ];
    expect(unitCycle(units, parent, child)).toBe(true);
    const manager = generateEntityId('EMP');
    const report = generateEntityId('EMP');
    const people = [
      person({ id: manager, title: 'Manager', reportsToEmployeeId: report }),
      person({ id: report, title: 'Report', reportsToEmployeeId: manager }),
    ];
    expect(reportCycle(people, manager, report)).toBe(true);
  });

  it('keeps a position vacant until a hire proposal is applied', () => {
    const snapshot = emptySnapshot();
    const positionId = generateEntityId('POSITION');
    snapshot.positions.push({
      id: positionId,
      title: 'Engineer',
      organizationId: 'org',
      unitId: 'unit',
      status: 'active',
    });
    expect(snapshot.employees.some((employee) => employee.positionId === positionId)).toBe(false);
    const hired = applyProposal(approved(snapshot, [{
      op: 'hire',
      employeeId: generateEntityId('EMP'),
      title: 'Engineer',
      name: 'Avery',
      unitId: 'unit',
      positionId,
      instructionsDocumentId: 'docs/engineer.md',
      allowedProjectIds: ['project-1'],
      budgetPolicyId: 'policy-1',
      fallbackProviderId: 'lm_studio',
      concurrencyLimit: 2,
      maxDelegationDepth: 1,
      knowledgeScope: { organization: false, projectIds: ['project-1'], restricted: true },
      operationalBoundaries: ['Do not publish'],
      permissions: ['prepare_draft'],
      providerId: 'copilot',
    }]), 'proposal');
    expect(hired.ok).toBe(true);
    if (!hired.ok) return;
    const employee = hired.snapshot.employees[0];
    expect(employee?.name).toBe('Avery');
    expect(employee?.instructionsDocumentId).toBe('docs/engineer.md');
    expect(employee?.allowedProjectIds).toEqual(['project-1']);
    expect(employee?.budgetPolicyId).toBe('policy-1');
    expect(employee?.fallbackProviderId).toBe('lm_studio');
    expect(employee?.concurrencyLimit).toBe(2);
    expect(employee?.maxDelegationDepth).toBe(1);
    expect(employee?.operationalBoundaries).toEqual(['Do not publish']);
    expect(employee?.standingAuthority).toEqual(['prepare_draft']);
    expect(employee?.knowledgeScope?.restricted).toBe(true);
  });

  it('refuses a reporting cycle and keeps a deactivated employee on the record', () => {
    const snapshot = emptySnapshot();
    const manager = generateEntityId('EMP');
    const report = generateEntityId('EMP');
    snapshot.employees.push(
      person({ id: manager, title: 'Manager' }),
      person({ id: report, title: 'Report', reportsToEmployeeId: manager }),
    );
    const cycled = applyProposal(approved(snapshot, [{ op: 'reparent', employeeId: manager, reportsToEmployeeId: report }]), 'proposal');
    expect(cycled.ok).toBe(false);
    if (cycled.ok) return;
    expect(cycled.snapshot.employees.find((employee) => employee.id === manager)?.reportsToEmployeeId).toBeUndefined();
    const fresh = emptySnapshot();
    fresh.employees.push(person({ id: report, title: 'Report', reportsToEmployeeId: 'missing-supervisor' }));
    expect(reportCycle(fresh.employees, report, 'missing-supervisor')).toBe(false);
    const deactivated = applyProposal(approved(fresh, [{ op: 'deactivate', employeeId: report }]), 'proposal');
    expect(deactivated.ok).toBe(true);
    if (!deactivated.ok) return;
    expect(deactivated.snapshot.employees).toHaveLength(1);
    expect(deactivated.snapshot.employees[0]?.status).toBe('disabled');
  });
});
