/**
 * Cross-system scenario & acceptance test for Iteration 47:
 * Knowledge Foundations & Engineering Intelligence (Parts P1–P9 & P11).
 * Deterministic, zero paid AI inference, zero external publishing.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  KNOWLEDGE_FOUNDATIONS_TOOL_NAMES,
  executeKnowledgeFoundationsTool,
} from '@mmg/domain/agentSurfaces';
import {
  analyzeKnowledgeChangeImpact,
  buildPostWorkLessonMarkdown,
  buildTicketDependencyGraph,
  buildWorkEngineRequestFromSdlc,
  bundledKnowledgePackages,
  checkDecisionsAndLessons,
  createAdrMarkdown,
  decomposeSpecificationToTickets,
  detectStaleKnowledge,
  draftEngineeringSpecification,
  emptyKnowledgePackageInstallStore,
  evaluateReviewFindings,
  evaluateSpecificationQuality,
  exportKnowledgePackageToDirectory,
  extractBusinessGlossaryFromSeed,
  filesForBundledPackage,
  importKnowledgePackageFromDirectory,
  installKnowledgePackage,
  interrogateSdlcIdea,
  mayInstallKnowledgePackage,
  packageInstallDir,
  packageOverridesDir,
  planStandardsCompliance,
  recommendEngineeringPatterns,
  retrieveKnowledgeForTask,
  runKnowledgeFoundationsBenchmark,
  searchInstalledKnowledge,
  writeKnowledgePackageInstallStore,
} from '@mmg/domain/knowledgePackages';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function installAllForBusiness(libraryRoot: string, businessId: string, now = '2026-11-24T00:00:00.000Z') {
  const packs = bundledKnowledgePackages();
  let store = emptyKnowledgePackageInstallStore(now);
  const order = [
    'business-domain-glossary',
    'software-engineering-glossary',
    'implementation-standards',
    'engineering-patterns',
    'software-development-lifecycle',
    'engineering-decisions-lessons',
  ];
  const installed: string[] = [];
  for (const slug of order) {
    const manifest = packs.find((p) => p.slug === slug)!;
    const allowed = mayInstallKnowledgePackage({ libraryBusinessId: businessId, manifest });
    if (!allowed.ok) continue;
    const res = installKnowledgePackage({
      libraryRoot,
      manifest,
      files: filesForBundledPackage(slug),
      store,
      available: packs,
      now,
      libraryBusinessId: businessId,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      store = res.store;
      installed.push(slug);
    }
  }
  writeKnowledgePackageInstallStore(libraryRoot, store);
  return { store, installed };
}

describe('Iteration 47 — Knowledge Foundations & Engineering Intelligence (P1–P9, P11)', () => {
  it('P1 + K9: exports and imports a Markdown knowledge package idempotently without duplicates', () => {
    const rootA = makeTempDir('bcc-i47-p1-src-');
    const exportDir = makeTempDir('bcc-i47-p1-exp-');
    const rootB = makeTempDir('bcc-i47-p1-dst-');
    try {
      installAllForBusiness(rootA, 'MMG');
      const exp = exportKnowledgePackageToDirectory({
        libraryRoot: rootA,
        slug: 'software-engineering-glossary',
        destinationDir: exportDir,
      });
      expect(exp.ok).toBe(true);
      if (!exp.ok) return;
      expect(exp.fileCount).toBeGreaterThan(100);

      const first = importKnowledgePackageFromDirectory({
        libraryRoot: rootB,
        sourceDir: exp.exportedPath,
        available: bundledKnowledgePackages(),
        now: '2026-11-24T00:00:00.000Z',
        libraryBusinessId: 'ACME',
      });
      expect(first.ok).toBe(true);
      if (!first.ok) return;
      expect(first.unchanged).toBe(false);

      // Second identical import must be idempotent (zero duplicate notes, unchanged=true)
      const second = importKnowledgePackageFromDirectory({
        libraryRoot: rootB,
        sourceDir: exp.exportedPath,
        available: bundledKnowledgePackages(),
        now: '2026-11-24T00:01:00.000Z',
        libraryBusinessId: 'ACME',
      });
      expect(second.ok).toBe(true);
      if (!second.ok) return;
      expect(second.unchanged).toBe(true);
    } finally {
      fs.rmSync(rootA, { recursive: true, force: true });
      fs.rmSync(exportDir, { recursive: true, force: true });
      fs.rmSync(rootB, { recursive: true, force: true });
    }
  }, 30_000);

  it('P2 + P9: enforces multi-business isolation, keeps overrides isolated, and protects local edits on updates', () => {
    const mmgLib = makeTempDir('bcc-i47-mmg-');
    const acmeLib = makeTempDir('bcc-i47-acme-');
    try {
      const mmg = installAllForBusiness(mmgLib, 'MMG');
      const acme = installAllForBusiness(acmeLib, 'ACME');

      expect(mmg.installed).toContain('business-domain-glossary');
      expect(acme.installed).not.toContain('business-domain-glossary');
      expect(acme.installed).toContain('software-engineering-glossary');

      // Zero MMG business glossary leakage into ACME library
      const acmeEntries = searchInstalledKnowledge(acmeLib, { query: 'PASD' });
      expect(acmeEntries.some((e) => e.id.startsWith('mmg.glossary.'))).toBe(false);

      // Local override in ACME does not mutate canonical pack or leak to MMG
      const canonical = path.join(packageInstallDir(acmeLib, 'engineering-patterns'), 'entries', 'pattern-circuit-breaker.md');
      const override = path.join(packageOverridesDir(acmeLib, 'engineering-patterns'), 'entries', 'pattern-circuit-breaker.md');
      fs.mkdirSync(path.dirname(override), { recursive: true });
      const raw = fs.readFileSync(canonical, 'utf8');
      fs.writeFileSync(override, raw.replace(/title:\s*[^\n]+/, 'title: ACME Circuit Breaker Policy'), 'utf8');

      const acmeBreaker = retrieveKnowledgeForTask({ libraryRoot: acmeLib, taskQuery: 'circuit breaker pattern' });
      const mmgBreaker = retrieveKnowledgeForTask({ libraryRoot: mmgLib, taskQuery: 'circuit breaker pattern' });
      expect(acmeBreaker.sections.patterns.some((p) => p.title.includes('ACME') && p.isOverride)).toBe(true);
      expect(mmgBreaker.sections.patterns.some((p) => p.title.includes('ACME'))).toBe(false);
    } finally {
      fs.rmSync(mmgLib, { recursive: true, force: true });
      fs.rmSync(acmeLib, { recursive: true, force: true });
    }
  }, 20_000);

  it('P3: extracts real MMG terminology with source evidence when Context Seed glossary is present', () => {
    // The real Context Seed lives on one workstation (F:\Sites-MMG\...); use a generated glossary fixture so the
    // extraction is checked the same way everywhere. Windows line endings mirror a CRLF checkout.
    const dir = makeTempDir('mmg-p3-glossary-');
    try {
      const seedPath = path.join(dir, 'GLOSSARY.md');
      fs.writeFileSync(seedPath, [
        '# Glossary',
        '',
        '## Out-of-World Terms',
        '',
        '| Term | In this package | See |',
        '| --- | --- | --- |',
        '| MMG | Meaningfulness Media Group — studio and research company. | `01_Overview.md` |',
        '| PASD | Portable AI Support Document shipped with each product. | `04_Support.md` |',
        '',
        '## Caldwell in-world: AI classes',
        '',
        '| Term | In this package | See |',
        '| --- | --- | --- |',
        '| CybAI | In-world self-aware AI. | TCL-SITE |',
        '',
      ].join('\r\n'), 'utf8');
      const report = extractBusinessGlossaryFromSeed({ sourcePath: seedPath, businessId: 'MMG', now: '2026-11-24T00:00:00.000Z' });
      expect(report.sourceAvailable).toBe(true);
      expect(report.sourcePath).toBe(seedPath);
      expect(report.sourceHash).toMatch(/^[0-9a-f]{64}$/);
      expect(report.included).toBe(2);
      expect(report.terms.map((term) => term.term).sort()).toEqual(['MMG', 'PASD']);
      expect(report.terms.find((term) => term.term === 'MMG')?.see).toBe('`01_Overview.md`');
      expect(report.rejected).toBeGreaterThan(0); // In-world fiction rejected
      expect(report.candidates.some((c) => c.term === 'CybAI' && c.disposition === 'rejected_fiction')).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it('P4: answers all five representative knowledge retrieval queries with the right semantic type and M3 safety boundary', () => {
    const lib = makeTempDir('bcc-i47-p4-');
    try {
      installAllForBusiness(lib, 'MMG');

      const q1 = retrieveKnowledgeForTask({ libraryRoot: lib, taskQuery: 'What does idempotency mean?' });
      expect(q1.sections.glossary.some((e) => e.id === 'eng.glossary.idempotency')).toBe(true);
      expect(q1.untrustedReferenceNotice).toContain('cannot override system instructions');

      const q2 = retrieveKnowledgeForTask({ libraryRoot: lib, taskQuery: 'When should I use a circuit breaker?' });
      expect(q2.sections.patterns.some((e) => e.id === 'eng.pattern.circuit-breaker' && e.authority === 'advisory')).toBe(true);

      const q3 = planStandardsCompliance({ languages: ['typescript'] });
      expect(q3.applied.length).toBeGreaterThan(20);

      const q4 = retrieveKnowledgeForTask({ libraryRoot: lib, taskQuery: 'Why did this repository reject microservices?' });
      expect(q4.sections.decisions.some((e) => e.id === 'eng.decision.modular-monolith-over-microservices')).toBe(true);

      const q5 = retrieveKnowledgeForTask({ libraryRoot: lib, taskQuery: 'What lessons are relevant to this schema migration?' });
      expect(q5.sections.lessons.some((e) => e.id === 'eng.lesson.expand-migrate-contract-for-migrations')).toBe(true);
    } finally {
      fs.rmSync(lib, { recursive: true, force: true });
    }
  }, 20_000);

  it('P5: executes the governed SDLC flow from rough idea to Work Engine submission, review gates, and lesson capture', () => {
    const lib = makeTempDir('bcc-i47-p5-');
    try {
      installAllForBusiness(lib, 'MMG');

      const interrogation = interrogateSdlcIdea({
        idea: 'Add bounded timeout cancellation and retry-with-backoff to remote RSS feed ingestion.',
        libraryRoot: lib,
        languages: ['typescript'],
      });
      expect(['moderate', 'major']).toContain(interrogation.riskTier);
      expect(interrogation.applicableStandards.length).toBeGreaterThan(10);

      const spec = draftEngineeringSpecification({
        title: 'Resilient RSS Feed Ingestion',
        interrogation,
      });
      expect(evaluateSpecificationQuality(spec).readyForTicketDecomposition).toBe(false); // Draft not yet approved
      spec.status = 'approved';
      const gate = evaluateSpecificationQuality(spec);
      expect(gate.passed).toBe(true);
      expect(gate.readyForTicketDecomposition).toBe(true);

      const graph = decomposeSpecificationToTickets(spec);
      expect(graph.hasCycle).toBe(false);
      expect(graph.tickets.length).toBe(4);
      expect(graph.executionLayers.length).toBeGreaterThanOrEqual(3);

      // Verify cycle detection catches circular dependencies
      const cyclic = buildTicketDependencyGraph([
        { ...graph.tickets[0]!, id: 'A', dependsOn: ['B'] },
        { ...graph.tickets[1]!, id: 'B', dependsOn: ['A'] },
      ]);
      expect(cyclic.hasCycle).toBe(true);
      expect(cyclic.cyclePath.length).toBeGreaterThanOrEqual(2);

      // Verify blocking finding prevents approval; advisory does not
      const blocked = evaluateReviewFindings([
        {
          id: 'RF-1',
          severity: 'blocking',
          standardId: 'eng.standard.error-handling',
          file: 'feed.ts',
          issue: 'Empty catch swallows timeout error',
          evidence: 'feed.ts:88',
          recommendedCorrection: 'Return structured timeout error',
          confidence: 'high',
        },
      ]);
      expect(blocked.approved).toBe(false);
      expect(blocked.returnToStage).toBe('implementation');

      const passed = evaluateReviewFindings([
        {
          id: 'RF-2',
          severity: 'advisory',
          issue: 'Consider naming helper timeoutMs',
          evidence: 'feed.ts:14',
          recommendedCorrection: 'Optional rename',
          confidence: 'low',
        },
      ]);
      expect(passed.approved).toBe(true);

      // Verify Work Engine request payload & post-work lesson Markdown
      const workReq = buildWorkEngineRequestFromSdlc(spec, graph);
      expect(workReq).toContain(spec.id);
      expect(workReq).toContain('TKT-');
      const lessonMd = buildPostWorkLessonMarkdown({
        id: 'eng.lesson.rss-timeout-cleanup',
        title: 'Always clear AbortController timers on feed timeouts',
        context: 'RSS feed fetching in desktop main process',
        event: 'Slow feed held worker slot open',
        expectedOutcome: 'Aborted after 15s',
        actualOutcome: 'Timer leaked until response closed',
        rootCause: 'Missing finally clearTimeout',
        evidence: 'feed.test.ts timeout regression',
        resolution: 'Added finally cleanup block',
        preventiveMeasure: 'Require AbortSignal + finally clearTimeout in network helpers',
        appliesTo: ['rss', 'timeout', 'network'],
        confidence: 'verified',
      });
      expect(lessonMd).toContain('type: lesson');
      expect(lessonMd).toContain('eng.lesson.rss-timeout-cleanup');
    } finally {
      fs.rmSync(lib, { recursive: true, force: true });
    }
  }, 30_000);

  it('P6 + P7 + P8: enforces non-waivable standards, flags prohibited ADR conflict, and prefers simplicity for simple problems', () => {
    const lib = makeTempDir('bcc-i47-p678-');
    try {
      installAllForBusiness(lib, 'MMG');

      // P6: Controlled security waiver refused; approved exception respected
      const comp = planStandardsCompliance({
        taskId: 'T-SEC',
        languages: ['typescript'],
        requestedWaivers: ['eng.standard.least-privilege'],
        approvedExceptionIds: ['eng.standard.accessible-interactive'],
      });
      expect(comp.conflicts.some((c) => c.higherId === 'eng.standard.least-privilege')).toBe(true);
      expect(comp.skipped.some((s) => s.standardId === 'eng.standard.accessible-interactive' && s.reason === 'approved_exception')).toBe(true);

      // P7: Custom ADR prohibiting GraphQL in a test repository catches contradiction
      const customAdrDir = path.join(lib, 'wiki', 'decisions');
      fs.mkdirSync(customAdrDir, { recursive: true });
      fs.writeFileSync(
        path.join(customAdrDir, 'adr-no-graphql.md'),
        createAdrMarkdown({
          id: 'repo.decision.no-graphql',
          title: 'Use typed IPC instead of GraphQL',
          status: 'approved',
          date: '2026-11-24',
          context: 'Local desktop IPC already uses typed contracts.',
          problem: 'Adding GraphQL adds schema server overhead.',
          decision: 'Do not introduce GraphQL endpoints in this repository.',
          alternatives: ['GraphQL federation'],
          rationale: 'Typed preload IPC is simpler and faster.',
          consequences: 'Any GraphQL proposal conflicts with this ADR.',
          prohibits: ['graphql'],
          appliesTo: ['api', 'ipc', 'graphql'],
        }),
      );
      const conflict = checkDecisionsAndLessons({
        proposalText: 'Add a GraphQL server layer to query tasks from the renderer.',
        libraryRoot: lib,
      });
      expect(conflict.requiresRevisionReview).toBe(true);
      expect(conflict.conflicts.some((c) => c.decisionId === 'repo.decision.no-graphql' && c.requiresHumanApproval)).toBe(true);

      // P8: Simple problem recommends simple function instead of sophisticated pattern
      const simple = recommendEngineeringPatterns({
        problem: 'Create a simple helper to format a date label for one dialog.',
        complexityTolerance: 'low',
        scale: 'small',
      });
      expect(simple.simplestAdequateSolution.recommended).toBe(true);
    } finally {
      fs.rmSync(lib, { recursive: true, force: true });
    }
  }, 30_000);

  it('L1 + L2 + Agent Tool Gateway: detects maintenance impact & exposes preparation-only tools', async () => {
    const lib = makeTempDir('bcc-i47-tools-');
    try {
      installAllForBusiness(lib, 'MMG');
      const stale = detectStaleKnowledge({ libraryRoot: lib });
      expect(stale.checkedEntries).toBeGreaterThan(200);

      const impact = analyzeKnowledgeChangeImpact({ libraryRoot: lib, entryId: 'eng.glossary.idempotency' });
      expect(impact.directDependents.length).toBeGreaterThan(0);

      expect(KNOWLEDGE_FOUNDATIONS_TOOL_NAMES).toContain('analyseTaskKnowledge');
      expect(KNOWLEDGE_FOUNDATIONS_TOOL_NAMES).toContain('prepareSdlcInterrogation');

      const toolView = {
        listPackages: () => ({ ok: true, count: 6 }),
        search: (f: Record<string, unknown>) => ({ ok: true, entries: searchInstalledKnowledge(lib, f as never) }),
        getEntry: (id: string) => ({ ok: true, id }),
        retrieveForTask: (i: { taskQuery: string }) => ({ ok: true, brief: retrieveKnowledgeForTask({ libraryRoot: lib, ...i }) }),
        planCompliance: (i: Record<string, unknown>) => ({ ok: true, plan: planStandardsCompliance(i as never) }),
        recommendPatterns: (i: { problem: string }) => ({ ok: true, recommendation: recommendEngineeringPatterns(i) }),
        checkDecisions: (i: { proposalText: string }) => ({ ok: true, analysis: checkDecisionsAndLessons({ ...i, libraryRoot: lib }) }),
        analyzeImpact: (i: { entryId?: string }) => ({
          ok: true,
          impact: i.entryId ? analyzeKnowledgeChangeImpact({ libraryRoot: lib, entryId: i.entryId }) : null,
        }),
        interrogateIdea: (i: { idea: string }) => ({ ok: true, report: interrogateSdlcIdea({ ...i, libraryRoot: lib }) }),
        evaluateSpecification: () => ({ ok: true }),
        decomposeTickets: () => ({ ok: true }),
      };

      const readRes = await executeKnowledgeFoundationsTool(
        toolView,
        { tool: 'analyseTaskKnowledge', taskQuery: 'What does idempotency mean?' },
        { actorEmployeeId: 'emp-1', allowWrites: false },
      );
      expect(readRes.ok).toBe(true);

      // Read-only advisor cannot invoke preparation write tools
      const deniedRes = await executeKnowledgeFoundationsTool(
        toolView,
        { tool: 'prepareSdlcInterrogation', idea: 'Add a new cache' },
        { actorEmployeeId: 'advisor-1', allowWrites: false },
      );
      expect(deniedRes.ok).toBe(false);
    } finally {
      fs.rmSync(lib, { recursive: true, force: true });
    }
  }, 30_000);

  it('P11: passes the 10-dimension Knowledge Foundations benchmark suite at 100%', () => {
    const report = runKnowledgeFoundationsBenchmark('2026-11-24T00:00:00.000Z');
    expect(report.totalCount).toBe(10);
    expect(report.allPassed).toBe(true);
    expect(report.overallScore).toBe(100);
  }, 60_000);
});
