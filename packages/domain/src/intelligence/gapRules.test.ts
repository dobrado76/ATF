import { describe, it, expect } from 'vitest';
import { computeRecommendations, summarizeRecommendations } from './gapRules.js';

describe('gap-rule engine', () => {
  const now = '2026-07-12T00:00:00.000Z';

  it('flags overdue tasks with a reason and open action', () => {
    const recs = computeRecommendations({
      now,
      entities: [
        { id: 't1', entityType: 'task', title: 'Late', status: 'in_progress', dueAt: '2026-07-01T00:00:00.000Z' },
        { id: 't2', entityType: 'task', title: 'Fine', status: 'in_progress', dueAt: '2026-08-01T00:00:00.000Z' },
        { id: 't3', entityType: 'task', title: 'Done', status: 'completed', dueAt: '2026-07-01T00:00:00.000Z' },
      ],
      coverage: [],
      findings: [],
    });
    const overdue = recs.filter((r) => r.id.startsWith('overdue:'));
    expect(overdue).toHaveLength(1);
    expect(overdue[0]!.entityId).toBe('t1');
    expect(overdue[0]!.reason).toContain('2026-07-01');
  });

  it('turns missing coverage into create_task recommendations with a draft', () => {
    const recs = computeRecommendations({
      now,
      entities: [{ id: 'a1', entityType: 'asset', title: 'Paper', ipId: 'ip1' }],
      coverage: [
        { assetId: 'a1', kind: 'publication', expectation: 'zenodo', state: 'missing', evidence: 'none' },
      ],
      findings: [],
    });
    const cov = recs.find((r) => r.category === 'coverage')!;
    expect(cov.action.type).toBe('create_task');
    expect(cov.action.taskDraft?.assetId).toBe('a1');
    expect(cov.action.taskDraft?.ipId).toBe('ip1');
  });

  it('sorts by severity and summarises counts', () => {
    const recs = computeRecommendations({
      now,
      entities: [
        { id: 't1', entityType: 'task', status: 'in_progress', priority: 'critical', dueAt: '2026-01-01T00:00:00.000Z' },
        { id: 'p1', entityType: 'project', health: 'at_risk' },
        { id: 'r1', entityType: 'task', status: 'founder_review' },
      ],
      coverage: [],
      findings: [{ severity: 'critical', code: 'malformed_json', message: 'bad', path: 'x' }],
    });
    expect(recs[0]!.severity).toBe('critical');
    const summary = summarizeRecommendations(recs);
    expect(summary.total).toBe(recs.length);
    expect(summary.bySeverity.critical).toBeGreaterThanOrEqual(1);
  });
});
