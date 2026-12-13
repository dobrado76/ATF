import { describe, expect, it } from 'vitest';
import {
  chatBubbleRole,
  systemBubbleClassName,
  systemBubbleIntent,
  systemBubbleLabel,
  workforceBubbleClassName,
  workforceBubbleHeader,
} from './systemBubblePresentation.js';

describe('systemBubblePresentation', () => {
  it('maps core system categories to honest labels (never forced to Status)', () => {
    expect(systemBubbleLabel('status')).toBe('Status');
    expect(systemBubbleLabel('objective_created')).toBe('Assignment');
    expect(systemBubbleLabel('decision')).toBe('Decision');
    expect(systemBubbleLabel('blocker')).toBe('Blocker');
    expect(systemBubbleLabel('assignment_amended')).toBe('Amended');
  });

  it('maps rarer chat-visible kinds to short plain names, never snake_case', () => {
    expect(systemBubbleLabel('delegation')).toBe('Delegation');
    expect(systemBubbleLabel('completion')).toBe('Completed');
    expect(systemBubbleLabel('proposal')).toBe('Proposal');
    expect(systemBubbleLabel('exception')).toBe('Exception');
    expect(systemBubbleLabel('approval_required')).toBe('Approval');
    expect(systemBubbleLabel('objective_created')).not.toMatch(/_/);
    expect(systemBubbleLabel('some_future_kind')).toBe('Status');
    expect(systemBubbleLabel('some_future_kind')).not.toMatch(/_/);
  });

  it('keeps You / employee reply headers unchanged', () => {
    expect(chatBubbleRole('instruction')).toBe('you');
    expect(chatBubbleRole('reply')).toBe('them');
    expect(chatBubbleRole('assistant_message')).toBe('them');
    expect(chatBubbleRole('decision')).toBe('system');
    expect(workforceBubbleHeader('instruction', 'Softeng')).toBe('You');
    expect(workforceBubbleHeader('reply', 'Softeng')).toBe('Softeng');
    expect(workforceBubbleHeader('objective_created', 'Softeng')).toBe('Assignment');
  });

  it('maps the four primary intents plus muted secondary', () => {
    expect(systemBubbleIntent('status')).toBe('status');
    expect(systemBubbleIntent('objective_created')).toBe('assignment');
    expect(systemBubbleIntent('decision')).toBe('decision');
    expect(systemBubbleIntent('blocker')).toBe('blocker');
    expect(systemBubbleIntent('assignment_amended')).toBe('secondary');
    expect(systemBubbleIntent('delegation')).toBe('secondary');
    expect(systemBubbleIntent('unknown_thing')).toBe('status');
  });

  it('emits CSS class modifiers for the four intents (not one wash for all)', () => {
    expect(systemBubbleClassName('status')).toBe('is-status');
    expect(systemBubbleClassName('objective_created')).toBe('is-assignment');
    expect(systemBubbleClassName('decision')).toBe('is-decision');
    expect(systemBubbleClassName('blocker')).toBe('is-blocker');
    expect(systemBubbleClassName('proposal')).toBe('is-system-secondary');
    expect(workforceBubbleClassName('instruction')).toBe('is-you');
    expect(workforceBubbleClassName('reply')).toBe('is-them');
    expect(workforceBubbleClassName('blocker')).toBe('is-blocker');
  });
});
