import { describe, expect, it } from 'vitest';
import { aiSurfaceAccess, resolveAiSurface } from './surfaces.js';
import { executeOperationalTool, type OperationalWorkspaceView } from './tools.js';

describe('ai surfaces', () => {
  it('marks settings and configure routes human-only', () => {
    expect(aiSurfaceAccess('/settings')).toBe('human_only');
    expect(aiSurfaceAccess('/settings/integrations')).toBe('human_only');
    expect(aiSurfaceAccess('/soe/abc/configure')).toBe('human_only');
    expect(aiSurfaceAccess('/blogs/echo/configure')).toBe('human_only');
    expect(aiSurfaceAccess('/blogs/new')).toBe('human_only');
  });

  it('marks operational routes agent_tools', () => {
    expect(aiSurfaceAccess('/wiki')).toBe('agent_tools');
    expect(aiSurfaceAccess('/projects/p1')).toBe('agent_tools');
    expect(aiSurfaceAccess('/tasks')).toBe('agent_tools');
    expect(aiSurfaceAccess('/boards')).toBe('agent_tools');
    expect(aiSurfaceAccess('/calendar')).toBe('agent_tools');
    expect(aiSurfaceAccess('/soe')).toBe('agent_tools');
    expect(aiSurfaceAccess('/soe/abc')).toBe('agent_tools');
    expect(aiSurfaceAccess('/news')).toBe('agent_tools');
    expect(aiSurfaceAccess('/channels')).toBe('agent_tools');
    expect(resolveAiSurface('/projects').label).toBe('Projects');
    expect(resolveAiSurface('/channels').label).toBe('Channels');
  });
});

