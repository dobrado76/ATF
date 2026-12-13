import type { SeedConfigFile, SeedSourceConfig } from '../contextSeeds/types.js';
import type { KnowledgePackageInstallRecord, KnowledgePackageManifest } from './types.js';

/** Resolve the Context Seed id for an installed (or about-to-install) knowledge package. */
export function knowledgePackageSeedId(manifest: Pick<KnowledgePackageManifest, 'contextSeedId' | 'slug'>): string {
  return manifest.contextSeedId ?? `kpkg-${manifest.slug}`;
}

/**
 * Ensure an installed knowledge package is declared as a Context Seed (library_dir).
 * Does not rebuild indexes — caller invokes existing context seed rebuild.
 */
export function upsertKnowledgePackageSeed(
  config: SeedConfigFile,
  input: {
    manifest: KnowledgePackageManifest;
    record: KnowledgePackageInstallRecord;
  },
): SeedConfigFile {
  const seedId = knowledgePackageSeedId(input.manifest);
  const existing = config.seeds.find((item) => item.id === seedId);
  const nextSeed: SeedSourceConfig = {
    id: seedId,
    title: input.manifest.name,
    enabled: input.record.enabled,
    sourceType: 'library_dir',
    sourcePath: input.record.installPath,
    scope: input.manifest.access.installScope,
    projectIds: input.manifest.access.projectIds,
    authorityPriority: input.manifest.authority === 'mandatory' ? 5 : 2,
    allowedDomains: input.manifest.domains,
    // Preserve prior indexing knobs when re-installing; otherwise use the same defaults as demos.
    rerankerMode: existing?.rerankerMode ?? 'term_overlap',
    embeddingConfig: existing?.embeddingConfig ?? { providerId: 'local-tfidf-v1', modelVersion: '1' },
    updatedAt: input.record.updatedAt,
  };

  const seeds = existing
    ? config.seeds.map((item) => (item.id === seedId ? { ...item, ...nextSeed } : item))
    : [...config.seeds, nextSeed];

  return { ...config, schemaVersion: config.schemaVersion ?? '1.0.0', seeds };
}

export function removeKnowledgePackageSeed(config: SeedConfigFile, seedId: string): SeedConfigFile {
  return {
    ...config,
    seeds: config.seeds.filter((item) => item.id !== seedId),
  };
}
