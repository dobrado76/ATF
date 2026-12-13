import { randomUUID } from 'node:crypto';
import {
  assertPublicationAllowed,
  createHitlDraft,
  findHitlBySubject,
  hitlFromApprovedPromotion,
  pendingApprovalActions,
  readHitlStore,
  transitionHitl,
  upsertHitlAction,
  writeHitlStore,
  type HitlActionAuthorisation,
  type HitlActor,
  type HitlStore,
  type HitlTransition,
} from '@mmg/domain/hitl';
import { promotionPublishSnapshot } from '@mmg/domain';
import type { PromotionRecord } from '@mmg/schemas';
import { libraryService } from './libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

const OWNER: HitlActor = { kind: 'human', id: 'local-owner', label: 'Owner' };

function newHitlId(): string {
  return `HITL_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function rootOrFail(): Result<{ root: string }> {
  const root = libraryService.getRoot();
  if (!root) return { ok: false, message: 'Open a library first.' };
  return { ok: true, root };
}

function save(root: string, store: HitlStore): void {
  writeHitlStore(root, store);
}

export const hitlService = {
  listPending(): Result<{ actions: HitlActionAuthorisation[]; message: string }> {
    const opened = rootOrFail();
    if (!opened.ok) return opened;
    const store = readHitlStore(opened.root);
    const actions = pendingApprovalActions(store);
    return { ok: true, actions, message: `${actions.length} pending approval(s).` };
  },

  list(): Result<{ store: HitlStore }> {
    const opened = rootOrFail();
    if (!opened.ok) return opened;
    return { ok: true, store: readHitlStore(opened.root) };
  },

  submitOutbound(input: {
    actionType: HitlActionAuthorisation['actionType'];
    targetSystem: string;
    material: unknown;
    preview: HitlActionAuthorisation['preview'];
    subjectEntityId?: string;
    subjectEntityType?: string;
    campaignId?: string;
    requestingEmployeeId?: string;
    destination?: string;
    connectorMode?: HitlActionAuthorisation['connectorMode'];
  }): Result<{ action: HitlActionAuthorisation; message: string }> {
    const opened = rootOrFail();
    if (!opened.ok) return opened;
    const now = new Date().toISOString();
    let store = readHitlStore(opened.root, now);
    const by: HitlActor = input.requestingEmployeeId
      ? { kind: 'employee', id: input.requestingEmployeeId }
      : OWNER;
    const draft = createHitlDraft({
      id: newHitlId(),
      now,
      by,
      actionType: input.actionType,
      targetSystem: input.targetSystem,
      material: input.material,
      preview: input.preview,
      subjectEntityId: input.subjectEntityId,
      subjectEntityType: input.subjectEntityType,
      campaignId: input.campaignId,
      requestingEmployeeId: input.requestingEmployeeId,
      destination: input.destination,
      ...(input.connectorMode ? { connectorMode: input.connectorMode } : {}),
    });
    const submitted = transitionHitl(draft, 'submit', { now, by });
    if (!submitted.ok) return submitted;
    store = upsertHitlAction(store, submitted.action, now);
    save(opened.root, store);
    return { ok: true, action: submitted.action, message: 'Submitted for human approval.' };
  },

  decide(input: {
    id: string;
    transition: Extract<HitlTransition, 'approve' | 'reject' | 'request_revision' | 'defer' | 'cancel'>;
    reason?: string;
    material?: unknown;
  }): Result<{ action: HitlActionAuthorisation; message: string }> {
    const opened = rootOrFail();
    if (!opened.ok) return opened;
    const now = new Date().toISOString();
    let store = readHitlStore(opened.root, now);
    const current = store.actions.find((row) => row.id === input.id);
    if (!current) return { ok: false, message: `Unknown action ${input.id}` };
    const next = transitionHitl(current, input.transition, {
      now,
      by: OWNER,
      reason: input.reason,
      material: input.material,
    });
    if (!next.ok) return next;
    store = upsertHitlAction(store, next.action, now);
    save(opened.root, store);
    return {
      ok: true,
      action: next.action,
      message:
        input.transition === 'approve'
          ? 'Approved. Exact payload may publish through the gateway.'
          : `Marked ${input.transition.replace(/_/g, ' ')}.`,
    };
  },

  /** Bridge promotion approval → HITL authorisation bound to publish snapshot. */
  syncPromotionApproval(record: PromotionRecord): Result<{ action: HitlActionAuthorisation }> {
    const opened = rootOrFail();
    if (!opened.ok) return opened;
    const now = new Date().toISOString();
    let store = readHitlStore(opened.root, now);
    const existing = findHitlBySubject(store, record.id, ['approved', 'scheduled', 'pending_approval']);
    const bridged = hitlFromApprovedPromotion({
      id: existing?.id ?? newHitlId(),
      record,
      now,
      by: OWNER,
      targetSystem: record.channel,
    });
    if (!bridged.ok) return bridged;
    store = upsertHitlAction(store, bridged.action, now);
    save(opened.root, store);
    return { ok: true, action: bridged.action };
  },

  /**
   * Only an explicit human request may backfill a missing HITL row from an
   * approved Promotion (approvals recorded before HITL existed). Background
   * and integration requests need an existing HITL authorisation, so an
   * `approvalState` edited outside MCC never authorises an automated send.
   */
  assertPromotionPublish(record: PromotionRecord, request: PromotionPublishRequest): Result<{ action: HitlActionAuthorisation }> {
    const opened = rootOrFail();
    if (!opened.ok) return opened;
    const store = readHitlStore(opened.root);
    let action = findHitlBySubject(store, record.id, ['approved', 'scheduled']);
    if (!action && record.approvalState === 'approved' && request.requester === 'human') {
      const synced = this.syncPromotionApproval(record);
      if (!synced.ok) return synced;
      action = synced.action;
    }
    if (!action) {
      return { ok: false, message: 'No HITL approval for this promotion. Approve the exact post first.' };
    }
    const gate = assertPublicationAllowed({
      action,
      material: promotionPublishSnapshot(record),
      now: new Date().toISOString(),
      ...(request.deliveryAt ? { deliveryAt: request.deliveryAt } : {}),
      requesterIsAutomated: request.requester !== 'human',
    });
    if (!gate.ok) return { ok: false, message: gate.message };
    return { ok: true, action: gate.action };
  },
};

export type PromotionPublishRequest = {
  requester: 'human' | 'automation' | 'integration';
  deliveryAt?: string;
};

export type PromotionPublicationGate = (
  record: PromotionRecord,
  request: PromotionPublishRequest,
) => Result<{ action: HitlActionAuthorisation }>;
