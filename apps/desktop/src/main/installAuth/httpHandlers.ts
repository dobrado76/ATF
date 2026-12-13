import type { AccessDecide, AccessTier, InstallAuthPurpose } from '@mmg/domain/installAuth';
import {
  decideDeviceAccess,
  getAccessRegistryView,
  getDeviceAccessTicket,
  submitDeviceAccessRequest,
  verifyRemoteAdminProof,
} from './accessManager.js';
import { allowRate } from './rateLimit.js';

function rateOrReject(peerKey: string, kind: string) {
  if (!allowRate(`${kind}:${peerKey}`, 30, 60_000)) {
    return {
      ok: false as const,
      status: 429,
      body: { ok: false, code: 'rate_limited', error: 'Too many access requests. Try again shortly.' },
    };
  }
  return null;
}

export function installAuthHttpApi() {
  return {
    submitRequest(body: unknown, peerKey: string) {
      const limited = rateOrReject(peerKey, 'request');
      if (limited) return limited;
      const row = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      const fingerprint =
        typeof row.machineFingerprint === 'string'
          ? row.machineFingerprint
          : typeof (row.request as { machineFingerprint?: string } | undefined)?.machineFingerprint === 'string'
            ? (row.request as { machineFingerprint: string }).machineFingerprint
            : '';
      const computerName =
        typeof row.computerName === 'string'
          ? row.computerName
          : typeof (row.request as { computerName?: string } | undefined)?.computerName === 'string'
            ? (row.request as { computerName: string }).computerName
            : 'Unknown computer';
      const requestPayload =
        row.request && typeof row.request === 'object'
          ? (row.request as Record<string, unknown>)
          : row;
      const appVersion = typeof row.appVersion === 'string' ? row.appVersion : undefined;
      if (!fingerprint.trim()) {
        return { ok: false, status: 400, body: { ok: false, code: 'invalid', error: 'Device fingerprint is required.' } };
      }
      if (!allowRate(`fp:${fingerprint.trim()}`, 10, 60_000)) {
        return {
          ok: false,
          status: 429,
          body: { ok: false, code: 'rate_limited', error: 'Too many access requests for this device.' },
        };
      }
      const result = submitDeviceAccessRequest({
        fingerprint: fingerprint.trim(),
        computerName,
        appVersion,
        requestPayload,
      });
      if (!result.ok) {
        return {
          ok: false,
          status: result.code === 'blocked' ? 403 : 400,
          body: { ok: false, code: result.code, error: result.message },
        };
      }
      return {
        ok: true,
        status: 200,
        body: {
          ok: true,
          status: result.status,
          ...(result.licenceText ? { licenceText: result.licenceText } : {}),
        },
      };
    },

    ticket(fingerprint: string, peerKey: string) {
      const limited = rateOrReject(peerKey, 'ticket');
      if (limited) return limited;
      const fp = fingerprint.trim();
      if (!fp) {
        return { ok: false, status: 400, body: { ok: false, code: 'invalid', error: 'Fingerprint is required.' } };
      }
      const ticket = getDeviceAccessTicket(fp);
      return {
        ok: true,
        status: 200,
        body: {
          ok: true,
          status: ticket.status,
          ...(ticket.licenceText ? { licenceText: ticket.licenceText } : {}),
          ...(ticket.computerName ? { computerName: ticket.computerName } : {}),
          ...(ticket.note ? { note: ticket.note } : {}),
        },
      };
    },

    registry(headers: { fingerprint?: string; licenceSignature?: string }) {
      const actor = verifyRemoteAdminProof(headers.fingerprint ?? '', headers.licenceSignature ?? '');
      if (!actor) {
        return {
          ok: false,
          status: 403,
          body: { ok: false, code: 'forbidden', error: 'Access Manager is only available to admin devices.' },
        };
      }
      const view = getAccessRegistryView(actor);
      return { ok: true, status: 200, body: { ok: true, registry: view } };
    },

    decide(body: unknown, headers: { fingerprint?: string; licenceSignature?: string }) {
      const actor = verifyRemoteAdminProof(headers.fingerprint ?? '', headers.licenceSignature ?? '');
      if (!actor) {
        return {
          ok: false,
          status: 403,
          body: { ok: false, code: 'forbidden', error: 'Access Manager is only available to admin devices.' },
        };
      }
      const row = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      const fingerprint = typeof row.fingerprint === 'string' ? row.fingerprint : '';
      const decision = row.decision as AccessDecide;
      const tier = row.tier as AccessTier | undefined;
      const note = typeof row.note === 'string' ? row.note : undefined;
      const purpose = row.purpose as InstallAuthPurpose | undefined;
      const breakGlassLastAdmin = row.breakGlassLastAdmin === true;
      if (!fingerprint || !decision) {
        return { ok: false, status: 400, body: { ok: false, code: 'invalid', error: 'Fingerprint and decision are required.' } };
      }
      const result = decideDeviceAccess({
        actor,
        fingerprint,
        decision,
        tier,
        note,
        purpose,
        breakGlassLastAdmin,
      });
      if (!result.ok) {
        return {
          ok: false,
          status: result.code === 'forbidden' ? 403 : 400,
          body: { ok: false, code: result.code, error: result.message },
        };
      }
      return { ok: true, status: 200, body: { ok: true, registry: result.view } };
    },
  };
}
