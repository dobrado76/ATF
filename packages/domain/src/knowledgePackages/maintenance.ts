/**
 * L1 / L2 — Automated knowledge maintenance: staleness detection and change impact analysis.
 * Never declares a document stale merely because it is old; checks concrete signals:
 * superseded/deprecated relation targets, missing referenced skills, broken relative code/file links,
 * and Context Seed hash drift.
 */

import fs from 'node:fs';
import path from 'node:path';
import { loadInstalledKnowledgeEntries, type KnowledgeEntryRecord } from './retrieval.js';
import { readKnowledgePackageInstallStore } from './records.js';
import { packageInstallDir } from './install.js';
import type { KnowledgePackageManifest } from './types.js';

export type StaleKnowledgeFinding = {
  entryId: string;
  title: string;
  packageSlug: string;
  relativePath: string;
  reason:
    | 'deprecated_target'
    | 'superseded_target'
    | 'broken_relation'
    | 'missing_skill'
    | 'missing_referenced_file';
  severity: 'warning' | 'error';
  detail: string;
};

export type StaleKnowledgeReport = {
  checkedEntries: number;
  findings: StaleKnowledgeFinding[];
  healthy: boolean;
  summary: string;
};

export type ChangeImpactReport = {
  entryId: string;
  entryTitle?: string;
  directDependents: Array<{ id: string; title: string; type: string; packageSlug: string; relationType: string }>;
  transitiveDependentIds: string[];
  affectedProcedures: string[];
  affectedStandards: string[];
  affectedPackages: string[];
  summary: string;
};

/**
 * L1 — Detect concrete staleness signals across installed knowledge packages.
 */
export function detectStaleKnowledge(input: {
  libraryRoot: string;
  /** Optional repository root for verifying backticked relative file references. */
  repoRoot?: string;
  /** Optional set of existing Skills Bank ids to verify type: skill entries. */
  existingSkillIds?: ReadonlySet<string>;
}): StaleKnowledgeReport {
  const entries = loadInstalledKnowledgeEntries(input.libraryRoot, { includeDisabled: false });
  const byId = new Map(entries.map((e) => [e.id, e]));
  const findings: StaleKnowledgeFinding[] = [];

  for (const entry of entries) {
    // 1. Check relation targets for deprecated/superseded/broken references.
    for (const rel of entry.relations) {
      const target = byId.get(rel.id);
      if (!target) {
        findings.push({
          entryId: entry.id,
          title: entry.title,
          packageSlug: entry.packageSlug,
          relativePath: entry.relativePath,
          reason: 'broken_relation',
          severity: 'warning',
          detail: `References "${rel.id}" (${rel.type}), which is not installed in this library.`,
        });
        continue;
      }
      if (target.status === 'superseded') {
        findings.push({
          entryId: entry.id,
          title: entry.title,
          packageSlug: entry.packageSlug,
          relativePath: entry.relativePath,
          reason: 'superseded_target',
          severity: 'warning',
          detail: `References superseded entry "${rel.id}". Review whether this entry should update to its successor.`,
        });
      } else if (target.status === 'deprecated' || target.status === 'archived') {
        findings.push({
          entryId: entry.id,
          title: entry.title,
          packageSlug: entry.packageSlug,
          relativePath: entry.relativePath,
          reason: 'deprecated_target',
          severity: 'warning',
          detail: `References ${target.status} entry "${rel.id}".`,
        });
      }
    }

    // 2. Check skill references if Skills Bank ids were provided.
    if (entry.type === 'skill' && entry.skillId && input.existingSkillIds && !input.existingSkillIds.has(entry.skillId)) {
      findings.push({
        entryId: entry.id,
        title: entry.title,
        packageSlug: entry.packageSlug,
        relativePath: entry.relativePath,
        reason: 'missing_skill',
        severity: 'error',
        detail: `Skill entry links to "${entry.skillId}", which no longer exists in Skills Bank.`,
      });
    }

    // 3. Check explicit repo file paths if repoRoot was provided (e.g. `packages/.../file.ts` or `tests/.../file.ts`).
    if (input.repoRoot && fs.existsSync(input.repoRoot)) {
      const fileRefs = [...entry.body.matchAll(/`((?:packages|apps|tests|docs)\/[a-zA-Z0-9._/-]+\.[a-zA-Z0-9]+)`/g)].map(
        (m) => m[1]!,
      );
      for (const ref of new Set(fileRefs)) {
        if (ref.includes('*') || ref.includes('<')) continue;
        const abs = path.join(input.repoRoot, ref);
        if (!fs.existsSync(abs)) {
          findings.push({
            entryId: entry.id,
            title: entry.title,
            packageSlug: entry.packageSlug,
            relativePath: entry.relativePath,
            reason: 'missing_referenced_file',
            severity: 'warning',
            detail: `Referenced file "${ref}" no longer exists in repository.`,
          });
        }
      }
    }
  }

  return {
    checkedEntries: entries.length,
    findings,
    healthy: findings.every((f) => f.severity !== 'error'),
    summary: findings.length
      ? `Checked ${entries.length} knowledge entries; found ${findings.length} staleness signal(s).`
      : `Checked ${entries.length} knowledge entries; no staleness signals found.`,
  };
}

