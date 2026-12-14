import { describe, expect, it } from 'vitest';
import type { WorkforceSnapshot } from './engine.js';
import {
  assignmentTitlesOverlap,
  normalizeAssignmentTitle,
  parseAssignmentBlocks,
  planAssignmentBlockDelivery,
  resolveAssigneeFromText,
  resolveCtoAssignmentBlock,
} from './ctoAssignmentBlocks.js';

function makeSnapshot(tasks: WorkforceSnapshot['tasks']): WorkforceSnapshot {
  return {
    organizationId: 'ORG-1',
    units: [],
    positions: [
      { id: 'POS-1', title: 'Software Engineer', unitId: 'UNIT-1', organizationId: 'ORG-1', status: 'active', templateKey: 'software_engineer' },
      { id: 'POS-2', title: 'Chief of Staff', unitId: 'UNIT-2', organizationId: 'ORG-1', status: 'active', templateKey: 'chief_of_staff' },
      { id: 'POS-3', title: 'Knowledge Curator', unitId: 'UNIT-3', organizationId: 'ORG-1', status: 'active', templateKey: 'knowledge_curator' },
    ],
    employees: [
      { id: 'EMP-ENG', title: 'Software Engineer', name: 'Softeng', organizationId: 'ORG-1', positionId: 'POS-1', unitId: 'UNIT-1', status: 'active' },
      { id: 'EMP-COS', title: 'Chief of Staff', name: 'Cosner', organizationId: 'ORG-1', positionId: 'POS-2', unitId: 'UNIT-2', status: 'active' },
      { id: 'MMG-EMP-01M6GJQ2XP94D8ZMTCNTQ2Z6AX', title: 'Knowledge Curator', name: 'Knorator', organizationId: 'ORG-1', positionId: 'POS-3', unitId: 'UNIT-3', status: 'active' },
    ],
    teams: [],
    tasks,
    executions: [],
    events: [],
    intents: [],
    budgets: [],
    proposals: [],
    decisions: [],
    templates: [],
    authorities: [],
    conversations: [],
  } as unknown as WorkforceSnapshot;
}

const DRAG_TITLE = 'Add drag-handle reorder for Assignments queue and stack secondary actions on a second row';

