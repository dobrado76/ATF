import {
  assertPublicationAllowed,
  hitlFromApprovedPromotion,
  type HitlActionAuthorisation,
} from '@mmg/domain/hitl';
import { promotionPublishSnapshot } from '@mmg/domain';
import type { PromotionRecord } from '@mmg/schemas';
import type { PromotionPublicationGate } from '../../apps/desktop/src/main/hitlService.js';

/**
 * `hitlService.assertPromotionPublish` with an in-memory store, so publishing
 * tests run the real bridge and gateway rules without an open library.
 */
export function memoryHitlGate(now: () => Date) {
  const actions = new Map<string, HitlActionAuthorisation>();
  const approve = (record: PromotionRecord) => {
    const bridged = hitlFromApprovedPromotion({
      id: `HITL_${record.id}`,
      record,
      now: now().toISOString(),
      by: { kind: 'human', id: 'test-owner', label: 'Owner' },
      targetSystem: record.channel,
    });
    if (!bridged.ok) throw new Error(bridged.message);
    actions.set(record.id, bridged.action);
    return bridged.action;
  };
  const gate: PromotionPublicationGate = (record, request) => {
    let action = actions.get(record.id);
    if (!action && record.approvalState === 'approved' && request.requester === 'human') {
      action = approve(record);
    }
    if (!action) return { ok: false, message: 'No HITL approval for this promotion. Approve the exact post first.' };
    const result = assertPublicationAllowed({
      action,
      material: promotionPublishSnapshot(record),
      now: now().toISOString(),
      ...(request.deliveryAt ? { deliveryAt: request.deliveryAt } : {}),
      requesterIsAutomated: request.requester !== 'human',
    });
    return result.ok ? { ok: true, action: result.action } : { ok: false, message: result.message };
  };
  return { gate, approve, actions };
}
