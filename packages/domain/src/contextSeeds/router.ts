import { createHash } from 'node:crypto';
import { tokenize } from '../search/semantic.js';
import { canReadScoped, type KnowledgePrincipal } from '../wiki/access.js';
import { resolveSeedDependencyGraph } from './dependencies.js';
import { querySeedGraph, resolveEvidenceForIds } from './graph.js';
import { fuseHybridCandidates } from './hybrid.js';
import { buildLexicalIndex, extractExactIdentifiers, searchLexicalPassages, type LexicalIndex } from './lexical.js';
import { searchSemanticPassages } from './semantic.js';
import type {
  ConflictWarning,
  ContextRouteRequest,
  ContextRouteResult,
  DeliveredEvidence,
  LiveMccFact,
  RetrievalMode,
  RetrievalOutcomeStatus,
  SeedAuthorityKind,
  SeedEntity,
  SeedEvidenceRecord,
  SeedIndex,
  SeedPassage,
  SeedRelationship,
  SeedSection,
  SeedSourceConfig,
} from './types.js';

const AUTHORITY_WEIGHT: Record<SeedAuthorityKind, number> = {
  established_fact: 1.0,
  approved_decision: 0.96,
  published_research: 0.9,
  fictional_canon: 0.85,
  working_hypothesis: 0.65,
  draft: 0.52,
  speculative_concept: 0.45,
  conflicting_version: 0.4,
  superseded: 0.25,
  commentary: 0.5,
  marketing_material: 0.45,
  ai_generated: 0.4,
};

/** Never outrank authoritative evidence for the same question. */
const DERIVED_AUTHORITY = new Set<SeedAuthorityKind>(['draft', 'marketing_material', 'commentary', 'ai_generated']);

export type ContextRouterCacheEntry = {
  key: string;
  result: ContextRouteResult;
};

export class ContextQueryCache {
  private readonly entries = new Map<string, ContextRouteResult>();
  constructor(private readonly maxEntries = 64) {}

  get(key: string): ContextRouteResult | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    // Refresh LRU order.
    this.entries.delete(key);
    this.entries.set(key, hit);
    return hit;
  }

  set(key: string, result: ContextRouteResult): void {
    if (this.entries.has(key)) this.entries.delete(key);
    this.entries.set(key, result);
    if (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest) this.entries.delete(oldest);
    }
  }

  clear(): void {
    this.entries.clear();
  }
}

function principalCacheKey(principal: KnowledgePrincipal): string {
  return JSON.stringify({
    k: principal.kind,
    o: principal.organization,
    p: [...principal.projectIds].sort(),
    r: principal.restricted,
  });
}

function isTrivialQuery(query: string): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  return /^(hi|hello|hey|thanks|thank you|ok|okay)\.?$/.test(trimmed);
}

function matchesProhibited(passage: Pick<SeedPassage, 'domain' | 'relativePath' | 'heading' | 'text'>, prohibited: readonly string[]): boolean {
  if (!prohibited.length) return false;
  const domainLower = passage.domain.toLowerCase();
  const pathLower = passage.relativePath.toLowerCase();
  for (const raw of prohibited) {
    const token = raw.trim().toLowerCase();
    if (!token) continue;
    if (domainLower === token || domainLower.startsWith(`${token}/`) || pathLower.includes(`/${token}`) || pathLower.startsWith(`${token}/`) || pathLower.includes(`${token}-`)) {
      return true;
    }
  }
  return false;
}

