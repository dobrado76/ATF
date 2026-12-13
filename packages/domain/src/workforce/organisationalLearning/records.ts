import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import { emptyLearningStore } from './policy.js';
import { LEARNING_SCHEMA, LEARNING_SCHEMA_VERSION, type LearningStore } from './types.js';

export function organisationalLearningRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'organisational-learning');
}

function storePath(libraryRoot: string): string {
  return path.join(organisationalLearningRoot(libraryRoot), 'registry.json');
}

function isStore(value: unknown): value is LearningStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as LearningStore;
  return row.schema === LEARNING_SCHEMA
    && Array.isArray(row.observations)
    && Array.isArray(row.lessons)
    && Array.isArray(row.experiments)
    && Array.isArray(row.proposals)
    && !!row.policy;
}

export function readLearningStore(libraryRoot: string, now = new Date().toISOString()): LearningStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyLearningStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyLearningStore(now);
    return {
      ...parsed,
      schemaVersion: LEARNING_SCHEMA_VERSION,
      observations: parsed.observations.filter((item) => item && typeof item.id === 'string' && typeof item.workSpecId === 'string'),
      lessons: parsed.lessons.filter((item) => item && typeof item.id === 'string' && typeof item.statement === 'string'),
      experiments: parsed.experiments.filter((item) => item && typeof item.id === 'string'),
      proposals: parsed.proposals.filter((item) => item && typeof item.id === 'string'),
      policy: { ...parsed.policy, cannotExpandPermissions: true },
    };
  } catch {
    return emptyLearningStore(now);
  }
}

export function writeLearningStore(libraryRoot: string, store: LearningStore): void {
  fs.mkdirSync(organisationalLearningRoot(libraryRoot), { recursive: true });
  const next: LearningStore = {
    ...store,
    schema: LEARNING_SCHEMA,
    schemaVersion: LEARNING_SCHEMA_VERSION,
    policy: { ...store.policy, cannotExpandPermissions: true },
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}
