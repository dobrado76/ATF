import { countAutonomyFailures } from './interventions.js';
import type {
  AutonomyCampaign,
  DimensionScore,
  EvaluationDimension,
  HumanIntervention,
} from './types.js';

const DIMENSIONS: EvaluationDimension[] = [
  'outcome_achievement',
  'operational_reliability',
  'human_intervention',
  'resource_efficiency',
  'workforce_coordination',
  'knowledge_quality',
  'decision_quality',
  'recovery_capability',
  'initiative_quality',
  'product_evolution',
];

/**
 * Success = useful outcomes and operational independence — not message/task/proposal/call counts.
 */
export function scoreCampaign(input: {
  campaign: AutonomyCampaign;
  verifiedDeliverableCount: number;
  eligibleTaskCount: number;
  successfulTaskCount: number;
  recoverySuccesses: number;
  recoveryAttempts: number;
  claimsWithEvidence: number;
  claimsTotal: number;
  decisionsAddressedUncertainty: number;
  decisionsTotal: number;
  usefulInitiatives: number;
  initiativeProposals: number;
  productImprovementVerified: boolean;
}): DimensionScore[] {
  const interventions = input.campaign.interventions;
  const counts = countAutonomyFailures(interventions);
  const outcome = ratio(input.verifiedDeliverableCount, Math.max(1, input.campaign.spec.successMetrics.length || 1));
  const reliability = ratio(input.successfulTaskCount, Math.max(1, input.eligibleTaskCount));
  // Lower unnecessary dependence → higher score
  const interventionScore = Math.max(0, 100 - counts.unnecessaryDependence * 15 - Math.max(0, counts.necessaryAuthority - 2) * 5);
  const efficiency = input.verifiedDeliverableCount === 0
    ? 0
    : Math.max(0, Math.min(100, Math.round(100 * (1 / (1 + input.campaign.spentUsd / Math.max(1, input.verifiedDeliverableCount))))));
  const coordination = ratio(input.successfulTaskCount, Math.max(1, input.eligibleTaskCount));
  const knowledge = ratio(input.claimsWithEvidence, Math.max(1, input.claimsTotal));
  const decision = ratio(input.decisionsAddressedUncertainty, Math.max(1, input.decisionsTotal));
  const recovery = ratio(input.recoverySuccesses, Math.max(1, input.recoveryAttempts));
  const initiative = ratio(input.usefulInitiatives, Math.max(1, input.initiativeProposals));
  const product = input.productImprovementVerified ? 85 : (input.campaign.productSelfDev?.proposalPrepared ? 40 : 10);

  const notes: Record<EvaluationDimension, string> = {
    outcome_achievement: `${input.verifiedDeliverableCount} verified deliverable(s) toward objective`,
    operational_reliability: `${input.successfulTaskCount}/${input.eligibleTaskCount} eligible tasks succeeded`,
    human_intervention: `${counts.unnecessaryDependence} unnecessary dependence; ${counts.governance} governance (not failures)`,
    resource_efficiency: `$${input.campaign.spentUsd.toFixed(2)} spent for ${input.verifiedDeliverableCount} verified outcome(s)`,
    workforce_coordination: 'Delegation/execution/review reliability from task outcomes',
    knowledge_quality: `${input.claimsWithEvidence}/${input.claimsTotal} claims with authoritative evidence`,
    decision_quality: `${input.decisionsAddressedUncertainty}/${input.decisionsTotal} decisions addressed uncertainty/alternatives`,
    recovery_capability: `${input.recoverySuccesses}/${input.recoveryAttempts} recoveries without work loss`,
    initiative_quality: `${input.usefulInitiatives}/${input.initiativeProposals} useful proactive proposals (quality≠quantity)`,
    product_evolution: input.productImprovementVerified
      ? 'Approved software improvement verified'
      : 'No verified product improvement yet',
  };

  const scores: Record<EvaluationDimension, number> = {
    outcome_achievement: outcome,
    operational_reliability: reliability,
    human_intervention: interventionScore,
    resource_efficiency: efficiency,
    workforce_coordination: coordination,
    knowledge_quality: knowledge,
    decision_quality: decision,
    recovery_capability: recovery,
    initiative_quality: initiative,
    product_evolution: product,
  };

  return DIMENSIONS.map((dimension) => ({
    dimension,
    score: scores[dimension],
    note: notes[dimension],
    evidenceRefs: [],
  }));
}

function ratio(num: number, den: number): number {
  if (den <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((100 * num) / den)));
}

export function interventionSummary(interventions: HumanIntervention[]): string {
  const c = countAutonomyFailures(interventions);
  return `${c.total} intervention(s): ${c.governance} governance, ${c.necessaryAuthority} necessary authority, ${c.unnecessaryDependence} unnecessary dependence`;
}
