import fs from 'node:fs';
import path from 'node:path';
import { app, dialog, shell } from 'electron';
import {
  assessSkillCompatibility,
  defaultSkillCatalogProviders,
  discoverSkillGithubUrl,
  discoverSkillPackages,
  ensureJevSkillPresent,
  ensureSkillFolders,
  fetchTopSkillCatalog,
  importSkillFolder,
  importSkillGithubUrl,
  importSkillInbox,
  importSkillZip,
  installCatalogSkill,
  isTopCatalogCacheFresh,
  listSkills,
  parseSkillMarkdown,
  positionSkillSearchQueries,
  readSkillAssignments,
  readSkillExclusions,
  readSkillRecord,
  removeSkillAssignment,
  resolveEffectiveSkills,
  retireSkill,
  saveSkillMarkdown,
  searchSkillCatalogs,
  setSkillAssignment,
  setSkillExclusion,
  skillRoot,
  createSkillVersion,
  type CatalogSkillHit,
  type SkillAssignment,
  type SkillCatalogSourceId,
  type SkillExclusion,
} from '@mmg/domain/workforce';
import { registerSkillWikiUpsert } from '../../../../../packages/domain/src/workforce/skillWikiHook.js';
import {
  backfillSkillWikiPages,
  safeUpsertSkillWikiAfterInstall,
} from '../../../../../packages/domain/src/workforce/skillWiki.js';
import { libraryService } from '../libraryService.js';
import { renameSyncWithRetry } from '@mmg/domain';

// Wire wiki-on-install without pulling the vault into the domain Skills Bank graph.
registerSkillWikiUpsert(safeUpsertSkillWikiAfterInstall);

type TopCatalogCacheFile = {
  version: 1;
  fetchedAt: string;
  hits: CatalogSkillHit[];
  errors: Array<{ source: string; message: string }>;
};

function topCatalogCachePath(): string {
  return path.join(app.getPath('userData'), 'skills-catalog-top.json');
}

function readTopCatalogCache(): TopCatalogCacheFile | undefined {
  const file = topCatalogCachePath();
  if (!fs.existsSync(file)) return undefined;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as TopCatalogCacheFile;
    if (parsed?.version !== 1 || !Array.isArray(parsed.hits) || typeof parsed.fetchedAt !== 'string') {
      return undefined;
    }
    return parsed;
  } catch {
    return undefined;
  }
}

