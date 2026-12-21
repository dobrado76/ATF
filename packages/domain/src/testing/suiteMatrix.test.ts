import { describe, expect, it } from 'vitest';
import { applyJobToCase, expandSuiteMatrix } from './suiteMatrix.js';
import type { TestCase, TestSuiteJob } from './types.js';

function makeCase(id: string, command: string): TestCase {
  return {
    id,
    title: id,
    folder: 'Smoke',
    kind: 'cli',
    tier: 'algorithmic',
    priority: 'high',
    status: 'active',
    command,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const jobs: TestSuiteJob[] = [
  { id: 'j1', name: 'House A', variables: { drawing: 'a.dwg' } },
  { id: 'j2', name: 'House B', variables: { drawing: 'b.dwg' } },
];

describe('suite matrix', () => {
  it('runs every case once when there are no jobs', () => {
    const matrix = expandSuiteMatrix([makeCase('c1', 'x'), makeCase('c2', 'y')], undefined);
    expect(matrix).toHaveLength(2);
    expect(matrix.every((m) => m.job === undefined)).toBe(true);
  });

  it('runs every case on every job', () => {
    const matrix = expandSuiteMatrix([makeCase('c1', 'x'), makeCase('c2', 'y')], jobs);
    expect(matrix).toHaveLength(4);
    expect(matrix.map((m) => `${m.job?.name}:${m.testCase.id}`)).toEqual([
      'House A:c1',
      'House A:c2',
      'House B:c1',
      'House B:c2',
    ]);
  });

  it('fills job variables and names the result after the job', () => {
    const applied = applyJobToCase(makeCase('c1', 'check {{drawing}} {{other}}'), jobs[0]!);
    expect(applied.command).toBe('check a.dwg {{other}}');
    expect(applied.title).toBe('c1 [House A]');
  });
});
