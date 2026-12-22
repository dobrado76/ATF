import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from '../initLibrary.js';
import { employeeByTemplate, ensureWorkforceDepartments, migrateWorkforceProviderDefaults, organizationPath, readOrg } from './testDesk.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function createLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'atf-test-lead-'));
  roots.push(root);
  initLibrary({ root, name: 'Test Lead' });
  return root;
}

function lead(root: string) {
  const org = readOrg(root)!;
  return { org, employee: org.employees!.find((employee) => employee.id === employeeByTemplate(org, 'test_lead').id)! };
}

describe('Test Lead delegation authority', () => {
  it('grants delegation, but not executive authority, to the default Test Lead', () => {
    const root = createLibrary();
    expect(lead(root).employee.standingAuthority).toEqual(['delegate_task']);
  });

  it('migrates a legacy Test Lead without overriding explicitly configured authority', () => {
    const root = createLibrary();
    const existing = lead(root);
    delete existing.employee.standingAuthority;
    fs.writeFileSync(organizationPath(root), JSON.stringify(existing.org), 'utf8');
    ensureWorkforceDepartments(root);
    expect(lead(root).employee.standingAuthority).toEqual(['delegate_task']);

    const restricted = lead(root);
    restricted.employee.standingAuthority = [];
    fs.writeFileSync(organizationPath(root), JSON.stringify(restricted.org), 'utf8');
    ensureWorkforceDepartments(root);
    expect(lead(root).employee.standingAuthority).toEqual([]);
  });

  it('migrates unpinned and legacy Cursor employees to Copilot', () => {
    const root = createLibrary();
    const org = readOrg(root)!;
    const engineer = org.employees!.find((employee) => employee.title === 'Software Engineer')!;
    engineer.preferredProviderId = 'cursor';
    const qa = org.employees!.find((employee) => employee.title === 'QA Engineer')!;
    delete qa.preferredProviderId;
    fs.writeFileSync(organizationPath(root), JSON.stringify(org), 'utf8');

    expect(ensureWorkforceDepartments(root).changed).toBe(true);
    const migrated = readOrg(root)!;
    expect(migrated.employees!.find((employee) => employee.title === 'Software Engineer')?.preferredProviderId).toBe('copilot');
    expect(migrated.employees!.find((employee) => employee.title === 'QA Engineer')?.preferredProviderId).toBe('copilot');
  });

  it('preserves an explicit LM Studio pin during normal alignment', () => {
    const root = createLibrary();
    const org = readOrg(root)!;
    const operator = org.employees!.find((employee) => employee.title === 'Computer Use Operator')!;
    operator.preferredProviderId = 'lm_studio';
    operator.preferredModelId = 'local-vision';
    operator.modelSelection = 'fixed';
    fs.writeFileSync(organizationPath(root), JSON.stringify(org), 'utf8');

    ensureWorkforceDepartments(root);
    const saved = readOrg(root)!.employees!.find((employee) => employee.id === operator.id)!;
    expect(saved).toMatchObject({
      preferredProviderId: 'lm_studio',
      preferredModelId: 'local-vision',
      modelSelection: 'fixed',
    });
  });

  it('migrates default providers even in an older library without a Test Lead', () => {
    const root = createLibrary();
    const org = readOrg(root)!;
    org.positions = org.positions!.filter((position) => position.templateKey !== 'test_lead');
    org.employees = org.employees!.filter((employee) => employee.title !== 'Test Lead');
    const engineer = org.employees.find((employee) => employee.title === 'Software Engineer')!;
    delete engineer.preferredProviderId;
    fs.writeFileSync(organizationPath(root), JSON.stringify(org), 'utf8');

    expect(migrateWorkforceProviderDefaults(root)).toEqual({ changed: true });
    expect(readOrg(root)!.employees!.find((employee) => employee.title === 'Software Engineer')?.preferredProviderId).toBe('copilot');
  });
});
