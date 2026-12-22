import { describe, expect, it } from 'vitest';
import {
  formatWorkLogJson,
  formatWorkLogMarkdown,
  normalizeActivityJournalEntry,
  queryWorkLog,
  type WorkLogSourceSnapshot,
} from './workLog.js';
import { makeQaLoopEvidence, makeQaPassEvidence } from './index.js';

function makeSnapshot(): WorkLogSourceSnapshot {
  return {
    now: '2026-12-03T12:00:00.000Z',
    units: [
      { id: 'UNIT-ENG', title: 'Engineering', organizationId: 'ORG-1', status: 'active' },
      { id: 'UNIT-MKT', title: 'Marketing', organizationId: 'ORG-1', status: 'active' },
    ],
    positions: [
      { id: 'POS-ENG', title: 'Software Engineer', organizationId: 'ORG-1', unitId: 'UNIT-ENG', status: 'active' },
      { id: 'POS-QA', title: 'QA Engineer', organizationId: 'ORG-1', unitId: 'UNIT-ENG', status: 'active' },
      { id: 'POS-MKT', title: 'Marketing Lead', organizationId: 'ORG-1', unitId: 'UNIT-MKT', status: 'active' },
    ],
    employees: [
      {
        id: 'EMP-ALICE',
        name: 'Alice Chen',
        title: 'Software Engineer',
        organizationId: 'ORG-1',
        positionId: 'POS-ENG',
        unitId: 'UNIT-ENG',
        actorKind: 'virtual',
        status: 'active',
      },
      {
        id: 'EMP-QA',
        name: 'Quade Patel',
        title: 'QA Engineer',
        organizationId: 'ORG-1',
        positionId: 'POS-QA',
        unitId: 'UNIT-ENG',
        actorKind: 'virtual',
        status: 'active',
      },
      {
        id: 'EMP-DISABLED',
        name: 'Samira Okafor',
        title: 'Marketing Lead',
        organizationId: 'ORG-1',
        positionId: 'POS-MKT',
        unitId: 'UNIT-MKT',
        actorKind: 'virtual',
        status: 'disabled',
      },
    ],
    tasks: [
      // 1. QA auto-approved (5 days ago)
      {
        id: 'MMG-TASK-QA1',
        title: 'Harden save writer atomic rename',
        description: 'Ensure save files write to temp and rename atomically.',
        status: 'completed',
        priority: 'high',
        createdAt: '2026-11-27T09:00:00.000Z',
        completedAt: '2026-11-28T15:00:00.000Z',
        assignment: {
          lifecycle: 'completed',
          workKind: 'software',
          assigneeEmployeeId: 'EMP-ALICE',
          acceptanceCriteria: 'Atomic replace with passing unit test.',
          outputRefs: ['wf/harden-save-writer', 'MMG-DELIV-001'],
          inputRefs: ['docs/save-spec.md'],
          workSpecId: 'WS-100',
          evidence: [
            makeQaPassEvidence('EMP-QA', 'Quade Patel', 'All save writer tests pass.'),
            makeQaLoopEvidence({
              state: 'auto_merged',
              round: 2,
              maxRounds: 2,
              detail: 'Verified atomic replace in round 2.',
              verifiedCriteria: ['Atomic replace with passing unit test.'],
            }),
            { kind: 'commit', ref: 'a1b2c3d4', note: 'Atomic rename implementation' },
          ],
        },
      },
      // 2. Owner approved & merged (20 days ago)
      {
        id: 'MMG-TASK-OWN1',
        title: 'Add OAuth token refresh policy',
        status: 'completed',
        createdAt: '2026-11-12T10:00:00.000Z',
        completedAt: '2026-11-13T16:00:00.000Z',
        assignment: {
          lifecycle: 'completed',
          workKind: 'software',
          assigneeEmployeeId: 'EMP-ALICE',
          outputRefs: ['wf/oauth-refresh'],
        },
      },
      // 3. Discarded by disabled employee (60 days ago)
      {
        id: 'MMG-TASK-DISC1',
        title: 'Draft autumn teaser campaign',
        status: 'cancelled',
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-04T11:00:00.000Z',
        assignment: {
          lifecycle: 'canceled',
          workKind: 'marketing',
          assigneeEmployeeId: 'EMP-DISABLED',
        },
      },
      // 4. Failed by former (deleted) employee (200 days ago)
      {
        id: 'MMG-TASK-FAIL1',
        title: 'Migrate legacy analytics exporter',
        status: 'blocked',
        createdAt: '2026-05-10T08:00:00.000Z',
        updatedAt: '2026-05-17T12:00:00.000Z',
        assignment: {
          lifecycle: 'failed',
          workKind: 'operations',
          assigneeEmployeeId: 'EMP-FORMER-99',
          blockedReason: 'Remote API credentials expired.',
        },
      },
      // 5. Open active task (1 day ago)
      {
        id: 'MMG-TASK-OPEN1',
        title: 'Build Workforce Work Log tab',
        status: 'in_progress',
        createdAt: '2026-12-02T09:00:00.000Z',
        updatedAt: '2026-12-02T14:00:00.000Z',
        assignment: {
          lifecycle: 'executing',
          workKind: 'software',
          assigneeEmployeeId: 'EMP-ALICE',
        },
      },
      // 6. Plain non-workforce task (must be ignored by Work Log)
      {
        id: 'MMG-TASK-PLAIN',
        title: 'Personal reminder without assignment',
        status: 'completed',
      },
    ],
    executions: [
      {
        id: 'MMG-WFEXEC-1',
        title: 'Implement save writer guard',
        organizationId: 'ORG-1',
        assignmentTaskId: 'MMG-TASK-QA1',
        employeeId: 'EMP-ALICE',
        providerId: 'copilot',
        modelId: 'sonnet',
        processState: 'completed',
        liveVerified: true,
        createdAt: '2026-11-27T10:00:00.000Z',
        usage: { localMs: 42_000, tokens: 12000, reportedCost: 0.14 },
        evidenceRefs: ['wf/harden-save-writer'],
      },
      {
        id: 'MMG-WFEXEC-2',
        title: 'QA round 2 verification',
        organizationId: 'ORG-1',
        assignmentTaskId: 'MMG-TASK-QA1',
        employeeId: 'EMP-QA',
        providerId: 'copilot',
        modelId: 'sonnet',
        processState: 'completed',
        liveVerified: true,
        createdAt: '2026-11-28T14:00:00.000Z',
        usage: { localMs: 18_000, tokens: 4500, reportedCost: 0.05 },
      },
      {
        id: 'MMG-WFEXEC-3',
        title: 'Run analytics migration',
        organizationId: 'ORG-1',
        assignmentTaskId: 'MMG-TASK-FAIL1',
        employeeId: 'EMP-FORMER-99',
        providerId: 'anthropic',
        processState: 'failed',
        liveVerified: false,
        createdAt: '2026-05-17T11:00:00.000Z',
      },
    ],
    events: [
      {
        id: 'MMG-WFEVT-1',
        title: 'QA iterating (round 1/2): Quade Patel sent findings back',
        organizationId: 'ORG-1',
        at: '2026-11-28T10:00:00.000Z',
        category: 'decision',
        actorEmployeeId: 'EMP-QA',
        assignmentTaskId: 'MMG-TASK-QA1',
      },
      {
        id: 'MMG-WFEVT-2',
        title: 'QA-approved & merged by Quade Patel: 2 file(s) into local main (not pushed).',
        organizationId: 'ORG-1',
        at: '2026-11-28T15:00:00.000Z',
        category: 'decision',
        actorEmployeeId: 'EMP-QA',
        assignmentTaskId: 'MMG-TASK-QA1',
        detail: JSON.stringify({
          kind: 'qa_auto_merge',
          qaEmployeeId: 'EMP-QA',
          qaName: 'Quade Patel',
          qaSummary: 'Verified atomic replace in round 2.',
          files: ['src/save.ts', 'src/save.test.ts'],
          pushed: false,
        }),
      },
      {
        id: 'MMG-WFEVT-3',
        title: 'Owner approved & merged OAuth token refresh policy',
        organizationId: 'ORG-1',
        at: '2026-11-13T16:00:00.000Z',
        category: 'decision',
        actorEmployeeId: 'EMP-ALICE',
        assignmentTaskId: 'MMG-TASK-OWN1',
      },
      {
        id: 'MMG-WFEVT-4',
        title: 'Noisy terminal output',
        organizationId: 'ORG-1',
        at: '2026-11-28T11:00:00.000Z',
        category: 'agent_activity',
        confidentiality: 'technical',
        assignmentTaskId: 'MMG-TASK-QA1',
      },
    ],
    decisions: [
      {
        id: 'dec-approved-MMG-TASK-OWN1',
        createdAt: '2026-11-13T16:00:00.000Z',
        updatedAt: '2026-11-13T16:00:00.000Z',
        employeeId: 'EMP-ALICE',
        problem: 'Add OAuth token refresh policy',
        options: [],
        criteria: ['Token refresh rotates safely'],
        recommendation: 'Owner reviewed security diff and merged into local main.',
        evidence: ['Changed: src/auth/refresh.ts'],
        uncertainties: [],
        jevUsed: false,
        outcome: 'Owner approved and merged 1 file into local main.',
      },
    ],
    activityJournal: [
      {
        id: 'J-1',
        at: '2026-11-28T15:05:00.000Z',
        kind: 'deliverable_accepted',
        title: 'Save writer deliverable accepted',
        workSpecId: 'WS-100',
        deliverableId: 'MMG-DELIV-001',
      },
    ],
  };
}

