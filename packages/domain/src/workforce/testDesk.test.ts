import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary } from '../initLibrary.js';
import { employeeByTemplate, ensureWorkforceDepartments, organizationPath, readOrg } from './testDesk.js';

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
});
