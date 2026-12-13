import type { AttentionItem } from '../attention/types.js';
import type { ExecutiveSummary, HumanAttentionCategory } from './types.js';

export function buildExecutiveSummary(input: {
  item: Pick<AttentionItem, 'title' | 'summary' | 'impact' | 'response' | 'evidence' | 'resolutionCondition' | 'type'>;
  category: HumanAttentionCategory;
  recommendation?: string;
  decisionRequired?: string;
}): ExecutiveSummary {
  const decision = input.decisionRequired
    ?? (input.category === 'approval_required' || input.category === 'urgent_intervention'
      ? `Decide on: ${input.item.title}`
      : undefined);
  return {
    whatChanged: input.item.summary,
    whatMatters: input.item.impact || input.item.title,
    recommendation: input.recommendation
      ?? defaultRecommendation(input.category, input.item.response),
    whyItMatters: `${input.item.type.replaceAll('_', ' ')}: ${input.item.impact || input.item.summary}`,
    ...(decision ? { decisionRequired: decision } : {}),
    ifDeferred: deferConsequence(input.category, input.item.resolutionCondition),
    evidenceRefs: input.item.evidence.slice(0, 8).map((e) => ({
      kind: e.kind,
      ref: e.ref,
      ...(e.note ? { note: e.note } : {}),
    })),
  };
}

function defaultRecommendation(category: HumanAttentionCategory, response: string): string {
  switch (category) {
    case 'critical_operational_issue':
      return 'Intervene now; restore safe operation before other work.';
    case 'urgent_intervention':
      return 'Address promptly; escalate if blocked.';
    case 'approval_required':
      return 'Approve, reject, or request revision with an explicit decision.';
    case 'review_recommended':
      return response.includes('proposal') ? 'Review the proposal and decide next action.' : 'Review when convenient.';
    default:
      return 'No decision required — note for awareness.';
  }
}

function deferConsequence(category: HumanAttentionCategory, resolution: string): string {
  if (category === 'critical_operational_issue' || category === 'urgent_intervention') {
    return `Risk continues until resolved. ${resolution}`;
  }
  if (category === 'approval_required') {
    return `Work stays blocked until an explicit decision. Silence is not approval. ${resolution}`;
  }
  return `Item remains deferred. ${resolution}`;
}

/** Compact one-liner for cards — avoid raw operational logs. */
export function compactCardLine(summary: ExecutiveSummary, preferredDetail: 'compact' | 'standard' | 'detailed'): string {
  if (preferredDetail === 'detailed') {
    return [summary.whatMatters, summary.recommendation, summary.decisionRequired].filter(Boolean).join(' — ');
  }
  if (preferredDetail === 'standard') {
    return [summary.whatMatters, summary.decisionRequired ?? summary.recommendation].filter(Boolean).join(' — ');
  }
  return summary.decisionRequired ?? summary.whatMatters;
}
