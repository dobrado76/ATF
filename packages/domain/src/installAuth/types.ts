/** Offline installation authorisation — Ed25519 signed, machine-bound. */

export const INSTALL_AUTH_SCHEMA = 'mcc.install-auth';
export const INSTALL_AUTH_SCHEMA_VERSION = 1;

/** Non-obvious auth filename — obscurity is not the security boundary. */
export const INSTALL_AUTH_FILENAME = 'device-capability.dat';

export type InstallAuthPurpose = 'production' | 'development' | 'test';

export type InstallAuthPayload = {
  schema: typeof INSTALL_AUTH_SCHEMA;
  schemaVersion: number;
  licenceId: string;
  issuedAt: string;
  expiresAt?: string | null;
  machineFingerprint: string;
  computerName?: string;
  purpose: InstallAuthPurpose;
  /**
   * Organisation public key (SPKI base64) that signed this licence.
   * Present when the home computer created its own key. Absent on legacy
   * licences, which still verify with the embedded production or test key.
   */
  issuerPublicKeySpkiB64?: string;
  policies?: Record<string, string | number | boolean>;
};

export type InstallAuthRecord = {
  payload: InstallAuthPayload;
  /** Base64 Ed25519 signature over canonical JSON of payload. */
  signature: string;
};

export type InstallAuthFailureCode =
  | 'MISSING'
  | 'CORRUPT'
  | 'UNSUPPORTED_SCHEMA'
  | 'BAD_SIGNATURE'
  | 'MACHINE_MISMATCH'
  | 'EXPIRED'
  | 'PURPOSE_REJECTED'
  | 'POLICY';

export type InstallAuthResult =
  | { ok: true; record: InstallAuthRecord; diagnostic: string }
  | { ok: false; code: InstallAuthFailureCode; message: string; diagnostic: string };

export type MachineIdentity = {
  fingerprint: string;
  computerName: string;
  /** Stable binding source label (no raw secrets). */
  binding: 'windows-machine-guid' | 'synthetic';
};
