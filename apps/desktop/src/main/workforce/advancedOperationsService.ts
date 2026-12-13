import path from 'node:path';
import {
  getLiteraryManuscript,
  listAdvancedOperations,
  listLiteraryProjects,
  prepareContinuityScan,
  prepareLiteraryManuscript,
  prepareLiteraryProject,
  prepareLiteraryRevision,
  searchAdvancedOperations,
  type LiteraryStage,
} from '@mmg/domain/advancedOperations';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  return { root, libraryId: libraryService.status().libraryId ?? path.basename(root) };
}

export const advancedOperationsService = {
  capabilities(): Result<{
    literaryReady: true;
    productReleaseReady: false;
    preservationReady: false;
    honesty: string;
  }> {
    return {
      ok: true,
      literaryReady: true,
      productReleaseReady: false,
      preservationReady: false,
      honesty:
        'Advanced Operations M1: Literary Production & Continuity only. SOE/lore remain canon authority. Other eleven I42 domains are scaffolds.',
    };
  },

  list(): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...listAdvancedOperations(opened.root, opened.libraryId) , ok: true as const };
  },

  listProjects(): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...listLiteraryProjects(opened.root) , ok: true as const };
  },

  getManuscript(manuscriptId: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = getLiteraryManuscript(opened.root, manuscriptId);
    if (!got.ok) return got;
    return { ...got , ok: true as const };
  },

  prepareProject(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareLiteraryProject(opened.root, {
      id: typeof input.id === 'string' ? input.id : undefined,
      title: String(input.title ?? ''),
      universe: typeof input.universe === 'string' ? input.universe : undefined,
      series: typeof input.series === 'string' ? input.series : undefined,
      soeRef: typeof input.soeRef === 'string' ? input.soeRef : undefined,
      canonDocumentRefs: Array.isArray(input.canonDocumentRefs) ? input.canonDocumentRefs.map(String) : undefined,
      notes: typeof input.notes === 'string' ? input.notes : undefined,
    });
    if (!got.ok) return got;
    return { ...got , ok: true as const };
  },

  prepareManuscript(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareLiteraryManuscript(opened.root, {
      id: typeof input.id === 'string' ? input.id : undefined,
      projectId: String(input.projectId ?? ''),
      title: String(input.title ?? ''),
      kind: typeof input.kind === 'string' ? input.kind as never : undefined,
      stage: typeof input.stage === 'string' ? input.stage as LiteraryStage : undefined,
      body: String(input.body ?? ''),
      documentRef: typeof input.documentRef === 'string' ? input.documentRef : undefined,
      spoilerBoundary: typeof input.spoilerBoundary === 'string' ? input.spoilerBoundary : undefined,
    });
    if (!got.ok) return got;
    return { ...got , ok: true as const };
  },

  prepareScan(manuscriptId: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareContinuityScan(opened.root, manuscriptId);
    if (!got.ok) return got;
    return { ...got , ok: true as const };
  },

  prepareRevision(input: Record<string, unknown>): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareLiteraryRevision(opened.root, {
      findingId: String(input.findingId ?? ''),
      proposedChange: typeof input.proposedChange === 'string' ? input.proposedChange : undefined,
    });
    if (!got.ok) return got;
    return { ...got , ok: true as const };
  },

  search(query: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...searchAdvancedOperations(opened.root, query) , ok: true as const };
  },
};
