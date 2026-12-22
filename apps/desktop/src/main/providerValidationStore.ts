import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import type { DirectIdentity } from './directProviderClients.js';
import { renameSyncWithRetry } from '@mmg/domain';

export type ProviderValidationRecord = {
  providerId: string;
  destinationKey: string;
  checkedAt: string;
  ok: boolean;
  identity?: string;
  permissions: string[];
  destinations: string[];
  message: string;
  destructivePublish: false;
};

type FileShape = { storeVersion: 1; records: ProviderValidationRecord[] };

function filePath(): string {
  return path.join(app.getPath('userData'), 'publishing-validation.v1.json');
}

function load(): FileShape {
  const file = filePath();
  if (!fs.existsSync(file)) return { storeVersion: 1, records: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as FileShape;
    return parsed.storeVersion === 1 && Array.isArray(parsed.records) ? parsed : { storeVersion: 1, records: [] };
  } catch {
    return { storeVersion: 1, records: [] };
  }
}

function save(value: FileShape): void {
  const file = filePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify({ storeVersion: 1, records: value.records.slice(0, 100) }));
  renameSyncWithRetry(temp, file);
}

export function listProviderValidations(): ProviderValidationRecord[] {
  return load().records;
}

export function validationFor(destinationKey: string, providerId?: string): ProviderValidationRecord | undefined {
  return load().records.find((record) =>
    record.destinationKey === destinationKey && (!providerId || record.providerId === providerId),
  );
}

export function recordProviderValidation(input: {
  providerId: string;
  destinationKey: string;
  ok: boolean;
  identity?: DirectIdentity;
  message: string;
}): ProviderValidationRecord {
  const record: ProviderValidationRecord = {
    providerId: input.providerId,
    destinationKey: input.destinationKey,
    checkedAt: new Date().toISOString(),
    ok: input.ok,
    identity: input.identity?.handle ?? input.identity?.displayName ?? input.identity?.id,
    permissions: input.identity?.permissions ?? [],
    destinations: input.identity?.destinations ?? [],
    message: input.message,
    destructivePublish: false,
  };
  const current = load();
  current.records = current.records.filter(
    (item) => !(item.destinationKey === input.destinationKey && item.providerId === input.providerId),
  );
  current.records.unshift(record);
  save(current);
  return record;
}