function writeTopCatalogCache(cache: TopCatalogCacheFile): void {
  const file = topCatalogCachePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(cache, null, 2)}\n`, 'utf8');
  renameSyncWithRetry(temp, file);
}

function decorateCatalogHits(hits: CatalogSkillHit[]) {
  let installed = new Set<string>();
  try {
    installed = new Set(listSkills(root()).map((item) => item.id.toLowerCase()));
  } catch {
    // Library may be closed; still return catalog hits.
  }
  return hits.map((hit) => ({
    ...hit,
    alreadyInstalled: installed.has(hit.name.toLowerCase()),
  }));
}

function root(): string {
  const libraryRoot = libraryService.getRoot();
  if (!libraryRoot) throw new Error('Open a library first.');
  return libraryRoot;
}

/** Bank folders + bundled JEV skill (idempotent). */
function prepareBank(): string {
  const libraryRoot = root();
  ensureSkillFolders(libraryRoot);
  try {
    ensureJevSkillPresent(libraryRoot);
  } catch {
    // Bundled asset missing or read-only library — listing still proceeds.
  }
  return libraryRoot;
}

/** Staging kept between GitHub discover and confirm install. */
let githubStaging: { url: string; stagingRoot: string; cleanupRoot: string } | undefined;

/** In-process guard so wiki backfill runs once per open library root. */
const skillWikiBackfilledRoots = new Set<string>();

function ensureSkillWikiBackfillOnce(libraryRoot: string): void {
  if (skillWikiBackfilledRoots.has(libraryRoot)) return;
  skillWikiBackfilledRoots.add(libraryRoot);
  try {
    backfillSkillWikiPages(libraryRoot);
  } catch {
    // Listing/install must not fail if the vault is missing.
  }
}

function clearGithubStaging() {
  if (githubStaging?.cleanupRoot) {
    try {
      fs.rmSync(githubStaging.cleanupRoot, { recursive: true, force: true });
    } catch {
      // best-effort
    }
  }
  githubStaging = undefined;
}

export const skillsBankService = {
  paths() {
    try {
      const libraryRoot = prepareBank();
      ensureSkillWikiBackfillOnce(libraryRoot);
      const folders = ensureSkillFolders(libraryRoot);
      return {
        ok: true as const,
        libraryRoot,
        bank: folders.bank,
        inbox: folders.inbox,
        relativeBank: 'workforce/skills',
        relativeInbox: 'workforce/skills-inbox',
      };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Open a library first.' };
    }
  },

  async openFolder(which: 'bank' | 'inbox' = 'bank') {
    try {
      const folders = ensureSkillFolders(prepareBank());
      const target = which === 'inbox' ? folders.inbox : folders.bank;
      const err = await shell.openPath(target);
      if (err) return { ok: false as const, message: err };
      return { ok: true as const, path: target };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Could not open folder.' };
    }
  },

  importInbox(input?: { replace?: boolean }) {
    try {
      return importSkillInbox({ libraryRoot: prepareBank(), replace: input?.replace === true });
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Inbox import failed.' };
    }
  },

  list() {
    try {
      const libraryRoot = prepareBank();
      ensureSkillWikiBackfillOnce(libraryRoot);
      return { ok: true as const, skills: listSkills(libraryRoot) };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Could not list skills.' };
    }
  },

  get(skillId: string) {
    try {
      const libraryRoot = root();
      const record = readSkillRecord(libraryRoot, skillId);
      if (!record) return { ok: false as const, message: 'Skill not found.' };
      const version = record.currentVersion ?? '1';
      const skillFile = path.join(skillRoot(libraryRoot), skillId, version, 'SKILL.md');
      const markdown = fs.existsSync(skillFile) ? fs.readFileSync(skillFile, 'utf8') : '';
      const versionDir = path.dirname(skillFile);
      const resources = fs.existsSync(versionDir)
        ? fs.readdirSync(versionDir, { withFileTypes: true })
          .flatMap((entry) => {
            if (entry.name === 'SKILL.md') return [];
            if (entry.isDirectory()) return [`${entry.name}/`];
            return [entry.name];
          })
        : [];
      const assignments = readSkillAssignments(libraryRoot).filter((item) => item.skillId === skillId);
      return { ok: true as const, record, markdown, resources, assignments };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Could not load skill.' };
    }
  },

  create(input: { id: string; markdown: string }) {
    try {
      const id = input.id.trim();
      if (!/^[a-z0-9][a-z0-9_-]*$/i.test(id)) {
        return { ok: false as const, message: 'Skill id must be alphanumeric with hyphens or underscores.' };
      }
      if (readSkillRecord(root(), id)) return { ok: false as const, message: `Skill “${id}” already exists.` };
      const parsed = parseSkillMarkdown(input.markdown);
      if (!parsed.ok) return parsed;
      const libraryRoot = root();
      const record = createSkillVersion({
        libraryRoot,
        skillId: id,
        version: '1',
        markdown: input.markdown,
        activate: true,
        title: parsed.parsed.name,
        description: parsed.parsed.description,
        origin: { kind: 'mcc', label: 'Created in MCC', installedAt: new Date().toISOString() },
      });
      safeUpsertSkillWikiAfterInstall(libraryRoot, record);
      return { ok: true as const, record };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Could not create skill.' };
    }
  },

  saveMarkdown(input: { skillId: string; markdown: string; bumpVersion?: boolean }) {
    try {
      return saveSkillMarkdown({ libraryRoot: root(), ...input });
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Could not save skill.' };
    }
  },

  retire(skillId: string) {
    try {
      return { ok: true as const, record: retireSkill(root(), skillId) };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Could not retire skill.' };
    }
  },

  async pickFolder() {
    const picked = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    if (picked.canceled || !picked.filePaths[0]) return { ok: false as const, message: 'Cancelled.' };
    return { ok: true as const, path: picked.filePaths[0] };
  },

  async pickZip() {
    const picked = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
    });
    if (picked.canceled || !picked.filePaths[0]) return { ok: false as const, message: 'Cancelled.' };
    return { ok: true as const, path: picked.filePaths[0] };
  },

  discover(folder: string) {
    try {
      return discoverSkillPackages(folder);
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Discover failed.' };
    }
  },

  importFolder(input: { folder: string; selectedRelativeDirs?: string[]; replace?: boolean }) {
    try {
      return importSkillFolder({ libraryRoot: root(), ...input });
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Import failed.' };
    }
  },

  importZip(input: { zipPath: string; selectedRelativeDirs?: string[]; replace?: boolean }) {
    try {
      return importSkillZip({ libraryRoot: root(), ...input });
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'ZIP import failed.' };
    }
  },

  async discoverGithub(url: string) {
    try {
      clearGithubStaging();
      const result = await discoverSkillGithubUrl(url);
      if (!result.ok) return result;
      githubStaging = { url, stagingRoot: result.stagingRoot, cleanupRoot: result.cleanupRoot };
      return {
        ok: true as const,
        candidates: result.candidates,
        source: result.source,
      };
    } catch (error) {
      clearGithubStaging();
      return { ok: false as const, message: error instanceof Error ? error.message : 'GitHub discover failed.' };
    }
  },

  async importGithub(input: { url: string; selectedRelativeDirs?: string[]; replace?: boolean }) {
    try {
      const reuse = githubStaging && githubStaging.url === input.url ? githubStaging.stagingRoot : undefined;
      // importSkillGithubUrl cleans staging; clear our handle first so we do not double-delete.
      const stagingRoot = reuse;
      if (reuse) githubStaging = undefined;
      const result = await importSkillGithubUrl({
        libraryRoot: root(),
        url: input.url,
        selectedRelativeDirs: input.selectedRelativeDirs,
        replace: input.replace,
        stagingRoot,
      });
      if (!result.ok && stagingRoot) {
        // Staging already removed by import helper on success; on failure it also removes.
      }
      clearGithubStaging();
      return result;
    } catch (error) {
      clearGithubStaging();
      return { ok: false as const, message: error instanceof Error ? error.message : 'GitHub import failed.' };
    }
  },

  cancelGithubDiscover() {
    clearGithubStaging();
    return { ok: true as const };
  },

  compatibility(input: { skillId: string; providerId: string }) {
    try {
      const record = readSkillRecord(root(), input.skillId);
      if (!record) return { ok: false as const, message: 'Skill not found.' };
      return { ok: true as const, result: assessSkillCompatibility(record, input.providerId) };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Compatibility check failed.' };
    }
  },

  catalogSources() {
    const providers = defaultSkillCatalogProviders();
    return {
      ok: true as const,
      sources: providers.map((provider) => ({
        id: provider.id,
        label: provider.label,
        available: provider.available,
        unavailableReason: provider.unavailableReason,
      })),
    };
  },

  async catalogSearch(input: {
    query: string;
    limit?: number;
    sources?: SkillCatalogSourceId[];
    occupation?: string;
    category?: string;
  }) {
    try {
      const result = await searchSkillCatalogs(defaultSkillCatalogProviders(), {
        query: input.query,
        limit: input.limit,
        sources: input.sources,
        occupation: input.occupation,
        category: input.category,
      });
      return { ok: true as const, hits: decorateCatalogHits(result.hits), errors: result.errors };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Catalog search failed.' };
    }
  },

  async catalogTop(input?: { force?: boolean; limit?: number }) {
    try {
      const force = input?.force === true;
      const cached = readTopCatalogCache();
      if (!force && cached && isTopCatalogCacheFresh(cached.fetchedAt)) {
        return {
          ok: true as const,
          hits: decorateCatalogHits(cached.hits),
          errors: cached.errors,
          fetchedAt: cached.fetchedAt,
          fromCache: true as const,
        };
      }
      const result = await fetchTopSkillCatalog({ limit: input?.limit ?? 40 });
      const fetchedAt = new Date().toISOString();
      writeTopCatalogCache({
        version: 1,
        fetchedAt,
        hits: result.hits,
        errors: result.errors,
      });
      return {
        ok: true as const,
        hits: decorateCatalogHits(result.hits),
        errors: result.errors,
        fetchedAt,
        fromCache: false as const,
      };
    } catch (error) {
      const cached = readTopCatalogCache();
      if (cached?.hits.length) {
        return {
          ok: true as const,
          hits: decorateCatalogHits(cached.hits),
          errors: [
            ...cached.errors,
            { source: 'cache', message: error instanceof Error ? error.message : 'Top catalog refresh failed; showing last cache.' },
          ],
          fetchedAt: cached.fetchedAt,
          fromCache: true as const,
        };
      }
      return { ok: false as const, message: error instanceof Error ? error.message : 'Top catalog failed.' };
    }
  },

  async catalogInstall(input: { hit: CatalogSkillHit; replace?: boolean }) {
    try {
      return await installCatalogSkill({
        libraryRoot: root(),
        hit: input.hit,
        replace: input.replace,
      });
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Catalog install failed.' };
    }
  },

  async catalogSuggestForPosition(input: {
    title: string;
    responsibilities?: string[];
    requiredCapabilities?: string[];
  }) {
    try {
      const queries = positionSkillSearchQueries(input);
      const providers = defaultSkillCatalogProviders();
      const groups = await Promise.all(queries.map((query) => searchSkillCatalogs(providers, { query, limit: 8 })));
      const hits = groups.flatMap((group) => group.hits);
      const errors = groups.flatMap((group) => group.errors);
      const installed = new Set(listSkills(root()).map((item) => item.id.toLowerCase()));
      const unique = new Map<string, CatalogSkillHit & { alreadyInstalled: boolean; queries: string[] }>();
      for (const [index, group] of groups.entries()) {
        const query = queries[index] ?? '';
        for (const hit of group.hits) {
          const key = (hit.installRef ?? hit.catalogId).toLowerCase();
          const existing = unique.get(key);
          if (existing) {
            if (!existing.queries.includes(query)) existing.queries.push(query);
            continue;
          }
          unique.set(key, {
            ...hit,
            alreadyInstalled: installed.has(hit.name.toLowerCase()),
            queries: [query],
          });
        }
      }
      return {
        ok: true as const,
        queries,
        hits: [...unique.values()].slice(0, 24),
        errors,
        rawCount: hits.length,
      };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Suggestion search failed.' };
    }
  },

  assignments() {
    try {
      return {
        ok: true as const,
        assignments: readSkillAssignments(root()),
        exclusions: readSkillExclusions(root()),
      };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Could not read assignments.' };
    }
  },

  assign(assignment: SkillAssignment) {
    try {
      setSkillAssignment({ libraryRoot: root(), assignment });
      return { ok: true as const };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Assign failed.' };
    }
  },

  unassign(input: { skillId: string; target: SkillAssignment['target']; targetId: string }) {
    try {
      removeSkillAssignment({ libraryRoot: root(), ...input });
      return { ok: true as const };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Unassign failed.' };
    }
  },

  exclude(input: { exclusion: SkillExclusion; exclude: boolean }) {
    try {
      setSkillExclusion({ libraryRoot: root(), ...input });
      return { ok: true as const };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Exclusion update failed.' };
    }
  },

  effective(input: { employeeId: string; positionId?: string; unitId?: string }) {
    try {
      return { ok: true as const, skills: resolveEffectiveSkills({ libraryRoot: root(), ...input }) };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : 'Resolve failed.' };
    }
  },
};