describe('queryWorkLog', () => {
  it('projects assignment tasks with executions, QA, decisions, git, attachments, and stats', () => {
    const res = queryWorkLog(makeSnapshot());
    expect(res.totalAll).toBe(5);
    expect(res.totalMatched).toBe(5);
    expect(res.entries.map((e) => e.taskId)).toEqual([
      'MMG-TASK-OPEN1',
      'MMG-TASK-QA1',
      'MMG-TASK-OWN1',
      'MMG-TASK-DISC1',
      'MMG-TASK-FAIL1',
    ]);

    expect(res.stats.total).toBe(5);
    expect(res.stats.completed).toBe(2);
    expect(res.stats.autoApproved).toBe(1);
    expect(res.stats.approved).toBe(1);
    expect(res.stats.discarded).toBe(1);
    expect(res.stats.failed).toBe(1);
    expect(res.stats.open).toBe(1);
    expect(res.stats.liveVerifiedCount).toBe(1);
    expect(res.stats.totalExecutions).toBe(3);

    const qaEntry = res.entries.find((e) => e.taskId === 'MMG-TASK-QA1')!;
    expect(qaEntry.outcome).toBe('auto_approved');
    expect(qaEntry.executions.count).toBe(2);
    expect(qaEntry.executions.totalLocalMs).toBe(60_000);
    expect(qaEntry.executions.liveVerified).toBe(true);
    expect(qaEntry.qa.status).toBe('auto_merged');
    expect(qaEntry.qa.rounds).toBe(2);
    expect(qaEntry.qa.qaEmployeeLabel).toBe('Quade Patel');
    expect(qaEntry.git.branch).toBe('wf/harden-save-writer');
    expect(qaEntry.git.commits).toEqual(['a1b2c3d4']);
    expect(qaEntry.git.changedFiles).toEqual(['src/save.ts', 'src/save.test.ts']);
    expect(qaEntry.deliverableIds).toEqual(['MMG-DELIV-001']);
    expect(qaEntry.attachments.some((a) => a.kind === 'input' && a.ref === 'docs/save-spec.md')).toBe(true);
    // Technical agent_activity noise is excluded from timeline
    expect(qaEntry.timeline.some((t) => t.id === 'MMG-WFEVT-4')).toBe(false);
    // Activity journal entry linked via workSpecId appears on timeline
    expect(qaEntry.timeline.some((t) => t.kind === 'journal')).toBe(true);
  });

  it('labels disabled and former (deleted) employees cleanly and includes them in facets', () => {
    const res = queryWorkLog(makeSnapshot());
    const disabled = res.entries.find((e) => e.taskId === 'MMG-TASK-DISC1')!;
    expect(disabled.assigneeStatus).toBe('disabled');
    expect(disabled.assigneeLabel).toContain('(disabled)');

    const former = res.entries.find((e) => e.taskId === 'MMG-TASK-FAIL1')!;
    expect(former.assigneeStatus).toBe('former');
    expect(former.assigneeLabel).toBe('EMP-FORMER-99 (former)');

    expect(res.facets.employees.some((e) => e.id === 'EMP-FORMER-99' && e.status === 'former')).toBe(true);
    expect(res.facets.employees.some((e) => e.id === 'EMP-DISABLED' && e.status === 'disabled')).toBe(true);
  });

  it('filters by date presets, custom date range, employee, department, workKind, outcome, and search', () => {
    const snap = makeSnapshot();

    const last7d = queryWorkLog(snap, { datePreset: '7d' });
    expect(last7d.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-OPEN1', 'MMG-TASK-QA1']);
    expect(last7d.stats.total).toBe(2);

    const last30d = queryWorkLog(snap, { datePreset: '30d' });
    expect(last30d.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-OPEN1', 'MMG-TASK-QA1', 'MMG-TASK-OWN1']);

    const custom = queryWorkLog(snap, { datePreset: 'custom', from: '2026-10-01', to: '2026-11-15' });
    expect(custom.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-OWN1', 'MMG-TASK-DISC1']);

    const completedAll = queryWorkLog(snap, { outcome: 'completed' });
    expect(completedAll.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-QA1', 'MMG-TASK-OWN1']);

    const onlyAuto = queryWorkLog(snap, { outcome: 'auto_approved' });
    expect(onlyAuto.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-QA1']);

    const byDept = queryWorkLog(snap, { unitId: 'UNIT-MKT' });
    expect(byDept.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-DISC1']);

    const byFormer = queryWorkLog(snap, { employeeId: 'EMP-FORMER-99' });
    expect(byFormer.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-FAIL1']);

    const bySearch = queryWorkLog(snap, { query: 'oauth security' });
    expect(bySearch.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-OWN1']);
  });

  it('supports oldest-first sorting and pagination without altering summary stats', () => {
    const snap = makeSnapshot();
    const page1 = queryWorkLog(snap, { sort: 'oldest', offset: 0, limit: 2 });
    expect(page1.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-FAIL1', 'MMG-TASK-DISC1']);
    expect(page1.hasMore).toBe(true);
    expect(page1.totalMatched).toBe(5);
    expect(page1.stats.total).toBe(5);

    const page2 = queryWorkLog(snap, { sort: 'oldest', offset: 2, limit: 3 });
    expect(page2.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-OWN1', 'MMG-TASK-QA1', 'MMG-TASK-OPEN1']);
    expect(page2.hasMore).toBe(false);
  });

  it('formats Markdown and JSON exports cleanly for the active filtered view', () => {
    const filtered = queryWorkLog(makeSnapshot(), { unitId: 'UNIT-ENG', datePreset: '30d' });
    const md = formatWorkLogMarkdown(filtered, { organizationName: 'Emberforge', generatedAt: '2026-12-03T12:00:00.000Z' });
    expect(md).toContain('# Workforce Work Log — Emberforge');
    expect(md).toContain('Total matched:** 3');
    expect(md).toContain('Harden save writer atomic rename');
    expect(md).not.toContain('Draft autumn teaser campaign');

    const jsonText = formatWorkLogJson(filtered, { organizationName: 'Emberforge' });
    const parsed = JSON.parse(jsonText) as { schema: string; totalMatched: number; entries: unknown[] };
    expect(parsed.schema).toBe('mcc.workforce-work-log-export');
    expect(parsed.totalMatched).toBe(3);
    expect(parsed.entries).toHaveLength(3);
  });

  it('normalizes canonical ActivityJournalEntry records and joins them onto tasks via relatedRefs/evidenceRefs', () => {
    const canonicalEntry = {
      id: 'ACT-01',
      sourceKey: 'deliverable:MMG-DELIV-900',
      category: 'deliverable',
      type: 'deliverable_accepted',
      at: '2026-11-13T16:30:00.000Z',
      libraryId: 'MMG-LIB-1',
      actorId: 'EMP-ALICE',
      sourceSystem: 'deliverablesService',
      deliverableId: 'MMG-DELIV-900',
      relatedRefs: ['MMG-TASK-OWN1'],
      title: 'OAuth refresh policy accepted as deliverable',
      description: 'Deliverable recorded after owner review.',
      outcome: 'Accepted with security sign-off',
      evidenceRefs: ['MMG-DELIV-900', 'dec-approved-MMG-TASK-OWN1'],
    };

    const normalized = normalizeActivityJournalEntry(canonicalEntry);
    expect(normalized).toEqual({
      id: 'ACT-01',
      at: '2026-11-13T16:30:00.000Z',
      kind: 'deliverable_accepted',
      title: 'OAuth refresh policy accepted as deliverable',
      summary: 'Accepted with security sign-off',
      actor: 'EMP-ALICE',
      taskId: 'MMG-TASK-OWN1',
      deliverableId: 'MMG-DELIV-900',
      refs: ['MMG-TASK-OWN1', 'MMG-DELIV-900', 'dec-approved-MMG-TASK-OWN1'],
    });

    const snap = makeSnapshot();
    const res = queryWorkLog({ ...snap, activityJournal: [normalized!] });
    const ownTask = res.entries.find((e) => e.taskId === 'MMG-TASK-OWN1')!;
    expect(ownTask.deliverableIds).toContain('MMG-DELIV-900');
    const journalTimeline = ownTask.timeline.find((t) => t.id === 'journal-ACT-01');
    expect(journalTimeline).toBeTruthy();
    expect(journalTimeline!.title).toBe('OAuth refresh policy accepted as deliverable');
    expect(journalTimeline!.detail).toBe('Accepted with security sign-off');
    expect(journalTimeline!.actorLabel).toBe('EMP-ALICE');
  });

  it('projects originatingPrompt text and attachments with kind prompt_attachment and indexes them for search', () => {
    const snap = makeSnapshot();
    snap.tasks = [
      ...snap.tasks,
      {
        id: 'MMG-TASK-PROMPT1',
        title: 'Fix sidebar spacing on narrow viewports',
        status: 'in_progress',
        createdAt: '2026-12-03T09:00:00.000Z',
        assignment: {
          lifecycle: 'accepted',
          workKind: 'software',
          assigneeEmployeeId: 'EMP-ALICE',
          acceptanceCriteria: 'No overlapping icons below 960px',
        },
        originatingPrompt: {
          text: 'Hey Chief, please fix the cramped chartreuse sidebar badge shown in this screenshot.',
          sentAt: '2026-12-03T08:59:30.000Z',
          employeeId: 'EMP-ALICE',
          attachments: [
            {
              id: 'catt_screenshot_01',
              name: 'sidebar-bug.png',
              kind: 'image',
              mimeType: 'image/png',
              byteSize: 4096,
            },
          ],
        },
      },
    ];

    const res = queryWorkLog(snap, { query: 'chartreuse' });
    expect(res.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-PROMPT1']);
    const entry = res.entries[0]!;
    expect(entry.originatingPrompt?.text).toContain('chartreuse sidebar badge');
    expect(entry.originatingPrompt?.sentAt).toBe('2026-12-03T08:59:30.000Z');
    expect(entry.originatingPrompt?.attachments).toHaveLength(1);
    expect(entry.attachments).toContainEqual(
      expect.objectContaining({
        kind: 'prompt_attachment',
        ref: 'catt_screenshot_01',
        label: 'sidebar-bug.png',
      }),
    );

    const md = formatWorkLogMarkdown(res);
    expect(md).toContain('Original request:');
    expect(md).toContain('chartreuse sidebar badge');
  });

  it('backfills originatingPrompt from unambiguous conversation instruction events without mutating tasks', () => {
    const snap = makeSnapshot();
    const legacyTask = {
      id: 'MMG-TASK-LEGACY1',
      title: 'Delegated button alignment fix',
      status: 'in_progress',
      createdAt: '2026-12-03T10:05:00.000Z',
      assignment: {
        lifecycle: 'delegated' as const,
        workKind: 'software' as const,
        assigneeEmployeeId: 'EMP-ALICE',
      },
    };
    snap.tasks = [legacyTask];
    snap.events = [
      {
        id: 'EV-INSTR-1',
        organizationId: 'ORG-1',
        at: '2026-12-03T10:04:00.000Z',
        category: 'instruction',
        title: 'Please align the tangerine export button in Work Log',
        actorEmployeeId: 'EMP-ALICE',
        correlationId: 'conv-chief-1',
        detail: JSON.stringify({
          attachments: [{ id: 'catt_legacy_img', name: 'export-btn.png', kind: 'image' }],
        }),
      },
      {
        id: 'EV-CREATE-1',
        organizationId: 'ORG-1',
        at: '2026-12-03T10:05:00.000Z',
        category: 'objective_created',
        title: 'Assignment from Chief: Delegated button alignment fix',
        actorEmployeeId: 'EMP-ALICE',
        assignmentTaskId: 'MMG-TASK-LEGACY1',
        correlationId: 'conv-chief-1',
      },
    ];

    const res = queryWorkLog(snap, { query: 'tangerine' });
    expect(res.entries.map((e) => e.taskId)).toEqual(['MMG-TASK-LEGACY1']);
    expect(res.entries[0]!.originatingPrompt?.text).toBe('Please align the tangerine export button in Work Log');
    expect(res.entries[0]!.attachments).toContainEqual(
      expect.objectContaining({ kind: 'prompt_attachment', ref: 'catt_legacy_img' }),
    );
    // Original task object was not mutated
    expect('originatingPrompt' in legacyTask).toBe(false);
  });
});
