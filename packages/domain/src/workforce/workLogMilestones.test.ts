import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  collectAllWorkLogMilestones,
  collectDealMilestones,
  collectManualMilestones,
  collectOrganizationMilestones,
  collectProjectMilestones,
  collectPublishingMilestones,
  queryWorkLog,
  addManualMilestone,
  archiveManualMilestone,
  readManualMilestonesStore,
  updateManualMilestone,
} from './index.js';

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('workLogMilestones collectors', () => {
  it('collects structural organisation changes from events and backups while excluding routine field edits', () => {
    const events = [
      {
        id: 'ev-1',
        at: '2026-04-01T10:00:00.000Z',
        category: 'status' as const,
        title: 'Department created: Research & Strategy',
        description: 'New department established for long-range planning.',
        unitId: 'u-research',
      },
      {
        id: 'ev-noise',
        at: '2026-04-02T10:00:00.000Z',
        category: 'status' as const,
        title: 'Updated employee notes field',
        description: 'Fixed typo in bio.',
      },
    ];

    const backups = [
      {
        filename: 'organization-2026-01-01-baseline.json',
        at: '2026-01-01T09:00:00.000Z',
        units: [
          { id: 'u-eng', title: 'Engineering', status: 'active' },
          { id: 'u-legacy', title: 'Legacy Ops', status: 'active' },
        ],
        positions: [{ id: 'p-cto', title: 'CTO', status: 'active', unitId: 'u-eng' }],
        employees: [
          { id: 'e-1', name: 'Ada', positionId: 'p-cto', unitId: 'u-eng', status: 'active', standingAuthority: false },
          { id: 'e-legacy', name: 'Babbage', positionId: 'p-cto', unitId: 'u-legacy', status: 'active' },
        ],
      },
    ];

    const currentUnits = [
      { id: 'u-eng', title: 'Platform Engineering', status: 'active' as const },
      { id: 'u-research', title: 'Research & Strategy', status: 'active' as const },
    ];
    const currentPositions = [
      { id: 'p-cto', title: 'CTO', status: 'active' as const, unitId: 'u-eng' },
    ];
    const currentEmployees = [
      {
        id: 'e-1',
        name: 'Ada',
        positionId: 'p-cto',
        unitId: 'u-eng',
        status: 'active' as const,
        standingAuthority: { enabled: true },
      },
      {
        id: 'e-2',
        name: 'Grace',
        positionId: 'p-cto',
        unitId: 'u-research',
        status: 'active' as const,
      },
    ] as Parameters<typeof collectOrganizationMilestones>[0]['currentEmployees'];

    const items = collectOrganizationMilestones({
      events,
      backups,
      currentUnits,
      currentPositions,
      currentEmployees,
      now: '2026-06-01T00:00:00.000Z',
    });

    const titles = items.map((i) => i.title);
    expect(titles).toContain('Department created: Research & Strategy');
    expect(titles).toContain('Department renamed: Engineering → Platform Engineering');
    expect(titles).toContain('Department removed: Legacy Ops');
    expect(titles).toContain('Staff member added: Grace');
    expect(titles).toContain('Staff member removed: Babbage');
    expect(titles).toContain('Standing authority granted: Ada');
    expect(titles.some((t) => t.includes('notes field'))).toBe(false);
  });

  it('collects only published journal articles, business-ops publications, and marketing items', () => {
    const items = collectPublishingMilestones({
      journalArticles: [
        { id: 'art-1', title: 'Draft post', editorialStatus: 'draft', updatedAt: '2026-05-01T10:00:00.000Z' },
        { id: 'art-2', title: 'Why Local-First Wins', editorialStatus: 'published', publishedAt: '2026-05-02T10:00:00.000Z' },
      ],
      publications: [
        { id: 'pub-1', title: 'Field Guide Book', kind: 'book', stage: 'published', publishedAt: '2026-05-10T10:00:00.000Z', venue: 'Direct Press' },
        { id: 'pub-2', title: 'WIP Manuscript', kind: 'manuscript', stage: 'editorial_review', updatedAt: '2026-05-11T10:00:00.000Z' },
      ],
      marketingPublished: [
        { id: 'promo-1', title: 'Launch Thread', channel: 'bluesky', status: 'published', publishedAt: '2026-05-12T10:00:00.000Z' },
        { id: 'promo-2', title: 'Scheduled Teaser', channel: 'linkedin', status: 'scheduled', updatedAt: '2026-05-13T10:00:00.000Z' },
      ],
    });

    expect(items).toHaveLength(3);
    expect(items.map((i) => i.id)).toEqual(['ms-pub-journal-art-2', 'ms-pub-bizops-pub-1', 'ms-pub-mkt-promo-1']);
  });

  it('collects completed/archived projects, completed sprints, and sealed/closed_won/executing deals', () => {
    const projects = collectProjectMilestones({
      projects: [
        { id: 'p-1', title: 'Alpha Release', status: 'completed', completedAt: '2026-03-15T12:00:00.000Z' },
        { id: 'p-2', title: 'Active Work', status: 'active', updatedAt: '2026-03-16T12:00:00.000Z' },
      ],
      sprints: [
        { id: 'sp-1', title: 'Sprint 14', projectId: 'p-1', status: 'completed', completedAt: '2026-03-10T12:00:00.000Z' },
        { id: 'sp-2', title: 'Sprint 15', projectId: 'p-2', status: 'in_progress', updatedAt: '2026-03-20T12:00:00.000Z' },
      ],
    });
    expect(projects.map((p) => p.id)).toEqual(['ms-proj-p-1', 'ms-sprint-sp-1']);

    const deals = collectDealMilestones({
      leads: [
        {
          id: 'lead-1',
          title: 'Halcyon Distribution Deal',
          partyName: 'Halcyon Arc',
          stage: 'sealed',
          stateHistory: [
            { at: '2026-02-01T10:00:00.000Z', fromStage: 'negotiating', toStage: 'sealed', reason: 'Signed contract' },
          ],
        },
        {
          id: 'lead-2',
          title: 'Early Prospect',
          stage: 'in_discussion',
          updatedAt: '2026-02-05T10:00:00.000Z',
        },
      ],
    });
    expect(deals).toHaveLength(1);
    expect(deals[0]!.title).toContain('Halcyon Distribution Deal');
    expect(deals[0]!.outcomeLabel).toBe('Sealed');
  });

  it('persists manual milestones atomically in workforce/milestones.json and supports update & archive', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-milestones-'));
    roots.push(root);

    const added = addManualMilestone(root, {
      title: 'First 10,000 active users',
      at: '2026-06-01',
      category: 'milestone',
      summary: 'Organic growth milestone reached.',
      entityRef: 'MMG-PROJ-ALPHA',
    }, '2026-06-01T12:00:00.000Z');
    expect(added.ok).toBe(true);
    if (!added.ok) return;

    const reloaded = readManualMilestonesStore(root);
    expect(reloaded.milestones).toHaveLength(1);
    expect(reloaded.milestones[0]!.title).toBe('First 10,000 active users');

    const updated = updateManualMilestone(root, added.milestone.id, {
      title: 'First 10,000 active users (verified)',
      at: '2026-06-02',
      category: 'project',
      summary: 'Verified in analytics.',
    }, '2026-06-02T12:00:00.000Z');
    expect(updated.ok).toBe(true);

    const projectedBeforeArchive = collectManualMilestones(readManualMilestonesStore(root).milestones);
    expect(projectedBeforeArchive).toHaveLength(1);
    expect(projectedBeforeArchive[0]!.category).toBe('project');

    const archived = archiveManualMilestone(root, added.milestone.id, '2026-06-03T12:00:00.000Z');
    expect(archived.ok).toBe(true);
    expect(collectManualMilestones(readManualMilestonesStore(root).milestones)).toHaveLength(0);
  });

  it('integrates milestones into queryWorkLog with category and milestonesOnly filters', () => {
    const res = queryWorkLog(
      {
        units: [],
        positions: [],
        employees: [],
        tasks: [
          {
            id: 'MMG-TASK-1',
            title: 'Routine bug fix',
            status: 'completed',
            completedAt: '2026-05-05T10:00:00.000Z',
            assignment: { lifecycle: 'completed', workKind: 'code' },
          },
        ],
        executions: [],
        events: [],
        milestones: {
          journalArticles: [
            { id: 'art-9', title: 'Release Manifesto', editorialStatus: 'published', publishedAt: '2026-05-06T10:00:00.000Z' },
          ],
          manualMilestones: [
            {
              id: 'MMG-MS-1',
              title: 'Company founded',
              at: '2025-01-01T12:00:00.000Z',
              category: 'milestone',
              createdAt: '2025-01-01T12:00:00.000Z',
              updatedAt: '2025-01-01T12:00:00.000Z',
            },
          ],
        },
        now: '2026-06-01T00:00:00.000Z',
      },
      { milestonesOnly: true },
    );

    expect(res.totalMatched).toBe(2);
    expect(res.entries.every((e) => e.isMilestone)).toBe(true);
    expect(res.entries[0]!.title).toBe('Published article: Release Manifesto');
    expect(res.entries[1]!.title).toBe('Company founded');

    const allMilestones = collectAllWorkLogMilestones({
      events: [],
      units: [],
      positions: [],
      employees: [],
      sources: {
        journalArticles: [
          { id: 'art-9', title: 'Release Manifesto', editorialStatus: 'published', publishedAt: '2026-05-06T10:00:00.000Z' },
        ],
      },
    });
    expect(allMilestones).toHaveLength(1);
  });
});
