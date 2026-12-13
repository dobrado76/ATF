import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  SCENARIO_LAB_SCHEMA,
  SCENARIO_LAB_SCHEMA_VERSION,
  type ScenarioLabStore,
  type ScenarioProject,
} from './types.js';

export function scenarioLabRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'scenario-laboratory');
}

function storePath(libraryRoot: string): string {
  return path.join(scenarioLabRoot(libraryRoot), 'registry.json');
}

export function emptyScenarioLabStore(now = new Date().toISOString()): ScenarioLabStore {
  return {
    schema: SCENARIO_LAB_SCHEMA,
    schemaVersion: SCENARIO_LAB_SCHEMA_VERSION,
    projects: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is ScenarioLabStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as ScenarioLabStore;
  return row.schema === SCENARIO_LAB_SCHEMA && Array.isArray(row.projects);
}

export function readScenarioLabStore(
  libraryRoot: string,
  now = new Date().toISOString(),
): ScenarioLabStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyScenarioLabStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyScenarioLabStore(now);
    return {
      ...parsed,
      schemaVersion: SCENARIO_LAB_SCHEMA_VERSION,
      projects: parsed.projects.filter((p) => p && typeof p.id === 'string'),
    };
  } catch {
    return emptyScenarioLabStore(now);
  }
}

export function writeScenarioLabStore(libraryRoot: string, store: ScenarioLabStore): void {
  fs.mkdirSync(scenarioLabRoot(libraryRoot), { recursive: true });
  const next: ScenarioLabStore = {
    ...store,
    schema: SCENARIO_LAB_SCHEMA,
    schemaVersion: SCENARIO_LAB_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertScenarioProject(
  store: ScenarioLabStore,
  project: ScenarioProject,
  now: string,
): ScenarioLabStore {
  return {
    ...store,
    projects: [project, ...store.projects.filter((item) => item.id !== project.id)],
    updatedAt: now,
  };
}

export function getScenarioProject(
  store: ScenarioLabStore,
  id: string,
): ScenarioProject | undefined {
  return store.projects.find((item) => item.id === id);
}
