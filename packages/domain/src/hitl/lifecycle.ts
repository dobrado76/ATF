import { bindingsMatch, bindPayload } from './binding.js';
import {
  PUBLIC_COMMUNICATION_ACTIONS,
  type HitlActionAuthorisation,
  type HitlActor,
  type HitlState,
} from './types.js';

export type HitlTransition =
  | 'submit'
  | 'approve'
  | 'reject'
  | 'request_revision'
  | 'defer'
  | 'schedule'
  | 'start_execute'
  | 'complete'
  | 'fail'
  | 'cancel'
  | 'expire'
  | 'reopen';

const TRANSITIONS: Readonly<Partial<Record<HitlTransition, Readonly<Partial<Record<HitlState, HitlState>>>>>> = {
  submit: {
    draft: 'pending_approval',
    ready_for_review: 'pending_approval',
    revision_requested: 'pending_approval',
    rejected: 'pending_approval',
    deferred: 'pending_approval',
  },
  approve: {
    pending_approval: 'approved',
  },
  reject: {
    pending_approval: 'rejected',
  },
  request_revision: {
    pending_approval: 'revision_requested',
    approved: 'revision_requested',
  },
  defer: {
    pending_approval: 'deferred',
  },
  schedule: {
    approved: 'scheduled',
  },
  start_execute: {
    approved: 'executing',
    scheduled: 'executing',
  },
  complete: {
    executing: 'completed',
  },
  fail: {
    executing: 'failed',
  },
  cancel: {
    draft: 'cancelled',
    ready_for_review: 'cancelled',
    pending_approval: 'cancelled',
    approved: 'cancelled',
    scheduled: 'cancelled',
    deferred: 'cancelled',
    revision_requested: 'cancelled',
  },
  expire: {
    approved: 'expired',
    scheduled: 'expired',
    pending_approval: 'expired',
  },
  reopen: {
    rejected: 'draft',
    cancelled: 'draft',
    expired: 'draft',
    completed: 'draft',
    failed: 'draft',
    revision_requested: 'draft',
  },
};

export function transitionHitl(
  action: HitlActionAuthorisation,
  transition: HitlTransition,
  input: {
    now: string;
    by: HitlActor;
    reason?: string;
    material?: unknown;
  },
): { ok: true; action: HitlActionAuthorisation } | { ok: false; message: string } {
  if (input.by.kind !== 'human' && (transition === 'approve' || transition === 'reject')) {
    return { ok: false, message: 'Only an authenticated human may approve or reject outbound actions.' };
  }

  const to = TRANSITIONS[transition]?.[action.state];
  if (!to) {
    return { ok: false, message: `Cannot ${transition} while state is ${action.state}.` };
  }

  if (transition === 'approve' && input.material !== undefined) {
    const current = bindPayload(input.material);
    if (!bindingsMatch(current, action.binding)) {
      return { ok: false, message: 'Payload changed since this review item was prepared. Submit a new version.' };
    }
  }

  const next: HitlActionAuthorisation = {
    ...action,
    state: to,
    updatedAt: input.now,
    audit: [
      ...action.audit,
      {
        at: input.now,
        by: input.by,
        kind: transition,
        detail: input.reason,
        digest: action.binding.digest,
      },
    ],
  };

  if (transition === 'approve') {
    next.approvedAt = input.now;
    next.approvedBy = input.by;
  }
  if (transition === 'reject') {
    next.rejectedAt = input.now;
    next.rejectedBy = input.by;
    next.rejectionReason = input.reason;
  }
  if (transition === 'request_revision' || transition === 'reopen') {
    next.approvedAt = undefined;
    next.approvedBy = undefined;
  }

  return { ok: true, action: next };
}

/** Material edit after approval → revision required (new binding). */
export function invalidateOnMaterialChange(
  action: HitlActionAuthorisation,
  material: unknown,
  now: string,
  by: HitlActor,
): HitlActionAuthorisation {
  const nextBinding = bindPayload(material);
  if (bindingsMatch(nextBinding, action.binding)) return action;
  if (!['approved', 'scheduled', 'pending_approval'].includes(action.state)) {
    return { ...action, binding: nextBinding, updatedAt: now };
  }
  return {
    ...action,
    binding: nextBinding,
    state: 'revision_requested',
    approvedAt: undefined,
    approvedBy: undefined,
    updatedAt: now,
    audit: [
      ...action.audit,
      {
        at: now,
        by,
        kind: 'material_change',
        detail: 'Material fields changed; prior approval invalidated.',
        digest: nextBinding.digest,
      },
    ],
  };
}

export function createHitlDraft(input: {
  id: string;
  now: string;
  by: HitlActor;
  actionType: HitlActionAuthorisation['actionType'];
  targetSystem: string;
  material: unknown;
  preview: HitlActionAuthorisation['preview'];
  connectorMode?: HitlActionAuthorisation['connectorMode'];
  risk?: HitlActionAuthorisation['risk'];
  subjectEntityId?: string;
  subjectEntityType?: string;
  campaignId?: string;
  workSpecId?: string;
  requestingEmployeeId?: string;
  targetAccount?: string;
  destination?: string;
  requestedWindow?: HitlActionAuthorisation['requestedWindow'];
}): HitlActionAuthorisation {
  const binding = bindPayload(input.material);
  const risk =
    input.risk ??
    (PUBLIC_COMMUNICATION_ACTIONS.has(input.actionType) ? 'high' : 'medium');
  return {
    id: input.id,
    schema: 'mcc.hitl-action-authorisation',
    schemaVersion: 1,
    actionType: input.actionType,
    targetSystem: input.targetSystem,
    connectorMode: input.connectorMode ?? 'api',
    risk,
    state: 'draft',
    binding,
    preview: input.preview,
    ...(input.subjectEntityId ? { subjectEntityId: input.subjectEntityId } : {}),
    ...(input.subjectEntityType ? { subjectEntityType: input.subjectEntityType } : {}),
    ...(input.campaignId ? { campaignId: input.campaignId } : {}),
    ...(input.workSpecId ? { workSpecId: input.workSpecId } : {}),
    ...(input.requestingEmployeeId ? { requestingEmployeeId: input.requestingEmployeeId } : {}),
    ...(input.targetAccount ? { targetAccount: input.targetAccount } : {}),
    ...(input.destination ? { destination: input.destination } : {}),
    ...(input.requestedWindow ? { requestedWindow: input.requestedWindow } : {}),
    createdAt: input.now,
    updatedAt: input.now,
    audit: [{ at: input.now, by: input.by, kind: 'created', digest: binding.digest }],
  };
}
