/**
 * Owning desktop main-process service for Knowledge Foundations (Iteration 47).
 * Reuses existing libraryService, contextSeedService, workEngineService, and skillsBankService.
 * All canonical writes go through atomic domain helpers (no raw writeFileSync).
 */

import fs from 'node:fs';
import path from 'node:path';
import { dialog } from 'electron';
import { readSeedConfig, readSeedIndex, writeSeedConfig } from '@mmg/domain';
import {
  analyzeKnowledgeChangeImpact,
  bundledKnowledgePackages,
  buildWorkEngineRequestFromSdlc,
  checkDecisionsAndLessons,
  decomposeSpecificationToTickets,
  detectStaleKnowledge,
  draftEngineeringSpecification,
  evaluateSpecificationQuality,
  exportKnowledgePackageToDirectory,
  extractBusinessGlossaryFromSeed,
  filesForBundledPackage,
  findBundledKnowledgePackage,
  importKnowledgePackageFromDirectory,
  installKnowledgePackage,
  interrogateSdlcIdea,
  knowledgePackageSeedId,
  loadInstalledKnowledgeEntries,
  mayInstallKnowledgePackage,
  packageInstallDir,
  planStandardsCompliance,
  previewKnowledgePackageInstall,
  proposeGlossarySeedSync,
  readKnowledgePackageInstallStore,
  recommendEngineeringPatterns,
  removeKnowledgePackage,
  removeKnowledgePackageSeed,
  requiredKnowledgePackageInstallOrder,
  resolveKnowledgeEntryById,
  retrieveKnowledgeForTask,
  runKnowledgeFoundationsBenchmark,
  searchInstalledKnowledge,
  setKnowledgePackageEnabled,
  upsertKnowledgePackageSeed,
  validateKnowledgePackageDependencies,
  validateKnowledgePackageManifest,
  writeKnowledgePackageInstallStore,
  type KnowledgePackageInstallRecord,
  type KnowledgePackageManifest,
} from '@mmg/domain/knowledgePackages';
import type { KnowledgeEntryType, KnowledgeStatus } from '@mmg/domain/wiki';
import { isRemoteCaller } from './libraryAccess/context.js';
import { FOLDER_STAYS_MESSAGE } from './libraryAccess/policy.js';
import { contextSeedService } from './contextSeedService.js';
import { libraryService } from './libraryService.js';
import { skillsBankService } from './workforce/skillsBankService.js';
import { workEngineService } from './workforce/workEngineService.js';

/** Bundled packs installed by “Install shared foundations” (dep order). Package 01 is gated separately. */
const SHARED_FOUNDATION_INSTALL_ORDER = [
  'software-engineering-glossary',
  'implementation-standards',
  'engineering-patterns',
  'software-development-lifecycle',
  'engineering-decisions-lessons',
] as const;

type Result<T> = ({ ok: true } & T) | { ok: false; message: string };

function openRoot(): { libraryRoot: string; businessId: string } | { ok: false; message: string } {
  const libraryRoot = libraryService.getRoot();
  if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
  let businessId = path.basename(libraryRoot);
  try {
    const libJson = path.join(libraryRoot, 'library.json');
    if (fs.existsSync(libJson)) {
      const parsed = JSON.parse(fs.readFileSync(libJson, 'utf8')) as {
        name?: string;
        owner?: string;
        organisationName?: string;
        id?: string;
      };
      const candidate = parsed.owner || parsed.organisationName || parsed.name || '';
      if (candidate.trim()) businessId = candidate.trim();
    }
  } catch {
    // Fallback to folder basename.
  }
  if (/\bmmg\b|meaningfulness(?:[\s_-]+(?:media|ecosystem|group))?/i.test(businessId)) {
    businessId = 'MMG';
  }
  return { libraryRoot, businessId };
}

function nowIso(): string {
  return new Date().toISOString();
}

function readInstalledManifest(libraryRoot: string, slug: string): KnowledgePackageManifest | null {
  const file = path.join(packageInstallDir(libraryRoot, slug), 'manifest.json');
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as KnowledgePackageManifest;
  } catch {
    return null;
  }
}

/**
 * Register the installed pack as a library_dir Context Seed and rebuild its index when needed.
 * Uses the existing Context Seed pipeline — no parallel RAG store.
 */