function inferInitialDomains(
  request: ContextRouteRequest,
  passages: readonly SeedPassage[],
): string[] {
  if (request.allowedDomains?.length) {
    return request.allowedDomains;
  }
  const availableDomains = [...new Set(passages.map((p) => p.domain))];
  const hintBlob = `${request.query} ${request.assignmentTitle ?? ''} ${request.taskDescription ?? ''}`.toLowerCase();
  const matched = new Set<string>();

  for (const domain of availableDomains) {
    const clean = domain.replace(/^\d+_/, '').toLowerCase();
    if (clean.length >= 3 && hintBlob.includes(clean)) matched.add(domain);
  }
  if (/\b(?:tr-\d{3}|agency depth|effective agency|hdpo|pasd|dsp)\b/i.test(hintBlob)) {
    for (const d of availableDomains) if (/research|foundations/i.test(d)) matched.add(d);
  }
  if (/\b(?:tcl|tcc|toa|caldwell|stratum|minerva|nightingale|prism|lswm|codex|ethan)\b/i.test(hintBlob)) {
    for (const d of availableDomains) if (/literature|narrative|book_profiles|reference|continuity/i.test(d)) matched.add(d);
  }
  if (/\b(?:mcc|soe|lsm|control centre|world editor)\b/i.test(hintBlob)) {
    for (const d of availableDomains) if (/software|integration|reference/i.test(d)) matched.add(d);
  }
  if (/\b(?:protocol 42|gardener|ethics|foundation|compassionate logic)\b/i.test(hintBlob)) {
    for (const d of availableDomains) if (/ethics|foundations/i.test(d)) matched.add(d);
  }

  return [...matched];
}

function passageMatchesDomainList(passage: SeedPassage, domains: readonly string[]): boolean {
  if (!domains.length) return true;
  const dLower = passage.domain.toLowerCase();
  const pLower = passage.relativePath.toLowerCase();
  return domains.some((item) => {
    const t = item.trim().toLowerCase();
    return dLower === t || dLower.startsWith(`${t}/`) || pLower.includes(t);
  });
}

function selectRelevantLiveFacts(query: string, facts: readonly LiveMccFact[], principal: KnowledgePrincipal, requestProjectId?: string): LiveMccFact[] {
  if (!facts.length) return [];
  const qTokens = tokenize(query);
  const qLower = query.toLowerCase();
  return facts.filter((fact) => {
    if (fact.projectId && principal.kind !== 'root' && principal.projectIds.length > 0 && !principal.projectIds.includes(fact.projectId)) {
      return false;
    }
    if (requestProjectId && fact.projectId && fact.projectId !== requestProjectId) {
      // Allow still if query explicitly names the fact title.
      if (!qLower.includes(fact.title.toLowerCase())) return false;
    }
    const hay = `${fact.id} ${fact.title} ${fact.summary} ${fact.status ?? ''}`.toLowerCase();
    if (qLower.includes(fact.id.toLowerCase()) || qLower.includes(fact.title.toLowerCase())) return true;
    const overlap = qTokens.filter((token) => hay.includes(token)).length;
    return overlap >= 2 || (qTokens.length <= 2 && overlap >= 1);
  });
}

function detectContradictions(
  delivered: readonly DeliveredEvidence[],
  liveFacts: readonly LiveMccFact[],
): ConflictWarning[] {
  const conflicts: ConflictWarning[] = [];

  // 1. Live MCC operational status vs archival Context Seed snapshot status.
  for (const fact of liveFacts) {
    if (!fact.status) continue;
    const factTokens = tokenize(fact.title);
    const matching = delivered.filter((item) => {
      const hay = `${item.heading} ${item.text}`.toLowerCase();
      return factTokens.filter((t) => hay.includes(t)).length >= Math.min(2, factTokens.length || 1);
    });
    for (const item of matching) {
      const saysComplete = /\b(?:completed|finished|shipped|closed|done)\b/i.test(item.text);
      const liveOpen = ['planned', 'in_progress', 'active', 'blocked', 'paused', 'awaiting_review', 'delegated'].includes(fact.status);
      const saysOpen = /\b(?:in progress|planned|not started|incomplete|blocked)\b/i.test(item.text);
      const liveClosed = ['completed', 'closed', 'cancelled', 'canceled'].includes(fact.status);
      if ((saysComplete && liveOpen) || (saysOpen && liveClosed)) {
        conflicts.push({
          topic: fact.title,
          items: [
            {
              ref: fact.sourceRef,
              label: `Live MCC (${fact.sourceKind})`,
              statement: `${fact.title}: status is ${fact.status}. ${fact.summary}`,
              freshness: 'live_mcc',
            },
            {
              ref: `${item.seedId}:${item.relativePath}`,
              label: `Archival seed (${item.seedTitle})`,
              statement: item.text.slice(0, 240),
              freshness: 'archival_seed',
              authority: item.authority,
            },
          ],
        });
      }
    }
  }

  // 2. Superseded / conflicting_version alongside higher-authority canon/fact in delivered evidence.
  const high = delivered.filter((item) => item.authority && ['established_fact', 'approved_decision', 'published_research', 'fictional_canon'].includes(item.authority));
  const lower = delivered.filter((item) => item.authority === 'superseded' || item.authority === 'conflicting_version');
  if (high.length && lower.length) {
    conflicts.push({
      topic: 'Authoritative vs superseded/conflicting seed source',
      items: [
        {
          ref: `${high[0]!.seedId}:${high[0]!.relativePath}`,
          label: high[0]!.heading,
          statement: high[0]!.text.slice(0, 240),
          freshness: 'archival_seed',
          authority: high[0]!.authority,
        },
        {
          ref: `${lower[0]!.seedId}:${lower[0]!.relativePath}`,
          label: lower[0]!.heading,
          statement: lower[0]!.text.slice(0, 240),
          freshness: 'archival_seed',
          authority: lower[0]!.authority,
        },
      ],
    });
  }

  return conflicts;
}

