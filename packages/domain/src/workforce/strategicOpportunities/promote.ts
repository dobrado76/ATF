import type { PlanningCandidate } from '../planning/types.js';
import type { ProductDiscoverySeed } from '../productEvolution/types.js';
import type { StrategicOpportunity } from './types.js';

/** Map an approved opportunity into a planning candidate — human still approves planning/PE. */
export function opportunityToPlanningCandidate(item: StrategicOpportunity): PlanningCandidate {
  const evaluation = item.evaluation;
  return {
    title: item.title,
    description: evaluation?.what ?? item.title,
    type: item.source === 'knowledge_gap' || item.source === 'new_technology' ? 'conduct_research' : 'create_task',
    strategicObjective: evaluation?.objectiveAdvanced ?? item.strategicAlignment,
    problemOrOpportunity: evaluation?.whyItMightMatter ?? item.title,
    evidence: item.evidence.map((e) => ({
      kind: e.kind,
      ref: e.ref,
      note: `${e.claimKind}${e.note ? `: ${e.note}` : ''}`,
    })),
    expectedBenefit: evaluation?.expectedValueNote ?? 'Qualitative strategic benefit — not precise USD.',
    priority: item.rankScore >= 40 ? 'high' : 'medium',
    urgency: item.horizon === 'short_term' ? 'soon' : 'whenever',
    dependencies: [],
    risks: evaluation?.assumptions ?? [],
    acceptanceCriteria: evaluation?.successLooksLike ?? 'Verified follow-up work exists.',
    proposedNextAction: 'Authorise a bounded next action after human approval.',
    whyThisAction: evaluation?.whyItMightMatter ?? item.title,
    whyNow: evaluation?.whyNow ?? 'Discovered in strategic opportunity scan.',
    ifNotDone: 'Objective or capability remains under-addressed.',
    alreadyBeingDone: evaluation?.whyNotAlreadyPursued ?? 'No matching approved work found.',
    verificationPlan: 'Work Engine verification or PE outcome evaluation after approval.',
    fingerprintSeed: `opportunity-promote:${item.fingerprint}`,
  };
}

export function opportunityToProductSeed(item: StrategicOpportunity, now: string): ProductDiscoverySeed | null {
  if (!/mcc|capability|platform|product|tooling/i.test(`${item.title} ${item.strategicAlignment}`)) {
    return null;
  }
  return {
    title: item.title,
    scope: 'workforce_coordination',
    discoverySource: 'strategic_objective',
    evidenceKind: item.evidence.some((e) => e.claimKind === 'observation') ? 'evidence_backed' : 'speculative_hypothesis',
    unmetOrAnticipatedNeed: item.evaluation?.whyItMightMatter ?? item.title,
    evidence: item.evidence.map((e) => ({ kind: e.kind, ref: e.ref, note: e.note, at: e.at ?? now })),
    expectedBenefits: [item.evaluation?.expectedValueNote ?? 'Strategic alignment'],
    proposedUxAndFunctionality: item.evaluation?.successLooksLike ?? 'Bounded MCC improvement',
    architecturalImplications: 'Promote via existing Product Evolution supervisor path.',
    estimatedEffort: 'bounded',
    risks: item.evaluation?.assumptions ?? ['Weak evidence'],
    alternatives: item.evaluation?.alternatives ?? [],
    acceptanceCriteria: [item.evaluation?.successLooksLike ?? 'Human-approved outcome'],
    designGate: {
      whyExistInMcc: item.evaluation?.whyItMightMatter ?? 'Strategic opportunity',
      existingFeatureAlternative: 'Manual process or existing planning task',
      addedComplexity: item.evaluation?.whatWouldBeDisplaced ?? 'Unknown',
      simplifiesOrConsolidates: false,
    },
    fingerprintSeed: `opportunity-pe:${item.fingerprint}`,
  };
}
