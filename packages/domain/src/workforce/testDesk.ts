/**
 * Test Desk roster stored in workforce/organization.json.
 * Failure routing reads this file. It does not dispatch a model.
 */

import fs from 'node:fs';
import path from 'node:path';
import { generateEntityId, serializeCanonicalJson } from '@mmg/schemas';
import { findActiveSoftwareEngineer } from './assignmentRouting.js';
import type { Employee, Position } from './engine.js';

export type OrgFile = {
  organizationId?: string;
  units?: Array<{ id: string; title?: string }>;
  positions?: Array<Record<string, unknown> & { id?: string; templateKey?: string; title?: string }>;
  employees?: Array<Record<string, unknown> & { id?: string; title?: string; positionId?: string; status?: string; actorKind?: string }>;
};

export function organizationPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'organization.json');
}

export function readOrg(libraryRoot: string): OrgFile | undefined {
  const file = organizationPath(libraryRoot);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as OrgFile;
}

export function employeeByTemplate(org: OrgFile, templateKey: string): { id?: string } {
  const position = org.positions?.find((item) => item.templateKey === templateKey);
  const employee = org.employees?.find((item) => item.positionId === position?.id);
  return { id: employee?.id };
}

export function ensureSoftwareEngineer(libraryRoot: string): { added: boolean; employeeId?: string; positionId?: string; reason?: string } {
  const org = readOrg(libraryRoot);
  if (!org) return { added: false, reason: 'No workforce organization in this library.' };
  const existing = org.positions?.find((position) => position.templateKey === 'software_engineer');
  if (existing?.id) {
    const employee = org.employees?.find((item) => item.positionId === existing.id);
    return { added: false, employeeId: employee?.id, positionId: existing.id };
  }
  const unit = org.units?.find((item) => item.title === 'Test Desk') ?? org.units?.[0];
  if (!unit?.id) return { added: false, reason: 'No unit to attach the Software Engineer to.' };
  const positionId = generateEntityId('POSITION');
  const employeeId = generateEntityId('EMP');
  const lead = employeeByTemplate(org, 'test_lead');
  org.positions = [...(org.positions ?? []), {
    id: positionId,
    title: 'Software Engineer',
    unitId: unit.id,
    templateKey: 'software_engineer',
    status: 'active',
    responsibilities: [
      'After approval, add a regression that fails on the current build, then implement the fix on a branch',
      'The independent harness must show the original build failing and the candidate passing for the expected reason',
      'Do not merge. Do not change an expected result, a skip, or a quarantine unless that decision is written on the repair task',
      'After merge, rerun on the main branch. The task closes only when that rerun passes',
    ],
    requiredCapabilities: ['code', 'tests'],
  }];
  org.employees = [...(org.employees ?? []), {
    id: employeeId,
    title: 'Software Engineer',
    name: 'Software Engineer',
    positionId,
    unitId: unit.id,
    ...(lead.id ? { reportsToEmployeeId: lead.id } : {}),
    ...(org.organizationId ? { organizationId: org.organizationId } : {}),
    actorKind: 'virtual',
    status: 'active',
    preferredProviderId: 'cursor',
    modelSelection: 'router',
    allowedCapabilities: ['code', 'tests'],
  }];
  fs.writeFileSync(organizationPath(libraryRoot), serializeCanonicalJson(org), 'utf8');
  return { added: true, employeeId, positionId };
}

export function softwareEngineerOnDesk(libraryRoot: string): Employee | undefined {
  const org = readOrg(libraryRoot);
  if (!org?.employees || !org.positions) return undefined;
  return findActiveSoftwareEngineer({
    employees: org.employees as unknown as Employee[],
    positions: org.positions as unknown as Position[],
  });
}
