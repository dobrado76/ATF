/**
 * Workforce Work Log — Company-Wide Milestones Projector (pure, browser-safe).
 *
 * Owner: this module (`@mmg/domain/workforce/workLogMilestones`).
 * Reads existing canonical stores read-only and projects curated, signal-only
 * milestones (Organisation, Publishing, Projects & Sprints, Deals, and Manual
 * owner-logged milestones) into Work Log chronicle items. Routine field edits
 * are intentionally excluded.
 */
import type { Employee, OrgUnit, Position, WorkforceEvent } from './engine.js';

export type WorkLogCategory =
  | 'task'
  | 'organization'
  | 'publishing'
  | 'project'
  | 'deal'
  | 'milestone';

export type WorkLogCategoryFilter = 'all' | WorkLogCategory;

export type ManualMilestoneCategory = Exclude<WorkLogCategory, 'task'>;

export const WORK_LOG_CATEGORIES: readonly WorkLogCategory[] = [
  'task',
  'organization',
  'publishing',
  'project',
  'deal',
  'milestone',
] as const;

export const MANUAL_MILESTONE_CATEGORIES: readonly ManualMilestoneCategory[] = [
  'milestone',
  'organization',
  'publishing',
  'project',
  'deal',
] as const;

export const MANUAL_MILESTONES_SCHEMA = 'mcc.workforce-milestones' as const;
export const MANUAL_MILESTONES_SCHEMA_VERSION = 1 as const;

export type ManualMilestoneRecord = {
  id: string;
  title: string;
  at: string;
  category: ManualMilestoneCategory;
  summary?: string;
  entityRef?: string;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ManualMilestonesStore = {
  schema: typeof MANUAL_MILESTONES_SCHEMA;
  schemaVersion: typeof MANUAL_MILESTONES_SCHEMA_VERSION;
  updatedAt: string;
  milestones: ManualMilestoneRecord[];
};

export type ManualMilestoneInput = {
  title: string;
  at: string;
  category?: ManualMilestoneCategory;
  summary?: string;
  entityRef?: string;
};

export type OrgBackupUnit = {
  id: string;
  title: string;
  status?: string;
};

export type OrgBackupPosition = {
  id: string;
  title: string;
  status?: string;
  unitId?: string;
};

export type OrgBackupEmployee = {
  id: string;
  name?: string;
  title?: string;
  positionId?: string;
  unitId?: string;
  status?: string;
  standingAuthority?: unknown;
};

export type OrgBackupSnapshotInput = {
  filename: string;
  at: string;
  units: readonly OrgBackupUnit[];
  positions: readonly OrgBackupPosition[];
  employees: readonly OrgBackupEmployee[];
};

export type JournalArticleMilestoneInput = {
  id: string;
  title: string;
  editorialStatus?: string;
  remoteVisibility?: string;
  publishedAt?: string;
  updatedAt?: string;
  summary?: string;
  publicUrl?: string;
  blogId?: string;
};

export type BusinessPublicationMilestoneInput = {
  id: string;
  title: string;
  kind?: string;
  stage: string;
  publishedAt?: string;
  updatedAt?: string;
  venue?: string;
  publicationUrl?: string;
  notes?: string;
};

export type MarketingPublishedMilestoneInput = {
  id: string;
  title: string;
  channel?: string;
  status?: string;
  publishedAt?: string;
  updatedAt?: string;
  publishedUrl?: string;
  campaignId?: string;
};

export type ProjectMilestoneInput = {
  id: string;
  title: string;
  status?: string;
  completedAt?: string;
  updatedAt?: string;
  summary?: string;
  leadEmployeeId?: string;
};

export type SprintMilestoneInput = {
  id: string;
  title: string;
  projectId?: string;
  status?: string;
  completedAt?: string;
  updatedAt?: string;
  summary?: string;
};

export type LeadDealMilestoneInput = {
  id: string;
  title: string;
  partyName?: string;
  stage: string;
  ownerEmployeeId?: string;
  summary?: string;
  updatedAt?: string;
  stateHistory?: ReadonlyArray<{
    id?: string;
    at: string;
    fromStage?: string;
    toStage: string;
    reason?: string;
    actor?: string;
  }>;
};

export type WorkLogMilestoneSources = {
  orgBackups?: readonly OrgBackupSnapshotInput[];
  journalArticles?: readonly JournalArticleMilestoneInput[];
  publications?: readonly BusinessPublicationMilestoneInput[];
  marketingPublished?: readonly MarketingPublishedMilestoneInput[];
  projects?: readonly ProjectMilestoneInput[];
  sprints?: readonly SprintMilestoneInput[];
  leads?: readonly LeadDealMilestoneInput[];
  manualMilestones?: readonly ManualMilestoneRecord[];
};

export type ProjectedMilestone = {
  id: string;
  category: ManualMilestoneCategory;
  title: string;
  at: string;
  summary?: string;
  actorEmployeeId?: string;
  actorLabel?: string;
  unitId?: string;
  projectId?: string;
  entityRef?: string;
  manualMilestoneId?: string;
  sourceLabel: string;
  outcomeLabel: string;
};

export function isManualMilestoneCategory(value: unknown): value is ManualMilestoneCategory {
  return (
    typeof value === 'string' &&
    (MANUAL_MILESTONE_CATEGORIES as readonly string[]).includes(value)
  );
}

export function isWorkLogCategory(value: unknown): value is WorkLogCategory {
  return (
    typeof value === 'string' &&
    (WORK_LOG_CATEGORIES as readonly string[]).includes(value)
  );
}

export function normalizeMilestoneTimestamp(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const ms = Date.parse(`${trimmed}T12:00:00.000Z`);
    return Number.isFinite(ms) ? `${trimmed}T12:00:00.000Z` : null;
  }
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function validateManualMilestoneInput(
  input: ManualMilestoneInput,
): { ok: true; value: { title: string; at: string; category: ManualMilestoneCategory; summary?: string; entityRef?: string } } | { ok: false; message: string } {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) return { ok: false, message: 'Milestone title is required.' };
  if (title.length > 200) return { ok: false, message: 'Milestone title must be 200 characters or fewer.' };

  const at = typeof input.at === 'string' ? normalizeMilestoneTimestamp(input.at) : null;
  if (!at) return { ok: false, message: 'Milestone date must be a valid ISO date (YYYY-MM-DD) or timestamp.' };

  const category: ManualMilestoneCategory = input.category === undefined
    ? 'milestone'
    : isManualMilestoneCategory(input.category)
      ? input.category
      : 'milestone';

  const summary = typeof input.summary === 'string' && input.summary.trim() ? input.summary.trim() : undefined;
  const entityRef = typeof input.entityRef === 'string' && input.entityRef.trim() ? input.entityRef.trim() : undefined;

  return {
    ok: true,
    value: {
      title,
      at,
      category,
      ...(summary ? { summary } : {}),
      ...(entityRef ? { entityRef } : {}),
    },
  };
}

