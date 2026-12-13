import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  compileContextSeed,
  DEMO_PACKAGES,
  generateDemoLibrary,
  queryOrganisationalMemory,
} from '@mmg/domain';
import {
  createHumanPage,
  createVaultFolder,
  deleteVaultEntry,
  executeWikiTool,
  initVault,
  loadVaultPages,
  moveVaultEntry,
  principalFromEmployee,
  readFolderRelevance,
  resolveVault,
  rootPrincipal,
  searchPages,
  setFolderRelevance,
  setPageRelevance,
  writeConfig,
} from '@mmg/domain/wiki';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Wiki agentRelevance (recursive folder & per-page human-only / priority)', () => {
  it('recursively ignores folders and subfolders for employees, allows overrides, ranks high/low, and retargets on move/delete', () => {
    const libraryRoot = makeTempDir('bcc-wiki-rel-');
    const vaultRoot = resolveVault(libraryRoot);
    initVault(vaultRoot);
    writeConfig(libraryRoot, 'knowledge-vault');

    expect(createVaultFolder(vaultRoot, 'Tools survey').ok).toBe(true);
    expect(createVaultFolder(vaultRoot, 'Tools survey/AI').ok).toBe(true);
    expect(createVaultFolder(vaultRoot, 'Tools survey/Core').ok).toBe(true);
    expect(createHumanPage(
      libraryRoot,
      vaultRoot,
      'Tools survey/Overview.md',
      '---\ntitle: Tools Survey Overview\nscope: organization\n---\nPersonal list of radar tools.\n',
    ).ok).toBe(true);
    expect(createHumanPage(
      libraryRoot,
      vaultRoot,
      'Tools survey/AI/Cursor.md',
      '---\ntitle: Cursor Notes\nscope: organization\n---\nPersonal radar notes on Cursor.\n',
    ).ok).toBe(true);
    expect(createHumanPage(
      libraryRoot,
      vaultRoot,
      'Tools survey/Core/Shared-Policy.md',
      '---\ntitle: Shared Radar Policy\nscope: organization\n---\nShared radar policy for the team.\n',
    ).ok).toBe(true);
    expect(createHumanPage(
      libraryRoot,
      vaultRoot,
      'organization/Strategy.md',
      '---\ntitle: Radar Strategy\nscope: organization\n---\nPrimary radar strategy document.\n',
    ).ok).toBe(true);
    expect(createHumanPage(
      libraryRoot,
      vaultRoot,
      'organization/Scratch.md',
      '---\ntitle: Radar Scratch\nscope: organization\n---\nLow priority radar scratchpad.\n',
    ).ok).toBe(true);

    // Mark parent folder as human-only (recursive)
    const setParent = setFolderRelevance(libraryRoot, vaultRoot, 'Tools survey', 'ignore');
    expect(setParent.ok).toBe(true);

    // Override deeper subfolder back to normal
    const setSub = setFolderRelevance(libraryRoot, vaultRoot, 'Tools survey/Core', 'normal');
    expect(setSub.ok).toBe(true);

    // Mark one org page high priority, one low priority, and test single-page ignore
    expect(setPageRelevance(libraryRoot, vaultRoot, 'organization/Strategy.md', 'high').ok).toBe(true);
    expect(setPageRelevance(libraryRoot, vaultRoot, 'organization/Scratch.md', 'low').ok).toBe(true);

    const pages = loadVaultPages(libraryRoot, vaultRoot);
    const byPath = new Map(pages.map((p) => [p.relativePath, p]));

    expect(byPath.get('Tools survey/Overview.md')?.agentRelevance).toBe('ignore');
    expect(byPath.get('Tools survey/Overview.md')?.inheritedAgentRelevanceFrom).toBe('Tools survey');
    expect(byPath.get('Tools survey/AI/Cursor.md')?.agentRelevance).toBe('ignore');
    expect(byPath.get('Tools survey/AI/Cursor.md')?.inheritedAgentRelevanceFrom).toBe('Tools survey');
    expect(byPath.get('Tools survey/Core/Shared-Policy.md')?.agentRelevance).toBe('normal');
    expect(byPath.get('Tools survey/Core/Shared-Policy.md')?.inheritedAgentRelevanceFrom).toBe('Tools survey/Core');
    expect(byPath.get('organization/Strategy.md')?.agentRelevance).toBe('high');
    expect(byPath.get('organization/Scratch.md')?.agentRelevance).toBe('low');

    // Employee (even with restricted: true!) cannot see ignored pages via search or readWikiPage
    const employee = principalFromEmployee('emp-1', { organization: true, projectIds: [], restricted: true }, []);
    const employeeHits = searchPages(pages, employee, 'radar');
    const employeePaths = employeeHits.map((h) => h.path);
    expect(employeePaths).not.toContain('Tools survey/Overview.md');
    expect(employeePaths).not.toContain('Tools survey/AI/Cursor.md');
    expect(employeePaths).toContain('Tools survey/Core/Shared-Policy.md');
    expect(employeePaths).toContain('organization/Strategy.md');
    expect(employeePaths).toContain('organization/Scratch.md');

    // High relevance outranks low relevance
    expect(employeePaths.indexOf('organization/Strategy.md')).toBeLessThan(
      employeePaths.indexOf('organization/Scratch.md'),
    );
    expect(employeeHits.find((h) => h.path === 'organization/Strategy.md')?.signals).toContain('high-relevance');

    // Direct readWikiPage is denied for ignored pages
    const deniedRead = executeWikiTool(
      { pages, sources: [], extracted: new Map() },
      employee,
      { tool: 'readWikiPage', pageId: 'Tools survey/AI/Cursor.md' },
    );
    expect(deniedRead.ok).toBe(false);
    if (!deniedRead.ok) expect(deniedRead.code).toBe('denied');

    // Approving human (rootPrincipal) can still search and read everything
    const rootHits = searchPages(pages, rootPrincipal(), 'radar');
    expect(rootHits.map((h) => h.path)).toContain('Tools survey/AI/Cursor.md');

    // Context Seed compiler excludes ignored pages for employees
    const compileOut = makeTempDir('bcc-compiled-');
    const compiled = compileContextSeed({
      request: {
        packageId: 'seed-test',
        title: 'Employee Context',
        profile: 'project_execution',
        rootSeedIds: [],
        outputFormat: 'folder',
        outputPath: compileOut,
      },
      principal: employee,
      configs: [],
      indices: new Map(),
      wikiPages: pages.map((p) => ({
        id: p.id,
        title: p.title,
        relativePath: p.relativePath,
        markdown: p.markdown,
        scope: p.scope,
        projectIds: p.projectIds,
        agentRelevance: p.agentRelevance,
      })),
    });
    expect(compiled.ok).toBe(true);
    if (compiled.ok) {
      const compiledPaths = compiled.writtenFiles.join('\n');
      expect(compiledPaths).not.toContain('Cursor.md');
      expect(compiledPaths).not.toContain('Overview.md');
      expect(compiledPaths).toContain('Strategy.md');
    }

    // Memory Explorer attaches agentRelevance and inheritedAgentRelevanceFrom metadata
    const memory = queryOrganisationalMemory(libraryRoot, { lens: 'wiki' });
    const cursorNode = memory.graph.nodes.find((n) => n.sourceRecordId === 'Tools survey/AI/Cursor.md');
    expect(cursorNode?.meta?.agentRelevance).toBe('ignore');
    expect(cursorNode?.meta?.inheritedAgentRelevanceFrom).toBe('Tools survey');

    // Renaming folder retargets folderRelevance rules; deleting cleans them up
    expect(moveVaultEntry(libraryRoot, vaultRoot, 'Tools survey', 'Personal Survey').ok).toBe(true);
    const afterMove = readFolderRelevance(libraryRoot);
    expect(afterMove['Personal Survey']).toBe('ignore');
    expect(afterMove['Personal Survey/Core']).toBe('normal');
    expect(afterMove['Tools survey']).toBeUndefined();

    expect(deleteVaultEntry(libraryRoot, vaultRoot, 'Personal Survey').ok).toBe(true);
    expect(readFolderRelevance(libraryRoot)).toEqual({});
  });

  it('demo library ships with recursive human-only personal-notes and high-priority overview', () => {
    const root = makeTempDir('bcc-demo-rel-');
    generateDemoLibrary(DEMO_PACKAGES[0]!, root);
    const pages = loadVaultPages(root);
    const byPath = new Map(pages.map((p) => [p.relativePath, p]));

    expect(byPath.get('personal-notes/tools-and-bookmarks.md')?.agentRelevance).toBe('ignore');
    expect(byPath.get('personal-notes/evals/scratchpad.md')?.agentRelevance).toBe('ignore');
    expect(byPath.get('personal-notes/evals/scratchpad.md')?.inheritedAgentRelevanceFrom).toBe('personal-notes');
    expect(byPath.get('organization/overview.md')?.agentRelevance).toBe('high');
  }, 30_000);
});
