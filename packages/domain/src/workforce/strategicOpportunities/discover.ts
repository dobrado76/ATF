import { evaluateOpportunity, rankOpportunity } from './evaluate.js';
import { opportunityFingerprint, opportunityFingerprintSeed } from './fingerprint.js';
import { assessOpportunityNovelty } from './novelty.js';
import type {
  OpportunityContext,
  OpportunityPolicy,
  OpportunityScan,
  OpportunitySignal,
  StrategicOpportunity,
} from './types.js';

export type DiscoverInput = {
  scanId: string;
  organizationId: string;
  now: string;
  signals: OpportunitySignal[];
  context: OpportunityContext;
  policy: OpportunityPolicy;
  existing: StrategicOpportunity[];
};

export function defaultOpportunityPolicy(): OpportunityPolicy {
  return {
    maxOpenCandidates: 8,
    preferPortfolioBalance: true,
    horizons: ['short_term', 'medium_term', 'long_term', 'exploratory'],
    quantityIsNotAGoal: true,
  };
}

/**
 * Deterministic discovery from organisational signals.
 * Rejects apparently irrelevant items and duplicates; does not brainstorm endlessly.
 */
export function discoverOpportunities(input: DiscoverInput): {
  opportunities: StrategicOpportunity[];
  scan: OpportunityScan;
  skippedDuplicates: number;
  skippedRejected: number;
  skippedIrrelevant: number;
} {
  const openCount = input.existing.filter((item) => !['rejected', 'converted', 'deferred'].includes(item.stage)).length;
  const kept: StrategicOpportunity[] = [];
  let skippedDuplicates = 0;
  let skippedRejected = 0;
  let skippedIrrelevant = 0;

  const byHorizon = new Map<string, number>();

  for (const signal of input.signals) {
    if (signal.apparentlyIrrelevant) {
      skippedIrrelevant += 1;
      continue;
    }
    if (openCount + kept.length >= input.policy.maxOpenCandidates) break;

    const fingerprint = opportunityFingerprint(signal.fingerprintSeed || opportunityFingerprintSeed({
      source: signal.source,
      title: signal.title,
      objective: signal.objective,
    }));

    const novelty = assessOpportunityNovelty({
      fingerprint,
      context: input.context,
      materialNewEvidence: signal.evidence.some((item) => item.claimKind === 'observation' && /new|changed|milestone/i.test(item.note ?? '')),
    });

    if (novelty.recommendation === 'reject_duplicate') {
      if (novelty.priorRejected) skippedRejected += 1;
      else skippedDuplicates += 1;
      continue;
    }

    const horizon = signal.horizon ?? inferHorizon(signal);
    if (input.policy.preferPortfolioBalance) {
      const count = byHorizon.get(horizon) ?? 0;
      if (count >= 3 && kept.length >= 3) continue;
      byHorizon.set(horizon, count + 1);
    }

    const evaluation = evaluateOpportunity(signal);
    const draft: StrategicOpportunity = {
      id: `SOPP_tmp_${kept.length + 1}`,
      organizationId: input.organizationId,
      title: signal.title.trim(),
      source: signal.source,
      horizon,
      stage: novelty.recommendation === 'reconsider_with_evidence' ? 'candidate' : 'discovered',
      fingerprint,
      strategicAlignment: evaluation.objectiveAdvanced,
      requiredCapabilities: signal.requiredCapabilities ?? [],
      evidence: signal.evidence,
      evaluation,
      novelty,
      rankScore: 0,
      history: [{ at: input.now, event: 'discovered', note: signal.source }],
      createdAt: input.now,
      updatedAt: input.now,
    };
    draft.rankScore = rankOpportunity(draft);
    // Drop attractive-but-irrelevant already handled; also drop zero-evidence speculation-only with high uncertainty and low latent importance
    if (
      signal.evidence.every((item) => item.claimKind === 'speculation')
      && (signal.latentImportance ?? 'low') === 'low'
      && draft.rankScore < 15
    ) {
      skippedIrrelevant += 1;
      continue;
    }
    kept.push(draft);
  }

  kept.sort((a, b) => b.rankScore - a.rankScore);

  const scan: OpportunityScan = {
    id: input.scanId,
    at: input.now,
    generated: input.signals.length,
    kept: kept.length,
    skippedDuplicates,
    skippedRejected,
    skippedIrrelevant,
    note: 'Selective discovery — quantity is not a goal. Observations distinguished from speculation.',
  };

  return { opportunities: kept, scan, skippedDuplicates, skippedRejected, skippedIrrelevant };
}

