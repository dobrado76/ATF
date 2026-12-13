import { TASK_STATUSES, type TaskStatus } from '../tasks/workflow.js';

export const OPERATIONAL_READ_TOOLS = [
  'listProjects',
  'getProject',
  'listIps',
  'getIp',
  'assessIpCoverage',
  'listSkills',
  'getSkill',
  'listTasks',
  'getTask',
  'listSoe',
  'readSoeSection',
  'listNewsFeeds',
  'searchNews',
  'getNewsItem',
  'listNewsProfiles',
  'listChannels',
  'listChannelOpportunities',
  'listCoverageGaps',
  'getChannel',
  'listMarketingEngineRuns',
  'getMarketingProposal',
] as const;

export const OPERATIONAL_WRITE_TOOLS = [
  'createProject',
  'updateProject',
  'createTask',
  'updateTask',
  'moveBoardCard',
  'scheduleTask',
  'upsertSoeRecord',
  'createNewsDigest',
  'proposeNewsActions',
  'analyseChannelGaps',
  'prioritiseChannelOpportunity',
  'proposeMarketingCampaign',
  'prepareTopMarketingOpportunities',
  'writeMarketingContent',
  'submitMarketingContentForApproval',
  'requestEditorialMaterial',
] as const;

export const OPERATIONAL_TOOL_NAMES = [...OPERATIONAL_READ_TOOLS, ...OPERATIONAL_WRITE_TOOLS] as const;

export type OperationalToolName = (typeof OPERATIONAL_TOOL_NAMES)[number];

export const OPERATIONAL_LOOP_SYSTEM = [
  'Operational MCC tools (not Settings): listProjects, getProject, createProject, updateProject,',
  'listIps, getIp, assessIpCoverage, listSkills, getSkill,',
  'listTasks, getTask, createTask, updateTask, moveBoardCard, scheduleTask,',
  'listSoe, readSoeSection, upsertSoeRecord,',
  'listNewsFeeds (Folio sources/topics primary; legacy intelligence feeds merged), searchNews, getNewsItem, listNewsProfiles, createNewsDigest, proposeNewsActions,',
  'listChannels, getChannel, listChannelOpportunities, listCoverageGaps, analyseChannelGaps, prioritiseChannelOpportunity,',
  'listMarketingEngineRuns, proposeMarketingCampaign, prepareTopMarketingOpportunities, getMarketingProposal,',
  'writeMarketingContent, submitMarketingContentForApproval, requestEditorialMaterial.',
  'IP coverage & Editorial bridge: use listIps / getIp / assessIpCoverage (optional ipId) to inspect covered, partial, and uncovered IPs,',
  'listSkills / getSkill to inspect installed skills, and requestEditorialMaterial (campaignId or proposalId, ipId, channel, format, brief, targetAudience, optional runReviewBoard)',
  'to commission reviewed marketing material from Editorial (Chief Editor → Writer → Audience Review Board) and attach it back to the campaign awaiting human HITL approval.',
  'Awareness brief: prepareTopMarketingOpportunities, then writeMarketingContent for each item (real text, cited sources, no invented findings),',
  'then submitMarketingContentForApproval, then getMarketingProposal and report its summary, channels, content and items awaiting approval.',
  'Reddit and community items are posted by a person; LinkedIn uses the API only from a connected personal destination.',
  'Call tools as JSON: {"tool":"listTasks","projectId":"..."} or {"tool":"moveBoardCard","id":"...","status":"in_progress"}.',
  'Board columns are task statuses. Calendar placement uses scheduleTask with scheduledStart/scheduledEnd/dueAt/allDay.',
  'News, channel, marketing-engine and editorial-bridge tools discover/prepare only — never publish or spam communities. Outbound posts require human HITL approval.',
  'Prefer authentic participation that remains valuable without a promotional link. Campaign preparation approval ≠ publish.',
  'SOE tools edit working-copy records only. Never ask for or set bucket credentials, API keys, or Settings values.',
  'Do not invent entity ids. Prefer list/get before update.',
].join(' ');

export type OperationalEntitySummary = {
  id: string;
  entityType: 'project' | 'task';
  title?: string;
  status?: string;
  projectId?: string;
  path?: string;
};

export type OperationalEntityDetail = {
  id: string;
  entityType: string;
  revision: string;
  record: Record<string, unknown>;
};

