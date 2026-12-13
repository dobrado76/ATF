import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { principalFromEmployee, rootPrincipal } from '../wiki/access.js';
import {
  CONTEXT_SEED_LOOP_SYSTEM,
  CONTEXT_SEED_TOOL_NAMES,
  executeContextSeedTool,
  runToolLoop,
} from '../workforce/assignmentLoop.js';
import { runContextSeedBenchmark } from './benchmark.js';
import { readSeedConfig, readSeedIndex, upsertSeedConfig, writeSeedIndex } from './config.js';
import { exportLibraryToContextSeed } from './exportSeed.js';
import { buildContextSeedWikiGrasp } from './wikiGrasp.js';
import { inspectSeedGraphView, prewarmLexicalCaches, routeContext, ContextQueryCache, expandContextPassage, formatContextRouteForPrompt } from './router.js';
import { ingestContextSeed, validateSeedSource } from './ingest.js';
import { readSafeZipArchive, sanitizeArchivePath } from './zipReader.js';
import type { BenchmarkQueryCase, LiveMccFact, SeedIndex, SeedSourceConfig } from './types.js';

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function mkTmp(prefix = 'mmg-seed-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

/** Build a valid minimal stored/deflated ZIP file in memory for testing folder vs ZIP equivalence & security. */
function buildZipBuffer(files: Array<{ name: string; content: Buffer | string; deflate?: boolean; externalAttrs?: number }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const raw = Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content, 'utf8');
    const compressed = file.deflate ? zlib.deflateRawSync(raw) : raw;
    const method = file.deflate ? 8 : 0;
    const nameBuf = Buffer.from(file.name, 'utf8');

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4); // Unix creator
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt32LE(file.externalAttrs ?? 0, 38);
    central.writeUInt32LE(offset, 42);

    localParts.push(local, nameBuf, compressed);
    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + compressed.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function seedFixtureFiles(): Array<{ name: string; content: string | Buffer }> {
  return [
    {
      name: 'MANIFEST.yaml',
      content: 'package: Fixture-Seed\nversion: "1.0"\n',
    },
    {
      name: '02_Research/TR-002.md',
      content: [
        '---',
        'title: TR-002 Formal Agency',
        'authority: published_research',
        'version: "1.2"',
        '---',
        '# Agency Depth',
        '',
        'Agency Depth measures effective causal control across hierarchical decision boundaries.',
        '',
        '## Disclosure-Stable Prediction',
        '',
        'Disclosure-Stable Prediction (DSP) holds when predictions remain invariant under honest disclosure of the predictor.',
      ].join('\n'),
    },
    {
      name: '02_Research/TR-002-draft-old.md',
      content: [
        '---',
        'title: TR-002 Early Draft',
        'authority: superseded',
        'version: "0.1"',
        '---',
        '# Old Agency Depth Draft',
        '',
        'Agency Depth was briefly equated with token count in an early superseded note.',
      ].join('\n'),
    },
    {
      name: '03_Literature/TCC_Overview.md',
      content: [
        '---',
        'title: The Caldwell Chronicle',
        'authority: fictional_canon',
        '---',
        '# TCC Overview',
        '',
        'TCC follows the Caldwell family after the Concordat and links to the earlier TCL Concordat event (EV-TCL-01).',
      ].join('\n'),
    },
    {
      name: '03_Literature/TCL_Events.md',
      content: [
        '---',
        'title: The Caldwell Legacy',
        'authority: fictional_canon',
        '---',
        '# Concordat Event',
        '',
        'EV-TCL-01 records the founding Concordat treaty referenced by TCC.',
      ].join('\n'),
    },
    {
      name: '03_Literature/TOA_Notes.md',
      content: [
        '---',
        'title: Towers of Ascendancy',
        'authority: fictional_canon',
        '---',
        '# TOA Secret Arc',
        '',
        'TOA-999 contains unrelated Towers of Ascendancy arc notes that must stay excluded when TOA is prohibited.',
      ].join('\n'),
    },
    {
      name: '05_Software/MCC_Status.md',
      content: [
        '---',
        'title: MCC Release Snapshot',
        'authority: draft',
        '---',
        '# Control Centre Status',
        '',
        'Project Calendar Sync is listed as completed in this archival seed snapshot.',
      ].join('\n'),
    },
    {
      name: 'knowledge/entities.jsonl',
      content: [
        JSON.stringify({ id: 'R02', label: 'TR-002 Agency Depth', type: 'report', domain: '02_Research', summary: 'Formal agency depth relation', evidence_ids: ['EV-R02-1'] }),
        JSON.stringify({ id: 'TCC-01', label: 'TCC Chronicle', type: 'book', domain: '03_Literature', summary: 'Caldwell Chronicle arc', evidence_ids: ['EV-TCC-1'] }),
        JSON.stringify({ id: 'TCL-01', label: 'TCL Concordat', type: 'book', domain: '03_Literature', summary: 'Founding Concordat event', evidence_ids: ['EV-TCL-01'] }),
      ].join('\n'),
    },
    {
      name: 'knowledge/relationships.jsonl',
      content: JSON.stringify({
        id: 'REL-100',
        from_id: 'TCC-01',
        to_id: 'TCL-01',
        relation_type: 'depends_on',
        support_status: 'documented',
        evidence_ids: ['EV-TCC-1'],
        note: 'TCC directly references the TCL Concordat.',
      }),
    },
    {
      name: 'knowledge/evidence.jsonl',
      content: [
        JSON.stringify({ id: 'EV-R02-1', source_id: 'TR-002', locator: 'Section 2', support_kind: 'source-statement', summary: 'Agency Depth formal definition.' }),
        JSON.stringify({ id: 'EV-TCL-01', source_id: 'TCL', locator: 'Chapter 1', support_kind: 'source-statement', summary: 'Concordat signed prior to TCC.' }),
      ].join('\n'),
    },
    {
      name: 'scripts/do_not_run.png',
      content: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    },
  ];
}

