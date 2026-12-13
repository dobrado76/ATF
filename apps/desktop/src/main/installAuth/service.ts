import {
  INSTALL_AUTH_SCHEMA,
  INSTALL_AUTH_SCHEMA_VERSION,
  decodeAuthFile,
  encodeAuthFile,
  signPayload,
  verifyInstallAuth,
  type InstallAuthPayload,
  type InstallAuthPurpose,
  type InstallAuthRecord,
  type InstallAuthResult,
} from '@mmg/domain/installAuth';
import { isProductionBuild } from '../runtimeEnv.js';
import { collectMachineIdentity } from './machineId.js';
import { readInstallAuthFile, writeInstallAuthFile } from './store.js';

export type InstallAuthState = {
  authorised: boolean;
  packagedProduction: boolean;
  diagnostic: string;
  message: string;
  code?: string;
  computerName?: string;
  binding?: string;
  /** Hex fingerprint for in-app device requests (no secrets). */
  fingerprint: string;
};

export type InstallAuthRequestDto = {
  schema: 'mcc.install-auth-request';
  schemaVersion: 1;
  createdAt: string;
  machineFingerprint: string;
  computerName: string;
  binding: string;
};

let cached: InstallAuthState | null = null;

export function clearInstallAuthCache(): void {
  cached = null;
}

function withIdentity(
  base: Omit<InstallAuthState, 'fingerprint' | 'computerName' | 'binding'>,
): InstallAuthState {
  const identity = collectMachineIdentity(process.env.MMG_INSTALL_AUTH_SYNTHETIC);
  return {
    ...base,
    computerName: identity.computerName,
    binding: identity.binding,
    fingerprint: identity.fingerprint,
  };
}

export function evaluateInstallAuth(userDataDir?: string): InstallAuthState {
  const packagedProduction = isProductionBuild();
  const identity = collectMachineIdentity(process.env.MMG_INSTALL_AUTH_SYNTHETIC);
  const raw = readInstallAuthFile(userDataDir);
  if (raw == null) {
    return withIdentity({
      authorised: false,
      packagedProduction,
      diagnostic: 'AUTH-MISSING',
      message:
        'No remote-home licence on this computer yet. Local libraries work without one. Request access only when you need to pair with a home MCC.',
      code: 'MISSING',
    });
  }
  const result: InstallAuthResult = verifyInstallAuth({
    record: raw,
    machineFingerprint: identity.fingerprint,
    packagedProduction,
  });
  if (!result.ok) {
    return withIdentity({
      authorised: false,
      packagedProduction,
      diagnostic: result.diagnostic,
      message: `${result.message} Local libraries still work. Fix or re-request access only for remote home libraries.`,
      code: result.code,
    });
  }
  return withIdentity({
    authorised: true,
    packagedProduction,
    diagnostic: result.diagnostic,
    message: 'Authorised.',
  });
}

export function getInstallAuthState(force = false): InstallAuthState {
  if (!cached || force) cached = evaluateInstallAuth();
  return cached;
}

export function assertInstallAuthorised(): void {
  const state = getInstallAuthState();
  if (!state.authorised) {
    const err = new Error(state.message);
    (err as Error & { diagnostic?: string }).diagnostic = state.diagnostic;
    throw err;
  }
}

export function isInstallAuthorised(): boolean {
  return getInstallAuthState().authorised;
}

/** Build a device request for the owner to sign — never includes secrets. */
export function buildInstallAuthRequest(): InstallAuthRequestDto {
  const identity = collectMachineIdentity(process.env.MMG_INSTALL_AUTH_SYNTHETIC);
  return {
    schema: 'mcc.install-auth-request',
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    machineFingerprint: identity.fingerprint,
    computerName: identity.computerName,
    binding: identity.binding,
  };
}

export function installLicenceText(
  text: string,
): { ok: true; state: InstallAuthState } | { ok: false; error: string } {
  let record: InstallAuthRecord;
  try {
    const decoded = decodeAuthFile(text) as InstallAuthRecord;
    if (!decoded?.payload || typeof decoded.signature !== 'string') {
      return { ok: false, error: 'That does not look like a signed device licence.' };
    }
    record = decoded;
  } catch {
    return { ok: false, error: 'Could not read that licence text.' };
  }
  const identity = collectMachineIdentity(process.env.MMG_INSTALL_AUTH_SYNTHETIC);
  const check = verifyInstallAuth({
    record,
    machineFingerprint: identity.fingerprint,
    packagedProduction: isProductionBuild(),
  });
  if (!check.ok) {
    return { ok: false, error: `${check.message} (${check.diagnostic})` };
  }
  writeInstallAuthFile(record);
  clearInstallAuthCache();
  return { ok: true, state: getInstallAuthState(true) };
}

/**
 * Owner-only: sign another device's request with a private key chosen for this action.
 * The key is not stored in MCC settings.
 */
export function signInstallAuthRequest(input: {
  requestJson: string;
  privateKeyPkcs8B64: string;
  purpose?: InstallAuthPurpose;
}): { ok: true; licenceText: string } | { ok: false; error: string } {
  let request: {
    machineFingerprint?: string;
    computerName?: string;
  };
  try {
    request = JSON.parse(input.requestJson) as typeof request;
  } catch {
    return { ok: false, error: 'Request is not valid JSON.' };
  }
  if (typeof request.machineFingerprint !== 'string' || !request.machineFingerprint.trim()) {
    return { ok: false, error: 'Request is missing machineFingerprint.' };
  }
  const purpose = input.purpose ?? (isProductionBuild() ? 'production' : 'development');
  if (purpose === 'test') {
    return { ok: false, error: 'Test licences are for automated tests only.' };
  }
  const payload: InstallAuthPayload = {
    schema: INSTALL_AUTH_SCHEMA,
    schemaVersion: INSTALL_AUTH_SCHEMA_VERSION,
    licenceId: `lic-${Date.now().toString(36)}`,
    issuedAt: new Date().toISOString(),
    expiresAt: null,
    machineFingerprint: request.machineFingerprint.trim(),
    ...(typeof request.computerName === 'string' && request.computerName.trim()
      ? { computerName: request.computerName.trim() }
      : {}),
    purpose,
  };
  try {
    const record = signPayload(payload, input.privateKeyPkcs8B64.trim());
    return { ok: true, licenceText: encodeAuthFile(record) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Could not sign with that key.',
    };
  }
}

/** Exit code for supervisor: authorisation failure ≠ crash. */
export const INSTALL_AUTH_EXIT_CODE = 42;