export type OperationalSoeSummary = {
  id: string;
  title?: string;
  slug?: string;
};

export type OperationalWorkspaceView = {
  listSummaries: (entityType: 'project' | 'task') => OperationalEntitySummary[];
  getRecord: (id: string) => OperationalEntityDetail | null;
  createEntity: (input: {
    entityType: 'project' | 'task';
    record: Record<string, unknown>;
    ipSlug?: string;
  }) => { ok: boolean; id?: string; message?: string };
  saveEntity: (input: {
    id: string;
    record: Record<string, unknown>;
    expectedRevision: string;
  }) => { ok: boolean; message?: string };
  transitionTask: (id: string, status: string) => { ok: boolean; message?: string };
  listSoe: () => OperationalSoeSummary[];
  readSoeSection: (id: string, file: string) => {
    ok: boolean;
    message?: string;
    sha256?: string;
    records?: Record<string, unknown>[];
    identityField?: string;
    titleField?: string;
  };
  upsertSoeRecord: (input: {
    id: string;
    file: string;
    identity?: string;
    record: Record<string, unknown>;
    expectedSha: string;
    create?: boolean;
  }) => { ok: boolean; message?: string; sha256?: string };
  listNewsFeeds?: () => Array<{
    id: string;
    title: string;
    url: string;
    enabled: boolean;
    health?: string;
    origin?: 'folio' | 'intelligence';
    lastFetchedAt?: string | null;
    type?: string;
  }>;
  /** Folio topics (News → Folio). Optional; when present, listNewsFeeds tool output includes topics. */
  listNewsTopics?: () => Array<Record<string, unknown>>;
  searchNews?: (input: { query?: string; savedOnly?: boolean; limit?: number }) => Array<Record<string, unknown>>;
  getNewsItem?: (id: string) => Record<string, unknown> | null;
  listNewsProfiles?: () => Array<{ id: string; title: string; enabled: boolean; keywords: string[] }>;
  createNewsDigest?: (input: { window?: string; profileId?: string }) => { ok: boolean; markdown?: string; message?: string };
  proposeNewsActions?: (id: string) => { ok: boolean; proposals?: unknown[]; message?: string };
  listChannels?: () => Array<Record<string, unknown>>;
  getChannel?: (id: string) => Record<string, unknown> | null;
  listChannelOpportunities?: (input?: { status?: string; limit?: number }) => Array<Record<string, unknown>>;
  listCoverageGaps?: () => Array<Record<string, unknown>>;
  analyseChannelGaps?: (input?: { strategicTopics?: string[] }) => { ok: boolean; message?: string; gaps?: unknown[] };
  prioritiseChannelOpportunity?: (input: { id: string; status?: string; note?: string }) => {
    ok: boolean;
    message?: string;
  };
  listMarketingEngineRuns?: () => Array<Record<string, unknown>>;
  proposeMarketingCampaign?: (input: {
    objective: string;
    audience?: string;
    theme?: string;
    ipIds?: string[];
    channelIds?: string[];
  }) => {
    ok: boolean;
    message?: string;
    run?: Record<string, unknown>;
    workBrief?: string;
  };
  prepareTopMarketingOpportunities?: (input: { count?: number; instruction?: string }) => {
    ok: boolean;
    message?: string;
    proposal?: Record<string, unknown>;
  };
  getMarketingProposal?: (id?: string) => Record<string, unknown> | null;
  writeMarketingContent?: (input: {
    runId: string;
    itemId: string;
    title?: string;
    body: string;
    sources?: string[];
  }) => { ok: boolean; message?: string };
  submitMarketingContentForApproval?: (input: { runId: string; itemIds?: string[] }) => {
    ok: boolean;
    message?: string;
    submitted?: string[];
    skipped?: Array<{ itemId: string; reason: string }>;
  };
  listIps?: () => Array<Record<string, unknown>>;
  getIp?: (id: string) => Record<string, unknown> | null;
  assessIpCoverage?: (input?: { ipId?: string }) => Record<string, unknown>;
  listSkills?: () => Array<Record<string, unknown>>;
  getSkill?: (id: string) => Record<string, unknown> | null;
  requestEditorialMaterial?: (input: {
    campaignId?: string;
    proposalId?: string;
    ipId?: string;
    channel: string;
    format: string;
    brief: string;
    targetAudience?: string;
    title?: string;
    runReviewBoard?: boolean;
    requestingEmployeeId?: string;
  }) =>
    | Promise<{ ok: boolean; code?: string; message?: string; [key: string]: unknown }>
    | { ok: boolean; code?: string; message?: string; [key: string]: unknown };
};

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

