import { describe, expect, it } from 'vitest';
import {
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  allowedTransitions,
  evaluateTransition,
  formatTaskStatusLabel,
  normalizeTaskStatus,
} from './workflow.js';
import { evaluateFormula } from './formula.js';

describe('task workflow', () => {
  it('defines the canonical task status order and shared labels', () => {
    expect(TASK_STATUSES).toEqual([
      'inbox',
      'backlog',
      'planned',
      'in_progress',
      'blocked',
      'founder_review',
      'approved',
      'scheduled',
      'completed',
      'rejected',
      'cancelled',
      'archived',
    ]);
    expect(TASK_STATUS_LABELS.planned).toBe('Planned');
    expect(TASK_STATUS_LABELS.completed).toBe('Completed');
    expect(TASK_STATUS_LABELS.in_progress).toBe('In progress');
    expect(TASK_STATUS_LABELS.founder_review).toBe('Founder review');

    for (const status of TASK_STATUSES) {
      expect(formatTaskStatusLabel(status)).toBe(TASK_STATUS_LABELS[status]);
    }
    // Legacy aliases normalize to canonical statuses and labels
    expect(normalizeTaskStatus('done')).toBe('completed');
    expect(normalizeTaskStatus('canceled')).toBe('cancelled');
    expect(normalizeTaskStatus('')).toBe('inbox');
    expect(formatTaskStatusLabel('done')).toBe('Completed');
    expect(formatTaskStatusLabel('canceled')).toBe('Cancelled');
    expect(formatTaskStatusLabel(null)).toBe('—');
  });

  it('allows free movement between any statuses', () => {
    expect(evaluateTransition({ status: 'planned' }, 'in_progress').ok).toBe(true);
    expect(evaluateTransition({ status: 'in_progress' }, 'inbox').ok).toBe(true);
    expect(evaluateTransition({ status: 'completed' }, 'backlog').ok).toBe(true);
    expect(
      evaluateTransition(
        { status: 'in_progress', checklist: [{ done: false }], dependsOn: ['x'] },
        'completed',
        { dependencyStatus: () => 'in_progress' },
      ).ok,
    ).toBe(true);
    expect(
      evaluateTransition({ status: 'founder_review', reviewState: 'under_review' }, 'approved').ok,
    ).toBe(true);
  });

  it('rejects unknown target statuses', () => {
    const result = evaluateTransition({ status: 'inbox' }, 'not_a_status' as never);
    expect(result.ok).toBe(false);
    expect(result.reason).toContain('Unknown status');
  });

  it('exposes the allowed transition set as every other status', () => {
    const allowed = allowedTransitions('planned');
    expect(allowed).toContain('in_progress');
    expect(allowed).toContain('inbox');
    expect(allowed).not.toContain('planned');
  });
});

describe('formula engine', () => {
  it('evaluates arithmetic and precedence', () => {
    expect(evaluateFormula('1 + 2 * 3').value).toBe(7);
    expect(evaluateFormula('(1 + 2) * 3').value).toBe(9);
  });

  it('resolves field references', () => {
    expect(evaluateFormula('[Estimate] * 2', { Estimate: 4 }).value).toBe(8);
  });

  it('supports IF/AND/OR/NOT', () => {
    expect(evaluateFormula('IF([done] = TRUE, "yes", "no")', { done: true }).value).toBe('yes');
    expect(evaluateFormula('AND(TRUE, [x] > 3)', { x: 5 }).value).toBe(true);
    expect(evaluateFormula('OR(FALSE, [x] > 10)', { x: 5 }).value).toBe(false);
  });

  it('computes DATE_DIFF and IS_OVERDUE', () => {
    expect(evaluateFormula('DATE_DIFF("2026-01-10T00:00:00Z", "2026-01-01T00:00:00Z")').value).toBe(9);
    expect(evaluateFormula('IS_OVERDUE("2000-01-01T00:00:00Z")').value).toBe(true);
  });

  it('concatenates and reports errors safely', () => {
    expect(evaluateFormula('CONCAT([a], "-", [b])', { a: 'x', b: 'y' }).value).toBe('x-y');
    const bad = evaluateFormula('1 + ');
    expect(bad.ok).toBe(false);
  });

  it('never exposes JS globals', () => {
    const result = evaluateFormula('constructor');
    // Bare identifier resolves to a null field, not the JS constructor.
    expect(result.value).toBe(null);
  });
});
