import type { Employee } from '../engine.js';
import { evaluateJevDecisionFit, type JevDecisionFit, type JevQuestion } from '../jevDecision.js';
import type { ProductDiscoverySeed } from '../productEvolution/types.js';
import { effectivePricing } from './discovery.js';
import { domainCapabilityEstimate } from './routing.js';
import type {
  DomainCapabilityRating,
  ModelLifecycleEvent,
  ModelRegistryEntry,
  ModelRegistryStore,
  OperationalOutcomeRecord,
} from './types.js';

/**
 * Record an observed workforce execution outcome and update `observed_operational` ratings.
 * Never updates rankings from confidential runs unless explicitly authorised, and never
 * counts an unverified response as a verified success.
 */
export function recordOperationalOutcome(
  store: ModelRegistryStore,
  outcome: OperationalOutcomeRecord,
): { store: ModelRegistryStore; updatedModelId?: string } {
  const outcomes = [outcome, ...store.outcomes].slice(0, 500);
  if (outcome.verificationOutcome === 'unverified') {
    return { store: { ...store, outcomes } };
  }
  if (outcome.confidential && !outcome.allowConfidentialLearning) {
    return { store: { ...store, outcomes } };
  }

  const entryIdx = store.entries.findIndex((item) => item.id === outcome.modelEntryId);
  if (entryIdx < 0) return { store: { ...store, outcomes } };

  const current = store.entries[entryIdx]!;
  const succeeded = outcome.verificationOutcome === 'verified_success';
  const correctionPenalty = Math.min(25, (outcome.humanCorrections ?? 0) * 8);
  const retryPenalty = Math.min(20, outcome.retries * 6);
  const sampleScore = succeeded ? Math.max(55, 100 - correctionPenalty - retryPenalty) : 15;

  const nextObserved = { ...current.evidenceProfiles.observed_operational };
  for (const domain of outcome.domains) {
    const prev = nextObserved[domain];
    const prevN = prev?.samples ?? 0;
    const prevScore = prev?.score ?? sampleScore;
    const n = prevN + 1;
    const blended = Number((((prevScore * prevN) + sampleScore) / n).toFixed(1));
    const uncertainty = Number(Math.max(3, 24 / Math.sqrt(n)).toFixed(1));
    const rating: DomainCapabilityRating = {
      domain,
      score: blended,
      evidenceClass: 'observed_operational',
      samples: n,
      uncertainty,
      confidenceInterval: [Math.max(0, Number((blended - uncertainty).toFixed(1))), Math.min(100, Number((blended + uncertainty).toFixed(1)))],
      lastEvaluatedAt: outcome.recordedAt,
      source: 'workforce-operational',
    };
    nextObserved[domain] = rating;
  }

  const prevLat = current.latencyMsP50 ?? outcome.latencyMs;
  const nextLat = Math.round(prevLat * 0.7 + outcome.latencyMs * 0.3);
  const prevRetries = current.averageRetries ?? outcome.retries;
  const nextRetries = Number((prevRetries * 0.75 + outcome.retries * 0.25).toFixed(2));

  const updated: ModelRegistryEntry = {
    ...current,
    availability: succeeded && current.availability === 'discovered' ? 'verified_callable' : current.availability,
    lastVerifiedAt: succeeded ? outcome.recordedAt : current.lastVerifiedAt,
    latencyMsP50: nextLat,
    averageRetries: nextRetries,
    evidenceProfiles: {
      ...current.evidenceProfiles,
      observed_operational: nextObserved,
    },
  };

  const entries = store.entries.map((item, idx) => (idx === entryIdx ? updated : item));
  return { store: { ...store, entries, outcomes }, updatedModelId: updated.id };
}

export function effectiveCostOfQualityUsd(outcome: OperationalOutcomeRecord): number | null {
  const base = outcome.reportedCostUsd ?? outcome.estimatedCostUsd;
  if (base === undefined) return null;
  const repairHours = (outcome.repairEffortMinutes ?? 0) / 60;
  // Nominal time penalty only when repair effort occurred, keeping base cost transparent.
  return Number((base + repairHours * 0.5).toFixed(6));
}