describe('operational tools', () => {
  const store = new Map<string, { entityType: string; revision: string; record: Record<string, unknown> }>();

  const view: OperationalWorkspaceView = {
    listSummaries: (entityType) =>
      [...store.values()]
        .filter((row) => row.entityType === entityType)
        .map((row) => ({
          id: String(row.record.id),
          entityType,
          title: typeof row.record.title === 'string' ? row.record.title : undefined,
          status: typeof row.record.status === 'string' ? row.record.status : undefined,
          projectId: typeof row.record.projectId === 'string' ? row.record.projectId : undefined,
        })),
    getRecord: (id) => {
      const row = store.get(id);
      if (!row) return null;
      return { id, entityType: row.entityType, revision: row.revision, record: row.record };
    },
    createEntity: ({ entityType, record }) => {
      const id = `${entityType}-${store.size + 1}`;
      store.set(id, { entityType, revision: '1', record: { ...record, id, entityType } });
      return { ok: true, id };
    },
    saveEntity: ({ id, record, expectedRevision }) => {
      const row = store.get(id);
      if (!row) return { ok: false, message: 'missing' };
      if (row.revision !== expectedRevision) return { ok: false, message: 'revision' };
      store.set(id, { ...row, revision: String(Number(row.revision) + 1), record });
      return { ok: true };
    },
    transitionTask: (id, status) => {
      const row = store.get(id);
      if (!row) return { ok: false, message: 'missing' };
      store.set(id, { ...row, revision: String(Number(row.revision) + 1), record: { ...row.record, status } });
      return { ok: true };
    },
    listSoe: () => [{ id: 'soe-1', title: 'Demo', slug: 'demo' }],
    readSoeSection: () => ({ ok: true, sha256: 'abc', records: [{ code: 'X', title: 'One' }], identityField: 'code' }),
    upsertSoeRecord: () => ({ ok: true, sha256: 'def' }),
  };

  it('lists channel intelligence when tools are attached', async () => {
    const withChannels: OperationalWorkspaceView = {
      ...view,
      listChannels: () => [{ id: 'CH_1', title: 'Philosophy forums', coverageStatus: 'unmonitored' }],
      listCoverageGaps: () => [{ id: 'CGAP_1', title: 'Missing coverage', verified: false }],
      listChannelOpportunities: () => [{ id: 'COP_1', title: 'Thread', status: 'discovered' }],
      analyseChannelGaps: () => ({ ok: true, message: '1 gap', gaps: [{ id: 'CGAP_1' }] }),
      prioritiseChannelOpportunity: () => ({ ok: true, message: 'prioritised' }),
    };
    expect((await executeOperationalTool(withChannels, { tool: 'listChannels' })).ok).toBe(true);
    expect((await executeOperationalTool(withChannels, { tool: 'listCoverageGaps' })).ok).toBe(true);
    expect((await executeOperationalTool(withChannels, { tool: 'analyseChannelGaps', strategicTopics: ['agency'] })).ok).toBe(true);
    expect((await executeOperationalTool(withChannels, { tool: 'prioritiseChannelOpportunity', id: 'COP_1' })).ok).toBe(true);
  });

  it('creates projects and tasks, moves board cards, and schedules', async () => {
    expect((await executeOperationalTool(view, { tool: 'createProject', title: 'Alpha', ipId: 'IP-1' })).ok).toBe(true);
    const projects = await executeOperationalTool(view, { tool: 'listProjects' });
    expect(projects.ok).toBe(true);
    expect((projects.output as { projects: unknown[] }).projects.length).toBe(1);

    const created = await executeOperationalTool(view, { tool: 'createTask', title: 'Ship', projectId: 'project-1' });
    expect(created.ok).toBe(true);
    const taskId = (created.output as { id: string }).id;
    expect((await executeOperationalTool(view, { tool: 'moveBoardCard', id: taskId, status: 'in_progress' })).ok).toBe(true);
    expect(
      (await executeOperationalTool(view, {
        tool: 'scheduleTask',
        id: taskId,
        scheduledStart: '2026-11-20T09:00:00.000Z',
        scheduledEnd: '2026-11-20T10:00:00.000Z',
      })).ok,
    ).toBe(true);
    const task = await executeOperationalTool(view, { tool: 'getTask', id: taskId });
    expect((task.output as { record: { status: string; scheduledStart: string } }).record.status).toBe('in_progress');
    expect((task.output as { record: { scheduledStart: string } }).record.scheduledStart).toContain('2026-11-20');
  });

  it('runs the awareness brief tools and blocks them without write permission', async () => {
    const written: string[] = [];
    const withMarketing = {
      ...view,
      prepareTopMarketingOpportunities: () => ({ ok: true, message: 'prepared', proposal: { id: 'AWR_proposal' } }),
      getMarketingProposal: (id?: string) => ({ id: id ?? 'AWR_proposal', summary: '3 opportunities' }),
      writeMarketingContent: (input: { itemId: string }) => {
        written.push(input.itemId);
        return { ok: true, message: 'saved' };
      },
      submitMarketingContentForApproval: () => ({ ok: true, message: 'queued', submitted: ['AWR_1_contribution'], skipped: [] }),
    };
    expect((await executeOperationalTool(withMarketing, { tool: 'prepareTopMarketingOpportunities', count: 3 })).ok).toBe(true);
    expect(
      (await executeOperationalTool(withMarketing, { tool: 'writeMarketingContent', runId: 'AWR_1', itemId: 'AWR_1_contribution' })).ok,
    ).toBe(false);
    expect(
      (await executeOperationalTool(withMarketing, {
        tool: 'writeMarketingContent',
        runId: 'AWR_1',
        itemId: 'AWR_1_contribution',
        body: 'A substantive reply.',
      })).ok,
    ).toBe(true);
    expect(written).toEqual(['AWR_1_contribution']);
    expect((await executeOperationalTool(withMarketing, { tool: 'submitMarketingContentForApproval', runId: 'AWR_1' })).ok).toBe(true);
    expect((await executeOperationalTool(withMarketing, { tool: 'getMarketingProposal' })).ok).toBe(true);
    expect(
      (await executeOperationalTool(withMarketing, { tool: 'prepareTopMarketingOpportunities' }, { allowWrites: false })).ok,
    ).toBe(false);
  });

  it('supports universal IP, Skills read tools, and Marketing → Editorial handoff', async () => {
    const requested: Array<Record<string, unknown>> = [];
    const withIpAndEditorial: OperationalWorkspaceView = {
      ...view,
      listIps: () => [{ id: 'IP-1', title: 'Echoes of Aether', status: 'active' }],
      getIp: (id) => (id === 'IP-1' ? { id: 'IP-1', title: 'Echoes of Aether', status: 'active' } : null),
      assessIpCoverage: (input) => ({ totalIps: 1, filter: input?.ipId ?? null, assessments: [{ ipId: 'IP-1', coverageStatus: 'uncovered' }] }),
      listSkills: () => [{ id: 'sk-copy', title: 'Campaign copy', status: 'active' }],
      getSkill: (id) => (id === 'sk-copy' ? { record: { id: 'sk-copy' }, markdown: '# Skill' } : null),
      requestEditorialMaterial: async (input) => {
        requested.push(input);
        return { ok: true, cycleId: 'ECYC-1', publicationApproved: false, requiresHitlApproval: true };
      },
    };

    // Read tools work even when allowWrites is false (e.g. Advisor or any employee).
    expect((await executeOperationalTool(withIpAndEditorial, { tool: 'listIps' }, { allowWrites: false })).ok).toBe(true);
    expect((await executeOperationalTool(withIpAndEditorial, { tool: 'getIp', id: 'IP-1' }, { allowWrites: false })).ok).toBe(true);
    expect((await executeOperationalTool(withIpAndEditorial, { tool: 'getIp', id: 'IP-999' }, { allowWrites: false })).ok).toBe(false);
    expect((await executeOperationalTool(withIpAndEditorial, { tool: 'assessIpCoverage', ipId: 'IP-1' }, { allowWrites: false })).ok).toBe(true);
    expect((await executeOperationalTool(withIpAndEditorial, { tool: 'listSkills' }, { allowWrites: false })).ok).toBe(true);
    expect((await executeOperationalTool(withIpAndEditorial, { tool: 'getSkill', id: 'sk-copy' }, { allowWrites: false })).ok).toBe(true);

    // requestEditorialMaterial requires write permission and required fields.
    expect(
      (await executeOperationalTool(withIpAndEditorial, {
        tool: 'requestEditorialMaterial',
        campaignId: 'MCE-1',
        channel: 'newsletter',
        format: 'newsletter_digest',
        brief: 'Introduce Lanternwake Chronicles.',
      }, { allowWrites: false })).ok,
    ).toBe(false);

    expect(
      (await executeOperationalTool(withIpAndEditorial, {
        tool: 'requestEditorialMaterial',
        channel: 'newsletter',
        format: 'newsletter_digest',
        brief: 'Missing campaign/proposal id',
      })).ok,
    ).toBe(false);

    const commissioned = await executeOperationalTool(
      withIpAndEditorial,
      {
        tool: 'requestEditorialMaterial',
        campaignId: 'MCE-1',
        ipId: 'IP-1',
        channel: 'newsletter',
        format: 'newsletter_digest',
        brief: 'Introduce Lanternwake Chronicles to returning players.',
        targetAudience: 'Indie game fans',
        runReviewBoard: true,
      },
      { actorEmployeeId: 'EMP-MKT' },
    );
    expect(commissioned.ok).toBe(true);
    expect(requested).toHaveLength(1);
    expect(requested[0]).toMatchObject({
      campaignId: 'MCE-1',
      ipId: 'IP-1',
      channel: 'newsletter',
      format: 'newsletter_digest',
      runReviewBoard: true,
      requestingEmployeeId: 'EMP-MKT',
    });
  });

  it('blocks writes when allowWrites is false', async () => {
    const result = await executeOperationalTool(view, { tool: 'createTask', title: 'Nope' }, { allowWrites: false });
    expect(result.ok).toBe(false);
  });

  it('reads SOE sections', async () => {
    const listed = await executeOperationalTool(view, { tool: 'listSoe' });
    expect(listed.ok).toBe(true);
    const section = await executeOperationalTool(view, { tool: 'readSoeSection', id: 'soe-1', file: 'items.json' });
    expect(section.ok).toBe(true);
  });

  it('lists Folio-primary news feeds/topics and searches Folio articles', async () => {
    const withNews: OperationalWorkspaceView = {
      ...view,
      listNewsFeeds: () => [
        {
          id: 'src-1',
          title: 'Demo Wire',
          url: 'https://feeds.example.com/demo.xml',
          enabled: true,
          origin: 'folio',
        },
      ],
      listNewsTopics: () => [{ id: 'watch', name: 'What we watch', origin: 'folio', priority: 90 }],
      searchNews: () => [
        {
          id: 'art-1',
          title: 'Fresh Folio Story',
          sourceName: 'Demo Wire',
          topics: ['watch'],
          starred: true,
          unread: true,
          origin: 'folio',
        },
      ],
      getNewsItem: (id) =>
        id === 'art-1'
          ? {
              id: 'art-1',
              title: 'Fresh Folio Story',
              savedContent: 'Body',
              userNotes: 'Note',
              origin: 'folio',
            }
          : null,
    };

    const feeds = await executeOperationalTool(withNews, { tool: 'listNewsFeeds' });
    expect(feeds.ok).toBe(true);
    expect(feeds.output).toMatchObject({
      primary: 'folio',
      feeds: [{ id: 'src-1', origin: 'folio' }],
      topics: [{ id: 'watch', name: 'What we watch' }],
    });

    const search = await executeOperationalTool(withNews, { tool: 'searchNews', query: 'latest', limit: 5 });
    expect(search.ok).toBe(true);
    expect((search.output as { items: Array<{ id: string }> }).items[0]?.id).toBe('art-1');

    const item = await executeOperationalTool(withNews, { tool: 'getNewsItem', id: 'art-1' });
    expect(item.ok).toBe(true);
    expect(item.output).toMatchObject({ savedContent: 'Body', userNotes: 'Note', origin: 'folio' });
  });
});
