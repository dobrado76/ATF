import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { principalFromEmployee, rootPrincipal } from '../wiki/access.js';
import { compileContextSeed, previewContextSeedCompilation } from './compiler.js';
import {
  DEFAULT_TEMPLATE_PROFILES,
  emptyContextProfilesStore,
  readContextProfilesStore,
  resolveEffectiveContextProfile,
  upsertContextProfile,
  upsertEmployeeContextOverride,
  writeContextProfilesStore,
} from './contextProfiles.js';
import { resolveSeedDependencyGraph } from './dependencies.js';
import { ingestContextSeed } from './ingest.js';
import { invalidateAffectedKnowledge, runKnowledgeIntegrityCheck } from './integrity.js';
import {
  diagnoseRetrievalMiss,
  emptyKnowledgeGapsStore,
  knowledgeGapsToProductEvolutionSeeds,
  readKnowledgeGapsStore,
  recordKnowledgeGap,
  writeKnowledgeGapsStore,
} from './knowledgeGaps.js';
import {
  advanceMemoryPromotion,
  emptyOperationalMemoryStore,
  formatOperationalMemoryForPrompt,
  pruneExpiredOperationalMemory,
  readOperationalMemoryStore,
  recordOperationalMemory,
  retrieveOperationalMemory,
  supersedeOperationalMemory,
  writeOperationalMemoryStore,
} from './operationalMemory.js';
import { routeContext } from './router.js';
import type { LiveMccFact, SeedIndex, SeedSourceConfig } from './types.js';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function mkTmp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-ci-'));
  temps.push(dir);
  return dir;
}

