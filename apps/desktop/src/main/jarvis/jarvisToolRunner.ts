import fs from 'node:fs';
import {
  executeOperationalTool,
  type OperationalToolName,
} from '@mmg/domain/agentSurfaces';
import { selectChiefOfStaff } from '@mmg/domain/workforce/chiefOfStaff';
import {
  executeWikiTool,
  loadVaultPages,
  readablePages,
  readManifest,
  resolveVault,
  rootPrincipal,
  type WikiPage,
  type WikiToolName,
} from '@mmg/domain/wiki';
import {
  buildCalendarEvents,
  queryCalendarEvents,
  type CalendarCampaignSource,
  type CalendarPromotionSource,
  type CalendarTaskSource,
} from '@mmg/domain/calendar';
import { TASK_STATUSES } from '@mmg/domain';
import {
  isJarvisToolName,
  normaliseJarvisBrowserUrl,
  validateJarvisNavigationRoute,
  type JarvisToolName,
} from '@mmg/domain/jarvis';
import { buildJarvisNewsFolioSummary } from '@mmg/domain/newsFolio';
import { documentsService } from '../documentsService.js';
import { knowledgeFoundationsService } from '../knowledgeFoundationsService.js';
import { libraryService } from '../libraryService.js';
import { newsFolioService } from '../newsFolioService.js';
import { newsIntelligenceService } from '../newsIntelligenceService.js';
import { runSearch } from '../searchService.js';
import { libraryWatcher } from '../watcher.js';
import { webAccessService } from '../webAccessService.js';
import { applicationStudioService } from '../workforce/applicationStudioService.js';
import { attentionService } from '../workforce/attentionService.js';
import { deliverablesService } from '../workforce/deliverablesService.js';
import { observabilityService } from '../workforce/observabilityService.js';
import { buildOperationalWorkspaceView } from '../workforce/operationalWorkspace.js';
import { skillsBankService } from '../workforce/skillsBankService.js';
import { workforceService } from '../workforce/workforceService.js';

/** Board columns shown in the Tasks Board UI (left → right), excluding closed archive lanes. */
const BOARD_COLUMNS: readonly string[] = TASK_STATUSES.filter(
  (status) => status !== 'rejected' && status !== 'cancelled' && status !== 'archived',
);
const BOARD_COLUMN_SET = new Set(BOARD_COLUMNS);

export const MAX_JARVIS_TOOL_OUTPUT_BYTES = 12 * 1024;
const MAX_WIKI_SEARCH_HITS = 20;
const MAX_WIKI_EXCERPT_CHARS = 180;
const MAX_FOLIO_REFRESH_ERRORS = 10;
const MAX_FOLIO_REFRESH_ERROR_CHARS = 160;
const BROAD_WIKI_QUERY_RE = /^(?:\*|all|wiki|summary|overview|index|list|pages|content|contents|everything|summarize(?:\s+the)?\s+wiki)?$/i;

const TRUNCATABLE_ARRAY_KEYS = [
  'output',
  'hits',
  'pages',
  'entries',
  'items',
  'tasks',
  'projects',
  'apps',
  'ips',
  'files',
  'staff',
  'openAssignments',
  'sources',
  'columns',
  'cards',
  'deliverables',
  'skills',
  'categories',
  'bottlenecks',
  'results',
] as const;

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function json(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function byteLen(text: string): number {
  return Buffer.byteLength(text, 'utf8');
}

function truncateUtf8(text: string, maxBytes: number): string {
  if (byteLen(text) <= maxBytes) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (byteLen(text.slice(0, mid)) <= maxBytes) lo = mid;
    else hi = mid - 1;
  }
  return text.slice(0, lo);
}

/**
 * Cap any serialized Jarvis tool output to `maxBytes` (default 12 KB),
 * preserving structured `{ truncated: true, totalMatches }` metadata when possible.
 */
export function boundToolOutput(
  value: unknown,
  maxBytes = MAX_JARVIS_TOOL_OUTPUT_BYTES,
): string {
  const raw = typeof value === 'string' ? value : json(value);
  if (byteLen(raw) <= maxBytes) return raw;

  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      parsed = null;
    }
  }

  let totalMatches: number | undefined;

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = { ...(parsed as Record<string, unknown>) };

    // 1. If a nested `output` object has a large `markdown` or `text` field (e.g. readWikiPage), trim it cleanly.
    if (obj.output && typeof obj.output === 'object' && !Array.isArray(obj.output)) {
      const out = { ...(obj.output as Record<string, unknown>) };
      for (const field of ['markdown', 'text', 'body', 'content'] as const) {
        if (typeof out[field] === 'string' && byteLen(out[field] as string) > maxBytes / 2) {
          const originalLength = (out[field] as string).length;
          const budget = Math.max(512, maxBytes - 1024);
          out[field] = `${truncateUtf8(out[field] as string, budget)}\n… [truncated]`;
          obj.output = out;
          obj.truncated = true;
          obj.originalLength = originalLength;
          obj.note = 'Page content was truncated to fit prompt budget.';
          const candidate = json(obj);
          if (byteLen(candidate) <= maxBytes) return candidate;
        }
      }
    }

    // 1b. If top-level `text` / `markdown` field is oversized (e.g. fetchWebPage), trim it cleanly.
    for (const field of ['text', 'markdown', 'body', 'content'] as const) {
      if (typeof obj[field] === 'string' && byteLen(obj[field] as string) > maxBytes / 2) {
        const originalLength = (obj[field] as string).length;
        const budget = Math.max(512, maxBytes - 1024);
        obj[field] = `${truncateUtf8(obj[field] as string, budget)}\n… [truncated]`;
        obj.truncated = true;
        obj.originalLength = originalLength;
        obj.note = 'Content was truncated to fit prompt budget.';
        const candidate = json(obj);
        if (byteLen(candidate) <= maxBytes) return candidate;
      }
    }

    // 2. If the object has a large array property, binary-search the largest prefix that fits.
    for (const key of TRUNCATABLE_ARRAY_KEYS) {
      const arr = obj[key];
      if (!Array.isArray(arr) || arr.length === 0) continue;
      totalMatches = arr.length;
      let lo = 0;
      let hi = arr.length;
      let best: string | null = null;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const candidateObj: Record<string, unknown> = {
          ...obj,
          [key]: arr.slice(0, mid),
          truncated: true,
          totalMatches: arr.length,
          returned: mid,
          note: `Result truncated to ${mid} of ${arr.length} items to fit prompt budget.`,
        };
        const candidate = json(candidateObj);
        if (byteLen(candidate) <= maxBytes) {
          best = candidate;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      if (best) return best;
    }
  }

  // 3. Final safety envelope guaranteed <= maxBytes.
  const envelopeBase = {
    ok:
      parsed && typeof parsed === 'object' && 'ok' in (parsed as Record<string, unknown>)
        ? Boolean((parsed as Record<string, unknown>).ok)
        : true,
    truncated: true,
    ...(totalMatches !== undefined ? { totalMatches } : {}),
    originalBytes: byteLen(raw),
    preview: '',
    note: `Tool output exceeded ${Math.round(maxBytes / 1024)} KB and was truncated.`,
  };
  const overhead = byteLen(json(envelopeBase));
  const previewBudget = Math.max(64, maxBytes - overhead - 16);
  const preview = truncateUtf8(raw, previewBudget);
  return json({ ...envelopeBase, preview });
}

