import { describe, expect, it } from 'vitest';
import { signPayload, verifySignature, generateEd25519KeyPairB64 } from './crypto.js';
import { INSTALL_AUTH_SCHEMA, INSTALL_AUTH_SCHEMA_VERSION } from './types.js';
import { makeTestLicence, testMachineFingerprint } from './fixtures.js';
import { PRODUCTION_PUBLIC_KEY_SPKI_B64, TEST_PRIVATE_KEY_PKCS8_B64, TEST_PUBLIC_KEY_SPKI_B64 } from './keys.js';
import { decodeAuthFile, encodeAuthFile, verifyInstallAuth } from './verify.js';

describe('install auth', () => {
  it('accepts a valid test licence for matching machine', () => {
    const fp = testMachineFingerprint();
    const record = makeTestLicence({ fingerprint: fp });
    const result = verifyInstallAuth({
      record,
      machineFingerprint: fp,
      packagedProduction: false,
    });
    expect(result.ok).toBe(true);
  });

  it('rejects missing/corrupt/bad signature/modified payload/wrong machine/expired', () => {
    const fp = testMachineFingerprint();
    expect(verifyInstallAuth({ record: null, machineFingerprint: fp, packagedProduction: false }).ok).toBe(false);

    const good = makeTestLicence({ fingerprint: fp });
    const badSig = { ...good, signature: Buffer.from('nope').toString('base64') };
    expect(verifyInstallAuth({ record: badSig, machineFingerprint: fp, packagedProduction: false }).code).toBe('BAD_SIGNATURE');

    const tampered = {
      ...good,
      payload: { ...good.payload, licenceId: 'tampered' },
    };
    expect(verifyInstallAuth({ record: tampered, machineFingerprint: fp, packagedProduction: false }).code).toBe('BAD_SIGNATURE');

    expect(verifyInstallAuth({
      record: good,
      machineFingerprint: testMachineFingerprint('other'),
      packagedProduction: false,
    }).code).toBe('MACHINE_MISMATCH');

    const expired = makeTestLicence({ fingerprint: fp, expiresAt: '2020-01-01T00:00:00.000Z' });
    expect(verifyInstallAuth({
      record: expired,
      machineFingerprint: fp,
      packagedProduction: false,
      now: '2026-11-14T00:00:00.000Z',
    }).code).toBe('EXPIRED');
  });

  it('rejects test/development purpose in packaged production', () => {
    const fp = testMachineFingerprint();
    const testLic = makeTestLicence({ fingerprint: fp, purpose: 'test' });
    expect(verifyInstallAuth({
      record: testLic,
      machineFingerprint: fp,
      packagedProduction: true,
    }).code).toBe('PURPOSE_REJECTED');
  });

  it('round-trips encode/decode and rejects foreign keys', () => {
    const fp = testMachineFingerprint();
    const record = makeTestLicence({ fingerprint: fp });
    const decoded = decodeAuthFile(encodeAuthFile(record));
    expect(verifyInstallAuth({ record: decoded, machineFingerprint: fp, packagedProduction: false }).ok).toBe(true);

    const foreign = generateEd25519KeyPairB64();
    const forged = signPayload(record.payload, foreign.privateKeyPkcs8B64);
    expect(verifySignature(forged, TEST_PUBLIC_KEY_SPKI_B64)).toBe(false);
    expect(verifySignature(record, PRODUCTION_PUBLIC_KEY_SPKI_B64)).toBe(false);
    expect(verifySignature(record, TEST_PUBLIC_KEY_SPKI_B64)).toBe(true);
    void TEST_PRIVATE_KEY_PKCS8_B64;
  });

  it('accepts a production licence signed by an organisation key named in the payload', () => {
    const fp = testMachineFingerprint();
    const org = generateEd25519KeyPairB64();
    const record = signPayload(
      {
        schema: INSTALL_AUTH_SCHEMA,
        schemaVersion: INSTALL_AUTH_SCHEMA_VERSION,
        licenceId: 'lic-org',
        issuedAt: '2026-11-15T00:00:00.000Z',
        expiresAt: null,
        machineFingerprint: fp,
        purpose: 'production',
        issuerPublicKeySpkiB64: org.publicKeySpkiB64,
      },
      org.privateKeyPkcs8B64,
    );
    expect(verifyInstallAuth({ record, machineFingerprint: fp, packagedProduction: true }).ok).toBe(true);
    const swapped = {
      ...record,
      payload: { ...record.payload, issuerPublicKeySpkiB64: TEST_PUBLIC_KEY_SPKI_B64 },
    };
    expect(verifyInstallAuth({ record: swapped, machineFingerprint: fp, packagedProduction: true }).code).toBe(
      'BAD_SIGNATURE',
    );
  });
});
