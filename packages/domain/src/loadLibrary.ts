import fs from 'node:fs';
import path from 'node:path';
import { walkCanonicalJsonFiles } from './validateLibrary.js';
import { validateRecord } from './validateRecord.js';
import type { ValidationFinding } from './findings.js';

export interface LoadedEntity {
  id: string;
  entityType: string;
  path: string;
  record: Record<string, unknown>;
}

export interface LibrarySnapshot {
  root: string;
  libraryId: string | null;
  entities: Map<string, LoadedEntity>;
  byType: Map<string, LoadedEntity[]>;
  findings: ValidationFinding[];
  malformedPaths: string[];
}

export function loadLibrary(root: string): LibrarySnapshot {
  const entities = new Map<string, LoadedEntity>();
  const byType = new Map<string, LoadedEntity[]>();
  const findings: ValidationFinding[] = [];
  const malformedPaths: string[] = [];
  let libraryId: string | null = null;

  for (const file of walkCanonicalJsonFiles(root)) {
    let raw: string;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (err) {
      findings.push({
        severity: 'error',
        code: 'unreadable',
        message: String(err),
        path: file,
      });
      continue;
    }

    let record: Record<string, unknown>;
    try {
      record = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      malformedPaths.push(file);
      findings.push({
        severity: 'critical',
        code: 'malformed_json',
        message: 'Malformed JSON — preserved',
        path: file,
      });
      continue;
    }

    const schemaResult = validateRecord(record, file);
    findings.push(...schemaResult.findings);

    const id = typeof record.id === 'string' ? record.id : undefined;
    const entityType = typeof record.entityType === 'string' ? record.entityType : 'unknown';
    if (!id) continue;

    if (entities.has(id)) {
      findings.push({
        severity: 'critical',
        code: 'duplicate_id',
        message: `Duplicate ID also at ${entities.get(id)!.path}`,
        path: file,
        entityId: id,
      });
      continue;
    }

    const loaded: LoadedEntity = { id, entityType, path: file, record };
    entities.set(id, loaded);
    const list = byType.get(entityType) ?? [];
    list.push(loaded);
    byType.set(entityType, list);

    if (entityType === 'library') libraryId = id;
  }

  // Broken reference checks
  for (const entity of entities.values()) {
    const refs = collectReferenceIds(entity.record);
    for (const ref of refs) {
      if (!entities.has(ref)) {
        findings.push({
          severity: 'error',
          code: 'broken_reference',
          message: `Missing referenced entity ${ref}`,
          path: entity.path,
          entityId: entity.id,
        });
      }
    }
  }

  return { root, libraryId, entities, byType, findings, malformedPaths };
}

function collectReferenceIds(record: Record<string, unknown>): string[] {
  const keys = [
    'ipId',
    'assetId',
    'projectId',
    'campaignId',
    'promotionId',
    'metricId',
    'organisationId',
    'jobRequestId',
    'providerId',
    'proposalId',
    'engagementId',
    'milestoneId',
    'submissionId',
    'rightsProfileId',
  ] as const;
  const ids: string[] = [];
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string') ids.push(value);
  }
  if (Array.isArray(record.assetIds)) {
    for (const value of record.assetIds) {
      if (typeof value === 'string') ids.push(value);
    }
  }
  const from = record.from as { entityId?: string } | undefined;
  const to = record.to as { entityId?: string } | undefined;
  if (from?.entityId) ids.push(from.entityId);
  if (to?.entityId) ids.push(to.entityId);
  return ids;
}

export function resolvePathById(snapshot: LibrarySnapshot, id: string): string | undefined {
  return snapshot.entities.get(id)?.path;
}
