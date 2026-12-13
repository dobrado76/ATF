/**
 * Host-owned device Access Manager registry — pure reducers, no I/O.
 * Pending requests, grants, blocks, and an append-only audit trail.
 */

import type { InstallAuthPurpose, InstallAuthRecord } from './types.js';

export const INSTALL_AUTH_REGISTRY_SCHEMA = 'mcc.install-auth-registry';
export const INSTALL_AUTH_REGISTRY_VERSION = 1;
export const INSTALL_AUTH_PENDING_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const INSTALL_AUTH_AUDIT_MAX = 200;

export type AccessTier = 'operator' | 'admin';

export type AccessDecide =
  | 'grant'
  | 'block'
  | 'unblock'
  | 'revoke'
  | 'change_tier';

export type AccessTicketStatus = 'pending' | 'ready' | 'blocked' | 'revoked' | 'unknown';

export type PendingAccessRequest = {
  id: string;
  fingerprint: string;
  computerName: string;
  appVersion?: string;
  requestedAt: string;
  /** Raw device request object (mcc.install-auth-request). */
  requestPayload: Record<string, unknown>;
  expiresAt: string;
};

export type GrantedAccess = {
  fingerprint: string;
  computerName: string;
  tier: AccessTier;
  purpose: InstallAuthPurpose;
  licenceRecord: InstallAuthRecord;
  grantedAt: string;
  grantedByFingerprint: string;
  grantedByLabel: string;
};

export type BlockedAccess = {
  fingerprint: string;
  computerName: string;
  note?: string;
  blockedAt: string;
  blockedByFingerprint: string;
};

export type AccessAuditEntry = {
  at: string;
  actorFingerprint: string;
  actorLabel: string;
  action: AccessDecide | 'request' | 'expired' | 'redeliver';
  targetFingerprint: string;
  detail?: string;
};

export type InstallAuthRegistry = {
  schema: typeof INSTALL_AUTH_REGISTRY_SCHEMA;
  schemaVersion: typeof INSTALL_AUTH_REGISTRY_VERSION;
  hostInstanceId: string;
  pending: PendingAccessRequest[];
  granted: GrantedAccess[];
  blocked: BlockedAccess[];
  audit: AccessAuditEntry[];
};

export type AccessActor = {
  fingerprint: string;
  label: string;
  /** Local host UI / process — full manage rights when signing key is present. */
  isHost?: boolean;
};

export type SubmitRequestInput = {
  fingerprint: string;
  computerName: string;
  appVersion?: string;
  requestPayload: Record<string, unknown>;
  nowMs?: number;
  idFactory?: () => string;
};

export type SubmitRequestResult =
  | { ok: true; registry: InstallAuthRegistry; status: 'pending' | 'ready'; licenceRecord?: InstallAuthRecord }
  | { ok: false; code: 'blocked' | 'invalid'; message: string; registry: InstallAuthRegistry };

export type DecideInput = {
  actor: AccessActor;
  fingerprint: string;
  decision: AccessDecide;
  tier?: AccessTier;
  note?: string;
  purpose?: InstallAuthPurpose;
  /** Required for grant — signed licence produced by the host. */
  licenceRecord?: InstallAuthRecord;
  nowMs?: number;
  /** Break-glass: allow demoting/revoking the last admin. */
  breakGlassLastAdmin?: boolean;
};

export type DecideResult =
  | { ok: true; registry: InstallAuthRegistry }
  | {
      ok: false;
      code:
        | 'forbidden'
        | 'not_found'
        | 'signing_required'
        | 'last_admin'
        | 'invalid'
        | 'already_blocked'
        | 'not_blocked';
      message: string;
      registry: InstallAuthRegistry;
    };

export function emptyInstallAuthRegistry(hostInstanceId: string): InstallAuthRegistry {
  return {
    schema: INSTALL_AUTH_REGISTRY_SCHEMA,
    schemaVersion: INSTALL_AUTH_REGISTRY_VERSION,
    hostInstanceId,
    pending: [],
    granted: [],
    blocked: [],
    audit: [],
  };
}

