import fs from 'node:fs';
import path from 'node:path';
import { stringify as stringifyYaml } from 'yaml';
import { canReadScoped, type KnowledgePrincipal } from '../wiki/access.js';
import { writeAtomic } from '../wiki/paths.js';
import type { LiveMccFact } from './types.js';

export type ExportContextSeedInput = {
  targetDir: string;
  packageName: string;
  version?: string;
  principal: KnowledgePrincipal;
  facts: readonly LiveMccFact[];
  wikiPages?: ReadonlyArray<{
    id: string;
    title: string;
    relativePath: string;
    markdown: string;
    scope: 'organization' | 'project' | 'restricted';
    projectIds: string[];
  }>;
};

export type ExportContextSeedResult = {
  ok: true;
  targetDir: string;
  writtenFiles: string[];
  exportedFacts: number;
  exportedPages: number;
};

/**
 * Exports approved, principal-scoped MCC library knowledge into a portable
 * Context Seed directory without leaking restricted material.
 */
export function exportLibraryToContextSeed(input: ExportContextSeedInput): ExportContextSeedResult {
  const dir = path.resolve(input.targetDir);
  fs.mkdirSync(dir, { recursive: true });
  const writtenFiles: string[] = [];

  const permittedFacts = input.facts.filter((fact) =>
    !fact.projectId || canReadScoped(input.principal, { scope: 'project', projectIds: [fact.projectId] }));
  const permittedPages = (input.wikiPages ?? []).filter((page) =>
    canReadScoped(input.principal, { scope: page.scope, projectIds: page.projectIds }));

  const manifest = {
    package: input.packageName,
    version: input.version ?? '1.0.0',
    generated: new Date().toISOString(),
    format: 'mmg-context-seed-export-v1',
    counts: {
      facts: permittedFacts.length,
      pages: permittedPages.length,
    },
  };
  const manifestPath = path.join(dir, 'MANIFEST.yaml');
  writeAtomic(manifestPath, Buffer.from(stringifyYaml(manifest), 'utf8'));
  writtenFiles.push('MANIFEST.yaml');

  const entitiesLines = permittedFacts.map((fact) => JSON.stringify({
    id: fact.id,
    label: fact.title,
    type: fact.sourceKind,
    domain: 'Operations',
    summary: fact.summary,
    status: fact.status,
    source_support: 'documented',
    evidence_ids: [],
  }));
  const entitiesPath = path.join(dir, 'knowledge', 'entities.jsonl');
  writeAtomic(entitiesPath, Buffer.from(entitiesLines.join('\n') + (entitiesLines.length ? '\n' : ''), 'utf8'));
  writtenFiles.push('knowledge/entities.jsonl');

  for (const page of permittedPages) {
    const cleanRel = page.relativePath.replaceAll('\\', '/').replace(/^\/+/, '');
    const outPath = path.join(dir, 'wiki', cleanRel);
    writeAtomic(outPath, Buffer.from(page.markdown, 'utf8'));
    writtenFiles.push(`wiki/${cleanRel}`);
  }

  return {
    ok: true,
    targetDir: dir,
    writtenFiles,
    exportedFacts: permittedFacts.length,
    exportedPages: permittedPages.length,
  };
}