describe('parseAssignmentBlocks', () => {
  it('parses Title + body and optional TaskId / Amend lines', () => {
    const blocks = parseAssignmentBlocks(`
Here you go.

\`\`\`assignment
TaskId: MMG-TASK-ABC
Title: ${DRAG_TITLE}
Pin executing at queue head; secondary actions on a second row.
\`\`\`

\`\`\`assignment
Amend: MMG-TASK-XYZ
Title: Fix phone offline banner
Clear false offline when home responds.
\`\`\`
`);
    expect(blocks).toEqual([
      {
        taskId: 'MMG-TASK-ABC',
        title: DRAG_TITLE,
        detail: 'Pin executing at queue head; secondary actions on a second row.',
      },
      {
        taskId: 'MMG-TASK-XYZ',
        title: 'Fix phone offline banner',
        detail: 'Clear false offline when home responds.',
      },
    ]);
  });

  it('ignores blank or placeholder TaskId lines without swallowing the next line', () => {
    const blocks = parseAssignmentBlocks(`
\`\`\`assignment
Title: Tasks grouped view — collapsible status bands; Completed collapsed by default
TaskId:
Assignee: Software Engineer (MMG-EMP-01M79X5R236N1N6F7EGPQR88TC)
Acceptance criteria: Status bands collapse and expand cleanly.
\`\`\`

\`\`\`assignment
Title: Don't show Waiting for you / Verify while QA is still processing
TaskId: (new)
Acceptance criteria: Wait until QA finishes before showing Verify.
\`\`\`
`);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.taskId).toBeUndefined();
    expect(blocks[0]?.title).toBe('Tasks grouped view — collapsible status bands; Completed collapsed by default');
    expect(blocks[0]?.assigneeText).toBe('Software Engineer (MMG-EMP-01M79X5R236N1N6F7EGPQR88TC)');
    expect(blocks[0]?.detail).not.toMatch(/^Assignee:/m);
    expect(blocks[0]?.detail).toContain('Acceptance criteria: Status bands collapse and expand cleanly.');
    expect(blocks[1]?.taskId).toBeUndefined();
    expect(blocks[1]?.title).toBe("Don't show Waiting for you / Verify while QA is still processing");
  });

  it('extracts wiki→Knorator Assignee metadata from Cosner blocks (Milo delivery shape)', () => {
    const blocks = parseAssignmentBlocks(`
\`\`\`assignment
Title: Draft and publish internal wiki article — My cat Milo
Assignee: Knorator · Knowledge Curator (MMG-EMP-01M6GJQ2XP94D8ZMTCNTQ2Z6AX)
Priority: high
AcceptanceCriteria: |
  Create a wiki article about Milo via the Knowledge Curator proposal path.
\`\`\`
`);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.assigneeText).toBe('Knorator · Knowledge Curator (MMG-EMP-01M6GJQ2XP94D8ZMTCNTQ2Z6AX)');
    expect(blocks[0]?.detail).toContain('AcceptanceCriteria');
    expect(blocks[0]?.detail).not.toMatch(/^Assignee:/m);
  });

  it('parses JSON object assignment blocks so task titles never become "{"', () => {
    const blocks = parseAssignmentBlocks(`
\`\`\`assignment
{
  "taskId": "MMG-TASK-JSON1",
  "title": "Support JSON assignment blocks",
  "assignee": "Softeng · Software Engineer (EMP-ENG)",
  "description": "Parse JSON payloads inside assignment fences.",
  "acceptanceCriteria": [
    "Extract title, taskId, assigneeText, and detail",
    "Never emit '{' as a task title"
  ],
  "priority": "high"
}
\`\`\`
`);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({
      taskId: 'MMG-TASK-JSON1',
      title: 'Support JSON assignment blocks',
      assigneeText: 'Softeng · Software Engineer (EMP-ENG)',
      detail: [
        'Parse JSON payloads inside assignment fences.',
        'Acceptance Criteria:\n- Extract title, taskId, assigneeText, and detail\n- Never emit \'{\' as a task title',
        'Priority: high',
      ].join('\n\n'),
    });
  });

  it('supports JSON assignee objects, separate assigneeId, placeholder taskId, and assignment json fences', () => {
    const blocks = parseAssignmentBlocks(`
\`\`\`assignment json
{
  "Title": "Draft internal wiki page",
  "TaskId": "(new)",
  "Assignee": {
    "name": "Knorator",
    "title": "Knowledge Curator",
    "id": "MMG-EMP-01M6GJQ2XP94D8ZMTCNTQ2Z6AX"
  },
  "detail": "Create a concise article for the vault.",
}
\`\`\`

\`\`\`assignment
{
  "task_title": "Fix status badge",
  "task_id": null,
  "assignee_name": "Softeng",
  "assignee_employee_id": "EMP-ENG",
  "instructions": "Align status pill padding."
}
\`\`\`
`);
    expect(blocks).toEqual([
      {
        title: 'Draft internal wiki page',
        assigneeText: 'Knorator · Knowledge Curator (MMG-EMP-01M6GJQ2XP94D8ZMTCNTQ2Z6AX)',
        detail: 'Create a concise article for the vault.',
      },
      {
        title: 'Fix status badge',
        assigneeText: 'Softeng (EMP-ENG)',
        detail: 'Align status pill padding.',
      },
    ]);
  });

  it('parses JSON arrays and wrapper objects of assignments', () => {
    const blocks = parseAssignmentBlocks(`
\`\`\`assignment
[
  { "title": "First JSON task", "detail": "Step one" },
  { "title": "Second JSON task", "assignee": "Softeng" }
]
\`\`\`

\`\`\`assignment
{
  "assignments": [
    { "title": "Wrapped task", "description": "Inside assignments array" }
  ]
}
\`\`\`
`);
    expect(blocks).toEqual([
      { title: 'First JSON task', detail: 'Step one' },
      { title: 'Second JSON task', detail: 'Second JSON task', assigneeText: 'Softeng' },
      { title: 'Wrapped task', detail: 'Inside assignments array' },
    ]);
  });

  it('salvages truncated JSON with a title and drops malformed JSON without falling back to "{"', () => {
    const blocks = parseAssignmentBlocks(`
\`\`\`assignment
{
  "title": "Recovered truncated task",
  "assignee": "Softeng",
  "description": "Finish the parser fix"
\`\`\`

\`\`\`assignment
{
  "priority": "high"
}
\`\`\`

\`\`\`assignment
{
  not valid json at all
\`\`\`

\`\`\`assignment
[
\`\`\`
`);
    expect(blocks).toEqual([
      {
        title: 'Recovered truncated task',
        assigneeText: 'Softeng',
        detail: 'Finish the parser fix',
      },
    ]);
    expect(blocks.some((b) => b.title === '{' || b.title === '[')).toBe(false);
  });

  it('handles TaskId line followed by a JSON body without turning "{" into a title', () => {
    const blocks = parseAssignmentBlocks(`
\`\`\`assignment
TaskId: MMG-TASK-HYBRID
{
  "title": "Hybrid block title",
  "detail": "Updated criteria"
}
\`\`\`
`);
    expect(blocks).toEqual([
      {
        taskId: 'MMG-TASK-HYBRID',
        title: 'Hybrid block title',
        detail: 'Updated criteria',
      },
    ]);
  });
});

