import fs from 'node:fs';
import path from 'node:path';
import { tokenize } from '../search/semantic.js';
import { writeAtomic } from '../wiki/paths.js';
import { resolveSeedDependencyGraph } from './dependencies.js';
import { collectSeedEntries } from './ingest.js';
import type {
  KnowledgeIntegrityFinding,
  KnowledgeIntegrityReport,
  LiveMccFact,
  SeedIndex,
  SeedSourceConfig,
} from './types.js';

export function knowledgeIntegrityPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'knowledge-integrity.json');
}

export function readKnowledgeIntegrityReport(libraryRoot: string): KnowledgeIntegrityReport | undefined {
  const file = knowledgeIntegrityPath(libraryRoot);
  if (!fs.existsSync(file)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as KnowledgeIntegrityReport;
  } catch {
    return undefined;
  }
}

export function writeKnowledgeIntegrityReport(libraryRoot: string, report: KnowledgeIntegrityReport): KnowledgeIntegrityReport {
  writeAtomic(knowledgeIntegrityPath(libraryRoot), Buffer.from(`${JSON.stringify(report, null, 2)}\n`, 'utf8'));
  return report;
}

/**
 * Deterministic Knowledge Integrity audit across configured Context Seeds,
 * entity/relationship graphs, live MCC operational records, and dependencies.
 * Never silently modifies canonical files.
 */
