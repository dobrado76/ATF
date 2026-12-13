import { timingSafeEqual } from 'node:crypto';
import {
  INSTALL_AUTH_SCHEMA,
  INSTALL_AUTH_SCHEMA_VERSION,
  decideAccess,
  encodeAuthFile,
  signPayload,
  submitAccessRequest,
  ticketForFingerprint,
  toAccessRegistryView,
  type AccessActor,
  type AccessDecide,
  type AccessRegistryView,
  type AccessTier,
  type InstallAuthPayload,
  type InstallAuthPurpose,
  type InstallAuthRecord,
  type InstallAuthRegistry,
} from '@mmg/domain/installAuth';
import { collectMachineIdentity } from './machineId.js';
import {
  clearOwnerPrivateKey,
  generateOwnerSigningKey,
  importOwnerPrivateKey,
  ownerSigningKeyReady,
  ownerSigningKeyStatus,
  readOwnerPrivateKeyPkcs8B64,
  readOwnerPublicKeySpkiB64,
} from './ownerKeyStore.js';
import { loadInstallAuthRegistry, saveInstallAuthRegistry } from './registryStore.js';
import { readInstallAuthFile } from './store.js';
import { installLicenceText } from './service.js';

let hostInstanceId = 'local-host';

export function configureAccessManagerHostId(id: string): void {
  hostInstanceId = id || 'local-host';
}

function load(): InstallAuthRegistry {
  return loadInstallAuthRegistry(hostInstanceId);
}

function save(registry: InstallAuthRegistry): void {
  saveInstallAuthRegistry(registry);
}

function hostActor(): AccessActor {
  const identity = collectMachineIdentity(process.env.MMG_INSTALL_AUTH_SYNTHETIC);
  return {
    fingerprint: identity.fingerprint,
    label: identity.computerName || 'Host',
    isHost: true,
  };
}

export function getAccessRegistryView(actor?: AccessActor): AccessRegistryView {
  const registry = load();
  return toAccessRegistryView(registry, {
    signingReady: ownerSigningKeyReady(),
    actor: actor ?? hostActor(),
  });
}

export function getOwnerKeyStatus() {
  return ownerSigningKeyStatus();
}

export function importAccessSigningKey(privateKeyPkcs8B64: string) {
  return importOwnerPrivateKey(privateKeyPkcs8B64);
}

export function generateAccessSigningKey() {
  return generateOwnerSigningKey();
}

export function clearAccessSigningKey(): void {
  clearOwnerPrivateKey();
}

export function submitDeviceAccessRequest(input: {
  fingerprint: string;
  computerName: string;
  appVersion?: string;
  requestPayload: Record<string, unknown>;
}):
  | { ok: true; status: 'pending' | 'ready'; licenceText?: string }
  | { ok: false; code: string; message: string } {
  const result = submitAccessRequest(load(), {
    fingerprint: input.fingerprint,
    computerName: input.computerName,
    appVersion: input.appVersion,
    requestPayload: input.requestPayload,
  });
  save(result.registry);
  if (!result.ok) return { ok: false, code: result.code, message: result.message };
  if (result.status === 'ready' && result.licenceRecord) {
    return { ok: true, status: 'ready', licenceText: encodeAuthFile(result.licenceRecord) };
  }
  return { ok: true, status: 'pending' };
}

export function getDeviceAccessTicket(fingerprint: string): {
  status: string;
  licenceText?: string;
  computerName?: string;
  note?: string;
} {
  const ticket = ticketForFingerprint(load(), fingerprint.trim());
  if (ticket.status === 'ready' && ticket.licenceRecord) {
    return {
      status: 'ready',
      licenceText: encodeAuthFile(ticket.licenceRecord),
      computerName: ticket.computerName,
    };
  }
  return {
    status: ticket.status,
    ...(ticket.computerName ? { computerName: ticket.computerName } : {}),
    ...(ticket.note ? { note: ticket.note } : {}),
  };
}

function signLicenceForRequest(
  fingerprint: string,
  computerName: string,
  purpose: InstallAuthPurpose,
): { ok: true; record: InstallAuthRecord } | { ok: false; error: string } {
  const key = readOwnerPrivateKeyPkcs8B64();
  const issuerPublicKeySpkiB64 = readOwnerPublicKeySpkiB64();
  if (!key || !issuerPublicKeySpkiB64) {
    return { ok: false, error: 'Create a signing key on this computer before granting access.' };
  }
  const payload: InstallAuthPayload = {
    schema: INSTALL_AUTH_SCHEMA,
    schemaVersion: INSTALL_AUTH_SCHEMA_VERSION,
    licenceId: `lic-${Date.now().toString(36)}`,
    issuedAt: new Date().toISOString(),
    expiresAt: null,
    machineFingerprint: fingerprint,
    computerName,
    purpose,
    issuerPublicKeySpkiB64,
  };
  try {
    return { ok: true, record: signPayload(payload, key) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Could not sign the licence.',
    };
  }
}

export function decideDeviceAccess(input: {
  actor?: AccessActor;
  fingerprint: string;
  decision: AccessDecide;
  tier?: AccessTier;
  note?: string;
  purpose?: InstallAuthPurpose;
  breakGlassLastAdmin?: boolean;
}): { ok: true; view: AccessRegistryView } | { ok: false; code: string; message: string } {
  const actor = input.actor ?? hostActor();
  let registry = load();
  let licenceRecord: InstallAuthRecord | undefined;

  if (input.decision === 'grant') {
    const pending = registry.pending.find((p) => p.fingerprint === input.fingerprint);
    const computerName = pending?.computerName || 'Unknown computer';
    const explicitDev = pending?.requestPayload?.packagedProduction === false;
    const purpose = input.purpose ?? (explicitDev ? 'development' : 'production');
    const signed = signLicenceForRequest(input.fingerprint, computerName, purpose);
    if (!signed.ok) {
      return { ok: false, code: 'signing_unavailable', message: signed.error };
    }
    licenceRecord = signed.record;
  }

  const result = decideAccess(registry, {
    actor,
    fingerprint: input.fingerprint,
    decision: input.decision,
    tier: input.tier,
    note: input.note,
    purpose: input.purpose,
    licenceRecord,
    breakGlassLastAdmin: input.breakGlassLastAdmin,
  });
  save(result.registry);
  if (!result.ok) {
    return { ok: false, code: result.code, message: result.message };
  }
  return {
    ok: true,
    view: toAccessRegistryView(result.registry, {
      signingReady: ownerSigningKeyReady(),
      actor,
    }),
  };
}

/** Verify remote admin: fingerprint is granted admin and licence signature matches stored grant. */
export function verifyRemoteAdminProof(fingerprint: string, licenceSignature: string): AccessActor | null {
  const fp = fingerprint.trim();
  const sig = licenceSignature.trim();
  if (!fp || !sig) return null;
  const grant = load().granted.find((g) => g.fingerprint === fp && g.tier === 'admin');
  if (!grant) return null;
  const expected = Buffer.from(grant.licenceRecord.signature);
  const provided = Buffer.from(sig);
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return null;
  return { fingerprint: fp, label: grant.computerName || 'Admin' };
}

/** Signature from this device's installed licence — used as admin proof to the host. */
export function localInstalledLicenceSignature(): string | null {
  const raw = readInstallAuthFile();
  if (!raw || typeof raw !== 'object') return null;
  const signature = (raw as { signature?: unknown }).signature;
  return typeof signature === 'string' && signature ? signature : null;
}

export function installTicketLicence(licenceText: string) {
  return installLicenceText(licenceText);
}
