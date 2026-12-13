import type { OpportunityStage, StrategicOpportunity } from './types.js';

const FLOW: OpportunityStage[] = [
  'discovered',
  'candidate',
  'investigation',
  'evaluation',
  'proposal',
  'approved',
];

export function advanceOpportunity(
  item: StrategicOpportunity,
  stage: OpportunityStage,
  now: string,
  note?: string,
): StrategicOpportunity | { ok: false; message: string } {
  if (item.stage === 'rejected' || item.stage === 'converted') {
    return { ok: false, message: `Opportunity is ${item.stage} and cannot advance.` };
  }
  if (stage === 'approved' && !item.evaluation) {
    return { ok: false, message: 'Cannot approve without evaluation.' };
  }
  if (stage === 'approved' && item.novelty?.recommendation === 'reject_duplicate') {
    return { ok: false, message: 'Novelty gate still blocks this duplicate.' };
  }
  return {
    ...item,
    stage,
    updatedAt: now,
    history: [...item.history, { at: now, event: `stage:${stage}`, ...(note ? { note } : {}) }],
  };
}

export function rejectOpportunity(
  item: StrategicOpportunity,
  reason: string,
  now: string,
): StrategicOpportunity | { ok: false; message: string } {
  if (!reason.trim()) return { ok: false, message: 'Rejection requires a reason.' };
  return {
    ...item,
    stage: 'rejected',
    rejectionReason: reason.trim(),
    updatedAt: now,
    history: [...item.history, { at: now, event: 'rejected', note: reason.trim() }],
  };
}

export function deferOpportunity(
  item: StrategicOpportunity,
  deferredUntil: string,
  now: string,
  note?: string,
): StrategicOpportunity {
  return {
    ...item,
    stage: 'deferred',
    deferredUntil,
    updatedAt: now,
    history: [...item.history, { at: now, event: 'deferred', note: note ?? deferredUntil }],
  };
}

export function attachAdvisorAssessment(
  item: StrategicOpportunity,
  assessment: string,
  now: string,
): StrategicOpportunity {
  return {
    ...item,
    advisorAssessment: assessment.trim(),
    updatedAt: now,
    history: [...item.history, { at: now, event: 'advisor_assessment' }],
  };
}

export function markConverted(
  item: StrategicOpportunity,
  links: {
    planningProposalId?: string;
    productProposalId?: string;
    researchCampaignId?: string;
    workSpecId?: string;
  },
  now: string,
): StrategicOpportunity {
  return {
    ...item,
    stage: 'converted',
    ...(links.planningProposalId ? { linkedPlanningProposalId: links.planningProposalId } : {}),
    ...(links.productProposalId ? { linkedProductProposalId: links.productProposalId } : {}),
    ...(links.researchCampaignId ? { linkedResearchCampaignId: links.researchCampaignId } : {}),
    ...(links.workSpecId ? { linkedWorkSpecId: links.workSpecId } : {}),
    updatedAt: now,
    history: [...item.history, { at: now, event: 'converted', note: Object.values(links).filter(Boolean).join(', ') }],
  };
}

export function nextStage(stage: OpportunityStage): OpportunityStage | null {
  const idx = FLOW.indexOf(stage);
  if (idx < 0 || idx >= FLOW.length - 1) return null;
  return FLOW[idx + 1] ?? null;
}

/** Advisor challenge text — does not authorise implementation. */
export function buildAdvisorChallenge(item: StrategicOpportunity): string {
  const gaps = [
    item.evaluation?.uncertainty === 'high' ? 'Evidence uncertainty is high.' : null,
    !(item.evidence.some((e) => e.claimKind === 'observation')) ? 'No observational evidence — mostly speculation.' : null,
    item.evaluation?.assumptions.length ? `Assumptions: ${item.evaluation.assumptions.join('; ')}.` : null,
    `Opportunity cost: ${item.evaluation?.whatWouldBeDisplaced ?? 'unspecified'}.`,
    'Advisor cannot authorise implementation.',
  ].filter(Boolean);
  return `Challenge “${item.title}”: ${gaps.join(' ')}`;
}
