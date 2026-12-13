import fs from 'node:fs';
import path from 'node:path';
import { createDecisionRecord, listDecisionRecords } from '../workforce/decisionRecords.js';
import { readAssumptionStore } from '../workforce/assumptions/records.js';
import { readResearchStore } from '../workforce/researchInnovation/records.js';
import { loadInstalledKnowledgeEntries, resolveKnowledgeEntryById } from '../knowledgePackages/retrieval.js';
import { readOperationalMemoryStore } from '../contextSeeds/operationalMemory.js';
import { readSeedConfig } from '../contextSeeds/config.js';
import { readIndex } from '../indexBuilder.js';
import { loadVaultPages, resolveVault } from '../wiki/vault.js';
import type { WikiPage } from '../wiki/pages.js';
import { federateMemoryGraph } from './federate.js';
import {
  analyseMemoryImpact,
  applyMemoryLens,
  computeLensCounts,
  detectMemoryGaps,
  expandMemoryNeighbours,
  inspectMemoryNode,
  listMemoryContradictions,
  searchMemoryGraph,
  traceDecisionArchaeology,
} from './query.js';
import {
  deleteSavedView,
  readMemoryExplorerStore,
  upsertSavedView,
  writeMemoryExplorerStore,
} from './records.js';
import type {
  MemoryExplorerStore,
  MemoryGraphSnapshot,
  MemoryLensId,
  MemoryNode,
  MemoryNodeKind,
  MemoryRelationType,
  SavedMemoryView,
} from './types.js';

export type MemoryQueryInput = {
  query?: string;
  lens?: MemoryLensId;
  focusNodeId?: string;
  asOf?: string;
  relationFilters?: MemoryRelationType[];
  kindFilters?: MemoryNodeKind[];
  hops?: number;
  limit?: number;
};

function loadWikiPagesSafe(libraryRoot: string): WikiPage[] {
  try {
    const vault = resolveVault(libraryRoot);
    if (!vault || !fs.existsSync(vault)) return [];
    return loadVaultPages(libraryRoot, vault);
  } catch {
    return [];
  }
}

function loadMemoryContext(libraryRoot: string, now = new Date().toISOString()) {
  const decisions = listDecisionRecords(libraryRoot);
  let assumptions = null;
  try {
    assumptions = readAssumptionStore(libraryRoot, now);
  } catch {
    assumptions = null;
  }
  let research = null;
  try {
    research = readResearchStore(libraryRoot, now);
  } catch {
    research = null;
  }
  let knowledgeEntries = [] as ReturnType<typeof loadInstalledKnowledgeEntries>;
  try {
    knowledgeEntries = loadInstalledKnowledgeEntries(libraryRoot);
  } catch {
    knowledgeEntries = [];
  }
  let operationalMemory = null;
  try {
    operationalMemory = readOperationalMemoryStore(libraryRoot);
  } catch {
    operationalMemory = null;
  }
  let libraryIndex = null;
  try {
    libraryIndex = readIndex(libraryRoot);
  } catch {
    libraryIndex = null;
  }
  const wikiPages = loadWikiPagesSafe(libraryRoot);
  let contextSeeds = [] as ReturnType<typeof readSeedConfig>['seeds'];
  try {
    contextSeeds = readSeedConfig(libraryRoot).seeds;
  } catch {
    contextSeeds = [];
  }
  const snapshot = federateMemoryGraph({
    decisions,
    assumptions,
    research,
    knowledgeEntries,
    operationalMemory,
    libraryIndex,
    wikiPages,
    contextSeeds,
    now,
  });
  return { snapshot, wikiPages, decisions, assumptions, knowledgeEntries, contextSeeds, libraryIndex };
}

export function loadMemorySnapshot(libraryRoot: string, now = new Date().toISOString()): MemoryGraphSnapshot {
  return loadMemoryContext(libraryRoot, now).snapshot;
}

