import type { CoverageFinding } from '../coverage.js';
import type { ValidationFinding } from '../findings.js';

export type RecommendationSeverity = 'critical' | 'urgent' | 'attention' | 'info';

export type RecommendationCategory =
  | 'coverage'
  | 'review'
  | 'schedule'
  | 'health'
  | 'quality'
  | 'decision';

export interface SuggestedAction {
  type: 'create_task' | 'open_entity' | 'review' | 'none';
  label: string;
  /** Draft task payload when type === 'create_task' (still proposal-gated in the UI). */
  taskDraft?: { title: string; priority?: string; status?: string; assetId?: string; ipId?: string };
  entityId?: string;
}

export interface Recommendation {
  id: string;
  severity: RecommendationSeverity;
  category: RecommendationCategory;
  title: string;
  /** Why this surfaced — the deterministic reason (spec 13: every item explains itself). */
  reason: string;
  entityId?: string;
  action: SuggestedAction;
}

export interface IndexEntityLike {
  id: string;
  entityType: string;
  title?: string;
  status?: string;
  priority?: string;
  health?: string;
  dueAt?: string;
  ipId?: string;
  assetId?: string;
}

export interface IntelligenceInput {
  entities: IndexEntityLike[];
  coverage: CoverageFinding[];
  findings: ValidationFinding[];
  now?: string;
}

const SEVERITY_RANK: Record<RecommendationSeverity, number> = {
  critical: 0,
  urgent: 1,
  attention: 2,
  info: 3,
};

/**
 * Deterministic recommendation engine. Pure function over the generated index + coverage +
 * findings so it is trivially testable and can run in the main process without side effects.
 * Every recommendation carries a reason and a primary action (spec 13 executive dashboard).
 */
export function computeRecommendations(input: IntelligenceInput): Recommendation[] {
  const now = input.now ? Date.parse(input.now) : Date.now();
  const recs: Recommendation[] = [];
  const byId = new Map(input.entities.map((e) => [e.id, e]));

  // 1. Overdue tasks (schedule / urgent)
  for (const e of input.entities) {
    if (e.entityType !== 'task') continue;
    const open = e.status !== 'completed' && e.status !== 'cancelled' && e.status !== 'archived';
    if (open && e.dueAt && Date.parse(e.dueAt) < now) {
      recs.push({
        id: `overdue:${e.id}`,
        severity: e.priority === 'critical' ? 'critical' : 'urgent',
        category: 'schedule',
        title: `Overdue: ${e.title ?? e.id}`,
        reason: `Task due ${e.dueAt.slice(0, 10)} is still ${e.status ?? 'open'}.`,
        entityId: e.id,
        action: { type: 'open_entity', label: 'Open task', entityId: e.id },
      });
    }
  }

  // 2. Founder review backlog (review)
  const review = input.entities.filter((e) => e.entityType === 'task' && e.status === 'founder_review');
  for (const e of review) {
    recs.push({
      id: `review:${e.id}`,
      severity: 'attention',
      category: 'review',
      title: `Awaiting review: ${e.title ?? e.id}`,
      reason: 'Task is in the founder_review queue and blocks downstream work.',
      entityId: e.id,
      action: { type: 'review', label: 'Review now', entityId: e.id },
    });
  }

  // 3. Project health (health)
  for (const e of input.entities) {
    if (e.entityType !== 'project') continue;
    if (e.health === 'at_risk' || e.health === 'blocked') {
      recs.push({
        id: `health:${e.id}`,
        severity: e.health === 'blocked' ? 'urgent' : 'attention',
        category: 'health',
        title: `${e.health === 'blocked' ? 'Blocked' : 'At risk'}: ${e.title ?? e.id}`,
        reason: `Project health is '${e.health}'.`,
        entityId: e.id,
        action: { type: 'open_entity', label: 'Open project', entityId: e.id },
      });
    }
  }

  // 4. Coverage gaps → create-task recommendations (coverage)
  for (const c of input.coverage) {
    if (c.state !== 'missing') continue;
    const asset = byId.get(c.assetId);
    recs.push({
      id: `coverage:${c.assetId}:${c.kind}:${c.expectation}`,
      severity: c.kind === 'publication' ? 'attention' : 'info',
      category: 'coverage',
      title: `Missing ${c.kind}: ${c.expectation}`,
      reason: c.evidence ?? `No ${c.kind} covering '${c.expectation}'.`,
      entityId: c.assetId,
      action: {
        type: 'create_task',
        label: `Plan ${c.expectation}`,
        entityId: c.assetId,
        taskDraft: {
          title: `${c.kind === 'publication' ? 'Publish' : c.kind === 'promotion' ? 'Promote' : 'Add media for'} ${asset?.title ?? c.assetId} — ${c.expectation}`,
          priority: 'medium',
          status: 'backlog',
          assetId: c.assetId,
          ipId: asset?.ipId,
        },
      },
    });
  }

  // 5. Validation findings (quality)
  for (const f of input.findings) {
    if (f.severity !== 'critical' && f.severity !== 'error') continue;
    recs.push({
      id: `finding:${f.code}:${f.entityId ?? f.path ?? Math.random().toString(36)}`,
      severity: f.severity === 'critical' ? 'critical' : 'attention',
      category: 'quality',
      title: `Data issue: ${f.code}`,
      reason: f.message,
      entityId: f.entityId,
      action: f.entityId
        ? { type: 'open_entity', label: 'Fix record', entityId: f.entityId }
        : { type: 'none', label: 'Review validation' },
    });
  }

  recs.sort((a, b) => {
    const s = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    return s !== 0 ? s : a.id.localeCompare(b.id);
  });
  return recs;
}

export interface RecommendationSummary {
  total: number;
  bySeverity: Record<RecommendationSeverity, number>;
  byCategory: Record<string, number>;
}

export function summarizeRecommendations(recs: Recommendation[]): RecommendationSummary {
  const bySeverity: Record<RecommendationSeverity, number> = {
    critical: 0,
    urgent: 0,
    attention: 0,
    info: 0,
  };
  const byCategory: Record<string, number> = {};
  for (const r of recs) {
    bySeverity[r.severity]++;
    byCategory[r.category] = (byCategory[r.category] ?? 0) + 1;
  }
  return { total: recs.length, bySeverity, byCategory };
}
