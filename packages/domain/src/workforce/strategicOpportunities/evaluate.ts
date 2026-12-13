import type { OpportunityEvaluation, OpportunitySignal, StrategicOpportunity } from './types.js';

export function evaluateOpportunity(signal: OpportunitySignal): OpportunityEvaluation {
  const observationCount = signal.evidence.filter((item) => item.claimKind === 'observation').length;
  const speculationCount = signal.evidence.filter((item) => item.claimKind === 'speculation').length;
  const uncertainty: OpportunityEvaluation['uncertainty'] = observationCount === 0
    ? 'high'
    : speculationCount > observationCount
      ? 'high'
      : observationCount >= 2
        ? 'low'
        : 'medium';

  return {
    what: signal.title,
    whyItMightMatter: signal.detail,
    objectiveAdvanced: signal.objective ?? 'Unspecified organisational mission alignment — confirm before approval.',
    whyNow: signal.source === 'milestone_followup' || signal.source === 'deferred_revisit'
      ? 'Conditions changed after a milestone or prior deferral.'
      : signal.source === 'workflow_friction'
        ? 'Repeated friction is already visible in operational evidence.'
        : 'Signal appeared in the current organisational scan.',
    successLooksLike: 'Approved next action produces a verified Work Spec or PE outcome with stated acceptance criteria.',
    resourcesRequired: (signal.requiredCapabilities?.length
      ? `Capabilities: ${signal.requiredCapabilities.join(', ')}`
      : 'Capabilities to be confirmed') + '; budget/time via Resource Economics / Work Spec limits.',
    whatWouldBeDisplaced: 'May postpone other medium-priority operational work if scheduled now.',
    alternatives: [
      'Do nothing and re-scan later',
      'Investigate via bounded Research campaign first',
      'Address via existing planning proposal if one already covers the need',
    ],
    whyNotAlreadyPursued: signal.source === 'underutilised_capability'
      ? 'Capability exists but no active work consumes it.'
      : signal.source === 'unaddressed_objective'
        ? 'Objective is recorded without linked active work.'
        : 'No prior approved follow-up matched this fingerprint.',
    assumptions: [
      'Organisational mission/objectives remain current',
      observationCount ? 'Cited observations remain accurate' : 'Supporting evidence is still incomplete',
    ],
    uncertainty,
    expectedValueNote: uncertainty === 'high'
      ? 'Expected value is qualitative only — do not invent precise USD.'
      : 'Expected value is directional from observations; still not a precise monetary forecast.',
    monetaryPrecisionForbidden: true,
  };
}

export function rankOpportunity(item: Pick<StrategicOpportunity, 'horizon' | 'evidence' | 'evaluation' | 'novelty' | 'source'>): number {
  let score = 0;
  const observations = item.evidence.filter((e) => e.claimKind === 'observation').length;
  score += observations * 12;
  if (item.evaluation?.uncertainty === 'low') score += 20;
  if (item.evaluation?.uncertainty === 'medium') score += 10;
  if (item.source === 'unaddressed_objective' || item.source === 'milestone_followup') score += 15;
  if (item.source === 'underutilised_capability') score += 12;
  if (item.source === 'workflow_friction') score += 10;
  if (item.horizon === 'short_term') score += 8;
  if (item.horizon === 'medium_term') score += 10;
  if (item.horizon === 'long_term') score += 6;
  if (item.horizon === 'exploratory') score += 4;
  if (item.novelty?.recommendation === 'reject_duplicate') score -= 100;
  return score;
}
