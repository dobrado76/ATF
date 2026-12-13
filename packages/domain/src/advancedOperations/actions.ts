import path from 'node:path';
import { scanManuscriptContinuity } from './continuity.js';
import { buildDemoAdvancedOpsStore } from './fixtures.js';
import {
  appendAudit,
  readAdvancedOpsStore,
  upsertFinding,
  upsertManuscript,
  upsertProject,
  upsertRevision,
  writeAdvancedOpsStore,
} from './records.js';
import type { LiteraryManuscript, LiteraryProject, LiteraryStage } from './types.js';

function flavourFromLibraryId(libraryId: string): 'emberforge' | 'meridian' | 'watershed' {
  const lower = libraryId.toLowerCase();
  if (lower.includes('meridian')) return 'meridian';
  if (lower.includes('watershed')) return 'watershed';
  return 'emberforge';
}

export function ensureDemoAdvancedOps(libraryRoot: string, libraryId?: string) {
  const now = new Date().toISOString();
  const existing = readAdvancedOpsStore(libraryRoot, now);
  if (existing.projects.length) return { ok: true as const, store: existing, seeded: false };
  const id = libraryId?.trim() || path.basename(libraryRoot);
  const store = buildDemoAdvancedOpsStore({ libraryId: id, now, flavour: flavourFromLibraryId(id) });
  writeAdvancedOpsStore(libraryRoot, store);
  return { ok: true as const, store, seeded: true };
}

export function listAdvancedOperations(libraryRoot: string, libraryId?: string) {
  ensureDemoAdvancedOps(libraryRoot, libraryId);
  const store = readAdvancedOpsStore(libraryRoot);
  return {
    ok: true as const,
    projects: store.projects,
    manuscripts: store.manuscripts,
    canonRules: store.canonRules,
    findings: store.findings,
    revisions: store.revisions,
    scaffolds: store.scaffolds,
    phasesReady: { literary: true },
    honesty:
      'Advanced Operations M1: Literary Production & Continuity (SOE/lore-cited). Localisation, preservation, commerce, education, product release, security, equipment, experiments, membership, royalties and partnerships remain scaffolds — not ready.',
  };
}

export function listLiteraryProjects(libraryRoot: string) {
  ensureDemoAdvancedOps(libraryRoot);
  const store = readAdvancedOpsStore(libraryRoot);
  return {
    ok: true as const,
    projects: store.projects,
    manuscripts: store.manuscripts,
    findings: store.findings.filter((f) => f.status === 'open'),
  };
}

export function getLiteraryManuscript(libraryRoot: string, manuscriptId: string) {
  const store = readAdvancedOpsStore(libraryRoot);
  const manuscript = store.manuscripts.find((m) => m.id === manuscriptId);
  if (!manuscript) return { ok: false as const, message: `Manuscript not found: ${manuscriptId}` };
  const project = store.projects.find((p) => p.id === manuscript.projectId);
  return {
    ok: true as const,
    manuscript,
    project,
    rules: store.canonRules.filter((r) => r.projectId === manuscript.projectId),
    findings: store.findings.filter((f) => f.manuscriptId === manuscriptId),
    revisions: store.revisions.filter((r) => r.manuscriptId === manuscriptId),
  };
}

