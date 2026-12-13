import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  PASD_SUPPORT_SCHEMA,
  PASD_SUPPORT_SCHEMA_VERSION,
  type PasdSyncRecord,
} from './types.js';

export function emptyPasdSyncRecord(now = new Date().toISOString()): PasdSyncRecord {
  return {
    schema: PASD_SUPPORT_SCHEMA,
    schemaVersion: PASD_SUPPORT_SCHEMA_VERSION,
    documentPath: '',
    documentHash: '',
    documentBytes: 0,
    lastSyncStatus: 'never',
    accountMode: 'byok',
    updatedAt: now,
  };
}

export function readPasdSyncRecord(filePath: string): PasdSyncRecord {
  if (!fs.existsSync(filePath)) return emptyPasdSyncRecord();
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as PasdSyncRecord;
    if (parsed.schema !== PASD_SUPPORT_SCHEMA) return emptyPasdSyncRecord();
    return { ...emptyPasdSyncRecord(), ...parsed, schemaVersion: PASD_SUPPORT_SCHEMA_VERSION };
  } catch {
    return emptyPasdSyncRecord();
  }
}

export function writePasdSyncRecord(filePath: string, record: PasdSyncRecord): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  writeAtomic(filePath, Buffer.from(`${JSON.stringify(record, null, 2)}\n`, 'utf8'));
}