export type EvaluationProposal = {
  id: string;
  modelId: string;
  reason: string;
  domains: string[];
  estimatedEvaluationCostUsd: number;
  requiresApproval: true;
};

/**
 * Exploration vs exploitation: propose limited, budget-controlled evaluations for newly
 * discovered or cheaper models instead of benchmarking every model against every task.
 */
export function proposeModelEvaluations(input: {
  entries: readonly ModelRegistryEntry[];
  explorationBudgetUsd: number;
}): EvaluationProposal[] {
  const proposals: EvaluationProposal[] = [];
  const established = input.entries.filter((e) =>
    Object.values(e.evidenceProfiles.mcc_benchmark).some((r) => r.samples > 0)
    || Object.values(e.evidenceProfiles.observed_operational).some((r) => r.samples >= 3));

  for (const entry of input.entries) {
    if (entry.availability === 'retired' || entry.availability === 'disabled_by_policy' || entry.availability === 'temporarily_unavailable') continue;
    const hasMccEvidence = Object.values(entry.evidenceProfiles.mcc_benchmark).some((r) => r.samples > 0)
      || Object.values(entry.evidenceProfiles.observed_operational).some((r) => r.samples >= 3);
    if (hasMccEvidence) continue;

    const price = effectivePricing(entry);
    const estEvalCost = entry.isLocal
      ? 0
      : price.inputPerMillion !== undefined && price.outputPerMillion !== undefined
        ? Number((((2000 / 1_000_000) * price.inputPerMillion + (800 / 1_000_000) * price.outputPerMillion) * 4).toFixed(4))
        : 0.02;
    if (estEvalCost > input.explorationBudgetUsd && !entry.isLocal) continue;

    const cheaperThanEstablished = established.some((other) => {
      const otherPrice = effectivePricing(other);
      if (entry.isLocal && !other.isLocal) return true;
      if (price.inputPerMillion !== undefined && otherPrice.inputPerMillion !== undefined) {
        return price.inputPerMillion < otherPrice.inputPerMillion * 0.7;
      }
      return false;
    });

    proposals.push({
      id: `eval-prop-${entry.id}`,
      modelId: entry.id,
      reason: cheaperThanEstablished
        ? `${entry.displayName} may lower execution cost vs current models; run a bounded 4-case comparison.`
        : `New/unmeasured model ${entry.displayName} lacks MCC benchmark evidence.`,
      domains: ['general_reasoning', 'software_development', 'structured_extraction'],
      estimatedEvaluationCostUsd: estEvalCost,
      requiresApproval: true,
    });
  }
  return proposals.slice(0, 6);
}

/** Convert model lifecycle events into Product Evolution seeds (never auto-executes paid benchmarks). */
export function lifecycleEventsToProductSeeds(events: readonly ModelLifecycleEvent[]): ProductDiscoverySeed[] {
  const seeds: ProductDiscoverySeed[] = [];
  for (const ev of events.filter((item) => !item.acknowledged).slice(0, 5)) {
    if (ev.kind !== 'new_model' && ev.kind !== 'price_change' && ev.kind !== 'deprecated') continue;
    seeds.push({
      title: `Model lifecycle: ${ev.summary}`.slice(0, 120),
      scope: 'performance',
      discoverySource: 'external_research',
      evidenceKind: 'evidence_backed',
      unmetOrAnticipatedNeed: ev.summary,
      evidence: [{ kind: 'model_lifecycle', ref: ev.modelId, note: ev.kind, at: ev.detectedAt }],
      expectedBenefits: ['Keep routing cost-effective and avoid deprecated endpoints'],
      proposedUxAndFunctionality: ev.kind === 'deprecated'
        ? 'Adjust employee/routing pool away from deprecated model after running bounded comparison.'
        : 'Run a bounded model evaluation suite against current baseline before updating routing policy.',
      architecturalImplications: 'Uses existing Model Intelligence evaluation & routing store; zero code change unless adapter missing.',
      estimatedEffort: 'S',
      risks: ['Early routing switch without verification could reduce task reliability'],
      alternatives: ['Keep current routing defaults until scheduled manual review'],
      acceptanceCriteria: ['Bounded evaluation suite compares cost-per-success against existing baseline.'],
      designGate: {
        whyExistInMcc: 'Keeps Model Intelligence Registry current without silent paid benchmarking.',
        existingFeatureAlternative: 'Manual model selection in Settings.',
        addedComplexity: 'None — reuses existing evaluation suite.',
        simplifiesOrConsolidates: true,
      },
      fingerprintSeed: `model-lifecycle:${ev.kind}:${ev.modelId}`,
    });
  }
  return seeds;
}

