import type {
  DeliverableAcceptanceStatus,
  DeliverableLifecycle,
  DeliverableVerificationStatus,
} from './types.js';

const LIFECYCLE_ORDER: DeliverableLifecycle[] = [
  'proposed',
  'planned',
  'in_production',
  'ready_for_review',
  'changes_requested',
  'verified',
  'accepted',
  'rejected',
  'superseded',
  'archived',
];

export function lifecycleRank(status: DeliverableLifecycle): number {
  return LIFECYCLE_ORDER.indexOf(status);
}

/**
 * Derive verification from criterion snapshots — never from “task done”.
 */
export function rollupVerification(
  criteria: Array<{ status: 'unverified' | 'met' | 'unmet' | 'inconclusive' }>,
): DeliverableVerificationStatus {
  if (!criteria.length) return 'unverified';
  const unmet = criteria.some((c) => c.status === 'unmet');
  const inconclusive = criteria.some((c) => c.status === 'inconclusive');
  const unverified = criteria.some((c) => c.status === 'unverified');
  const met = criteria.filter((c) => c.status === 'met').length;
  if (unmet && met === 0) return 'failed';
  if (unmet || inconclusive || unverified) {
    if (met > 0) return 'partial';
    if (unmet) return 'failed';
    if (inconclusive) return 'inconclusive';
    return 'unverified';
  }
  return 'verified';
}

/**
 * Suggest lifecycle from production signals WITHOUT setting acceptance.
 * Produced artefacts / step done → at most ready_for_review.
 */
export function suggestLifecycleFromWork(input: {
  hasProducedArtefact: boolean;
  verification: DeliverableVerificationStatus;
  acceptance: DeliverableAcceptanceStatus;
  current: DeliverableLifecycle;
}): DeliverableLifecycle {
  if (input.acceptance === 'accepted') return 'accepted';
  if (input.acceptance === 'rejected') return 'rejected';
  if (input.acceptance === 'partially_accepted') {
    return input.current === 'changes_requested' ? 'changes_requested' : 'ready_for_review';
  }
  if (input.verification === 'verified') return 'verified';
  if (input.verification === 'failed') return 'changes_requested';
  if (input.verification === 'partial') return 'ready_for_review';
  if (input.hasProducedArtefact) return 'ready_for_review';
  if (input.current === 'proposed' || input.current === 'planned') return 'in_production';
  return input.current === 'archived' || input.current === 'superseded'
    ? input.current
    : 'in_production';
}

export function assertNotAutoAccepted(fromTaskCompletion: boolean, acceptance: DeliverableAcceptanceStatus): void {
  if (fromTaskCompletion && (acceptance === 'accepted' || acceptance === 'partially_accepted')) {
    throw new Error(
      'Task completion must not set Deliverable acceptance. Activity ≠ result ≠ accomplishment.',
    );
  }
}
