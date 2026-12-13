import type { OpportunityContext, OpportunityNovelty, StrategicOpportunity } from './types.js';

export function assessOpportunityNovelty(input: {
  fingerprint: string;
  context: OpportunityContext;
  materialNewEvidence?: boolean;
}): OpportunityNovelty {
  if (input.context.openFingerprints.includes(input.fingerprint)
    || input.context.priorOpportunityFingerprints.includes(input.fingerprint)) {
    return {
      duplicateOfFingerprint: input.fingerprint,
      priorRejected: false,
      priorDeferred: false,
      materialNewEvidence: false,
      recommendation: 'reject_duplicate',
      rationale: 'Equivalent opportunity already open or recently proposed — avoid repetition.',
    };
  }

  const rejected = input.context.rejectedFingerprints.find((item) => item.fingerprint === input.fingerprint);
  if (rejected) {
    if (input.materialNewEvidence) {
      return {
        duplicateOfFingerprint: input.fingerprint,
        priorRejected: true,
        priorDeferred: false,
        materialNewEvidence: true,
        recommendation: 'reconsider_with_evidence',
        rationale: `Previously rejected${rejected.reason ? ` (${rejected.reason})` : ''}; material new evidence may justify reconsideration.`,
      };
    }
    return {
      duplicateOfFingerprint: input.fingerprint,
      priorRejected: true,
      priorDeferred: false,
      materialNewEvidence: false,
      recommendation: 'reject_duplicate',
      rationale: 'Previously rejected without material new evidence or circumstances.',
    };
  }

  if (input.context.deferredFingerprints.includes(input.fingerprint)) {
    return {
      duplicateOfFingerprint: input.fingerprint,
      priorRejected: false,
      priorDeferred: true,
      materialNewEvidence: Boolean(input.materialNewEvidence),
      recommendation: input.materialNewEvidence ? 'reconsider_with_evidence' : 'defer',
      rationale: input.materialNewEvidence
        ? 'Deferred opportunity with new evidence — eligible for revisit.'
        : 'Still deferred; wait for conditions or new evidence.',
    };
  }

  return {
    priorRejected: false,
    priorDeferred: false,
    materialNewEvidence: Boolean(input.materialNewEvidence),
    recommendation: 'proceed',
    rationale: 'No duplicate or blocking prior rejection found.',
  };
}

export function collectFingerprintsFromOpportunities(items: readonly StrategicOpportunity[]): {
  open: string[];
  rejected: Array<{ fingerprint: string; reason?: string }>;
  deferred: string[];
  all: string[];
} {
  const openStages = new Set(['discovered', 'candidate', 'investigation', 'evaluation', 'proposal', 'approved']);
  return {
    open: items.filter((item) => openStages.has(item.stage)).map((item) => item.fingerprint),
    rejected: items
      .filter((item) => item.stage === 'rejected')
      .map((item) => ({ fingerprint: item.fingerprint, ...(item.rejectionReason ? { reason: item.rejectionReason } : {}) })),
    deferred: items.filter((item) => item.stage === 'deferred').map((item) => item.fingerprint),
    all: items.map((item) => item.fingerprint),
  };
}
