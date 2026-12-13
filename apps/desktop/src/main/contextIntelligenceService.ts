import fs from 'node:fs';
import path from 'node:path';
import { generateEntityId } from '@mmg/schemas';
import {
  advanceMemoryPromotion,
  compileContextSeed,
  diagnoseRetrievalMiss,
  knowledgeGapsToProductEvolutionSeeds,
  previewContextSeedCompilation,
  pruneExpiredOperationalMemory,
  readContextProfilesStore,
  readKnowledgeGapsStore,
  readKnowledgeIntegrityReport,
  readOperationalMemoryStore,
  readSeedConfig,
  readSeedIndex,
  recordKnowledgeGap,
  recordOperationalMemory,
  resolveEffectiveContextProfile,
  resolveSeedDependencyGraph,
  retrieveOperationalMemory,
  runKnowledgeIntegrityCheck,
  supersedeOperationalMemory,
  upsertContextProfile,
  upsertEmployeeContextOverride,
  writeContextProfilesStore,
  writeKnowledgeGapsStore,
  writeKnowledgeIntegrityReport,
  writeOperationalMemoryStore,
  type CompileSeedRequest,
  type ContextProfile,
  type ContextRouteRequest,
  type ContextRouteResult,
  type EmployeeContextOverride,
  type MemoryCategory,
  type SeedIndex,
} from '@mmg/domain';
import { loadVaultPages, resolveVault, rootPrincipal } from '@mmg/domain/wiki';
import { readOrgBrief } from '@mmg/domain/workforce';
import { collectLiveMccFacts } from './contextSeedService.js';
import { libraryService } from './libraryService.js';
import { productEvolutionService } from './workforce/productEvolutionService.js';
import { workforceService } from './workforce/workforceService.js';

function openRoot(): string {
  return libraryService.assertOpen();
}

function loadIndicesAndPages(root: string) {
  const configs = readSeedConfig(root).seeds;
  const indices = new Map<string, SeedIndex>();
  for (const cfg of configs) {
    if (!cfg.enabled) continue;
    const idx = readSeedIndex(root, cfg.id);
    if (idx) indices.set(cfg.id, idx);
  }
  const vaultRoot = resolveVault(root);
  const wikiPages = fs.existsSync(path.join(vaultRoot, 'AGENTS.md'))
    ? loadVaultPages(root, vaultRoot).map((p) => ({
      id: p.id,
      title: p.title,
      relativePath: p.relativePath,
      markdown: p.markdown,
      scope: p.scope,
      projectIds: p.projectIds,
      agentRelevance: p.agentRelevance,
    }))
    : [];
  const brief = readOrgBrief(root);
  return { configs, indices, wikiPages, orgBriefMarkdown: brief?.body };
}

