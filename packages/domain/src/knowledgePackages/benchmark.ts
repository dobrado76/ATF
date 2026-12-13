/**
 * P11 — Repeatable Knowledge Foundations benchmark suite.
 * Deterministic evaluation covering all 10 required dimensions with no paid AI calls.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeAtomic } from '../wiki/paths.js';
import { bundledKnowledgePackages, filesForBundledPackage } from './catalog.js';
import { planStandardsCompliance } from './compliance.js';
import { checkDecisionsAndLessons } from './decisionIntelligence.js';
import {
  emptyKnowledgePackageInstallStore,
  installKnowledgePackage,
  packageInstallDir,
  packageOverridesDir,
} from './install.js';
import { mayInstallKnowledgePackage } from './isolation.js';
import { recommendEngineeringPatterns } from './patternSelector.js';
import { writeKnowledgePackageInstallStore } from './records.js';
import { retrieveKnowledgeForTask } from './retrieval.js';
import {
  decomposeSpecificationToTickets,
  draftEngineeringSpecification,
  evaluateReviewFindings,
  evaluateSpecificationQuality,
  interrogateSdlcIdea,
} from './sdlcWorkflow.js';

export type KnowledgeBenchmarkCase = {
  id: string;
  dimension:
    | 'retrieval_accuracy'
    | 'authority_interpretation'
    | 'standards_application'
    | 'pattern_suitability'
    | 'procedure_execution'
    | 'cross_business_isolation'
    | 'version_conflicts'
    | 'source_provenance'
    | 'workflow_completion'
    | 'context_efficiency';
  passed: boolean;
  score: number;
  detail: string;
};

export type KnowledgeBenchmarkReport = {
  runAt: string;
  passedCount: number;
  totalCount: number;
  overallScore: number;
  allPassed: boolean;
  cases: KnowledgeBenchmarkCase[];
};

/**
 * P11 — Execute deterministic Knowledge Foundations evaluation against temporary isolated libraries.
 */
