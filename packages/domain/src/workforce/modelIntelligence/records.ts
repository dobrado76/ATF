import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { DEFAULT_ROUTING_POLICY } from './routing.js';
import type { ModelEvaluationRun, ModelRegistryStore } from './types.js';

export function modelRegistryPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'model-intelligence.json');
}

export function modelEvaluationsDir(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'model-evaluations');
}

export function emptyModelRegistryStore(): ModelRegistryStore {
  return {
    version: '1.0.0',
    entries: [],
    defaultPolicy: { ...DEFAULT_ROUTING_POLICY },
    scopedPolicies: { position: {}, employee: {}, project: {} },
    routingHistory: [],
    outcomes: [],
    lifecycleEvents: [],
  };
}

export function readModelRegistryStore(libraryRoot: string): ModelRegistryStore {
  const file = modelRegistryPath(libraryRoot);
  if (!fs.existsSync(file)) return emptyModelRegistryStore();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<ModelRegistryStore>;
    return {
      version: '1.0.0',
      entries: Array.isArray(raw.entries) ? raw.entries : [],
      ...(raw.routingTable ? { routingTable: raw.routingTable } : {}),
      defaultPolicy: raw.defaultPolicy ? { ...DEFAULT_ROUTING_POLICY, ...raw.defaultPolicy } : { ...DEFAULT_ROUTING_POLICY },
      scopedPolicies: raw.scopedPolicies ?? { position: {}, employee: {}, project: {} },
      routingHistory: Array.isArray(raw.routingHistory) ? raw.routingHistory : [],
      outcomes: Array.isArray(raw.outcomes) ? raw.outcomes : [],
      lifecycleEvents: Array.isArray(raw.lifecycleEvents) ? raw.lifecycleEvents : [],
      ...(raw.lastRefreshAt ? { lastRefreshAt: raw.lastRefreshAt } : {}),
    };
  } catch {
    return emptyModelRegistryStore();
  }
}

export function writeModelRegistryStore(libraryRoot: string, store: ModelRegistryStore): ModelRegistryStore {
  const trimmed: ModelRegistryStore = {
    ...store,
    routingHistory: store.routingHistory.slice(0, 200),
    outcomes: store.outcomes.slice(0, 500),
    lifecycleEvents: store.lifecycleEvents.slice(0, 100),
  };
  writeAtomic(modelRegistryPath(libraryRoot), Buffer.from(`${JSON.stringify(trimmed, null, 2)}\n`, 'utf8'));
  return trimmed;
}

export function writeModelEvaluationRun(libraryRoot: string, run: ModelEvaluationRun): ModelEvaluationRun {
  const dir = modelEvaluationsDir(libraryRoot);
  fs.mkdirSync(dir, { recursive: true });
  writeAtomic(path.join(dir, `${run.id}.json`), Buffer.from(`${JSON.stringify(run, null, 2)}\n`, 'utf8'));
  return run;
}

export function listModelEvaluationRuns(libraryRoot: string): ModelEvaluationRun[] {
  const dir = modelEvaluationsDir(libraryRoot);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as ModelEvaluationRun)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