export function routeContext(input: {
  request: ContextRouteRequest;
  principal: KnowledgePrincipal;
  configs: readonly SeedSourceConfig[];
  indices: ReadonlyMap<string, SeedIndex>;
  liveMccFacts?: readonly LiveMccFact[];
  lexicalCache?: ReadonlyMap<string, LexicalIndex>;
  queryCache?: ContextQueryCache;
}): ContextRouteResult {
  const started = Date.now();
  const mode: RetrievalMode = input.request.mode ?? 'contextual_research';
  const query = input.request.query.trim();
  const tokenBudget = Math.max(120, input.request.tokenBudget ?? 2400);
  const passageLimit = Math.max(1, input.request.passageLimit ?? (mode === 'broad_synthesis' ? 12 : mode === 'coverage_verification' ? 40 : 8));

  if (isTrivialQuery(query)) {
    return {
      outcome: 'insufficient_evidence',
      query,
      mode,
      needsExternalContext: false,
      selectedSeedIds: [],
      searchedDomains: [],
      expandedDomains: [],
      usedGraphExpansion: false,
      usedReranker: 'none',
      sufficientEvidence: false,
      shouldRetrieveFurther: false,
      delivered: [],
      liveMccFacts: [],
      relatedEntities: [],
      relatedRelationships: [],
      conflicts: [],
      metrics: {
        retrievedCandidates: 0,
        deliveredCount: 0,
        retrievedTokensEstimate: 0,
        deliveredTokensEstimate: 0,
        tokenBudget,
        latencyMs: Date.now() - started,
        cacheHit: false,
      },
      reason: 'Trivial or empty query does not require external Context Seed retrieval.',
    };
  }

  const enabledConfigs = input.configs.filter((cfg) => cfg.enabled);
  const requestedSet = input.request.seedIds?.length ? new Set(input.request.seedIds) : null;
  const expandedSeedIds = new Set<string>(requestedSet ?? []);
  if (requestedSet && input.request.allowScopeExpansion !== false) {
    for (const reqId of requestedSet) {
      const deps = resolveSeedDependencyGraph({
        rootSeedId: reqId,
        configs: enabledConfigs,
        indices: input.indices,
      });
      for (const depId of deps.resolvedSeedIds) expandedSeedIds.add(depId);
    }
  }
  const candidateConfigs = requestedSet
    ? enabledConfigs.filter((cfg) => expandedSeedIds.has(cfg.id))
    : enabledConfigs;

  if (!candidateConfigs.length) {
    return {
      outcome: 'source_unavailable',
      query,
      mode,
      needsExternalContext: true,
      selectedSeedIds: [],
      searchedDomains: [],
      expandedDomains: [],
      usedGraphExpansion: false,
      usedReranker: 'none',
      sufficientEvidence: false,
      shouldRetrieveFurther: false,
      delivered: [],
      liveMccFacts: [],
      relatedEntities: [],
      relatedRelationships: [],
      conflicts: [],
      metrics: {
        retrievedCandidates: 0,
        deliveredCount: 0,
        retrievedTokensEstimate: 0,
        deliveredTokensEstimate: 0,
        tokenBudget,
        latencyMs: Date.now() - started,
        cacheHit: false,
      },
      reason: 'No enabled Context Seeds match this request.',
    };
  }

  const authorisedConfigs = candidateConfigs.filter((cfg) =>
    canReadScoped(input.principal, { scope: cfg.scope, projectIds: cfg.projectIds ?? [] }));

  if (!authorisedConfigs.length) {
    return {
      outcome: 'outside_authorised_scope',
      query,
      mode,
      needsExternalContext: true,
      selectedSeedIds: [],
      searchedDomains: [],
      expandedDomains: [],
      usedGraphExpansion: false,
      usedReranker: 'none',
      sufficientEvidence: false,
      shouldRetrieveFurther: false,
      delivered: [],
      liveMccFacts: [],
      relatedEntities: [],
      relatedRelationships: [],
      conflicts: [],
      metrics: {
        retrievedCandidates: 0,
        deliveredCount: 0,
        retrievedTokensEstimate: 0,
        deliveredTokensEstimate: 0,
        tokenBudget,
        latencyMs: Date.now() - started,
        cacheHit: false,
      },
      reason: 'Available Context Seeds are outside this employee’s authorised knowledge scope.',
    };
  }

  const loadedIndices = authorisedConfigs
    .map((cfg) => ({ config: cfg, index: input.indices.get(cfg.id) }))
    .filter((pair): pair is { config: SeedSourceConfig; index: SeedIndex } => Boolean(pair.index));

  if (!loadedIndices.length) {
    return {
      outcome: 'source_unavailable',
      query,
      mode,
      needsExternalContext: true,
      selectedSeedIds: [],
      searchedDomains: [],
      expandedDomains: [],
      usedGraphExpansion: false,
      usedReranker: 'none',
      sufficientEvidence: false,
      shouldRetrieveFurther: false,
      delivered: [],
      liveMccFacts: [],
      relatedEntities: [],
      relatedRelationships: [],
      conflicts: [],
      metrics: {
        retrievedCandidates: 0,
        deliveredCount: 0,
        retrievedTokensEstimate: 0,
        deliveredTokensEstimate: 0,
        tokenBudget,
        latencyMs: Date.now() - started,
        cacheHit: false,
      },
      reason: 'Authorised Context Seeds have not been indexed yet.',
    };
  }

  const liveMccFacts = selectRelevantLiveFacts(
    query,
    input.liveMccFacts ?? [],
    input.principal,
    input.request.projectId,
  );

  // Cache check keyed by principal scope + seed versions + live facts hash + request.
  const cacheKey = input.queryCache
    ? createHash('sha256').update(JSON.stringify({
      p: principalCacheKey(input.principal),
      s: loadedIndices.map((item) => `${item.config.id}:${item.index.sourceHash}`),
      l: liveMccFacts.map((item) => `${item.id}:${item.status ?? ''}:${item.updatedAt ?? ''}`),
      r: input.request,
    })).digest('hex').slice(0, 24)
    : '';
  if (input.queryCache && cacheKey) {
    const cached = input.queryCache.get(cacheKey);
    if (cached) {
      return {
        ...cached,
        metrics: { ...cached.metrics, cacheHit: true, latencyMs: Date.now() - started },
      };
    }
  }

  const configById = new Map(loadedIndices.map((item) => [item.config.id, item.config]));
  const prohibitedDomains = input.request.prohibitedDomains ?? [];
  const prohibitedSet = new Set(prohibitedDomains);

  // Gather permitted passages (excluding prohibited domains & seed allowedDomains filters).
  const permittedPassages: SeedPassage[] = [];
  const passagesById = new Map<string, SeedPassage>();
  for (const { config, index } of loadedIndices) {
    for (const passage of index.passages) {
      if (config.allowedDomains?.length && !passageMatchesDomainList(passage, config.allowedDomains)) continue;
      if (matchesProhibited(passage, prohibitedDomains)) continue;
      permittedPassages.push(passage);
      passagesById.set(passage.id, passage);
    }
  }

  const initialDomains = inferInitialDomains(input.request, permittedPassages);
  const initialSet = new Set(initialDomains);

  const initialScopedPassages = initialDomains.length
    ? permittedPassages.filter((passage) => passageMatchesDomainList(passage, initialDomains))
    : permittedPassages;

  // Graph lookup & controlled cross-domain expansion.
  const graph = querySeedGraph({
    indices: loadedIndices.map((item) => item.index),
    query,
    prohibitedDomains: prohibitedSet,
    hops: mode === 'graph_exploration' ? 2 : 1,
  });

  const expandedDomains: string[] = [];
  if (mode !== 'focused_lookup' && input.request.allowScopeExpansion !== false && initialDomains.length > 0) {
    for (const dom of graph.discoveredDomains) {
      if (prohibitedDomains.some((p) => dom.toLowerCase().includes(p.toLowerCase()))) continue;
      if (!initialSet.has(dom) && !expandedDomains.includes(dom)) {
        expandedDomains.push(dom);
      }
    }
  }

  const activeDomains = [...new Set([...initialDomains, ...expandedDomains])];
  const scopedPassages = activeDomains.length
    ? permittedPassages.filter((passage) => passageMatchesDomainList(passage, activeDomains))
    : initialScopedPassages;

  // Coverage verification mode examines scoped corpus directly rather than only top-k.
  if (mode === 'coverage_verification') {
    const qTokens = tokenize(query);
    const matching = scopedPassages.filter((passage) => {
      const hay = `${passage.heading} ${passage.text}`.toLowerCase();
      return qTokens.length === 0 || qTokens.some((token) => hay.includes(token));
    });
    const delivered: DeliveredEvidence[] = [];
    let usedTokens = 0;
    let retrievedTokens = 0;
    const seenHashes = new Set<string>();
    const examinedDocs = new Set<string>();
    for (const passage of matching) {
      retrievedTokens += passage.tokenEstimate;
      if (seenHashes.has(passage.contentHash)) continue;
      if (delivered.length < passageLimit && usedTokens + passage.tokenEstimate <= tokenBudget) {
        seenHashes.add(passage.contentHash);
        usedTokens += passage.tokenEstimate;
        const cfg = configById.get(passage.seedId)!;
        delivered.push({
          passageId: passage.id,
          seedId: passage.seedId,
          seedTitle: cfg.title,
          documentId: passage.documentId,
          sectionId: passage.sectionId,
          relativePath: passage.relativePath,
          domain: passage.domain,
          heading: passage.heading,
          text: passage.text,
          page: passage.page,
          startLine: passage.startLine,
          endLine: passage.endLine,
          authority: passage.authority,
          version: passage.version,
          sourcePriority: cfg.authorityPriority ?? 1,
          freshness: 'archival_seed',
          score: 1,
          scores: { lexical: 1, semantic: 0, graph: 0, rrf: 1 },
          selectionReason: 'coverage-scan',
          entityIds: passage.entityIds,
          evidenceIds: passage.evidenceIds,
          tokenEstimate: passage.tokenEstimate,
        });
      }
      examinedDocs.add(passage.documentId);
    }
    const totalScopedDocs = new Set(scopedPassages.map((p) => p.documentId)).size;
    const conflicts = detectContradictions(delivered, liveMccFacts);
    const outcome: RetrievalOutcomeStatus = conflicts.length
      ? 'conflicting_evidence'
      : delivered.length || liveMccFacts.length
        ? 'supported'
        : 'insufficient_evidence';

    const result: ContextRouteResult = {
      outcome,
      query,
      mode,
      needsExternalContext: true,
      selectedSeedIds: loadedIndices.map((item) => item.config.id),
      searchedDomains: initialDomains,
      expandedDomains,
      usedGraphExpansion: expandedDomains.length > 0,
      usedReranker: 'none',
      sufficientEvidence: delivered.length > 0,
      shouldRetrieveFurther: scopedPassages.length > delivered.length,
      delivered,
      liveMccFacts,
      relatedEntities: [...graph.matchedEntities, ...graph.neighbourhoodEntities].slice(0, 12),
      relatedRelationships: graph.relationships.slice(0, 20),
      conflicts,
      coverage: {
        examinedPassages: scopedPassages.length,
        totalScopedPassages: scopedPassages.length,
        coverageRatio: 1,
        examinedDocuments: totalScopedDocs,
        totalScopedDocuments: totalScopedDocs,
      },
      metrics: {
        retrievedCandidates: matching.length,
        deliveredCount: delivered.length,
        retrievedTokensEstimate: retrievedTokens,
        deliveredTokensEstimate: usedTokens,
        tokenBudget,
        latencyMs: Date.now() - started,
        cacheHit: false,
      },
      reason: `Coverage scan examined ${scopedPassages.length} scoped passage(s) across ${totalScopedDocs} document(s).`,
    };
    if (input.queryCache && cacheKey) input.queryCache.set(cacheKey, result);
    return result;
  }

  // Lexical search over scoped passages (plus fallback to permitted if initial domain was too narrow).
  const lexicalPool = scopedPassages.length ? scopedPassages : permittedPassages;
  const lexicalHits = searchLexicalPassages({
    query,
    passages: lexicalPool,
    lexicalIndex: lexicalPool === permittedPassages && loadedIndices.length === 1
      ? input.lexicalCache?.get(loadedIndices[0]!.config.id)
      : undefined,
    limit: 40,
  });

  // Semantic search across authorised indices restricted to scoped passages.
  const allowedPassageIds = new Set(lexicalPool.map((p) => p.id));
  const semanticHits = mode === 'focused_lookup' && lexicalHits[0]?.exactMatch
    ? []
    : loadedIndices.flatMap(({ index }) => searchSemanticPassages({
      query,
      semantic: index.semantic,
      allowedPassageIds,
      limit: 30,
    }));

  const { candidates, usedReranker } = fuseHybridCandidates({
    query,
    passagesById,
    lexicalHits,
    semanticHits,
    graphScores: graph.linkedPassageScores,
    rerankerMode: input.request.rerankerMode ?? loadedIndices[0]?.config.rerankerMode ?? 'term_overlap',
    skipRerankOnExact: mode === 'focused_lookup',
  });

  // Apply authority & priority weighting without discarding relevant results.
  const hasHighAuthority = candidates.some((c) => c.passage.authority && ['established_fact', 'approved_decision', 'published_research', 'fictional_canon'].includes(c.passage.authority));
  const preferAuth = input.request.preferAuthoritative !== false;
  const askAboutConflictOrDraft = /\b(?:draft|superseded|conflict|vi5|working draft)\b/i.test(query);

  const weighted = candidates
    .filter((candidate) => !(preferAuth && hasHighAuthority && !askAboutConflictOrDraft && candidate.passage.authority === 'superseded'))
    .map((candidate) => {
      const cfg = configById.get(candidate.passage.seedId)!;
      const auth = candidate.passage.authority;
      let authFactor = auth ? AUTHORITY_WEIGHT[auth] : 0.78;
      if (preferAuth && hasHighAuthority && !askAboutConflictOrDraft && auth && DERIVED_AUTHORITY.has(auth)) {
        authFactor *= 0.45;
      }
      const priorityFactor = 1 + ((cfg.authorityPriority ?? 1) - 1) * 0.05;
      return {
        ...candidate,
        weightedScore: Number((candidate.finalScore * authFactor * priorityFactor).toFixed(6)),
      };
    })
    .sort((a, b) => b.weightedScore - a.weightedScore || a.passage.id.localeCompare(b.passage.id));

  // Bounded delivery: deduplicate, cap per document for diversity, enforce tokenBudget.
  const delivered: DeliveredEvidence[] = [];
  const seenContent = new Set<string>();
  const perDocCount = new Map<string, number>();
  const maxPerDoc = mode === 'focused_lookup' ? 3 : 2;
  let usedTokens = 0;
  let retrievedTokens = 0;

  for (const item of weighted) {
    retrievedTokens += item.passage.tokenEstimate;
    if (seenContent.has(item.passage.contentHash)) continue;
    const docCount = perDocCount.get(item.passage.documentId) ?? 0;
    if (docCount >= maxPerDoc && delivered.length < passageLimit && weighted.length > passageLimit) continue;
    if (delivered.length >= passageLimit) break;
    if (delivered.length > 0 && usedTokens + item.passage.tokenEstimate > tokenBudget) continue;

    // Require minimum signal unless exact identifier or graph hit matched.
    const hasSignal = item.exactMatch
      || item.lexicalScore >= 0.8
      || item.semanticScore >= 0.12
      || item.graphScore >= 2;
    if (!hasSignal && delivered.length > 0) continue;
    if (!hasSignal && delivered.length === 0 && item.lexicalScore < 0.35 && item.semanticScore < 0.08 && item.graphScore === 0) {
      continue;
    }

    const cfg = configById.get(item.passage.seedId)!;
    seenContent.add(item.passage.contentHash);
    perDocCount.set(item.passage.documentId, docCount + 1);
    usedTokens += item.passage.tokenEstimate;

    delivered.push({
      passageId: item.passage.id,
      seedId: item.passage.seedId,
      seedTitle: cfg.title,
      documentId: item.passage.documentId,
      sectionId: item.passage.sectionId,
      relativePath: item.passage.relativePath,
      domain: item.passage.domain,
      heading: item.passage.heading,
      text: item.passage.text,
      page: item.passage.page,
      startLine: item.passage.startLine,
      endLine: item.passage.endLine,
      authority: item.passage.authority,
      version: item.passage.version,
      sourcePriority: cfg.authorityPriority ?? 1,
      freshness: 'archival_seed',
      score: item.weightedScore,
      scores: {
        lexical: item.lexicalScore,
        semantic: item.semanticScore,
        graph: item.graphScore,
        rrf: item.rrfScore,
        ...(item.rerankScore !== undefined ? { rerank: item.rerankScore } : {}),
      },
      selectionReason: item.selectionReason,
      entityIds: item.passage.entityIds,
      evidenceIds: item.passage.evidenceIds,
      tokenEstimate: item.passage.tokenEstimate,
    });
  }

  // Exact identifier check: if user asked for an unknown ID like TR-999 and nothing matched it literally, do not hallucinate support.
  const exactIds = extractExactIdentifiers(query);
  if (exactIds.length && delivered.length > 0) {
    const anyLiteral = exactIds.some((id) =>
      delivered.some((d) => `${d.heading} ${d.text} ${d.relativePath}`.toLowerCase().includes(id.toLowerCase()))
      || graph.matchedEntities.some((e) => e.id.toLowerCase() === id.toLowerCase()));
    if (!anyLiteral && liveMccFacts.length === 0) {
      delivered.length = 0;
    }
  }

  const conflicts = detectContradictions(delivered, liveMccFacts);
  const sufficientEvidence = delivered.length > 0 || liveMccFacts.length > 0;
  const outcome: RetrievalOutcomeStatus = conflicts.length
    ? 'conflicting_evidence'
    : sufficientEvidence
      ? 'supported'
      : 'insufficient_evidence';

  const result: ContextRouteResult = {
    outcome,
    query,
    mode,
    needsExternalContext: true,
    selectedSeedIds: loadedIndices.map((item) => item.config.id),
    searchedDomains: initialDomains,
    expandedDomains,
    usedGraphExpansion: expandedDomains.length > 0 || graph.relationships.length > 0,
    usedReranker,
    sufficientEvidence,
    shouldRetrieveFurther: weighted.length > delivered.length && sufficientEvidence,
    delivered,
    liveMccFacts,
    relatedEntities: [...graph.matchedEntities, ...graph.neighbourhoodEntities].slice(0, 12),
    relatedRelationships: graph.relationships.slice(0, 20),
    conflicts,
    metrics: {
      retrievedCandidates: weighted.length,
      deliveredCount: delivered.length,
      retrievedTokensEstimate: retrievedTokens,
      deliveredTokensEstimate: usedTokens,
      tokenBudget,
      latencyMs: Date.now() - started,
      cacheHit: false,
    },
    reason: outcome === 'supported'
      ? `Retrieved ${delivered.length} passage(s) and ${liveMccFacts.length} live MCC fact(s) within ${tokenBudget}-token budget.`
      : outcome === 'conflicting_evidence'
        ? `Surfaced ${conflicts.length} contradiction(s) across authoritative/live sources.`
        : 'Insufficient evidence in authorised Context Seeds and live MCC records.',
  };

  if (input.queryCache && cacheKey) input.queryCache.set(cacheKey, result);
  return result;
}

