import { bindingsMatch, bindPayload } from './binding.js';
import { PUBLIC_COMMUNICATION_ACTIONS, type HitlActionAuthorisation, type HitlActionType } from './types.js';

export type PublicationGatewayInput = {
  action: HitlActionAuthorisation;
  /** Current material about to be sent — must match approved binding. */
  material: unknown;
  now: string;
  /**
   * When the content becomes public. Provider-native scheduling hands the post
   * over before the approved time, so the window is checked against delivery,
   * not submission. Defaults to `now`.
   */
  deliveryAt?: string;
  /** When true, agent/system may not publish without approved HITL. */
  requesterIsAutomated: boolean;
};

/**
 * A scheduled send may run late (local executor cadence, app asleep). Beyond
 * this, the approved moment has passed and a human must approve again.
 */
export const PUBLICATION_LATE_GRACE_MS = 2 * 60 * 60 * 1000;

export type PublicationGatewayResult =
  | { ok: true; action: HitlActionAuthorisation }
  | { ok: false; code: string; message: string };

/**
 * Central publication gate. Campaign preparation approval is not enough —
 * each outbound action needs its own approved, matching authorisation.
 */
export function assertPublicationAllowed(input: PublicationGatewayInput): PublicationGatewayResult {
  const { action, material, now, requesterIsAutomated } = input;

  if (PUBLIC_COMMUNICATION_ACTIONS.has(action.actionType) || requesterIsAutomated) {
    if (action.state !== 'approved' && action.state !== 'scheduled') {
      return {
        ok: false,
        code: 'not_approved',
        message: `Outbound action ${action.id} is ${action.state}; human approval of this exact payload is required.`,
      };
    }
  }

  if (!action.approvedBy || action.approvedBy.kind !== 'human') {
    return {
      ok: false,
      code: 'invalid_approver',
      message: 'Approval must come from an authenticated human principal.',
    };
  }

  const current = bindPayload(material);
  if (!bindingsMatch(current, action.binding)) {
    return {
      ok: false,
      code: 'binding_mismatch',
      message: 'Content, destination, or schedule changed after approval. Re-approval required.',
    };
  }

  const delivery = Date.parse(input.deliveryAt ?? now);
  const notBefore = action.requestedWindow?.notBefore;
  const notAfter = action.requestedWindow?.notAfter;
  if (notBefore && delivery < Date.parse(notBefore)) {
    return { ok: false, code: 'too_early', message: 'Authorised window has not started.' };
  }
  if (notAfter && delivery > Date.parse(notAfter) + PUBLICATION_LATE_GRACE_MS) {
    return { ok: false, code: 'expired_window', message: 'Authorised publication window has ended. Approve the post again.' };
  }
  if (Date.parse(now) > delivery + PUBLICATION_LATE_GRACE_MS) {
    return { ok: false, code: 'expired_window', message: 'The approved publication time has passed. Approve the post again.' };
  }

  if (action.connectorMode === 'unsupported') {
    return { ok: false, code: 'unsupported', message: 'This connector cannot publish from MCC.' };
  }
  if (action.connectorMode === 'draft_only' || action.connectorMode === 'manual_assisted') {
    return {
      ok: false,
      code: 'manual_required',
      message: 'MCC prepared a draft only. Complete publication yourself on the external platform.',
    };
  }

  return { ok: true, action };
}

export function requiresHitl(actionType: HitlActionType): boolean {
  return PUBLIC_COMMUNICATION_ACTIONS.has(actionType);
}