describe('resolveAssigneeFromText', () => {
  it('resolves Knorator by employee id, codename, or Name · Title form', () => {
    const snapshot = makeSnapshot([]);
    const knoratorId = 'MMG-EMP-01M6GJQ2XP94D8ZMTCNTQ2Z6AX';
    expect(resolveAssigneeFromText(snapshot, `Knorator · Knowledge Curator (${knoratorId})`)?.id).toBe(knoratorId);
    expect(resolveAssigneeFromText(snapshot, 'Knorator')?.id).toBe(knoratorId);
    expect(resolveAssigneeFromText(snapshot, 'Knowledge Curator')?.id).toBe(knoratorId);
    expect(resolveAssigneeFromText(snapshot, 'Softeng · Software Engineer (EMP-ENG)')?.id).toBe('EMP-ENG');
  });
});

describe('planAssignmentBlockDelivery', () => {
  it('routes wiki article blocks with Assignee Knorator to the tool-loop path (not Softeng)', () => {
    const snapshot = makeSnapshot([]);
    const cos = snapshot.employees.find((item) => item.id === 'EMP-COS')!;
    const eng = snapshot.employees.find((item) => item.id === 'EMP-ENG')!;
    const knoratorId = 'MMG-EMP-01M6GJQ2XP94D8ZMTCNTQ2Z6AX';
    const delivery = planAssignmentBlockDelivery({
      snapshot,
      author: cos,
      defaultEngineer: eng,
      block: {
        title: 'Draft and publish internal wiki article — My cat Milo',
        detail: 'Create a wiki article about Milo via the Knowledge Curator proposal path. Publish internally only.',
        assigneeText: `Knorator · Knowledge Curator (${knoratorId})`,
      },
    });
    expect(delivery.outcome).toBe('tool_loop');
    if (delivery.outcome !== 'tool_loop') return;
    expect(delivery.target.id).toBe(knoratorId);
    expect(delivery.workKind).not.toBe('software');
  });

  it('keeps Softeng as the default delivery path when Assignee is omitted', () => {
    const snapshot = makeSnapshot([]);
    const cos = snapshot.employees.find((item) => item.id === 'EMP-COS')!;
    const eng = snapshot.employees.find((item) => item.id === 'EMP-ENG')!;
    const delivery = planAssignmentBlockDelivery({
      snapshot,
      author: cos,
      defaultEngineer: eng,
      block: {
        title: 'Fix Cosner Assignee routing',
        detail: 'Implement assignee parsing in recordCtoReply and add vitest coverage.',
      },
    });
    expect(delivery.outcome).toBe('softeng');
    if (delivery.outcome !== 'softeng') return;
    expect(delivery.target.id).toBe('EMP-ENG');
    expect(delivery.workKind).toBe('software');
  });
});

describe('assignmentTitlesOverlap', () => {
  it('matches amended wording of the same Softeng objective', () => {
    expect(normalizeAssignmentTitle(`Amend: ${DRAG_TITLE}`)).toBe(normalizeAssignmentTitle(DRAG_TITLE));
    expect(assignmentTitlesOverlap(
      DRAG_TITLE,
      `${DRAG_TITLE} (executing pinned at queue head)`,
    )).toBe(true);
    expect(assignmentTitlesOverlap(DRAG_TITLE, 'Rewrite marketing landing hero copy')).toBe(false);
  });
});