export function runKnowledgeIntegrityCheck(input: {
  libraryRoot?: string;
  configs: readonly SeedSourceConfig[];
  indices: ReadonlyMap<string, SeedIndex>;
  liveMccFacts?: readonly LiveMccFact[];
  now?: string;
}): KnowledgeIntegrityReport {
  const now = input.now ?? new Date().toISOString();
  const findings: KnowledgeIntegrityFinding[] = [];
  const seenEntityRevisions = new Map<string, Array<{ seedId: string; summary: string; authority?: string }>>();

  for (const cfg of input.configs) {
    if (!cfg.enabled) continue;
    const index = input.indices.get(cfg.id);
    if (!index) {
      findings.push({
        id: `int-unindexed-${cfg.id}`,
        kind: 'stale_source',
        severity: 'warning',
        seedId: cfg.id,
        sourceRef: cfg.sourcePath,
        summary: `Enabled Context Seed “${cfg.title}” has not been indexed.`,
        remediationHint: 'Run Build index in Settings → General → Context Seeds & RAG.',
        detectedAt: now,
        status: 'open',
      });
      continue;
    }

    // 1. Source change / staleness vs indexed sourceHash.
    try {
      const live = collectSeedEntries({ libraryRoot: input.libraryRoot, config: cfg });
      if (live.sourceHash !== index.sourceHash) {
        findings.push({
          id: `int-stale-${cfg.id}`,
          kind: 'stale_source',
          severity: 'warning',
          seedId: cfg.id,
          sourceRef: cfg.sourcePath,
          summary: `Context Seed “${cfg.title}” changed on disk since ${index.indexedAt}.`,
          remediationHint: 'Run Incremental rebuild to refresh changed documents and vectors.',
          detectedAt: now,
          status: 'open',
        });
      }
    } catch (error) {
      findings.push({
        id: `int-missing-src-${cfg.id}`,
        kind: 'missing_reference',
        severity: 'critical',
        seedId: cfg.id,
        sourceRef: cfg.sourcePath,
        summary: `Context Seed source unavailable: ${error instanceof Error ? error.message : String(error)}`,
        remediationHint: 'Verify directory or ZIP path in Context Seeds configuration.',
        detectedAt: now,
        status: 'open',
      });
    }

    // 2. Broken relationship links & missing entity profile documents.
    const docPaths = new Set(index.documents.map((d) => d.relativePath));
    const entityIds = new Set(index.entities.map((e) => e.id));
    for (const ent of index.entities) {
      if (ent.profilePath && !docPaths.has(ent.profilePath)) {
        findings.push({
          id: `int-profile-${cfg.id}-${ent.id}`,
          kind: 'missing_reference',
          severity: 'warning',
          seedId: cfg.id,
          sourceRef: ent.id,
          relatedRef: ent.profilePath,
          summary: `Entity ${ent.id} references missing profile document ${ent.profilePath}.`,
          remediationHint: 'Verify entity profile_path or restore missing source file.',
          detectedAt: now,
          status: 'open',
        });
      }
      const list = seenEntityRevisions.get(ent.id) ?? [];
      list.push({ seedId: cfg.id, summary: ent.summary, authority: ent.authority });
      seenEntityRevisions.set(ent.id, list);
    }

    for (const rel of index.relationships) {
      if (!entityIds.has(rel.fromId) || !entityIds.has(rel.toId)) {
        findings.push({
          id: `int-rel-${cfg.id}-${rel.id}`,
          kind: 'broken_relationship',
          severity: 'warning',
          seedId: cfg.id,
          sourceRef: rel.sourcePath,
          relatedRef: `${rel.fromId}->${rel.toId}`,
          summary: `Relationship ${rel.id} (${rel.fromId} -> ${rel.toId}) points to an unindexed entity.`,
          remediationHint: 'Check dependent Context Seeds or entities.jsonl for the missing endpoint.',
          detectedAt: now,
          status: 'open',
        });
      }
    }

    // 3. Seed dependencies (missing required dependencies / circular dependencies / version mismatches).
    const deps = resolveSeedDependencyGraph({
      rootSeedId: cfg.id,
      configs: input.configs,
      indices: input.indices,
    });
    for (const miss of deps.missingDependencies) {
      if (miss.optional) continue;
      findings.push({
        id: `int-dep-miss-${miss.fromSeedId}-${miss.missingSeedId}`,
        kind: 'missing_reference',
        severity: 'warning',
        seedId: miss.fromSeedId,
        sourceRef: cfg.id,
        relatedRef: miss.missingSeedId,
        summary: miss.reason,
        remediationHint: `Attach or enable Context Seed “${miss.missingSeedId}”.`,
        detectedAt: now,
        status: 'open',
      });
    }
    for (const cycle of deps.circularChains) {
      findings.push({
        id: `int-dep-cycle-${cycle.join('-')}`,
        kind: 'broken_relationship',
        severity: 'warning',
        seedId: cfg.id,
        sourceRef: cfg.id,
        summary: `Circular Context Seed dependency chain detected: ${cycle.join(' -> ')}.`,
        remediationHint: 'Remove the back-edge in context-seeds.json.',
        detectedAt: now,
        status: 'open',
      });
    }

    // 4. Live MCC operational facts vs archival seed statements (stale technical docs / superseded specs).
    for (const fact of input.liveMccFacts ?? []) {
      const factTokens = tokenize(fact.title);
      if (!factTokens.length) continue;
      for (const passage of index.passages) {
        const hay = `${passage.heading} ${passage.text}`.toLowerCase();
        const overlap = factTokens.filter((t) => hay.includes(t)).length;
        if (overlap < Math.min(2, factTokens.length)) continue;

        const saysComplete = /\b(?:completed|finished|shipped|closed|done)\b/i.test(passage.text);
        const liveOpen = ['planned', 'in_progress', 'active', 'blocked', 'paused', 'awaiting_review', 'delegated'].includes(fact.status ?? '');
        const saysOpen = /\b(?:in progress|planned|not started|incomplete|blocked)\b/i.test(passage.text);
        const liveClosed = ['completed', 'closed', 'cancelled', 'canceled'].includes(fact.status ?? '');

        if ((saysComplete && liveOpen) || (saysOpen && liveClosed)) {
          findings.push({
            id: `int-live-${cfg.id}-${fact.id}-${passage.id}`,
            kind: 'contradiction',
            severity: 'warning',
            seedId: cfg.id,
            sourceRef: `${cfg.id}:${passage.relativePath}`,
            relatedRef: fact.sourceRef,
            summary: `Archival seed (${passage.relativePath}) conflicts with live MCC ${fact.sourceKind} “${fact.title}” (live status: ${fact.status}).`,
            remediationHint: 'Flag for Knowledge Curator documentation update; live MCC state remains authoritative.',
            detectedAt: now,
            status: 'open',
          });
          break;
        }
      }
      if (fact.sourceKind === 'decision' && fact.status === 'approved') {
        const decisionTokens = tokenize(`${fact.title} ${fact.summary}`);
        for (const doc of index.documents.filter((d) => d.authority === 'draft' || d.authority === 'working_hypothesis')) {
          const docTokens = tokenize(doc.title);
          if (docTokens.some((t) => decisionTokens.includes(t))) {
            findings.push({
              id: `int-superseded-${cfg.id}-${fact.id}-${doc.id}`,
              kind: 'superseded_as_current',
              severity: 'info',
              seedId: cfg.id,
              sourceRef: `${cfg.id}:${doc.relativePath}`,
              relatedRef: fact.sourceRef,
              summary: `Approved decision (${fact.sourceRef}) may supersede ${doc.authority} document ${doc.relativePath}.`,
              remediationHint: 'Review and mark superseded or update documentation via Knowledge Curator.',
              detectedAt: now,
              status: 'open',
            });
            break;
          }
        }
      }
    }
  }

  // 5. Duplicate entity IDs across seeds with inconsistent summaries.
  for (const [entId, rows] of seenEntityRevisions) {
    if (rows.length < 2) continue;
    const distinctSummaries = new Set(rows.map((r) => r.summary.trim().toLowerCase()));
    if (distinctSummaries.size > 1) {
      findings.push({
        id: `int-dup-${entId}`,
        kind: 'duplicate_inconsistent_revision',
        severity: 'warning',
        sourceRef: rows.map((r) => `${r.seedId}:${entId}`).join(', '),
        summary: `Entity ${entId} appears in ${rows.length} seeds with differing summaries.`,
        remediationHint: 'Consolidate into one authoritative seed and reference via dependency.',
        detectedAt: now,
        status: 'open',
      });
    }
  }

  return {
    checkedAt: now,
    totalFindings: findings.length,
    staleCount: findings.filter((f) => f.kind === 'stale_source' || f.kind === 'stale_technical_doc' || f.kind === 'superseded_as_current').length,
    contradictionCount: findings.filter((f) => f.kind === 'contradiction' || f.kind === 'duplicate_inconsistent_revision').length,
    brokenLinkCount: findings.filter((f) => f.kind === 'broken_relationship' || f.kind === 'missing_reference').length,
    findings,
  };
}

/**
 * Event-driven invalidation helper when a project/decision/document changes in MCC.
 * Identifies affected knowledge refs without modifying canonical documents.
 */
export function invalidateAffectedKnowledge(input: {
  indices: ReadonlyMap<string, SeedIndex>;
  changedSubject: string;
  changedRef: string;
}): Array<{ seedId: string; relativePath: string; reason: string }> {
  const tokens = tokenize(input.changedSubject);
  const affected: Array<{ seedId: string; relativePath: string; reason: string }> = [];
  for (const [seedId, idx] of input.indices) {
    for (const doc of idx.documents) {
      const hay = `${doc.title} ${doc.relativePath}`.toLowerCase();
      if (tokens.some((t) => hay.includes(t))) {
        affected.push({
          seedId,
          relativePath: doc.relativePath,
          reason: `Potentially affected by change to ${input.changedRef} (${input.changedSubject}).`,
        });
      }
    }
  }
  return affected;
}