export const contextIntelligenceService = {
  getState() {
    try {
      const root = openRoot();
      const profiles = readContextProfilesStore(root);
      const memory = pruneExpiredOperationalMemory(readOperationalMemoryStore(root));
      const gaps = readKnowledgeGapsStore(root);
      const integrity = readKnowledgeIntegrityReport(root);
      const configs = readSeedConfig(root).seeds;
      const indices = new Map<string, SeedIndex>();
      for (const cfg of configs) {
        const idx = readSeedIndex(root, cfg.id);
        if (idx) indices.set(cfg.id, idx);
      }
      const dependencyGraphs = configs.map((cfg) =>
        resolveSeedDependencyGraph({ rootSeedId: cfg.id, configs, indices }));
      return {
        ok: true,
        profiles,
        memories: memory.memories,
        gaps: gaps.gaps,
        integrity,
        dependencyGraphs,
      };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Open a library first.' };
    }
  },

  upsertProfile(profile: ContextProfile) {
    try {
      const root = openRoot();
      const next = writeContextProfilesStore(root, upsertContextProfile(readContextProfilesStore(root), {
        ...profile,
        updatedAt: new Date().toISOString(),
      }));
      return { ok: true, profiles: next, message: `Saved Context Profile “${profile.title}”.` };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not save Context Profile.' };
    }
  },

  upsertEmployeeOverride(override: EmployeeContextOverride) {
    try {
      const root = openRoot();
      const next = writeContextProfilesStore(root, upsertEmployeeContextOverride(readContextProfilesStore(root), {
        ...override,
        updatedAt: new Date().toISOString(),
      }));
      return { ok: true, profiles: next, message: `Updated Context Profile override for ${override.employeeId}.` };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not save override.' };
    }
  },

  resolveProfileForEmployee(input: {
    employeeId: string;
    assignmentProjectId?: string;
    explicitDomains?: string[];
  }) {
    const root = libraryService.getRoot();
    if (!root) return undefined;
    const snap = workforceService.snapshot();
    if (!snap.ok) return undefined;
    const desk = snap.desk as {
      snapshot: {
        employees: Array<{ id: string; positionId: string; allowedProjectIds?: string[]; knowledgeScope?: { organization?: boolean; projectIds?: string[]; restricted?: boolean } }>;
        positions: Array<{ id: string; templateKey?: string }>;
      };
    };
    const emp = desk.snapshot.employees.find((e) => e.id === input.employeeId);
    if (!emp) return undefined;
    const templateKey = desk.snapshot.positions.find((p) => p.id === emp.positionId)?.templateKey;
    return resolveEffectiveContextProfile({
      store: readContextProfilesStore(root),
      employee: emp,
      templateKey,
      assignmentProjectId: input.assignmentProjectId,
      explicitPreferredDomains: input.explicitDomains,
    });
  },

  runIntegrityCheck() {
    try {
      const root = openRoot();
      const { configs, indices } = loadIndicesAndPages(root);
      const report = runKnowledgeIntegrityCheck({
        libraryRoot: root,
        configs,
        indices,
        liveMccFacts: collectLiveMccFacts(root),
      });
      writeKnowledgeIntegrityReport(root, report);
      return {
        ok: true,
        report,
        message: `Integrity check finished: ${report.totalFindings} finding(s) (${report.staleCount} stale, ${report.contradictionCount} contradictions, ${report.brokenLinkCount} broken links).`,
      };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Integrity check failed.' };
    }
  },

  recordMemory(input: {
    employeeId: string;
    assignmentId?: string;
    projectId?: string;
    category: MemoryCategory;
    content: string;
    sourceRefs?: string[];
    uncertainty?: string;
    confidence?: number;
    retentionDays?: number;
  }) {
    try {
      const root = openRoot();
      const store = pruneExpiredOperationalMemory(readOperationalMemoryStore(root));
      const res = recordOperationalMemory(store, {
        id: `mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        employeeId: input.employeeId,
        assignmentId: input.assignmentId,
        projectId: input.projectId,
        category: input.category,
        content: input.content,
        sourceRefs: input.sourceRefs ?? [],
        uncertainty: input.uncertainty,
        confidence: input.confidence,
        retentionDays: input.retentionDays,
      });
      writeOperationalMemoryStore(root, res.store);
      return {
        ok: true,
        record: res.record,
        deduplicated: res.deduplicated,
        message: res.deduplicated ? 'Merged into existing operational memory.' : 'Operational memory recorded.',
      };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not record operational memory.' };
    }
  },

  retrieveContinuity(input: { employeeId: string; projectId?: string; assignmentId?: string; query: string }) {
    const root = libraryService.getRoot();
    if (!root) return [];
    const store = pruneExpiredOperationalMemory(readOperationalMemoryStore(root));
    return retrieveOperationalMemory({
      store,
      employeeId: input.employeeId,
      projectId: input.projectId,
      assignmentId: input.assignmentId,
      query: input.query,
    });
  },

  promoteMemory(input: {
    memoryId: string;
    targetStage: 'evidence_review' | 'validated' | 'promoted';
    humanApproved?: boolean;
  }) {
    try {
      const root = openRoot();
      const store = readOperationalMemoryStore(root);
      const next = advanceMemoryPromotion(store, input);
      if (!next.ok) return next;
      writeOperationalMemoryStore(root, next.store);
      return {
        ok: true,
        record: next.record,
        message: `Memory ${input.memoryId} moved to ${next.record.stage}.`,
      };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Promotion failed.' };
    }
  },

  supersedeMemory(input: { memoryId: string; supersededById: string }) {
    try {
      const root = openRoot();
      const next = supersedeOperationalMemory(readOperationalMemoryStore(root), input.memoryId, input.supersededById);
      writeOperationalMemoryStore(root, next);
      return { ok: true, message: 'Memory marked superseded.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not supersede memory.' };
    }
  },

  recordMissSignal(input: {
    request: ContextRouteRequest;
    result: ContextRouteResult;
    taskId?: string;
    projectId?: string;
  }) {
    const root = libraryService.getRoot();
    if (!root) return undefined;
    if (input.result.outcome !== 'insufficient_evidence' && input.result.outcome !== 'outside_authorised_scope') {
      return undefined;
    }
    const { configs, indices } = loadIndicesAndPages(root);
    const diagnosis = diagnoseRetrievalMiss({
      request: input.request,
      result: input.result,
      configs,
      indices,
    });
    const domain = input.request.allowedDomains?.[0] ?? input.result.searchedDomains[0] ?? 'general';
    const res = recordKnowledgeGap(readKnowledgeGapsStore(root), {
      id: `kg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      description: `Unresolved retrieval for “${input.request.query.slice(0, 120)}”`,
      domain,
      diagnosis,
      relatedProjectIds: input.projectId ? [input.projectId] : [],
      relatedTaskIds: input.taskId ? [input.taskId] : [],
      evidenceRefs: [input.taskId ?? input.request.query.slice(0, 60)],
      detectionMethod: 'retrieval_miss',
    });
    writeKnowledgeGapsStore(root, res.store);
    return res.gap;
  },

  reportManualGap(input: { domain: string; description: string; evidenceRefs?: string[]; taskId?: string; projectId?: string }) {
    try {
      const root = openRoot();
      const res = recordKnowledgeGap(readKnowledgeGapsStore(root), {
        id: `kg-${Date.now().toString(36)}`,
        description: input.description,
        domain: input.domain || 'general',
        diagnosis: 'undocumented_knowledge',
        relatedProjectIds: input.projectId ? [input.projectId] : [],
        relatedTaskIds: input.taskId ? [input.taskId] : [],
        evidenceRefs: input.evidenceRefs ?? [],
        detectionMethod: 'manual',
      });
      writeKnowledgeGapsStore(root, res.store);
      return { ok: true, gap: res.gap, deduplicated: res.deduplicated, message: 'Knowledge gap recorded.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not record gap.' };
    }
  },

  proposeCuratorTaskForGap(gapId: string) {
    try {
      const root = openRoot();
      const store = readKnowledgeGapsStore(root);
      const gap = store.gaps.find((g) => g.id === gapId);
      if (!gap) return { ok: false, message: 'Knowledge gap not found.' };

      const snap = workforceService.snapshot();
      if (!snap.ok) return snap;
      const employees = (snap.desk as { snapshot: { employees: Array<{ id: string; title: string }> } }).snapshot.employees;
      const curator = employees.find((e) => /curator/i.test(e.title)) ?? employees.find((e) => /chief of staff/i.test(e.title));

      const created = workforceService.command({
        action: 'objective',
        title: `Resolve knowledge gap (${gap.domain}): ${gap.description.slice(0, 72)}`,
        managerId: curator?.id,
        workKind: 'research',
        acceptanceCriteria: [
          `Diagnosis: ${gap.diagnosis}`,
          `Suggested resolution: ${gap.suggestedResolution}`,
          `Evidence refs: ${gap.evidenceRefs.join(', ') || 'none'}`,
          'Propose reviewable wiki/seed documentation update; do not alter canonical files without approval.',
        ].join('\n'),
      });
      if (!created.ok) return created;
      const taskId = (created.desk as { snapshot: { tasks: Array<{ id: string }> } }).snapshot.tasks.at(-1)?.id;
      writeKnowledgeGapsStore(root, {
        ...store,
        gaps: store.gaps.map((g) => (g.id === gap.id ? { ...g, status: 'proposed', linkedTaskId: taskId, updatedAt: new Date().toISOString() } : g)),
      });
      return { ok: true, taskId, message: `Proposed Knowledge Curator assignment ${taskId ?? ''}.` };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Could not propose Curator task.' };
    }
  },

  proposeEvolutionFromGaps() {
    try {
      const root = openRoot();
      const gaps = readKnowledgeGapsStore(root).gaps;
      const seeds = knowledgeGapsToProductEvolutionSeeds(gaps);
      if (!seeds.length) {
        return { ok: true, createdCount: 0, message: 'No recurring retrieval/infrastructure knowledge gaps warrant Product Evolution.' };
      }
      return productEvolutionService.discover({
        researchNotes: seeds.map((s, idx) => ({
          id: `kg-evo-${idx}`,
          title: s.title,
          detail: s.unmetOrAnticipatedNeed,
          ref: s.fingerprintSeed,
        })),
      });
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Product Evolution handoff failed.' };
    }
  },

  previewCompile(request: CompileSeedRequest) {
    try {
      const root = openRoot();
      const { configs, indices, wikiPages, orgBriefMarkdown } = loadIndicesAndPages(root);
      return {
        ok: true,
        preview: previewContextSeedCompilation({
          libraryRoot: root,
          request,
          principal: rootPrincipal(),
          configs,
          indices,
          liveMccFacts: collectLiveMccFacts(root),
          wikiPages,
          orgBriefMarkdown,
        }),
      };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Compile preview failed.' };
    }
  },

  compileSeed(request: CompileSeedRequest) {
    try {
      const root = openRoot();
      const { configs, indices, wikiPages, orgBriefMarkdown } = loadIndicesAndPages(root);
      const res = compileContextSeed({
        libraryRoot: root,
        request,
        principal: rootPrincipal(),
        configs,
        indices,
        liveMccFacts: collectLiveMccFacts(root),
        wikiPages,
        orgBriefMarkdown,
      });
      if (!res.ok) return res;
      return {
        ...res,
        message: `Compiled ${res.fileCount} file(s) (${res.outputFormat}) to ${res.outputPath}${res.validated ? ' (validated).' : '.'}`,
      };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Compilation failed.' };
    }
  },
};

export function createKnowledgeGapId(): string {
  try {
    return generateEntityId('WFGAP');
  } catch {
    return `kg-${Date.now().toString(36)}`;
  }
}