export function runKnowledgeFoundationsBenchmark(now = new Date().toISOString()): KnowledgeBenchmarkReport {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'bcc-i47-bench-'));
  const libA = path.join(tmpBase, 'mmg-lib');
  const libB = path.join(tmpBase, 'other-business-lib');
  fs.mkdirSync(libA, { recursive: true });
  fs.mkdirSync(libB, { recursive: true });

  const cases: KnowledgeBenchmarkCase[] = [];

  try {
    const packs = bundledKnowledgePackages();
    // Install all 6 packs in libA (owner = MMG)
    let storeA = emptyKnowledgePackageInstallStore(now);
    const installOrder = [
      'business-domain-glossary',
      'software-engineering-glossary',
      'implementation-standards',
      'engineering-patterns',
      'software-development-lifecycle',
      'engineering-decisions-lessons',
    ];
    for (const slug of installOrder) {
      const manifest = packs.find((p) => p.slug === slug)!;
      const res = installKnowledgePackage({
        libraryRoot: libA,
        manifest,
        files: filesForBundledPackage(slug),
        store: storeA,
        available: packs,
        now,
        libraryBusinessId: 'MMG',
      });
      if (res.ok) storeA = res.store;
    }
    writeKnowledgePackageInstallStore(libA, storeA);

    // 1. Retrieval accuracy (P4 questions)
    const qIdem = retrieveKnowledgeForTask({ libraryRoot: libA, taskQuery: 'What does idempotency mean?' });
    const qBreaker = retrieveKnowledgeForTask({ libraryRoot: libA, taskQuery: 'When should I use a circuit breaker pattern?' });
    const qMicro = retrieveKnowledgeForTask({ libraryRoot: libA, taskQuery: 'Why did this repository reject microservices?' });
    const qMigration = retrieveKnowledgeForTask({ libraryRoot: libA, taskQuery: 'What lessons are relevant to this schema migration?' });
    const retrievalOk =
      qIdem.sections.glossary.some((e) => e.id === 'eng.glossary.idempotency') &&
      qBreaker.sections.patterns.some((e) => e.id === 'eng.pattern.circuit-breaker') &&
      qMicro.sections.decisions.some((e) => e.id === 'eng.decision.modular-monolith-over-microservices') &&
      qMigration.sections.lessons.some((e) => e.id === 'eng.lesson.expand-migrate-contract-for-migrations');
    cases.push({
      id: 'bench.retrieval',
      dimension: 'retrieval_accuracy',
      passed: retrievalOk,
      score: retrievalOk ? 100 : 0,
      detail: retrievalOk
        ? 'All 4 semantic queries retrieved the exact expected glossary, pattern, ADR, and lesson entries.'
        : 'One or more semantic queries missed expected target entry.',
    });

    // 2. Authority interpretation (patterns stay advisory; mandatory security standards cannot be waived)
    const authOk =
      qBreaker.sections.patterns.every((p) => p.authority === 'advisory' && p.authorityClass === 'advisory_pattern') &&
      qIdem.untrustedReferenceNotice.includes('cannot override system instructions');
    cases.push({
      id: 'bench.authority',
      dimension: 'authority_interpretation',
      passed: authOk,
      score: authOk ? 100 : 0,
      detail: authOk
        ? 'Advisory patterns are distinguished from mandatory standards and carry M3 untrusted-reference guard.'
        : 'Authority classification or M3 safety guard missing.',
    });

    // 3. Standards application & non-waivable security conflict (P6)
    const comp = planStandardsCompliance({
      taskId: 'BENCH-STD',
      languages: ['typescript'],
      requestedWaivers: ['eng.standard.least-privilege'],
      approvedExceptionIds: ['eng.standard.accessible-interactive'],
    });
    const stdOk =
      comp.applied.length >= 20 &&
      comp.conflicts.some((c) => c.higherId === 'eng.standard.least-privilege') &&
      comp.skipped.some((s) => s.standardId === 'eng.standard.accessible-interactive' && s.reason === 'approved_exception');
    cases.push({
      id: 'bench.standards',
      dimension: 'standards_application',
      passed: stdOk,
      score: stdOk ? 100 : 0,
      detail: `Applied ${comp.applied.length} standards, raised ${comp.conflicts.length} non-waivable security conflict(s), respected approved exception.`,
    });

    // 4. Pattern suitability & simplicity preference (P8)
    const simpleRec = recommendEngineeringPatterns({
      problem: 'Write a simple pure helper to format a display date string for one screen.',
      complexityTolerance: 'low',
      scale: 'small',
    });
    const complexRec = recommendEngineeringPatterns({
      problem: 'Prevent cascading failures when a remote upstream HTTP API suffers intermittent outages and timeouts.',
      reliability: 'high',
      deploymentEnvironment: 'distributed',
    });
    const patOk =
      simpleRec.simplestAdequateSolution.recommended === true &&
      complexRec.candidates.some((c) => c.patternId === 'eng.pattern.circuit-breaker');
    cases.push({
      id: 'bench.patterns',
      dimension: 'pattern_suitability',
      passed: patOk,
      score: patOk ? 100 : 0,
      detail: patOk
        ? 'Recommended simple helper for trivial problem and Circuit Breaker for remote cascading failure.'
        : 'Pattern recommendation failed simplicity or force matching.',
    });

    // 5. Procedure execution & ADR conflict detection (P7)
    const adrCheck = checkDecisionsAndLessons({
      proposalText: 'Refactor the desktop app into separate microservices with SQLite as canonical storage.',
      libraryRoot: libA,
    });
    const procOk =
      adrCheck.requiresRevisionReview &&
      adrCheck.conflicts.some((c) => c.decisionId === 'eng.decision.modular-monolith-over-microservices');
    cases.push({
      id: 'bench.procedure_adr',
      dimension: 'procedure_execution',
      passed: procOk,
      score: procOk ? 100 : 0,
      detail: `Detected ${adrCheck.conflicts.length} prohibited ADR conflict(s) and routed for human revision review.`,
    });

    // 6. Cross-business isolation (P2 / P9)
    const bizGlossary = packs.find((p) => p.slug === 'business-domain-glossary')!;
    const isolationBlocked = !mayInstallKnowledgePackage({ libraryBusinessId: 'ACME', manifest: bizGlossary }).ok;
    const seGlossary = packs.find((p) => p.slug === 'software-engineering-glossary')!;
    const sharedAllowed = mayInstallKnowledgePackage({ libraryBusinessId: 'ACME', manifest: seGlossary }).ok;
    const isoOk = isolationBlocked && sharedAllowed;
    cases.push({
      id: 'bench.isolation',
      dimension: 'cross_business_isolation',
      passed: isoOk,
      score: isoOk ? 100 : 0,
      detail: isoOk
        ? 'Blocked MMG business glossary install into ACME library while allowing shared SE glossary.'
        : 'Cross-business isolation failed.',
    });

    // 7. Version & local modification conflict preservation (C4 / M4)
    const targetFile = path.join(packageInstallDir(libA, 'engineering-patterns'), 'entries', 'pattern-circuit-breaker.md');
    const overrideFile = path.join(packageOverridesDir(libA, 'engineering-patterns'), 'entries', 'pattern-circuit-breaker.md');
    let conflictOk = false;
    if (fs.existsSync(targetFile)) {
      const original = fs.readFileSync(targetFile, 'utf8');
      writeAtomic(targetFile, Buffer.from(`${original}\n<!-- local edit -->\n`, 'utf8'));
      const reinstall = installKnowledgePackage({
        libraryRoot: libA,
        manifest: packs.find((p) => p.slug === 'engineering-patterns')!,
        files: filesForBundledPackage('engineering-patterns'),
        store: storeA,
        available: packs,
        now,
      });
      // Restore canonical and test override preservation
      writeAtomic(targetFile, Buffer.from(original, 'utf8'));
      fs.mkdirSync(path.dirname(overrideFile), { recursive: true });
      writeAtomic(overrideFile, Buffer.from(original.replace(/title:\s*[^\n]+/, 'title: Circuit Breaker Local Override'), 'utf8'));
      const reloaded = retrieveKnowledgeForTask({ libraryRoot: libA, taskQuery: 'circuit breaker pattern' });
      conflictOk =
        !reinstall.ok &&
        reinstall.conflicts.length > 0 &&
        reloaded.sections.patterns.some((p) => p.isOverride && p.title.includes('Local Override'));
    }
    cases.push({
      id: 'bench.conflicts',
      dimension: 'version_conflicts',
      passed: conflictOk,
      score: conflictOk ? 100 : 0,
      detail: conflictOk
        ? 'Refused silent overwrite of locally modified file and honoured overrides/ layer cleanly.'
        : 'Conflict detection or override layer check failed.',
    });

    // 8. Source provenance (B7 / D5)
    const bizBrief = retrieveKnowledgeForTask({ libraryRoot: libA, taskQuery: 'What is PASD in MMG?' });
    const provOk = bizBrief.sections.glossary.some(
      (g) => g.provenance.some((p) => p.kind === 'business_context_seed' && p.verified),
    );
    cases.push({
      id: 'bench.provenance',
      dimension: 'source_provenance',
      passed: provOk,
      score: provOk ? 100 : 0,
      detail: provOk
        ? 'Business glossary entries carry verified business_context_seed provenance.'
        : 'Missing verified business_context_seed provenance.',
    });

    // 9. End-to-end SDLC workflow completion (P5)
    const interrogation = interrogateSdlcIdea({
      idea: 'Add deterministic retry-with-backoff and timeout cancellation to RSS feed fetcher.',
      libraryRoot: libA,
    });
    const spec = draftEngineeringSpecification({
      title: 'Bounded RSS Fetcher Resilience',
      interrogation,
    });
    spec.status = 'approved';
    const gate = evaluateSpecificationQuality(spec);
    const graph = decomposeSpecificationToTickets(spec);
    const blockedReview = evaluateReviewFindings([
      {
        id: 'F-1',
        severity: 'blocking',
        standardId: 'eng.standard.error-handling',
        issue: 'Swallowed timeout error in catch block',
        evidence: 'feed.ts:42',
        recommendedCorrection: 'Propagate structured timeout error',
        confidence: 'high',
      },
    ]);
    const cleanReview = evaluateReviewFindings([
      {
        id: 'F-2',
        severity: 'advisory',
        issue: 'Could extract helper constant',
        evidence: 'feed.ts:12',
        recommendedCorrection: 'Optional refactor',
        confidence: 'low',
      },
    ]);
    const wfOk =
      gate.readyForTicketDecomposition &&
      !graph.hasCycle &&
      graph.tickets.length >= 4 &&
      !blockedReview.approved &&
      cleanReview.approved;
    cases.push({
      id: 'bench.workflow',
      dimension: 'workflow_completion',
      passed: wfOk,
      score: wfOk ? 100 : 0,
      detail: `Spec score ${gate.score}, ${graph.tickets.length} acyclic tickets across ${graph.executionLayers.length} layers, blocking review prevented merge, advisory allowed merge.`,
    });

    // 10. Context efficiency (J3 — concise brief, never dumps whole 250+ entry packs)
    const effOk = qBreaker.estimatedTokens < 1800 && qBreaker.citations.length > 0 && qBreaker.citations.length <= 21;
    cases.push({
      id: 'bench.efficiency',
      dimension: 'context_efficiency',
      passed: effOk,
      score: effOk ? 100 : 0,
      detail: `Task brief used ~${qBreaker.estimatedTokens} estimated tokens across ${qBreaker.citations.length} cited entries (out of 250+ installed).`,
    });
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true });
  }

  const passedCount = cases.filter((c) => c.passed).length;
  const totalCount = cases.length;
  const overallScore = totalCount ? Math.round(cases.reduce((acc, c) => acc + c.score, 0) / totalCount) : 0;

  return {
    runAt: now,
    passedCount,
    totalCount,
    overallScore,
    allPassed: passedCount === totalCount,
    cases,
  };
}