export function emptyManualMilestonesStore(now = new Date().toISOString()): ManualMilestonesStore {
  return {
    schema: MANUAL_MILESTONES_SCHEMA,
    schemaVersion: MANUAL_MILESTONES_SCHEMA_VERSION,
    updatedAt: now,
    milestones: [],
  };
}

export function parseManualMilestonesStore(raw: unknown): ManualMilestonesStore {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return emptyManualMilestonesStore();
  }
  const obj = raw as Record<string, unknown>;
  const list = Array.isArray(obj.milestones) ? obj.milestones : [];
  const milestones: ManualMilestoneRecord[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const at = typeof rec.at === 'string' ? normalizeMilestoneTimestamp(rec.at) : null;
    if (!id || !title || !at) continue;
    const category: ManualMilestoneCategory = isManualMilestoneCategory(rec.category)
      ? rec.category
      : 'milestone';
    milestones.push({
      id,
      title,
      at,
      category,
      ...(typeof rec.summary === 'string' && rec.summary.trim() ? { summary: rec.summary.trim() } : {}),
      ...(typeof rec.entityRef === 'string' && rec.entityRef.trim() ? { entityRef: rec.entityRef.trim() } : {}),
      ...(rec.archived === true ? { archived: true } : {}),
      createdAt: typeof rec.createdAt === 'string' && rec.createdAt.trim() ? rec.createdAt.trim() : at,
      updatedAt: typeof rec.updatedAt === 'string' && rec.updatedAt.trim() ? rec.updatedAt.trim() : at,
    });
  }
  return {
    schema: MANUAL_MILESTONES_SCHEMA,
    schemaVersion: MANUAL_MILESTONES_SCHEMA_VERSION,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt.trim() : new Date().toISOString(),
    milestones,
  };
}