const PROJECT_STATUSES = new Set(['planned', 'active', 'blocked', 'paused', 'completed', 'archived']);
const TASK_STATUS_SET = new Set<string>(TASK_STATUSES);

function projectPatch(request: Record<string, unknown>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (typeof request.title === 'string' && request.title.trim()) patch.title = request.title.trim();
  if (typeof request.status === 'string' && PROJECT_STATUSES.has(request.status)) patch.status = request.status;
  if (typeof request.phase === 'string') patch.phase = request.phase;
  if (typeof request.priority === 'string') patch.priority = request.priority;
  if (typeof request.health === 'string') patch.health = request.health;
  if (typeof request.nextAction === 'string') patch.nextAction = request.nextAction;
  if (typeof request.ipId === 'string' && request.ipId.trim()) patch.ipId = request.ipId.trim();
  return patch;
}

function taskPatch(request: Record<string, unknown>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (typeof request.title === 'string' && request.title.trim()) patch.title = request.title.trim();
  if (typeof request.description === 'string') patch.description = request.description;
  if (typeof request.status === 'string' && TASK_STATUS_SET.has(request.status)) patch.status = request.status;
  if (typeof request.priority === 'string') patch.priority = request.priority;
  if (typeof request.urgency === 'string') patch.urgency = request.urgency;
  if (typeof request.assignee === 'string') patch.assignee = request.assignee;
  if (typeof request.projectId === 'string' && request.projectId.trim()) patch.projectId = request.projectId.trim();
  if (typeof request.boardColumn === 'string') patch.boardColumn = request.boardColumn;
  if (typeof request.dueAt === 'string') patch.dueAt = request.dueAt;
  if (typeof request.startAt === 'string') patch.startAt = request.startAt;
  if (typeof request.scheduledStart === 'string') patch.scheduledStart = request.scheduledStart;
  if (typeof request.scheduledEnd === 'string') patch.scheduledEnd = request.scheduledEnd;
  if (typeof request.allDay === 'boolean') patch.allDay = request.allDay;
  if (typeof request.color === 'string') patch.color = request.color;
  if (typeof request.taskType === 'string') patch.taskType = request.taskType;
  if (Array.isArray(request.tags)) patch.tags = request.tags.map(String);
  return patch;
}

