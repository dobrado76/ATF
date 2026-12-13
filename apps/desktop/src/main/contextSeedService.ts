import fs from 'node:fs';
import path from 'node:path';
import {
  ContextQueryCache,
  buildLexicalIndex,
  expandContextPassage,
  exportLibraryToContextSeed,
  ingestContextSeed,
  inspectSeedGraphView,
  readSeedConfig,
  readSeedIndex,
  removeSeedConfig,
  resolveSeedSourcePath,
  routeContext,
  runContextSeedBenchmark,
  seedStorageBytes,
  upsertSeedConfig,
  validateSeedSource,
  writeSeedIndex,
  type BenchmarkQueryCase,
  type ContextRouteRequest,
  type IngestProgress,
  type LexicalIndex,
  type LiveMccFact,
  type SeedIndex,
  type SeedSourceConfig,
} from '@mmg/domain';
import { principalFromEmployee, rootPrincipal, type KnowledgePrincipal } from '@mmg/domain/wiki';
import { listDecisionRecords } from '@mmg/domain/workforce';
import { libraryService } from './libraryService.js';

type ActiveBuild = {
  controller: AbortController;
  progress: IngestProgress;
};

const indexMemoryCache = new Map<string, Map<string, SeedIndex>>();
const lexicalMemoryCache = new Map<string, Map<string, LexicalIndex>>();
const queryCaches = new Map<string, ContextQueryCache>();
const activeBuilds = new Map<string, ActiveBuild>();

function openRoot(): string {
  return libraryService.assertOpen();
}

function cacheBucket(root: string): Map<string, SeedIndex> {
  let bucket = indexMemoryCache.get(root);
  if (!bucket) {
    bucket = new Map();
    indexMemoryCache.set(root, bucket);
  }
  return bucket;
}

function lexicalBucket(root: string): Map<string, LexicalIndex> {
  let bucket = lexicalMemoryCache.get(root);
  if (!bucket) {
    bucket = new Map();
    lexicalMemoryCache.set(root, bucket);
  }
  return bucket;
}

function queryCacheFor(root: string): ContextQueryCache {
  let cache = queryCaches.get(root);
  if (!cache) {
    cache = new ContextQueryCache(64);
    queryCaches.set(root, cache);
  }
  return cache;
}

function loadIndexMap(root: string, configs: readonly SeedSourceConfig[]): Map<string, SeedIndex> {
  const mem = cacheBucket(root);
  const lex = lexicalBucket(root);
  const map = new Map<string, SeedIndex>();
  for (const cfg of configs) {
    if (!cfg.enabled) continue;
    let idx = mem.get(cfg.id);
    if (!idx) {
      idx = readSeedIndex(root, cfg.id);
      if (idx) {
        mem.set(cfg.id, idx);
        lex.set(cfg.id, buildLexicalIndex(idx.passages));
      }
    }
    if (idx) map.set(cfg.id, idx);
  }
  return map;
}

export function collectLiveMccFacts(root: string): LiveMccFact[] {
  const facts: LiveMccFact[] = [];
  for (const entityType of ['project', 'task', 'campaign'] as const) {
    for (const summary of libraryService.query({ entityType })) {
      const detail = libraryService.get(summary.id);
      const record = (detail?.record ?? {}) as Record<string, unknown>;
      const title = String(record.title ?? summary.title ?? summary.id);
      const status = typeof record.status === 'string' ? record.status : summary.status;
      const objective = typeof record.objective === 'string' ? record.objective : '';
      const nextAction = typeof record.nextAction === 'string' ? record.nextAction : summary.nextAction ?? '';
      facts.push({
        id: summary.id,
        title,
        summary: [objective, nextAction].filter(Boolean).join(' — ') || `${entityType} (${status ?? 'active'})`,
        sourceRef: summary.path,
        sourceKind: entityType,
        status,
        projectId: typeof record.projectId === 'string' ? record.projectId : summary.projectId,
        updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : undefined,
      });
    }
  }
  for (const decision of listDecisionRecords(root)) {
    facts.push({
      id: decision.id,
      title: decision.problem.slice(0, 100),
      summary: decision.recommendation,
      sourceRef: `workforce/decisions/${decision.id}.json`,
      sourceKind: 'decision',
      status: decision.outcome ?? 'approved',
      updatedAt: decision.updatedAt ?? decision.createdAt,
    });
  }
  return facts;
}

