import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ProductDiscoverySeed } from '../workforce/productEvolution/types.js';
import { writeAtomic } from '../wiki/paths.js';
import type {
  ContextRouteRequest,
  ContextRouteResult,
  KnowledgeGapRecord,
  KnowledgeGapsStore,
  RetrievalMissDiagnosis,
  SeedIndex,
  SeedSourceConfig,
} from './types.js';

export function knowledgeGapsPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'knowledge-gaps.json');
}

export function emptyKnowledgeGapsStore(): KnowledgeGapsStore {
  return { schemaVersion: '1.0.0', gaps: [] };
}

export function readKnowledgeGapsStore(libraryRoot: string): KnowledgeGapsStore {
  const file = knowledgeGapsPath(libraryRoot);
  if (!fs.existsSync(file)) return emptyKnowledgeGapsStore();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<KnowledgeGapsStore>;
    return {
      schemaVersion: '1.0.0',
      gaps: Array.isArray(raw.gaps) ? raw.gaps : [],
    };
  } catch {
    return emptyKnowledgeGapsStore();
  }
}

export function writeKnowledgeGapsStore(libraryRoot: string, store: KnowledgeGapsStore): KnowledgeGapsStore {
  writeAtomic(knowledgeGapsPath(libraryRoot), Buffer.from(`${JSON.stringify(store, null, 2)}\n`, 'utf8'));
  return store;
}

export function knowledgeGapFingerprint(domain: string, subject: string): string {
  return createHash('sha256')
    .update(`${domain.toLowerCase()}|${subject.trim().toLowerCase().replace(/\s+/g, ' ')}`)
    .digest('hex')
    .slice(0, 16);
}

/**
 * Diagnose why a retrieval returned insufficient/blocked results instead of immediately assuming missing docs.
 */
export function diagnoseRetrievalMiss(input: {
  request: ContextRouteRequest;
  result: ContextRouteResult;
  configs: readonly SeedSourceConfig[];
  indices: ReadonlyMap<string, SeedIndex>;
}): RetrievalMissDiagnosis {
  if (input.result.outcome === 'outside_authorised_scope') return 'missing_permissions';
  if (input.result.outcome === 'source_unavailable') {
    const anyEnabled = input.configs.some((c) => c.enabled);
    if (!anyEnabled) return 'missing_source_material';
    return 'indexing_failure';
  }
  const qWords = input.request.query.trim().split(/\s+/).filter(Boolean);
  if (qWords.length <= 1 || input.request.query.trim().length < 5) {
    return 'poor_query_formulation';
  }
  if (input.request.allowedDomains?.length && input.request.allowScopeExpansion === false) {
    // Check if another indexed domain actually contains matching text.
    const needle = qWords.sort((a, b) => b.length - a.length)[0]?.toLowerCase() ?? '';
    for (const idx of input.indices.values()) {
      if (needle.length >= 4 && idx.passages.some((p) => p.text.toLowerCase().includes(needle))) {
        return 'incorrect_retrieval_scope';
      }
    }
  }
  if (!input.configs.some((c) => c.enabled) || input.indices.size === 0) {
    return 'missing_source_material';
  }
  return 'undocumented_knowledge';
}