export function advisorModelRecommendations(input: {
  entries: readonly ModelRegistryEntry[];
  advisor?: Pick<Employee, 'id' | 'title'>;
  employees: readonly Employee[];
}): Array<{ employeeId?: string; recommendation: string; evidence: string }> {
  const recs: Array<{ employeeId?: string; recommendation: string; evidence: string }> = [];
  const locals = input.entries.filter((e) => e.isLocal && e.availability !== 'retired' && e.availability !== 'temporarily_unavailable');
  if (locals.length) {
    recs.push({
      recommendation: `Prioritise local model ${locals[0]!.displayName} for Level 1/2 extraction and classification tasks.`,
      evidence: `Local compute billing ($0/token) with ${locals.length} local model(s) discovered.`,
    });
  }
  for (const emp of input.employees) {
    if (!emp.preferredModelId) continue;
    const matched = input.entries.find((e) => e.providerModelId === emp.preferredModelId || e.id === emp.preferredModelId);
    if (matched?.availability === 'deprecated') {
      recs.push({
        employeeId: emp.id,
        recommendation: `Replace deprecated default model ${matched.displayName} on ${emp.title}.`,
        evidence: `Model availability is deprecated as of ${matched.lastDiscoveredAt}.`,
      });
    } else if (matched && domainCapabilityEstimate(matched, ['software_development']).score !== null) {
      const score = domainCapabilityEstimate(matched, ['software_development']).score!;
      if (score < 60 && /engineer|cto/i.test(emp.title)) {
        recs.push({
          employeeId: emp.id,
          recommendation: `Allow adaptive balanced/advanced routing for ${emp.title} on coding work.`,
          evidence: `Observed/benchmark coding score for ${matched.displayName} is ${score}/100.`,
        });
      }
    }
  }
  return recs;
}

/** Optional JEV fit check — never used for routine deterministic routing. */
export function modelRoutingJevFit(input: {
  ambiguousSemanticTradeoff: boolean;
  evidenceReady: boolean;
  dataExportAuthorized: boolean;
  valueJustifiesCost: boolean;
}): { ok: true; questions: Record<string, JevQuestion> } | { ok: false; reasons: string[] } {
  const fit: JevDecisionFit = {
    hasSemanticJudgment: input.ambiguousSemanticTradeoff,
    evidenceReady: input.evidenceReady,
    boundedAnswerSpace: true,
    hasFallbackPolicy: true,
    dataExportAuthorized: input.dataExportAuthorized,
    valueJustifiesCost: input.valueJustifiesCost,
    trivialOrAlreadyResolved: !input.ambiguousSemanticTradeoff,
    exactDeterministic: !input.ambiguousSemanticTradeoff,
    openEnded: false,
  };
  const gate = evaluateJevDecisionFit(fit);
  if (!gate.ok) return gate;
  return {
    ok: true,
    questions: {
      modelChoice: {
        type: 'choice',
        instructions: 'Select the best trade-off between measured quality, latency, and cost-per-success.',
        criteria: { options: ['candidate_a', 'candidate_b', 'escalate_to_human'] },
      },
    },
  };
}
