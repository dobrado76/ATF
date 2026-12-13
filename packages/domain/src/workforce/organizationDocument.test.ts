import { describe, expect, it } from 'vitest';
import { generateEntityId } from '@mmg/schemas';
import { emptySnapshot } from './engine.js';
import {
  applyOrganizationDocument,
  parseOrganizationBlocks,
  toOrganizationDocument,
} from './organizationDocument.js';

describe('organizationDocument', () => {
  it('round-trips snapshot chart fields', () => {
    const org = generateEntityId('ORG');
    const unitId = generateEntityId('UNIT');
    const positionId = generateEntityId('POSITION');
    const employeeId = generateEntityId('EMP');
    const snapshot = emptySnapshot();
    snapshot.units.push({ id: unitId, title: 'Engineering', organizationId: org, status: 'active' });
    snapshot.positions.push({
      id: positionId,
      title: 'CTO',
      organizationId: org,
      unitId,
      status: 'active',
      templateKey: 'cto',
    });
    snapshot.employees.push({
      id: employeeId,
      title: 'CTO',
      organizationId: org,
      positionId,
      unitId,
      actorKind: 'virtual',
      status: 'active',
      standingAuthority: ['delegate_task'],
    });
    const doc = toOrganizationDocument(snapshot, org);
    expect(doc.units[0]?.id).toBe(unitId);
    expect(doc.employees[0]?.standingAuthority).toEqual(['delegate_task']);
    const applied = applyOrganizationDocument(emptySnapshot(), doc, org, generateEntityId);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.snapshot.units).toHaveLength(1);
    expect(applied.snapshot.employees[0]?.id).toBe(employeeId);
  });

  it('maps alias ids and disables people omitted from the document', () => {
    const org = generateEntityId('ORG');
    const keepId = generateEntityId('EMP');
    const dropId = generateEntityId('EMP');
    const before = emptySnapshot();
    before.employees.push({
      id: dropId,
      title: 'Old role',
      organizationId: org,
      positionId: generateEntityId('POSITION'),
      unitId: generateEntityId('UNIT'),
      actorKind: 'virtual',
      status: 'active',
    });
    before.employees.push({
      id: keepId,
      title: 'Keeper',
      organizationId: org,
      positionId: generateEntityId('POSITION'),
      unitId: generateEntityId('UNIT'),
      actorKind: 'virtual',
      status: 'active',
    });
    const applied = applyOrganizationDocument(
      before,
      {
        $schema: 'mmg://schemas/workforce-organization/1.0.0',
        schemaVersion: '1.0.0',
        organizationId: org,
        units: [{ id: 'mgmt', title: 'Management' }],
        positions: [{ id: 'cos-seat', title: 'Chief of Staff', unitId: 'mgmt', templateKey: 'chief_of_staff' }],
        employees: [{
          id: keepId,
          title: 'Chief of Staff',
          positionId: 'cos-seat',
          standingAuthority: ['manage_organization', 'delegate_task', 'prepare_draft'],
        }],
      },
      org,
      generateEntityId,
    );
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.snapshot.units[0]?.id).toMatch(/^MMG-UNIT-/i);
    expect(applied.snapshot.employees.find((item) => item.id === keepId)?.standingAuthority).toContain(
      'manage_organization',
    );
    expect(applied.snapshot.employees.find((item) => item.id === dropId)?.status).toBe('disabled');
    // Omit from organization.json still disables only — the person remains in the snapshot.
    expect(applied.snapshot.employees.some((item) => item.id === dropId)).toBe(true);
  });

  it('protectedAuthority: agent-authored documents cannot grant or revoke owner-only authority', () => {
    const org = generateEntityId('ORG');
    const qaId = generateEntityId('EMP');
    const otherId = generateEntityId('EMP');
    const before = emptySnapshot();
    const base = {
      title: 'QA Engineer',
      organizationId: org,
      positionId: generateEntityId('POSITION'),
      unitId: generateEntityId('UNIT'),
      actorKind: 'virtual' as const,
      status: 'active' as const,
    };
    before.employees.push({ ...base, id: qaId, standingAuthority: ['approve_engineering_qa', 'prepare_draft'] });
    before.employees.push({ ...base, id: otherId, standingAuthority: ['prepare_draft'] });
    const document = (qaAuthority: string[], otherAuthority: string[]) => ({
      $schema: 'mmg://schemas/workforce-organization/1.0.0',
      schemaVersion: '1.0.0',
      organizationId: org,
      units: [{ id: 'eng', title: 'Engineering' }],
      positions: [{ id: 'qa-seat', title: 'QA Engineer', unitId: 'eng', templateKey: 'qa_engineer' }],
      employees: [
        { id: qaId, title: 'QA Engineer', positionId: 'qa-seat', standingAuthority: qaAuthority },
        { id: otherId, title: 'QA Engineer', positionId: 'qa-seat', standingAuthority: otherAuthority },
      ],
    });
    const options = { protectedAuthority: ['approve_engineering_qa'] };

    // Revoke attempt is ignored; self-grant attempt is dropped.
    const guarded = applyOrganizationDocument(
      before,
      document(['prepare_draft'], ['prepare_draft', 'approve_engineering_qa']),
      org,
      generateEntityId,
      options,
    );
    expect(guarded.ok).toBe(true);
    if (!guarded.ok) return;
    expect(guarded.snapshot.employees.find((item) => item.id === qaId)?.standingAuthority).toContain('approve_engineering_qa');
    expect(guarded.snapshot.employees.find((item) => item.id === otherId)?.standingAuthority).not.toContain('approve_engineering_qa');

    // Without the guard (owner editing in Organization) the same document is honoured.
    const owner = applyOrganizationDocument(
      before,
      document(['prepare_draft'], ['prepare_draft', 'approve_engineering_qa']),
      org,
      generateEntityId,
    );
    expect(owner.ok).toBe(true);
    if (!owner.ok) return;
    expect(owner.snapshot.employees.find((item) => item.id === qaId)?.standingAuthority).not.toContain('approve_engineering_qa');
    expect(owner.snapshot.employees.find((item) => item.id === otherId)?.standingAuthority).toContain('approve_engineering_qa');
  });

  it('preserves existing departments and people when preserveOmitted is true, and blocks self-disabling', () => {
    const org = generateEntityId('ORG');
    const cosId = generateEntityId('EMP');
    const engUnitId = generateEntityId('UNIT');
    const engPosId = generateEntityId('POSITION');
    const engEmpId = generateEntityId('EMP');
    const mgmtUnitId = generateEntityId('UNIT');
    const cosPosId = generateEntityId('POSITION');
    const before: WorkforceSnapshot = {
      ...emptySnapshot(),
      units: [
        { id: mgmtUnitId, title: 'Management', organizationId: org, status: 'active' },
        { id: engUnitId, title: 'Engineering', organizationId: org, status: 'active' },
      ],
      positions: [
        { id: cosPosId, title: 'Chief of Staff', organizationId: org, unitId: mgmtUnitId, status: 'active' },
        { id: engPosId, title: 'Software Engineer', organizationId: org, unitId: engUnitId, status: 'active' },
      ],
      employees: [
        { id: cosId, title: 'Chief of Staff', name: 'Cosner', organizationId: org, positionId: cosPosId, unitId: mgmtUnitId, actorKind: 'virtual', status: 'active' },
        { id: engEmpId, title: 'Software Engineer', organizationId: org, positionId: engPosId, unitId: engUnitId, actorKind: 'virtual', status: 'active' },
      ],
    };

    const partialAdd = {
      $schema: 'mmg://schemas/workforce-organization/1.0.0',
      schemaVersion: '1.0.0',
      organizationId: org,
      units: [{ id: 'editorial', title: 'Editorial' }],
      positions: [{ id: 'chief-ed', title: 'Chief Editor', unitId: 'editorial' }],
      employees: [{ id: 'ed-1', title: 'Chief Editor', positionId: 'chief-ed', reportsToEmployeeId: cosId }],
    };

    const applied = applyOrganizationDocument(before, partialAdd, org, generateEntityId, {
      preserveOmitted: true,
      actorEmployeeId: cosId,
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.snapshot.units.filter((u) => u.status === 'active').map((u) => u.title).sort()).toEqual([
      'Editorial',
      'Engineering',
      'Management',
    ]);
    expect(applied.snapshot.employees.find((e) => e.id === cosId)?.status).toBe('active');
    expect(applied.snapshot.employees.find((e) => e.id === engEmpId)?.status).toBe('active');
    expect(applied.snapshot.employees.find((e) => e.title === 'Chief Editor')?.reportsToEmployeeId).toBe(cosId);

    const selfDisable = applyOrganizationDocument(
      before,
      {
        $schema: 'mmg://schemas/workforce-organization/1.0.0',
        schemaVersion: '1.0.0',
        organizationId: org,
        units: [{ id: mgmtUnitId, title: 'Management' }],
        positions: [{ id: cosPosId, title: 'Chief of Staff', unitId: mgmtUnitId }],
        employees: [{ id: cosId, title: 'Chief of Staff', positionId: cosPosId, status: 'disabled' }],
      },
      org,
      generateEntityId,
      { preserveOmitted: true, actorEmployeeId: cosId },
    );
    expect(selfDisable.ok).toBe(false);
  });

  it('parses organization fenced blocks from agent replies', () => {
    const blocks = parseOrganizationBlocks(`Here is the chart:\n\`\`\`organization\n{"organizationId":"x","units":[],"positions":[],"employees":[]}\n\`\`\`\n`);
    expect(blocks).toHaveLength(1);
    expect((blocks[0] as { organizationId: string }).organizationId).toBe('x');
  });

  it('clears employee.name when omitted or empty instead of resurrecting existing.name', () => {
    const org = generateEntityId('ORG');
    const unitId = generateEntityId('UNIT');
    const positionId = generateEntityId('POSITION');
    const employeeId = generateEntityId('EMP');
    const before = emptySnapshot();
    before.units.push({ id: unitId, title: 'Engineering', organizationId: org, status: 'active' });
    before.positions.push({ id: positionId, title: 'Engineer', organizationId: org, unitId, status: 'active' });
    before.employees.push({
      id: employeeId,
      title: 'Engineer',
      name: 'Quade',
      organizationId: org,
      positionId,
      unitId,
      actorKind: 'virtual',
      status: 'active',
    });

    const clearedByOmission = applyOrganizationDocument(
      before,
      {
        $schema: 'mmg://schemas/workforce-organization/1.0.0',
        schemaVersion: '1.0.0',
        organizationId: org,
        units: [{ id: unitId, title: 'Engineering' }],
        positions: [{ id: positionId, title: 'Engineer', unitId }],
        employees: [{ id: employeeId, title: 'Engineer', positionId }],
      },
      org,
      generateEntityId,
    );
    expect(clearedByOmission.ok).toBe(true);
    if (!clearedByOmission.ok) return;
    expect(clearedByOmission.snapshot.employees[0]?.name).toBeUndefined();
    expect('name' in (clearedByOmission.snapshot.employees[0] ?? {})).toBe(false);

    const clearedByEmptyString = applyOrganizationDocument(
      before,
      {
        $schema: 'mmg://schemas/workforce-organization/1.0.0',
        schemaVersion: '1.0.0',
        organizationId: org,
        units: [{ id: unitId, title: 'Engineering' }],
        positions: [{ id: positionId, title: 'Engineer', unitId }],
        employees: [{ id: employeeId, title: 'Engineer', name: '', positionId }],
      },
      org,
      generateEntityId,
    );
    expect(clearedByEmptyString.ok).toBe(true);
    if (!clearedByEmptyString.ok) return;
    expect(clearedByEmptyString.snapshot.employees[0]?.name).toBeUndefined();
    expect('name' in (clearedByEmptyString.snapshot.employees[0] ?? {})).toBe(false);
  });

  it('preserves empty employee.title and normalizes omitted employee.title to empty string', () => {
    const org = generateEntityId('ORG');
    const unitId = generateEntityId('UNIT');
    const positionId = generateEntityId('POSITION');
    const employeeId = generateEntityId('EMP');
    const before = emptySnapshot();
    before.units.push({ id: unitId, title: 'Engineering', organizationId: org, status: 'active' });
    before.positions.push({ id: positionId, title: 'Software Engineer', organizationId: org, unitId, status: 'active' });
    before.employees.push({
      id: employeeId,
      title: 'Senior Dev',
      organizationId: org,
      positionId,
      unitId,
      actorKind: 'virtual',
      status: 'active',
    });

    const clearedByEmpty = applyOrganizationDocument(
      before,
      {
        $schema: 'mmg://schemas/workforce-organization/1.0.0',
        schemaVersion: '1.0.0',
        organizationId: org,
        units: [{ id: unitId, title: 'Engineering' }],
        positions: [{ id: positionId, title: 'Software Engineer', unitId }],
        employees: [{ id: employeeId, title: '', positionId }],
      },
      org,
      generateEntityId,
    );
    expect(clearedByEmpty.ok).toBe(true);
    if (!clearedByEmpty.ok) return;
    expect(clearedByEmpty.snapshot.employees[0]?.title).toBe('');

    const clearedByOmission = applyOrganizationDocument(
      before,
      {
        $schema: 'mmg://schemas/workforce-organization/1.0.0',
        schemaVersion: '1.0.0',
        organizationId: org,
        units: [{ id: unitId, title: 'Engineering' }],
        positions: [{ id: positionId, title: 'Software Engineer', unitId }],
        employees: [{ id: employeeId, positionId }],
      },
      org,
      generateEntityId,
    );
    expect(clearedByOmission.ok).toBe(true);
    if (!clearedByOmission.ok) return;
    expect(clearedByOmission.snapshot.employees[0]?.title).toBe('');
  });
});
