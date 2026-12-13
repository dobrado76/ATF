import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import type { ScenarioRun, ScenarioStore, StrategicScenario, StrategicTwin } from './types.js';
import {
  STRATEGIC_RUN_SCHEMA,
  STRATEGIC_SCENARIO_SCHEMA,
  STRATEGIC_SCENARIO_SCHEMA_VERSION,
  STRATEGIC_TWIN_SCHEMA,
} from './types.js';

export function strategicScenariosRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'strategic-scenarios');
}

function storePath(libraryRoot: string): string {
  return path.join(strategicScenariosRoot(libraryRoot), 'registry.json');
}

export function emptyScenarioStore(now: string): ScenarioStore {
  return { twins: [], scenarios: [], runs: [], updatedAt: now };
}

function isStore(value: unknown): value is ScenarioStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as ScenarioStore;
  return Array.isArray(row.twins) && Array.isArray(row.scenarios) && Array.isArray(row.runs);
}

export function readScenarioStore(libraryRoot: string, now = new Date().toISOString()): ScenarioStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyScenarioStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyScenarioStore(now);
    return {
      twins: parsed.twins.filter((item) => item && item.schema === STRATEGIC_TWIN_SCHEMA),
      scenarios: parsed.scenarios.filter((item) => item && item.schema === STRATEGIC_SCENARIO_SCHEMA),
      runs: parsed.runs.filter((item) => item && item.schema === STRATEGIC_RUN_SCHEMA),
      updatedAt: parsed.updatedAt ?? now,
    };
  } catch {
    return emptyScenarioStore(now);
  }
}

export function writeScenarioStore(libraryRoot: string, store: ScenarioStore): void {
  fs.mkdirSync(strategicScenariosRoot(libraryRoot), { recursive: true });
  const next: ScenarioStore = {
    ...store,
    updatedAt: store.updatedAt,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertTwin(store: ScenarioStore, twin: StrategicTwin, now: string): ScenarioStore {
  const normalised: StrategicTwin = {
    ...twin,
    schema: STRATEGIC_TWIN_SCHEMA,
    schemaVersion: STRATEGIC_SCENARIO_SCHEMA_VERSION,
  };
  const twins = store.twins.some((item) => item.id === twin.id)
    ? store.twins.map((item) => (item.id === twin.id ? normalised : item))
    : [...store.twins, normalised];
  return { ...store, twins, updatedAt: now };
}

export function upsertScenario(store: ScenarioStore, scenario: StrategicScenario, now: string): ScenarioStore {
  const normalised: StrategicScenario = {
    ...scenario,
    schema: STRATEGIC_SCENARIO_SCHEMA,
    schemaVersion: STRATEGIC_SCENARIO_SCHEMA_VERSION,
    updatedAt: now,
  };
  const scenarios = store.scenarios.some((item) => item.id === scenario.id)
    ? store.scenarios.map((item) => (item.id === scenario.id ? normalised : item))
    : [...store.scenarios, normalised];
  return { ...store, scenarios, updatedAt: now };
}

export function appendRun(store: ScenarioStore, run: ScenarioRun, now: string): ScenarioStore {
  const normalised: ScenarioRun = {
    ...run,
    schema: STRATEGIC_RUN_SCHEMA,
    schemaVersion: STRATEGIC_SCENARIO_SCHEMA_VERSION,
    reproducible: true,
  };
  return { ...store, runs: [normalised, ...store.runs].slice(0, 100), updatedAt: now };
}
