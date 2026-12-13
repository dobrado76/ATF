import { describe, expect, it } from 'vitest';
import {
  checkAssert,
  failureMessage,
  prefixTitle,
  prepareCommand,
  selectPath,
  substitute,
} from '../apps/desktop/e2e/harness/scenarioEngine';

const snapshot = {
  units: [{ id: 'unit-1' }, { id: 'unit-2' }],
  tasks: [{
    id: 'task-1',
    title: 'cos-routes-to-engineer: Route panel',
    assignment: { assigneeEmployeeId: 'eng-1', lifecycle: 'delegated' },
  }],
};

describe('scenario selector', () => {
  it('reads the last item and a field match', () => {
    expect(selectPath(snapshot, 'units[-1].id')).toBe('unit-2');
    expect(selectPath(snapshot, 'tasks[id=$task].assignment.lifecycle', { task: 'task-1' })).toBe('delegated');
    expect(selectPath(snapshot, 'tasks[title=cos-routes-to-engineer: Route panel].id')).toBe('task-1');
  });

  it('substitutes captured names and prefixes a title once', () => {
    expect(substitute('$eng', { eng: 'eng-1' })).toBe('eng-1');
    expect(prefixTitle('budget-refusal', 'Over the cap')).toBe('budget-refusal: Over the cap');
    expect(prefixTitle('budget-refusal', 'budget-refusal: Over the cap')).toBe('budget-refusal: Over the cap');
    expect(prepareCommand('budget-refusal', { action: 'delegate', title: 'Over the cap', assigneeId: '$eng' }, { eng: 'eng-1' })).toEqual({
      action: 'delegate',
      title: 'budget-refusal: Over the cap',
      assigneeId: 'eng-1',
    });
  });

  it('names the step and the selector when an expectation is wrong', () => {
    const problem = checkAssert(snapshot, { path: 'tasks[id=$task].assignment.lifecycle', equals: 'completed' }, { task: 'task-1' });
    expect(problem).toContain('tasks[id=$task].assignment.lifecycle');
    expect(failureMessage('cos-routes-to-engineer', 2, problem ?? '')).toBe(
      'Scenario cos-routes-to-engineer failed at step 2: tasks[id=$task].assignment.lifecycle expected "completed" but was "delegated"',
    );
  });
});
