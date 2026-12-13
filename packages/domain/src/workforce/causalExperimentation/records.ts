import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import {
  CAUSAL_EXPERIMENT_SCHEMA,
  CAUSAL_EXPERIMENT_SCHEMA_VERSION,
  type CausalExperiment,
  type CausalExperimentStore,
} from './types.js';

export function causalExperimentRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'causal-experimentation');
}

function storePath(libraryRoot: string): string {
  return path.join(causalExperimentRoot(libraryRoot), 'registry.json');
}

export function emptyCausalStore(now: string): CausalExperimentStore {
  return {
    schema: CAUSAL_EXPERIMENT_SCHEMA,
    schemaVersion: CAUSAL_EXPERIMENT_SCHEMA_VERSION,
    experiments: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is CausalExperimentStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as CausalExperimentStore;
  return row.schema === CAUSAL_EXPERIMENT_SCHEMA && Array.isArray(row.experiments);
}

export function readCausalStore(libraryRoot: string, now = new Date().toISOString()): CausalExperimentStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyCausalStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyCausalStore(now);
    return {
      ...parsed,
      schemaVersion: CAUSAL_EXPERIMENT_SCHEMA_VERSION,
      experiments: parsed.experiments ?? [],
    };
  } catch {
    return emptyCausalStore(now);
  }
}

export function writeCausalStore(libraryRoot: string, store: CausalExperimentStore): void {
  fs.mkdirSync(causalExperimentRoot(libraryRoot), { recursive: true });
  const next: CausalExperimentStore = {
    ...store,
    schema: CAUSAL_EXPERIMENT_SCHEMA,
    schemaVersion: CAUSAL_EXPERIMENT_SCHEMA_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertExperiment(store: CausalExperimentStore, experiment: CausalExperiment, now: string): CausalExperimentStore {
  const experiments = [...store.experiments];
  const idx = experiments.findIndex((item) => item.id === experiment.id);
  if (idx >= 0) experiments[idx] = experiment;
  else experiments.unshift(experiment);
  return { ...store, experiments, updatedAt: now };
}
