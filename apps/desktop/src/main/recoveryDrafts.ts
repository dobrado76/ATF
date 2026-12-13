import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { serializeCanonicalJson } from '@mmg/schemas';

export type RecoveryDraft = {
  id: string;
  entityId: string;
  entityType: string;
  targetPath: string;
  record: Record<string, unknown>;
  expectedRevision: string;
  updatedAt: string;
};

function draftsDir(): string {
  return path.join(app.getPath('userData'), 'recovery-drafts');
}

function draftPath(entityId: string): string {
  const safe = entityId.replaceAll(/[^A-Za-z0-9._-]/g, '_');
  return path.join(draftsDir(), `${safe}.json`);
}

export function saveRecoveryDraft(draft: Omit<RecoveryDraft, 'updatedAt'>): RecoveryDraft {
  const full: RecoveryDraft = { ...draft, updatedAt: new Date().toISOString() };
  fs.mkdirSync(draftsDir(), { recursive: true });
  fs.writeFileSync(draftPath(draft.entityId), serializeCanonicalJson(full), 'utf8');
  return full;
}

export function readRecoveryDraft(entityId: string): RecoveryDraft | null {
  const file = draftPath(entityId);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as RecoveryDraft;
}

export function discardRecoveryDraft(entityId: string): void {
  const file = draftPath(entityId);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

export function listRecoveryDrafts(): RecoveryDraft[] {
  const dir = draftsDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) as RecoveryDraft);
}