function summarizeWikiPages(pages: readonly WikiPage[], limit = MAX_WIKI_SEARCH_HITS) {
  const capped = pages.slice(0, limit).map((page) => {
    const rawExcerpt = (page.description || page.body || '').replace(/\s+/g, ' ').trim();
    const excerpt =
      rawExcerpt.length > MAX_WIKI_EXCERPT_CHARS
        ? `${rawExcerpt.slice(0, MAX_WIKI_EXCERPT_CHARS - 1).trimEnd()}…`
        : rawExcerpt;
    return {
      pageId: page.id,
      path: page.relativePath,
      title: page.title,
      excerpt,
      ...(page.tags.length > 0 ? { tags: page.tags.slice(0, 5) } : {}),
    };
  });
  return {
    ok: true,
    mode: 'overview' as const,
    totalMatches: pages.length,
    returned: capped.length,
    truncated: pages.length > capped.length,
    output: capped,
  };
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function parseArgs(argsJson: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(argsJson || '{}') as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

async function runOperational(tool: OperationalToolName, args: Record<string, unknown>): Promise<string> {
  const result = await executeOperationalTool(buildOperationalWorkspaceView(), { tool, ...args }, { allowWrites: true });
  return json(result);
}

async function runWiki(tool: WikiToolName, args: Record<string, unknown>, principalId: string): Promise<string> {
  const libraryRoot = libraryService.getRoot();
  if (!libraryRoot) return json({ ok: false, message: 'Open a library first.' });
  const vaultRoot = resolveVault(libraryRoot);
  await yieldToEventLoop();
  const pages = fs.existsSync(vaultRoot) ? loadVaultPages(libraryRoot, vaultRoot) : [];
  const principal = rootPrincipal(principalId);

  if (tool === 'searchWiki') {
    const query = str(args.query);
    const readable = readablePages(pages, principal);
    if (!query || BROAD_WIKI_QUERY_RE.test(query)) {
      return json(summarizeWikiPages(readable, MAX_WIKI_SEARCH_HITS));
    }
    await yieldToEventLoop();
    const result = executeWikiTool(
      { pages, sources: [], extracted: new Map() },
      principal,
      { tool: 'searchWiki', query },
    );
    if (!result.ok) return json(result);
    const hits = Array.isArray(result.output) ? result.output : [];
    if (hits.length === 0 && /summary|overview|wiki|content/i.test(query)) {
      return json(summarizeWikiPages(readable, MAX_WIKI_SEARCH_HITS));
    }
    const cappedHits = hits.slice(0, MAX_WIKI_SEARCH_HITS).map((hit) => {
      if (!hit || typeof hit !== 'object') return hit;
      const h = hit as Record<string, unknown>;
      const snippet = typeof h.snippet === 'string' ? h.snippet.slice(0, MAX_WIKI_EXCERPT_CHARS) : undefined;
      return {
        pageId: h.pageId,
        path: h.path,
        title: h.title,
        score: h.score,
        ...(snippet ? { snippet } : {}),
      };
    });
    return json({
      ok: true,
      query,
      totalMatches: hits.length,
      returned: cappedHits.length,
      truncated: hits.length > cappedHits.length,
      output: cappedHits,
    });
  }

  const sources = fs.existsSync(vaultRoot) ? readManifest(vaultRoot).sources : [];
  const pageId = str(args.id || args.path || args.pageId || args.query);
  const result = executeWikiTool(
    { pages, sources, extracted: new Map() },
    principal,
    {
      tool,
      query: str(args.query) || undefined,
      pageId: pageId || undefined,
      sourceId: str(args.sourceId) || undefined,
    },
  );
  return json(result);
}

function resolveChiefOfStaff(
  employees: readonly { id: string; name?: string; title: string; status: string; positionId: string; standingAuthority?: readonly string[] }[],
  positions: readonly { id: string; templateKey?: string }[],
) {
  const byAuthority = selectChiefOfStaff(employees);
  if (byAuthority) return byAuthority;
  const posById = new Map(positions.map((p) => [p.id, p]));
  return employees.find((e) => {
    if (e.status === 'disabled' || e.status === 'inactive') return false;
    const pos = posById.get(e.positionId);
    return pos?.templateKey === 'chief_of_staff' || /chief of staff/i.test(e.title);
  });
}

function deskSummary(): unknown {
  const snap = workforceService.snapshot();
  if (!snap.ok) return { ok: false, message: snap.message };
  const desk = snap.desk;
  const templateKeyFor = (positionId: string) =>
    desk.snapshot.positions.find((p) => p.id === positionId)?.templateKey;
  return {
    ok: true,
    company: desk.company,
    employees: desk.snapshot.employees.map((e) => ({
      id: e.id,
      name: e.name,
      title: e.title,
      status: e.status,
      templateKey: templateKeyFor(e.positionId),
    })),
    workload: desk.workload,
    engineering: {
      running: desk.engineering.running,
      queued: desk.engineering.queued,
      queuedJobs: desk.engineering.queuedJobs?.length ?? 0,
      branches: desk.engineering.branches?.length ?? 0,
    },
    criticalPath: desk.criticalPath,
    conversationCount: desk.ctoConversations?.length ?? 0,
  };
}

function libraryOverview(): unknown {
  const snap = workforceService.snapshot();
  const attention = attentionService.list({});
  const projects = libraryService.query({ entityType: 'project' });
  const tasks = libraryService.query({ entityType: 'task' });
  return {
    ok: true,
    company: snap.ok ? snap.desk.company : null,
    staffCount: snap.ok ? snap.desk.snapshot.employees.filter((e) => e.status === 'active').length : 0,
    projectCount: projects.length,
    taskCount: tasks.length,
    attention: attention.ok
      ? attention.counts
      : { open: 0, critical: 0, watching: 0, snoozed: 0, resolved: 0 },
    note: 'Jarvis is not a workforce employee and does not appear on the org chart.',
  };
}

type BoardCard = {
  id: string;
  title: string;
  status: string;
  projectId?: string;
  assignee?: string;
  priority?: string;
  dueAt?: string;
};

function collectTaskCards(filters: {
  projectId?: string;
  assignee?: string;
  priority?: string;
  status?: string;
  query?: string;
}): BoardCard[] {
  const projectId = filters.projectId?.trim() || '';
  const assignee = filters.assignee?.trim().toLowerCase() || '';
  const priority = filters.priority?.trim().toLowerCase() || '';
  const status = filters.status?.trim().toLowerCase() || '';
  const query = filters.query?.trim().toLowerCase() || '';
  const rows = libraryService.getRecordsByTypeReadonly('task');
  const cards: BoardCard[] = [];
  for (const item of rows) {
    const rec = item.record as Record<string, unknown>;
    const title = str(rec.title) || item.title || item.id;
    const cardStatus = str(rec.status) || 'inbox';
    const cardProjectId = str(rec.projectId);
    const cardAssignee = str(rec.assignee);
    const cardPriority = str(rec.priority);
    const dueAt = str(rec.dueAt) || str(rec.scheduledEnd) || undefined;
    if (projectId && cardProjectId !== projectId) continue;
    if (status && cardStatus.toLowerCase() !== status) continue;
    if (assignee && cardAssignee.toLowerCase() !== assignee) continue;
    if (priority && cardPriority.toLowerCase() !== priority) continue;
    if (query) {
      const hay = `${item.id} ${title} ${str(rec.description)} ${cardAssignee} ${cardProjectId}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }
    cards.push({
      id: item.id,
      title,
      status: cardStatus,
      ...(cardProjectId ? { projectId: cardProjectId } : {}),
      ...(cardAssignee ? { assignee: cardAssignee } : {}),
      ...(cardPriority ? { priority: cardPriority } : {}),
      ...(dueAt ? { dueAt } : {}),
    });
  }
  return cards;
}

function buildBoardSnapshot(args: Record<string, unknown>, options?: { limitPerColumn?: number; sampleOnly?: boolean }) {
  if (!libraryService.getRoot()) return { ok: false as const, message: 'Open a library first.' };
  const projectId = str(args.projectId) || undefined;
  const assignee = str(args.assignee) || undefined;
  const priority = str(args.priority) || undefined;
  const limitPerColumn = Math.max(
    1,
    Math.min(
      40,
      typeof args.limitPerColumn === 'number'
        ? args.limitPerColumn
        : options?.limitPerColumn ?? (options?.sampleOnly ? 3 : 12),
    ),
  );
  const cards = collectTaskCards({ projectId, assignee, priority });
  const columns = BOARD_COLUMNS.map((columnStatus) => {
    const inColumn = cards.filter((card) => card.status === columnStatus);
    return {
      status: columnStatus,
      count: inColumn.length,
      cards: inColumn.slice(0, limitPerColumn),
      truncated: inColumn.length > limitPerColumn,
    };
  });
  const other = cards.filter((card) => !BOARD_COLUMN_SET.has(card.status));
  return {
    ok: true as const,
    projectId: projectId ?? null,
    assignee: assignee ?? null,
    priority: priority ?? null,
    totalTasks: cards.length,
    columns,
    ...(other.length > 0
      ? {
          otherStatuses: [
            {
              status: 'other',
              count: other.length,
              cards: other.slice(0, limitPerColumn),
              truncated: other.length > limitPerColumn,
            },
          ],
        }
      : {}),
    note: 'Board is the Tasks kanban for the open library. Use navigateToView with /boards or /boards?projectId=… to open it in the UI.',
  };
}

async function newsFolioSummary(limit: number): Promise<string> {
  const libraryOpen = Boolean(libraryService.getRoot());
  const folio = libraryOpen ? newsFolioService.overview() : { ok: false as const, message: 'Open a library first.' };
  const intelligence = libraryOpen ? newsIntelligenceService.overview() : { ok: false as const, message: 'Open a library first.' };
  const summary = buildJarvisNewsFolioSummary({
    libraryOpen,
    vault: folio.ok ? folio.vault : null,
    intelligenceFeeds: intelligence.ok
      ? intelligence.store.feeds.map((feed) => ({
          id: feed.id,
          title: feed.title,
          url: feed.url,
          enabled: feed.enabled,
          health: feed.health,
          lastFetchedAt: feed.lastFetchedAt,
        }))
      : [],
    intelligenceItemCount: intelligence.ok ? intelligence.store.items.length : 0,
    limit,
  });
  return json({
    ok: summary.emptyState !== 'library_closed',
    ...summary,
    limit,
  });
}

async function refreshNewsFolio(): Promise<string> {
  if (!libraryService.getRoot()) {
    return json({ ok: false, emptyState: 'library_closed', message: 'Open a library first.' });
  }
  const refreshed = await newsFolioService.refresh();
  if (!refreshed.ok) {
    return json({ ok: false, message: refreshed.message });
  }
  libraryWatcher.notifyMutation('news-folio');

  const sources = refreshed.vault?.sources ?? [];
  const articles = refreshed.vault?.articles ?? [];
  const summary = refreshed.summary;
  const sourcesChecked = summary
    ? summary.fetchedSources + summary.erroredSources
    : sources.filter((s) => s.enabled).length;
  const newItems = summary?.newArticles ?? refreshed.created ?? 0;
  const deduplicatedMerges = summary?.deduplicatedMerges ?? 0;
  const unreadCount = articles.filter((a) => !a.read).length;

  const latestFetchedAt = sources
    .map((s) => s.lastFetchedAt)
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .sort()
    .at(-1);
  const updatedAt = latestFetchedAt ?? new Date().toISOString();

  const allErrors = sources
    .filter((s) => s.enabled && s.lastStatus === 'error' && s.lastError)
    .map((s) => `${s.name}: ${String(s.lastError).slice(0, MAX_FOLIO_REFRESH_ERROR_CHARS)}`);
  const errors = allErrors.slice(0, MAX_FOLIO_REFRESH_ERRORS);

  return json({
    ok: true,
    sourcesChecked,
    fetchedSources: summary?.fetchedSources ?? Math.max(0, sourcesChecked - allErrors.length),
    erroredSources: summary?.erroredSources ?? allErrors.length,
    newItems,
    deduplicatedMerges,
    totalArticles: articles.length,
    unreadCount,
    updatedAt,
    message: refreshed.message,
    ...(errors.length > 0
      ? {
          errors,
          ...(allErrors.length > errors.length ? { errorsTruncated: allErrors.length - errors.length } : {}),
        }
      : {}),
  });
}

export async function runJarvisTool(
  name: string,
  argsJson: string,
  principalId: string,
): Promise<string> {
  const raw = await executeJarvisTool(name, argsJson, principalId);
  return boundToolOutput(raw);
}

async function executeJarvisTool(
  name: string,
  argsJson: string,
  principalId: string,
): Promise<string> {
  if (!isJarvisToolName(name)) {
    return json({ ok: false, message: `Tool "${name}" is not allowed for Jarvis.` });
  }
  const tool = name as JarvisToolName;
  const args = parseArgs(argsJson);

  switch (tool) {
    case 'getLibraryOverview':
      return json(libraryOverview());
    case 'getWorkforceDeskStatus':
      return json(deskSummary());
    case 'getNewsFolioSummary': {
      const limit = typeof args.limit === 'number' ? args.limit : 8;
      return newsFolioSummary(limit);
    }
    case 'refreshNewsFolio':
      return refreshNewsFolio();
    case 'listTasks': {
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      const limit =
        typeof args.limit === 'number' ? Math.max(1, Math.min(200, Math.floor(args.limit))) : 50;
      const cards = collectTaskCards({
        projectId: str(args.projectId) || undefined,
        assignee: str(args.assignee) || undefined,
        priority: str(args.priority) || undefined,
        status: str(args.status) || undefined,
        query: str(args.query) || undefined,
      });
      return json({
        ok: true,
        totalMatched: cards.length,
        returned: Math.min(limit, cards.length),
        truncated: cards.length > limit,
        tasks: cards.slice(0, limit),
      });
    }
    case 'listBoard':
      return json(buildBoardSnapshot(args));
    case 'getBoard':
      return json(buildBoardSnapshot(args, { sampleOnly: true, limitPerColumn: 3 }));
    case 'getTask':
    case 'listProjects':
    case 'getProject':
    case 'listNewsFeeds':
    case 'searchNews':
    case 'getNewsItem':
    case 'createTask':
    case 'scheduleTask':
      return runOperational(tool, args);
    case 'listCalendarEvents': {
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      const tasks: CalendarTaskSource[] = libraryService.getRecordsByTypeReadonly('task').map((item) => ({
        id: item.id,
        record: item.record as Record<string, unknown>,
      }));
      const campaigns: CalendarCampaignSource[] = libraryService
        .getRecordsByTypeReadonly('campaign')
        .map((item) => {
          const rec = item.record as Record<string, unknown>;
          return {
            id: item.id,
            title: str(rec.title) || undefined,
            status: str(rec.status) || undefined,
            startsAt: str(rec.startsAt) || undefined,
            endsAt: str(rec.endsAt) || undefined,
            projectId: str(rec.projectId) || undefined,
          };
        });
      const promotions: CalendarPromotionSource[] = libraryService
        .getRecordsByTypeReadonly('promotion')
        .map((item) => {
          const rec = item.record as Record<string, unknown>;
          return {
            id: item.id,
            title: str(rec.title) || undefined,
            status: str(rec.status) || undefined,
            scheduledAt: str(rec.scheduledAt) || undefined,
            publishedAt: str(rec.publishedAt) || undefined,
            campaignId: str(rec.campaignId) || undefined,
            channel: str(rec.channel) || undefined,
          };
        });
      const events = buildCalendarEvents({ tasks, campaigns, promotions });
      const result = queryCalendarEvents(events, {
        date: str(args.date) || undefined,
        from: str(args.from) || undefined,
        to: str(args.to) || undefined,
        query: str(args.query) || undefined,
        limit: typeof args.limit === 'number' ? args.limit : undefined,
      });
      return json({
        ok: true,
        ...result,
      });
    }
    case 'createCalendarEvent': {
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      const title = str(args.title);
      if (!title) return json({ ok: false, message: 'createCalendarEvent needs a title.' });
      const dateRaw = str(args.date);
      const startRaw = str(args.start);
      const endRaw = str(args.end);
      const isDateOnly = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
      const isIsoDateTime = (v: string) => /^\d{4}-\d{2}-\d{2}T/.test(v);

      let scheduledStart: string | undefined;
      let scheduledEnd: string | undefined;
      let dueAt: string | undefined;
      let allDay = typeof args.allDay === 'boolean' ? args.allDay : undefined;

      if (isIsoDateTime(startRaw)) {
        scheduledStart = startRaw;
        if (isIsoDateTime(endRaw)) scheduledEnd = endRaw;
        else if (isDateOnly(endRaw)) scheduledEnd = `${endRaw}T23:59:59.000Z`;
        if (allDay === undefined) allDay = false;
      } else if (isDateOnly(startRaw)) {
        scheduledStart = `${startRaw}T00:00:00.000Z`;
        if (isIsoDateTime(endRaw)) scheduledEnd = endRaw;
        else if (isDateOnly(endRaw)) scheduledEnd = `${endRaw}T23:59:59.000Z`;
        else dueAt = `${startRaw}T23:59:59.000Z`;
        if (allDay === undefined) allDay = true;
      } else if (isDateOnly(dateRaw)) {
        dueAt = `${dateRaw}T23:59:59.000Z`;
        if (allDay === undefined) allDay = true;
      } else if (isIsoDateTime(dateRaw)) {
        scheduledStart = dateRaw;
        if (allDay === undefined) allDay = false;
      } else {
        return json({
          ok: false,
          message: 'createCalendarEvent needs a valid date (YYYY-MM-DD) or start (ISO-8601 / YYYY-MM-DD).',
        });
      }

      const notes = str(args.notes);
      const status = str(args.status) || 'scheduled';
      const createArgs: Record<string, unknown> = {
        title,
        status,
        ...(scheduledStart ? { scheduledStart } : {}),
        ...(scheduledEnd ? { scheduledEnd } : {}),
        ...(dueAt ? { dueAt } : {}),
        ...(allDay !== undefined ? { allDay } : {}),
        ...(notes ? { description: notes } : {}),
        ...(str(args.projectId) ? { projectId: str(args.projectId) } : {}),
      };
      const created = await executeOperationalTool(
        buildOperationalWorkspaceView(),
        { tool: 'createTask', ...createArgs },
        { allowWrites: true },
      );
      if (!created.ok) return json(created);
      const out = created.output as { id?: string } | undefined;
      const taskId = out?.id ?? '';
      return json({
        ok: true,
        id: taskId,
        eventId: taskId ? `task:${taskId}` : undefined,
        title,
        start: scheduledStart ?? dateRaw,
        end: scheduledEnd ?? dueAt ?? dateRaw,
        allDay: Boolean(allDay),
        status,
        ...(notes ? { notes } : {}),
      });
    }
    case 'updateCalendarEvent': {
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      const rawId = str(args.id);
      if (!rawId) return json({ ok: false, message: 'updateCalendarEvent needs id.' });
      const taskId = rawId.startsWith('task:') ? rawId.slice(5) : rawId;
      const view = buildOperationalWorkspaceView();
      const detail = view.getRecord(taskId);
      if (!detail || detail.entityType !== 'task') {
        return json({ ok: false, message: `Calendar task event not found: ${rawId}` });
      }

      const dateRaw = str(args.date);
      const startRaw = str(args.start);
      const endRaw = str(args.end);
      const isDateOnly = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
      const isIsoDateTime = (v: string) => /^\d{4}-\d{2}-\d{2}T/.test(v);

      const requestedStatus = str(args.status);
      if (requestedStatus && requestedStatus !== detail.record.status) {
        const moved = view.transitionTask(taskId, requestedStatus);
        if (!moved.ok) return json({ ok: false, output: moved });
      }
      const current = view.getRecord(taskId) ?? detail;
      const nextRecord: Record<string, unknown> = { ...current.record };

      if (str(args.title)) nextRecord.title = str(args.title);
      if (str(args.notes)) nextRecord.description = str(args.notes);
      if (typeof args.allDay === 'boolean') nextRecord.allDay = args.allDay;

      if (isIsoDateTime(startRaw)) {
        // Rescheduling to a timed event: clear stale dueAt and update allDay unless explicitly set.
        delete nextRecord.dueAt;
        nextRecord.scheduledStart = startRaw;
        if (isIsoDateTime(endRaw)) nextRecord.scheduledEnd = endRaw;
        else if (isDateOnly(endRaw)) nextRecord.scheduledEnd = `${endRaw}T23:59:59.000Z`;
        else delete nextRecord.scheduledEnd;
        if (typeof args.allDay !== 'boolean') nextRecord.allDay = false;
      } else if (isDateOnly(startRaw)) {
        delete nextRecord.dueAt;
        nextRecord.scheduledStart = `${startRaw}T00:00:00.000Z`;
        if (isIsoDateTime(endRaw)) nextRecord.scheduledEnd = endRaw;
        else if (isDateOnly(endRaw)) nextRecord.scheduledEnd = `${endRaw}T23:59:59.000Z`;
        else delete nextRecord.scheduledEnd;
        if (typeof args.allDay !== 'boolean') nextRecord.allDay = true;
      } else if (isDateOnly(dateRaw)) {
        // Rescheduling to an all-day date: clear stale timed bounds so taskCalendarRange does not span old start -> new due.
        delete nextRecord.scheduledStart;
        delete nextRecord.scheduledEnd;
        nextRecord.dueAt = `${dateRaw}T23:59:59.000Z`;
        if (typeof args.allDay !== 'boolean') nextRecord.allDay = true;
      } else if (isIsoDateTime(dateRaw)) {
        delete nextRecord.dueAt;
        nextRecord.scheduledStart = dateRaw;
        if (isIsoDateTime(endRaw)) nextRecord.scheduledEnd = endRaw;
        else if (isDateOnly(endRaw)) nextRecord.scheduledEnd = `${endRaw}T23:59:59.000Z`;
        else delete nextRecord.scheduledEnd;
        if (typeof args.allDay !== 'boolean') nextRecord.allDay = false;
      } else if (isIsoDateTime(endRaw)) {
        nextRecord.scheduledEnd = endRaw;
      } else if (isDateOnly(endRaw)) {
        nextRecord.scheduledEnd = `${endRaw}T23:59:59.000Z`;
      }

      const saved = libraryService.save(
        {
          id: taskId,
          record: nextRecord,
          expectedRevision: current.revision,
        },
        { replace: true },
      );
      if (!saved.ok) return json({ ok: false, message: saved.message });
      return json({
        ok: true,
        id: taskId,
        eventId: `task:${taskId}`,
      });
    }
    case 'searchWiki':
    case 'readWikiPage':
    case 'getBacklinks':
      return runWiki(tool, args, principalId);
    case 'listAttention': {
      const listed = attentionService.list({
        includeClosed: args.includeClosed === true,
      });
      return json(listed);
    }
    case 'getAttentionItem': {
      const itemId = str(args.itemId);
      if (!itemId) return json({ ok: false, message: 'getAttentionItem needs itemId.' });
      const listed = attentionService.list({ includeClosed: true });
      if (!listed.ok) return json(listed);
      const item = listed.items.find((row) => row.id === itemId);
      return json(item ? { ok: true, item } : { ok: false, message: 'Attention item not found.' });
    }
    case 'prepareAttentionOpen': {
      const itemId = str(args.itemId);
      if (!itemId) return json({ ok: false, message: 'prepareAttentionOpen needs itemId.' });
      const listed = attentionService.list({ includeClosed: true });
      if (!listed.ok) return json(listed);
      const item = listed.items.find((row) => row.id === itemId);
      if (!item) return json({ ok: false, message: 'Attention item not found.' });
      return json({
        ok: true,
        route: `/workforce?attention=${encodeURIComponent(itemId)}`,
        item: { id: item.id, title: item.title, priority: item.priority, state: item.state },
        message: 'Open this route in Workforce to view the Attention item. Nothing was approved.',
      });
    }
    case 'navigateToView': {
      const rawRoute = str(args.route);
      const validated = validateJarvisNavigationRoute(rawRoute);
      if (!validated.ok) {
        return json({ ok: false, message: validated.message });
      }
      return json({
        ok: true,
        route: validated.route,
        label: validated.label,
        message: `Navigated Business Control Centre to ${validated.label} (${validated.route}).`,
      });
    }
    case 'navigateWebBrowser': {
      const rawUrl = str(args.url);
      const validated = normaliseJarvisBrowserUrl(rawUrl);
      if (!validated.ok) {
        return json({ ok: false, code: validated.code, message: validated.message });
      }
      return json({
        ok: true,
        url: validated.url,
        message: `Opened ${validated.url} in the Jarvis web browser pane.`,
      });
    }
    case 'createAssignment': {
      const title = str(args.title);
      if (!title) {
        return json({ ok: false, message: 'createAssignment needs a title.' });
      }
      const snap = workforceService.snapshot();
      if (!snap.ok) return json(snap);
      const cos = resolveChiefOfStaff(snap.desk.snapshot.employees, snap.desk.snapshot.positions);
      if (!cos) {
        return json({ ok: false, message: 'No active Chief of Staff was found on the workforce org chart.' });
      }
      const requestedEmployeeId = str(args.employeeId);
      const redirected = Boolean(requestedEmployeeId && requestedEmployeeId !== cos.id);
      const cosName = cos.name ?? cos.title;
      // Always place Jarvis-created assignments on the Chief of Staff's queue with workKind='planning'
      // so Jarvis can never drop assignments directly onto the Software Engineer or other staff.
      const result = await workforceService.command({
        action: 'createAssignment',
        employeeId: cos.id,
        workKind: 'planning',
        title,
        acceptanceCriteria: str(args.acceptanceCriteria) || title,
      });
      return json({
        ok: result.ok,
        employeeId: cos.id,
        employeeName: cosName,
        redirectedToChiefOfStaff: redirected,
        message: result.ok
          ? `Assigned to ${cosName} (${cos.title}). Jarvis only sends assignments to the Chief of Staff, who delegates to the team.`
          : result.message,
        focusEmployeeId: cos.id,
      });
    }
    case 'prepareDelegation': {
      const snap = workforceService.snapshot();
      if (!snap.ok) return json(snap);
      const cos = resolveChiefOfStaff(snap.desk.snapshot.employees, snap.desk.snapshot.positions);
      const title = str(args.title);
      if (!title) return json({ ok: false, message: 'prepareDelegation needs a title.' });
      if (!cos) {
        return json({
          ok: false,
          message: 'No active Chief of Staff was found on the workforce org chart.',
        });
      }
      const cosName = cos.name ?? cos.title;
      // Jarvis may only route work to the Chief of Staff (never directly onto engineers or other staff).
      const result = await workforceService.command({
        action: 'createAssignment',
        employeeId: cos.id,
        workKind: 'planning',
        title,
        acceptanceCriteria: str(args.acceptanceCriteria) || title,
      });
      return json({
        ok: result.ok,
        message: result.ok
          ? `Queued for ${cosName} (${cos.title}) to plan and delegate. Jarvis only sends assignments to the Chief of Staff.`
          : result.message,
        supervisorId: cos.id,
        assigneeId: cos.id,
        title,
      });
    }
    case 'searchKnowledgeFoundations': {
      const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(100, args.limit)) : 25;
      const res = knowledgeFoundationsService.searchEntries({
        query: str(args.query) || undefined,
        packageSlug: str(args.packageSlug) || undefined,
        domain: str(args.domain) || undefined,
        tag: str(args.tag) || undefined,
        limit,
      });
      if (!res.ok) return json(res);
      return json({
        ok: true,
        totalInstalled: res.totalInstalled,
        count: res.entries.length,
        entries: res.entries.map((entry) => ({
          id: entry.id,
          title: entry.title,
          type: entry.type,
          packageSlug: entry.packageSlug,
          excerpt: entry.excerpt,
          status: entry.status,
          authority: entry.authority,
          tags: entry.tags,
        })),
      });
    }
    case 'getKnowledgeEntry': {
      const id = str(args.id);
      if (!id) return json({ ok: false, message: 'getKnowledgeEntry needs id.' });
      return json(knowledgeFoundationsService.getEntry(id));
    }
    case 'listAppsAndIps': {
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      const kind = str(args.kind) || 'all';
      const includeApps = kind === 'all' || kind === 'apps';
      const includeIps = kind === 'all' || kind === 'ips';
      const appsRes = includeApps ? applicationStudioService.listProjects(60) : null;
      const apps = appsRes && appsRes.ok
        ? appsRes.projects.map((p) => ({
            id: p.id,
            title: p.title,
            objective: p.objective,
            templateId: p.templateId,
            applicationClass: p.applicationClass,
            deploymentState: p.deploymentState,
            previewState: p.runtime?.previewState ?? 'stopped',
            updatedAt: p.updatedAt,
          }))
        : [];
      const ips = includeIps
        ? libraryService.getRecordsByTypeReadonly('ip').map((item) => {
            const rec = item.record as Record<string, unknown>;
            return {
              id: item.id,
              title: String(rec.title ?? item.title ?? item.id),
              code: typeof rec.code === 'string' ? rec.code : undefined,
              status: typeof rec.status === 'string' ? rec.status : undefined,
              summary: typeof rec.summary === 'string' ? rec.summary : (typeof rec.description === 'string' ? rec.description : undefined),
            };
          })
        : [];
      return json({
        ok: true,
        kind,
        appCount: apps.length,
        ipCount: ips.length,
        apps,
        ips,
      });
    }
    case 'getAppOrIp': {
      const id = str(args.id);
      if (!id) return json({ ok: false, message: 'getAppOrIp needs id.' });
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      const appRes = applicationStudioService.getProject(id);
      if (appRes.ok) {
        return json({ ok: true, kind: 'app', app: appRes.project, fileCount: appRes.files.length, files: appRes.files.slice(0, 30) });
      }
      const ipMatch = libraryService.getRecordsByTypeReadonly('ip').find((item) => item.id === id);
      if (ipMatch) {
        return json({ ok: true, kind: 'ip', ip: ipMatch.record });
      }
      return json({ ok: false, message: `Application or IP "${id}" not found.` });
    }
    case 'listWorkLog': {
      const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(100, args.limit)) : 25;
      const datePresetRaw = str(args.datePreset);
      const datePreset =
        datePresetRaw === '7d' || datePresetRaw === '30d' || datePresetRaw === '90d' || datePresetRaw === '1y'
          ? datePresetRaw
          : 'all';
      const statusRaw = str(args.status);
      const outcome =
        statusRaw === 'all' ||
        statusRaw === 'open' ||
        statusRaw === 'completed' ||
        statusRaw === 'approved' ||
        statusRaw === 'auto_approved' ||
        statusRaw === 'discarded' ||
        statusRaw === 'failed'
          ? statusRaw
          : undefined;
      const res = workforceService.workLog({
        query: str(args.search) || undefined,
        employeeId: str(args.employeeId) || undefined,
        datePreset,
        ...(outcome ? { outcome } : {}),
      });
      if (!res.ok) return json(res);
      const entries = res.result.entries.slice(0, limit).map((entry) => ({
        taskId: entry.taskId,
        category: entry.category,
        title: entry.title,
        status: entry.status,
        outcome: entry.outcome,
        outcomeLabel: entry.outcomeLabel,
        assigneeLabel: entry.assigneeLabel,
        unitTitle: entry.unitTitle,
        startedAt: entry.startedAt ?? null,
        summary: entry.description ?? null,
      }));
      return json({
        ok: true,
        organizationName: res.organizationName,
        total: res.result.totalMatched,
        returned: entries.length,
        stats: res.result.stats,
        entries,
      });
    }
    case 'getWorkforceOrgChart': {
      const snap = workforceService.snapshot();
      if (!snap.ok) return json(snap);
      const { units, positions, employees, tasks } = snap.desk.snapshot;
      const cos = resolveChiefOfStaff(employees, positions);
      const unitById = new Map(units.map((u) => [u.id, u]));
      const posById = new Map(positions.map((p) => [p.id, p]));
      const presenceByEmployeeId = new Map(snap.desk.presence.map((p) => [p.employeeId, p]));
      const openTasks = tasks.filter((t) => {
        const lifecycle = t.assignment?.lifecycle as string | undefined;
        return t.status !== 'done' && lifecycle !== 'canceled' && lifecycle !== 'completed';
      });
      return json({
        ok: true,
        company: snap.desk.company,
        chiefOfStaff: cos ? { id: cos.id, name: cos.name ?? cos.title, title: cos.title, status: cos.status } : null,
        departments: units.map((u) => ({
          id: u.id,
          title: u.title,
          parentUnitId: u.parentUnitId ?? null,
        })),
        positions: positions.map((p) => ({
          id: p.id,
          title: p.title,
          unitId: p.unitId,
          templateKey: p.templateKey,
        })),
        staff: employees.map((e) => {
          const pos = posById.get(e.positionId);
          const unit = pos ? unitById.get(pos.unitId) : undefined;
          const presenceRow = presenceByEmployeeId.get(e.id);
          const openForEmployee = openTasks.filter((t) => t.assignment?.assigneeEmployeeId === e.id);
          return {
            id: e.id,
            name: e.name ?? e.title,
            title: e.title,
            status: e.status,
            presence: presenceRow
              ? {
                  state: presenceRow.presence,
                  note: presenceRow.note,
                  reason: presenceRow.reason,
                  sessionLine: presenceRow.sessionLine ?? null,
                }
              : null,
            department: unit?.title ?? null,
            templateKey: pos?.templateKey ?? null,
            openAssignmentCount: openForEmployee.length,
          };
        }),
        openAssignments: openTasks.slice(0, 30).map((t) => ({
          id: t.id,
          title: t.title,
          status: t.status,
          lifecycle: t.assignment?.lifecycle ?? null,
          assigneeEmployeeId: t.assignment?.assigneeEmployeeId ?? null,
        })),
      });
    }
    case 'listDocuments': {
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      const catalogue = documentsService.get();
      return json({
        ok: true,
        categoryCount: catalogue.categories.length,
        categories: catalogue.categories.map((category) => ({
          id: category.id,
          title: category.title,
          rootFolder: category.rootFolder ?? null,
          entryCount: category.entries.length,
          entries: category.entries.slice(0, 20).map((entry) => ({
            id: entry.id,
            title: entry.title ?? entry.id,
            ...(entry.relativePath ? { relativePath: entry.relativePath } : {}),
          })),
        })),
        note: 'Documents catalogue only — use navigateToView with /documents to browse files in the UI.',
      });
    }
    case 'listDeliverables': {
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      try {
        deliverablesService.syncFromLibrary();
      } catch {
        // Soft-fail sync; still attempt list.
      }
      const lifecycle = str(args.lifecycle).toLowerCase();
      const limit =
        typeof args.limit === 'number' ? Math.max(1, Math.min(100, Math.floor(args.limit))) : 40;
      let rows = deliverablesService.list();
      if (lifecycle) {
        rows = rows.filter((row) => String(row.lifecycle ?? '').toLowerCase() === lifecycle);
      }
      return json({
        ok: true,
        totalMatched: rows.length,
        returned: Math.min(limit, rows.length),
        truncated: rows.length > limit,
        deliverables: rows.slice(0, limit).map((row) => ({
          id: row.id,
          title: row.title,
          lifecycle: row.lifecycle,
          type: row.type,
          workSpecId: row.workSpecId ?? null,
          updatedAt: row.updatedAt ?? null,
        })),
      });
    }
    case 'getDeliverable': {
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      const id = str(args.id);
      if (!id) return json({ ok: false, message: 'getDeliverable needs id.' });
      const row = deliverablesService.get(id);
      if (!row) return json({ ok: false, message: `Deliverable not found: ${id}` });
      return json({ ok: true, deliverable: row });
    }
    case 'listSkills': {
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      const listed = skillsBankService.list();
      if (!listed.ok) return json(listed);
      const limit =
        typeof args.limit === 'number' ? Math.max(1, Math.min(100, Math.floor(args.limit))) : 50;
      const skills = listed.skills.slice(0, limit).map((skill) => ({
        id: skill.id,
        title: skill.title ?? skill.id,
        status: skill.status,
        ...(skill.description ? { description: skill.description.slice(0, 180) } : {}),
        ...(skill.tags?.length ? { tags: skill.tags.slice(0, 8) } : {}),
      }));
      return json({
        ok: true,
        total: listed.skills.length,
        returned: skills.length,
        truncated: listed.skills.length > skills.length,
        skills,
      });
    }
    case 'searchLibrary': {
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      const query = str(args.query);
      if (!query) return json({ ok: false, message: 'searchLibrary needs query.' });
      const limit =
        typeof args.limit === 'number' ? Math.max(1, Math.min(50, Math.floor(args.limit))) : 20;
      try {
        const result = runSearch({ q: query, limit });
        return json({
          ok: true,
          query,
          totalMatched: result.hits.length,
          returned: Math.min(limit, result.hits.length),
          hits: result.hits.slice(0, limit).map((hit) => ({
            entityId: hit.entityId,
            entityType: hit.entityType,
            title: hit.title,
            kind: hit.kind,
            path: hit.path,
            ...(hit.excerpt ? { excerpt: String(hit.excerpt).slice(0, 180) } : {}),
          })),
        });
      } catch (err) {
        return json({
          ok: false,
          message: err instanceof Error ? err.message : 'Library search failed.',
        });
      }
    }
    case 'getMissionControlSummary': {
      if (!libraryService.getRoot()) return json({ ok: false, message: 'Open a library first.' });
      const bottleneckLimit =
        typeof args.bottleneckLimit === 'number'
          ? Math.max(1, Math.min(20, Math.floor(args.bottleneckLimit)))
          : 8;
      try {
        const health = observabilityService.health();
        const bottlenecks = observabilityService.listBottlenecks(bottleneckLimit);
        return json({
          ok: true,
          health,
          bottlenecks,
          note: 'Use navigateToView with /mission-control to open the Mission Control UI.',
        });
      } catch (err) {
        return json({
          ok: false,
          message: err instanceof Error ? err.message : 'Mission Control summary unavailable.',
        });
      }
    }
    case 'searchWeb': {
      const query = str(args.query);
      if (!query) return json({ ok: false, message: 'searchWeb needs a query.' });
      const maxResults = typeof args.maxResults === 'number' ? args.maxResults : undefined;
      const freshnessRaw = str(args.freshness);
      const freshness =
        freshnessRaw === 'day' ||
        freshnessRaw === 'week' ||
        freshnessRaw === 'month' ||
        freshnessRaw === 'year'
          ? freshnessRaw
          : undefined;
      const result = await webAccessService.searchWeb({ query, maxResults, freshness });
      return json(result);
    }
    case 'fetchWebPage': {
      const url = str(args.url);
      if (!url) return json({ ok: false, message: 'fetchWebPage needs a url.' });
      const maxChars = typeof args.maxChars === 'number' ? args.maxChars : undefined;
      const render = typeof args.render === 'boolean' ? args.render : undefined;
      const result = await webAccessService.fetchWebPage({
        url,
        ...(maxChars !== undefined ? { maxChars } : {}),
        ...(render !== undefined ? { render } : {}),
      });
      return json(result);
    }
    case 'extractWebPageImages': {
      const url = str(args.url);
      if (!url) return json({ ok: false, message: 'extractWebPageImages needs a url.' });
      const maxImages = typeof args.maxImages === 'number' ? args.maxImages : undefined;
      const render = typeof args.render === 'boolean' ? args.render : undefined;
      const result = await webAccessService.extractWebPageImages({
        url,
        ...(maxImages !== undefined ? { maxImages } : {}),
        ...(render !== undefined ? { render } : {}),
      });
      return json(result);
    }
    case 'importWebImage': {
      const imageUrl = str(args.imageUrl);
      if (!imageUrl) return json({ ok: false, message: 'importWebImage needs an imageUrl.' });
      const pageUrl = str(args.pageUrl) || undefined;
      const title = str(args.title) || undefined;
      const alt = str(args.alt) || undefined;
      const collectionId = str(args.collectionId) || undefined;
      const tags = Array.isArray(args.tags)
        ? args.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).map((t) => t.trim())
        : undefined;
      const result = await webAccessService.downloadWebImage({
        imageUrl,
        ...(pageUrl ? { pageUrl } : {}),
        ...(title ? { title } : {}),
        ...(alt ? { alt } : {}),
        ...(tags && tags.length > 0 ? { tags } : {}),
        ...(collectionId ? { collectionId } : {}),
      });
      return json(result);
    }
    case 'prepareChiefOfStaffHandoff': {
      const request = str(args.request);
      if (!request) {
        return json({ ok: false, message: 'prepareChiefOfStaffHandoff needs a request.' });
      }
      const snap = workforceService.snapshot();
      if (!snap.ok) return json(snap);
      const cos = resolveChiefOfStaff(snap.desk.snapshot.employees, snap.desk.snapshot.positions);
      if (!cos) {
        return json({ ok: false, message: 'No active Chief of Staff (Cosner) was found on the workforce org chart.' });
      }
      const cosName = cos.name ?? cos.title;
      const context = str(args.context);
      const priority = str(args.priority) || 'normal';
      const handoffLines = [
        `[Jarvis Handoff — Priority: ${priority}]`,
        `Owner request: ${request}`,
        ...(context ? [`Context: ${context}`] : []),
      ];
      const handoffText = handoffLines.join('\n');
      let conversationId: string | null = null;
      if (process.env.VITEST) {
        const result = workforceService.command({
          action: 'say',
          employeeId: cos.id,
          text: handoffText,
        });
        if (!result.ok) {
          return json({ ok: false, message: result.message });
        }
        conversationId = result.desk.ctoConversations?.find((c) => c.employeeId === cos.id)?.id ?? null;
      } else {
        // Kick off live Chief of Staff turn: workforceService.converse persists & broadcasts
        // the instruction synchronously before awaiting the CLI reply in the background.
        void workforceService.converse({
          action: 'say',
          employeeId: cos.id,
          text: handoffText,
        }).catch(() => undefined);
        const after = workforceService.snapshot();
        if (after.ok) {
          conversationId = after.desk.ctoConversations?.find((c) => c.employeeId === cos.id)?.id ?? null;
        }
      }
      return json({
        ok: true,
        employeeId: cos.id,
        employeeName: cosName,
        title: cos.title,
        conversationId,
        handoffText,
        message: `Delivered handoff to ${cosName} (${cos.title}) and started their response in their desk thread.`,
      });
    }
    default:
      return json({ ok: false, message: `Unhandled Jarvis tool: ${tool}` });
  }
}