export function recordKnowledgeGap(
  store: KnowledgeGapsStore,
  input: {
    id: string;
    description: string;
    domain: string;
    diagnosis: RetrievalMissDiagnosis;
    relatedProjectIds?: string[];
    relatedTaskIds?: string[];
    evidenceRefs: string[];
    detectionMethod: KnowledgeGapRecord['detectionMethod'];
    impact?: KnowledgeGapRecord['impact'];
    priority?: KnowledgeGapRecord['priority'];
    suggestedResolution?: string;
    recommendedOwnerRole?: string;
    now?: string;
  },
): { store: KnowledgeGapsStore; gap: KnowledgeGapRecord; deduplicated: boolean } {
  const now = input.now ?? new Date().toISOString();
  const fp = knowledgeGapFingerprint(input.domain, input.description);
  const existing = store.gaps.find((g) =>
    g.fingerprint === fp && g.status !== 'resolved' && g.status !== 'dismissed');

  if (existing) {
    const merged: KnowledgeGapRecord = {
      ...existing,
      occurrences: existing.occurrences + 1,
      evidenceRefs: [...new Set([...existing.evidenceRefs, ...input.evidenceRefs])],
      relatedProjectIds: [...new Set([...existing.relatedProjectIds, ...(input.relatedProjectIds ?? [])])],
      relatedTaskIds: [...new Set([...existing.relatedTaskIds, ...(input.relatedTaskIds ?? [])])],
      priority: existing.occurrences + 1 >= 3 && existing.priority === 'medium' ? 'high' : existing.priority,
      updatedAt: now,
    };
    return {
      deduplicated: true,
      gap: merged,
      store: {
        ...store,
        gaps: store.gaps.map((g) => (g.id === existing.id ? merged : g)),
      },
    };
  }

  const defaultResolution: Record<RetrievalMissDiagnosis, string> = {
    poor_query_formulation: 'Refine task/query terminology before proposing new documentation.',
    incorrect_retrieval_scope: 'Expand Context Profile allowed domains or enable controlled cross-domain expansion.',
    indexing_failure: 'Rebuild Context Seed index and inspect ingestion diagnostics.',
    missing_permissions: 'Review employee knowledgeScope or project assignment permissions.',
    missing_source_material: 'Attach the missing Context Seed source directory or ZIP.',
    undocumented_knowledge: 'Assign Knowledge Curator to investigate, clarify, and file a reviewable documentation update.',
  };

  const gap: KnowledgeGapRecord = {
    id: input.id,
    description: input.description.trim(),
    domain: input.domain,
    diagnosis: input.diagnosis,
    relatedProjectIds: [...new Set(input.relatedProjectIds ?? [])],
    relatedTaskIds: [...new Set(input.relatedTaskIds ?? [])],
    evidenceRefs: [...new Set(input.evidenceRefs)],
    detectionMethod: input.detectionMethod,
    impact: input.impact ?? (input.diagnosis === 'undocumented_knowledge' ? 'medium' : 'low'),
    priority: input.priority ?? 'medium',
    suggestedResolution: input.suggestedResolution ?? defaultResolution[input.diagnosis],
    recommendedOwnerRole: input.recommendedOwnerRole ?? (input.diagnosis === 'undocumented_knowledge' ? 'Knowledge Curator' : 'Chief Technology Officer'),
    status: 'open',
    occurrences: 1,
    relatedGapIds: [],
    fingerprint: fp,
    createdAt: now,
    updatedAt: now,
  };

  return {
    deduplicated: false,
    gap,
    store: {
      ...store,
      gaps: [gap, ...store.gaps],
    },
  };
}

/**
 * Convert recurring retrieval/infrastructure knowledge gaps into Product Evolution seeds
 * when the issue reflects a search/scoping/parser limitation rather than missing docs.
 */
export function knowledgeGapsToProductEvolutionSeeds(gaps: readonly KnowledgeGapRecord[]): ProductDiscoverySeed[] {
  const seeds: ProductDiscoverySeed[] = [];
  for (const gap of gaps) {
    if (gap.status === 'resolved' || gap.status === 'dismissed') continue;
    const isInfraLimitation = gap.diagnosis === 'indexing_failure' || gap.diagnosis === 'incorrect_retrieval_scope';
    if (!isInfraLimitation && gap.occurrences < 2) continue;

    seeds.push({
      title: isInfraLimitation
        ? `Improve retrieval infrastructure: ${gap.domain}`
        : `Resolve recurring knowledge gap: ${gap.domain}`,
      scope: isInfraLimitation ? 'knowledge_visualisation' : 'ux_workflow',
      discoverySource: 'workforce_workaround',
      evidenceKind: 'evidence_backed',
      unmetOrAnticipatedNeed: `${gap.description} (diagnosis: ${gap.diagnosis}, occurrences: ${gap.occurrences}).`,
      evidence: gap.evidenceRefs.map((ref) => ({ kind: 'knowledge_gap', ref, note: gap.diagnosis })),
      expectedBenefits: ['Reduces repeated failed retrievals and improvised agent answers'],
      proposedUxAndFunctionality: gap.suggestedResolution,
      architecturalImplications: 'Uses existing Context Profiles, Context Router, or Wiki Curator assignment workflow.',
      estimatedEffort: 'S',
      risks: ['Over-broadening scope if permissions are loosened instead of improving indexing/docs'],
      alternatives: ['Manual Knowledge Curator investigation task'],
      acceptanceCriteria: ['Subsequent retrieval test returns supported evidence or explicit documented canon.'],
      designGate: {
        whyExistInMcc: 'Turns recurring knowledge/retrieval gaps into governed engineering or curation work.',
        existingFeatureAlternative: 'Manual search retries by employees.',
        addedComplexity: 'None — uses existing Knowledge Gap & Curator workflows.',
        simplifiesOrConsolidates: true,
      },
      fingerprintSeed: `knowledge-gap-evo:${gap.fingerprint}`,
    });
  }
  return seeds;
}
