import path from 'node:path';
import {
  computeRecommendations,
  findProductRoot,
  readIndex,
  readLibrarySummary,
  rebuildIndex,
  relocatedLibraryRoot,
  type GeneratedIndex,
} from '@mmg/domain';
import {
  IPC,
  type GlobalTrackerFeedItemDto,
  type GlobalTrackerLibraryDto,
  type GlobalTrackerPulseDto,
  type GlobalTrackerSnapshotDto,
  type GlobalTrackerTaskCloudItemDto,
  type LibrarySummaryDto,
} from '../shared/contracts.js';
import { loadSettings, saveSettings } from './settingsStore.js';

/** Board-active work — aligned with Dashboard board pulse, not only strict WIP. */
const WORKING_ON_STATUSES = new Set([
  'planned',
  'in_progress',
  'blocked',
  'founder_review',
  'approved',
  'scheduled',
]);
const STRICT_WIP = new Set(['in_progress', 'blocked', 'founder_review']);
const CLOSED = new Set(['completed', 'cancelled', 'archived', 'rejected']);
const OPEN_COVERAGE = new Set(['missing', 'planned', 'scheduled', 'unassessed']);
const SEVERITY_RANK: Record<GlobalTrackerFeedItemDto['severity'], number> = {
  critical: 0,
  urgent: 1,
  attention: 2,
  info: 3,
};

const emptyPulse = (): GlobalTrackerPulseDto => ({
  openTasks: 0,
  overdueTasks: 0,
  wipTasks: 0,
  blockedTasks: 0,
  atRiskProjects: 0,
  openCoverageGaps: 0,
  attentionItems: 0,
  criticalFindings: 0,
  urgentRecommendations: 0,
});

function normalizePulse(partial?: Partial<GlobalTrackerPulseDto>): GlobalTrackerPulseDto {
  const base = emptyPulse();
  if (!partial) return base;
  return {
    openTasks: partial.openTasks ?? base.openTasks,
    overdueTasks: partial.overdueTasks ?? base.overdueTasks,
    wipTasks: partial.wipTasks ?? base.wipTasks,
    blockedTasks: partial.blockedTasks ?? base.blockedTasks,
    atRiskProjects: partial.atRiskProjects ?? base.atRiskProjects,
    openCoverageGaps: partial.openCoverageGaps ?? base.openCoverageGaps,
    attentionItems: partial.attentionItems ?? base.attentionItems,
    criticalFindings: partial.criticalFindings ?? base.criticalFindings,
    urgentRecommendations: partial.urgentRecommendations ?? base.urgentRecommendations,
  };
}

type CacheEntry = { at: number; snapshot: GlobalTrackerSnapshotDto };
let cache: CacheEntry | null = null;
const CACHE_TTL_MS = 15_000;