describe('Context Intelligence (I13) — Scenarios A–H', () => {
  it('Scenario A: Context Profile inheritance, employee overrides & scoped crossover', () => {
    const lib = mkTmp();
    let store = emptyContextProfilesStore();
    store = upsertContextProfile(store, {
      ...DEFAULT_TEMPLATE_PROFILES.find((p) => p.targetId === 'writing_partner')!,
      id: 'pos-writer',
      targetKind: 'position',
      targetId: 'pos-writer',
      defaultSeedIds: ['seed-tcc', 'seed-tcl'],
    });
    store = upsertEmployeeContextOverride(store, {
      employeeId: 'emp-writer',
      excludeSeedIds: ['seed-tcl'],
      addSeedIds: ['seed-style'],
      tokenBudgetOverride: 1500,
      updatedAt: '2026-11-14T00:00:00.000Z',
    });
    writeContextProfilesStore(lib, store);

    const loaded = readContextProfilesStore(lib);
    const resolved = resolveEffectiveContextProfile({
      store: loaded,
      employee: {
        id: 'emp-writer',
        positionId: 'pos-writer',
        knowledgeScope: { organization: true, projectIds: ['proj-tcc'], restricted: false },
      },
      templateKey: 'writing_partner',
      assignmentProjectId: 'proj-tcc-ch4',
    });

    expect(resolved.seedIds).toEqual(['seed-tcc', 'seed-style']);
    expect(resolved.excludedSeedIds).toEqual(['seed-tcl']);
    expect(resolved.tokenBudget).toBe(1500);
    expect(resolved.preferredDomains).toContain('03_Literature');
    expect(resolved.projectIds).toContain('proj-tcc-ch4');
    expect(resolved.allowScopeExpansion).toBe(true);
  });

  it('Scenario B & F: Knowledge freshness/integrity, event invalidation, and cross-seed dependencies', async () => {
    const lib = mkTmp();
    const tclDir = path.join(lib, 'seeds', 'tcl');
    const tccDir = path.join(lib, 'seeds', 'tcc');
    fs.mkdirSync(path.join(tclDir, '03_Literature'), { recursive: true });
    fs.mkdirSync(path.join(tccDir, '03_Literature'), { recursive: true });

    fs.writeFileSync(path.join(tclDir, 'MANIFEST.yaml'), 'package: TCL\nversion: "1.2.0"\n');
    fs.writeFileSync(
      path.join(tclDir, '03_Literature', 'TCL_Canon.md'),
      '---\ntitle: TCL Canon\nauthority: fictional_canon\n---\n# Concordat\n\nEV-TCL-10 establishes the Concordat treaty.\n',
    );

    fs.writeFileSync(path.join(tccDir, 'MANIFEST.yaml'), 'package: TCC\nversion: "1.0.0"\n');
    fs.writeFileSync(
      path.join(tccDir, '03_Literature', 'TCC_Story.md'),
      '---\ntitle: TCC Story\nauthority: fictional_canon\n---\n# TCC Chapter 1\n\nProject Routing Refresh is completed in this old note.\n',
    );
    fs.writeFileSync(
      path.join(tccDir, '03_Literature', 'Broken_Draft.md'),
      '---\ntitle: Routing Architecture\nauthority: draft\n---\n# Draft\n\nOld hypothesis.\n',
    );
    fs.mkdirSync(path.join(tccDir, 'knowledge'), { recursive: true });
    fs.writeFileSync(
      path.join(tccDir, 'knowledge', 'relationships.jsonl'),
      JSON.stringify({ id: 'REL-BAD', from_id: 'TCC-1', to_id: 'MISSING-ENT', relation_type: 'depends_on', evidence_ids: [] }),
    );

    const tclCfg: SeedSourceConfig = {
      id: 'seed-tcl',
      title: 'TCL Seed',
      enabled: true,
      sourceType: 'library_dir',
      sourcePath: 'seeds/tcl',
      scope: 'organization',
    };
    const tccCfg: SeedSourceConfig = {
      id: 'seed-tcc',
      title: 'TCC Seed',
      enabled: true,
      sourceType: 'library_dir',
      sourcePath: 'seeds/tcc',
      scope: 'organization',
      dependencies: [{ seedId: 'seed-tcl', versionConstraint: '^1.0.0' }],
    };

    const tclBuilt = await ingestContextSeed({ libraryRoot: lib, config: tclCfg });
    const tccBuilt = await ingestContextSeed({ libraryRoot: lib, config: tccCfg });
    const indices = new Map<string, SeedIndex>([
      [tclCfg.id, tclBuilt.index],
      [tccCfg.id, tccBuilt.index],
    ]);

    // Scenario F: Cross-seed dependency resolution + query in seed-tcc pulls seed-tcl preserving original provenance.
    const depGraph = resolveSeedDependencyGraph({ rootSeedId: 'seed-tcc', configs: [tclCfg, tccCfg], indices });
    expect(depGraph.resolvedSeedIds).toEqual(['seed-tcc', 'seed-tcl']);
    expect(depGraph.missingDependencies).toHaveLength(0);
    expect(depGraph.versionMismatches).toHaveLength(0);

    const crossRoute = routeContext({
      request: { query: 'EV-TCL-10 Concordat treaty', seedIds: ['seed-tcc'], mode: 'focused_lookup' },
      principal: rootPrincipal(),
      configs: [tclCfg, tccCfg],
      indices,
    });
    expect(crossRoute.outcome).toBe('supported');
    expect(crossRoute.delivered[0]?.seedId).toBe('seed-tcl');

    // Circular dependency detection.
    const cycA: SeedSourceConfig = { ...tclCfg, dependencies: [{ seedId: 'seed-tcc' }] };
    const cycRes = resolveSeedDependencyGraph({ rootSeedId: 'seed-tcc', configs: [cycA, tccCfg], indices });
    expect(cycRes.circularChains.length).toBeGreaterThan(0);

    // Scenario B: Knowledge Integrity detects broken link, live contradiction, supersession, and source file drift.
    fs.writeFileSync(path.join(tccDir, '03_Literature', 'TCC_Story.md'), '# TCC Chapter 1\n\nEdited on disk after index.\n');
    const liveFacts: LiveMccFact[] = [
      { id: 'proj-1', title: 'Routing Refresh', summary: 'Active work', sourceRef: 'ip/a/projects/p1.json', sourceKind: 'project', status: 'in_progress' },
      { id: 'dec-1', title: 'Routing Architecture ADR', summary: 'Use adaptive router', sourceRef: 'workforce/decisions/dec-1.json', sourceKind: 'decision', status: 'approved' },
    ];
    const report = runKnowledgeIntegrityCheck({
      libraryRoot: lib,
      configs: [tclCfg, tccCfg],
      indices,
      liveMccFacts: liveFacts,
    });
    expect(report.staleCount).toBeGreaterThan(0);
    expect(report.brokenLinkCount).toBeGreaterThan(0);
    expect(report.contradictionCount).toBeGreaterThan(0);

    const invalidated = invalidateAffectedKnowledge({
      indices,
      changedSubject: 'Routing Architecture',
      changedRef: 'workforce/decisions/dec-1.json',
    });
    expect(invalidated.some((item) => item.relativePath.includes('Broken_Draft.md'))).toBe(true);
  });

  it('Scenario C & G: Persistent Operational Memory continuity, promotion gates & model independence', () => {
    const lib = mkTmp();
    let store = emptyOperationalMemoryStore();
    const first = recordOperationalMemory(store, {
      id: 'mem-1',
      employeeId: 'emp-eng',
      assignmentId: 'task-1',
      projectId: 'proj-1',
      category: 'finding',
      content: 'Branch apply conflict occurs when main touches contracts.ts.',
      sourceRefs: ['apps/desktop/src/main/workforce/engineerWorkspace.ts'],
      confidence: 0.85,
      now: '2026-11-10T00:00:00.000Z',
    });
    store = first.store;
    // Duplicate observation deduplicates rather than creating spam.
    const dup = recordOperationalMemory(store, {
      id: 'mem-1b',
      employeeId: 'emp-eng',
      assignmentId: 'task-1',
      category: 'finding',
      content: 'Branch apply conflict occurs when main touches contracts.ts.',
      sourceRefs: ['git:abc123'],
    });
    expect(dup.deduplicated).toBe(true);
    expect(dup.record.sourceRefs).toContain('git:abc123');
    store = dup.store;

    // Expired memory is pruned cleanly.
    const oldMem = recordOperationalMemory(store, {
      id: 'mem-old',
      employeeId: 'emp-eng',
      category: 'observation',
      content: 'Temporary scratch note',
      sourceRefs: [],
      retentionDays: 1,
      now: '2026-10-01T00:00:00.000Z',
    });
    store = pruneExpiredOperationalMemory(oldMem.store, '2026-11-14T00:00:00.000Z');
    expect(store.memories.find((m) => m.id === 'mem-old')?.stage).toBe('expired');

    // Controlled promotion: observation -> evidence_review -> validated -> promoted (needs humanApproved).
    const rev = advanceMemoryPromotion(store, { memoryId: 'mem-1', targetStage: 'evidence_review' });
    expect(rev.ok).toBe(true);
    if (!rev.ok) return;
    const val = advanceMemoryPromotion(rev.store, { memoryId: 'mem-1', targetStage: 'validated' });
    expect(val.ok).toBe(true);
    if (!val.ok) return;
    expect(advanceMemoryPromotion(val.store, { memoryId: 'mem-1', targetStage: 'promoted', humanApproved: false }).ok).toBe(false);
    const prom = advanceMemoryPromotion(val.store, { memoryId: 'mem-1', targetStage: 'promoted', humanApproved: true });
    expect(prom.ok).toBe(true);
    if (!prom.ok) return;
    store = prom.store;

    writeOperationalMemoryStore(lib, store);
    const reloaded = readOperationalMemoryStore(lib);
    const restored = retrieveOperationalMemory({
      store: reloaded,
      employeeId: 'emp-eng',
      projectId: 'proj-1',
      query: 'contracts.ts branch apply conflict',
    });
    expect(restored[0]?.id).toBe('mem-1');
    expect(formatOperationalMemoryForPrompt(restored)).toContain('contracts.ts');

    const superseded = supersedeOperationalMemory(reloaded, 'mem-1', 'mem-2');
    expect(superseded.memories.find((m) => m.id === 'mem-1')?.stage).toBe('superseded');
  });

  it('Scenario D & H: Knowledge Gap diagnosis, deduplication & Product Evolution seed generation', () => {
    const lib = mkTmp();
    let store = emptyKnowledgeGapsStore();
    const cfg: SeedSourceConfig = {
      id: 'seed-1',
      title: 'Seed 1',
      enabled: true,
      sourceType: 'library_dir',
      sourcePath: 'seeds/s1',
      scope: 'restricted',
      projectIds: ['proj-secret'],
    };

    const diagPerm = diagnoseRetrievalMiss({
      request: { query: 'Explain Protocol 42', allowedDomains: ['06_Ethics'] },
      result: {
        outcome: 'outside_authorised_scope',
        query: 'Explain Protocol 42',
        mode: 'focused_lookup',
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
        metrics: { retrievedCandidates: 0, deliveredCount: 0, retrievedTokensEstimate: 0, deliveredTokensEstimate: 0, tokenBudget: 1000, latencyMs: 1, cacheHit: false },
        reason: 'denied',
      },
      configs: [cfg],
      indices: new Map(),
    });
    expect(diagPerm).toBe('missing_permissions');

    const g1 = recordKnowledgeGap(store, {
      id: 'kg-1',
      description: 'Search index returned empty for valid code module',
      domain: '05_Software',
      diagnosis: 'indexing_failure',
      evidenceRefs: ['run-1'],
      detectionMethod: 'retrieval_miss',
    });
    const g2 = recordKnowledgeGap(g1.store, {
      id: 'kg-2',
      description: 'Search index returned empty for valid code module',
      domain: '05_Software',
      diagnosis: 'indexing_failure',
      evidenceRefs: ['run-2'],
      detectionMethod: 'retrieval_miss',
    });
    expect(g2.deduplicated).toBe(true);
    expect(g2.gap.occurrences).toBe(2);
    store = writeKnowledgeGapsStore(lib, g2.store);
    expect(readKnowledgeGapsStore(lib).gaps).toHaveLength(1);

    const evoSeeds = knowledgeGapsToProductEvolutionSeeds(store.gaps);
    expect(evoSeeds.length).toBeGreaterThan(0);
    expect(evoSeeds[0]?.evidenceKind).toBe('evidence_backed');
  });

  it('Scenario E: Context Seed Compiler produces reproducible, safe folder & ZIP exports that re-import cleanly', async () => {
    const lib = mkTmp();
    const srcDir = path.join(lib, 'seeds', 'src');
    fs.mkdirSync(path.join(srcDir, '02_Research'), { recursive: true });
    fs.writeFileSync(path.join(srcDir, '02_Research', 'Note.md'), '# Canon Note\n\nReproducible compiled content.\n');
    // Secret file must never be exported!
    fs.writeFileSync(path.join(srcDir, '.env'), 'SECRET_KEY=do_not_export\n');

    const cfg: SeedSourceConfig = {
      id: 'src',
      title: 'Source Seed',
      enabled: true,
      sourceType: 'library_dir',
      sourcePath: 'seeds/src',
      scope: 'organization',
    };
    const built = await ingestContextSeed({ libraryRoot: lib, config: cfg });
    const indices = new Map([[cfg.id, built.index]]);

    const preview = previewContextSeedCompilation({
      libraryRoot: lib,
      request: {
        packageId: 'compiled-demo',
        title: 'Compiled Demo',
        profile: 'scoped',
        dependencyStrategy: 'self_contained',
        outputFormat: 'zip',
        outputPath: path.join(lib, 'out', 'demo.zip'),
        sourceSeedIds: ['src'],
        deterministicTimestamp: '2026-11-14T00:00:00.000Z',
      },
      principal: rootPrincipal(),
      configs: [cfg],
      indices,
      liveMccFacts: [
        { id: 't1', title: 'Public Task', summary: 'Allowed', sourceRef: 'tasks/t1.json', sourceKind: 'task', status: 'active' },
        { id: 't2', title: 'Secret Task', summary: 'Denied', sourceRef: 'tasks/t2.json', sourceKind: 'task', projectId: 'proj-secret' },
      ],
    });
    expect(preview.ok).toBe(true);
    expect(preview.includedFiles.some((f) => f.relativePath.includes('.env'))).toBe(false);

    // Build deterministic ZIP twice -> byte-identical output.
    const zipPath1 = path.join(lib, 'out', 'demo-1.zip');
    const zipPath2 = path.join(lib, 'out', 'demo-2.zip');
    const commonReq = {
      packageId: 'compiled-demo',
      title: 'Compiled Demo',
      profile: 'scoped' as const,
      dependencyStrategy: 'self_contained' as const,
      outputFormat: 'zip' as const,
      sourceSeedIds: ['src'],
      deterministicTimestamp: '2026-11-14T00:00:00.000Z',
    };
    const restrictedPrincipal = principalFromEmployee('emp', { organization: true, projectIds: ['proj-public'], restricted: false }, []);
    const res1 = compileContextSeed({
      libraryRoot: lib,
      request: { ...commonReq, outputPath: zipPath1 },
      principal: restrictedPrincipal,
      configs: [cfg],
      indices,
      liveMccFacts: [
        { id: 't1', title: 'Public Task', summary: 'Allowed', sourceRef: 'tasks/t1.json', sourceKind: 'task', status: 'active' },
        { id: 't2', title: 'Secret Task', summary: 'Denied', sourceRef: 'tasks/t2.json', sourceKind: 'task', projectId: 'proj-secret' },
      ],
    });
    const res2 = compileContextSeed({
      libraryRoot: lib,
      request: { ...commonReq, outputPath: zipPath2 },
      principal: restrictedPrincipal,
      configs: [cfg],
      indices,
      liveMccFacts: [
        { id: 't1', title: 'Public Task', summary: 'Allowed', sourceRef: 'tasks/t1.json', sourceKind: 'task', status: 'active' },
        { id: 't2', title: 'Secret Task', summary: 'Denied', sourceRef: 'tasks/t2.json', sourceKind: 'task', projectId: 'proj-secret' },
      ],
    });
    expect(res1.ok && res2.ok).toBe(true);
    if (!res1.ok || !res2.ok) return;
    expect(res1.validated).toBe(true);
    expect(Buffer.compare(fs.readFileSync(res1.outputPath), fs.readFileSync(res2.outputPath))).toBe(0);

    // Re-import the compiled ZIP and query it cleanly.
    const reCfg: SeedSourceConfig = {
      id: 'reimported',
      title: 'Reimported',
      enabled: true,
      sourceType: 'external_zip',
      sourcePath: res1.outputPath,
      scope: 'organization',
    };
    const reBuilt = await ingestContextSeed({ libraryRoot: lib, config: reCfg });
    const reQuery = routeContext({
      request: { query: 'Reproducible compiled content', mode: 'focused_lookup' },
      principal: rootPrincipal(),
      configs: [reCfg],
      indices: new Map([[reCfg.id, reBuilt.index]]),
    });
    expect(reQuery.outcome).toBe('supported');
    expect(reQuery.delivered[0]?.text).toContain('Reproducible compiled content');

    // Compact orientation profile stays minimal.
    const compactOut = path.join(lib, 'out', 'compact-folder');
    const compactRes = compileContextSeed({
      libraryRoot: lib,
      request: {
        packageId: 'compact-demo',
        title: 'Compact Demo',
        profile: 'compact_orientation',
        dependencyStrategy: 'referenced',
        outputFormat: 'folder',
        outputPath: compactOut,
        orgBriefMarkdown: 'We build local-first tools.',
      },
      principal: rootPrincipal(),
      configs: [cfg],
      indices,
    });
    expect(compactRes.ok).toBe(true);
    if (compactRes.ok) {
      expect(fs.existsSync(path.join(compactOut, 'START_HERE.md'))).toBe(true);
      expect(compactRes.validated).toBe(true);
    }
  });
});
