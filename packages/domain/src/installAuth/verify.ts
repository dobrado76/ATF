import { INSTALL_AUTH_SCHEMA, INSTALL_AUTH_SCHEMA_VERSION, type InstallAuthRecord, type InstallAuthResult, type InstallAuthPurpose } from './types.js';
import { PRODUCTION_PUBLIC_KEY_SPKI_B64, TEST_PUBLIC_KEY_SPKI_B64 } from './keys.js';
import { verifySignature } from './crypto.js';

export type VerifyInstallAuthOptions = {
  record: unknown;
  machineFingerprint: string;
  /** Packaged production build — rejects development/test purposes. */
  packagedProduction: boolean;
  now?: string;
};

export function parseInstallAuthRecord(raw: unknown): InstallAuthRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as { payload?: unknown; signature?: unknown };
  if (!row.payload || typeof row.payload !== 'object' || typeof row.signature !== 'string') return null;
  const payload = row.payload as InstallAuthRecord['payload'];
  if (payload.schema !== INSTALL_AUTH_SCHEMA) return null;
  if (typeof payload.licenceId !== 'string' || typeof payload.machineFingerprint !== 'string') return null;
  if (payload.purpose !== 'production' && payload.purpose !== 'development' && payload.purpose !== 'test') return null;
  return { payload, signature: row.signature };
}

export function verifyInstallAuth(options: VerifyInstallAuthOptions): InstallAuthResult {
  const diagnosticBase = 'AUTH';
  const parsed = parseInstallAuthRecord(options.record);
  if (!parsed) {
    return {
      ok: false,
      code: 'CORRUPT',
      message: 'This installation is not authorised for this device.',
      diagnostic: `${diagnosticBase}-CORRUPT`,
    };
  }
  if (parsed.payload.schemaVersion !== INSTALL_AUTH_SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'UNSUPPORTED_SCHEMA',
      message: 'This installation is not authorised for this device.',
      diagnostic: `${diagnosticBase}-SCHEMA`,
    };
  }

  const purpose = parsed.payload.purpose as InstallAuthPurpose;
  if (options.packagedProduction && purpose !== 'production') {
    return {
      ok: false,
      code: 'PURPOSE_REJECTED',
      message: 'This installation is not authorised for this device.',
      diagnostic: `${diagnosticBase}-PURPOSE`,
    };
  }

  const issuer =
    typeof parsed.payload.issuerPublicKeySpkiB64 === 'string'
      ? parsed.payload.issuerPublicKeySpkiB64.trim()
      : '';
  const publicKey = issuer
    ? issuer
    : purpose === 'test'
      ? TEST_PUBLIC_KEY_SPKI_B64
      : PRODUCTION_PUBLIC_KEY_SPKI_B64;
  if (!verifySignature(parsed, publicKey)) {
    return {
      ok: false,
      code: 'BAD_SIGNATURE',
      message: 'This installation is not authorised for this device.',
      diagnostic: `${diagnosticBase}-SIG`,
    };
  }

  if (parsed.payload.machineFingerprint !== options.machineFingerprint) {
    return {
      ok: false,
      code: 'MACHINE_MISMATCH',
      message: 'This installation is not authorised for this device.',
      diagnostic: `${diagnosticBase}-MACHINE`,
    };
  }

  const now = options.now ?? new Date().toISOString();
  if (parsed.payload.expiresAt && parsed.payload.expiresAt < now) {
    return {
      ok: false,
      code: 'EXPIRED',
      message: 'This installation is not authorised for this device.',
      diagnostic: `${diagnosticBase}-EXPIRED`,
    };
  }

  return {
    ok: true,
    record: parsed,
    diagnostic: `${diagnosticBase}-OK`,
  };
}

export function encodeAuthFile(record: InstallAuthRecord): string {
  return `${JSON.stringify(record)}\n`;
}

export function decodeAuthFile(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