export function expandContextPassage(input: {
  passageId: string;
  principal: KnowledgePrincipal;
  configs: readonly SeedSourceConfig[];
  indices: ReadonlyMap<string, SeedIndex>;
}): {
  ok: true;
  passage: SeedPassage;
  section?: SeedSection;
  siblings: SeedPassage[];
  evidence: SeedEvidenceRecord[];
} | { ok: false; message: string } {
  for (const cfg of input.configs) {
    if (!cfg.enabled) continue;
    if (!canReadScoped(input.principal, { scope: cfg.scope, projectIds: cfg.projectIds ?? [] })) continue;
    const index = input.indices.get(cfg.id);
    if (!index) continue;
    const passage = index.passages.find((item) => item.id === input.passageId);
    if (!passage) continue;
    const section = index.sections.find((item) => item.id === passage.sectionId);
    const siblings = index.passages.filter((item) => item.sectionId === passage.sectionId);
    const evidence = resolveEvidenceForIds([index], passage.evidenceIds);
    return { ok: true, passage, section, siblings, evidence };
  }
  return { ok: false, message: 'Passage not found or outside authorised scope.' };
}

export function prewarmLexicalCaches(indices: Iterable<SeedIndex>): Map<string, LexicalIndex> {
  const map = new Map<string, LexicalIndex>();
  for (const idx of indices) {
    map.set(idx.seedId, buildLexicalIndex(idx.passages));
  }
  return map;
}