function hasStandingAuthority(value: unknown): boolean {
  if (!value) return false;
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (obj.enabled === true || obj.active === true || obj.granted === true) return true;
    if (Array.isArray(obj.grants) && obj.grants.length > 0) return true;
    if (Array.isArray(obj.scopes) && obj.scopes.length > 0) return true;
  }
  return false;
}

const ORG_EVENT_SIGNAL_RE =
  /\b(department|unit|position|role|employee|staff|hire[ds]?|onboard|standing[- ]authority)\b.*\b(created|added|hired|renamed|deactivated|disabled|removed|restored|reactivated|granted|revoked)\b|\b(created|added|hired|renamed|deactivated|disabled|removed|restored|reactivated|granted|revoked)\b.*\b(department|unit|position|role|employee|staff|standing[- ]authority)\b/i;

export function collectOrganizationMilestones(input: {
  events: readonly WorkforceEvent[];
  backups?: readonly OrgBackupSnapshotInput[];
  currentUnits: readonly OrgUnit[];
  currentPositions: readonly Position[];
  currentEmployees: readonly Employee[];
  now?: string;
}): ProjectedMilestone[] {
  const out: ProjectedMilestone[] = [];
  const seen = new Set<string>();

  // 1. Curated structural org events (ignoring routine field edits)
  for (const ev of input.events) {
    if (ev.assignmentTaskId) continue;
    if (!ORG_EVENT_SIGNAL_RE.test(ev.title)) continue;
    const at = normalizeMilestoneTimestamp(ev.at);
    if (!at) continue;
    const id = `ms-org-ev-${ev.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      category: 'organization',
      title: ev.title,
      at,
      ...(ev.description ? { summary: ev.description } : {}),
      ...(ev.actorEmployeeId ? { actorEmployeeId: ev.actorEmployeeId } : {}),
      ...(ev.unitId ? { unitId: ev.unitId } : {}),
      sourceLabel: 'Organisation event',
      outcomeLabel: 'Org Milestone',
    });
  }

  // 2. Structural diffs across workforce/backups/organization-*.json snapshots -> current org
  const sortedBackups = [...(input.backups ?? [])]
    .filter((b) => Boolean(normalizeMilestoneTimestamp(b.at)))
    .sort((a, b) => a.at.localeCompare(b.at));

  if (sortedBackups.length > 0) {
    const snapshots: Array<{
      at: string;
      tag: string;
      units: readonly OrgBackupUnit[];
      positions: readonly OrgBackupPosition[];
      employees: readonly OrgBackupEmployee[];
    }> = [
      ...sortedBackups.map((b, idx) => ({
        at: normalizeMilestoneTimestamp(b.at)!,
        tag: `b${idx}`,
        units: b.units,
        positions: b.positions,
        employees: b.employees,
      })),
      {
        at: normalizeMilestoneTimestamp(input.now ?? sortedBackups[sortedBackups.length - 1]!.at)!,
        tag: 'current',
        units: input.currentUnits.map((u) => ({ id: u.id, title: u.title, status: u.status })),
        positions: input.currentPositions.map((p) => ({ id: p.id, title: p.title, status: p.status, unitId: p.unitId })),
        employees: input.currentEmployees.map((e) => ({
          id: e.id,
          name: e.name,
          positionId: e.positionId,
          unitId: e.unitId,
          status: e.status,
          standingAuthority: (e as Record<string, unknown>).standingAuthority,
        })),
      },
    ];

    for (let i = 1; i < snapshots.length; i += 1) {
      const prev = snapshots[i - 1]!;
      const next = snapshots[i]!;
      // Use the previous backup's timestamp when comparing against `current` so the
      // change is anchored to when the snapshot was taken rather than `now`.
      const changeAt = next.tag === 'current' ? prev.at : next.at;

      const prevUnits = new Map(prev.units.map((u) => [u.id, u]));
      for (const unit of next.units) {
        const before = prevUnits.get(unit.id);
        if (!before) {
          pushUnique(out, seen, {
            id: `ms-org-unit-add-${unit.id}-${next.tag}`,
            category: 'organization',
            title: `Department created: ${unit.title}`,
            at: changeAt,
            unitId: unit.id,
            entityRef: unit.id,
            sourceLabel: 'Organisation snapshot',
            outcomeLabel: 'Org Milestone',
          });
        } else {
          if (before.title !== unit.title) {
            pushUnique(out, seen, {
              id: `ms-org-unit-rename-${unit.id}-${next.tag}`,
              category: 'organization',
              title: `Department renamed: ${before.title} → ${unit.title}`,
              at: changeAt,
              unitId: unit.id,
              entityRef: unit.id,
              sourceLabel: 'Organisation snapshot',
              outcomeLabel: 'Org Milestone',
            });
          }
          if (before.status !== unit.status && (unit.status === 'inactive' || before.status === 'inactive')) {
            const restored = before.status === 'inactive' && unit.status !== 'inactive';
            pushUnique(out, seen, {
              id: `ms-org-unit-status-${unit.id}-${next.tag}`,
              category: 'organization',
              title: `Department ${restored ? 'restored' : 'deactivated'}: ${unit.title}`,
              at: changeAt,
              unitId: unit.id,
              entityRef: unit.id,
              sourceLabel: 'Organisation snapshot',
              outcomeLabel: 'Org Milestone',
            });
          }
        }
      }

      const nextUnitIds = new Set(next.units.map((u) => u.id));
      for (const prevUnit of prev.units) {
        if (!nextUnitIds.has(prevUnit.id)) {
          pushUnique(out, seen, {
            id: `ms-org-unit-remove-${prevUnit.id}-${next.tag}`,
            category: 'organization',
            title: `Department removed: ${prevUnit.title}`,
            at: changeAt,
            unitId: prevUnit.id,
            entityRef: prevUnit.id,
            sourceLabel: 'Organisation snapshot',
            outcomeLabel: 'Org Milestone',
          });
        }
      }

      const prevPositions = new Map(prev.positions.map((p) => [p.id, p]));
      for (const pos of next.positions) {
        const before = prevPositions.get(pos.id);
        if (!before) {
          pushUnique(out, seen, {
            id: `ms-org-pos-add-${pos.id}-${next.tag}`,
            category: 'organization',
            title: `Position created: ${pos.title}`,
            at: changeAt,
            ...(pos.unitId ? { unitId: pos.unitId } : {}),
            entityRef: pos.id,
            sourceLabel: 'Organisation snapshot',
            outcomeLabel: 'Org Milestone',
          });
        } else {
          if (before.title !== pos.title) {
            pushUnique(out, seen, {
              id: `ms-org-pos-rename-${pos.id}-${next.tag}`,
              category: 'organization',
              title: `Position renamed: ${before.title} → ${pos.title}`,
              at: changeAt,
              ...(pos.unitId ? { unitId: pos.unitId } : {}),
              entityRef: pos.id,
              sourceLabel: 'Organisation snapshot',
              outcomeLabel: 'Org Milestone',
            });
          }
          if (before.status !== pos.status && (pos.status === 'inactive' || before.status === 'inactive')) {
            const restored = before.status === 'inactive' && pos.status !== 'inactive';
            pushUnique(out, seen, {
              id: `ms-org-pos-status-${pos.id}-${next.tag}`,
              category: 'organization',
              title: `Position ${restored ? 'restored' : 'deactivated'}: ${pos.title}`,
              at: changeAt,
              ...(pos.unitId ? { unitId: pos.unitId } : {}),
              entityRef: pos.id,
              sourceLabel: 'Organisation snapshot',
              outcomeLabel: 'Org Milestone',
            });
          }
        }
      }

      const nextPosIds = new Set(next.positions.map((p) => p.id));
      for (const prevPos of prev.positions) {
        if (!nextPosIds.has(prevPos.id)) {
          pushUnique(out, seen, {
            id: `ms-org-pos-remove-${prevPos.id}-${next.tag}`,
            category: 'organization',
            title: `Position removed: ${prevPos.title}`,
            at: changeAt,
            ...(prevPos.unitId ? { unitId: prevPos.unitId } : {}),
            entityRef: prevPos.id,
            sourceLabel: 'Organisation snapshot',
            outcomeLabel: 'Org Milestone',
          });
        }
      }

      const prevEmps = new Map(prev.employees.map((e) => [e.id, e]));
      for (const emp of next.employees) {
        const before = prevEmps.get(emp.id);
        const label = emp.name?.trim() || emp.title?.trim() || emp.id;
        if (!before) {
          pushUnique(out, seen, {
            id: `ms-org-emp-add-${emp.id}-${next.tag}`,
            category: 'organization',
            title: `Staff member added: ${label}`,
            at: changeAt,
            actorEmployeeId: emp.id,
            ...(emp.unitId ? { unitId: emp.unitId } : {}),
            entityRef: emp.id,
            sourceLabel: 'Organisation snapshot',
            outcomeLabel: 'Org Milestone',
          });
        } else {
          const prevLabel = before.name?.trim() || before.title?.trim() || before.id;
          if (prevLabel !== label) {
            pushUnique(out, seen, {
              id: `ms-org-emp-rename-${emp.id}-${next.tag}`,
              category: 'organization',
              title: `Staff member renamed: ${prevLabel} → ${label}`,
              at: changeAt,
              actorEmployeeId: emp.id,
              ...(emp.unitId ? { unitId: emp.unitId } : {}),
              entityRef: emp.id,
              sourceLabel: 'Organisation snapshot',
              outcomeLabel: 'Org Milestone',
            });
          }
          if (before.status !== emp.status && (emp.status === 'disabled' || before.status === 'disabled')) {
            const restored = before.status === 'disabled' && emp.status !== 'disabled';
            pushUnique(out, seen, {
              id: `ms-org-emp-status-${emp.id}-${next.tag}`,
              category: 'organization',
              title: `Staff member ${restored ? 'restored' : 'deactivated'}: ${label}`,
              at: changeAt,
              actorEmployeeId: emp.id,
              ...(emp.unitId ? { unitId: emp.unitId } : {}),
              entityRef: emp.id,
              sourceLabel: 'Organisation snapshot',
              outcomeLabel: 'Org Milestone',
            });
          }
          const hadAuth = hasStandingAuthority(before.standingAuthority);
          const hasAuth = hasStandingAuthority(emp.standingAuthority);
          if (hadAuth !== hasAuth) {
            pushUnique(out, seen, {
              id: `ms-org-emp-auth-${emp.id}-${next.tag}`,
              category: 'organization',
              title: `Standing authority ${hasAuth ? 'granted' : 'revoked'}: ${label}`,
              at: changeAt,
              actorEmployeeId: emp.id,
              ...(emp.unitId ? { unitId: emp.unitId } : {}),
              entityRef: emp.id,
              sourceLabel: 'Organisation snapshot',
              outcomeLabel: 'Org Milestone',
            });
          }
        }
      }

      const nextEmpIds = new Set(next.employees.map((e) => e.id));
      for (const prevEmp of prev.employees) {
        if (!nextEmpIds.has(prevEmp.id)) {
          const prevLabel = prevEmp.name?.trim() || prevEmp.title?.trim() || prevEmp.id;
          pushUnique(out, seen, {
            id: `ms-org-emp-remove-${prevEmp.id}-${next.tag}`,
            category: 'organization',
            title: `Staff member removed: ${prevLabel}`,
            at: changeAt,
            actorEmployeeId: prevEmp.id,
            ...(prevEmp.unitId ? { unitId: prevEmp.unitId } : {}),
            entityRef: prevEmp.id,
            sourceLabel: 'Organisation snapshot',
            outcomeLabel: 'Org Milestone',
          });
        }
      }
    }
  }

  return out;
}

export function collectPublishingMilestones(input: {
  journalArticles?: readonly JournalArticleMilestoneInput[];
  publications?: readonly BusinessPublicationMilestoneInput[];
  marketingPublished?: readonly MarketingPublishedMilestoneInput[];
}): ProjectedMilestone[] {
  const out: ProjectedMilestone[] = [];
  const seen = new Set<string>();

  for (const article of input.journalArticles ?? []) {
    if (article.editorialStatus !== 'published' && article.remoteVisibility !== 'published') continue;
    const at = normalizeMilestoneTimestamp(article.publishedAt ?? article.updatedAt ?? '');
    if (!at) continue;
    pushUnique(out, seen, {
      id: `ms-pub-journal-${article.id}`,
      category: 'publishing',
      title: `Published article: ${article.title}`,
      at,
      ...(article.summary || article.publicUrl
        ? { summary: [article.summary, article.publicUrl].filter(Boolean).join(' · ') }
        : {}),
      entityRef: article.id,
      sourceLabel: 'Journal',
      outcomeLabel: 'Published',
    });
  }

  for (const pub of input.publications ?? []) {
    if (pub.stage !== 'published' && pub.stage !== 'distributed') continue;
    const at = normalizeMilestoneTimestamp(pub.publishedAt ?? pub.updatedAt ?? '');
    if (!at) continue;
    const kindLabel = pub.kind ? pub.kind.replace(/_/g, ' ') : 'publication';
    const summaryParts = [
      pub.venue ? `Venue: ${pub.venue}` : undefined,
      pub.publicationUrl,
      pub.notes,
    ].filter(Boolean);
    pushUnique(out, seen, {
      id: `ms-pub-bizops-${pub.id}`,
      category: 'publishing',
      title: `Published ${kindLabel}: ${pub.title}`,
      at,
      ...(summaryParts.length > 0 ? { summary: summaryParts.join(' · ') } : {}),
      entityRef: pub.id,
      sourceLabel: 'Business Operations Publishing',
      outcomeLabel: pub.stage === 'distributed' ? 'Distributed' : 'Published',
    });
  }

  for (const promo of input.marketingPublished ?? []) {
    if (promo.status !== 'published') continue;
    const at = normalizeMilestoneTimestamp(promo.publishedAt ?? promo.updatedAt ?? '');
    if (!at) continue;
    const summaryParts = [
      promo.channel ? `Channel: ${promo.channel}` : undefined,
      promo.publishedUrl,
    ].filter(Boolean);
    pushUnique(out, seen, {
      id: `ms-pub-mkt-${promo.id}`,
      category: 'publishing',
      title: `Published campaign item: ${promo.title}`,
      at,
      ...(summaryParts.length > 0 ? { summary: summaryParts.join(' · ') } : {}),
      entityRef: promo.id,
      sourceLabel: 'Marketing Publishing',
      outcomeLabel: 'Published',
    });
  }

  return out;
}

export function collectProjectMilestones(input: {
  projects?: readonly ProjectMilestoneInput[];
  sprints?: readonly SprintMilestoneInput[];
}): ProjectedMilestone[] {
  const out: ProjectedMilestone[] = [];
  const seen = new Set<string>();

  for (const project of input.projects ?? []) {
    if (project.status !== 'completed' && project.status !== 'archived') continue;
    const at = normalizeMilestoneTimestamp(project.completedAt ?? project.updatedAt ?? '');
    if (!at) continue;
    const isArchived = project.status === 'archived';
    pushUnique(out, seen, {
      id: `ms-proj-${project.id}`,
      category: 'project',
      title: `Project ${isArchived ? 'archived' : 'completed'}: ${project.title}`,
      at,
      ...(project.summary ? { summary: project.summary } : {}),
      ...(project.leadEmployeeId ? { actorEmployeeId: project.leadEmployeeId } : {}),
      projectId: project.id,
      entityRef: project.id,
      sourceLabel: 'Projects & Boards',
      outcomeLabel: isArchived ? 'Archived' : 'Completed',
    });
  }

  for (const sprint of input.sprints ?? []) {
    if (sprint.status !== 'completed') continue;
    const at = normalizeMilestoneTimestamp(sprint.completedAt ?? sprint.updatedAt ?? '');
    if (!at) continue;
    pushUnique(out, seen, {
      id: `ms-sprint-${sprint.id}`,
      category: 'project',
      title: `Sprint milestone completed: ${sprint.title}`,
      at,
      ...(sprint.summary ? { summary: sprint.summary } : {}),
      ...(sprint.projectId ? { projectId: sprint.projectId } : {}),
      entityRef: sprint.id,
      sourceLabel: 'Projects & Boards',
      outcomeLabel: 'Completed',
    });
  }

  return out;
}

const DEAL_MILESTONE_STAGES = new Set(['sealed', 'closed_won', 'executing']);

const DEAL_STAGE_LABELS: Record<string, string> = {
  sealed: 'Sealed',
  closed_won: 'Closed Won',
  executing: 'Executing',
};

export function collectDealMilestones(input: {
  leads?: readonly LeadDealMilestoneInput[];
}): ProjectedMilestone[] {
  const out: ProjectedMilestone[] = [];
  const seen = new Set<string>();

  for (const lead of input.leads ?? []) {
    const matchingTransitions = (lead.stateHistory ?? []).filter((tr) =>
      DEAL_MILESTONE_STAGES.has(tr.toStage),
    );
    if (matchingTransitions.length > 0) {
      for (const tr of matchingTransitions) {
        const at = normalizeMilestoneTimestamp(tr.at);
        if (!at) continue;
        const stageLabel = DEAL_STAGE_LABELS[tr.toStage] ?? tr.toStage;
        const summaryParts = [
          lead.partyName ? `Party: ${lead.partyName}` : undefined,
          tr.reason || lead.summary,
        ].filter(Boolean);
        pushUnique(out, seen, {
          id: `ms-deal-${lead.id}-${tr.toStage}`,
          category: 'deal',
          title: `Deal ${stageLabel.toLowerCase()}: ${lead.title}`,
          at,
          ...(summaryParts.length > 0 ? { summary: summaryParts.join(' · ') } : {}),
          ...(lead.ownerEmployeeId ? { actorEmployeeId: lead.ownerEmployeeId } : {}),
          entityRef: lead.id,
          sourceLabel: 'Leads & Deals',
          outcomeLabel: stageLabel,
        });
      }
    } else if (DEAL_MILESTONE_STAGES.has(lead.stage)) {
      const at = normalizeMilestoneTimestamp(lead.updatedAt ?? '');
      if (!at) continue;
      const stageLabel = DEAL_STAGE_LABELS[lead.stage] ?? lead.stage;
      const summaryParts = [
        lead.partyName ? `Party: ${lead.partyName}` : undefined,
        lead.summary,
      ].filter(Boolean);
      pushUnique(out, seen, {
        id: `ms-deal-${lead.id}-${lead.stage}`,
        category: 'deal',
        title: `Deal ${stageLabel.toLowerCase()}: ${lead.title}`,
        at,
        ...(summaryParts.length > 0 ? { summary: summaryParts.join(' · ') } : {}),
        ...(lead.ownerEmployeeId ? { actorEmployeeId: lead.ownerEmployeeId } : {}),
        entityRef: lead.id,
        sourceLabel: 'Leads & Deals',
        outcomeLabel: stageLabel,
      });
    }
  }

  return out;
}

export function collectManualMilestones(
  milestones?: readonly ManualMilestoneRecord[],
): ProjectedMilestone[] {
  const out: ProjectedMilestone[] = [];
  const seen = new Set<string>();
  for (const item of milestones ?? []) {
    if (item.archived) continue;
    const at = normalizeMilestoneTimestamp(item.at);
    if (!at) continue;
    pushUnique(out, seen, {
      id: `ms-manual-${item.id}`,
      category: isManualMilestoneCategory(item.category) ? item.category : 'milestone',
      title: item.title,
      at,
      ...(item.summary ? { summary: item.summary } : {}),
      ...(item.entityRef ? { entityRef: item.entityRef } : {}),
      manualMilestoneId: item.id,
      actorLabel: 'Owner',
      sourceLabel: 'Owner Milestone',
      outcomeLabel: 'Milestone',
    });
  }
  return out;
}

export function collectAllWorkLogMilestones(input: {
  events: readonly WorkforceEvent[];
  units: readonly OrgUnit[];
  positions: readonly Position[];
  employees: readonly Employee[];
  sources?: WorkLogMilestoneSources;
  now?: string;
}): ProjectedMilestone[] {
  const s = input.sources;
  return [
    ...collectOrganizationMilestones({
      events: input.events,
      backups: s?.orgBackups,
      currentUnits: input.units,
      currentPositions: input.positions,
      currentEmployees: input.employees,
      now: input.now,
    }),
    ...collectPublishingMilestones({
      journalArticles: s?.journalArticles,
      publications: s?.publications,
      marketingPublished: s?.marketingPublished,
    }),
    ...collectProjectMilestones({
      projects: s?.projects,
      sprints: s?.sprints,
    }),
    ...collectDealMilestones({
      leads: s?.leads,
    }),
    ...collectManualMilestones(s?.manualMilestones),
  ];
}

function pushUnique(
  out: ProjectedMilestone[],
  seen: Set<string>,
  item: ProjectedMilestone,
): void {
  if (seen.has(item.id)) return;
  seen.add(item.id);
  out.push(item);
}
