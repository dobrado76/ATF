import path from 'node:path';
import {
  archaeologyOrganisationalMemory,
  contradictionsOrganisationalMemory,
  expandOrganisationalMemory,
  impactOrganisationalMemory,
  inspectOrganisationalMemoryNode,
  listMemoryViews,
  prepareMemoryView,
  queryOrganisationalMemory,
  recordMemoryDecision,
  removeMemoryView,
  type MemoryLensId,
  type MemoryNodeKind,
  type MemoryRelationType,
} from '@mmg/domain/memoryExplorer';
import { libraryService } from '../libraryService.js';

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function ctx(): { root: string; libraryId: string } | null {
  const root = libraryService.getRoot();
  if (!root) return null;
  return { root, libraryId: libraryService.status().libraryId ?? path.basename(root) };
}

export const memoryExplorerService = {
  capabilities(): Result<{
    explorerReady: true;
    seedGraphCanvasReady: false;
    fictionSpoilerScopesReady: false;
    honesty: string;
  }> {
    return {
      ok: true,
      explorerReady: true,
      seedGraphCanvasReady: false,
      fictionSpoilerScopesReady: false,
      honesty:
        'Unified read-only map over your IPs, Assets, Wiki Vault, Articles, SOE, Tasks, Context Seeds, Decisions, Assumptions, Operational Memory, and Knowledge Foundations. Never creates a second database.',
    };
  },

  query(input: {
    query?: string;
    lens?: MemoryLensId;
    focusNodeId?: string;
    asOf?: string;
    relationFilters?: MemoryRelationType[];
    kindFilters?: MemoryNodeKind[];
    hops?: number;
    limit?: number;
  }): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = queryOrganisationalMemory(opened.root, input);
    return { ...got, ok: true as const };
  },

  inspect(nodeId: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = inspectOrganisationalMemoryNode(opened.root, nodeId);
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  expand(input: { focusNodeId: string; hops?: number }): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = expandOrganisationalMemory(opened.root, input.focusNodeId, input.hops ?? 1);
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  impact(focusNodeId: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = impactOrganisationalMemory(opened.root, focusNodeId);
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  contradictions(): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return { ...contradictionsOrganisationalMemory(opened.root), ok: true as const };
  },

  archaeology(decisionId: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = archaeologyOrganisationalMemory(opened.root, decisionId);
    if (!got.ok) return got;
    return { ...got, ok: true as const };
  },

  listViews(): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const store = listMemoryViews(opened.root);
    return { ok: true, views: store.views, updatedAt: store.updatedAt };
  },

  saveView(input: {
    id?: string;
    title: string;
    query?: string;
    focusNodeId?: string;
    relationFilters?: MemoryRelationType[];
    kindFilters?: MemoryNodeKind[];
    asOf?: string;
    mode?: 'table' | 'cards' | 'graph' | 'list' | 'timeline' | 'impact' | 'contradictions' | 'archaeology';
    lens?: MemoryLensId;
    notes?: string;
  }): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = prepareMemoryView(opened.root, input);
    if (!got.ok) return got;
    return { ok: true, view: got.view };
  },

  deleteView(viewId: string): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    const got = removeMemoryView(opened.root, viewId);
    if (!got.ok) return got;
    return { ok: true };
  },

  recordDecision(input: {
    problem: string;
    recommendation: string;
    options?: string[];
    evidence?: string[];
    outcome?: string;
    sourceNodeId?: string;
    sourceNodeTitle?: string;
  }): Result<Record<string, unknown>> {
    const opened = ctx();
    if (!opened) return { ok: false, message: 'Open a library first.' };
    return recordMemoryDecision(opened.root, input);
  },
};
