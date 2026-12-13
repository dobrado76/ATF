import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import type { MediaJob } from './mediaJobs.js';
import {
  CREATIVE_PRODUCTION_SCHEMA,
  CREATIVE_PRODUCTION_SCHEMA_VERSION,
  type CreativeProductionStore,
  type MediaProject,
  type MeetingRecord,
} from './types.js';

export function creativeProductionRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'creative-production');
}

function storePath(libraryRoot: string): string {
  return path.join(creativeProductionRoot(libraryRoot), 'registry.json');
}

export function mediaProjectsRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'media', 'projects');
}

export function emptyCreativeStore(now: string): CreativeProductionStore {
  return {
    schema: CREATIVE_PRODUCTION_SCHEMA,
    schemaVersion: CREATIVE_PRODUCTION_SCHEMA_VERSION,
    projects: [],
    jobs: [],
    meetings: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is CreativeProductionStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as CreativeProductionStore;
  return row.schema === CREATIVE_PRODUCTION_SCHEMA && Array.isArray(row.projects);
}

export function readCreativeStore(libraryRoot: string, now = new Date().toISOString()): CreativeProductionStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyCreativeStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyCreativeStore(now);
    return {
      ...parsed,
      schemaVersion: CREATIVE_PRODUCTION_SCHEMA_VERSION,
      projects: parsed.projects.filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string'),
      jobs: Array.isArray(parsed.jobs) ? parsed.jobs.filter((item) => item && typeof item.id === 'string') : [],
      meetings: Array.isArray(parsed.meetings) ? parsed.meetings.filter((item) => item && typeof item.id === 'string') : [],
    };
  } catch {
    return emptyCreativeStore(now);
  }
}

export function writeCreativeStore(libraryRoot: string, store: CreativeProductionStore): void {
  fs.mkdirSync(creativeProductionRoot(libraryRoot), { recursive: true });
  const next: CreativeProductionStore = {
    ...store,
    schema: CREATIVE_PRODUCTION_SCHEMA,
    schemaVersion: CREATIVE_PRODUCTION_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertProject(
  store: CreativeProductionStore,
  project: MediaProject,
  now: string,
): CreativeProductionStore {
  const others = store.projects.filter((item) => item.id !== project.id);
  return {
    ...store,
    projects: [project, ...others].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    updatedAt: now,
  };
}

export function getProject(store: CreativeProductionStore, id: string): MediaProject | undefined {
  return store.projects.find((item) => item.id === id);
}

export function upsertMediaJob(store: CreativeProductionStore, job: MediaJob, now: string): CreativeProductionStore {
  const others = store.jobs.filter((item) => item.id !== job.id);
  return {
    ...store,
    jobs: [job, ...others].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    updatedAt: now,
  };
}

export function getJob(store: CreativeProductionStore, id: string): MediaJob | undefined {
  return store.jobs.find((item) => item.id === id);
}

export function upsertMeeting(store: CreativeProductionStore, meeting: MeetingRecord, now: string): CreativeProductionStore {
  const others = store.meetings.filter((item) => item.id !== meeting.id);
  return {
    ...store,
    meetings: [meeting, ...others].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    updatedAt: now,
  };
}

export function getMeeting(store: CreativeProductionStore, id: string): MeetingRecord | undefined {
  return store.meetings.find((item) => item.id === id);
}
