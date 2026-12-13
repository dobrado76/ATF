import { generateEntityId } from '@mmg/schemas';
import {
  appendTrailLink,
  assertDemoTrailComplete,
  buildDemoTrail,
  buildUnifiedOperationsOverview,
  createTrail,
  listImprovementCycles,
  listPlanningProposals,
  listProductProposals,
  listWorkSpecifications,
  readAttentionStore,
  readLearningStore,
  readSpineStore,
  routeExecutiveRequest,
  upsertTrail,
  writeSpineStore,
  type SpineTrail,
  type UnifiedOperationsOverview,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';
import { attentionService } from './attentionService.js';
import { capabilityGraphService } from './capabilityGraphService.js';
import { learningService } from './learningService.js';
import { workEngineService } from './workEngineService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newSpineId(): string {
  try {
    return generateEntityId('SPINE');
  } catch {
    return `SPINE_${Date.now().toString(36)}`;
  }
}

function recommendationsFromState(input: {
  attentionOpen: number;
  awaitingApproval: number;
  blockedSpecs: number;
  learningOpen: number;
}): string[] {
  const lines: string[] = [];
  if (input.attentionOpen) lines.push('Scan Attention and investigate critical items before starting new discretionary work.');
  if (input.awaitingApproval) lines.push('Clear awaiting approvals — proposals and gates block autonomous progress.');
  if (input.blockedSpecs) lines.push('Unblock failed Work Specifications using Cap Graph readiness and review findings.');
  if (input.learningOpen) lines.push('Review organisational-learning proposals after verified deliveries.');
  if (!lines.length) lines.push('No urgent signals. Ask for the next valuable outcome or run a plan-only organisational review.');
  return lines;
}