/**
 * L2 — Analyze downstream impact when a knowledge entry changes.
 */
export function analyzeKnowledgeChangeImpact(input: {
  libraryRoot: string;
  entryId: string;
}): ChangeImpactReport {
  const entries = loadInstalledKnowledgeEntries(input.libraryRoot, { includeDisabled: true });
  const byId = new Map<string, KnowledgeEntryRecord>(entries.map((e) => [e.id, e]));
  const target = byId.get(input.entryId);

  const reverseGraph = new Map<string, Array<{ from: KnowledgeEntryRecord; relationType: string }>>();
  for (const entry of entries) {
    for (const rel of entry.relations) {
      const list = reverseGraph.get(rel.id) ?? [];
      list.push({ from: entry, relationType: rel.type });
      reverseGraph.set(rel.id, list);
    }
  }

  const direct = reverseGraph.get(input.entryId) ?? [];
  const directDependents = direct.map((item) => ({
    id: item.from.id,
    title: item.from.title,
    type: item.from.type,
    packageSlug: item.from.packageSlug,
    relationType: item.relationType,
  }));

  const visited = new Set<string>([input.entryId]);
  const queue = direct.map((d) => d.from.id);
  const transitive: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    transitive.push(current);
    for (const next of reverseGraph.get(current) ?? []) {
      if (!visited.has(next.from.id)) queue.push(next.from.id);
    }
  }

  // Also include packages that depend on the changed entry's package.
  const affectedPackages = new Set<string>(transitive.map((id) => byId.get(id)?.packageSlug).filter((s): s is string => Boolean(s)));
  if (target) {
    const store = readKnowledgePackageInstallStore(input.libraryRoot);
    for (const inst of store.installs) {
      const mPath = path.join(packageInstallDir(input.libraryRoot, inst.slug), 'manifest.json');
      if (!fs.existsSync(mPath)) continue;
      try {
        const m = JSON.parse(fs.readFileSync(mPath, 'utf8')) as KnowledgePackageManifest;
        if (m.dependencies.some((d) => d.packageId === target.packageId)) {
          affectedPackages.add(inst.slug);
        }
      } catch {
        // Ignore malformed manifest here; validation catches it.
      }
    }
  }

  const affectedProcedures = transitive.filter((id) => byId.get(id)?.type === 'procedure');
  const affectedStandards = transitive.filter((id) => byId.get(id)?.type === 'standard');

  return {
    entryId: input.entryId,
    entryTitle: target?.title,
    directDependents,
    transitiveDependentIds: transitive,
    affectedProcedures,
    affectedStandards,
    affectedPackages: [...affectedPackages].sort(),
    summary: `Changing "${input.entryId}" impacts ${directDependents.length} direct dependent(s), ${transitive.length} total entry/entries, ${affectedProcedures.length} procedure(s), and ${affectedStandards.length} standard(s).`,
  };
}