describe('ZIP safety & Folder vs ZIP equivalence (Scenario A)', () => {
  it('rejects path traversal and symlinks in archives', () => {
    expect(sanitizeArchivePath('../evil.txt').ok).toBe(false);
    expect(sanitizeArchivePath('/etc/passwd').ok).toBe(false);

    const tmp = mkTmp();
    const traversalZip = path.join(tmp, 'bad.zip');
    fs.writeFileSync(traversalZip, buildZipBuffer([{ name: '../../escape.md', content: 'nope' }]));
    expect(() => readSafeZipArchive(traversalZip)).toThrow(/Path traversal/);

    const symlinkZip = path.join(tmp, 'sym.zip');
    fs.writeFileSync(symlinkZip, buildZipBuffer([{ name: 'link.md', content: '/etc/hosts', externalAttrs: (0o120000 << 16) >>> 0 }]));
    expect(() => readSafeZipArchive(symlinkZip)).toThrow(/symlink/i);

    const bombZip = path.join(tmp, 'bomb.zip');
    fs.writeFileSync(bombZip, buildZipBuffer([{ name: 'huge.txt', content: 'A'.repeat(20_000), deflate: true }]));
    expect(() => readSafeZipArchive(bombZip, { maxCompressionRatio: 5 })).toThrow(/ratio/i);
  });

  it('ingests directory and wrapped ZIP into equivalent logical models and retrieval results', async () => {
    const lib = mkTmp();
    const dirSeed = path.join(lib, 'seeds', 'fixture-dir');
    const files = seedFixtureFiles();
    for (const file of files) {
      const target = path.join(dirSeed, file.name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file.content);
    }

    const zipFile = path.join(lib, 'seeds', 'fixture.zip');
    fs.writeFileSync(zipFile, buildZipBuffer(files.map((f) => ({ name: `WrapperRoot/${f.name}`, content: f.content, deflate: true }))));

    const dirCfg: SeedSourceConfig = {
      id: 'seed-dir',
      title: 'Dir Seed',
      enabled: true,
      sourceType: 'library_dir',
      sourcePath: 'seeds/fixture-dir',
      scope: 'organization',
    };
    const zipCfg: SeedSourceConfig = {
      id: 'seed-zip',
      title: 'Zip Seed',
      enabled: true,
      sourceType: 'library_zip',
      sourcePath: 'seeds/fixture.zip',
      scope: 'organization',
    };

    const dirVal = validateSeedSource({ libraryRoot: lib, config: dirCfg });
    const zipVal = validateSeedSource({ libraryRoot: lib, config: zipCfg });
    expect(dirVal.ok && zipVal.ok).toBe(true);
    expect(dirVal.supportedFiles).toBe(zipVal.supportedFiles);
    expect(dirVal.unsupportedFiles).toEqual(zipVal.unsupportedFiles);

    const dirIngest = await ingestContextSeed({ libraryRoot: lib, config: dirCfg });
    const zipIngest = await ingestContextSeed({ libraryRoot: lib, config: zipCfg });
    expect(dirIngest.index.sourceHash).toBe(zipIngest.index.sourceHash);
    expect(dirIngest.index.documents.map((d) => d.relativePath)).toEqual(zipIngest.index.documents.map((d) => d.relativePath));
    expect(dirIngest.index.entities.length).toBe(zipIngest.index.entities.length);
    expect(dirIngest.index.relationships.length).toBe(zipIngest.index.relationships.length);

    const principal = rootPrincipal();
    const resDir = routeContext({
      request: { query: 'What is Disclosure-Stable Prediction in TR-002?', mode: 'focused_lookup' },
      principal,
      configs: [dirCfg],
      indices: new Map([[dirCfg.id, dirIngest.index]]),
    });
    const resZip = routeContext({
      request: { query: 'What is Disclosure-Stable Prediction in TR-002?', mode: 'focused_lookup' },
      principal,
      configs: [zipCfg],
      indices: new Map([[zipCfg.id, zipIngest.index]]),
    });
    expect(resDir.outcome).toBe('supported');
    expect(resZip.outcome).toBe('supported');
    expect(resDir.delivered[0]?.relativePath).toBe(resZip.delivered[0]?.relativePath);
    expect(resDir.delivered[0]?.text).toBe(resZip.delivered[0]?.text);
  });
});

