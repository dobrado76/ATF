/**
 * Test Desk roster stored in workforce/organization.json.
 * Failure routing reads this file. It does not dispatch a model.
 */

import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteText } from '../atomicWriteText.js';
import { generateEntityId, serializeCanonicalJson } from '@mmg/schemas';
import { findActiveSoftwareEngineer } from './assignmentRouting.js';
import type { Employee, Position } from './engine.js';

export type OrgFile = {
  organizationId?: string;
  units?: Array<{ id: string; title?: string; status?: string; sortOrder?: number }>;
  positions?: Array<Record<string, unknown> & { id?: string; templateKey?: string; title?: string; unitId?: string; status?: string }>;
  employees?: Array<Record<string, unknown> & {
    id?: string;
    title?: string;
    positionId?: string;
    unitId?: string;
    status?: string;
    actorKind?: string;
    reportsToEmployeeId?: string;
    preferredProviderId?: string;
    preferredModelId?: string;
    modelSelection?: 'fixed' | 'router';
    standingAuthority?: string[];
  }>;
};

const SOFTWARE_ENGINEER_RESPONSIBILITIES = [
  'After approval, add a regression that fails on the current build, then implement the fix on a branch',
  'The independent harness must show the original build failing and the candidate passing for the expected reason',
  'Do not merge. Do not change an expected result, a skip, or a quarantine unless that decision is written on the repair task',
  'After merge, rerun on the main branch. The task closes only when that rerun passes',
];

const QA_ENGINEER_RESPONSIBILITIES = [
  'Independently verify the Software Engineer’s branch',
  'Read the diff and the checks. Do not edit the branch',
  'Report findings. Do not merge unless Approve engineering QA has been granted',
];

function ensureUnit(org: OrgFile, title: string, sortOrder: number): { id: string; changed: boolean } {
  const existing = org.units?.find((unit) => unit.title === title);
  if (existing?.id) {
    let changed = false;
    if (existing.sortOrder !== sortOrder) {
      existing.sortOrder = sortOrder;
      changed = true;
    }
    if (existing.status !== 'active') {
      existing.status = 'active';
      changed = true;
    }
    return { id: existing.id, changed };
  }
  const id = generateEntityId('UNIT');
  org.units = [...(org.units ?? []), { id, title, status: 'active', sortOrder }];
  return { id, changed: true };
}

function placeTemplate(org: OrgFile, templateKey: string, unitId: string): boolean {
  let changed = false;
  for (const position of org.positions ?? []) {
    if (position.templateKey !== templateKey || !position.id) continue;
    if (position.unitId !== unitId) {
      position.unitId = unitId;
      changed = true;
    }
    for (const employee of org.employees ?? []) {
      if (employee.positionId === position.id && employee.unitId !== unitId) {
        employee.unitId = unitId;
        changed = true;
      }
    }
  }
  return changed;
}

function leadEmployee(org: OrgFile): { id?: string } {
  const position = org.positions?.find((item) => item.templateKey === 'test_lead' && item.id);
  const onSeat = (org.employees ?? []).filter((item) => item.positionId === position?.id);
  const active = onSeat.find((item) => item.status !== 'disabled' && item.status !== 'inactive');
  return { id: (active ?? onSeat[0])?.id };
}

function addSeat(
  org: OrgFile,
  input: {
    templateKey: string;
    title: string;
    unitId: string;
    leadId?: string;
    responsibilities: string[];
    requiredCapabilities: string[];
    allowedCapabilities: string[];
  },
): boolean {
  const existing = org.positions?.find((position) => position.templateKey === input.templateKey);
  if (existing?.id) return false;
  const positionId = generateEntityId('POSITION');
  const employeeId = generateEntityId('EMP');
  org.positions = [...(org.positions ?? []), {
    id: positionId,
    title: input.title,
    unitId: input.unitId,
    templateKey: input.templateKey,
    status: 'active',
    responsibilities: input.responsibilities,
    requiredCapabilities: input.requiredCapabilities,
  }];
  org.employees = [...(org.employees ?? []), {
    id: employeeId,
    title: input.title,
    name: input.title,
    positionId,
    unitId: input.unitId,
    ...(input.leadId ? { reportsToEmployeeId: input.leadId } : {}),
    ...(org.organizationId ? { organizationId: org.organizationId } : {}),
    actorKind: 'virtual',
    status: 'active',
    preferredProviderId: 'copilot',
    modelSelection: 'router',
    allowedCapabilities: input.allowedCapabilities,
  }];
  return true;
}

/**
 * Existing libraries migrate Cursor's implicit default to Copilot. Explicit
 * non-Copilot pins (for example LM Studio testing) remain untouched.
 */