export function prepareLiteraryProject(
  libraryRoot: string,
  input: {
    id?: string;
    title: string;
    universe?: string;
    series?: string;
    soeRef?: string;
    canonDocumentRefs?: string[];
    notes?: string;
  },
) {
  const now = new Date().toISOString();
  let store = readAdvancedOpsStore(libraryRoot, now);
  const existing = input.id ? store.projects.find((p) => p.id === input.id) : undefined;
  const project: LiteraryProject = {
    id: existing?.id ?? input.id ?? `lit-${Date.now().toString(36)}`,
    title: input.title.trim(),
    universe: input.universe,
    series: input.series,
    soeRef: input.soeRef,
    canonDocumentRefs: input.canonDocumentRefs ?? existing?.canonDocumentRefs ?? [],
    status: existing?.status ?? 'active',
    notes: input.notes ?? existing?.notes,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  store = upsertProject(store, project, now);
  store = appendAudit(store, { at: now, actor: 'advanced-operations', event: 'literary_project_upserted', detail: project.id });
  writeAdvancedOpsStore(libraryRoot, store);
  return { ok: true as const, project };
}

export function prepareLiteraryManuscript(
  libraryRoot: string,
  input: {
    id?: string;
    projectId: string;
    title: string;
    kind?: LiteraryManuscript['kind'];
    stage?: LiteraryStage;
    body: string;
    documentRef?: string;
    spoilerBoundary?: string;
  },
) {
  const now = new Date().toISOString();
  let store = readAdvancedOpsStore(libraryRoot, now);
  if (!store.projects.some((p) => p.id === input.projectId)) {
    return { ok: false as const, message: `Project not found: ${input.projectId}` };
  }
  const existing = input.id ? store.manuscripts.find((m) => m.id === input.id) : undefined;
  const manuscript: LiteraryManuscript = {
    id: existing?.id ?? input.id ?? `ms-${Date.now().toString(36)}`,
    projectId: input.projectId,
    title: input.title.trim(),
    kind: input.kind ?? existing?.kind ?? 'chapter',
    stage: input.stage ?? existing?.stage ?? 'draft',
    body: input.body,
    documentRef: input.documentRef ?? existing?.documentRef,
    spoilerBoundary: input.spoilerBoundary ?? existing?.spoilerBoundary,
    version: existing ? existing.version + 1 : 1,
    evidence: existing?.evidence ?? [],
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  store = upsertManuscript(store, manuscript, now);
  store = appendAudit(store, { at: now, actor: 'advanced-operations', event: 'manuscript_upserted', detail: manuscript.id });
  writeAdvancedOpsStore(libraryRoot, store);
  return { ok: true as const, manuscript };
}

export function prepareContinuityScan(libraryRoot: string, manuscriptId: string) {
  const now = new Date().toISOString();
  let store = readAdvancedOpsStore(libraryRoot, now);
  const manuscript = store.manuscripts.find((m) => m.id === manuscriptId);
  if (!manuscript) return { ok: false as const, message: `Manuscript not found: ${manuscriptId}` };
  const rules = store.canonRules.filter((r) => r.projectId === manuscript.projectId);
  const scanned = scanManuscriptContinuity({ now, manuscript, rules });
  let created = 0;
  for (const finding of scanned) {
    if (store.findings.some((f) => f.id === finding.id)) continue;
    store = upsertFinding(store, finding, now);
    created += 1;
  }
  const updated = {
    ...manuscript,
    stage: manuscript.stage === 'draft' ? 'continuity_review' as const : manuscript.stage,
    updatedAt: now,
  };
  store = upsertManuscript(store, updated, now);
  store = appendAudit(store, {
    at: now,
    actor: 'advanced-operations',
    event: 'continuity_scan',
    detail: `${manuscriptId}:+${created}`,
  });
  writeAdvancedOpsStore(libraryRoot, store);
  return {
    ok: true as const,
    created,
    findings: store.findings.filter((f) => f.manuscriptId === manuscriptId),
    honesty: 'Findings cite manuscript passages and canon evidence. Canon and manuscript text were not auto-edited.',
  };
}

export function prepareLiteraryRevision(
  libraryRoot: string,
  input: { findingId: string; proposedChange?: string },
) {
  const now = new Date().toISOString();
  let store = readAdvancedOpsStore(libraryRoot, now);
  const finding = store.findings.find((f) => f.id === input.findingId);
  if (!finding) return { ok: false as const, message: `Finding not found: ${input.findingId}` };
  const revision = {
    id: `rev-${finding.id}`,
    findingId: finding.id,
    manuscriptId: finding.manuscriptId,
    title: `Revise for: ${finding.title}`,
    proposedChange:
      input.proposedChange?.trim()
      || `Rewrite the passage so the crystal remains inert outside the Veil (or move the beat inside the Veil). Passage: "${finding.passage.slice(0, 160)}…"`,
    status: 'proposed' as const,
    applied: false as const,
    evidence: finding.evidence,
    createdAt: now,
    updatedAt: now,
  };
  store = upsertRevision(store, revision, now);
  store = appendAudit(store, { at: now, actor: 'advanced-operations', event: 'revision_proposed', detail: revision.id });
  writeAdvancedOpsStore(libraryRoot, store);
  return {
    ok: true as const,
    revision,
    honesty: 'Revision proposal only — manuscript and canon were not changed. Human review required before applying.',
  };
}

export function searchAdvancedOperations(libraryRoot: string, query: string) {
  ensureDemoAdvancedOps(libraryRoot);
  const store = readAdvancedOpsStore(libraryRoot);
  const q = query.trim().toLowerCase();
  const findings = store.findings.filter((f) => {
    if (!q) return f.status === 'open';
    if (/continu|canon|lore|crystal|veil|manuscript/.test(q)) return true;
    return `${f.title} ${f.detail} ${f.passage}`.toLowerCase().includes(q);
  });
  const projects = store.projects.filter((p) => {
    if (!q) return true;
    return `${p.title} ${p.universe ?? ''} ${p.soeRef ?? ''}`.toLowerCase().includes(q)
      || /literary|story|quest|canon/.test(q);
  });
  const lines = [
    ...findings.slice(0, 6).map((f) => `- finding ${f.id}: ${f.title} (${f.severity}; ${f.status})`),
    ...projects.slice(0, 4).map((p) => `- project ${p.id}: ${p.title}${p.soeRef ? ` [${p.soeRef}]` : ''}`),
  ];
  return {
    ok: true as const,
    answer: lines.length
      ? `Advanced Operations (Literary M1):\n${lines.join('\n')}\nCanon is not auto-edited; cite finding ids.`
      : 'No matching literary projects or continuity findings.',
    findings: findings.slice(0, 20),
    projects: projects.slice(0, 20),
    scaffolds: store.scaffolds,
  };
}