function sameRoot(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

function resolveTrackedRoots(): string[] {
  const settings = loadSettings();
  const productRoot = findProductRoot(process.cwd());
  const stored = (settings.trackedLibraryRoots ?? [])
    .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    .map((r) => relocatedLibraryRoot(r, productRoot));

  const validStored = stored.filter((root) => Boolean(readLibrarySummary(root)));
  const active =
    settings.libraryRoot && readLibrarySummary(relocatedLibraryRoot(settings.libraryRoot, productRoot))
      ? [relocatedLibraryRoot(settings.libraryRoot, productRoot)]
      : [];
  const recovered = [...active, ...validStored].filter(
    (root, index, roots) => roots.findIndex((candidate) => sameRoot(candidate, root)) === index,
  );

  // Keep temporarily unavailable tracked roots visible when no valid replacement
  // can be discovered. Otherwise repair stale paths after a checkout/home move.
  const roots = recovered.length > 0 ? recovered : [...new Set(stored)];
  if (
    roots.length !== stored.length ||
    roots.some((root, index) => !sameRoot(root, stored[index]))
  ) {
    saveSettings({ trackedLibraryRoots: roots });
  }
  return roots;
}

function loadIndexForRoot(root: string): GeneratedIndex {
  return readIndex(root) ?? rebuildIndex(root);
}

function buildLibrarySlice(
  root: string,
  activeRoot: string | null,
  now: number,
): {
  library: GlobalTrackerLibraryDto;
  wip: GlobalTrackerFeedItemDto[];
  attention: GlobalTrackerFeedItemDto[];
  taskCloud: GlobalTrackerTaskCloudItemDto[];
} {
  const summary = readLibrarySummary(root);
  if (!summary) {
    return {
      library: {
        root,
        name: path.basename(root),
        id: '',
        active: sameRoot(root, activeRoot),
        ok: false,
        error: 'Not a valid library root (mmg.json missing or invalid)',
        pulse: emptyPulse(),
      },
      wip: [],
      attention: [],
      taskCloud: [],
    };
  }

  try {
    const index = loadIndexForRoot(root);
    const tasks = index.entities.filter((e) => e.entityType === 'task');
    const projects = index.entities.filter((e) => e.entityType === 'project');
    const openTasks = tasks.filter((t) => !CLOSED.has(String(t.status ?? '')));
    const overdueTasks = openTasks.filter((t) => t.dueAt && Date.parse(t.dueAt) < now);
    const wipTasks = openTasks.filter((t) => STRICT_WIP.has(String(t.status ?? '')));
    const workingOn = openTasks.filter((t) => WORKING_ON_STATUSES.has(String(t.status ?? '')));
    const blockedTasks = openTasks.filter((t) => t.status === 'blocked');
    const atRiskProjects = projects.filter(
      (p) => p.health === 'at_risk' || p.health === 'blocked' || p.health === 'critical',
    );
    const openCoverageGaps = index.coverage.filter((c) => OPEN_COVERAGE.has(c.state)).length;
    const criticalFindings = index.findings.filter(
      (f) => f.severity === 'critical' || f.severity === 'error',
    ).length;

    // Include coverage so Global Tracker reflects the same gaps Dashboard coverage widget shows.
    const allRecs = computeRecommendations({
      entities: index.entities.map((e) => ({
        id: e.id,
        entityType: e.entityType,
        title: e.title,
        status: e.status,
        priority: e.priority,
        health: e.health,
        dueAt: e.dueAt,
        ipId: e.ipId,
        assetId: e.assetId,
      })),
      coverage: index.coverage,
      findings: index.findings,
    });
    const opsRecs = allRecs.filter((r) => r.category !== 'coverage');
    const coverageRecs = allRecs.filter((r) => r.category === 'coverage');
    const urgentRecs = allRecs.filter((r) => r.severity === 'critical' || r.severity === 'urgent');
    const attentionLevelRecs = allRecs.filter(
      (r) => r.severity === 'critical' || r.severity === 'urgent' || r.severity === 'attention',
    );

    const pulse: GlobalTrackerPulseDto = {
      openTasks: openTasks.length,
      overdueTasks: overdueTasks.length,
      wipTasks: wipTasks.length,
      blockedTasks: blockedTasks.length,
      atRiskProjects: atRiskProjects.length,
      openCoverageGaps,
      attentionItems: attentionLevelRecs.length,
      criticalFindings,
      urgentRecommendations: urgentRecs.length,
    };

    const wip: GlobalTrackerFeedItemDto[] = workingOn.map((t) => ({
      id: `wip:${root}:${t.id}`,
      libraryRoot: root,
      libraryName: summary.name,
      kind: 'wip' as const,
      severity:
        t.status === 'blocked'
          ? ('urgent' as const)
          : STRICT_WIP.has(String(t.status ?? ''))
            ? ('attention' as const)
            : ('info' as const),
      title: t.title ?? t.id,
      reason: `Status: ${t.status ?? 'unknown'}${t.dueAt ? ` · due ${t.dueAt.slice(0, 10)}` : ''}`,
      entityId: t.id,
      entityType: 'task',
      status: t.status,
      dueAt: t.dueAt,
    }));

    // Open tasks not already in working-on (e.g. backlog) still surface if overdue/urgent.
    const urgentFromTasks: GlobalTrackerFeedItemDto[] = [
      ...overdueTasks.map((t) => ({
        id: `overdue:${root}:${t.id}`,
        libraryRoot: root,
        libraryName: summary.name,
        kind: 'urgent' as const,
        severity: 'urgent' as const,
        title: t.title ?? t.id,
        reason: `Overdue${t.dueAt ? ` since ${t.dueAt.slice(0, 10)}` : ''}`,
        entityId: t.id,
        entityType: 'task',
        status: t.status,
        dueAt: t.dueAt,
      })),
      ...openTasks
        .filter((t) => t.urgency === 'urgent' && !overdueTasks.some((o) => o.id === t.id))
        .map((t) => ({
          id: `urgency:${root}:${t.id}`,
          libraryRoot: root,
          libraryName: summary.name,
          kind: 'urgent' as const,
          severity: 'urgent' as const,
          title: t.title ?? t.id,
          reason: 'Marked urgent',
          entityId: t.id,
          entityType: 'task',
          status: t.status,
          dueAt: t.dueAt,
        })),
    ];

    const mapRec = (r: (typeof allRecs)[number], kind: 'urgent' | 'attention'): GlobalTrackerFeedItemDto => {
      const entity = r.entityId ? index.entities.find((e) => e.id === r.entityId) : undefined;
      return {
        id: `rec:${root}:${r.id}`,
        libraryRoot: root,
        libraryName: summary.name,
        kind,
        severity: r.severity,
        title: r.title,
        reason: r.reason,
        entityId: r.entityId,
        entityType: entity?.entityType,
      };
    };

    const attentionFromOps = opsRecs
      .filter((r) => r.severity === 'critical' || r.severity === 'urgent' || r.severity === 'attention')
      .slice(0, 12)
      .map((r) => mapRec(r, r.severity === 'attention' ? 'attention' : 'urgent'));

    // Cap coverage so it doesn't drown the feed, but don't hide the library's main gaps.
    const attentionFromCoverage = coverageRecs
      .filter((r) => r.severity === 'critical' || r.severity === 'urgent' || r.severity === 'attention')
      .slice(0, 8)
      .map((r) => mapRec(r, 'attention'));

    const seen = new Set(
      [...urgentFromTasks, ...wip].map((i) => i.entityId).filter(Boolean) as string[],
    );
    const attention = [
      ...urgentFromTasks,
      ...attentionFromOps.filter((i) => !i.entityId || !seen.has(i.entityId)),
      ...attentionFromCoverage.filter((i) => !i.entityId || !seen.has(i.entityId)),
    ];

    const taskCloud: GlobalTrackerTaskCloudItemDto[] = openTasks.map((t) => ({
      id: `cloud:${root}:${t.id}`,
      libraryRoot: root,
      libraryName: summary.name,
      entityId: t.id,
      title: (t.title ?? t.id).trim() || t.id,
      status: t.status,
    }));

    return {
      library: {
        root: summary.root,
        name: summary.name,
        id: summary.id,
        active: sameRoot(summary.root, activeRoot),
        ok: true,
        pulse: normalizePulse(pulse),
      },
      wip,
      attention,
      taskCloud,
    };
  } catch (err) {
    return {
      library: {
        root: summary.root,
        name: summary.name,
        id: summary.id,
        active: sameRoot(summary.root, activeRoot),
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        pulse: emptyPulse(),
      },
      wip: [],
      attention: [],
      taskCloud: [],
    };
  }
}

/** Stable scramble so the cloud is not priority- or due-date ordered. */
function scrambleCloud(items: GlobalTrackerTaskCloudItemDto[]): GlobalTrackerTaskCloudItemDto[] {
  return [...items].sort((a, b) => {
    const ha = hashString(a.id);
    const hb = hashString(b.id);
    return ha - hb || a.title.localeCompare(b.title);
  });
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rankFeed(items: GlobalTrackerFeedItemDto[]): GlobalTrackerFeedItemDto[] {
  return [...items].sort((a, b) => {
    const s = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (s !== 0) return s;
    return a.title.localeCompare(b.title);
  });
}

class GlobalTrackerService {
  invalidate(): void {
    cache = null;
  }

  sliceForRoot(root: string): ReturnType<typeof buildLibrarySlice> {
    return buildLibrarySlice(root, null, Date.now());
  }

  async setTrackedRoots(roots: unknown): Promise<GlobalTrackerSnapshotDto> {
    if (!Array.isArray(roots)) throw new Error('tracked roots must be an array');
    const local: string[] = [];
    const remoteIds: string[] = [];
    for (const root of roots) {
      if (typeof root !== 'string' || !root.trim()) continue;
      if (root.startsWith('remote:')) {
        const id = root.slice('remote:'.length).trim();
        if (id) remoteIds.push(id);
        continue;
      }
      local.push(path.resolve(root));
    }
    saveSettings({
      trackedLibraryRoots: [...new Set(local)],
      trackedRemoteLibraryIds: [...new Set(remoteIds)],
    });
    this.invalidate();
    return this.snapshot({ refresh: true });
  }

  async snapshot(opts?: { refresh?: boolean }): Promise<GlobalTrackerSnapshotDto> {
    if (!opts?.refresh && cache && Date.now() - cache.at < CACHE_TTL_MS) {
      return {
        ...cache.snapshot,
        libraries: cache.snapshot.libraries.map((lib) => ({
          ...lib,
          pulse: normalizePulse(lib.pulse),
        })),
        taskCloud: cache.snapshot.taskCloud ?? [],
      };
    }

    const access = await import('./libraryAccess/service.js');
    const status = access.currentLibraryStatus();
    const activeRemoteId = status.location === 'remote' ? status.libraryId : null;
    const activeRoot = status.location === 'remote' ? null : status.root ? path.resolve(status.root) : null;
    const tracked = resolveTrackedRoots();
    const now = Date.now();

    const libraries: GlobalTrackerLibraryDto[] = [];
    const wip: GlobalTrackerFeedItemDto[] = [];
    const attention: GlobalTrackerFeedItemDto[] = [];
    const taskCloud: GlobalTrackerTaskCloudItemDto[] = [];

    for (const root of tracked) {
      const slice = buildLibrarySlice(root, activeRoot, now);
      libraries.push({
        ...slice.library,
        pulse: normalizePulse(slice.library.pulse),
      });
      wip.push(...slice.wip);
      attention.push(...slice.attention);
      taskCloud.push(...slice.taskCloud);
    }

    const remote = await remoteTrackerSlices(activeRemoteId);
    for (const slice of remote.slices) {
      libraries.push({ ...slice.library, pulse: normalizePulse(slice.library.pulse) });
      wip.push(...slice.wip);
      attention.push(...slice.attention);
      taskCloud.push(...slice.taskCloud);
    }

    const snapshot: GlobalTrackerSnapshotDto = {
      generatedAt: new Date().toISOString(),
      activeLibraryRoot: activeRemoteId ? `remote:${activeRemoteId}` : activeRoot,
      trackedLibraryRoots: [...tracked, ...remote.keys],
      libraries,
      wip: rankFeed(wip).slice(0, 40),
      attention: rankFeed(attention).slice(0, 40),
      taskCloud: scrambleCloud(taskCloud),
    };
    cache = { at: Date.now(), snapshot };
    return snapshot;
  }
}

function remoteTrackerKey(libraryId: string): string {
  return `remote:${libraryId}`;
}

function unavailableRemoteSlice(
  lib: LibrarySummaryDto,
  activeRemoteId: string | null,
  message: string,
): ReturnType<typeof buildLibrarySlice> {
  return {
    library: {
      root: remoteTrackerKey(lib.id),
      name: lib.name,
      id: lib.id,
      active: lib.id === activeRemoteId,
      ok: false,
      error: message,
      pulse: emptyPulse(),
    },
    wip: [],
    attention: [],
    taskCloud: [],
  };
}

function retagRemoteSlice(
  slice: ReturnType<typeof buildLibrarySlice>,
  lib: LibrarySummaryDto,
  activeRemoteId: string | null,
): ReturnType<typeof buildLibrarySlice> {
  const root = remoteTrackerKey(lib.id);
  const name = lib.name || slice.library.name;
  return {
    library: {
      ...slice.library,
      root,
      id: lib.id,
      name,
      active: lib.id === activeRemoteId,
      pulse: normalizePulse(slice.library.pulse),
    },
    wip: slice.wip.map((item) => ({ ...item, libraryRoot: root, libraryName: name })),
    attention: slice.attention.map((item) => ({ ...item, libraryRoot: root, libraryName: name })),
    taskCloud: slice.taskCloud.map((item) => ({ ...item, libraryRoot: root, libraryName: name })),
  };
}

async function remoteTrackerSlices(activeRemoteId: string | null): Promise<{
  keys: string[];
  slices: ReturnType<typeof buildLibrarySlice>[];
}> {
  const access = await import('./libraryAccess/service.js');
  const listed = access.listKnownLibraries().libraries.filter((lib) => lib.location === 'remote' && lib.id);
  const explicit = loadSettings().trackedRemoteLibraryIds;
  const chosen = explicit == null ? listed : listed.filter((lib) => explicit.includes(lib.id));
  const slices: ReturnType<typeof buildLibrarySlice>[] = [];
  for (const lib of chosen) {
    if (!lib.available) {
      slices.push(unavailableRemoteSlice(lib, activeRemoteId, lib.availabilityMessage || 'The home library is offline.'));
      continue;
    }
    try {
      const raw = await access.forwardToLibrary(lib.id, IPC.globalTrackerLibrarySlice, []);
      if (!raw || typeof raw !== 'object' || !('library' in raw)) {
        slices.push(unavailableRemoteSlice(lib, activeRemoteId, 'The home library did not return a tracker summary.'));
        continue;
      }
      const slice = raw as ReturnType<typeof buildLibrarySlice>;
      slices.push(retagRemoteSlice({
        library: slice.library,
        wip: Array.isArray(slice.wip) ? slice.wip : [],
        attention: Array.isArray(slice.attention) ? slice.attention : [],
        taskCloud: Array.isArray(slice.taskCloud) ? slice.taskCloud : [],
      }, lib, activeRemoteId));
    } catch (error) {
      slices.push(unavailableRemoteSlice(
        lib,
        activeRemoteId,
        error instanceof Error ? error.message : 'The home library could not be read.',
      ));
    }
  }
  return { keys: chosen.map((lib) => remoteTrackerKey(lib.id)), slices };
}

export const globalTrackerService = new GlobalTrackerService();