describe('resolveCtoAssignmentBlock', () => {
  const queuedSofteng = {
    id: 'MMG-TASK-DRAG',
    title: DRAG_TITLE,
    status: 'planned',
    assignment: {
      lifecycle: 'delegated' as const,
      workKind: 'software' as const,
      assigneeEmployeeId: 'EMP-ENG',
      acceptanceCriteria: 'Original criteria',
    },
  };

  it('amends in place when TaskId targets a queued Softeng task (no create)', () => {
    const snapshot = makeSnapshot([queuedSofteng]);
    const resolved = resolveCtoAssignmentBlock({
      snapshot,
      engineerId: 'EMP-ENG',
      queuedTaskIds: ['MMG-TASK-DRAG'],
      block: {
        taskId: 'MMG-TASK-DRAG',
        title: `${DRAG_TITLE} (executing pinned at head)`,
        detail: 'Keep same task; pin executing; secondary row for Amend/Reassign.',
      },
    });
    expect(resolved.kind).toBe('amend');
    if (resolved.kind !== 'amend') return;
    expect(resolved.taskId).toBe('MMG-TASK-DRAG');
    expect(resolved.amend.task.id).toBe('MMG-TASK-DRAG');
    expect(resolved.amend.task.title).toContain('executing pinned');
    expect(resolved.amend.task.assignment?.acceptanceCriteria).toContain('secondary row');
  });

  it('amends by high title overlap when Cosner omits TaskId', () => {
    const snapshot = makeSnapshot([queuedSofteng]);
    const resolved = resolveCtoAssignmentBlock({
      snapshot,
      engineerId: 'EMP-ENG',
      queuedTaskIds: ['MMG-TASK-DRAG'],
      block: {
        title: `Amend: ${DRAG_TITLE}`,
        detail: 'Do not create a new task. Pin executing at queue head.',
      },
    });
    expect(resolved.kind).toBe('amend');
    if (resolved.kind !== 'amend') return;
    expect(resolved.taskId).toBe('MMG-TASK-DRAG');
  });

  it('creates when the block is unrelated new Softeng work', () => {
    const snapshot = makeSnapshot([queuedSofteng]);
    const resolved = resolveCtoAssignmentBlock({
      snapshot,
      engineerId: 'EMP-ENG',
      queuedTaskIds: ['MMG-TASK-DRAG'],
      block: {
        title: 'Add calendar write tools for Jarvis',
        detail: 'Implement createCalendarEvent and updateCalendarEvent.',
      },
    });
    expect(resolved).toEqual({
      kind: 'create',
      title: 'Add calendar write tools for Jarvis',
      criteria: 'Implement createCalendarEvent and updateCalendarEvent.',
    });
  });

  it('rejects explicit TaskId on a running Softeng task without creating', () => {
    const snapshot = makeSnapshot([{
      ...queuedSofteng,
      status: 'in_progress',
      assignment: { ...queuedSofteng.assignment, lifecycle: 'executing' },
    }]);
    const resolved = resolveCtoAssignmentBlock({
      snapshot,
      engineerId: 'EMP-ENG',
      queuedTaskIds: [],
      block: { taskId: 'MMG-TASK-DRAG', title: 'New text', detail: 'New detail' },
    });
    expect(resolved.kind).toBe('reject');
    if (resolved.kind !== 'reject') return;
    expect(resolved.offerStopAndAmend).toBe(true);
    expect(resolved.message).toMatch(/Stop and amend/i);
  });

  it('rejects unknown explicit TaskId instead of silently creating', () => {
    const snapshot = makeSnapshot([queuedSofteng]);
    const resolved = resolveCtoAssignmentBlock({
      snapshot,
      engineerId: 'EMP-ENG',
      block: { taskId: 'MMG-TASK-MISSING', title: 'Anything', detail: 'x' },
    });
    expect(resolved.kind).toBe('reject');
    if (resolved.kind !== 'reject') return;
    expect(resolved.message).toMatch(/No open Softeng assignment/i);
  });

  it('amends lifecycle planned Softeng rows', () => {
    const snapshot = makeSnapshot([{
      ...queuedSofteng,
      assignment: { ...queuedSofteng.assignment, lifecycle: 'planned' },
    }]);
    const resolved = resolveCtoAssignmentBlock({
      snapshot,
      engineerId: 'EMP-ENG',
      block: { taskId: 'MMG-TASK-DRAG', title: 'Amended planned title', detail: 'New criteria' },
    });
    expect(resolved.kind).toBe('amend');
  });
});