async function registerPackageSeedAndRebuild(input: {
  libraryRoot: string;
  manifest: KnowledgePackageManifest;
  record: KnowledgePackageInstallRecord;
  /** True when install wrote new/changed files (not an idempotent no-op). */
  contentChanged: boolean;
}): Promise<{ seedId: string; rebuilt: boolean; rebuildMessage?: string }> {
  const seedId = knowledgePackageSeedId(input.manifest);
  const nextConfig = upsertKnowledgePackageSeed(readSeedConfig(input.libraryRoot), {
    manifest: input.manifest,
    record: input.record,
  });
  writeSeedConfig(input.libraryRoot, nextConfig);

  if (!input.record.enabled) {
    return { seedId, rebuilt: false, rebuildMessage: 'Seed registered but disabled — index not rebuilt.' };
  }

  const indexed = Boolean(readSeedIndex(input.libraryRoot, seedId));
  if (!input.contentChanged && indexed) {
    return { seedId, rebuilt: false };
  }

  const full = !indexed || input.contentChanged;
  const rebuild = await contextSeedService.rebuild(seedId, full);
  if (!rebuild.ok) {
    return {
      seedId,
      rebuilt: false,
      rebuildMessage: 'message' in rebuild ? String(rebuild.message) : 'Context Seed rebuild failed.',
    };
  }
  return {
    seedId,
    rebuilt: true,
    rebuildMessage: 'message' in rebuild ? String(rebuild.message) : undefined,
  };
}

