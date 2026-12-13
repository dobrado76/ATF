import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePage } from '../wiki/pages.js';
import { lintVault } from '../wiki/lint.js';
import { isValidKnowledgeStatusTransition } from '../wiki/knowledgeTypes.js';
import { bundledKnowledgePackages, filesForBundledPackage } from './catalog.js';
import { knowledgePackageSeedId, upsertKnowledgePackageSeed } from './contextSeedBridge.js';
import {
  extractBusinessGlossaryFromSeed,
  formatExtractionReportMarkdown,
  parseGlossaryTables,
} from './glossaryExtraction.js';
import {
  emptyKnowledgePackageInstallStore,
  installKnowledgePackage,
  previewKnowledgePackageInstall,
} from './install.js';
import { mayInstallKnowledgePackage } from './isolation.js';
import { MMG_BUSINESS_GLOSSARY_TERMS } from './packs/businessDomainGlossary.js';
import {
  listKnowledgePackageManifests,
  readKnowledgePackageInstallStore,
  writeKnowledgePackageInstallStore,
} from './records.js';
import { planStandardsCompliance, formatCompliancePlanMarkdown } from './compliance.js';
import { suggestLanguagePacks } from './languageExtensions.js';
import { validateKnowledgePackageManifest } from './validate.js';
import {
  requiredKnowledgePackageInstallOrder,
  validateKnowledgePackageDependencies,
} from './dependencies.js';
import { IMPLEMENTATION_STANDARDS } from './packs/implementationStandards.js';
import { ENGINEERING_PATTERNS } from './packs/engineeringPatterns.js';
import { ENGINEERING_DECISIONS_LESSONS } from './packs/engineeringDecisionsLessons.js';
import { installBundledKnowledgePackagesForLibrary } from './demoInstall.js';
import { generateDemoLibrary } from '../demoLibraries/generate.js';
import { DEMO_PACKAGES } from '../demoLibraries/registry.js';

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-kpkg-'));
}

