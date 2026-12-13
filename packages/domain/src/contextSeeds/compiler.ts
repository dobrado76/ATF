import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { stringify as stringifyYaml } from 'yaml';
import { canReadScoped, type AgentRelevance, type KnowledgePrincipal } from '../wiki/access.js';
import { writeAtomic } from '../wiki/paths.js';
import { resolveSeedDependencyGraph } from './dependencies.js';
import { collectSeedEntries, validateSeedSource } from './ingest.js';
import type {
  CompilePreviewResult,
  CompileSeedRequest,
  CompileSeedResult,
  LiveMccFact,
  SeedIndex,
  SeedSourceConfig,
} from './types.js';
import { buildDeterministicZipBuffer } from './zipReader.js';

const SECRET_PATH_RE = /(?:^|\/)(?:\.env|secrets?|credentials?|tokens?|private[-_]?keys?|telegram\.json|journal-r2|buffer-marketing)/i;

function isSecretOrUnsafePath(rel: string): boolean {
  return SECRET_PATH_RE.test(rel.replaceAll('\\', '/'));
}

function sha16(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('hex').slice(0, 16);
}

type CompiledFileEntry = {
  relativePath: string;
  bytes: Buffer;
  contentHash: string;
  sizeBytes: number;
  sourceSeedId?: string;
};

export type CompileSourcesInput = {
  libraryRoot?: string;
  request: CompileSeedRequest;
  principal: KnowledgePrincipal;
  configs: readonly SeedSourceConfig[];
  indices: ReadonlyMap<string, SeedIndex>;
  liveMccFacts?: readonly LiveMccFact[];
  wikiPages?: ReadonlyArray<{
    id: string;
    title: string;
    relativePath: string;
    markdown: string;
    scope: 'organization' | 'project' | 'restricted';
    projectIds: string[];
    agentRelevance?: AgentRelevance;
  }>;
  orgBriefMarkdown?: string;
};