function inferHorizon(signal: OpportunitySignal): StrategicOpportunity['horizon'] {
  if (signal.source === 'new_technology' || signal.source === 'skill_tool_combination') return 'exploratory';
  if (signal.source === 'workflow_friction' || signal.source === 'underutilised_capability') return 'short_term';
  if (signal.source === 'milestone_followup' || signal.source === 'knowledge_gap') return 'medium_term';
  if (signal.source === 'unaddressed_objective') return 'long_term';
  return 'medium_term';
}

/** Build signals from common organisational inputs without inventing facts. */
export function signalsFromOrganisation(input: {
  objectivesWithoutWork: Array<{ id: string; title: string }>;
  unusedCapabilities: Array<{ id: string; title: string }>;
  frictionTitles: string[];
  knowledgeGapTitles: string[];
  milestoneTitles: string[];
  deferredSeeds?: Array<{ fingerprintSeed: string; title: string; detail: string }>;
  irrelevantLures?: Array<{ title: string; detail: string }>;
  now: string;
}): OpportunitySignal[] {
  const signals: OpportunitySignal[] = [];

  for (const objective of input.objectivesWithoutWork) {
    signals.push({
      source: 'unaddressed_objective',
      title: `Advance objective: ${objective.title}`,
      detail: `Strategic objective “${objective.title}” has no linked active work in this snapshot.`,
      objective: objective.title,
      horizon: 'long_term',
      latentImportance: 'high',
      fingerprintSeed: opportunityFingerprintSeed({ source: 'unaddressed_objective', title: objective.title, objective: objective.id }),
      evidence: [{
        kind: 'strategic_objective',
        ref: objective.id,
        note: 'No linked active work',
        claimKind: 'observation',
        at: input.now,
      }],
    });
  }

  for (const capability of input.unusedCapabilities) {
    signals.push({
      source: 'underutilised_capability',
      title: `Put unused capability to work: ${capability.title}`,
      detail: `Capability “${capability.title}” is available but unused by open work.`,
      requiredCapabilities: [capability.title],
      horizon: 'short_term',
      latentImportance: 'medium',
      fingerprintSeed: opportunityFingerprintSeed({ source: 'underutilised_capability', title: capability.title }),
      evidence: [{
        kind: 'capability',
        ref: capability.id,
        note: 'Available without matching demand',
        claimKind: 'observation',
        at: input.now,
      }],
    });
  }

  for (const title of input.frictionTitles.slice(0, 5)) {
    signals.push({
      source: 'workflow_friction',
      title: `Reduce friction: ${title}`,
      detail: `Repeated workflow friction observed: ${title}.`,
      horizon: 'short_term',
      fingerprintSeed: opportunityFingerprintSeed({ source: 'workflow_friction', title }),
      evidence: [{ kind: 'friction', ref: title, claimKind: 'observation', at: input.now }],
    });
  }

  for (const title of input.knowledgeGapTitles.slice(0, 4)) {
    signals.push({
      source: 'knowledge_gap',
      title: `Close knowledge gap: ${title}`,
      detail: `Documented knowledge gap: ${title}.`,
      horizon: 'medium_term',
      fingerprintSeed: opportunityFingerprintSeed({ source: 'knowledge_gap', title }),
      evidence: [{ kind: 'knowledge_gap', ref: title, claimKind: 'observation', at: input.now }],
    });
  }

  for (const title of input.milestoneTitles.slice(0, 4)) {
    signals.push({
      source: 'milestone_followup',
      title: `Follow up after milestone: ${title}`,
      detail: `Completed milestone “${title}” may unlock a follow-up initiative.`,
      horizon: 'medium_term',
      latentImportance: 'high',
      fingerprintSeed: opportunityFingerprintSeed({ source: 'milestone_followup', title }),
      evidence: [{
        kind: 'milestone',
        ref: title,
        note: 'new milestone completed',
        claimKind: 'observation',
        at: input.now,
      }],
    });
  }

  for (const deferred of input.deferredSeeds ?? []) {
    signals.push({
      source: 'deferred_revisit',
      title: deferred.title,
      detail: deferred.detail,
      horizon: 'medium_term',
      fingerprintSeed: deferred.fingerprintSeed,
      evidence: [{ kind: 'deferred', ref: deferred.fingerprintSeed, note: 'conditions may have changed', claimKind: 'speculation', at: input.now }],
    });
  }

  for (const lure of input.irrelevantLures ?? []) {
    signals.push({
      source: 'new_technology',
      title: lure.title,
      detail: lure.detail,
      horizon: 'exploratory',
      apparentlyIrrelevant: true,
      latentImportance: 'low',
      fingerprintSeed: opportunityFingerprintSeed({ source: 'new_technology', title: lure.title }),
      evidence: [{ kind: 'lure', ref: lure.title, claimKind: 'speculation', at: input.now }],
    });
  }

  return signals;
}