function applyEmployeeModelPolicy(org: OrgFile, leadId: string): boolean {
  let changed = false;
  for (const employee of org.employees ?? []) {
    if (!employee.id) continue;
    const isLead = employee.id === leadId;
    if (isLead) {
      if (employee.standingAuthority === undefined) {
        employee.standingAuthority = ['delegate_task'];
        changed = true;
      }
    }
    const provider = employee.preferredProviderId?.trim();
    if (!provider || provider === 'cursor') {
      employee.preferredProviderId = 'copilot';
      changed = true;
    }
    if (!employee.modelSelection) {
      employee.modelSelection = isLead ? 'fixed' : 'router';
      changed = true;
    }
  }
  return changed;
}

export function migrateWorkforceProviderDefaults(libraryRoot: string): { changed: boolean } {
  const org = readOrg(libraryRoot);
  if (!org) return { changed: false };
  let changed = false;
  for (const employee of org.employees ?? []) {
    if (employee.actorKind === 'human') continue;
    const provider = employee.preferredProviderId?.trim();
    if (!provider || provider === 'cursor') {
      employee.preferredProviderId = 'copilot';
      changed = true;
    }
  }
  if (changed) atomicWriteText(organizationPath(libraryRoot), serializeCanonicalJson(org));
  return { changed };
}

/**
 * Management holds the Test Lead. Engineering holds the Software Engineer and the QA Engineer.
 * Every other employee reports to the Test Lead. Existing libraries are aligned in place.
 */
export function ensureWorkforceDepartments(libraryRoot: string): { changed: boolean } {
  const org = readOrg(libraryRoot);
  if (!org?.positions?.some((position) => position.templateKey === 'test_lead')) return { changed: false };
  let changed = false;
  const management = ensureUnit(org, 'Management', 0);
  const engineering = ensureUnit(org, 'Engineering', 1);
  const desk = org.units?.find((unit) => unit.title === 'Test Desk');
  if (desk && desk.sortOrder !== 2) {
    desk.sortOrder = 2;
    changed = true;
  }
  changed = management.changed || engineering.changed || changed;
  changed = placeTemplate(org, 'test_lead', management.id) || changed;
  changed = placeTemplate(org, 'software_engineer', engineering.id) || changed;
  changed = placeTemplate(org, 'qa_engineer', engineering.id) || changed;
  const leadId = leadEmployee(org).id;
  changed = addSeat(org, {
    templateKey: 'software_engineer',
    title: 'Software Engineer',
    unitId: engineering.id,
    leadId,
    responsibilities: SOFTWARE_ENGINEER_RESPONSIBILITIES,
    requiredCapabilities: ['code', 'tests'],
    allowedCapabilities: ['code', 'tests'],
  }) || changed;
  changed = addSeat(org, {
    templateKey: 'qa_engineer',
    title: 'QA Engineer',
    unitId: engineering.id,
    leadId,
    responsibilities: QA_ENGINEER_RESPONSIBILITIES,
    requiredCapabilities: ['review', 'tests'],
    allowedCapabilities: ['review', 'tests'],
  }) || changed;
  if (leadId) {
    for (const employee of org.employees ?? []) {
      if (employee.id === leadId) {
        if (employee.reportsToEmployeeId) {
          delete employee.reportsToEmployeeId;
          changed = true;
        }
        continue;
      }
      if (employee.reportsToEmployeeId !== leadId) {
        employee.reportsToEmployeeId = leadId;
        changed = true;
      }
    }
    changed = applyEmployeeModelPolicy(org, leadId) || changed;
  }
  if (!changed) return { changed: false };
  atomicWriteText(organizationPath(libraryRoot), serializeCanonicalJson(org));
  return { changed: true };
}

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
  const had = org.positions?.some((position) => position.templateKey === 'software_engineer' && position.id) ?? false;
  if (org.positions?.some((position) => position.templateKey === 'test_lead')) ensureWorkforceDepartments(libraryRoot);
  const next = readOrg(libraryRoot) ?? org;
  const position = next.positions?.find((item) => item.templateKey === 'software_engineer' && item.id);
  const employee = next.employees?.find((item) => item.positionId === position?.id);
  if (position?.id) return { added: !had, employeeId: employee?.id, positionId: position.id };
  return { added: false, reason: 'No unit to attach the Software Engineer to.' };
}

export function softwareEngineerOnDesk(libraryRoot: string): Employee | undefined {
  const org = readOrg(libraryRoot);
  if (!org?.employees || !org.positions) return undefined;
  return findActiveSoftwareEngineer({
    employees: org.employees as unknown as Employee[],
    positions: org.positions as unknown as Position[],
  });
}