function gatherCompiledFiles(input: CompileSourcesInput): {
  files: CompiledFileEntry[];
  excludedCount: number;
  resolvedDependencies: string[];
  unresolvedDependencies: string[];
  limitations: string[];
} {
  const { request, principal, configs, indices } = input;
  const limitations: string[] = [];
  const excludedSet = new Set((request.excludePaths ?? []).map((p) => p.replaceAll('\\', '/').toLowerCase()));
  let excludedCount = 0;

  if (request.profile === 'historical_snapshot' && request.historicalRevisionAt) {
    const hasHistory = (input.liveMccFacts ?? []).some((f) => f.updatedAt && f.updatedAt <= request.historicalRevisionAt!);
    if (!hasHistory) {
      limitations.push(`Historical snapshot requested at ${request.historicalRevisionAt}; full per-revision git history was not supplied, so matching available records are exported with this limitation noted.`);
    }
  }

  // Resolve authorised source seeds and dependency strategy.
  const selectedIds = request.sourceSeedIds?.length
    ? request.sourceSeedIds
    : configs.filter((c) => c.enabled).map((c) => c.id);

  const resolvedSeedSet = new Set<string>();
  const unresolvedDeps = new Set<string>();
  const referencedDeps: Array<{ seedId: string; versionConstraint?: string; optional?: boolean }> = [];

  for (const seedId of selectedIds) {
    const cfg = configs.find((c) => c.id === seedId && c.enabled);
    if (!cfg) continue;
    if (!canReadScoped(principal, { scope: cfg.scope, projectIds: cfg.projectIds ?? [] })) {
      excludedCount += 1;
      continue;
    }
    if (request.projectIds?.length && cfg.scope === 'project' && !(cfg.projectIds ?? []).some((p) => request.projectIds!.includes(p))) {
      excludedCount += 1;
      continue;
    }

    resolvedSeedSet.add(cfg.id);
    const graph = resolveSeedDependencyGraph({ rootSeedId: cfg.id, configs, indices });
    for (const miss of graph.missingDependencies) unresolvedDeps.add(miss.missingSeedId);

    if (request.dependencyStrategy === 'self_contained') {
      for (const depId of graph.resolvedSeedIds) {
        const depCfg = configs.find((c) => c.id === depId && c.enabled);
        if (depCfg && canReadScoped(principal, { scope: depCfg.scope, projectIds: depCfg.projectIds ?? [] })) {
          resolvedSeedSet.add(depId);
        } else {
          unresolvedDeps.add(depId);
        }
      }
    } else {
      for (const dep of cfg.dependencies ?? []) {
        referencedDeps.push({ seedId: dep.seedId, versionConstraint: dep.versionConstraint, optional: dep.optional });
      }
    }
  }

  const dedupeByRel = new Map<string, CompiledFileEntry>();
  const seenHashes = new Set<string>();
  const addFile = (relativePath: string, bytes: Buffer, sourceSeedId?: string) => {
    const cleanRel = relativePath.replaceAll('\\', '/').replace(/^\/+/, '');
    if (!cleanRel || isSecretOrUnsafePath(cleanRel) || excludedSet.has(cleanRel.toLowerCase())) {
      excludedCount += 1;
      return;
    }
    const hash = sha16(bytes);
    if (dedupeByRel.has(cleanRel)) return;
    if (request.dependencyStrategy === 'self_contained' && sourceSeedId && seenHashes.has(`${cleanRel}:${hash}`)) {
      return;
    }
    seenHashes.add(`${cleanRel}:${hash}`);
    dedupeByRel.set(cleanRel, {
      relativePath: cleanRel,
      bytes,
      contentHash: hash,
      sizeBytes: bytes.length,
      ...(sourceSeedId ? { sourceSeedId } : {}),
    });
  };

  // Permitted live facts & wiki pages.
  const permittedFacts = (input.liveMccFacts ?? []).filter((fact) => {
    if (request.projectIds?.length && fact.projectId && !request.projectIds.includes(fact.projectId)) return false;
    if (request.profile === 'historical_snapshot' && request.historicalRevisionAt && fact.updatedAt && fact.updatedAt > request.historicalRevisionAt) {
      return false;
    }
    return !fact.projectId || canReadScoped(principal, { scope: 'project', projectIds: [fact.projectId] });
  });

  const permittedWiki = (input.wikiPages ?? []).filter((page) => {
    if (request.projectIds?.length && page.scope === 'project' && !page.projectIds.some((p) => request.projectIds!.includes(p))) {
      return false;
    }
    return canReadScoped(principal, { scope: page.scope, projectIds: page.projectIds, agentRelevance: page.agentRelevance });
  });

  if (request.profile === 'compact_orientation') {
    const startMd = [
      `# ${request.title} — Compact Orientation Seed`,
      '',
      '## Purpose',
      '',
      input.orgBriefMarkdown?.trim() || 'Compact orientation Context Seed compiled from authorised MCC library sources.',
      '',
      '## Navigation',
      '',
      '- `knowledge/entities.jsonl` — active scoped projects, tasks, campaigns, and decisions.',
      '- Request deeper retrieval via `searchContextSeeds`, `expandContextPassage`, and `queryContextGraph`.',
      '',
    ].join('\n');
    addFile('START_HERE.md', Buffer.from(startMd, 'utf8'));
    if (permittedFacts.length) {
      const entitiesLines = permittedFacts.slice(0, 60).map((f) => JSON.stringify({
        id: f.id,
        label: f.title,
        type: f.sourceKind,
        domain: 'Operations',
        summary: f.summary,
        status: f.status,
        source_support: 'documented',
        evidence_ids: [],
      }));
      addFile('knowledge/entities.jsonl', Buffer.from(`${entitiesLines.join('\n')}\n`, 'utf8'));
    }
  } else {
    // Full / Scoped / Historical Snapshot: collect source entries from resolved seeds + permitted MCC facts/wiki.
    for (const seedId of [...resolvedSeedSet].sort()) {
      const cfg = configs.find((c) => c.id === seedId);
      if (!cfg) continue;
      try {
        const collected = collectSeedEntries({ libraryRoot: input.libraryRoot, config: cfg });
        for (const entry of collected.entries) {
          if (/^MANIFEST\.(?:ya?ml|json)$/i.test(entry.relativePath)) continue; // compiler generates unified manifest
          if (request.allowedDomains?.length) {
            const top = entry.relativePath.split('/')[0] ?? '';
            const matchesDom = request.allowedDomains.some((d) =>
              top.toLowerCase() === d.toLowerCase() || entry.relativePath.toLowerCase().includes(d.toLowerCase()));
            if (!matchesDom && !entry.relativePath.startsWith('knowledge/')) {
              excludedCount += 1;
              continue;
            }
          }
          const prefixedPath = resolvedSeedSet.size > 1 && request.dependencyStrategy === 'self_contained' && seedId !== selectedIds[0]
            ? `dependencies/${seedId}/${entry.relativePath}`
            : entry.relativePath;
          addFile(prefixedPath, entry.bytes, seedId);
        }
      } catch {
        unresolvedDeps.add(seedId);
        limitations.push(`Could not read source entries from seed “${seedId}”.`);
      }
    }

    if (permittedFacts.length) {
      const existingEnt = dedupeByRel.get('knowledge/entities.jsonl');
      const existingLines = existingEnt ? existingEnt.bytes.toString('utf8').split(/\r?\n/).filter(Boolean) : [];
      const factLines = permittedFacts.map((f) => JSON.stringify({
        id: f.id,
        label: f.title,
        type: f.sourceKind,
        domain: 'Operations',
        summary: f.summary,
        status: f.status,
        source_support: 'documented',
        evidence_ids: [],
      }));
      const merged = [...existingLines, ...factLines].join('\n');
      dedupeByRel.set('knowledge/entities.jsonl', {
        relativePath: 'knowledge/entities.jsonl',
        bytes: Buffer.from(`${merged}\n`, 'utf8'),
        contentHash: sha16(`${merged}\n`),
        sizeBytes: Buffer.byteLength(`${merged}\n`, 'utf8'),
      });
    }

    for (const page of permittedWiki) {
      addFile(`wiki/${page.relativePath}`, Buffer.from(page.markdown, 'utf8'));
    }

    if (input.orgBriefMarkdown?.trim()) {
      addFile('START_HERE.md', Buffer.from(input.orgBriefMarkdown, 'utf8'));
    }
  }

  const sortedFiles = [...dedupeByRel.values()].sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  const includedDomains = [...new Set(sortedFiles.map((f) => f.relativePath.split('/')[0] || 'root'))].sort();
  const manifest = {
    package: request.packageId,
    title: request.title,
    version: request.version ?? '1.0.0',
    format: 'mmg-context-seed-compiled-v1',
    profile: request.profile,
    dependencyStrategy: request.dependencyStrategy,
    generated: request.deterministicTimestamp ?? new Date().toISOString(),
    domains: includedDomains,
    dependencies: request.dependencyStrategy === 'referenced' ? referencedDeps : [],
    bundledDependencies: request.dependencyStrategy === 'self_contained' ? [...resolvedSeedSet].filter((id) => id !== selectedIds[0]) : [],
    unresolvedDependencies: [...unresolvedDeps].sort(),
    limitations,
    files: sortedFiles.map((f) => ({
      path: f.relativePath,
      sha256_16: f.contentHash,
      bytes: f.sizeBytes,
    })),
  };

  const manifestBytes = Buffer.from(stringifyYaml(manifest, { sortMapEntries: true }), 'utf8');
  const finalFiles: CompiledFileEntry[] = [
    {
      relativePath: 'MANIFEST.yaml',
      bytes: manifestBytes,
      contentHash: sha16(manifestBytes),
      sizeBytes: manifestBytes.length,
    },
    ...sortedFiles,
  ];

  return {
    files: finalFiles,
    excludedCount,
    resolvedDependencies: [...resolvedSeedSet].sort(),
    unresolvedDependencies: [...unresolvedDeps].sort(),
    limitations,
  };
}

