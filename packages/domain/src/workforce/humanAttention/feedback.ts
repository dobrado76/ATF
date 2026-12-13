import type { AttentionFeedback, AttentionFeedbackKind, InterruptionPolicy } from './types.js';

export function recordFeedback(input: {
  id: string;
  at: string;
  kind: AttentionFeedbackKind;
  cardId?: string;
  sourceId?: string;
  note?: string;
}): AttentionFeedback {
  const learnable = input.kind !== 'ignored_urgent';
  return {
    id: input.id,
    at: input.at,
    kind: input.kind,
    learnable,
    ...(input.cardId ? { cardId: input.cardId } : {}),
    ...(input.sourceId ? { sourceId: input.sourceId } : {}),
    ...(input.note ? { note: input.note } : {}),
  };
}

/**
 * Derive presentation hints from learnable feedback only.
 * Ignoring an urgent alert must not train “unimportant”.
 */
export function derivePresentationHints(
  feedback: AttentionFeedback[],
  policy: InterruptionPolicy,
): Partial<InterruptionPolicy> {
  const learnable = feedback.filter((item) => item.learnable);
  const dismissed = learnable.filter((item) => item.kind === 'dismissed').length;
  const useful = learnable.filter((item) => item.kind === 'useful').length;
  const deferred = learnable.filter((item) => item.kind === 'deferred_repeatedly').length;
  const tooDetailed = learnable.filter((item) => item.kind === 'too_detailed').length;
  const tooSparse = learnable.filter((item) => item.kind === 'too_sparse').length;
  const wrongTiming = learnable.filter((item) => item.kind === 'wrong_timing').length;

  const next: Partial<InterruptionPolicy> = {};

  if (tooDetailed >= 3 && tooDetailed > tooSparse) next.preferredDetail = 'compact';
  if (tooSparse >= 3 && tooSparse > tooDetailed) next.preferredDetail = 'detailed';

  if (wrongTiming >= 3 && policy.digestMode === 'off') next.digestMode = 'session';
  if (deferred >= 5 && (policy.attentionBudgetPerSession ?? 12) > 6) {
    next.attentionBudgetPerSession = Math.max(6, (policy.attentionBudgetPerSession ?? 12) - 2);
  }
  if (dismissed > useful * 2 && dismissed >= 4) {
    next.maxImmediatePerHour = Math.max(3, policy.maxImmediatePerHour - 1);
  }
  // ignored_urgent intentionally omitted from learning
  return next;
}
