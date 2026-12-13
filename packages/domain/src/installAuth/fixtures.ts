import { signPayload } from './crypto.js';
import { fingerprintFromBindingMaterial } from './fingerprint.js';
import { TEST_PRIVATE_KEY_PKCS8_B64 } from './keys.js';
import { INSTALL_AUTH_SCHEMA, INSTALL_AUTH_SCHEMA_VERSION, type InstallAuthPayload, type InstallAuthRecord } from './types.js';

export function testMachineFingerprint(seed = 'test-machine-a'): string {
  return fingerprintFromBindingMaterial(seed);
}

export function makeTestLicence(input?: {
  fingerprint?: string;
  purpose?: InstallAuthPayload['purpose'];
  expiresAt?: string | null;
  privateKeyPkcs8B64?: string;
  mutate?: (payload: InstallAuthPayload) => InstallAuthPayload;
}): InstallAuthRecord {
  const payload: InstallAuthPayload = {
    schema: INSTALL_AUTH_SCHEMA,
    schemaVersion: INSTALL_AUTH_SCHEMA_VERSION,
    licenceId: 'test-licence-1',
    issuedAt: '2026-11-14T00:00:00.000Z',
    expiresAt: input?.expiresAt ?? null,
    machineFingerprint: input?.fingerprint ?? testMachineFingerprint(),
    computerName: 'TEST-PC',
    purpose: input?.purpose ?? 'test',
  };
  const next = input?.mutate ? input.mutate(payload) : payload;
  return signPayload(next, input?.privateKeyPkcs8B64 ?? TEST_PRIVATE_KEY_PKCS8_B64);
}
