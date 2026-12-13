import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import type { MetacognitionAssessment, MetacognitionStore } from './types.js';
import { METACOGNITION_SCHEMA, METACOGNITION_SCHEMA_VERSION } from './types.js';

export function metacognitionRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'organisational-metacognition');
}

function storePath(libraryRoot: string): string {
  return path.join(metacognitionRoot(libraryRoot), 'assessments.json');
}

export function emptyMetacognitionStore(now: string): MetacognitionStore {
  return {
    schema: METACOGNITION_SCHEMA,
    schemaVersion: METACOGNITION_SCHEMA_VERSION,
    assessments: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is MetacognitionStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as MetacognitionStore;
  return row.schema === METACOGNITION_SCHEMA && Array.isArray(row.assessments);
}

export function readMetacognitionStore(libraryRoot: string, now = new Date().toISOString()): MetacognitionStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyMetacognitionStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyMetacognitionStore(now);
    return {
      schema: METACOGNITION_SCHEMA,
      schemaVersion: METACOGNITION_SCHEMA_VERSION,
      assessments: parsed.assessments,
      updatedAt: parsed.updatedAt ?? now,
    };
  } catch {
    return emptyMetacognitionStore(now);
  }
}

export function writeMetacognitionStore(libraryRoot: string, store: MetacognitionStore): void {
  fs.mkdirSync(metacognitionRoot(libraryRoot), { recursive: true });
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(store, null, 2)}\n`, 'utf8'));
}

export function appendAssessment(
  store: MetacognitionStore,
  assessment: MetacognitionAssessment,
  now: string,
): MetacognitionStore {
  return {
    ...store,
    assessments: [assessment, ...store.assessments].slice(0, 50),
    updatedAt: now,
  };
}
