import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initLibrary, isCanonicalJsonFile, validateLibrary, validateRecord } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-lib-'));
  tempDirs.push(dir);
  return dir;
}

describe('initLibrary + validateLibrary', () => {
  it('creates a valid empty library', () => {
    const root = tempDir();
    const { libraryId } = initLibrary({ root, name: 'Test Library' });
    expect(libraryId.startsWith('MMG-LIB-')).toBe(true);
    const result = validateLibrary(root);
    expect(result.ok).toBe(true);
  });

  it('seeds a Test Desk for computer-use testing, with JEV choosing models', () => {
    const root = tempDir();
    initLibrary({ root, name: 'ATF' });
    const org = JSON.parse(fs.readFileSync(path.join(root, 'workforce', 'organization.json'), 'utf8')) as {
      units: Array<{ title: string }>;
      positions: Array<{ title: string; templateKey: string }>;
      employees: Array<{ title: string; modelSelection: string; preferredProviderId?: string; preferredModelId?: string; actorKind: string; reportsToEmployeeId?: string; id: string }>;
    };
    expect(org.units.map((unit) => unit.title)).toEqual(['Management', 'Engineering', 'Test Desk']);
    expect(org.positions.map((position) => position.title)).toEqual([
      'Test Lead',
      'Software Engineer',
      'QA Engineer',
      'Scripted Tester',
      'Computer Use Operator',
      'Product Librarian',
    ]);
    expect(org.positions.map((position) => position.templateKey)).toEqual([
      'test_lead',
      'software_engineer',
      'qa_engineer',
      'scripted_tester',
      'computer_use_operator',
      'knowledge_curator',
    ]);
    const engineer = org.employees.find((employee) => employee.title === 'Software Engineer');
    const qa = org.employees.find((employee) => employee.title === 'QA Engineer');
    const lead = org.employees.find((employee) => employee.title === 'Test Lead');
    expect(lead?.preferredProviderId).toBe('copilot');
    expect(lead?.modelSelection).toBe('fixed');
    expect(lead?.preferredModelId).toBeUndefined();
    expect(engineer?.modelSelection).toBe('router');
    expect(qa?.modelSelection).toBe('router');
    expect(engineer?.preferredProviderId).toBe('copilot');
    expect(qa?.preferredProviderId).toBe('copilot');
    expect(org.employees.filter((employee) => employee.title !== 'Test Lead').every((employee) => employee.modelSelection === 'router' && employee.preferredProviderId === 'copilot' && employee.actorKind === 'virtual')).toBe(true);
    expect(engineer?.actorKind).toBe('virtual');
    expect(lead).toBeTruthy();
    expect(org.employees.filter((employee) => employee.id !== lead!.id).every((employee) => employee.reportsToEmployeeId === lead!.id)).toBe(true);
  });

  it('indexes slug-named blog files and article files under blogs/', () => {
    expect(isCanonicalJsonFile(path.join('library', 'blogs', 'meaningfulness-journal.json'))).toBe(true);
    expect(isCanonicalJsonFile(path.join('library', 'blogs', 'meaningfulness-journal', 'bring-your-own-ai.json'))).toBe(true);
    expect(isCanonicalJsonFile(path.join('library', 'blogs', 'meaningfulness-journal', 'notes', 'extra.json'))).toBe(false);
    expect(isCanonicalJsonFile(path.join('library', 'notes', 'readme.json'))).toBe(false);
  });

  it('keeps workforce store records out of the entity index', () => {
    const id = '01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
    expect(isCanonicalJsonFile(path.join('library', 'workforce', 'planning-proposals', `MMG-WFPROP-${id}.json`))).toBe(false);
    expect(isCanonicalJsonFile(path.join('library', 'workforce', 'work-specifications', `MMG-WSPEC-${id}.json`))).toBe(false);
    expect(isCanonicalJsonFile(path.join('library', 'workforce', 'capability-graph', 'overlay.json'))).toBe(false);
    expect(isCanonicalJsonFile(path.join('library', 'workforce', 'capability-runs', `cap-${id}.json`))).toBe(false);
    expect(isCanonicalJsonFile(path.join('library', 'workforce', 'work-specifications', 'history', `MMG-WSPEC-${id}`, `MMG-WSPEC-${id}.json`))).toBe(false);
    expect(isCanonicalJsonFile(path.join('library', 'workforce', 'decisions', `MMG-DECISION-${id}.json`))).toBe(false);
    expect(isCanonicalJsonFile(path.join('library', 'workforce', 'employees', `MMG-EMP-${id}.json`))).toBe(true);
    expect(isCanonicalJsonFile(path.join('library', 'decisions', `MMG-DECISION-${id}.json`))).toBe(true);
  });

  it('rejects invalid enum on asset', () => {
    const result = validateRecord({
      $schema: 'mmg://schemas/asset/1.0.0',
      schemaVersion: '1.0.0',
      id: 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      entityType: 'asset',
      title: 'Bad',
      slug: 'bad',
      assetType: 'not-a-type',
      status: 'published',
      ipId: 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
    });
    expect(result.ok).toBe(false);
  });

  it('detects duplicate IDs', () => {
    const root = tempDir();
    initLibrary({ root });
    const ipDir = path.join(root, 'ip', 'dup');
    fs.mkdirSync(ipDir, { recursive: true });
    const shared = {
      $schema: 'mmg://schemas/ip/1.0.0',
      schemaVersion: '1.0.0',
      id: 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3R2T',
      entityType: 'ip',
      title: 'One',
      slug: 'dup',
      status: 'active',
    };
    fs.writeFileSync(path.join(ipDir, 'ip.json'), JSON.stringify(shared));
    fs.mkdirSync(path.join(root, 'ip', 'dup2'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'ip', 'dup2', 'ip.json'),
      JSON.stringify({ ...shared, slug: 'dup2', title: 'Two' }),
    );
    const result = validateLibrary(root);
    expect(result.ok).toBe(false);
    expect(result.findings.some((f) => f.code === 'duplicate_id')).toBe(true);
  });
});