export async function executeOperationalTool(
  view: OperationalWorkspaceView,
  request: Record<string, unknown>,
  options?: { allowWrites?: boolean; actorEmployeeId?: string },
): Promise<{ ok: boolean; output: unknown }> {
  const tool = str(request.tool);
  const allowWrites = options?.allowWrites !== false;

  if ((OPERATIONAL_WRITE_TOOLS as readonly string[]).includes(tool) && !allowWrites) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }

  if (tool === 'listProjects') {
    const rows = view.listSummaries('project');
    return { ok: true, output: { projects: rows } };
  }
  if (tool === 'getProject') {
    const id = str(request.id);
    if (!id) return { ok: false, output: { message: 'getProject needs id.' } };
    const detail = view.getRecord(id);
    if (!detail || detail.entityType !== 'project') return { ok: false, output: { message: `Project not found: ${id}` } };
    return { ok: true, output: detail };
  }
  if (tool === 'createProject') {
    const title = str(request.title) || 'New project';
    const record = {
      title,
      status: typeof request.status === 'string' && PROJECT_STATUSES.has(request.status) ? request.status : 'planned',
      priority: typeof request.priority === 'string' ? request.priority : 'medium',
      health: typeof request.health === 'string' ? request.health : 'on_track',
      ...projectPatch(request),
    };
    const created = view.createEntity({
      entityType: 'project',
      record,
      ...(str(request.ipSlug) ? { ipSlug: str(request.ipSlug) } : {}),
    });
    return { ok: created.ok, output: created };
  }
  if (tool === 'updateProject') {
    const id = str(request.id);
    if (!id) return { ok: false, output: { message: 'updateProject needs id.' } };
    const detail = view.getRecord(id);
    if (!detail || detail.entityType !== 'project') return { ok: false, output: { message: `Project not found: ${id}` } };
    const patch = projectPatch(request);
    if (!Object.keys(patch).length) return { ok: false, output: { message: 'No recognised project fields to update.' } };
    const saved = view.saveEntity({ id, record: { ...detail.record, ...patch }, expectedRevision: detail.revision });
    return { ok: saved.ok, output: saved };
  }

  if (tool === 'listTasks') {
    const projectId = str(request.projectId);
    const status = str(request.status);
    let rows = view.listSummaries('task');
    if (projectId) rows = rows.filter((row) => row.projectId === projectId);
    if (status) rows = rows.filter((row) => row.status === status);
    return { ok: true, output: { tasks: rows.slice(0, 200) } };
  }
  if (tool === 'getTask') {
    const id = str(request.id);
    if (!id) return { ok: false, output: { message: 'getTask needs id.' } };
    const detail = view.getRecord(id);
    if (!detail || detail.entityType !== 'task') return { ok: false, output: { message: `Task not found: ${id}` } };
    return { ok: true, output: detail };
  }
  if (tool === 'createTask') {
    const title = str(request.title);
    if (!title) return { ok: false, output: { message: 'createTask needs title.' } };
    const record = {
      status: typeof request.status === 'string' && TASK_STATUS_SET.has(request.status) ? request.status : 'inbox',
      ...taskPatch(request),
      title,
    };
    const created = view.createEntity({
      entityType: 'task',
      record,
      ...(str(request.ipSlug) ? { ipSlug: str(request.ipSlug) } : {}),
    });
    return { ok: created.ok, output: created };
  }
  if (tool === 'updateTask') {
    const id = str(request.id);
    if (!id) return { ok: false, output: { message: 'updateTask needs id.' } };
    const detail = view.getRecord(id);
    if (!detail || detail.entityType !== 'task') return { ok: false, output: { message: `Task not found: ${id}` } };
    const patch = taskPatch(request);
    if (!Object.keys(patch).length) return { ok: false, output: { message: 'No recognised task fields to update.' } };
    if (typeof patch.status === 'string' && patch.status !== detail.record.status) {
      const moved = view.transitionTask(id, String(patch.status));
      if (!moved.ok) return { ok: false, output: moved };
      delete patch.status;
      const refreshed = view.getRecord(id);
      if (!refreshed) return { ok: moved.ok, output: moved };
      if (!Object.keys(patch).length) return { ok: true, output: { ok: true, id, status: refreshed.record.status } };
      const saved = view.saveEntity({ id, record: { ...refreshed.record, ...patch }, expectedRevision: refreshed.revision });
      return { ok: saved.ok, output: saved };
    }
    const saved = view.saveEntity({ id, record: { ...detail.record, ...patch }, expectedRevision: detail.revision });
    return { ok: saved.ok, output: saved };
  }
  if (tool === 'moveBoardCard') {
    const id = str(request.id);
    const status = str(request.status);
    if (!id || !status) return { ok: false, output: { message: 'moveBoardCard needs id and status.' } };
    if (!TASK_STATUS_SET.has(status)) return { ok: false, output: { message: `Unknown board status: ${status}` } };
    const moved = view.transitionTask(id, status as TaskStatus);
    return { ok: moved.ok, output: moved };
  }
  if (tool === 'scheduleTask') {
    const id = str(request.id);
    if (!id) return { ok: false, output: { message: 'scheduleTask needs id.' } };
    const detail = view.getRecord(id);
    if (!detail || detail.entityType !== 'task') return { ok: false, output: { message: `Task not found: ${id}` } };
    const patch = taskPatch({
      scheduledStart: request.scheduledStart,
      scheduledEnd: request.scheduledEnd,
      dueAt: request.dueAt,
      allDay: request.allDay,
      status: request.status === 'scheduled' ? 'scheduled' : undefined,
    });
    if (!Object.keys(patch).length) {
      return { ok: false, output: { message: 'scheduleTask needs scheduledStart, scheduledEnd, dueAt, and/or allDay.' } };
    }
    if (typeof patch.status === 'string') {
      const moved = view.transitionTask(id, String(patch.status));
      if (!moved.ok) return { ok: false, output: moved };
      delete patch.status;
      const refreshed = view.getRecord(id);
      if (!refreshed) return { ok: true, output: moved };
      const saved = view.saveEntity({ id, record: { ...refreshed.record, ...patch }, expectedRevision: refreshed.revision });
      return { ok: saved.ok, output: saved };
    }
    const saved = view.saveEntity({ id, record: { ...detail.record, ...patch }, expectedRevision: detail.revision });
    return { ok: saved.ok, output: saved };
  }

  if (tool === 'listSoe') {
    return { ok: true, output: { soes: view.listSoe() } };
  }
  if (tool === 'readSoeSection') {
    const id = str(request.id);
    const file = str(request.file);
    if (!id || !file) return { ok: false, output: { message: 'readSoeSection needs id and file.' } };
    const section = view.readSoeSection(id, file);
    if (!section.ok) return { ok: false, output: section };
    const limit = typeof request.limit === 'number' ? Math.min(Math.max(1, request.limit), 100) : 40;
    return {
      ok: true,
      output: {
        ...section,
        records: (section.records ?? []).slice(0, limit),
        truncated: (section.records?.length ?? 0) > limit,
      },
    };
  }
  if (tool === 'upsertSoeRecord') {
    const id = str(request.id);
    const file = str(request.file);
    const expectedSha = str(request.expectedSha);
    const record = asRecord(request.record);
    if (!id || !file || !expectedSha) {
      return { ok: false, output: { message: 'upsertSoeRecord needs id, file, expectedSha, and record.' } };
    }
    if (!Object.keys(record).length) return { ok: false, output: { message: 'upsertSoeRecord needs a non-empty record.' } };
    const result = view.upsertSoeRecord({
      id,
      file,
      expectedSha,
      record,
      ...(str(request.identity) ? { identity: str(request.identity) } : {}),
      create: request.create === true || !str(request.identity),
    });
    return { ok: result.ok, output: result };
  }

  if (tool === 'listNewsFeeds') {
    if (!view.listNewsFeeds) return { ok: false, output: { message: 'News tools are not attached.' } };
    const feeds = view.listNewsFeeds();
    const topics = view.listNewsTopics?.() ?? [];
    return {
      ok: true,
      output: {
        primary: 'folio',
        feeds,
        topics,
        note: 'Folio sources/topics are primary (News → Folio). origin=intelligence rows are legacy All News / Feeds tabs.',
      },
    };
  }
  if (tool === 'searchNews') {
    if (!view.searchNews) return { ok: false, output: { message: 'News tools are not attached.' } };
    return {
      ok: true,
      output: {
        items: view.searchNews({
          query: str(request.query),
          savedOnly: request.savedOnly === true,
          limit: typeof request.limit === 'number' ? request.limit : 40,
        }),
      },
    };
  }
  if (tool === 'getNewsItem') {
    if (!view.getNewsItem) return { ok: false, output: { message: 'News tools are not attached.' } };
    const id = str(request.id);
    if (!id) return { ok: false, output: { message: 'getNewsItem needs id.' } };
    const item = view.getNewsItem(id);
    return item ? { ok: true, output: item } : { ok: false, output: { message: `News item not found: ${id}` } };
  }
  if (tool === 'listNewsProfiles') {
    if (!view.listNewsProfiles) return { ok: false, output: { message: 'News tools are not attached.' } };
    return { ok: true, output: { profiles: view.listNewsProfiles() } };
  }
  if (tool === 'createNewsDigest') {
    if (!view.createNewsDigest) return { ok: false, output: { message: 'News tools are not attached.' } };
    const result = view.createNewsDigest({
      window: str(request.window) || undefined,
      profileId: str(request.profileId) || undefined,
    });
    return { ok: result.ok, output: result };
  }
  if (tool === 'proposeNewsActions') {
    if (!view.proposeNewsActions) return { ok: false, output: { message: 'News tools are not attached.' } };
    const id = str(request.id);
    if (!id) return { ok: false, output: { message: 'proposeNewsActions needs id.' } };
    const result = view.proposeNewsActions(id);
    return { ok: result.ok, output: result };
  }

  if (tool === 'listChannels') {
    if (!view.listChannels) return { ok: false, output: { message: 'Channel tools are not attached.' } };
    return { ok: true, output: { channels: view.listChannels() } };
  }
  if (tool === 'getChannel') {
    if (!view.getChannel) return { ok: false, output: { message: 'Channel tools are not attached.' } };
    const id = str(request.id);
    if (!id) return { ok: false, output: { message: 'getChannel needs id.' } };
    const channel = view.getChannel(id);
    return channel
      ? { ok: true, output: channel }
      : { ok: false, output: { message: `Channel not found: ${id}` } };
  }
  if (tool === 'listChannelOpportunities') {
    if (!view.listChannelOpportunities) return { ok: false, output: { message: 'Channel tools are not attached.' } };
    return {
      ok: true,
      output: {
        opportunities: view.listChannelOpportunities({
          status: str(request.status) || undefined,
          limit: typeof request.limit === 'number' ? request.limit : 40,
        }),
      },
    };
  }
  if (tool === 'listCoverageGaps') {
    if (!view.listCoverageGaps) return { ok: false, output: { message: 'Channel tools are not attached.' } };
    return { ok: true, output: { gaps: view.listCoverageGaps() } };
  }
  if (tool === 'analyseChannelGaps') {
    if (!view.analyseChannelGaps) return { ok: false, output: { message: 'Channel tools are not attached.' } };
    const topics = Array.isArray(request.strategicTopics)
      ? request.strategicTopics.filter((t): t is string => typeof t === 'string')
      : undefined;
    const result = view.analyseChannelGaps({ strategicTopics: topics });
    return { ok: result.ok, output: result };
  }
  if (tool === 'prioritiseChannelOpportunity') {
    if (!view.prioritiseChannelOpportunity) {
      return { ok: false, output: { message: 'Channel tools are not attached.' } };
    }
    const id = str(request.id);
    if (!id) return { ok: false, output: { message: 'prioritiseChannelOpportunity needs id.' } };
    const result = view.prioritiseChannelOpportunity({
      id,
      status: str(request.status) || 'prioritised',
      note: str(request.note) || undefined,
    });
    return { ok: result.ok, output: result };
  }

  if (tool === 'listMarketingEngineRuns') {
    if (!view.listMarketingEngineRuns) return { ok: false, output: { message: 'Marketing engine tools are not attached.' } };
    return { ok: true, output: { runs: view.listMarketingEngineRuns() } };
  }
  if (tool === 'proposeMarketingCampaign') {
    if (!view.proposeMarketingCampaign) {
      return { ok: false, output: { message: 'Marketing engine tools are not attached.' } };
    }
    const objective = str(request.objective);
    if (!objective) return { ok: false, output: { message: 'proposeMarketingCampaign needs objective.' } };
    const ipIds = Array.isArray(request.ipIds)
      ? request.ipIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : str(request.ipId)
        ? [str(request.ipId)]
        : undefined;
    const channelIds = Array.isArray(request.channelIds)
      ? request.channelIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : str(request.channel)
        ? [str(request.channel)]
        : undefined;
    const result = view.proposeMarketingCampaign({
      objective,
      audience: str(request.audience) || undefined,
      theme: str(request.theme) || undefined,
      ...(ipIds?.length ? { ipIds } : {}),
      ...(channelIds?.length ? { channelIds } : {}),
    });
    return { ok: result.ok, output: result };
  }
  if (tool === 'prepareTopMarketingOpportunities') {
    if (!view.prepareTopMarketingOpportunities) {
      return { ok: false, output: { message: 'Marketing engine tools are not attached.' } };
    }
    const count = typeof request.count === 'number' ? request.count : undefined;
    const result = view.prepareTopMarketingOpportunities({
      ...(count ? { count } : {}),
      ...(str(request.instruction) ? { instruction: str(request.instruction) } : {}),
    });
    return { ok: result.ok, output: result };
  }
  if (tool === 'getMarketingProposal') {
    if (!view.getMarketingProposal) return { ok: false, output: { message: 'Marketing engine tools are not attached.' } };
    const proposal = view.getMarketingProposal(str(request.id) || undefined);
    return proposal ? { ok: true, output: { proposal } } : { ok: false, output: { message: 'No marketing proposal found.' } };
  }
  if (tool === 'writeMarketingContent') {
    if (!view.writeMarketingContent) return { ok: false, output: { message: 'Marketing engine tools are not attached.' } };
    const runId = str(request.runId);
    const itemId = str(request.itemId);
    const body = str(request.body);
    if (!runId || !itemId || !body) {
      return { ok: false, output: { message: 'writeMarketingContent needs runId, itemId and body.' } };
    }
    const sources = Array.isArray(request.sources) ? request.sources.filter((s): s is string => typeof s === 'string') : undefined;
    const result = view.writeMarketingContent({
      runId,
      itemId,
      body,
      ...(str(request.title) ? { title: str(request.title) } : {}),
      ...(sources ? { sources } : {}),
    });
    return { ok: result.ok, output: result };
  }
  if (tool === 'submitMarketingContentForApproval') {
    if (!view.submitMarketingContentForApproval) {
      return { ok: false, output: { message: 'Marketing engine tools are not attached.' } };
    }
    const runId = str(request.runId);
    if (!runId) return { ok: false, output: { message: 'submitMarketingContentForApproval needs runId.' } };
    const itemIds = Array.isArray(request.itemIds) ? request.itemIds.filter((s): s is string => typeof s === 'string') : undefined;
    const result = view.submitMarketingContentForApproval({ runId, ...(itemIds?.length ? { itemIds } : {}) });
    return { ok: result.ok, output: result };
  }

  if (tool === 'listIps') {
    if (!view.listIps) return { ok: false, output: { message: 'IP tools are not attached.' } };
    return { ok: true, output: { ips: view.listIps() } };
  }
  if (tool === 'getIp') {
    if (!view.getIp) return { ok: false, output: { message: 'IP tools are not attached.' } };
    const id = str(request.id || request.ipId);
    if (!id) return { ok: false, output: { message: 'getIp needs id.' } };
    const ip = view.getIp(id);
    return ip ? { ok: true, output: ip } : { ok: false, output: { message: `IP not found: ${id}` } };
  }
  if (tool === 'assessIpCoverage') {
    if (!view.assessIpCoverage) return { ok: false, output: { message: 'IP coverage assessment tool is not attached.' } };
    const ipId = str(request.ipId) || undefined;
    const report = view.assessIpCoverage(ipId ? { ipId } : undefined);
    return { ok: true, output: report };
  }

  if (tool === 'listSkills') {
    if (!view.listSkills) return { ok: false, output: { message: 'Skills tools are not attached.' } };
    return { ok: true, output: { skills: view.listSkills() } };
  }
  if (tool === 'getSkill') {
    if (!view.getSkill) return { ok: false, output: { message: 'Skills tools are not attached.' } };
    const id = str(request.id || request.skillId);
    if (!id) return { ok: false, output: { message: 'getSkill needs id.' } };
    const skill = view.getSkill(id);
    return skill ? { ok: true, output: skill } : { ok: false, output: { message: `Skill not found: ${id}` } };
  }

  if (tool === 'requestEditorialMaterial') {
    if (!view.requestEditorialMaterial) {
      return { ok: false, output: { message: 'Editorial material bridge is not attached.' } };
    }
    const campaignId = str(request.campaignId) || undefined;
    const proposalId = str(request.proposalId) || undefined;
    const ipId = str(request.ipId) || undefined;
    const channel = str(request.channel);
    const format = str(request.format);
    const brief = str(request.brief);
    const targetAudience = str(request.targetAudience) || undefined;
    const title = str(request.title) || undefined;
    const runReviewBoard = typeof request.runReviewBoard === 'boolean' ? request.runReviewBoard : true;
    if (!campaignId && !proposalId) {
      return { ok: false, output: { message: 'requestEditorialMaterial needs campaignId or proposalId.' } };
    }
    if (!channel || !format || !brief) {
      return { ok: false, output: { message: 'requestEditorialMaterial needs channel, format, and brief.' } };
    }
    const result = await view.requestEditorialMaterial({
      ...(campaignId ? { campaignId } : {}),
      ...(proposalId ? { proposalId } : {}),
      ...(ipId ? { ipId } : {}),
      channel,
      format,
      brief,
      ...(targetAudience ? { targetAudience } : {}),
      ...(title ? { title } : {}),
      runReviewBoard,
      ...(options?.actorEmployeeId ? { requestingEmployeeId: options.actorEmployeeId } : {}),
    });
    return { ok: result.ok, output: result };
  }

  return { ok: false, output: { message: `Unknown operational tool: ${tool || '(missing)'}` } };
}