export const contextSeedService = {
  invalidateLibraryCache(root: string): void {
    indexMemoryCache.delete(root);
    lexicalMemoryCache.delete(root);
    queryCaches.delete(root);
  },

  list(): {
    ok: true;
    seeds: Array<{
      config: SeedSourceConfig;
      indexed: boolean;
      stats?: SeedIndex['stats'];
      indexedAt?: string;
      packageName?: string;
      packageVersion?: string;
      diagnosticsCount: number;
      storageBytes: number;
      building?: IngestProgress;
    }>;
  } | { ok: false; message: string } {
    try {
      const root = openRoot();
      const cfg = readSeedConfig(root);
      const mem = cacheBucket(root);
      const seeds = cfg.seeds.map((config) => {
        const idx = mem.get(config.id) ?? readSeedIndex(root, config.id);
        if (idx && !mem.has(config.id)) mem.set(config.id, idx);
        const build = activeBuilds.get(`${root}::${config.id}`);
        return {
          config,
          indexed: Boolean(idx),
          stats: idx?.stats,
          indexedAt: idx?.indexedAt,
          packageName: idx?.packageName,
          packageVersion: idx?.packageVersion,
          diagnosticsCount: idx?.diagnostics.length ?? 0,
          storageBytes: seedStorageBytes(root, config.id),
          ...(build ? { building: build.progress } : {}),
        };
      });
      return { ok: true, seeds };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Open a library first.' };
    }
  },

  upsert(seed: SeedSourceConfig): { ok: true; seeds: SeedSourceConfig[]; message: string } | { ok: false; message: string } {
    try {
      const root = openRoot();
      const next = upsertSeedConfig(root, seed);
      queryCaches.delete(root);
      return { ok: true, seeds: next.seeds, message: `Saved Context Seed “${seed.title}”.` };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not save Context Seed.' };
    }
  },

  remove(seedId: string): { ok: true; seeds: SeedSourceConfig[]; message: string } | { ok: false; message: string } {
    try {
      const root = openRoot();
      const next = removeSeedConfig(root, seedId);
      cacheBucket(root).delete(seedId);
      lexicalBucket(root).delete(seedId);
      queryCaches.delete(root);
      return { ok: true, seeds: next.seeds, message: `Removed Context Seed “${seedId}”.` };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not remove Context Seed.' };
    }
  },

  validate(seedId: string) {
    try {
      const root = openRoot();
      const cfg = readSeedConfig(root).seeds.find((item) => item.id === seedId);
      if (!cfg) return { ok: false, message: 'Context Seed not found.' };
      return { ok: true, validation: validateSeedSource({ libraryRoot: root, config: cfg }) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Validation failed.' };
    }
  },

  async rebuild(seedId: string, full = false) {
    let root: string;
    try {
      root = openRoot();
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Open a library first.' };
    }
    const cfg = readSeedConfig(root).seeds.find((item) => item.id === seedId);
    if (!cfg) return { ok: false, message: 'Context Seed not found.' };

    const key = `${root}::${seedId}`;
    activeBuilds.get(key)?.controller.abort();
    const controller = new AbortController();
    const state: ActiveBuild = {
      controller,
      progress: { phase: 'reading', processed: 0, total: 1, detail: cfg.title },
    };
    activeBuilds.set(key, state);

    try {
      const prev = full ? undefined : (cacheBucket(root).get(seedId) ?? readSeedIndex(root, seedId));
      const built = await ingestContextSeed({
        libraryRoot: root,
        config: cfg,
        previousIndex: prev,
        signal: controller.signal,
        onProgress: (progress) => {
          state.progress = progress;
        },
      });
      writeSeedIndex(root, built.index);
      cacheBucket(root).set(seedId, built.index);
      lexicalBucket(root).set(seedId, buildLexicalIndex(built.index.passages));
      queryCaches.delete(root);
      return {
        ok: true,
        stats: built.index.stats,
        reusedDocuments: built.reusedDocuments,
        rebuiltDocuments: built.rebuiltDocuments,
        diagnostics: built.index.diagnostics.slice(0, 50),
        message: `Indexed ${built.index.stats.documentCount} doc(s), ${built.index.stats.passageCount} passage(s), ${built.index.stats.entityCount} entity(ies) in ${built.index.stats.buildDurationMs} ms.`,
      };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Indexing failed.' };
    } finally {
      if (activeBuilds.get(key) === state) activeBuilds.delete(key);
    }
  },

  cancelRebuild(seedId: string) {
    try {
      const root = openRoot();
      const key = `${root}::${seedId}`;
      const active = activeBuilds.get(key);
      if (!active) return { ok: true, message: 'No indexing job is running for that seed.' };
      active.controller.abort();
      return { ok: true, message: 'Cancellation requested.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Open a library first.' };
    }
  },

  query(input: ContextRouteRequest & { principal?: KnowledgePrincipal }) {
    try {
      const root = openRoot();
      const configs = readSeedConfig(root).seeds;
      const indices = loadIndexMap(root, configs);
      const principal = input.principal ?? rootPrincipal();
      const result = routeContext({
        request: input,
        principal,
        configs,
        indices,
        liveMccFacts: collectLiveMccFacts(root),
        lexicalCache: lexicalBucket(root),
        queryCache: queryCacheFor(root),
      });
      return { ok: true, result };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Retrieval failed.' };
    }
  },

  expandPassage(input: { passageId: string; principal?: KnowledgePrincipal }) {
    try {
      const root = openRoot();
      const configs = readSeedConfig(root).seeds;
      const indices = loadIndexMap(root, configs);
      const res = expandContextPassage({
        passageId: input.passageId,
        principal: input.principal ?? rootPrincipal(),
        configs,
        indices,
      });
      return res;
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Passage lookup failed.' };
    }
  },

  inspectGraph(input: { query: string; entityId?: string; principal?: KnowledgePrincipal }) {
    try {
      const root = openRoot();
      const configs = readSeedConfig(root).seeds;
      const indices = [...loadIndexMap(root, configs).values()];
      const graph = inspectSeedGraphView({
        indices,
        principal: input.principal ?? rootPrincipal(),
        configs,
        query: input.query,
        entityId: input.entityId,
      });
      return { ...graph , ok: true as const };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Graph lookup failed.' };
    }
  },

  runBenchmark(input: { seedId: string; cases?: BenchmarkQueryCase[]; k?: number }) {
    try {
      const root = openRoot();
      const configs = readSeedConfig(root).seeds;
      const indices = loadIndexMap(root, configs);
      const idx = indices.get(input.seedId);
      if (!idx) return { ok: false, message: 'Rebuild the Context Seed index before benchmarking.' };

      const cases: BenchmarkQueryCase[] = input.cases?.length
        ? input.cases
        : buildDefaultSmokeCases(idx);

      const report = runContextSeedBenchmark({
        seedId: input.seedId,
        configs,
        indices,
        principal: rootPrincipal(),
        cases,
        liveMccFacts: collectLiveMccFacts(root),
        k: input.k ?? 5,
      });
      return { ok: true, report };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Benchmark failed.' };
    }
  },

  exportSeed(input: { targetDir: string; packageName?: string }) {
    try {
      const root = openRoot();
      const status = libraryService.status();
      const res = exportLibraryToContextSeed({
        targetDir: input.targetDir,
        packageName: input.packageName?.trim() || status.name || 'MMG-Library-Seed',
        principal: rootPrincipal(),
        facts: collectLiveMccFacts(root),
      });
      return {
        ...res,
        message: `Exported ${res.exportedFacts} fact(s) across ${res.writtenFiles.length} file(s) to ${res.targetDir}.`,
      };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Export failed.' };
    }
  },

  resolveSourceTarget(input: { seedId: string; relativePath: string }): {
    ok: true;
    absolutePath?: string;
    isInsideLibrary: boolean;
    wikiRoute?: string;
    soeRoute?: string;
  } | { ok: false; message: string } {
    try {
      const root = openRoot();
      const cfg = readSeedConfig(root).seeds.find((item) => item.id === input.seedId);
      if (!cfg) return { ok: false, message: 'Context Seed not found.' };
      const rel = input.relativePath.replaceAll('\\', '/').replace(/^\/+/, '');
      if (rel.startsWith('soes/') && rel.endsWith('.json')) {
        const slug = path.basename(rel, '.json');
        return { ok: true, isInsideLibrary: true, soeRoute: `/soe/${slug}` };
      }
      if (rel.startsWith('wiki/') || rel.startsWith('knowledge-vault/')) {
        return { ok: true, isInsideLibrary: true, wikiRoute: '/wiki' };
      }
      if (cfg.sourceType === 'library_dir' || cfg.sourceType === 'external_dir') {
        const base = resolveSeedSourcePath(root, cfg);
        const abs = path.resolve(base, rel);
        if (abs.startsWith(path.resolve(base)) && fs.existsSync(abs)) {
          return { ok: true, absolutePath: abs, isInsideLibrary: cfg.sourceType === 'library_dir' };
        }
      }
      return { ok: true, isInsideLibrary: false };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not resolve source.' };
    }
  },

  /** Used by `workforceService` to attach authorised read-only Context Seed access to employee runs. */
  loadForEmployee(employee: { id: string; knowledgeScope?: { organization?: boolean; projectIds?: string[]; restricted?: boolean } }, assignmentInputRefs: readonly string[]) {
    const root = libraryService.getRoot();
    if (!root) return undefined;
    const configs = readSeedConfig(root).seeds.filter((item) => item.enabled);
    if (!configs.length) return undefined;
    const indices = loadIndexMap(root, configs);
    if (!indices.size) return undefined;
    const principal = principalFromEmployee(employee.id, employee.knowledgeScope, assignmentInputRefs);
    return {
      configs,
      indices,
      principal,
      liveMccFacts: collectLiveMccFacts(root),
      queryCache: queryCacheFor(root),
    };
  },
};

function buildDefaultSmokeCases(index: SeedIndex): BenchmarkQueryCase[] {
  const cases: BenchmarkQueryCase[] = [];
  const sampleDoc = index.passages.find((p) => p.text.trim().length > 40);
  if (sampleDoc) {
    const words = sampleDoc.text.split(/\s+/).filter((w) => w.length >= 5).slice(0, 4).join(' ');
    if (words) {
      cases.push({
        id: 'smoke-lookup',
        category: 'definition',
        query: `${sampleDoc.heading} ${words}`,
        mode: 'focused_lookup',
        expectedOutcome: 'supported',
        expectedRefs: [sampleDoc.relativePath],
      });
    }
  }
  const sampleEntity = index.entities[0];
  if (sampleEntity) {
    cases.push({
      id: 'smoke-entity',
      category: 'relationship',
      query: `${sampleEntity.id} ${sampleEntity.label}`,
      mode: 'graph_exploration',
      expectedOutcome: 'supported',
      expectedRefs: [sampleEntity.id],
    });
  }
  cases.push({
    id: 'smoke-missing',
    category: 'missing_info',
    query: 'NONEXISTENT-XYZ-999999 unverifiable constant',
    mode: 'focused_lookup',
    expectedOutcome: 'insufficient_evidence',
    expectedRefs: [],
  });
  return cases;
}
