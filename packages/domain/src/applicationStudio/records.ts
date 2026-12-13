import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  APPLICATION_STUDIO_SCHEMA,
  APPLICATION_STUDIO_SCHEMA_VERSION,
  type ApplicationProject,
  type ApplicationStudioStore,
} from './types.js';

export function applicationStudioRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'application-studio');
}

export function applicationsRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'applications');
}

function storePath(libraryRoot: string): string {
  return path.join(applicationStudioRoot(libraryRoot), 'registry.json');
}

export function emptyApplicationStudioStore(now = new Date().toISOString()): ApplicationStudioStore {
  return {
    schema: APPLICATION_STUDIO_SCHEMA,
    schemaVersion: APPLICATION_STUDIO_SCHEMA_VERSION,
    projects: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is ApplicationStudioStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as ApplicationStudioStore;
  return row.schema === APPLICATION_STUDIO_SCHEMA && Array.isArray(row.projects);
}

export function readApplicationStudioStore(
  libraryRoot: string,
  now = new Date().toISOString(),
): ApplicationStudioStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyApplicationStudioStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyApplicationStudioStore(now);
    return {
      ...parsed,
      schemaVersion: APPLICATION_STUDIO_SCHEMA_VERSION,
      projects: parsed.projects.filter((p) => p && typeof p.id === 'string'),
    };
  } catch {
    return emptyApplicationStudioStore(now);
  }
}

export function writeApplicationStudioStore(libraryRoot: string, store: ApplicationStudioStore): void {
  fs.mkdirSync(applicationStudioRoot(libraryRoot), { recursive: true });
  const next: ApplicationStudioStore = {
    ...store,
    schema: APPLICATION_STUDIO_SCHEMA,
    schemaVersion: APPLICATION_STUDIO_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertApplicationProject(
  store: ApplicationStudioStore,
  project: ApplicationProject,
  now: string,
): ApplicationStudioStore {
  return {
    ...store,
    projects: [project, ...store.projects.filter((item) => item.id !== project.id)],
    updatedAt: now,
  };
}

export function getApplicationProject(
  store: ApplicationStudioStore,
  id: string,
): ApplicationProject | undefined {
  return store.projects.find((item) => item.id === id);
}

export function resolveApplicationSourceRoot(libraryRoot: string, project: ApplicationProject): string {
  return path.join(libraryRoot, project.sourceRelativePath);
}
