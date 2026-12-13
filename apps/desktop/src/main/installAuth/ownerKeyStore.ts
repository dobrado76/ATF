import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import {
  generateEd25519KeyPairB64,
  privateKeyFromPkcs8B64,
  publicKeySpkiFromPrivatePkcs8B64,
} from '@mmg/domain/installAuth';

const OWNER_KEY_FILENAME = 'install-auth-owner-key.dat';

type StoredOwnerKey = {
  schema: 'mcc.install-auth-owner-key';
  schemaVersion: 1;
  /** safeStorage ciphertext (base64), or absent when encryption unavailable. */
  privateKeyEnc?: string;
  importedAt: string;
};

function keyPath(userDataDir = app.getPath('userData')): string {
  return path.join(userDataDir, OWNER_KEY_FILENAME);
}

function readStored(userDataDir?: string): StoredOwnerKey | null {
  const file = keyPath(userDataDir);
  if (!fs.existsSync(file)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as StoredOwnerKey;
    if (raw?.schema !== 'mcc.install-auth-owner-key') return null;
    return raw;
  } catch {
    return null;
  }
}

export function ownerSigningKeyReady(userDataDir?: string): boolean {
  return !!readOwnerPrivateKeyPkcs8B64(userDataDir);
}

export function ownerSigningKeyStatus(userDataDir?: string): {
  ready: boolean;
  importedAt?: string;
  encryptionAvailable: boolean;
} {
  const encryptionAvailable = safeStorage.isEncryptionAvailable();
  const stored = readStored(userDataDir);
  const ready = !!readOwnerPrivateKeyPkcs8B64(userDataDir);
  return {
    ready,
    encryptionAvailable,
    ...(stored?.importedAt ? { importedAt: stored.importedAt } : {}),
  };
}

export function readOwnerPublicKeySpkiB64(userDataDir?: string): string | null {
  const priv = readOwnerPrivateKeyPkcs8B64(userDataDir);
  if (!priv) return null;
  try {
    return publicKeySpkiFromPrivatePkcs8B64(priv);
  } catch {
    return null;
  }
}

export function readOwnerPrivateKeyPkcs8B64(userDataDir?: string): string | null {
  const stored = readStored(userDataDir);
  if (!stored?.privateKeyEnc) return null;
  try {
    if (!safeStorage.isEncryptionAvailable()) return null;
    const plain = safeStorage.decryptString(Buffer.from(stored.privateKeyEnc, 'base64')).trim();
    if (!plain) return null;
    privateKeyFromPkcs8B64(plain); // validate
    return plain;
  } catch {
    return null;
  }
}

/** Create this organisation's signing key on this computer. The private key is never returned. */
export function generateOwnerSigningKey(
  userDataDir?: string,
): { ok: true } | { ok: false; error: string } {
  if (ownerSigningKeyReady(userDataDir)) {
    return {
      ok: false,
      error: 'A signing key is already on this computer. Clear it before creating another.',
    };
  }
  const { privateKeyPkcs8B64 } = generateEd25519KeyPairB64();
  return importOwnerPrivateKey(privateKeyPkcs8B64, userDataDir);
}

export function importOwnerPrivateKey(
  privateKeyPkcs8B64: string,
  userDataDir?: string,
): { ok: true } | { ok: false; error: string } {
  const trimmed = privateKeyPkcs8B64.trim();
  if (!trimmed) return { ok: false, error: 'Paste the organisation private key.' };
  try {
    privateKeyFromPkcs8B64(trimmed);
  } catch {
    return { ok: false, error: 'That does not look like a valid Ed25519 PKCS8 key.' };
  }
  if (!safeStorage.isEncryptionAvailable()) {
    return {
      ok: false,
      error: 'OS encryption is unavailable. The signing key was not saved.',
    };
  }
  let enc: string;
  try {
    enc = safeStorage.encryptString(trimmed).toString('base64');
  } catch {
    return { ok: false, error: 'Could not encrypt the signing key.' };
  }
  const payload: StoredOwnerKey = {
    schema: 'mcc.install-auth-owner-key',
    schemaVersion: 1,
    privateKeyEnc: enc,
    importedAt: new Date().toISOString(),
  };
  const file = keyPath(userDataDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  return { ok: true };
}

export function clearOwnerPrivateKey(userDataDir?: string): void {
  const file = keyPath(userDataDir);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}