describe('Context Router scenarios B, C, D, E, G, H, permissions, benchmark & workforce loop', () => {
  it('handles Scenarios B, C, D, E, G, permissions, benchmark, export, and agent tool loop', async () => {
    const lib = mkTmp();
    const dirSeed = path.join(lib, 'seeds', 'fixture');
    for (const file of seedFixtureFiles()) {
      const target = path.join(dirSeed, file.name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file.content);
    }

    const cfg: SeedSourceConfig = {
      id: 'fixture',
      title: 'Fixture Seed',
      enabled: true,
      sourceType: 'library_dir',
      sourcePath: 'seeds/fixture',
      scope: 'organization',
      authorityPriority: 2,
    };
    const restrictedCfg: SeedSourceConfig = {
      id: 'secret-seed',
      title: 'Restricted Secret Seed',
      enabled: true,
      sourceType: 'library_dir',
      sourcePath: 'seeds/fixture',
      scope: 'restricted',
      projectIds: ['proj-secret'],
    };

    upsertSeedConfig(lib, cfg);
    upsertSeedConfig(lib, restrictedCfg);
    expect(readSeedConfig(lib).seeds).toHaveLength(2);

    const built = await ingestContextSeed({ libraryRoot: lib, config: cfg });
    writeSeedIndex(lib, built.index);
    expect(readSeedIndex(lib, cfg.id)?.stats.documentCount).toBe(built.index.stats.documentCount);

    const indices = new Map<string, SeedIndex>([[cfg.id, built.index]]);
    const configs = [cfg, restrictedCfg];
    const orgPrincipal = principalFromEmployee('emp-1', { organization: true, projectIds: [], restricted: false }, []);
    const cache = new ContextQueryCache();

    // Scenario B: Scoped fiction research (TCC without TOA, controlled crossover to TCL).
    const scenB = routeContext({
      request: {
        query: 'How does TCC relate to the TCL Concordat?',
        mode: 'contextual_research',
        allowedDomains: ['03_Literature'],
        prohibitedDomains: ['TOA'],
        allowScopeExpansion: true,
      },
      principal: orgPrincipal,
      configs,
      indices,
      queryCache: cache,
    });
    expect(scenB.outcome).toBe('supported');
    expect(scenB.delivered.some((d) => d.relativePath.includes('TOA'))).toBe(false);
    expect(scenB.delivered.some((d) => d.text.includes('Concordat'))).toBe(true);

    // Scenario C: Precise scientific definition prefers published TR-002 over superseded draft.
    const scenC = routeContext({
      request: { query: 'Define Agency Depth and Disclosure-Stable Prediction in TR-002', mode: 'focused_lookup' },
      principal: orgPrincipal,
      configs,
      indices,
    });
    expect(scenC.outcome).toBe('supported');
    expect(scenC.delivered[0]?.relativePath).toBe('02_Research/TR-002.md');
    expect(scenC.delivered[0]?.authority).toBe('published_research');

    // Scenario D: Live MCC status overrides older seed snapshot and surfaces conflict.
    const liveFacts: LiveMccFact[] = [{
      id: 'proj-cal',
      title: 'Calendar Sync',
      summary: 'Calendar Sync is currently in_progress in MCC.',
      sourceRef: 'ip/x/projects/calendar-sync.json',
      sourceKind: 'project',
      status: 'in_progress',
    }];
    const scenD = routeContext({
      request: { query: 'Is project Calendar Sync completed?', mode: 'contextual_research' },
      principal: orgPrincipal,
      configs,
      indices,
      liveMccFacts: liveFacts,
    });
    expect(scenD.outcome).toBe('conflicting_evidence');
    expect(scenD.liveMccFacts[0]?.status).toBe('in_progress');
    expect(scenD.conflicts.length).toBeGreaterThan(0);

    // Scenario E: Missing evidence never fabricates facts.
    const scenE = routeContext({
      request: { query: 'What is the quantum flux constant in TR-999?', mode: 'focused_lookup' },
      principal: orgPrincipal,
      configs,
      indices,
    });
    expect(scenE.outcome).toBe('insufficient_evidence');
    expect(scenE.delivered).toHaveLength(0);

    // Permission check: unprivileged principal asking specifically for restricted seed gets outside_authorised_scope.
    const restrictedHit = routeContext({
      request: { query: 'Agency Depth', seedIds: ['secret-seed'] },
      principal: orgPrincipal,
      configs,
      indices: new Map([[cfg.id, built.index], [restrictedCfg.id, built.index]]),
    });
    expect(restrictedHit.outcome).toBe('outside_authorised_scope');
    expect(restrictedHit.delivered).toHaveLength(0);

    // Scenario G: Incremental update reuses unchanged documents and updates modified doc.
    fs.writeFileSync(
      path.join(dirSeed, '02_Research/TR-002.md'),
      '# Agency Depth\n\nUpdated incremental definition: Agency Depth v2.',
    );
    const inc = await ingestContextSeed({ libraryRoot: lib, config: cfg, previousIndex: built.index });
    expect(inc.reusedDocuments).toBeGreaterThan(0);
    expect(inc.rebuiltDocuments).toBe(1);
    const afterUpdate = routeContext({
      request: { query: 'Updated incremental definition Agency Depth v2', mode: 'focused_lookup' },
      principal: orgPrincipal,
      configs,
      indices: new Map([[cfg.id, inc.index]]),
      queryCache: cache,
    });
    expect(afterUpdate.delivered[0]?.text).toContain('Agency Depth v2');
    // Second identical query hits ContextQueryCache.
    const cachedHit = routeContext({
      request: { query: 'Updated incremental definition Agency Depth v2', mode: 'focused_lookup' },
      principal: orgPrincipal,
      configs,
      indices: new Map([[cfg.id, inc.index]]),
      queryCache: cache,
    });
    expect(cachedHit.metrics.cacheHit).toBe(true);

    // PDF extraction preserves page locators.
    const pdfDir = mkTmp();
    fs.writeFileSync(path.join(pdfDir, 'manual.pdf'), Buffer.from('%PDF-1.4'));
    const pdfBuilt = await ingestContextSeed({
      libraryRoot: lib,
      config: { id: 'pdf-seed', title: 'PDF Seed', enabled: true, sourceType: 'external_dir', sourcePath: pdfDir, scope: 'organization' },
      extractPdfFn: async () => ({
        text: 'Alpha section on page one.\n\f\nBeta section on page two with Process Sovereignty.',
        mediaType: 'application/pdf',
        locators: [{ kind: 'page', label: 'page 1', page: 1 }, { kind: 'page', label: 'page 2', page: 2 }],
      }),
    });
    const pdfRoute = routeContext({
      request: { query: 'Process Sovereignty beta', mode: 'focused_lookup' },
      principal: orgPrincipal,
      configs: [{ id: 'pdf-seed', title: 'PDF Seed', enabled: true, sourceType: 'external_dir', sourcePath: pdfDir, scope: 'organization' }],
      indices: new Map([['pdf-seed', pdfBuilt.index]]),
    });
    expect(pdfRoute.delivered[0]?.page).toBe(2);

    // Passage expansion + graph view.
    const expanded = expandContextPassage({
      passageId: afterUpdate.delivered[0]!.passageId,
      principal: orgPrincipal,
      configs,
      indices: new Map([[cfg.id, inc.index]]),
    });
    expect(expanded.ok).toBe(true);
    const graphView = inspectSeedGraphView({
      indices: [inc.index],
      principal: orgPrincipal,
      configs,
      query: 'TCC-01',
    });
    expect(graphView.relationships.some((r) => r.id === 'REL-100')).toBe(true);

    // Compact Wiki grasp generation preserves counts, domains, entities, and retrieval instructions.
    const grasp = buildContextSeedWikiGrasp({ config: cfg, index: inc.index });
    expect(grasp.relativePath).toBe('research/Context-Seed-fixture.md');
    expect(grasp.markdown).toContain('searchContextSeeds');
    expect(grasp.markdown).toContain('REL-100');

    // Benchmark report.
    const cases: BenchmarkQueryCase[] = [
      { id: 'c1', category: 'exact_id', query: 'EV-TCL-01 Concordat', mode: 'focused_lookup', expectedOutcome: 'supported', expectedRefs: ['03_Literature/TCL_Events.md'] },
      { id: 'c2', category: 'missing_info', query: 'TR-999 flux constant', mode: 'focused_lookup', expectedOutcome: 'insufficient_evidence', expectedRefs: [] },
      { id: 'c3', category: 'canon_boundary', query: 'TCC relation to TCL', mode: 'contextual_research', expectedOutcome: 'supported', expectedRefs: ['03_Literature'], forbiddenRefs: ['TOA-999'], prohibitedDomains: ['TOA'] },
      { id: 'c4', category: 'coverage', query: 'Caldwell', mode: 'coverage_verification', expectedOutcome: 'supported', expectedRefs: ['03_Literature'] },
    ];
    const report = runContextSeedBenchmark({
      seedId: cfg.id,
      configs,
      indices: new Map([[cfg.id, inc.index]]),
      principal: orgPrincipal,
      cases,
    });
    expect(report.summary.forbiddenLeaks).toBe(0);
    expect(report.summary.outcomeAccuracy).toBe(1);
    expect(report.cases.find((c) => c.id === 'c4')?.coverageRatio).toBe(1);

    // Export foundation respects principal scope.
    const exportDir = path.join(lib, 'exported-seed');
    const exported = exportLibraryToContextSeed({
      targetDir: exportDir,
      packageName: 'Exported-Test',
      principal: orgPrincipal,
      facts: [
        ...liveFacts,
        { id: 'secret-task', title: 'Secret', summary: 'Private', sourceRef: 'x', sourceKind: 'task', projectId: 'proj-secret' },
      ],
    });
    expect(exported.exportedFacts).toBe(1);
    expect(fs.existsSync(path.join(exportDir, 'MANIFEST.yaml'))).toBe(true);

    // Workforce runToolLoop answers a scoped question via Context Seed tools without dumping the seed.
    let turn = 0;
    const loop = await runToolLoop({
      system: CONTEXT_SEED_LOOP_SYSTEM,
      user: 'Answer: What does EV-TCL-01 record?',
      view: { pages: [], sources: [], extracted: new Map() },
      principal: orgPrincipal,
      extraTools: new Set(CONTEXT_SEED_TOOL_NAMES),
      runExtraTool: async (req) => executeContextSeedTool(
        { configs, indices: new Map([[cfg.id, inc.index]]), liveMccFacts: liveFacts },
        orgPrincipal,
        req,
      ),
      complete: async (messages) => {
        turn += 1;
        if (turn === 1) {
          return { ok: true, text: JSON.stringify({ tool: 'searchContextSeeds', query: 'EV-TCL-01 Concordat', mode: 'focused_lookup', tokenBudget: 600 }) };
        }
        const last = messages.at(-1)?.content ?? '';
        expect(last).toContain('Concordat');
        return { ok: true, text: JSON.stringify({ answer: 'EV-TCL-01 records the founding Concordat treaty referenced by TCC.', citations: ['fixture:03_Literature/TCL_Events.md'] }) };
      },
    });
    expect(loop.ok).toBe(true);
    if (loop.ok) expect(loop.answer).toContain('EV-TCL-01');
  });

  it('Scenario H: scales to thousands of documents/passages within bounded token budgets', async () => {
    const lib = mkTmp();
    const largeDir = path.join(lib, 'large-seed');
    fs.mkdirSync(largeDir, { recursive: true });
    for (let i = 0; i < 1200; i += 1) {
      const domain = i % 2 === 0 ? '01_Alpha' : '02_Beta';
      const target = path.join(largeDir, domain, `doc_${i}.md`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, `# Doc ${i}\n\n${i === 777 ? 'Needle token OMEGA-777 lives here.' : `Standard entry number ${i} in domain ${domain}.`}`);
    }
    const cfg: SeedSourceConfig = {
      id: 'large',
      title: 'Large Seed',
      enabled: true,
      sourceType: 'library_dir',
      sourcePath: 'large-seed',
      scope: 'organization',
    };
    const built = await ingestContextSeed({ libraryRoot: lib, config: cfg });
    expect(built.index.stats.documentCount).toBe(1200);
    const lexicalCache = prewarmLexicalCaches([built.index]);
    const routed = routeContext({
      request: { query: 'OMEGA-777', mode: 'focused_lookup', tokenBudget: 500 },
      principal: rootPrincipal(),
      configs: [cfg],
      indices: new Map([[cfg.id, built.index]]),
      lexicalCache,
    });
    expect(routed.outcome).toBe('supported');
    expect(routed.delivered[0]?.text).toContain('OMEGA-777');
    expect(routed.metrics.deliveredTokensEstimate).toBeLessThanOrEqual(500);
    expect(formatContextRouteForPrompt(routed, 800).length).toBeLessThanOrEqual(802);
  }, 30_000);

  // Large real seed: under a full suite this can exceed vitest's 5s default.
  const realSeedFolder = 'F:\\Sites-MMG\\MMG-Context-Seed\\workspace\\MMG-Context-Seed-v1.0';
  const realSeedZip = 'F:\\Sites-MMG\\MMG-Context-Seed\\workspace\\MMG-Context-Seed-v1.0.zip';
  const hasRealSeed =
    fs.existsSync(realSeedFolder) && fs.existsSync(realSeedZip);

  it.skipIf(!hasRealSeed)(
    'integrates with real F:\\Sites-MMG\\MMG-Context-Seed folder and ZIP when present',
    async () => {
      const lib = mkTmp();
      const dirCfg: SeedSourceConfig = {
        id: 'mmg-folder',
        title: 'MMG Seed Folder',
        enabled: true,
        sourceType: 'external_dir',
        sourcePath: realSeedFolder,
        scope: 'organization',
      };
      const zipCfg: SeedSourceConfig = {
        id: 'mmg-zip',
        title: 'MMG Seed ZIP',
        enabled: true,
        sourceType: 'external_zip',
        sourcePath: realSeedZip,
        scope: 'organization',
      };

      const dirBuilt = await ingestContextSeed({ libraryRoot: lib, config: dirCfg });
      const zipBuilt = await ingestContextSeed({ libraryRoot: lib, config: zipCfg });

      expect(dirBuilt.index.stats.entityCount).toBeGreaterThanOrEqual(90);
      expect(dirBuilt.index.stats.relationshipCount).toBeGreaterThanOrEqual(60);
      expect(dirBuilt.index.stats.evidenceCount).toBeGreaterThanOrEqual(6000);
      expect(zipBuilt.index.stats.entityCount).toBe(dirBuilt.index.stats.entityCount);
      expect(zipBuilt.index.stats.relationshipCount).toBe(dirBuilt.index.stats.relationshipCount);

      const routed = routeContext({
        request: {
          query: 'What is Disclosure-Stable Prediction and Process Sovereignty in TR-002?',
          mode: 'focused_lookup',
          tokenBudget: 1400,
        },
        principal: rootPrincipal(),
        configs: [dirCfg],
        indices: new Map([[dirCfg.id, dirBuilt.index]]),
      });
      expect(routed.outcome).toBe('supported');
      expect(routed.metrics.deliveredTokensEstimate).toBeLessThanOrEqual(1400);
      expect(routed.delivered.some((d) => /disclosure-stable|process sovereignty|agency depth/i.test(d.text))).toBe(true);
    },
    60_000,
  );
});

