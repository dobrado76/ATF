import fs from 'node:fs';
import path from 'node:path';
import { app, safeStorage } from 'electron';
import { LocalPublishQueue } from './localPublishQueue.js';
import { randomUUID } from 'node:crypto';
import { renameSyncWithRetry } from '@mmg/domain';

export type PublishingAccountSecret = {
  identifier?: string;
  appPassword?: string;
  instanceUrl?: string;
  accessToken?: string;
  authorUrn?: string;
};

type StoredAccount = {
  id: string;
  providerId: string;
  label: string;
  destinationKey: string;
  channel: string;
  secretEnc: string;
};

type AccountFile = { storeVersion: 1; accounts: StoredAccount[] };

export type PublicPublishingAccount = {
  id: string;
  providerId: string;
  label: string;
  destinationKey: string;
  channel: string;
};

function filePath(): string {
  return path.join(app.getPath('userData'), 'publishing-accounts.v1.json');
}

function load(): AccountFile {
  const file = filePath();
  if (!fs.existsSync(file)) return { storeVersion: 1, accounts: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as AccountFile;
    return parsed.storeVersion === 1 && Array.isArray(parsed.accounts) ? parsed : { storeVersion: 1, accounts: [] };
  } catch {
    return { storeVersion: 1, accounts: [] };
  }
}

function save(value: AccountFile): void {
  const file = filePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value));
  renameSyncWithRetry(temp, file);
}

export const localPublishQueue = new LocalPublishQueue(() =>
  path.join(app.getPath('userData'), 'publishing-local-queue.v1.json'),
);

export const publishingAccounts = {
  list(): PublicPublishingAccount[] {
    return load().accounts.map(({ secretEnc: _secret, ...account }) => account);
  },

  connect(input: Omit<StoredAccount, 'id' | 'secretEnc'> & { secret: PublishingAccountSecret }): PublicPublishingAccount {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('OS secure storage is unavailable. The provider credential was not saved.');
    }
    const secretEnc = safeStorage.encryptString(JSON.stringify(input.secret)).toString('base64');
    const current = load();
    const account: StoredAccount = {
      id: randomUUID(),
      providerId: input.providerId,
      label: input.label,
      destinationKey: input.destinationKey,
      channel: input.channel,
      secretEnc,
    };
    current.accounts = current.accounts.filter((item) => item.destinationKey !== input.destinationKey);
    current.accounts.push(account);
    save(current);
    const { secretEnc: _secret, ...publicAccount } = account;
    return publicAccount;
  },

  disconnect(destinationKey: string): void {
    const current = load();
    current.accounts = current.accounts.filter((item) => item.destinationKey !== destinationKey);
    save(current);
  },

  readSecret(destinationKey: string): PublishingAccountSecret | null {
    const account = load().accounts.find((item) => item.destinationKey === destinationKey);
    if (!account || !safeStorage.isEncryptionAvailable()) return null;
    try {
      const json = safeStorage.decryptString(Buffer.from(account.secretEnc, 'base64'));
      return JSON.parse(json) as PublishingAccountSecret;
    } catch {
      return null;
    }
  },
};