function formatRecordAsMarkdown(record: Record<string, unknown>, fallbackTitle: string): string {
  const lines: string[] = [];
  const title = typeof record.title === 'string' && record.title.trim() ? record.title.trim() : fallbackTitle;
  lines.push(`# ${title}`);
  const textFields: Array<[string, string]> = [
    ['logline', 'Logline'],
    ['summary', 'Summary'],
    ['description', 'Description'],
    ['premise', 'Premise'],
    ['notes', 'Notes'],
    ['nextAction', 'Next Action'],
    ['body', 'Content'],
    ['content', 'Content'],
  ];
  for (const [key, label] of textFields) {
    const val = record[key];
    if (typeof val === 'string' && val.trim()) {
      lines.push('', `## ${label}`, '', val.trim());
    }
  }
  const metaPairs: string[] = [];
  for (const key of ['entityType', 'assetType', 'code', 'status', 'phase', 'priority', 'channel', 'ipId', 'projectId']) {
    const val = record[key];
    if (typeof val === 'string' && val.trim()) {
      metaPairs.push(`- **${key}**: \`${val.trim()}\``);
    }
  }
  if (Array.isArray(record.tags) && record.tags.length > 0) {
    metaPairs.push(`- **tags**: ${record.tags.map((t) => `\`${String(t)}\``).join(', ')}`);
  }
  if (metaPairs.length > 0) {
    lines.push('', '## Metadata', '', ...metaPairs);
  }
  return lines.join('\n');
}

function loadContentMarkdown(libraryRoot: string, node: MemoryNode, wikiPages: readonly WikiPage[]): string | undefined {
  if (node.authorityStore === 'wiki_vault') {
    const page = wikiPages.find((p) => p.relativePath === node.sourceRecordId);
    if (page) return page.body || page.markdown;
  }
  if (node.authorityStore === 'knowledge_foundations') {
    try {
      const entry = resolveKnowledgeEntryById(libraryRoot, node.sourceRecordId);
      if (entry) {
        const prov = entry.provenance.length
          ? `\n\n---\n**Provenance:** ${entry.provenance.map((p) => `${p.kind}${p.note ? ` (${p.note})` : ''}`).join(' · ')}`
          : '';
        return `${entry.body}${prov}`;
      }
    } catch {
      // Fall back to summary
    }
  }
  if (node.authorityStore === 'ip_library') {
    const relPath = typeof node.meta?.path === 'string' ? node.meta.path : undefined;
    if (relPath) {
      const abs = path.resolve(libraryRoot, relPath);
      if (abs.startsWith(path.resolve(libraryRoot)) && fs.existsSync(abs)) {
        try {
          if (abs.endsWith('.md')) {
            return fs.readFileSync(abs, 'utf8');
          }
          const raw = JSON.parse(fs.readFileSync(abs, 'utf8')) as Record<string, unknown>;
          return formatRecordAsMarkdown(raw, node.title);
        } catch {
          // Fall back to summary
        }
      }
    }
  }
  if (node.authorityStore === 'decisions') {
    const options = Array.isArray(node.meta?.options) ? (node.meta.options as string[]) : [];
    const criteria = Array.isArray(node.meta?.criteria) ? (node.meta.criteria as string[]) : [];
    const evidence = Array.isArray(node.meta?.evidence) ? (node.meta.evidence as string[]) : [];
    const uncertainties = Array.isArray(node.meta?.uncertainties) ? (node.meta.uncertainties as string[]) : [];
    const outcome = typeof node.meta?.outcome === 'string' ? node.meta.outcome : undefined;
    const lines = [`# ${node.title}`];
    if (node.summary) lines.push('', '## Recommendation', '', node.summary);
    if (options.length) lines.push('', '## Options', '', ...options.map((o) => `- ${o}`));
    if (criteria.length) lines.push('', '## Criteria', '', ...criteria.map((c) => `- ${c}`));
    if (evidence.length) lines.push('', '## Evidence', '', ...evidence.map((e) => `- ${e}`));
    if (uncertainties.length) lines.push('', '## Uncertainties', '', ...uncertainties.map((u) => `- ${u}`));
    if (outcome) lines.push('', '## Outcome', '', outcome);
    return lines.join('\n');
  }
  if (node.authorityStore === 'context_seeds') {
    const sourcePath = typeof node.meta?.sourcePath === 'string' ? node.meta.sourcePath : '';
    const authority = typeof node.meta?.authority === 'string' ? node.meta.authority : '';
    const domains = Array.isArray(node.meta?.domains) ? (node.meta.domains as string[]) : [];
    return [
      `# ${node.title}`,
      '',
      `- **Authority**: \`${authority || 'reference'}\``,
      `- **Source**: \`${sourcePath}\``,
      domains.length ? `- **Domains**: ${domains.map((d) => `\`${d}\``).join(', ')}` : '',
    ].filter(Boolean).join('\n');
  }
  return node.summary;
}

export function queryOrganisationalMemory(libraryRoot: string, input: MemoryQueryInput) {
  const ctx = loadMemoryContext(libraryRoot);
  const gaps = detectMemoryGaps(ctx.snapshot, ctx.wikiPages);
  const lensCounts = computeLensCounts(ctx.snapshot, gaps);
  const lens: MemoryLensId = input.lens ?? 'all';
  const scopedSnapshot = applyMemoryLens(ctx.snapshot, lens);
  const searched = searchMemoryGraph(scopedSnapshot, input.query ?? '', {
    asOf: input.asOf,
    relationFilters: input.relationFilters,
    kindFilters: input.kindFilters,
    limit: input.limit,
  });
  let expanded = null;
  if (input.focusNodeId) {
    expanded = expandMemoryNeighbours(scopedSnapshot, input.focusNodeId, {
      hops: input.hops ?? 1,
      relationFilters: input.relationFilters,
    });
  }
  return {
    ok: true as const,
    lens,
    lensCounts,
    gaps,
    hits: searched.hits,
    graph: expanded ?? searched.graph,
    sources: ctx.snapshot.sources,
    generatedAt: ctx.snapshot.generatedAt,
  };
}

export function inspectOrganisationalMemoryNode(libraryRoot: string, nodeId: string) {
  const ctx = loadMemoryContext(libraryRoot);
  const inspected = inspectMemoryNode(ctx.snapshot, nodeId);
  if (!inspected) return { ok: false as const, message: `Node not found: ${nodeId}` };
  const contentMarkdown = loadContentMarkdown(libraryRoot, inspected.node, ctx.wikiPages);
  return {
    ok: true as const,
    ...inspected,
    node: { ...inspected.node, ...(contentMarkdown ? { contentMarkdown } : {}) },
    contentMarkdown,
    sources: ctx.snapshot.sources,
  };
}

export function recordMemoryDecision(
  libraryRoot: string,
  input: {
    problem: string;
    recommendation: string;
    options?: string[];
    evidence?: string[];
    outcome?: string;
    sourceNodeId?: string;
    sourceNodeTitle?: string;
  },
) {
  const problem = input.problem?.trim();
  const recommendation = input.recommendation?.trim();
  if (!problem || !recommendation) {
    return { ok: false as const, message: 'Problem and recommendation are required.' };
  }
  const id = `dec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const evidence = [
    ...(input.evidence ?? []).map((e) => e.trim()).filter(Boolean),
    ...(input.sourceNodeId ? [`Memory Explorer node: ${input.sourceNodeTitle ?? input.sourceNodeId} (${input.sourceNodeId})`] : []),
  ];
  const record = createDecisionRecord({
    libraryRoot,
    id,
    problem,
    recommendation,
    options: input.options?.map((o) => o.trim()).filter(Boolean) ?? [],
    evidence,
    outcome: input.outcome?.trim() || undefined,
    jevUsed: false,
  });
  return { ok: true as const, decision: record };
}

