import fs from 'node:fs';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import {
  ADVANCED_OPS_SCHEMA,
  ADVANCED_OPS_SCHEMA_VERSION,
  type AdvancedOperationsStore,
  type CanonRule,
  type ContinuityFinding,
  type LiteraryManuscript,
  type LiteraryProject,
  type LiteraryRevisionProposal,
} from './types.js';

export function advancedOpsRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'advanced-operations');
}

function storePath(libraryRoot: string): string {
  return path.join(advancedOpsRoot(libraryRoot), 'registry.json');
}

export function emptyAdvancedOpsStore(now = new Date().toISOString()): AdvancedOperationsStore {
  return {
    schema: ADVANCED_OPS_SCHEMA,
    schemaVersion: ADVANCED_OPS_SCHEMA_VERSION,
    updatedAt: now,
    projects: [],
    manuscripts: [],
    canonRules: [],
    findings: [],
    revisions: [],
    scaffolds: [],
    audit: [],
  };
}

function isStore(value: unknown): value is AdvancedOperationsStore {
  if (!value || typeof value !== 'object') return false;
  const row = value as AdvancedOperationsStore;
  return row.schema === ADVANCED_OPS_SCHEMA && Array.isArray(row.projects);
}

export function readAdvancedOpsStore(
  libraryRoot: string,
  now = new Date().toISOString(),
): AdvancedOperationsStore {
  const file = storePath(libraryRoot);
  if (!fs.existsSync(file)) return emptyAdvancedOpsStore(now);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!isStore(parsed)) return emptyAdvancedOpsStore(now);
    return {
      ...parsed,
      schemaVersion: ADVANCED_OPS_SCHEMA_VERSION,
      projects: parsed.projects ?? [],
      manuscripts: parsed.manuscripts ?? [],
      canonRules: parsed.canonRules ?? [],
      findings: parsed.findings ?? [],
      revisions: parsed.revisions ?? [],
      scaffolds: (parsed.scaffolds ?? []).map((s) => ({ ...s, phaseReady: false as const })),
      audit: parsed.audit ?? [],
    };
  } catch {
    return emptyAdvancedOpsStore(now);
  }
}

export function writeAdvancedOpsStore(libraryRoot: string, store: AdvancedOperationsStore): void {
  fs.mkdirSync(advancedOpsRoot(libraryRoot), { recursive: true });
  writeAtomic(
    storePath(libraryRoot),
    Buffer.from(`${JSON.stringify({
      ...store,
      schema: ADVANCED_OPS_SCHEMA,
      schemaVersion: ADVANCED_OPS_SCHEMA_VERSION,
    }, null, 2)}\n`, 'utf8'),
  );
}

export function upsertProject(store: AdvancedOperationsStore, project: LiteraryProject, now: string): AdvancedOperationsStore {
  return { ...store, projects: [project, ...store.projects.filter((p) => p.id !== project.id)], updatedAt: now };
}

export function upsertManuscript(store: AdvancedOperationsStore, manuscript: LiteraryManuscript, now: string): AdvancedOperationsStore {
  return { ...store, manuscripts: [manuscript, ...store.manuscripts.filter((m) => m.id !== manuscript.id)], updatedAt: now };
}

export function upsertCanonRule(store: AdvancedOperationsStore, rule: CanonRule, now: string): AdvancedOperationsStore {
  return { ...store, canonRules: [rule, ...store.canonRules.filter((r) => r.id !== rule.id)], updatedAt: now };
}

export function upsertFinding(store: AdvancedOperationsStore, finding: ContinuityFinding, now: string): AdvancedOperationsStore {
  return { ...store, findings: [finding, ...store.findings.filter((f) => f.id !== finding.id)], updatedAt: now };
}

export function upsertRevision(store: AdvancedOperationsStore, revision: LiteraryRevisionProposal, now: string): AdvancedOperationsStore {
  return { ...store, revisions: [revision, ...store.revisions.filter((r) => r.id !== revision.id)], updatedAt: now };
}

export function appendAudit(
  store: AdvancedOperationsStore,
  entry: { at: string; actor: string; event: string; detail?: string },
): AdvancedOperationsStore {
  return { ...store, audit: [entry, ...store.audit].slice(0, 200), updatedAt: entry.at };
}
