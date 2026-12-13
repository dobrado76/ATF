import { createPrivateKey, createPublicKey, generateKeyPairSync, sign as nodeSign, verify as nodeVerify } from 'node:crypto';
import { canonicalPayloadJson } from './canonical.js';
import type { InstallAuthPayload, InstallAuthRecord } from './types.js';

export function publicKeyFromSpkiB64(spkiB64: string) {
  return createPublicKey({ key: Buffer.from(spkiB64, 'base64'), format: 'der', type: 'spki' });
}

export function privateKeyFromPkcs8B64(pkcs8B64: string) {
  return createPrivateKey({ key: Buffer.from(pkcs8B64, 'base64'), format: 'der', type: 'pkcs8' });
}

export function publicKeySpkiFromPrivatePkcs8B64(privateKeyPkcs8B64: string): string {
  return createPublicKey(privateKeyFromPkcs8B64(privateKeyPkcs8B64))
    .export({ type: 'spki', format: 'der' })
    .toString('base64');
}

export function generateEd25519KeyPairB64(): { publicKeySpkiB64: string; privateKeyPkcs8B64: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    publicKeySpkiB64: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    privateKeyPkcs8B64: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  };
}

export function signPayload(payload: InstallAuthPayload, privateKeyPkcs8B64: string): InstallAuthRecord {
  const key = privateKeyFromPkcs8B64(privateKeyPkcs8B64);
  const signature = nodeSign(null, Buffer.from(canonicalPayloadJson(payload), 'utf8'), key);
  return { payload, signature: signature.toString('base64') };
}

export function verifySignature(record: InstallAuthRecord, publicKeySpkiB64: string): boolean {
  try {
    const key = publicKeyFromSpkiB64(publicKeySpkiB64);
    return nodeVerify(
      null,
      Buffer.from(canonicalPayloadJson(record.payload), 'utf8'),
      key,
      Buffer.from(record.signature, 'base64'),
    );
  } catch {
    return false;
  }
}
