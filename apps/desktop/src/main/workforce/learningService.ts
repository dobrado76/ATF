import { generateEntityId } from '@mmg/schemas';
import {
  attachObservationsToArm,
  buildLearningDashboard,
  completeExperimentComparison,
  createProductProposal,
  deriveLessons,
  draftExperiment,
  formatLearningBrief,
  ingestWorkObservations,
  listWorkSpecifications,
  proposalsFromLessons,
  readLearningStore,
  routingHintsFromLessons,
  setLearningPolicy,
  setLessonStatus,
  transitionExperiment,
  writeLearningStore,
  writeProductProposal,
  type ExperimentStatus,
  type LearningPolicyMode,
  type LessonStatus,
  type ProductDiscoverySeed,
} from '@mmg/domain/workforce';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): string | undefined {
  return libraryService.getRoot() ?? undefined;
}

function newId(prefix: 'LEARN' | 'LEXP' | 'LOBS'): string {
  try {
    return generateEntityId(prefix);
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

export const learningService = {
  dashboard(): Result<{ dashboard: ReturnType<typeof buildLearningDashboard>; policy: ReturnType<typeof readLearningStore>['policy']; brief: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readLearningStore(root);
    const dashboard = buildLearningDashboard(store);
    return { ok: true, dashboard, policy: store.policy, brief: formatLearningBrief(store) };
  },

  list(): Result<{
    observations: ReturnType<typeof readLearningStore>['observations'];
    lessons: ReturnType<typeof readLearningStore>['lessons'];
    experiments: ReturnType<typeof readLearningStore>['experiments'];
    proposals: ReturnType<typeof readLearningStore>['proposals'];
    policy: ReturnType<typeof readLearningStore>['policy'];
    dashboard: ReturnType<typeof buildLearningDashboard>;
  }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readLearningStore(root);
    return {
      ok: true,
      observations: store.observations,
      lessons: store.lessons,
      experiments: store.experiments,
      proposals: store.proposals,
      policy: store.policy,
      dashboard: buildLearningDashboard(store),
    };
  },

  ingest(): Result<{ created: number; total: number; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readLearningStore(root, now);
    const specs = listWorkSpecifications(root);
    const ingested = ingestWorkObservations(store.observations, specs, {
      id: () => newId('LOBS'),
      now,
    });
    store = { ...store, updatedAt: now, observations: ingested.observations };
    writeLearningStore(root, store);
    return {
      ok: true,
      created: ingested.created.length,
      total: store.observations.length,
      message: `Ingested ${ingested.created.length} new observation(s) from ${specs.length} work specification(s).`,
    };
  },

  derive(): Result<{ lessons: number; proposals: number; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    let store = readLearningStore(root, now);
    const specs = listWorkSpecifications(root);
    store = {
      ...store,
      observations: ingestWorkObservations(store.observations, specs, { id: () => newId('LOBS'), now }).observations,
    };
    const lessons = deriveLessons(store, { id: () => newId('LEARN'), now });
    store = lessons.store;
    const proposals = proposalsFromLessons(store, { id: () => newId('LEARN'), now });
    store = proposals.store;
    writeLearningStore(root, store);
    return {
      ok: true,
      lessons: lessons.created.length,
      proposals: proposals.created.length,
      message: `Derived ${lessons.created.length} lesson(s) and ${proposals.created.length} proposal(s). Uncertainty stays explicit when samples are thin.`,
    };
  },

  setPolicy(input: {
    mode?: LearningPolicyMode;
    minSamplesForSupport?: number;
    maxExperimentCostUsd?: number;
  }): Result<{ message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const store = setLearningPolicy(readLearningStore(root, now), {
      ...input,
      actor: 'library-owner',
      now,
    });
    writeLearningStore(root, store);
    return { ok: true, message: `Learning policy set to ${store.policy.mode}. The engine cannot expand its own permissions.` };
  },

  setLessonStatus(input: { lessonId: string; status: LessonStatus; note?: string }): Result<{ message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const applied = setLessonStatus(readLearningStore(root), {
      lessonId: input.lessonId,
      status: input.status,
      actor: 'library-owner',
      now: new Date().toISOString(),
      ...(input.note ? { note: input.note } : {}),
    });
    if (!applied.ok) return applied;
    writeLearningStore(root, applied.store);
    return { ok: true, message: `Lesson marked ${input.status}.` };
  },

  draftExperiment(input: {
    title: string;
    domain: 'employee' | 'model' | 'skill' | 'context' | 'delegation' | 'workflow' | 'product';
    hypothesis: string;
    baseline: string;
    expectedEffect: string;
    acceptanceCriteria: string[];
    evaluationPlan: string;
    rollbackStrategy: string;
    lessonId?: string;
    costCapUsd?: number;
    arms?: Array<{ id: string; label: string; configuration: Record<string, string> }>;
  }): Result<{ experimentId: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const drafted = draftExperiment(readLearningStore(root), {
      id: newId('LEXP'),
      now: new Date().toISOString(),
      actor: 'library-owner',
      title: input.title,
      domain: input.domain,
      hypothesis: input.hypothesis,
      baseline: input.baseline,
      expectedEffect: input.expectedEffect,
      acceptanceCriteria: input.acceptanceCriteria,
      evaluationPlan: input.evaluationPlan,
      rollbackStrategy: input.rollbackStrategy,
      arms: input.arms?.length
        ? input.arms
        : [
          { id: 'control', label: 'Control', configuration: { arm: 'control' } },
          { id: 'treatment', label: 'Treatment', configuration: { arm: 'treatment' } },
        ],
      ...(input.lessonId ? { lessonId: input.lessonId } : {}),
      ...(input.costCapUsd != null ? { costCapUsd: input.costCapUsd } : {}),
    });
    if (!drafted.ok) return drafted;
    writeLearningStore(root, drafted.store);
    return { ok: true, experimentId: drafted.experiment.id, message: 'Experiment drafted. Approve before running.' };
  },

  transitionExperiment(input: { experimentId: string; status: ExperimentStatus; note?: string }): Result<{ message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const applied = transitionExperiment(readLearningStore(root), {
      experimentId: input.experimentId,
      status: input.status,
      actor: 'library-owner',
      now: new Date().toISOString(),
      ...(input.note ? { note: input.note } : {}),
    });
    if (!applied.ok) return applied;
    writeLearningStore(root, applied.store);
    return { ok: true, message: `Experiment ${input.status}.` };
  },

  attachObservations(input: { experimentId: string; armId: string; observationIds: string[] }): Result<{ message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const applied = attachObservationsToArm(readLearningStore(root), {
      ...input,
      actor: 'library-owner',
      now: new Date().toISOString(),
    });
    if (!applied.ok) return applied;
    writeLearningStore(root, applied.store);
    return { ok: true, message: 'Observations attached to experiment arm.' };
  },

  completeExperiment(input: { experimentId: string }): Result<{ improved: boolean; summary: string; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const completed = completeExperimentComparison(readLearningStore(root), {
      experimentId: input.experimentId,
      actor: 'library-owner',
      now: new Date().toISOString(),
    });
    if (!completed.ok) return completed;
    writeLearningStore(root, completed.store);
    return {
      ok: true,
      improved: completed.improved,
      summary: completed.summary,
      message: completed.summary,
    };
  },

  promoteProposal(input: { proposalId: string }): Result<{ message: string; productProposalId?: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const now = new Date().toISOString();
    const store = readLearningStore(root, now);
    const proposal = store.proposals.find((item) => item.id === input.proposalId);
    if (!proposal) return { ok: false, message: 'Learning proposal not found.' };
    if (proposal.status !== 'proposed') return { ok: false, message: 'Proposal is not open.' };

    if (proposal.promoteTarget === 'product_evolution') {
      const seed: ProductDiscoverySeed = {
        title: proposal.title,
        scope: 'workforce_coordination',
        discoverySource: 'workflow_friction',
        evidenceKind: 'evidence_backed',
        unmetOrAnticipatedNeed: proposal.hypothesis,
        evidence: proposal.evidence.map((item) => ({ kind: item.kind, ref: item.ref, note: item.note, at: item.at })),
        expectedBenefits: [proposal.expectedEffect],
        proposedUxAndFunctionality: proposal.hypothesis,
        architecturalImplications: 'Bounded organisational-learning promotion; no permission expansion.',
        estimatedEffort: proposal.estimatedCost,
        risks: proposal.risks,
        alternatives: ['Keep current workflow', 'Run a capped experiment first'],
        acceptanceCriteria: [proposal.evaluationPlan],
        designGate: {
          whyExistInMcc: 'Improves verified organisational outcomes from historical evidence.',
          existingFeatureAlternative: 'Manual process tweaks without measured baseline.',
          addedComplexity: 'Reuses Product Evolution; does not invent a parallel proposal system.',
          simplifiesOrConsolidates: true,
        },
        fingerprintSeed: `learning:${proposal.fingerprint}`,
      };
      let productId: string;
      try {
        productId = generateEntityId('WFGAP');
      } catch {
        productId = `PE_LEARN_${Date.now().toString(36)}`;
      }
      const created = createProductProposal({ id: productId, organizationId: 'org', seed });
      if (!created.ok) return created;
      writeProductProposal(root, created.proposal);
      const next = {
        ...store,
        updatedAt: now,
        proposals: store.proposals.map((item) => item.id === proposal.id
          ? { ...item, status: 'promoted' as const, linkedExternalId: created.proposal.id, updatedAt: now }
          : item),
      };
      writeLearningStore(root, next);
      return { ok: true, productProposalId: created.proposal.id, message: 'Promoted into Product Evolution for governed review.' };
    }

    const next = {
      ...store,
      updatedAt: now,
      proposals: store.proposals.map((item) => item.id === proposal.id
        ? { ...item, status: 'promoted' as const, updatedAt: now }
        : item),
    };
    writeLearningStore(root, next);
    return {
      ok: true,
      message: proposal.promoteTarget === 'routing_hint'
        ? 'Marked for routing/workflow hints. Apply only under an approved low-risk or experiment policy.'
        : 'Marked promoted for Self-Improvement / manual follow-up. The learning engine does not expand its own permissions.',
    };
  },

  brief(): Result<{ context: string; hints: ReturnType<typeof routingHintsFromLessons>; message: string }> {
    const root = openRoot();
    if (!root) return { ok: false, message: 'Open a library first.' };
    const store = readLearningStore(root);
    return {
      ok: true,
      context: formatLearningBrief(store),
      hints: routingHintsFromLessons(store),
      message: buildLearningDashboard(store).uncertaintyNote,
    };
  },
};
