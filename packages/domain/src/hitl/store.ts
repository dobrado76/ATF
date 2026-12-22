import fs from 'node:fs';
import path from 'node:path';
import type { HitlActionAuthorisation, HitlStore } from './types.js';
import { HITL_SCHEMA, HITL_SCHEMA_VERSION } from './types.js';
import { renameSyncWithRetry } from '../atomicWriteText.js';

export function hitlStorePath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'hitl', 'authorisations.json');
}

export function emptyHitlStore(now: string): HitlStore {
  return {
    schema: HITL_SCHEMA,
    schemaVersion: HITL_SCHEMA_VERSION,
    updatedAt: now,
    actions: [],
  };
}

export function readHitlStore(libraryRoot: string, now = new Date().toISOString()): HitlStore {
  const file = hitlStorePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyHitlStore(now);
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<HitlStore>;
    if (!Array.isArray(raw.actions)) return emptyHitlStore(now);
    return {
      schema: HITL_SCHEMA,
      schemaVersion: HITL_SCHEMA_VERSION,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
      actions: raw.actions as HitlActionAuthorisation[],
    };
  } catch {
    return emptyHitlStore(now);
  }
}

export function writeHitlStore(libraryRoot: string, store: HitlStore): void {
  const file = hitlStorePath(libraryRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  const next = { ...store, schema: HITL_SCHEMA, schemaVersion: HITL_SCHEMA_VERSION };
  fs.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
  renameSyncWithRetry(temp, file);
}

export function upsertHitlAction(store: HitlStore, action: HitlActionAuthorisation, now: string): HitlStore {
  const actions = store.actions.filter((row) => row.id !== action.id);
  actions.push(action);
  return { ...store, updatedAt: now, actions };
}

export function findHitlBySubject(
  store: HitlStore,
  subjectEntityId: string,
  states?: ReadonlyArray<HitlActionAuthorisation['state']>,
): HitlActionAuthorisation | undefined {
  const candidates = store.actions
    .filter((row) => row.subjectEntityId === subjectEntityId)
    .filter((row) => !states || states.includes(row.state))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return candidates[0];
}

export function pendingApprovalActions(store: HitlStore): HitlActionAuthorisation[] {
  return store.actions
    .filter((row) => row.state === 'pending_approval')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