export function expandOrganisationalMemory(libraryRoot: string, focusNodeId: string, hops = 1) {
  const snapshot = loadMemorySnapshot(libraryRoot);
  const expanded = expandMemoryNeighbours(snapshot, focusNodeId, { hops });
  if (!expanded) return { ok: false as const, message: `Node not found: ${focusNodeId}` };
  return { ok: true as const, ...expanded };
}

export function impactOrganisationalMemory(libraryRoot: string, focusNodeId: string) {
  const snapshot = loadMemorySnapshot(libraryRoot);
  let assumptions = null;
  try {
    assumptions = readAssumptionStore(libraryRoot);
  } catch {
    assumptions = null;
  }
  const impact = analyseMemoryImpact(snapshot, focusNodeId, assumptions);
  if (!impact) return { ok: false as const, message: `Node not found: ${focusNodeId}` };
  return { ok: true as const, ...impact };
}

export function contradictionsOrganisationalMemory(libraryRoot: string) {
  const snapshot = loadMemorySnapshot(libraryRoot);
  return { ok: true as const, contradictions: listMemoryContradictions(snapshot) };
}

export function archaeologyOrganisationalMemory(libraryRoot: string, decisionId: string) {
  const decisions = listDecisionRecords(libraryRoot);
  const snapshot = loadMemorySnapshot(libraryRoot);
  const archaeology = traceDecisionArchaeology(decisions, snapshot, decisionId);
  if (!archaeology) return { ok: false as const, message: `Decision not found: ${decisionId}` };
  return { ok: true as const, archaeology };
}

export function listMemoryViews(libraryRoot: string): MemoryExplorerStore {
  return readMemoryExplorerStore(libraryRoot);
}

export function prepareMemoryView(
  libraryRoot: string,
  input: {
    id?: string;
    title: string;
    query?: string;
    focusNodeId?: string;
    relationFilters?: MemoryRelationType[];
    kindFilters?: MemoryNodeKind[];
    asOf?: string;
    mode?: SavedMemoryView['mode'];
    lens?: MemoryLensId;
    notes?: string;
  },
): { ok: true; view: SavedMemoryView } | { ok: false; message: string } {
  const title = input.title?.trim();
  if (!title) return { ok: false, message: 'Saved view needs a title.' };
  const now = new Date().toISOString();
  const store = readMemoryExplorerStore(libraryRoot, now);
  const view: SavedMemoryView = {
    id: input.id?.trim() || `mview-${Date.now().toString(36)}`,
    title,
    query: input.query?.trim() ?? '',
    focusNodeId: input.focusNodeId?.trim() || undefined,
    relationFilters: input.relationFilters ?? [],
    kindFilters: input.kindFilters ?? [],
    asOf: input.asOf,
    mode: input.mode ?? 'table',
    lens: input.lens,
    notes: input.notes?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };
  const existing = store.views.find((v) => v.id === view.id);
  if (existing) view.createdAt = existing.createdAt;
  writeMemoryExplorerStore(libraryRoot, upsertSavedView(store, view, now));
  return { ok: true, view };
}

export function removeMemoryView(libraryRoot: string, viewId: string) {
  const now = new Date().toISOString();
  const store = readMemoryExplorerStore(libraryRoot, now);
  if (!store.views.some((v) => v.id === viewId)) return { ok: false as const, message: `View not found: ${viewId}` };
  writeMemoryExplorerStore(libraryRoot, deleteSavedView(store, viewId, now));
  return { ok: true as const };
}
