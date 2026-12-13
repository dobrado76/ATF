import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { emptySnapshot, type Employee } from '../engine.js';
import { gradeAwareness } from './awarenessEval.js';
import { buildOrgContextSnapshot } from './buildOrgContextSnapshot.js';
import { resetClaimSeqForTests } from './claims.js';
import { ORG_BRIEF_RELATIVE } from './orgBrief.js';
import {
  objectivesWithoutActiveWork,
  stalledProjects,
  tasksAdvancingObjective,
  workDisconnectedFromPriorities,
} from './queries.js';
import type { LibraryWorkRecord } from './types.js';

const roots: string[] = [];

afterEach(() => {
  resetClaimSeqForTests();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

function employee(partial: Partial<Employee> & Pick<Employee, 'id' | 'title'>): Employee {
  return {
    organizationId: 'org',
    positionId: 'pos',
    unitId: 'unit',
    actorKind: 'virtual',
    status: 'active',
    allowedCapabilities: ['plan', 'delegate'],
    ...partial,
  };
}

describe('org context queries', () => {
  const campaigns: LibraryWorkRecord[] = [
    { id: 'camp-1', entityType: 'campaign', title: 'Launch', objective: 'Ship Harborlight 1.2', projectId: 'proj-1', status: 'active' },
  ];
  const projects: LibraryWorkRecord[] = [
    { id: 'proj-1', entityType: 'project', title: 'Release train', status: 'active', health: 'stalled' },
    { id: 'proj-2', entityType: 'project', title: 'Side quest', status: 'active' },
  ];
  const tasks: LibraryWorkRecord[] = [
    { id: 'task-1', entityType: 'task', title: 'Write notes', projectId: 'proj-1', status: 'in_progress' },
    { id: 'task-2', entityType: 'task', title: 'Orphan work', status: 'in_progress' },
    { id: 'task-3', entityType: 'task', title: 'Done bit', projectId: 'proj-1', status: 'completed' },
  ];

  it('finds tasks that advance a campaign objective', () => {
    expect(tasksAdvancingObjective({ objectiveId: 'camp-1', tasks, projects, campaigns }).map((item) => item.id)).toEqual(['task-1']);
  });

  it('detects objectives without active work and stalled projects', () => {
    const idleCampaigns: LibraryWorkRecord[] = [
      { id: 'camp-2', entityType: 'campaign', title: 'Quiet', objective: 'Nothing moving', projectId: 'proj-2', status: 'active' },
    ];
    expect(objectivesWithoutActiveWork({
      campaigns: idleCampaigns,
      tasks,
      projects,
      goalGraph: [],
    }).map((item) => item.id)).toEqual(['camp-2']);
    expect(stalledProjects(projects, tasks).map((item) => item.id)).toContain('proj-1');
  });

  it('flags work disconnected from campaign priorities', () => {
    expect(workDisconnectedFromPriorities({ tasks, projects, campaigns }).map((item) => item.id)).toEqual(['task-2']);
  });
});

describe('org context snapshot', () => {
  it('builds a cited snapshot from brief, campaign objective, decisions, and assignments', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-orgctx-'));
    roots.push(root);
    fs.mkdirSync(path.join(root, 'workforce'), { recursive: true });
    fs.writeFileSync(path.join(root, ORG_BRIEF_RELATIVE), `# Harborlight\n\n## Purpose\n\nPublish careful books.\n`);

    const cos = employee({ id: 'cos', title: 'Chief of Staff' });
    const eng = employee({
      id: 'eng',
      title: 'Software Engineer',
      reportsToEmployeeId: 'cos',
      allowedCapabilities: ['code', 'tests'],
    });
    const snapshot = emptySnapshot();
    snapshot.employees.push(cos, eng);
    snapshot.tasks.push({
      id: 'wf-1',
      title: 'Implement calendar sync',
      status: 'in_progress',
      projectId: 'proj-1',
      assignment: { lifecycle: 'delegated', assigneeEmployeeId: 'eng', supervisorEmployeeId: 'cos' },
    });
    snapshot.events.push({
      id: 'ev-1',
      organizationId: 'org',
      title: 'Waiting on Buffer free tier',
      category: 'blocker',
      at: '2026-11-01T00:00:00.000Z',
    });

    const records: LibraryWorkRecord[] = [
      { id: 'camp-1', entityType: 'campaign', title: 'Desk launch', objective: 'Ship offline calendar sync', projectId: 'proj-1', status: 'active', path: 'ip/x/campaigns/a/campaign.json' },
      { id: 'proj-1', entityType: 'project', title: 'Calendar sync', status: 'active', path: 'ip/x/projects/p.json' },
      { id: 'task-1', entityType: 'task', title: 'Write tests', projectId: 'proj-1', status: 'in_progress' },
    ];

    const forEng = buildOrgContextSnapshot({
      libraryRoot: root,
      libraryName: 'Sample library',
      employee: eng,
      snapshot,
      records,
      decisions: [{
        id: 'dec-1',
        title: 'Prefer Buffer',
        summary: 'Use Buffer for LinkedIn until free-tier fills.',
        sourceRef: 'workforce/decisions/dec-1.json',
        at: '2026-10-01T00:00:00.000Z',
      }],
      assumptions: [{
        id: 'ASSUM-1',
        statement: 'Buffer free-tier remains available through launch.',
        status: 'unverified',
        impactIfIncorrect: 'high',
      }],
      focusTaskId: 'wf-1',
      now: '2026-11-14T00:00:00.000Z',
    });

    expect(forEng.sections.find((section) => section.id === 'identity')?.claims.some((claim) => /Publish careful books/i.test(claim.text))).toBe(true);
    expect(forEng.sections.find((section) => section.id === 'strategy')?.claims.some((claim) => /offline calendar sync/i.test(claim.text))).toBe(true);
    expect(forEng.sections.find((section) => section.id === 'uncertainty')?.claims.some((claim) => claim.kind === 'assumption' && /Buffer free-tier/i.test(claim.text))).toBe(true);
    expect(forEng.summaryText).toContain('Organisational context');
    expect(forEng.goalGraph.some((node) => node.layer === 'strategic_objective')).toBe(true);
    expect(forEng.revisionKey).toMatch(/^[0-9a-f]{16}$/);

    const grades = gradeAwareness({
      snapshot: forEng,
      answers: {
        strategic_objective: 'Ship offline calendar sync for the desk launch.',
        deliverable_recipient: 'Chief of Staff (cos)',
        current_blocker: 'Waiting on Buffer free tier',
        governing_decision: 'Prefer Buffer for LinkedIn',
        missing_information: 'Partner pricing is not recorded.',
        already_completed: 'The completed docs task is not open.',
      },
      expected: {
        objectiveNeedle: 'offline calendar sync',
        supervisorNeedle: 'Chief of Staff',
        blockerNeedle: 'Buffer',
        decisionNeedle: 'Prefer Buffer',
        missingNeedle: 'not recorded',
        completedTaskTitle: 'Old docs',
        openTaskTitles: ['Implement calendar sync'],
      },
    });
    expect(grades.every((grade) => grade.ok)).toBe(true);
  });

  it('honours allowedProjectIds when filtering records', () => {
    const eng = employee({ id: 'eng', title: 'Engineer', allowedProjectIds: ['proj-allowed'] });
    const snapshot = emptySnapshot();
    snapshot.employees.push(eng);
    const built = buildOrgContextSnapshot({
      employee: eng,
      snapshot,
      records: [
        { id: 'camp-x', entityType: 'campaign', title: 'Other', objective: 'Secret objective', projectId: 'proj-secret' },
        { id: 'proj-allowed', entityType: 'project', title: 'Allowed', status: 'active' },
        { id: 'proj-secret', entityType: 'project', title: 'Secret', status: 'active' },
      ],
    });
    expect(built.goalGraph.some((node) => node.id === 'proj-secret')).toBe(false);
    expect(built.goalGraph.some((node) => node.id === 'proj-allowed')).toBe(true);
    expect(built.sections.find((section) => section.id === 'strategy')?.claims.length ?? 0).toBe(0);
  });

  it('surfaces schedule conflicts, missing org-brief as assumption, and 14-day deadline boundary', () => {
    const cos = employee({ id: 'cos', title: 'Chief of Staff' });
    const snapshot = emptySnapshot();
    snapshot.employees.push(cos);
    const built = buildOrgContextSnapshot({
      employee: cos,
      snapshot,
      now: '2026-11-01T00:00:00.000Z',
      records: [
        { id: 'task-soon', entityType: 'task', title: 'Launch press kit', status: 'in_progress', dueAt: '2026-11-10T00:00:00.000Z', path: 'ip/a/t1.json' },
        { id: 'camp-late', entityType: 'campaign', title: 'Launch campaign', status: 'active', endsAt: '2026-11-14T00:00:00.000Z', path: 'ip/a/c1.json' },
        { id: 'task-far', entityType: 'task', title: 'Far future item', status: 'in_progress', dueAt: '2026-12-15T00:00:00.000Z', path: 'ip/a/t2.json' },
      ],
    });
    // No org-brief.md -> explicit assumption rather than invented mission.
    expect(built.sections.find((s) => s.id === 'identity')?.claims.some((c) => c.kind === 'assumption')).toBe(true);
    // Two distinct deadlines inside 14 days surface as a conflict rather than silent choice.
    expect(built.conflicts.length).toBeGreaterThan(0);
    const deadlineLines = (built.sections.find((s) => s.id === 'operations')?.claims ?? [])
      .filter((c) => c.text.startsWith('Deadline within 14 days:'))
      .map((c) => c.text)
      .join('\n');
    expect(deadlineLines).toContain('Launch press kit');
    expect(deadlineLines).not.toContain('Far future item');
  });
});