describe('knowledge packages', () => {
  it('ships Packages 01–06 with real content, Part B frontmatter, and valid manifests', () => {
    const packs = bundledKnowledgePackages();
    expect(packs.map((item) => item.slug).sort()).toEqual([
      'business-domain-glossary',
      'engineering-decisions-lessons',
      'engineering-patterns',
      'implementation-standards',
      'software-development-lifecycle',
      'software-engineering-glossary',
    ].sort());
    const glossary = packs.find((item) => item.slug === 'business-domain-glossary')!;
    const sdlc = packs.find((item) => item.slug === 'software-development-lifecycle')!;
    const se = packs.find((item) => item.slug === 'software-engineering-glossary')!;
    const standards = packs.find((item) => item.slug === 'implementation-standards')!;
    const patterns = packs.find((item) => item.slug === 'engineering-patterns')!;
    const decisions = packs.find((item) => item.slug === 'engineering-decisions-lessons')!;
    for (const pack of [glossary, sdlc, se, standards, patterns, decisions]) {
      expect(validateKnowledgePackageManifest(pack).ok).toBe(true);
      expect(pack.inventory.length).toBeGreaterThan(0);
      expect(filesForBundledPackage(pack.slug).length).toBe(pack.inventory.length);
      expect(validateKnowledgePackageDependencies({ root: pack, available: packs }).every((f) => f.severity !== 'error')).toBe(true);
    }
    expect(standards.inventory.length).toBe(IMPLEMENTATION_STANDARDS.length);
    expect(standards.inventory.some((item) => item.id === 'eng.standard.hierarchy')).toBe(true);
    expect(standards.dependencies.some((d) => d.packageId === 'kpkg.software-engineering-glossary' && !d.optional)).toBe(true);
    expect(patterns.inventory.length).toBe(ENGINEERING_PATTERNS.length);
    expect(patterns.inventory.some((item) => item.id === 'eng.pattern.circuit-breaker')).toBe(true);
    expect(patterns.dependencies.some((d) => d.packageId === 'kpkg.software-engineering-glossary' && !d.optional)).toBe(true);
    expect(decisions.inventory.length).toBe(ENGINEERING_DECISIONS_LESSONS.length);
    expect(decisions.inventory.some((item) => item.id === 'eng.decision.files-as-canonical')).toBe(true);
    expect(decisions.inventory.some((item) => item.id === 'eng.lesson.backdrop-onclick-destroys-drafts')).toBe(true);
    expect(glossary.inventory.length).toBe(MMG_BUSINESS_GLOSSARY_TERMS.length);
    expect(glossary.inventory.some((item) => item.id === 'mmg.glossary.mmg')).toBe(true);
    expect(glossary.inventory.some((item) => item.id === 'mmg.glossary.pasd')).toBe(true);
    expect(sdlc.version).toBe('1.2.0');
    expect(sdlc.dependencies.filter((d) => !d.optional).map((d) => d.packageId).sort()).toEqual([
      'kpkg.engineering-patterns',
      'kpkg.implementation-standards',
    ]);
    expect(sdlc.inventory.some((item) => item.id === 'eng.sdlc.idea-interrogation')).toBe(true);
    expect(sdlc.inventory.some((item) => item.id === 'eng.sdlc.specification')).toBe(true);
    expect(sdlc.inventory.some((item) => item.id === 'eng.sdlc.specification-quality-gate')).toBe(true);
    expect(sdlc.inventory.some((item) => item.id === 'eng.sdlc.dependency-graph')).toBe(true);
    expect(sdlc.inventory.some((item) => item.id === 'eng.sdlc.repository-context')).toBe(true);
    expect(sdlc.inventory.some((item) => item.id === 'eng.sdlc.runtime-verification')).toBe(true);
    expect(sdlc.inventory.some((item) => item.id === 'eng.sdlc.review-findings')).toBe(true);
    expect(sdlc.inventory.some((item) => item.id === 'eng.sdlc.workflow-execution')).toBe(true);
    expect(sdlc.inventory.some((item) => item.id === 'eng.sdlc.human-in-the-loop')).toBe(true);
    expect(se.inventory.length).toBeGreaterThanOrEqual(120);
    expect(se.inventory.some((item) => item.id === 'eng.glossary.idempotency')).toBe(true);
    expect(se.inventory.some((item) => item.id === 'eng.glossary.circuit-breakers')).toBe(true);
    expect(se.inventory.some((item) => item.id === 'eng.glossary.prompt-injection')).toBe(true);
    expect(se.inventory.some((item) => item.id === 'eng.glossary.disambiguation')).toBe(true);
    expect(se.inventory.some((item) => item.id === 'eng.glossary.parallelism')).toBe(true);
    const files = filesForBundledPackage('business-domain-glossary');
    expect(files.length).toBe(glossary.inventory.length);
    const mmgFile = files.find((f) => f.markdown.includes('id: mmg.glossary.mmg'));
    expect(mmgFile).toBeTruthy();
    const mmg = parsePage(mmgFile!.relativePath, mmgFile!.markdown);
    expect(mmg.knowledgeType).toBe('glossary');
    expect(mmg.provenance[0]?.kind).toBe('business_context_seed');
    const interrogation = filesForBundledPackage('software-development-lifecycle')
      .find((f) => f.markdown.includes('eng.sdlc.idea-interrogation'));
    expect(interrogation).toBeTruthy();
    expect(parsePage(interrogation!.relativePath, interrogation!.markdown).knowledgeType).toBe('procedure');
    const breaker = filesForBundledPackage('engineering-patterns')
      .find((f) => f.markdown.includes('eng.pattern.circuit-breaker'));
    expect(breaker).toBeTruthy();
    const breakerPage = parsePage(breaker!.relativePath, breaker!.markdown);
    expect(breakerPage.knowledgeType).toBe('pattern');
    expect(breakerPage.knowledgePackage).toBe('engineering-patterns');
    expect(breakerPage.authority).toBe('advisory');
    const decisionFile = filesForBundledPackage('engineering-decisions-lessons')
      .find((f) => f.markdown.includes('eng.decision.work-engine-lifecycle'));
    expect(decisionFile).toBeTruthy();
    expect(parsePage(decisionFile!.relativePath, decisionFile!.markdown).knowledgeType).toBe('decision');
    const lessonFile = filesForBundledPackage('engineering-decisions-lessons')
      .find((f) => f.markdown.includes('eng.lesson.backdrop-onclick-destroys-drafts'));
    expect(lessonFile).toBeTruthy();
    expect(parsePage(lessonFile!.relativePath, lessonFile!.markdown).knowledgeType).toBe('lesson');
  });

  it('installs foundation packs and registers Context Seeds', () => {
    const library = tempDir();
    const result = installBundledKnowledgePackagesForLibrary({
      libraryRoot: library,
      seedConfig: { schemaVersion: '1.0.0', seeds: [] },
      now: '2026-11-24T00:00:00.000Z',
      libraryBusinessId: 'Demo Co',
      slugs: [
        'software-engineering-glossary',
        'implementation-standards',
        'engineering-patterns',
        'software-development-lifecycle',
        'engineering-decisions-lessons',
      ],
    });
    expect(result.installed).toEqual([
      'software-engineering-glossary',
      'implementation-standards',
      'engineering-patterns',
      'software-development-lifecycle',
      'engineering-decisions-lessons',
    ]);
    expect(result.store.installs).toHaveLength(5);
    expect(result.seedConfig.seeds.map((s) => s.id).sort()).toEqual([
      'kpkg-engineering-decisions-lessons',
      'kpkg-engineering-patterns',
      'kpkg-implementation-standards',
      'kpkg-software-development-lifecycle',
      'kpkg-software-engineering-glossary',
    ]);
    expect(fs.existsSync(path.join(library, 'knowledge-foundations', 'engineering-patterns', 'manifest.json'))).toBe(true);
    expect(fs.existsSync(path.join(library, 'knowledge-foundations', 'installed.json'))).toBe(true);
  });

  it('demo libraries install Packages 02–06 and seed them', () => {
    const pkg = DEMO_PACKAGES.find((item) => item.id === 'emberforge')!;
    const root = tempDir();
    generateDemoLibrary(pkg, root);
    for (const slug of [
      'software-engineering-glossary',
      'implementation-standards',
      'engineering-patterns',
      'software-development-lifecycle',
      'engineering-decisions-lessons',
    ]) {
      expect(fs.existsSync(path.join(root, 'knowledge-foundations', slug, 'manifest.json'))).toBe(true);
    }
    const seeds = JSON.parse(fs.readFileSync(path.join(root, 'context-seeds.json'), 'utf8')) as {
      seeds: Array<{ id: string }>;
    };
    expect(seeds.seeds.some((s) => s.id === 'kpkg-engineering-patterns')).toBe(true);
    expect(seeds.seeds.some((s) => s.id === 'kpkg-implementation-standards')).toBe(true);
    expect(seeds.seeds.some((s) => s.id === 'kpkg-engineering-decisions-lessons')).toBe(true);
    expect(seeds.seeds.some((s) => s.id === 'kpkg-software-development-lifecycle')).toBe(true);
    expect(pkg.scenarios.some((s) => s.id === 'ember-knowledge-foundations-circuit-breaker')).toBe(true);
    expect(pkg.scenarios.some((s) => s.id === 'ember-knowledge-foundations-standards-decisions')).toBe(true);
  }, 30_000);

  it('installs idempotently and refuses silent overwrite of local edits', () => {
    const library = tempDir();
    const manifest = bundledKnowledgePackages().find((item) => item.slug === 'business-domain-glossary')!;
    const files = filesForBundledPackage(manifest.slug);
    const available = bundledKnowledgePackages();
    const first = installKnowledgePackage({
      libraryRoot: library,
      manifest,
      files,
      store: emptyKnowledgePackageInstallStore('2026-11-24T00:00:00.000Z'),
      available,
      now: '2026-11-24T00:00:00.000Z',
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    writeKnowledgePackageInstallStore(library, first.store);
    const second = installKnowledgePackage({
      libraryRoot: library,
      manifest,
      files,
      store: first.store,
      available,
      now: '2026-11-24T01:00:00.000Z',
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.skippedUnchanged).toBe(true);

    const target = path.join(library, first.record.installPath, files[0]!.relativePath);
    fs.writeFileSync(target, `${files[0]!.markdown}\nlocal edit\n`, 'utf8');
    const conflicted = previewKnowledgePackageInstall({
      libraryRoot: library,
      manifest,
      files,
      available,
    });
    expect(conflicted.conflicts.some((item) => item.reason === 'local_modified')).toBe(true);
  });

  it('registers an installed package as a Context Seed declaration', () => {
    const library = tempDir();
    const manifest = bundledKnowledgePackages().find((item) => item.slug === 'business-domain-glossary')!;
    const files = filesForBundledPackage(manifest.slug);
    const installed = installKnowledgePackage({
      libraryRoot: library,
      manifest,
      files,
      store: emptyKnowledgePackageInstallStore('2026-11-24T00:00:00.000Z'),
      available: bundledKnowledgePackages(),
      now: '2026-11-24T00:00:00.000Z',
    });
    expect(installed.ok).toBe(true);
    if (!installed.ok) return;
    const seeds = upsertKnowledgePackageSeed(
      { schemaVersion: '1.0.0', seeds: [] },
      { manifest, record: installed.record },
    );
    expect(seeds.seeds[0]?.sourcePath).toBe(installed.record.installPath);
    expect(seeds.seeds[0]?.id).toBe(knowledgePackageSeedId(manifest));
    expect(seeds.seeds[0]?.id).toBe('kpkg-business-domain-glossary');
    expect(seeds.seeds[0]?.sourceType).toBe('library_dir');
    expect(seeds.seeds[0]?.embeddingConfig?.providerId).toBe('local-tfidf-v1');
    expect(seeds.seeds[0]?.rerankerMode).toBe('term_overlap');
    expect(listKnowledgePackageManifests(library).map((item) => item.slug)).toContain('business-domain-glossary');
    expect(readKnowledgePackageInstallStore(library).installs).toHaveLength(0);
  });

  it('ships Packages 03–06 as non-empty corpora with Context Seed ids', () => {
    const expected = [
      { slug: 'software-engineering-glossary', min: 100, seed: 'kpkg-software-engineering-glossary' },
      { slug: 'implementation-standards', min: 40, seed: 'kpkg-implementation-standards' },
      { slug: 'engineering-patterns', min: 40, seed: 'kpkg-engineering-patterns' },
      { slug: 'engineering-decisions-lessons', min: 10, seed: 'kpkg-engineering-decisions-lessons' },
    ] as const;
    for (const row of expected) {
      const pack = bundledKnowledgePackages().find((item) => item.slug === row.slug)!;
      expect(pack.inventory.length).toBeGreaterThanOrEqual(row.min);
      expect(filesForBundledPackage(pack.slug).length).toBe(pack.inventory.length);
      expect(knowledgePackageSeedId(pack)).toBe(row.seed);
      expect(pack.contextSeedId).toBe(row.seed);
    }
  });

  it('orders Package 04–06 installs so required deps (Package 03+) land first', () => {
    const packs = bundledKnowledgePackages();
    const standards = packs.find((item) => item.slug === 'implementation-standards')!;
    const patterns = packs.find((item) => item.slug === 'engineering-patterns')!;
    const decisions = packs.find((item) => item.slug === 'engineering-decisions-lessons')!;
    const sdlc = packs.find((item) => item.slug === 'software-development-lifecycle')!;

    expect(requiredKnowledgePackageInstallOrder({ target: standards, available: packs }).map((p) => p.slug)).toEqual([
      'software-engineering-glossary',
      'implementation-standards',
    ]);
    expect(requiredKnowledgePackageInstallOrder({ target: patterns, available: packs }).map((p) => p.slug)).toEqual([
      'software-engineering-glossary',
      'engineering-patterns',
    ]);
    expect(requiredKnowledgePackageInstallOrder({ target: decisions, available: packs }).map((p) => p.slug)).toEqual([
      'software-engineering-glossary',
      'engineering-decisions-lessons',
    ]);
    expect(requiredKnowledgePackageInstallOrder({ target: sdlc, available: packs }).map((p) => p.slug)).toEqual([
      'software-engineering-glossary',
      'implementation-standards',
      'engineering-patterns',
      'software-development-lifecycle',
    ]);
  });

  it('detects circular package dependencies', () => {
    const base = bundledKnowledgePackages().find((item) => item.slug === 'business-domain-glossary')!;
    const a = {
      ...base,
      id: 'kpkg.a',
      slug: 'a',
      dependencies: [{ packageId: 'kpkg.b' }],
    };
    const b = {
      ...base,
      id: 'kpkg.b',
      slug: 'b',
      dependencies: [{ packageId: 'kpkg.a' }],
    };
    const findings = validateKnowledgePackageDependencies({ root: a, available: [a, b] });
    expect(findings.some((item) => item.code === 'circular-dependency')).toBe(true);
  });

  it('rejects unsupported schema versions', () => {
    const check = validateKnowledgePackageManifest({
      ...bundledKnowledgePackages().find((item) => item.slug === 'business-domain-glossary')!,
      schemaVersion: 99,
    });
    expect(check.ok).toBe(false);
    expect(check.findings.some((item) => item.code === 'unsupported-schema-version')).toBe(true);
  });

  it('isolates business glossaries by owner', () => {
    const glossary = bundledKnowledgePackages().find((item) => item.slug === 'business-domain-glossary')!;
    expect(mayInstallKnowledgePackage({ libraryBusinessId: 'MMG', manifest: glossary }).ok).toBe(true);
    expect(mayInstallKnowledgePackage({ libraryBusinessId: 'OtherCo', manifest: glossary }).ok).toBe(false);
    const sdlc = bundledKnowledgePackages().find((item) => item.slug === 'software-development-lifecycle')!;
    expect(mayInstallKnowledgePackage({ libraryBusinessId: 'OtherCo', manifest: sdlc }).ok).toBe(true);
  });
});

describe('glossary extraction pipeline', () => {
  it('parses seed tables, rejects fiction, and emits a coverage report', () => {
    const sample = `# Glossary

## Out-of-world MMG language

| Term | In this package | See |
|---|---|---|
| MMG | Meaningfulness Media Group. The real organization. | F01 |
| PASD | Portable AI Support Documentation. | T03 |

## Caldwell in-world: AI classes

| Term | In this package | See |
|---|---|---|
| CybAI | In-world self-aware AI. | TCL-SITE |

## Acronyms that are easy to cross

| Abbreviation | Expands to | Do not confuse with |
|---|---|---|
| PASD | Portable AI Support Documentation | A proof of the agency papers |
`;
    expect(parseGlossaryTables(sample).length).toBeGreaterThanOrEqual(2);

    const missing = extractBusinessGlossaryFromSeed({
      sourcePath: path.join(tempDir(), 'missing-glossary.md'),
      businessId: 'MMG',
      now: '2026-11-24T00:00:00.000Z',
    });
    expect(missing.sourceAvailable).toBe(false);
    expect(missing.missingEvidence).toBe(1);

    const dir = tempDir();
    const glossaryPath = path.join(dir, 'GLOSSARY.md');
    fs.writeFileSync(glossaryPath, sample, 'utf8');
    const report = extractBusinessGlossaryFromSeed({
      sourcePath: glossaryPath,
      businessId: 'MMG',
      now: '2026-11-24T00:00:00.000Z',
    });
    expect(report.sourceAvailable).toBe(true);
    expect(report.terms.some((t) => t.term === 'MMG')).toBe(true);
    expect(report.candidates.some((c) => c.term === 'CybAI' && c.disposition === 'rejected_fiction')).toBe(true);
    expect(report.rejected).toBeGreaterThanOrEqual(1);
    expect(formatExtractionReportMarkdown(report)).toContain('Glossary extraction report');
  });
});

describe('standards compliance and language hints', () => {
  it('plans applicable standards and refuses security waivers from task text', () => {
    const plan = planStandardsCompliance({
      taskId: 'step-1',
      languages: ['typescript'],
      repositoryId: 'Business-Control-Centre',
      requestedWaivers: ['eng.standard.hierarchy'],
    });
    expect(plan.applied.length).toBeGreaterThan(10);
    expect(plan.nonWaivable.length).toBeGreaterThan(0);
    expect(plan.conflicts.some((c) => /cannot be overridden/i.test(c.message))).toBe(true);
    expect(formatCompliancePlanMarkdown(plan)).toContain('Standards compliance plan');
  });

  it('suggests TypeScript language packs only when paths match', () => {
    const hits = suggestLanguagePacks({
      relativePaths: ['apps/desktop/package.json', 'apps/desktop/tsconfig.json', 'apps/desktop/src/main.ts'],
    });
    expect(hits.some((h) => h.hint.languageId === 'typescript')).toBe(true);
    expect(suggestLanguagePacks({ relativePaths: ['README.md'] })).toEqual([]);
  });
});

describe('foundation lint pipeline', () => {
  it('flags invalid relations, deprecated references, and status transitions', () => {
    expect(isValidKnowledgeStatusTransition('approved', 'draft')).toBe(false);
    expect(isValidKnowledgeStatusTransition('draft', 'proposed')).toBe(true);

    const current = parsePage(
      'concepts/Current.md',
      `---
id: eng.term.current
title: Current
type: glossary
status: approved
scope: organization
relations:
  - type: related_to
    id: eng.term.old
  - type: invents
    id: eng.term.missing
---
Body.
`,
    );
    const old = parsePage(
      'concepts/Old.md',
      `---
id: eng.term.old
title: Old
type: glossary
status: deprecated
scope: organization
---
Old.
`,
    );
    const findings = lintVault([current, old], []);
    expect(findings.some((item) => item.code === 'invalid-relation')).toBe(true);
    expect(findings.some((item) => item.code === 'deprecated-reference')).toBe(true);
    expect(findings.some((item) => item.code === 'broken-relation')).toBe(true);
  });
});