describe('derived content never outranks authoritative sources', () => {
  it('ranks published research above marketing copy and AI output on the same topic', async () => {
    const lib = mkTmp();
    const seed = path.join(lib, 'seeds', 'derived');
    const files: Record<string, string> = {
      '02_Research/TR-002.md': '---\nauthority: published_research\n---\n# Agency Depth\n\nAgency Depth measures effective causal control across decision boundaries.',
      'marketing/launch-post.md': '# Agency Depth\n\nAgency Depth Agency Depth: the breakthrough measure of Agency Depth everyone needs. Agency Depth changes everything.',
      'notes/summary.md': '---\nauthority: ai_generated\n---\n# Agency Depth\n\nAgency Depth Agency Depth is probably about how deep agency goes. Agency Depth.',
    };
    for (const [name, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(seed, name)), { recursive: true });
      fs.writeFileSync(path.join(seed, name), content);
    }
    const cfg: SeedSourceConfig = { id: 'derived', title: 'Derived', enabled: true, sourceType: 'library_dir', sourcePath: 'seeds/derived', scope: 'organization' };
    const built = await ingestContextSeed({ libraryRoot: lib, config: cfg });
    const authorityOf = (rel: string) => built.index.documents.find((d) => d.relativePath === rel)?.authority;
    expect(authorityOf('marketing/launch-post.md')).toBe('marketing_material');
    expect(authorityOf('notes/summary.md')).toBe('ai_generated');

    const routed = routeContext({
      request: { query: 'What is Agency Depth?', mode: 'focused_lookup' },
      principal: rootPrincipal(),
      configs: [cfg],
      indices: new Map([[cfg.id, built.index]]),
    });
    expect(routed.delivered[0]?.relativePath).toBe('02_Research/TR-002.md');
  });
});
