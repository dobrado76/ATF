import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../../wiki/paths.js';
import {
  COMPETENCY_READINESS_SCHEMA,
  COMPETENCY_READINESS_SCHEMA_VERSION,
  type CompetencyAttestation,
  type CompetencyReadinessStore,
  type MissionReadinessAssessment,
} from './types.js';

export const COMPETENCY_POLICY_VERSION = '1.0.0';

export function competencyReadinessRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'competency-readiness');
}

function storePath(libraryRoot: string): string {
  return path.join(competencyReadinessRoot(libraryRoot), 'registry.json');
}

export function emptyCompetencyReadinessStore(now: string): CompetencyReadinessStore {
  return {
    schema: COMPETENCY_READINESS_SCHEMA,
    schemaVersion: COMPETENCY_READINESS_SCHEMA_VERSION,
    policyVersion: COMPETENCY_POLICY_VERSION,
    attestations: [],
    assessments: [],
    updatedAt: now,
  };
}

function isStore(value: unknown): value is CompetencyReadinessStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as CompetencyReadinessStore;
  return row.schema === COMPETENCY_READINESS_SCHEMA && Array.isArray(row.assessments);
}

export function readCompetencyReadinessStore(
  libraryRoot: string,
  now = new Date().toISOString(),
): CompetencyReadinessStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyCompetencyReadinessStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyCompetencyReadinessStore(now);
    return {
      ...parsed,
      schemaVersion: COMPETENCY_READINESS_SCHEMA_VERSION,
      policyVersion: parsed.policyVersion || COMPETENCY_POLICY_VERSION,
      attestations: parsed.attestations ?? [],
      assessments: parsed.assessments ?? [],
    };
  } catch {
    return emptyCompetencyReadinessStore(now);
  }
}

export function writeCompetencyReadinessStore(
  libraryRoot: string,
  store: CompetencyReadinessStore,
): void {
  fs.mkdirSync(competencyReadinessRoot(libraryRoot), { recursive: true });
  const next: CompetencyReadinessStore = {
    ...store,
    schema: COMPETENCY_READINESS_SCHEMA,
    schemaVersion: COMPETENCY_READINESS_SCHEMA_VERSION,
    policyVersion: store.policyVersion || COMPETENCY_POLICY_VERSION,
  };
  writeAtomic(storePath(libraryRoot), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
}

export function upsertAssessment(
  store: CompetencyReadinessStore,
  assessment: MissionReadinessAssessment,
  now: string,
): CompetencyReadinessStore {
  const assessments = [assessment, ...store.assessments.filter((a) => a.id !== assessment.id)].slice(
    0,
    100,
  );
  return { ...store, assessments, updatedAt: now };
}

export function upsertAttestation(
  store: CompetencyReadinessStore,
  attestation: CompetencyAttestation,
  now: string,
): CompetencyReadinessStore {
  const attestations = [
    attestation,
    ...store.attestations.filter((a) => a.id !== attestation.id),
  ].slice(0, 200);
  return { ...store, attestations, updatedAt: now };
}