export function formatContextRouteForPrompt(result: ContextRouteResult, charLimit = 3200): string {
  const lines: string[] = [
    `# Context Seed retrieval (${result.outcome}, mode=${result.mode})`,
    `Reason: ${result.reason}`,
  ];
  if (result.liveMccFacts.length) {
    lines.push('## Live MCC state');
    for (const fact of result.liveMccFacts.slice(0, 6)) {
      lines.push(`- [LIVE ${fact.sourceKind} ${fact.status ?? ''}] ${fact.title}: ${fact.summary} (${fact.sourceRef})`);
    }
  }
  if (result.conflicts.length) {
    lines.push('## Conflicts');
    for (const conflict of result.conflicts) {
      lines.push(`- ${conflict.topic}: ${conflict.items.map((i) => `${i.label}: ${i.statement}`).join(' VS ')}`);
    }
  }
  if (result.delivered.length) {
    lines.push('## Evidence passages');
    for (const item of result.delivered) {
      const loc = item.page ? `p.${item.page}` : item.startLine ? `L${item.startLine}-${item.endLine ?? item.startLine}` : '';
      lines.push(`- [${item.seedId}:${item.relativePath}${loc ? `:${loc}` : ''}] (${item.authority ?? 'unspecified'}) ${item.heading}: ${item.text}`);
    }
  }
  if (result.relatedRelationships.length) {
    lines.push('## Graph links');
    for (const rel of result.relatedRelationships.slice(0, 6)) {
      lines.push(`- ${rel.id}: ${rel.fromId} -[${rel.relationType}]-> ${rel.toId} (${rel.supportStatus ?? 'documented'})`);
    }
  }
  const full = lines.join('\n');
  return full.length > charLimit ? `${full.slice(0, charLimit)}\n…` : full;
}

export function inspectSeedGraphView(input: {
  indices: readonly SeedIndex[];
  principal: KnowledgePrincipal;
  configs: readonly SeedSourceConfig[];
  query: string;
  entityId?: string;
}): { entities: SeedEntity[]; relationships: SeedRelationship[]; evidence: SeedEvidenceRecord[] } {
  const permittedIndices = input.indices.filter((idx) => {
    const cfg = input.configs.find((c) => c.id === idx.seedId);
    return cfg && cfg.enabled && canReadScoped(input.principal, { scope: cfg.scope, projectIds: cfg.projectIds ?? [] });
  });
  const graph = querySeedGraph({
    indices: permittedIndices,
    query: input.query,
    entityId: input.entityId,
    hops: 2,
  });
  const entities = [...graph.matchedEntities, ...graph.neighbourhoodEntities];
  const evidenceIds = [
    ...entities.flatMap((e) => e.evidenceIds),
    ...graph.relationships.flatMap((r) => r.evidenceIds),
  ];
  return {
    entities,
    relationships: graph.relationships,
    evidence: resolveEvidenceForIds(permittedIndices, evidenceIds),
  };
}
