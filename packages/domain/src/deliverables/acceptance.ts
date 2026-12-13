import { rollupVerification } from './lifecycle.js';
import type {
  DeliverableAcceptanceRecord,
  OrganisationalDeliverable,
} from './types.js';

export type AcceptDeliverableInput = {
  deliverable: OrganisationalDeliverable;
  actorId: string;
  reason: string;
  now?: string;
  /** When true, allow partial acceptance if some criteria remain unmet. */
  allowPartial?: boolean;
  evidenceRefs?: string[];
};

export type AcceptDeliverableResult =
  | { ok: true; deliverable: OrganisationalDeliverable }
  | { ok: false; code: 'no_evidence' | 'criteria_unmet' | 'already_terminal'; message: string };

/**
 * Human/policy acceptance. Refuses to accept solely because artefacts were produced.
 */
export function acceptDeliverable(input: AcceptDeliverableInput): AcceptDeliverableResult {
  const d = input.deliverable;
  if (d.lifecycle === 'archived' || d.lifecycle === 'superseded') {
    return { ok: false, code: 'already_terminal', message: 'Deliverable is archived or superseded.' };
  }
  if (d.acceptanceStatus === 'accepted') {
    return { ok: false, code: 'already_terminal', message: 'Already accepted.' };
  }

  const verification = rollupVerification(d.criteria);
  const unmet = d.criteria.filter((c) => c.status === 'unmet' || c.status === 'unverified');

  if (verification === 'unverified' && d.criteria.length > 0 && !input.allowPartial) {
    return {
      ok: false,
      code: 'no_evidence',
      message:
        'Cannot accept: criteria are still unverified. Task completion alone is not acceptance.',
    };
  }

  if (verification === 'failed' && !input.allowPartial) {
    return {
      ok: false,
      code: 'criteria_unmet',
      message: 'Cannot fully accept: verification failed. Reject or allow partial acceptance.',
    };
  }

  const now = input.now ?? new Date().toISOString();
  const partial =
    Boolean(input.allowPartial) &&
    (verification === 'partial' || verification === 'failed' || unmet.length > 0);

  const record: DeliverableAcceptanceRecord = {
    status: partial ? 'partially_accepted' : 'accepted',
    at: now,
    actorId: input.actorId,
    reason: input.reason,
    ...(input.evidenceRefs?.length ? { evidenceRefs: input.evidenceRefs } : {}),
    ...(unmet.length ? { unmetCriterionIds: unmet.map((c) => c.id) } : {}),
  };

  const next: OrganisationalDeliverable = {
    ...d,
    acceptanceStatus: record.status,
    lifecycle: partial ? 'ready_for_review' : 'accepted',
    verificationStatus: verification,
    acceptanceHistory: [...d.acceptanceHistory, record],
    updatedAt: now,
    ...(partial ? {} : { completedAt: now }),
    outcomeSummary: input.reason,
  };

  return { ok: true, deliverable: next };
}

export function rejectDeliverable(input: {
  deliverable: OrganisationalDeliverable;
  actorId: string;
  reason: string;
  now?: string;
  unmetCriterionIds?: string[];
}): OrganisationalDeliverable {
  const now = input.now ?? new Date().toISOString();
  const record: DeliverableAcceptanceRecord = {
    status: 'rejected',
    at: now,
    actorId: input.actorId,
    reason: input.reason,
    ...(input.unmetCriterionIds?.length
      ? { unmetCriterionIds: input.unmetCriterionIds }
      : {}),
  };
  return {
    ...input.deliverable,
    acceptanceStatus: 'rejected',
    lifecycle: 'rejected',
    acceptanceHistory: [...input.deliverable.acceptanceHistory, record],
    updatedAt: now,
    outcomeSummary: input.reason,
  };
}

/**
 * Open a new version after rejection/changes — does not erase prior accepted history.
 */
export function reviseDeliverable(input: {
  deliverable: OrganisationalDeliverable;
  actorId: string;
  reason: string;
  now?: string;
}): OrganisationalDeliverable {
  const now = input.now ?? new Date().toISOString();
  const version = input.deliverable.currentVersion + 1;
  return {
    ...input.deliverable,
    currentVersion: version,
    lifecycle: 'in_production',
    acceptanceStatus: 'not_requested',
    verificationStatus: 'unverified',
    versions: [
      ...input.deliverable.versions,
      {
        version,
        at: now,
        actorId: input.actorId,
        reason: input.reason,
        previousVersion: input.deliverable.currentVersion,
        componentRefs: input.deliverable.components,
        verificationStatus: 'unverified',
        acceptanceStatus: 'not_requested',
      },
    ],
    updatedAt: now,
  };
}
