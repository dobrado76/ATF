import type { DevelopmentStatus, ExternalDevelopment, RecommendedAction } from './types.js';

const ACTION_STATUS: Partial<Record<RecommendedAction, DevelopmentStatus>> = {
  inform: 'informational',
  raise_attention: 'attention_raised',
  start_research: 'research_proposed',
  run_model_evaluation: 'model_eval_proposed',
  security_review: 'security_review_proposed',
  product_evolution: 'product_evolution_proposed',
  strategic_opportunity: 'opportunity_proposed',
};

/**
 * Propose a response — never auto-install, replace providers, or alter production config.
 */
export function proposeResponse(
  development: ExternalDevelopment,
  now: string,
  actor: string,
  links?: {
    attentionId?: string;
    researchCampaignId?: string;
    productProposalId?: string;
    opportunityId?: string;
  },
): ExternalDevelopment | { ok: false; message: string } {
  if (development.popularityOnly) {
    return { ok: false, message: 'Popular-but-irrelevant development — no proposal.' };
  }
  if (development.recommendedAction === 'none') {
    return { ok: false, message: 'No recommended action for this development.' };
  }
  const status = ACTION_STATUS[development.recommendedAction] ?? 'under_review';
  return {
    ...development,
    status,
    ...(links?.attentionId ? { linkedAttentionId: links.attentionId } : {}),
    ...(links?.researchCampaignId ? { linkedResearchCampaignId: links.researchCampaignId } : {}),
    ...(links?.productProposalId ? { linkedProductProposalId: links.productProposalId } : {}),
    ...(links?.opportunityId ? { linkedOpportunityId: links.opportunityId } : {}),
    history: [...development.history, {
      at: now,
      event: 'response_proposed',
      note: `${development.recommendedAction} (no auto-apply)`,
    }],
  };
}

export function dismissDevelopment(
  development: ExternalDevelopment,
  now: string,
  reason: string,
): ExternalDevelopment | { ok: false; message: string } {
  if (!reason.trim()) return { ok: false, message: 'Dismissal requires a reason.' };
  return {
    ...development,
    status: 'dismissed',
    investigationNote: reason.trim(),
    history: [...development.history, { at: now, event: 'dismissed', note: reason.trim() }],
  };
}

export function markStale(development: ExternalDevelopment, now: string): ExternalDevelopment {
  return {
    ...development,
    status: 'stale',
    history: [...development.history, { at: now, event: 'stale' }],
  };
}

export function assertNoAutoApply(policyAutoApplyForbidden: true): { ok: true; message: string } {
  return {
    ok: true,
    message: 'External changes never automatically authorise software or organisational modification.',
  };
}