export const knowledgeFoundationsService = {
  listPackages(): Result<{
    libraryBusinessId: string;
    packages: Array<{
      id: string;
      slug: string;
      name: string;
      description: string;
      version: string;
      installedVersion?: string;
      installed: boolean;
      enabled: boolean;
      updateAvailable: boolean;
      scope: string;
      owner: string;
      authority: string;
      domains: string[];
      languages: string[];
      entryCount: number;
      dependencies: KnowledgePackageManifest['dependencies'];
      validationStatus: string;
      installAllowed: boolean;
      installBlockedReason?: string;
      installPath?: string;
      contextSeedId?: string;
    }>;
  }> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const store = readKnowledgePackageInstallStore(ctx.libraryRoot);
    const bundled = bundledKnowledgePackages();
    const installedById = new Map(store.installs.map((item) => [item.packageId, item]));
    const seenIds = new Set<string>();
    const packages: Array<{
      id: string;
      slug: string;
      name: string;
      description: string;
      version: string;
      installedVersion?: string;
      installed: boolean;
      enabled: boolean;
      updateAvailable: boolean;
      scope: string;
      owner: string;
      authority: string;
      domains: string[];
      languages: string[];
      entryCount: number;
      dependencies: KnowledgePackageManifest['dependencies'];
      validationStatus: string;
      installAllowed: boolean;
      installBlockedReason?: string;
      installPath?: string;
      contextSeedId?: string;
    }> = [];

    for (const manifest of bundled) {
      seenIds.add(manifest.id);
      const inst = installedById.get(manifest.id);
      const perm = mayInstallKnowledgePackage({ libraryBusinessId: ctx.businessId, manifest });
      packages.push({
        id: manifest.id,
        slug: manifest.slug,
        name: manifest.name,
        description: manifest.description,
        version: manifest.version,
        installedVersion: inst?.version,
        installed: Boolean(inst),
        enabled: inst?.enabled ?? false,
        updateAvailable: Boolean(inst && inst.version !== manifest.version),
        scope: manifest.scope,
        owner: manifest.owner,
        authority: manifest.authority,
        domains: manifest.domains,
        languages: manifest.languages,
        entryCount: manifest.inventory.length,
        dependencies: manifest.dependencies,
        validationStatus: inst?.validationStatus ?? manifest.validationStatus,
        installAllowed: perm.ok,
        installBlockedReason: perm.ok ? undefined : perm.message,
        installPath: inst?.installPath,
        contextSeedId: inst?.contextSeedId ?? manifest.contextSeedId,
      });
    }

    // Include custom / imported packages installed in the library that are not in the bundled set.
    for (const inst of store.installs) {
      if (seenIds.has(inst.packageId)) continue;
      const manifest = readInstalledManifest(ctx.libraryRoot, inst.slug);
      packages.push({
        id: inst.packageId,
        slug: inst.slug,
        name: manifest?.name ?? inst.slug,
        description: manifest?.description ?? 'Custom installed knowledge package.',
        version: manifest?.version ?? inst.version,
        installedVersion: inst.version,
        installed: true,
        enabled: inst.enabled,
        updateAvailable: false,
        scope: manifest?.scope ?? 'business',
        owner: manifest?.owner ?? ctx.businessId,
        authority: manifest?.authority ?? 'advisory',
        domains: manifest?.domains ?? ['custom'],
        languages: manifest?.languages ?? ['agnostic'],
        entryCount: manifest?.inventory.length ?? 0,
        dependencies: manifest?.dependencies ?? [],
        validationStatus: inst.validationStatus,
        installAllowed: true,
        installPath: inst.installPath,
        contextSeedId: inst.contextSeedId,
      });
    }

    return { ok: true, libraryBusinessId: ctx.businessId, packages };
  },

  getManifest(slugOrId: string): Result<{ manifest: KnowledgePackageManifest }> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const bundled = findBundledKnowledgePackage(slugOrId);
    if (bundled) return { ok: true, manifest: bundled };
    const installed = readInstalledManifest(ctx.libraryRoot, slugOrId);
    if (installed) return { ok: true, manifest: installed };
    return { ok: false, message: `Knowledge package "${slugOrId}" not found.` };
  },

  previewInstall(input: { slugOrId: string }): Result<Record<string, unknown>> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const manifest = findBundledKnowledgePackage(input.slugOrId);
    if (!manifest) return { ok: false, message: `Bundled package "${input.slugOrId}" not found.` };
    const preview = previewKnowledgePackageInstall({
      libraryRoot: ctx.libraryRoot,
      manifest,
      files: filesForBundledPackage(manifest.slug),
      available: bundledKnowledgePackages(),
      libraryBusinessId: ctx.businessId,
    });
    return {
      ok: true,
      manifest,
      previewOk: preview.ok,
      findings: preview.findings,
      conflicts: preview.conflicts,
      contentHash: preview.contentHash,
    };
  },

  async installPackage(input: { slugOrId: string; force?: boolean }): Promise<Result<Record<string, unknown>>> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const manifest = findBundledKnowledgePackage(input.slugOrId);
    if (!manifest) return { ok: false, message: `Bundled package "${input.slugOrId}" not found.` };
    const now = nowIso();
    const available = bundledKnowledgePackages();
    const chain = requiredKnowledgePackageInstallOrder({ target: manifest, available });
    let store = readKnowledgePackageInstallStore(ctx.libraryRoot);
    const installedDeps: string[] = [];
    let targetResult:
      | {
          ok: true;
          store: typeof store;
          record: KnowledgePackageInstallRecord;
          skippedUnchanged: boolean;
        }
      | undefined;
    let targetSeed: { seedId: string; rebuilt: boolean; rebuildMessage?: string } | undefined;

    for (const pack of chain) {
      const res = installKnowledgePackage({
        libraryRoot: ctx.libraryRoot,
        manifest: pack,
        files: filesForBundledPackage(pack.slug),
        store,
        available,
        now,
        force: Boolean(input.force),
        libraryBusinessId: ctx.businessId,
      });
      if (!res.ok) {
        return {
          ok: false,
          message:
            pack.id === manifest.id
              ? res.message
              : `Required dependency “${pack.slug}” failed: ${res.message}`,
        };
      }
      store = res.store;
      writeKnowledgePackageInstallStore(ctx.libraryRoot, store);
      const seed = await registerPackageSeedAndRebuild({
        libraryRoot: ctx.libraryRoot,
        manifest: pack,
        record: res.record,
        contentChanged: !res.skippedUnchanged,
      });
      if (pack.id !== manifest.id && !res.skippedUnchanged) {
        installedDeps.push(pack.slug);
      }
      if (pack.id === manifest.id) {
        targetResult = res;
        targetSeed = seed;
      }
    }

    if (!targetResult || !targetSeed) {
      return { ok: false, message: `Install chain for “${manifest.slug}” did not include the target package.` };
    }

    const baseMessage = targetResult.skippedUnchanged
      ? `${manifest.name} v${manifest.version} is already up to date.`
      : `Installed ${manifest.name} v${manifest.version} (${manifest.inventory.length} entries).`;
    const depNote = installedDeps.length
      ? ` Also installed required deps: ${installedDeps.join(', ')}.`
      : '';
    const seedNote = targetSeed.rebuilt
      ? ` Context Seed “${targetSeed.seedId}” indexed.`
      : targetSeed.rebuildMessage
        ? ` Context Seed “${targetSeed.seedId}”: ${targetSeed.rebuildMessage}`
        : ` Context Seed “${targetSeed.seedId}” registered.`;

    return {
      ok: true,
      record: targetResult.record,
      unchanged: targetResult.skippedUnchanged,
      writtenCount: targetResult.skippedUnchanged ? 0 : manifest.inventory.length,
      installedDependencies: installedDeps,
      contextSeedId: targetSeed.seedId,
      seedRebuilt: targetSeed.rebuilt,
      message: `${baseMessage}${depNote}${seedNote}`,
    };
  },

  async installDefaults(): Promise<Result<{ installed: string[]; skipped: string[]; message: string }>> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const installed: string[] = [];
    const skipped: string[] = [];

    // Package 01 (MMG Business Domain Glossary) only when business isolation allows it.
    const biz = findBundledKnowledgePackage('business-domain-glossary');
    if (biz) {
      const perm = mayInstallKnowledgePackage({ libraryBusinessId: ctx.businessId, manifest: biz });
      if (perm.ok) {
        const res = await this.installPackage({ slugOrId: biz.slug });
        if (res.ok) installed.push(biz.slug);
        else skipped.push(`${biz.slug} (${res.message})`);
      } else {
        skipped.push(`${biz.slug} (${perm.message})`);
      }
    }

    // Packages 02–06 (shared foundations) in dependency order — each registers + rebuilds its seed.
    for (const slug of SHARED_FOUNDATION_INSTALL_ORDER) {
      const res = await this.installPackage({ slugOrId: slug });
      if (res.ok) installed.push(slug);
      else skipped.push(`${slug} (${res.message})`);
    }

    return {
      ok: true,
      installed,
      skipped,
      message: `Installed ${installed.length} Knowledge Foundation package(s)${skipped.length ? `; skipped ${skipped.length}` : ''}.`,
    };
  },

  async setPackageEnabled(input: { packageId: string; enabled: boolean }): Promise<Result<{ message: string }>> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const store = readKnowledgePackageInstallStore(ctx.libraryRoot);
    const next = setKnowledgePackageEnabled(store, {
      packageId: input.packageId,
      enabled: Boolean(input.enabled),
      now: nowIso(),
    });
    if (!next.ok) return next;
    writeKnowledgePackageInstallStore(ctx.libraryRoot, next.store);

    const record = next.store.installs.find(
      (item) => item.packageId === input.packageId || item.slug === input.packageId,
    );
    const manifest = record
      ? (readInstalledManifest(ctx.libraryRoot, record.slug) ?? findBundledKnowledgePackage(record.slug))
      : undefined;
    if (record && manifest) {
      await registerPackageSeedAndRebuild({
        libraryRoot: ctx.libraryRoot,
        manifest,
        record,
        contentChanged: Boolean(input.enabled),
      });
    }

    return {
      ok: true,
      message: `Package ${input.packageId} ${input.enabled ? 'enabled' : 'disabled'}.`,
    };
  },

  uninstallPackage(input: { slug: string }): Result<{ message: string }> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const store = readKnowledgePackageInstallStore(ctx.libraryRoot);
    const current = store.installs.find((item) => item.packageId === input.slug || item.slug === input.slug);
    const manifest = current
      ? (readInstalledManifest(ctx.libraryRoot, current.slug) ?? findBundledKnowledgePackage(current.slug))
      : findBundledKnowledgePackage(input.slug);
    const next = removeKnowledgePackage(store, {
      libraryRoot: ctx.libraryRoot,
      packageId: input.slug,
      now: nowIso(),
      deleteFiles: true,
    });
    if (!next.ok) return next;
    writeKnowledgePackageInstallStore(ctx.libraryRoot, next.store);
    if (manifest) {
      const seedId = knowledgePackageSeedId(manifest);
      writeSeedConfig(ctx.libraryRoot, removeKnowledgePackageSeed(readSeedConfig(ctx.libraryRoot), seedId));
    }
    return {
      ok: true,
      message: `Removed package ${input.slug} (any local overrides under knowledge-foundations/overrides/${input.slug} were preserved).`,
    };
  },

  validateAll(): Result<{
    valid: boolean;
    packageReports: Array<{ packageId: string; slug: string; ok: boolean; findings: unknown[] }>;
  }> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const store = readKnowledgePackageInstallStore(ctx.libraryRoot);
    const available = bundledKnowledgePackages();
    const packageReports: Array<{ packageId: string; slug: string; ok: boolean; findings: unknown[] }> = [];

    for (const inst of store.installs) {
      const manifest = readInstalledManifest(ctx.libraryRoot, inst.slug) ?? findBundledKnowledgePackage(inst.slug);
      if (!manifest) {
        packageReports.push({
          packageId: inst.packageId,
          slug: inst.slug,
          ok: false,
          findings: [{ severity: 'error', code: 'invalid-manifest', message: 'Installed manifest missing.' }],
        });
        continue;
      }
      const check = validateKnowledgePackageManifest(manifest);
      const depFindings = validateKnowledgePackageDependencies({ root: manifest, available });
      const findings = [...check.findings, ...depFindings];
      packageReports.push({
        packageId: manifest.id,
        slug: manifest.slug,
        ok: !findings.some((f) => f.severity === 'error'),
        findings,
      });
    }

    return {
      ok: true,
      valid: packageReports.every((r) => r.ok),
      packageReports,
    };
  },

  async exportPackage(input: { slug: string; destinationDir?: string }): Promise<Result<{ exportedPath: string; fileCount: number }>> {
    if (isRemoteCaller() && !input.destinationDir) return { ok: false, message: FOLDER_STAYS_MESSAGE };
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    let destinationDir = input.destinationDir?.trim();
    if (!destinationDir) {
      const picked = await dialog.showOpenDialog({
        title: `Export Knowledge Package (${input.slug})`,
        properties: ['openDirectory', 'createDirectory'],
      });
      if (picked.canceled || !picked.filePaths[0]) return { ok: false, message: 'Export cancelled.' };
      destinationDir = picked.filePaths[0];
    }
    return exportKnowledgePackageToDirectory({
      libraryRoot: ctx.libraryRoot,
      slug: input.slug,
      destinationDir,
    });
  },

  async importPackage(input: { sourceDir?: string; force?: boolean; dryRun?: boolean }): Promise<Result<Record<string, unknown>>> {
    if (isRemoteCaller() && !input.sourceDir) return { ok: false, message: FOLDER_STAYS_MESSAGE };
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    let sourceDir = input.sourceDir?.trim();
    if (!sourceDir) {
      const picked = await dialog.showOpenDialog({
        title: 'Import Knowledge Package Directory (contains manifest.json)',
        properties: ['openDirectory'],
      });
      if (picked.canceled || !picked.filePaths[0]) return { ok: false, message: 'Import cancelled.' };
      sourceDir = picked.filePaths[0];
    }
    const res = importKnowledgePackageFromDirectory({
      libraryRoot: ctx.libraryRoot,
      sourceDir,
      available: bundledKnowledgePackages(),
      now: nowIso(),
      libraryBusinessId: ctx.businessId,
      force: Boolean(input.force),
      dryRun: Boolean(input.dryRun),
    });
    if (!res.ok) return { ok: false, message: res.message };
    if (!res.dryRun && 'manifest' in res && 'record' in res && res.manifest && res.record) {
      const seed = await registerPackageSeedAndRebuild({
        libraryRoot: ctx.libraryRoot,
        manifest: res.manifest,
        record: res.record,
        contentChanged: !res.unchanged,
      });
      const { ok: _ok, ...rest } = res;
      return { ok: true, ...rest, contextSeedId: seed.seedId, seedRebuilt: seed.rebuilt };
    }
    const { ok: _ok, ...rest } = res;
    return { ok: true, ...rest };
  },

  searchEntries(filter: {
    query?: string;
    types?: string[];
    packageSlug?: string;
    status?: string[];
    authority?: 'advisory' | 'mandatory';
    language?: string;
    domain?: string;
    tag?: string;
    limit?: number;
  } = {}): Result<{ entries: ReturnType<typeof searchInstalledKnowledge>; totalInstalled: number }> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const totalInstalled = loadInstalledKnowledgeEntries(ctx.libraryRoot, { includeDisabled: false }).length;
    const entries = searchInstalledKnowledge(ctx.libraryRoot, {
      query: filter.query,
      types: filter.types as KnowledgeEntryType[] | undefined,
      packageSlug: filter.packageSlug,
      status: filter.status as KnowledgeStatus[] | undefined,
      authority: filter.authority,
      language: filter.language,
      domain: filter.domain,
      tag: filter.tag,
      limit: filter.limit ?? 60,
    });
    return { ok: true, entries, totalInstalled };
  },

  getEntry(id: string): Result<{
    entry: NonNullable<ReturnType<typeof resolveKnowledgeEntryById>>;
    resolvedRelations: Array<{ type: string; id: string; title?: string; entryType?: string; exists: boolean }>;
    linkedEntities: Array<{ id: string; entityType: string; title: string; code?: string; route: string }>;
  }> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const entry = resolveKnowledgeEntryById(ctx.libraryRoot, id);
    if (!entry) return { ok: false, message: `Knowledge entry "${id}" not found in installed packages.` };
    const all = loadInstalledKnowledgeEntries(ctx.libraryRoot, { includeDisabled: true });
    const byId = new Map(all.map((e) => [e.id, e]));
    const resolvedRelations = entry.relations.map((rel) => {
      const target = byId.get(rel.id);
      return {
        type: rel.type,
        id: rel.id,
        title: target?.title,
        entryType: target?.type,
        exists: Boolean(target),
      };
    });

    // Resolve matching canonical IPs, Projects, and Assets from the open library index
    const linkedEntities: Array<{ id: string; entityType: string; title: string; code?: string; route: string }> = [];
    try {
      const idx = libraryService.getIndex();
      const entities = idx?.entities ?? [];
      const byEntityId = new Map(entities.map((e: (typeof entities)[number]) => [e.id, e]));
      const seen = new Set<string>();
      const entryTitleLower = entry.title.trim().toLowerCase();
      const haystack = [
        entry.title,
        entry.body,
        ...entry.tags,
        ...entry.provenance.map((p) => p.note ?? ''),
      ].join('\n');
      const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pushEntity = (ent: (typeof entities)[number]) => {
        if (seen.has(ent.id)) return;
        seen.add(ent.id);
        const route =
          ent.entityType === 'ip'
            ? `/ip/${encodeURIComponent(ent.id)}`
            : ent.entityType === 'project'
              ? `/projects/${encodeURIComponent(ent.id)}`
              : ent.entityType === 'asset'
                ? `/assets/${encodeURIComponent(ent.id)}`
                : '';
        if (!route) return;
        linkedEntities.push({
          id: ent.id,
          entityType: ent.entityType,
          title: ent.title?.trim() || ent.id,
          ...(ent.code ? { code: ent.code } : {}),
          route,
        });
      };

      for (const ent of entities) {
        if (ent.entityType !== 'ip' && ent.entityType !== 'project' && ent.entityType !== 'asset') continue;
        const entTitle = ent.title?.trim() ?? '';
        const entTitleLower = entTitle.toLowerCase();
        const code = ent.code?.trim() ?? '';
        const directTitleMatch = entryTitleLower.length >= 4 && entTitleLower.includes(entryTitleLower);
        const reverseTitleMatch = entTitle.length >= 4 && new RegExp(`\\b${escapeRx(entTitle)}\\b`, 'i').test(haystack);
        const codeMatch = code.length >= 2 && new RegExp(`\\b${escapeRx(code)}\\b`, 'i').test(haystack);
        if (directTitleMatch || reverseTitleMatch || codeMatch) {
          pushEntity(ent);
          if (ent.ipId) {
            const parentIp = byEntityId.get(ent.ipId);
            if (parentIp) pushEntity(parentIp);
          }
        }
        if (linkedEntities.length >= 12) break;
      }
    } catch {
      // Index may not be loaded yet; entry still renders cleanly.
    }

    return { ok: true, entry, resolvedRelations, linkedEntities };
  },

  retrieveForTask(input: { taskQuery: string; language?: string; maxPerCategory?: number }): Result<Record<string, unknown>> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const brief = retrieveKnowledgeForTask({
      libraryRoot: ctx.libraryRoot,
      taskQuery: input.taskQuery,
      language: input.language,
      maxPerCategory: input.maxPerCategory,
    });
    return { ok: true, brief };
  },

  planCompliance(input: {
    taskId?: string;
    languages?: string[];
    repositoryId?: string;
    families?: string[];
    requestedWaivers?: string[];
    approvedExceptionIds?: string[];
  }): Result<Record<string, unknown>> {
    const plan = planStandardsCompliance(input);
    return { ok: true, plan };
  },

  recommendPatterns(input: {
    problem: string;
    constraints?: string[];
    existingArchitecture?: string;
    language?: string;
    scale?: 'small' | 'moderate' | 'large';
    reliability?: 'standard' | 'high' | 'critical';
    deploymentEnvironment?: 'local_desktop' | 'single_service' | 'distributed';
    complexityTolerance?: 'low' | 'medium' | 'high';
  }): Result<Record<string, unknown>> {
    const recommendation = recommendEngineeringPatterns(input);
    return { ok: true, recommendation };
  },

  checkDecisions(input: { proposalText: string; limit?: number }): Result<Record<string, unknown>> {
    const ctx = openRoot();
    const libraryRoot = 'ok' in ctx ? undefined : ctx.libraryRoot;
    const analysis = checkDecisionsAndLessons({
      proposalText: input.proposalText,
      libraryRoot,
      limit: input.limit,
    });
    return { ok: true, analysis };
  },

  analyzeMaintenance(input: { entryId?: string; repoRoot?: string } = {}): Result<Record<string, unknown>> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const skills = skillsBankService.list();
    const skillIds = new Set<string>(
      skills.ok
        ? (skills.skills as Array<{ id?: string }>).map((s) => s.id ?? '').filter(Boolean)
        : [],
    );
    const staleness = detectStaleKnowledge({
      libraryRoot: ctx.libraryRoot,
      repoRoot: input.repoRoot,
      existingSkillIds: skillIds.size ? skillIds : undefined,
    });
    const impact = input.entryId
      ? analyzeKnowledgeChangeImpact({ libraryRoot: ctx.libraryRoot, entryId: input.entryId })
      : null;
    return { ok: true, staleness, impact };
  },

  proposeSeedSync(input: { seedGlossaryPath?: string } = {}): Result<Record<string, unknown>> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const glossaryPath = input.seedGlossaryPath?.trim();
    if (!glossaryPath || !fs.existsSync(glossaryPath)) {
      return { ok: false, message: 'Provide an accessible Context Seed GLOSSARY.md path to check for sync proposals.' };
    }
    const store = readKnowledgePackageInstallStore(ctx.libraryRoot);
    const install = store.installs.find(
      (item) => item.slug === 'business-domain-glossary' || item.packageId === 'kpkg.business-domain-glossary',
    );
    if (!install) {
      return { ok: false, message: 'Install the Business Domain Glossary package before proposing seed sync.' };
    }
    const manifest =
      readInstalledManifest(ctx.libraryRoot, install.slug) ?? findBundledKnowledgePackage(install.slug);
    if (!manifest) {
      return { ok: false, message: 'Installed Business Domain Glossary manifest is missing.' };
    }
    const extraction = extractBusinessGlossaryFromSeed({
      sourcePath: glossaryPath,
      businessId: ctx.businessId,
      now: nowIso(),
    });
    const sync = proposeGlossarySeedSync({
      libraryRoot: ctx.libraryRoot,
      packageSlug: install.slug,
      installPath: install.installPath,
      overridesPath: install.overridesPath,
      seedSourceHash: extraction.sourceHash,
      seedTerms: extraction.terms,
      inventory: manifest.inventory,
    });
    return {
      ok: true,
      sync,
      extraction: {
        sourceHash: extraction.sourceHash,
        identified: extraction.identified,
        included: extraction.included,
        sourceAvailable: extraction.sourceAvailable,
      },
    };
  },

  interrogateIdea(input: {
    idea: string;
    kind?: 'idea' | 'bug' | 'change_request';
    languages?: string[];
  }): Result<Record<string, unknown>> {
    const ctx = openRoot();
    const libraryRoot = 'ok' in ctx ? undefined : ctx.libraryRoot;
    const report = interrogateSdlcIdea({
      idea: input.idea,
      kind: input.kind,
      libraryRoot,
      languages: input.languages,
    });
    return { ok: true, report };
  },

  evaluateSpecification(input: {
    title: string;
    idea: string;
    functionalRequirements?: string[];
    acceptanceCriteria?: string[];
    status?: 'draft' | 'under_review' | 'approved' | 'rejected';
  }): Result<Record<string, unknown>> {
    const ctx = openRoot();
    const libraryRoot = 'ok' in ctx ? undefined : ctx.libraryRoot;
    const interrogation = interrogateSdlcIdea({ idea: input.idea, libraryRoot });
    const specification = draftEngineeringSpecification({
      title: input.title,
      interrogation,
      functionalRequirements: input.functionalRequirements,
      acceptanceCriteria: input.acceptanceCriteria,
    });
    if (input.status) specification.status = input.status;
    const qualityGate = evaluateSpecificationQuality(specification);
    return { ok: true, interrogation, specification, qualityGate };
  },

  decomposeTickets(input: {
    title: string;
    idea: string;
    functionalRequirements?: string[];
    acceptanceCriteria?: string[];
  }): Result<Record<string, unknown>> {
    const ctx = openRoot();
    const libraryRoot = 'ok' in ctx ? undefined : ctx.libraryRoot;
    const interrogation = interrogateSdlcIdea({ idea: input.idea, libraryRoot });
    const specification = draftEngineeringSpecification({
      title: input.title,
      interrogation,
      functionalRequirements: input.functionalRequirements,
      acceptanceCriteria: input.acceptanceCriteria,
    });
    specification.status = 'approved';
    const qualityGate = evaluateSpecificationQuality(specification);
    const graph = decomposeSpecificationToTickets(specification);
    return { ok: true, interrogation, specification, qualityGate, graph };
  },

  /** E16 / N6 — Bind SDLC specification & tickets directly to BCC's Work Engine (no second orchestrator). */
  async submitSdlcToWorkEngine(input: {
    title: string;
    idea: string;
    functionalRequirements?: string[];
    acceptanceCriteria?: string[];
    start?: boolean;
  }): Promise<Result<Record<string, unknown>>> {
    const ctx = openRoot();
    if ('ok' in ctx) return ctx;
    const interrogation = interrogateSdlcIdea({ idea: input.idea, libraryRoot: ctx.libraryRoot });
    const specification = draftEngineeringSpecification({
      title: input.title,
      interrogation,
      functionalRequirements: input.functionalRequirements,
      acceptanceCriteria: input.acceptanceCriteria,
    });
    specification.status = 'approved';
    const qualityGate = evaluateSpecificationQuality(specification);
    const graph = decomposeSpecificationToTickets(specification);
    if (!qualityGate.passed || graph.hasCycle) {
      return {
        ok: false,
        message: !qualityGate.passed
          ? `Specification quality gate blocked: ${qualityGate.blockingIssues.join('; ')}`
          : `Ticket dependency cycle detected: ${graph.cyclePath.join(' -> ')}`,
      };
    }
    const requestText = buildWorkEngineRequestFromSdlc(specification, graph);
    const submitted = await workEngineService.submit({
      request: requestText,
      start: Boolean(input.start),
    });
    if (!submitted.ok) return submitted;
    return {
      ok: true,
      interrogation,
      specification,
      qualityGate,
      graph,
      workSpec: submitted.spec,
      message: `Submitted ${specification.id} (${graph.tickets.length} tickets) to Work Engine.`,
    };
  },

  runBenchmark(): Result<{ report: ReturnType<typeof runKnowledgeFoundationsBenchmark> }> {
    const report = runKnowledgeFoundationsBenchmark(nowIso());
    return { ok: true, report };
  },
};