export const intelligenceSpineService = {
  overview(): Result<{ overview: UnifiedOperationsOverview; trails: SpineTrail[]; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const attention = readAttentionStore(root, now);
    const specs = listWorkSpecifications(root);
    const planning = listPlanningProposals(root);
    const product = listProductProposals(root);
    const learning = readLearningStore(root, now);
    const cycles = listImprovementCycles(root);
    const openAttention = attention.items.filter((item) => !['resolved', 'dismissed'].includes(item.state));
    const overview = buildUnifiedOperationsOverview({
      now,
      attention: openAttention.map((item) => ({
        id: item.id,
        title: item.title,
        status: item.state,
        severity: item.priority,
        category: item.type,
      })),
      workSpecs: specs.map((spec) => ({
        id: spec.id,
        title: spec.title,
        state: spec.state,
        ...(spec.result ? { result: { outcome: spec.result.outcome } } : {}),
        usage: { costUsd: spec.usage?.costUsd ?? 0 },
        approvals: (spec.approvals ?? []).map((row) => ({ status: row.state })),
      })),
      planningProposals: planning.map((item) => ({ id: item.id, title: item.title, state: item.state })),
      productProposals: product.map((item) => ({ id: item.id, title: item.title, state: item.stage })),
      learning: {
        observations: learning.observations.length,
        lessons: learning.lessons.length,
        openProposals: learning.proposals.filter((item) => item.status === 'proposed').length,
      },
      improvementCycles: cycles.map((item) => ({ id: item.id, title: item.title, state: item.state })),
      recommendations: recommendationsFromState({
        attentionOpen: openAttention.length,
        awaitingApproval: planning.filter((item) => item.state === 'proposed').length
          + product.filter((item) => /proposed|awaiting|discovery/i.test(item.stage)).length,
        blockedSpecs: specs.filter((item) => /blocked|failed/i.test(item.state)).length,
        learningOpen: learning.proposals.filter((item) => item.status === 'proposed').length,
      }),
    });
    return {
      ok: true,
      overview,
      trails: readSpineStore(root, now).trails,
      message: overview.reliability.note,
    };
  },

  executive(input: { request?: string; previewOnly?: boolean }): Result<{
    route: ReturnType<typeof routeExecutiveRequest>;
    previewMarkdown?: string;
    trailId?: string;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const request = String(input.request ?? '').trim();
    if (request.length < 4) return { ok: false, message: 'Describe the desired outcome.' };
    const route = routeExecutiveRequest(request);
    const preview = workEngineService.preview({
      request: route.workEngineRequest,
      policy: route.suggestedPolicy,
    });
    if (!preview.ok) return preview;

    const now = new Date().toISOString();
    let trailId: string | undefined;
    if (!input.previewOnly) {
      const trail = createTrail({
        id: newSpineId(),
        title: request.slice(0, 80),
        origin: 'executive',
        now,
        link: {
          stage: 'work_specification',
          kind: 'work_specification',
          id: preview.spec.id,
          at: now,
          note: 'Executive request previewed through the Work Engine (not submitted).',
        },
      });
      writeSpineStore(root, upsertTrail(readSpineStore(root, now), trail, now));
      trailId = trail.id;
    }

    return {
      ok: true,
      route,
      previewMarkdown: preview.markdown,
      ...(trailId ? { trailId } : {}),
      message: `Routed as ${route.intent} via Work Engine (${route.suggestedPolicy}). Consequential assumptions stay explicit.`,
    };
  },

  async scanAndOverview(): Promise<Result<{ overview: UnifiedOperationsOverview; scan: { created: number; resolved: number }; message: string }>> {
    const scanned = attentionService.scan();
    if (!scanned.ok) return scanned;
    const overview = intelligenceSpineService.overview();
    if (!overview.ok) return overview;
    return {
      ok: true,
      overview: overview.overview,
      scan: { created: scanned.created, resolved: scanned.resolved },
      message: scanned.message,
    };
  },

  async investigate(input: { attentionItemId: string }): Promise<Result<{ workSpecId?: string; trailId: string; message: string }>> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const analysed = await attentionService.analyse({ itemId: input.attentionItemId, requestedBy: 'owner' });
    if (!analysed.ok) return analysed;
    const now = new Date().toISOString();
    let trail = createTrail({
      id: newSpineId(),
      title: analysed.item.title,
      origin: 'attention',
      now,
      link: {
        stage: 'attention',
        kind: 'attention_item',
        id: analysed.item.id,
        at: now,
      },
    });
    if (analysed.workSpecId) {
      trail = appendTrailLink(trail, {
        stage: 'investigation',
        kind: 'work_specification',
        id: analysed.workSpecId,
        at: now,
        note: 'Plan-only investigation.',
      });
    }
    writeSpineStore(root, upsertTrail(readSpineStore(root, now), trail, now));
    return {
      ok: true,
      ...(analysed.workSpecId ? { workSpecId: analysed.workSpecId } : {}),
      trailId: trail.id,
      message: analysed.message,
    };
  },

  proposeFromAttention(input: { attentionItemId: string; trailId?: string }): Result<{ proposalId: string; trailId: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const proposed = attentionService.propose({ itemId: input.attentionItemId });
    if (!proposed.ok) return proposed;
    const now = new Date().toISOString();
    let store = readSpineStore(root, now);
    let trail = input.trailId ? store.trails.find((item) => item.id === input.trailId) : undefined;
    if (!trail) {
      trail = createTrail({
        id: newSpineId(),
        title: proposed.item.title,
        origin: 'attention',
        now,
        link: {
          stage: 'attention',
          kind: 'attention_item',
          id: proposed.item.id,
          at: now,
        },
      });
    }
    trail = appendTrailLink(trail, {
      stage: 'proposal',
      kind: 'planning_proposal',
      id: proposed.proposalId,
      at: now,
      note: 'Planning proposal raised from Attention.',
    }, 'awaiting_approval');
    writeSpineStore(root, upsertTrail(store, trail, now));
    return { ok: true, proposalId: proposed.proposalId, trailId: trail.id, message: proposed.message };
  },

  resolveCapabilities(input: { workSpecId: string; trailId?: string }): Result<{
    readiness: Record<string, unknown>;
    trailId?: string;
    message: string;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const readiness = capabilityGraphService.readiness({ workSpecId: input.workSpecId }) as Result<{ report?: unknown; message?: string } & Record<string, unknown>>;
    if (!readiness.ok) return readiness;
    const now = new Date().toISOString();
    if (input.trailId) {
      const store = readSpineStore(root, now);
      const trail = store.trails.find((item) => item.id === input.trailId);
      if (trail) {
        writeSpineStore(root, upsertTrail(store, appendTrailLink(trail, {
          stage: 'capability_resolution',
          kind: 'work_specification',
          id: input.workSpecId,
          at: now,
          note: 'Capability Graph readiness assessed.',
        }), now));
      }
    }
    return {
      ok: true,
      readiness: readiness as unknown as Record<string, unknown>,
      ...(input.trailId ? { trailId: input.trailId } : {}),
      message: 'Capability resolution uses the existing Capability Graph — requirements are not reinvented.',
    };
  },

  recordDeliveryLearning(input: { workSpecId?: string; trailId?: string } = {}): Result<{
    ingested: number;
    trailId?: string;
    message: string;
  }> {
    const ingested = learningService.ingest();
    if (!ingested.ok) return ingested;
    const root = openRoot();
    const now = new Date().toISOString();
    if (root && input.trailId) {
      const store = readSpineStore(root, now);
      const trail = store.trails.find((item) => item.id === input.trailId);
      if (trail) {
        const next = appendTrailLink(appendTrailLink(trail, {
          stage: 'delivery',
          kind: 'work_specification',
          id: input.workSpecId ?? trail.links.find((link) => link.kind === 'work_specification')?.id ?? 'unknown',
          at: now,
        }, 'verified'), {
          stage: 'organisational_learning',
          kind: 'learning_observation',
          id: `ingest:${ingested.created}`,
          at: now,
          note: 'Delivery outcomes ingested into organisational learning.',
        }, 'closed');
        writeSpineStore(root, upsertTrail(store, next, now));
      }
    }
    return {
      ok: true,
      ingested: ingested.created,
      ...(input.trailId ? { trailId: input.trailId } : {}),
      message: ingested.message,
    };
  },

  /** Deterministic acceptance demo — fixtures only; no live AI. */
  runFixtureDemo(): Result<{ trail: SpineTrail; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const trail = buildDemoTrail({
      id: newSpineId(),
      now,
      attentionItemId: 'ATTN_fixture_demo',
      workSpecId: 'WSPEC_fixture_demo',
      proposalId: 'WFPLAN_fixture_demo',
      learningObservationId: 'LOBS_fixture_demo',
      assumptionId: 'ASSUM_fixture_demo',
    });
    const check = assertDemoTrailComplete(trail);
    if (!check.ok) return { ok: false, message: `Demo incomplete; missing ${check.missing.join(', ')}.` };
    writeSpineStore(root, upsertTrail(readSpineStore(root, now), trail, now));
    return {
      ok: true,
      trail,
      message: 'Fixture lifecycle demo recorded. Live AI demonstration is a separate explicitly launched harness with budget controls.',
    };
  },
};
