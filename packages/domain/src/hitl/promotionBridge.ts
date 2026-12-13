import { promotionPublishSnapshot, type PromotionPublishSnapshot } from '../marketing/promotionWorkflow.js';
import type { PromotionRecord } from '@mmg/schemas';
import { createHitlDraft, transitionHitl } from './lifecycle.js';
import type { HitlActionAuthorisation, HitlActor } from './types.js';

/** Material fields that bind promotion approval to HITL. */
export function promotionHitlMaterial(record: PromotionRecord): PromotionPublishSnapshot {
  return promotionPublishSnapshot(record);
}

/**
 * When a human approves a promotion, create (or refresh) a HITL authorisation
 * bound to the exact publish snapshot. Campaign approval alone is never enough.
 */
export function hitlFromApprovedPromotion(input: {
  id: string;
  record: PromotionRecord;
  now: string;
  by: HitlActor;
  targetSystem?: string;
}): { ok: true; action: HitlActionAuthorisation } | { ok: false; message: string } {
  if (input.by.kind !== 'human') {
    return { ok: false, message: 'Promotion publish approval requires a human principal.' };
  }
  if ((input.record.approvalState ?? 'draft') !== 'approved') {
    return { ok: false, message: 'Promotion is not approved.' };
  }
  const material = promotionHitlMaterial(input.record);
  const draft = createHitlDraft({
    id: input.id,
    now: input.now,
    by: input.by,
    actionType: material.scheduledAt ? 'scheduled_publication' : 'public_post',
    targetSystem: input.targetSystem ?? (material.channel || 'marketing'),
    material,
    preview: {
      title: input.record.title || 'Promotion',
      body: material.body.slice(0, 2000),
      reason: 'Promotion editorial approval',
    },
    subjectEntityId: input.record.id,
    subjectEntityType: 'promotion',
    campaignId: typeof input.record.campaignId === 'string' ? input.record.campaignId : undefined,
    destination: material.destinationKey || material.channel,
    requestedWindow: material.scheduledAt
      ? { notBefore: material.scheduledAt, notAfter: material.scheduledAt }
      : undefined,
  });
  const submitted = transitionHitl(draft, 'submit', { now: input.now, by: input.by });
  if (!submitted.ok) return submitted;
  return transitionHitl(submitted.action, 'approve', { now: input.now, by: input.by, material });
}
