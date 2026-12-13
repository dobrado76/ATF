import { describe, expect, it } from 'vitest';
import { prepareTaskBriefSave } from './taskBriefEdit.js';

function baseTask(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'TASK-1',
    entityType: 'task',
    title: 'Add button X',
    status: 'planned',
    description: 'Wire the primary CTA.',
    ...overrides,
  };
}

describe('prepareTaskBriefSave', () => {
  it('allows ordinary task description edits without audit', () => {
    const existing = baseTask();
    const result = prepareTaskBriefSave({
      existing,
      next: { ...existing, description: 'Wire the secondary CTA.' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.description).toBe('Wire the secondary CTA.');
    expect(result.audit).toBeNull();
  });

  it('preserves originatingPrompt and rejects client rewrites', () => {
    const existing = baseTask({
      originatingPrompt: { text: 'Please add button X', sentAt: '2026-12-04T08:00:00.000Z' },
      assignment: { lifecycle: 'delegated', acceptanceCriteria: 'Button X renders', requesterEmployeeId: 'EMP-1' },
    });
    const result = prepareTaskBriefSave({
      existing,
      next: {
        ...existing,
        originatingPrompt: { text: 'silently rewritten', sentAt: '2099-01-01T00:00:00.000Z' },
        description: 'Revised working brief',
        assignment: { ...(existing.assignment as object), acceptanceCriteria: 'Button Y renders' },
      },
      now: '2026-12-05T01:00:00.000Z',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.originatingPrompt).toEqual(existing.originatingPrompt);
    expect(result.record.description).toBe('Revised working brief');
    expect((result.record.assignment as { acceptanceCriteria?: string }).acceptanceCriteria).toBe('Button Y renders');
    expect((result.record.assignment as { instructionRevision?: string }).instructionRevision).toBe(
      '2026-12-05T01:00:00.000Z',
    );
    expect(result.audit).toBeTruthy();
    expect(JSON.parse(result.audit!.eventDetail)).toMatchObject({
      kind: 'assignment_amended',
      source: 'task_editor',
      beforeCriteria: 'Button X renders',
      afterCriteria: 'Button Y renders',
      beforeDescription: 'Wire the primary CTA.',
      afterDescription: 'Revised working brief',
    });
  });

  it('refuses material brief edits while executing and offers Stop and amend', () => {
    const existing = baseTask({
      assignment: { lifecycle: 'executing', acceptanceCriteria: 'Button X renders' },
    });
    const result = prepareTaskBriefSave({
      existing,
      next: {
        ...existing,
        assignment: { ...(existing.assignment as object), acceptanceCriteria: 'Button Y renders' },
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('task_running');
    expect(result.offerStopAndAmend).toBe(true);
    expect(result.message).toMatch(/Stop and amend/i);
  });

  it('refuses awaiting_review brief edits as not amendable', () => {
    const existing = baseTask({
      assignment: { lifecycle: 'awaiting_review', acceptanceCriteria: 'Button X renders' },
    });
    const result = prepareTaskBriefSave({
      existing,
      next: { ...existing, description: 'Changed after the run' },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe('not_amendable');
  });

  it('allows criteria-only edits on delegated assignments with audit', () => {
    const existing = baseTask({
      assignment: { lifecycle: 'delegated', acceptanceCriteria: 'Old criteria', assigneeEmployeeId: 'EMP-2' },
    });
    const result = prepareTaskBriefSave({
      existing,
      next: {
        ...existing,
        assignment: { ...(existing.assignment as object), acceptanceCriteria: 'New criteria' },
      },
      now: '2026-12-05T02:00:00.000Z',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.audit?.eventTitle).toContain('Add button X');
    expect((result.record.assignment as { acceptanceCriteria?: string }).acceptanceCriteria).toBe('New criteria');
  });

  it('skips audit when only non-brief fields change', () => {
    const existing = baseTask({
      assignment: { lifecycle: 'planned', acceptanceCriteria: 'Keep me' },
    });
    const result = prepareTaskBriefSave({
      existing,
      next: { ...existing, priority: 'critical', title: 'Add button X (urgent)' },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.audit).toBeNull();
    expect(result.record.title).toBe('Add button X (urgent)');
  });
});
