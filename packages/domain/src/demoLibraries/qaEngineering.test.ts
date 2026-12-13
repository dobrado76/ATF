import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateDemoLibrary } from './generate.js';
import { DEMO_PACKAGES } from './registry.js';
import { APPROVE_ENGINEERING_QA, selectQaEngineer } from '../workforce/qaAutoApproval.js';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function readJsonDir<T>(dir: string): T[] {
  return fs.readdirSync(dir).filter((file) => file.endsWith('.json')).map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as T);
}

describe('demo QA-driven Engineering', () => {
  it('emberforge has a QA Engineer with approve_engineering_qa and QA-approved and escalated outcomes', () => {
    const pkg = DEMO_PACKAGES.find((item) => item.id === 'emberforge')!;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-demo-qa-eng-'));
    roots.push(root);
    generateDemoLibrary(pkg, root);

    const employees = readJsonDir<{ id: string; name: string; status: string; positionId: string; unitId: string; standingAuthority?: string[] }>(path.join(root, 'workforce', 'employees'));
    const positions = readJsonDir<{ id: string; templateKey?: string; status: string }>(path.join(root, 'workforce', 'positions'));
    const units = readJsonDir<{ id: string; parentUnitId?: string }>(path.join(root, 'workforce', 'units'));
    const engineer = employees.find((item) => item.name === 'Dalia Vasquez-Orne')!;
    const selected = selectQaEngineer({ employees, positions, units }, engineer.id);
    expect(selected?.qaEngineer.name).toBe('Idris Quennell');
    expect(selected?.sameDepartment).toBe(true);
    expect(selected?.authorityGranted).toBe(true);
    expect(selected?.qaEngineer.standingAuthority).toContain(APPROVE_ENGINEERING_QA);

    // Only the explicitly granted QA Engineer holds the authority; it is never implied by role.
    const holders = employees.filter((item) => item.standingAuthority?.includes(APPROVE_ENGINEERING_QA));
    expect(holders.map((item) => item.name)).toEqual(['Idris Quennell']);

    const events = readJsonDir<{ title: string; category: string; severity: string; detail?: string }>(path.join(root, 'workforce', 'events'));
    const merged = events.find((item) => item.title.startsWith('QA-approved & merged by Idris Quennell'));
    expect(merged).toBeTruthy();
    expect(merged!.detail).toContain('nothing was pushed');
    expect(events.some((item) => /^QA iterating \(round 1\/2\)/.test(item.title))).toBe(true);
    const escalated = events.find((item) => item.title.startsWith('Escalated to Owner'));
    expect(escalated?.title).toMatch(/schemas/);
    expect(escalated?.severity).toBe('attention');
  }, 60_000);

  it('every engineering outcome references an engineer and QA Engineer who share a unit', () => {
    for (const pkg of DEMO_PACKAGES) {
      for (const outcome of pkg.engineeringOutcomes ?? []) {
        const position = (key: string) => pkg.positions.find((item) => item.key === pkg.employees.find((employee) => employee.key === key)?.positionKey);
        expect(position(outcome.assigneeKey)?.unitKey, `${pkg.id}/${outcome.key}`).toBe(position(outcome.qaKey)?.unitKey);
        expect(pkg.employees.find((item) => item.key === outcome.qaKey)?.authority).toContain(APPROVE_ENGINEERING_QA);
        expect(outcome.rounds).toBeLessThanOrEqual(outcome.maxRounds);
      }
    }
  });
});