export function parseInstallAuthRegistry(raw: unknown, hostInstanceId: string): InstallAuthRegistry {
  if (!raw || typeof raw !== 'object') return emptyInstallAuthRegistry(hostInstanceId);
  const row = raw as Partial<InstallAuthRegistry>;
  return {
    schema: INSTALL_AUTH_REGISTRY_SCHEMA,
    schemaVersion: INSTALL_AUTH_REGISTRY_VERSION,
    hostInstanceId: typeof row.hostInstanceId === 'string' && row.hostInstanceId ? row.hostInstanceId : hostInstanceId,
    pending: Array.isArray(row.pending) ? (row.pending as PendingAccessRequest[]) : [],
    granted: Array.isArray(row.granted) ? (row.granted as GrantedAccess[]) : [],
    blocked: Array.isArray(row.blocked) ? (row.blocked as BlockedAccess[]) : [],
    audit: Array.isArray(row.audit) ? (row.audit as AccessAuditEntry[]) : [],
  };
}

function pushAudit(registry: InstallAuthRegistry, entry: AccessAuditEntry): InstallAuthRegistry {
  const audit = [entry, ...registry.audit].slice(0, INSTALL_AUTH_AUDIT_MAX);
  return { ...registry, audit };
}

function newId(): string {
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Drop expired pending rows; emits audit `expired`. */
export function expirePendingRequests(registry: InstallAuthRegistry, nowMs = Date.now()): InstallAuthRegistry {
  const nowIso = new Date(nowMs).toISOString();
  const kept: PendingAccessRequest[] = [];
  let next = registry;
  for (const row of registry.pending) {
    if (Date.parse(row.expiresAt) > nowMs) {
      kept.push(row);
      continue;
    }
    next = pushAudit(next, {
      at: nowIso,
      actorFingerprint: 'system',
      actorLabel: 'System',
      action: 'expired',
      targetFingerprint: row.fingerprint,
      detail: row.computerName,
    });
  }
  return { ...next, pending: kept };
}

export function ticketForFingerprint(
  registry: InstallAuthRegistry,
  fingerprint: string,
  nowMs = Date.now(),
): { status: AccessTicketStatus; licenceRecord?: InstallAuthRecord; computerName?: string; note?: string } {
  const live = expirePendingRequests(registry, nowMs);
  const blocked = live.blocked.find((b) => b.fingerprint === fingerprint);
  if (blocked) return { status: 'blocked', computerName: blocked.computerName, note: blocked.note };
  const granted = live.granted.find((g) => g.fingerprint === fingerprint);
  if (granted) return { status: 'ready', licenceRecord: granted.licenceRecord, computerName: granted.computerName };
  const pending = live.pending.find((p) => p.fingerprint === fingerprint);
  if (pending) return { status: 'pending', computerName: pending.computerName };
  return { status: 'unknown' };
}

export function isAccessAdmin(registry: InstallAuthRegistry, actor: AccessActor): boolean {
  if (actor.isHost) return true;
  return registry.granted.some((g) => g.fingerprint === actor.fingerprint && g.tier === 'admin');
}

function adminCount(registry: InstallAuthRegistry): number {
  return registry.granted.filter((g) => g.tier === 'admin').length;
}

export function submitAccessRequest(
  registry: InstallAuthRegistry,
  input: SubmitRequestInput,
): SubmitRequestResult {
  const fingerprint = input.fingerprint.trim();
  const computerName = input.computerName.trim() || 'Unknown computer';
  if (!fingerprint) {
    return { ok: false, code: 'invalid', message: 'Device fingerprint is required.', registry };
  }
  const nowMs = input.nowMs ?? Date.now();
  let live = expirePendingRequests(registry, nowMs);
  const nowIso = new Date(nowMs).toISOString();

  if (live.blocked.some((b) => b.fingerprint === fingerprint)) {
    return {
      ok: false,
      code: 'blocked',
      message: 'This device is blocked. An admin must remove the block before you can request again.',
      registry: live,
    };
  }

  const existingGrant = live.granted.find((g) => g.fingerprint === fingerprint);
  if (existingGrant) {
    live = pushAudit(live, {
      at: nowIso,
      actorFingerprint: fingerprint,
      actorLabel: computerName,
      action: 'redeliver',
      targetFingerprint: fingerprint,
    });
    return { ok: true, registry: live, status: 'ready', licenceRecord: existingGrant.licenceRecord };
  }

  const expiresAt = new Date(nowMs + INSTALL_AUTH_PENDING_TTL_MS).toISOString();
  const without = live.pending.filter((p) => p.fingerprint !== fingerprint);
  const row: PendingAccessRequest = {
    id: input.idFactory?.() ?? newId(),
    fingerprint,
    computerName,
    ...(input.appVersion ? { appVersion: input.appVersion } : {}),
    requestedAt: nowIso,
    requestPayload: input.requestPayload,
    expiresAt,
  };
  live = {
    ...live,
    pending: [row, ...without],
  };
  live = pushAudit(live, {
    at: nowIso,
    actorFingerprint: fingerprint,
    actorLabel: computerName,
    action: 'request',
    targetFingerprint: fingerprint,
  });
  return { ok: true, registry: live, status: 'pending' };
}

export function decideAccess(registry: InstallAuthRegistry, input: DecideInput): DecideResult {
  const fingerprint = input.fingerprint.trim();
  if (!fingerprint) {
    return { ok: false, code: 'invalid', message: 'Fingerprint is required.', registry };
  }
  if (!isAccessAdmin(registry, input.actor)) {
    return { ok: false, code: 'forbidden', message: 'Only an Access Manager admin can do that.', registry };
  }

  const nowMs = input.nowMs ?? Date.now();
  let live = expirePendingRequests(registry, nowMs);
  const nowIso = new Date(nowMs).toISOString();
  const actor = input.actor;

  if (input.decision === 'grant') {
    if (!input.licenceRecord?.payload || typeof input.licenceRecord.signature !== 'string') {
      return {
        ok: false,
        code: 'signing_required',
        message: 'A signed licence is required to grant access.',
        registry: live,
      };
    }
    if (input.licenceRecord.payload.machineFingerprint !== fingerprint) {
      return { ok: false, code: 'invalid', message: 'Licence fingerprint does not match the device.', registry: live };
    }
    const pending = live.pending.find((p) => p.fingerprint === fingerprint);
    const computerName =
      pending?.computerName ||
      live.granted.find((g) => g.fingerprint === fingerprint)?.computerName ||
      input.licenceRecord.payload.computerName ||
      'Unknown computer';
    const tier = input.tier ?? 'operator';
    const purpose = input.purpose ?? input.licenceRecord.payload.purpose;
    const grant: GrantedAccess = {
      fingerprint,
      computerName,
      tier,
      purpose,
      licenceRecord: input.licenceRecord,
      grantedAt: nowIso,
      grantedByFingerprint: actor.fingerprint,
      grantedByLabel: actor.label,
    };
    live = {
      ...live,
      pending: live.pending.filter((p) => p.fingerprint !== fingerprint),
      blocked: live.blocked.filter((b) => b.fingerprint !== fingerprint),
      granted: [grant, ...live.granted.filter((g) => g.fingerprint !== fingerprint)],
    };
    live = pushAudit(live, {
      at: nowIso,
      actorFingerprint: actor.fingerprint,
      actorLabel: actor.label,
      action: 'grant',
      targetFingerprint: fingerprint,
      detail: `${tier}/${purpose}`,
    });
    return { ok: true, registry: live };
  }

  if (input.decision === 'block') {
    const pending = live.pending.find((p) => p.fingerprint === fingerprint);
    const granted = live.granted.find((g) => g.fingerprint === fingerprint);
    if (!pending && !granted && !live.blocked.some((b) => b.fingerprint === fingerprint)) {
      // Allow blocking an unknown fingerprint (pre-emptive) using fingerprint only.
    }
    if (granted?.tier === 'admin' && adminCount(live) <= 1 && !input.breakGlassLastAdmin) {
      return {
        ok: false,
        code: 'last_admin',
        message: 'That is the last admin. Confirm break-glass to block them.',
        registry: live,
      };
    }
    const computerName =
      pending?.computerName || granted?.computerName || live.blocked.find((b) => b.fingerprint === fingerprint)?.computerName || 'Unknown computer';
    const block: BlockedAccess = {
      fingerprint,
      computerName,
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      blockedAt: nowIso,
      blockedByFingerprint: actor.fingerprint,
    };
    live = {
      ...live,
      pending: live.pending.filter((p) => p.fingerprint !== fingerprint),
      granted: live.granted.filter((g) => g.fingerprint !== fingerprint),
      blocked: [block, ...live.blocked.filter((b) => b.fingerprint !== fingerprint)],
    };
    live = pushAudit(live, {
      at: nowIso,
      actorFingerprint: actor.fingerprint,
      actorLabel: actor.label,
      action: 'block',
      targetFingerprint: fingerprint,
      detail: input.note?.trim(),
    });
    return { ok: true, registry: live };
  }

  if (input.decision === 'unblock') {
    if (!live.blocked.some((b) => b.fingerprint === fingerprint)) {
      return { ok: false, code: 'not_blocked', message: 'That device is not blocked.', registry: live };
    }
    live = { ...live, blocked: live.blocked.filter((b) => b.fingerprint !== fingerprint) };
    live = pushAudit(live, {
      at: nowIso,
      actorFingerprint: actor.fingerprint,
      actorLabel: actor.label,
      action: 'unblock',
      targetFingerprint: fingerprint,
    });
    return { ok: true, registry: live };
  }

  if (input.decision === 'revoke') {
    const granted = live.granted.find((g) => g.fingerprint === fingerprint);
    if (!granted) {
      return { ok: false, code: 'not_found', message: 'That device has no grant.', registry: live };
    }
    if (granted.tier === 'admin' && adminCount(live) <= 1 && !input.breakGlassLastAdmin) {
      return {
        ok: false,
        code: 'last_admin',
        message: 'That is the last admin. Confirm break-glass to revoke them.',
        registry: live,
      };
    }
    live = { ...live, granted: live.granted.filter((g) => g.fingerprint !== fingerprint) };
    live = pushAudit(live, {
      at: nowIso,
      actorFingerprint: actor.fingerprint,
      actorLabel: actor.label,
      action: 'revoke',
      targetFingerprint: fingerprint,
    });
    return { ok: true, registry: live };
  }

  if (input.decision === 'change_tier') {
    const granted = live.granted.find((g) => g.fingerprint === fingerprint);
    if (!granted) {
      return { ok: false, code: 'not_found', message: 'That device has no grant.', registry: live };
    }
    const tier = input.tier;
    if (tier !== 'operator' && tier !== 'admin') {
      return { ok: false, code: 'invalid', message: 'Choose operator or admin.', registry: live };
    }
    if (granted.tier === 'admin' && tier === 'operator' && adminCount(live) <= 1 && !input.breakGlassLastAdmin) {
      return {
        ok: false,
        code: 'last_admin',
        message: 'That is the last admin. Confirm break-glass to demote them.',
        registry: live,
      };
    }
    live = {
      ...live,
      granted: live.granted.map((g) => (g.fingerprint === fingerprint ? { ...g, tier } : g)),
    };
    live = pushAudit(live, {
      at: nowIso,
      actorFingerprint: actor.fingerprint,
      actorLabel: actor.label,
      action: 'change_tier',
      targetFingerprint: fingerprint,
      detail: tier,
    });
    return { ok: true, registry: live };
  }

  return { ok: false, code: 'invalid', message: 'Unknown decision.', registry };
}

/** Public view for Access Manager UI / HTTP (licence blobs omitted from lists). */
export type AccessRegistryView = {
  signingReady: boolean;
  canManage: boolean;
  pending: Array<{
    id: string;
    fingerprint: string;
    computerName: string;
    appVersion?: string;
    requestedAt: string;
    expiresAt: string;
  }>;
  granted: Array<{
    fingerprint: string;
    computerName: string;
    tier: AccessTier;
    purpose: InstallAuthPurpose;
    grantedAt: string;
    grantedByLabel: string;
  }>;
  blocked: Array<{
    fingerprint: string;
    computerName: string;
    note?: string;
    blockedAt: string;
  }>;
  audit: AccessAuditEntry[];
};

export function toAccessRegistryView(
  registry: InstallAuthRegistry,
  options: { signingReady: boolean; actor: AccessActor },
): AccessRegistryView {
  const live = expirePendingRequests(registry);
  return {
    signingReady: options.signingReady,
    canManage: isAccessAdmin(live, options.actor),
    pending: live.pending.map((p) => ({
      id: p.id,
      fingerprint: p.fingerprint,
      computerName: p.computerName,
      ...(p.appVersion ? { appVersion: p.appVersion } : {}),
      requestedAt: p.requestedAt,
      expiresAt: p.expiresAt,
    })),
    granted: live.granted.map((g) => ({
      fingerprint: g.fingerprint,
      computerName: g.computerName,
      tier: g.tier,
      purpose: g.purpose,
      grantedAt: g.grantedAt,
      grantedByLabel: g.grantedByLabel,
    })),
    blocked: live.blocked.map((b) => ({
      fingerprint: b.fingerprint,
      computerName: b.computerName,
      ...(b.note ? { note: b.note } : {}),
      blockedAt: b.blockedAt,
    })),
    audit: live.audit,
  };
}
