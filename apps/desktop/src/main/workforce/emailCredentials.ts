import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteText } from '@mmg/domain';

export type EmailCredentials = {
  username: string;
  password: string;
  /** Optional separate SMTP password if provider splits IMAP/SMTP credentials. */
  smtpPassword?: string;
};

export interface EmailSecretStorage {
  isEncryptionAvailable(): boolean;
  encryptString(value: string): Buffer;
  decryptString(value: Buffer): string;
}

export interface EmailCredentialPort {
  encryptionAvailable(): boolean;
  read(credentialRef: string): EmailCredentials | null;
  has(credentialRef: string): boolean;
  write(credentialRef: string, creds: EmailCredentials): void;
  clear(credentialRef: string): void;
}

type StoredEntry = {
  username: string;
  passwordEnc: string;
  smtpPasswordEnc?: string;
  updatedAt: string;
};

type StoredCredentialsFile = {
  storeVersion: 1;
  accounts: Record<string, StoredEntry>;
};

export function createEmailCredentialStore(options: {
  filePath: () => string;
  secrets: EmailSecretStorage;
}): EmailCredentialPort {
  const readAll = (): Record<string, StoredEntry> => {
    const file = options.filePath();
    if (!fs.existsSync(file)) return {};
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<StoredCredentialsFile>;
      if (parsed?.storeVersion === 1 && parsed.accounts && typeof parsed.accounts === 'object') {
        return { ...parsed.accounts };
      }
      return {};
    } catch {
      return {};
    }
  };

  const persistAll = (accounts: Record<string, StoredEntry>): void => {
    const file = options.filePath();
    if (Object.keys(accounts).length === 0) {
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
      return;
    }
    const payload: StoredCredentialsFile = { storeVersion: 1, accounts };
    atomicWriteText(file, `${JSON.stringify(payload, null, 2)}\n`);
  };

  const decrypt = (enc?: string): string | null => {
    if (!enc || !options.secrets.isEncryptionAvailable()) return null;
    try {
      const value = options.secrets.decryptString(Buffer.from(enc, 'base64'));
      return value || null;
    } catch {
      return null;
    }
  };

  return {
    encryptionAvailable: () => options.secrets.isEncryptionAvailable(),

    read(credentialRef: string): EmailCredentials | null {
      const entry = readAll()[credentialRef];
      if (!entry) return null;
      const password = decrypt(entry.passwordEnc);
      if (!password) return null;
      const smtpPassword = entry.smtpPasswordEnc ? (decrypt(entry.smtpPasswordEnc) ?? undefined) : undefined;
      return {
        username: entry.username,
        password,
        ...(smtpPassword ? { smtpPassword } : {}),
      };
    },

    has(credentialRef: string): boolean {
      const entry = readAll()[credentialRef];
      return Boolean(entry?.passwordEnc);
    },

    write(credentialRef: string, creds: EmailCredentials): void {
      if (!options.secrets.isEncryptionAvailable()) {
        throw new Error('OS secure storage (safeStorage) is unavailable. Mailbox credentials were not saved.');
      }
      const trimmedPass = creds.password.trim();
      if (!trimmedPass) {
        throw new Error('Mailbox password / app-password cannot be empty.');
      }
      const accounts = readAll();
      const entry: StoredEntry = {
        username: creds.username.trim(),
        passwordEnc: options.secrets.encryptString(trimmedPass).toString('base64'),
        ...(creds.smtpPassword?.trim()
          ? { smtpPasswordEnc: options.secrets.encryptString(creds.smtpPassword.trim()).toString('base64') }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      accounts[credentialRef] = entry;
      persistAll(accounts);
    },

    clear(credentialRef: string): void {
      const accounts = readAll();
      if (!(credentialRef in accounts)) return;
      delete accounts[credentialRef];
      persistAll(accounts);
    },
  };
}