export function previewContextSeedCompilation(input: CompileSourcesInput): CompilePreviewResult {
  const gathered = gatherCompiledFiles(input);
  return {
    ok: gathered.files.length > 0,
    packageId: input.request.packageId,
    profile: input.request.profile,
    dependencyStrategy: input.request.dependencyStrategy,
    includedFiles: gathered.files.map((f) => ({
      relativePath: f.relativePath,
      contentHash: f.contentHash,
      sizeBytes: f.sizeBytes,
      ...(f.sourceSeedId ? { sourceSeedId: f.sourceSeedId } : {}),
    })),
    excludedCount: gathered.excludedCount,
    resolvedDependencies: gathered.resolvedDependencies,
    unresolvedDependencies: gathered.unresolvedDependencies,
    limitations: gathered.limitations,
    totalBytes: gathered.files.reduce((sum, f) => sum + f.sizeBytes, 0),
  };
}

/**
 * Compile a portable, reproducible Context Seed into either a folder or deterministic ZIP archive
 * and validate the resulting package before returning.
 */
export function compileContextSeed(input: CompileSourcesInput): CompileSeedResult {
  const { request } = input;
  const outputPath = path.resolve(request.outputPath);
  if (!outputPath) return { ok: false, message: 'Output path is required.' };

  const gathered = gatherCompiledFiles(input);
  if (!gathered.files.length) {
    return { ok: false, message: 'No authorised files matched the compilation scope.' };
  }

  const manifestEntry = gathered.files.find((f) => f.relativePath === 'MANIFEST.yaml')!;
  if (request.outputFormat === 'folder') {
    fs.mkdirSync(outputPath, { recursive: true });
    for (const file of gathered.files) {
      writeAtomic(path.join(outputPath, file.relativePath), file.bytes);
    }
    const validation = validateSeedSource({
      config: {
        id: request.packageId,
        title: request.title,
        enabled: true,
        sourceType: 'external_dir',
        sourcePath: outputPath,
        scope: 'organization',
      },
    });
    return {
      ok: true,
      outputPath,
      outputFormat: 'folder',
      manifestHash: manifestEntry.contentHash,
      writtenFiles: gathered.files.map((f) => f.relativePath),
      fileCount: gathered.files.length,
      totalBytes: gathered.files.reduce((sum, f) => sum + f.sizeBytes, 0),
      validated: validation.ok,
      limitations: gathered.limitations,
    };
  }

  const zipPath = outputPath.toLowerCase().endsWith('.zip') ? outputPath : `${outputPath}.zip`;
  const zipBuf = buildDeterministicZipBuffer(
    gathered.files.map((f) => ({ relativePath: f.relativePath, bytes: f.bytes })),
  );
  writeAtomic(zipPath, zipBuf);
  const validation = validateSeedSource({
    config: {
      id: request.packageId,
      title: request.title,
      enabled: true,
      sourceType: 'external_zip',
      sourcePath: zipPath,
      scope: 'organization',
    },
  });
  return {
    ok: true,
    outputPath: zipPath,
    outputFormat: 'zip',
    manifestHash: manifestEntry.contentHash,
    writtenFiles: gathered.files.map((f) => f.relativePath),
    fileCount: gathered.files.length,
    totalBytes: zipBuf.length,
    validated: validation.ok,
    limitations: gathered.limitations,
  };
}
