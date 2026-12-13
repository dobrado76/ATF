import {
  buildBusinessDomainGlossaryManifest,
  businessDomainGlossaryFiles,
} from './packs/businessDomainGlossary.js';
import {
  buildEngineeringDecisionsLessonsManifest,
  engineeringDecisionsLessonsFiles,
} from './packs/engineeringDecisionsLessons.js';
import {
  buildEngineeringPatternsManifest,
  engineeringPatternsFiles,
} from './packs/engineeringPatterns.js';
import {
  buildImplementationStandardsManifest,
  implementationStandardsFiles,
} from './packs/implementationStandards.js';
import {
  buildSoftwareDevelopmentLifecycleManifest,
  softwareDevelopmentLifecycleFiles,
} from './packs/softwareDevelopmentLifecycle.js';
import {
  buildSoftwareEngineeringGlossaryManifest,
  softwareEngineeringGlossaryFiles,
} from './packs/softwareEngineeringGlossary.js';
import type { KnowledgePackageManifest } from './types.js';

let cachedBundledManifests: KnowledgePackageManifest[] | null = null;
const cachedBundledFiles = new Map<string, Array<{ relativePath: string; markdown: string }>>();

/** Bundled foundation packs — non-empty corpora only. Packages 01–06. Memoized for instant main-thread access. */
export function bundledKnowledgePackages(): KnowledgePackageManifest[] {
  if (!cachedBundledManifests) {
    cachedBundledManifests = [
      buildBusinessDomainGlossaryManifest(),
      buildSoftwareEngineeringGlossaryManifest(),
      buildImplementationStandardsManifest(),
      buildEngineeringPatternsManifest(),
      buildSoftwareDevelopmentLifecycleManifest(),
      buildEngineeringDecisionsLessonsManifest(),
    ];
  }
  return cachedBundledManifests;
}

export function findBundledKnowledgePackage(slugOrId: string): KnowledgePackageManifest | undefined {
  const needle = slugOrId.trim().toLowerCase();
  return bundledKnowledgePackages().find(
    (item) => item.slug.toLowerCase() === needle || item.id.toLowerCase() === needle,
  );
}

export function filesForBundledPackage(slugOrId: string): Array<{ relativePath: string; markdown: string }> {
  const manifest = findBundledKnowledgePackage(slugOrId);
  if (!manifest) return [];
  const hit = cachedBundledFiles.get(manifest.slug);
  if (hit) return hit;
  let files: Array<{ relativePath: string; markdown: string }> = [];
  if (manifest.slug === 'business-domain-glossary') files = businessDomainGlossaryFiles();
  else if (manifest.slug === 'software-engineering-glossary') files = softwareEngineeringGlossaryFiles();
  else if (manifest.slug === 'implementation-standards') files = implementationStandardsFiles();
  else if (manifest.slug === 'engineering-patterns') files = engineeringPatternsFiles();
  else if (manifest.slug === 'software-development-lifecycle') files = softwareDevelopmentLifecycleFiles();
  else if (manifest.slug === 'engineering-decisions-lessons') files = engineeringDecisionsLessonsFiles();
  cachedBundledFiles.set(manifest.slug, files);
  return files;
}
