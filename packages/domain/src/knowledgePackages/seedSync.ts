/**
 * D5 — Context Seed remains authority. Glossary is derived.
 * Detect stale entries; propose updates; never silently overwrite curated corrections.
 */

import fs from 'node:fs';
import path from 'node:path';
import { splitFrontmatter } from '../wiki/frontmatter.js';
import { sha256 } from '../wiki/paths.js';
import { glossaryEntryMarkdown, type GlossaryTerm } from './packs/businessDomainGlossary.js';
import type { KnowledgePackageConflict } from './types.js';

export type StaleGlossaryEntry = {
  id: string;
  localPath: string;
  reason: 'seed_changed' | 'missing_in_seed' | 'local_curated';
  seedDefinitionHash?: string;
  localDefinitionHash?: string;
  proposedMarkdown?: string;
};

export type GlossarySyncProposal = {
  packageSlug: string;
  seedSourceHash: string;
  stale: StaleGlossaryEntry[];
  conflicts: KnowledgePackageConflict[];
};

function definitionHash(markdown: string): string {
  const { body } = splitFrontmatter(markdown);
  return sha256(body.trim());
}

function readOverrideOrLocal(libraryRoot: string, installPath: string, overridesPath: string | undefined, relativePath: string): {
  markdown: string;
  curated: boolean;
  absolute: string;
} | undefined {
  if (overridesPath) {
    const overrideAbs = path.join(libraryRoot, overridesPath, relativePath);
    if (fs.existsSync(overrideAbs)) {
      return { markdown: fs.readFileSync(overrideAbs, 'utf8'), curated: true, absolute: overrideAbs };
    }
  }
  const localAbs = path.join(libraryRoot, installPath, relativePath);
  if (!fs.existsSync(localAbs)) return undefined;
  return { markdown: fs.readFileSync(localAbs, 'utf8'), curated: false, absolute: localAbs };
}

/**
 * Compare installed glossary entries to freshly extracted seed terms.
 * Curated overrides are never proposed for silent overwrite — flagged as local_curated.
 */
export function proposeGlossarySeedSync(input: {
  libraryRoot: string;
  packageSlug: string;
  installPath: string;
  overridesPath?: string;
  seedSourceHash: string;
  seedTerms: readonly GlossaryTerm[];
  inventory: readonly { id: string; relativePath: string }[];
}): GlossarySyncProposal {
  const stale: StaleGlossaryEntry[] = [];
  const conflicts: KnowledgePackageConflict[] = [];
  const seedById = new Map(input.seedTerms.map((t) => [t.id, t]));

  for (const item of input.inventory) {
    const local = readOverrideOrLocal(input.libraryRoot, input.installPath, input.overridesPath, item.relativePath);
    const seedTerm = seedById.get(item.id);
    if (!local) {
      if (seedTerm) {
        stale.push({
          id: item.id,
          localPath: path.join(input.installPath, item.relativePath).replaceAll('\\', '/'),
          reason: 'seed_changed',
          proposedMarkdown: glossaryEntryMarkdown(seedTerm),
          seedDefinitionHash: definitionHash(glossaryEntryMarkdown(seedTerm)),
        });
      }
      continue;
    }

    if (!seedTerm) {
      stale.push({
        id: item.id,
        localPath: path.relative(input.libraryRoot, local.absolute).replaceAll('\\', '/'),
        reason: 'missing_in_seed',
        localDefinitionHash: definitionHash(local.markdown),
      });
      continue;
    }

    const proposed = glossaryEntryMarkdown(seedTerm);
    const seedHash = definitionHash(proposed);
    const localHash = definitionHash(local.markdown);
    if (seedHash === localHash) continue;

    if (local.curated) {
      stale.push({
        id: item.id,
        localPath: path.relative(input.libraryRoot, local.absolute).replaceAll('\\', '/'),
        reason: 'local_curated',
        seedDefinitionHash: seedHash,
        localDefinitionHash: localHash,
        proposedMarkdown: proposed,
      });
      conflicts.push({
        entryId: item.id,
        reason: 'local_modified',
        localPath: path.relative(input.libraryRoot, local.absolute).replaceAll('\\', '/'),
        incomingHash: sha256(proposed),
        localHash: sha256(local.markdown),
      });
      continue;
    }

    stale.push({
      id: item.id,
      localPath: path.relative(input.libraryRoot, local.absolute).replaceAll('\\', '/'),
      reason: 'seed_changed',
      seedDefinitionHash: seedHash,
      localDefinitionHash: localHash,
      proposedMarkdown: proposed,
    });
  }

  return {
    packageSlug: input.packageSlug,
    seedSourceHash: input.seedSourceHash,
    stale,
    conflicts,
  };
}
