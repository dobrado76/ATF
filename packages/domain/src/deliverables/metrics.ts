import type { DeliverableMetrics, OrganisationalDeliverable } from './types.js';

export function computeDeliverableMetrics(
  rows: OrganisationalDeliverable[],
): DeliverableMetrics {
  let accepted = 0;
  let awaitingReview = 0;
  let awaitingAcceptance = 0;
  let inProduction = 0;
  let rejected = 0;
  let verifiedWithoutAcceptance = 0;
  let completedWithoutVerifiedOutput = 0;

  for (const d of rows) {
    if (d.acceptanceStatus === 'accepted') accepted += 1;
    if (d.acceptanceStatus === 'rejected' || d.lifecycle === 'rejected') rejected += 1;
    if (
      d.lifecycle === 'ready_for_review' ||
      d.lifecycle === 'changes_requested' ||
      d.verificationStatus === 'partial'
    ) {
      awaitingReview += 1;
    }
    if (
      d.acceptanceStatus === 'pending' ||
      (d.lifecycle === 'verified' && d.acceptanceStatus !== 'accepted')
    ) {
      awaitingAcceptance += 1;
    }
    if (d.lifecycle === 'in_production' || d.lifecycle === 'planned' || d.lifecycle === 'proposed') {
      inProduction += 1;
    }
    if (
      d.verificationStatus === 'verified' &&
      d.acceptanceStatus !== 'accepted' &&
      d.acceptanceStatus !== 'partially_accepted'
    ) {
      verifiedWithoutAcceptance += 1;
    }
    // Credibility: produced/ready signals without verified criteria
    const claimed =
      d.components.some((c) => c.kind === 'work_artefact') &&
      (d.lifecycle === 'ready_for_review' || d.lifecycle === 'in_production');
    if (claimed && (d.verificationStatus === 'unverified' || d.verificationStatus === 'failed')) {
      completedWithoutVerifiedOutput += 1;
    }
  }

  return {
    accepted,
    awaitingReview,
    awaitingAcceptance,
    inProduction,
    rejected,
    verifiedWithoutAcceptance,
    completedWithoutVerifiedOutput,
    measured: true,
  };
}
