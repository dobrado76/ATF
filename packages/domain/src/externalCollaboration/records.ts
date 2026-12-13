import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  EXTERNAL_COLLAB_SCHEMA,
  EXTERNAL_COLLAB_SCHEMA_VERSION,
  type ExternalCollabStore,
} from './types.js';

export function externalCollabRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'external-collaboration');
}

function storePath(libraryRoot: string): string {
  return path.join(externalCollabRoot(libraryRoot), 'registry.json');
}

export function emptyExternalCollabStore(now = new Date().toISOString()): ExternalCollabStore {
  return {
    schema: EXTERNAL_COLLAB_SCHEMA,
    schemaVersion: EXTERNAL_COLLAB_SCHEMA_VERSION,
    invitations: [],
    collaborators: [],
    packages: [],
    comments: [],
    feedback: [],
    audit: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is ExternalCollabStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as ExternalCollabStore;
  return row.schema === EXTERNAL_COLLAB_SCHEMA && Array.isArray(row.invitations);
}

export function readExternalCollabStore(
  libraryRoot: string,
  now = new Date().toISOString(),
): ExternalCollabStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyExternalCollabStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyExternalCollabStore(now);
    return {
      ...parsed,
      schemaVersion: EXTERNAL_COLLAB_SCHEMA_VERSION,
      invitations: parsed.invitations ?? [],
      collaborators: parsed.collaborators ?? [],
      packages: parsed.packages ?? [],
      comments: parsed.comments ?? [],
      feedback: parsed.feedback ?? [],
      audit: parsed.audit ?? [],
    };
  } catch {
    return emptyExternalCollabStore(now);
  }
}

export function writeExternalCollabStore(libraryRoot: string, store: ExternalCollabStore): void {
  fs.mkdirSync(externalCollabRoot(libraryRoot), { recursive: true });
  writeAtomic(
    storePath(libraryRoot),
    Buffer.from(
      `${JSON.stringify(
        {
          ...store,
          schema: EXTERNAL_COLLAB_SCHEMA,
          schemaVersion: EXTERNAL_COLLAB_SCHEMA_VERSION,
        },
        null,
        2,
      )}\n`,
      'utf8',
    ),
  );
}

export function appendAudit(
  store: ExternalCollabStore,
  entry: ExternalCollabStore['audit'][number],
): ExternalCollabStore {
  return {
    ...store,
    audit: [entry, ...store.audit].slice(0, 500),
    updatedAt: entry.at,
  };
}
