import type { NoveltyAssessment, NoveltyContext, ResearchCampaign } from './types.js';
import { researchFingerprint } from './fingerprint.js';

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(a.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2));
  const tb = new Set(b.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2));
  if (!ta.size || !tb.size) return 0;
  let hit = 0;
  for (const t of ta) if (tb.has(t)) hit += 1;
  return hit / Math.max(ta.size, tb.size);
}

/**
 * Deterministic novelty gate before proposing innovation.
 * Does not invent market superiority from marketing copy.
 */
export function assessNovelty(input: {
  campaign: Pick<ResearchCampaign, 'id' | 'title' | 'researchQuestion' | 'scope' | 'fingerprint' | 'findings'>;
  context: NoveltyContext;
}): NoveltyAssessment {
  const hay = `${input.campaign.title} ${input.campaign.researchQuestion} ${input.campaign.scope}`;
  const hayLower = hay.toLowerCase();
  const existingCapabilityNotes = input.context.existingCapabilityTitles
    .filter((title) => {
      const t = title.toLowerCase();
      return tokenOverlap(hay, title) >= 0.28 || hayLower.includes(t) || t.split(/\s+/).filter((w) => w.length > 4).some((w) => hayLower.includes(w));
    })
    .slice(0, 5);
  const skillHit = input.context.existingSkillTitles.find((title) => {
    const t = title.toLowerCase();
    return tokenOverlap(hay, title) >= 0.35 || hayLower.includes(t);
  });

  const prior = input.context.priorCampaigns.filter(
    (item) => item.id !== input.campaign.id
      && (item.fingerprint === input.campaign.fingerprint || tokenOverlap(hay, item.title) >= 0.5),
  );
  const duplicateFp = input.context.openOrRejectedProductFingerprints.includes(input.campaign.fingerprint)
    ? input.campaign.fingerprint
    : prior.find((item) => item.fingerprint === input.campaign.fingerprint)?.fingerprint;

  const alreadyInMcc = existingCapabilityNotes.length > 0 || Boolean(skillHit);
  const previouslyInvestigated = prior.length > 0;
  let priorOutcome: NoveltyAssessment['priorOutcome'] = 'unknown';
  if (prior.some((item) => item.stage === 'abandoned')) priorOutcome = 'rejected';
  else if (prior.some((item) => item.stage === 'inconclusive')) priorOutcome = 'inconclusive';
  else if (prior.some((item) => item.stage === 'completed')) priorOutcome = 'adopted';

  const established = input.campaign.findings.filter((item) => item.claimStatus === 'established_finding');
  const expectedImprovementMeaningful: boolean | 'unknown' = established.length
    ? established.some((item) => item.businessBenefitProven)
      ? true
      : 'unknown'
    : 'unknown';

  let recommendation: NoveltyAssessment['recommendation'] = 'proceed';
  let rationale = 'No exact duplicate fingerprint; proceed with evidence-backed recommendation.';
  if (duplicateFp || (previouslyInvestigated && priorOutcome === 'rejected')) {
    recommendation = 'reject_duplicate';
    rationale = 'Matching prior investigation or product fingerprint — avoid duplicate proposals.';
  } else if (alreadyInMcc) {
    recommendation = 'refine';
    rationale = 'MCC already exposes overlapping capability or skill — refine the question or reuse existing tools.';
  } else if (previouslyInvestigated && priorOutcome === 'inconclusive') {
    recommendation = 'defer';
    rationale = 'Prior campaign was inconclusive; gather missing evidence before proposing again.';
  }

  return {
    alreadyInMcc,
    existingCapabilityNotes,
    previouslyInvestigated,
    priorCampaignIds: prior.map((item) => item.id),
    ...(priorOutcome !== 'unknown' ? { priorOutcome } : {}),
    ...(skillHit ? { suitableExistingToolOrSkill: skillHit } : {}),
    expectedImprovementMeaningful,
    newComplexity: alreadyInMcc
      ? 'Likely low if reusing existing capability; avoid parallel systems.'
      : 'Would introduce new operational surface — require design gate and supervisor isolation for prototypes.',
    ...(duplicateFp ? { duplicateOfFingerprint: duplicateFp } : {}),
    recommendation,
    rationale,
  };
}

export function fingerprintMatchesProductSeed(question: string, scope: string): string {
  return researchFingerprint(`research::${question}:${scope}`);
}
