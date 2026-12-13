import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_PACKAGES, generateDemoLibrary } from '@mmg/domain';
import {
  countWikiReadState,
  createHumanPage,
  createVaultFolder,
  deleteVaultEntry,
  filterWikiPagesByReadState,
  initVault,
  isWikiPageRead,
  loadVaultPages,
  moveVaultEntry,
  ownerReadStatePath,
  principalFromEmployee,
  readOwnerReadState,
  resolveVault,
  searchPages,
  setFolderRelevance,
  setPageRelevance,
  setWikiPageRead,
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

describe('Wiki owner read/unread toggle & All/Unread/Read filter', () => {
  it('defaults to unread, toggles and persists per library without modifying vault markdown, and filters All/Unread/Read', () => {
    const libraryA = makeTempDir('bcc-wiki-read-a-');
    const vaultA = resolveVault(libraryA);
    initVault(vaultA);
    writeConfig(libraryA, 'knowledge-vault');

    const alphaMd = '---\nid: doc-alpha\ntitle: Alpha Architecture\nscope: organization\n---\n\nAlpha radar notes.\n';
    const betaMd = '---\ntitle: Beta Roadmap\nscope: organization\n---\n\nBeta radar notes.\n';
    expect(createHumanPage(libraryA, vaultA, 'topics/Alpha.md', alphaMd).ok).toBe(true);
    expect(createHumanPage(libraryA, vaultA, 'topics/Beta.md', betaMd).ok).toBe(true);

    // Default: all pages are unread
    let pages = loadVaultPages(libraryA, vaultA);
    let readState = readOwnerReadState(libraryA);
    expect(pages.every((p) => !isWikiPageRead(p, readState))).toBe(true);

    // Mark Alpha as read
    const alpha = pages.find((p) => p.relativePath === 'topics/Alpha.md')!;
    const beta = pages.find((p) => p.relativePath === 'topics/Beta.md')!;
    setWikiPageRead(libraryA, alpha, true, '2026-12-09T01:00:00.000Z');

    // Vault markdown must NOT be modified by read toggle
    expect(fs.readFileSync(path.join(vaultA, 'topics', 'Alpha.md'), 'utf8')).toBe(alphaMd);
    expect(fs.existsSync(path.join(libraryA, ownerReadStatePath()))).toBe(true);

    // Persisted under stable frontmatter id
    readState = readOwnerReadState(libraryA);
    expect(readState.read['doc-alpha']).toEqual({
      readAt: '2026-12-09T01:00:00.000Z',
      path: 'topics/Alpha.md',
    });
    expect(isWikiPageRead(alpha, readState)).toBe(true);
    expect(isWikiPageRead(beta, readState)).toBe(false);

    // Filter All / Unread / Read
    const rows = pages.map((p) => ({
      id: p.id,
      path: p.relativePath,
      title: p.title,
      ownerRead: isWikiPageRead(p, readState),
    }));
    expect(countWikiReadState(rows)).toEqual({ total: 2, read: 1, unread: 1 });
    expect(filterWikiPagesByReadState(rows, 'all').map((r) => r.path).sort()).toEqual([
      'topics/Alpha.md',
      'topics/Beta.md',
    ]);
    expect(filterWikiPagesByReadState(rows, 'read').map((r) => r.path)).toEqual(['topics/Alpha.md']);
    expect(filterWikiPagesByReadState(rows, 'unread').map((r) => r.path)).toEqual(['topics/Beta.md']);

    // Toggle back to unread persists
    setWikiPageRead(libraryA, alpha, false);
    readState = readOwnerReadState(libraryA);
    expect(isWikiPageRead(alpha, readState)).toBe(false);

    // Separate library has independent read state
    const libraryB = makeTempDir('bcc-wiki-read-b-');
    const vaultB = resolveVault(libraryB);
    initVault(vaultB);
    writeConfig(libraryB, 'knowledge-vault');
    expect(createHumanPage(libraryB, vaultB, 'topics/Alpha.md', alphaMd).ok).toBe(true);
    setWikiPageRead(libraryA, alpha, true, '2026-12-09T02:00:00.000Z');
    expect(isWikiPageRead(alpha, readOwnerReadState(libraryA))).toBe(true);
    expect(isWikiPageRead(alpha, readOwnerReadState(libraryB))).toBe(false);
  });

  it('stays completely independent of agentRelevance (ignore / high / low)', () => {
    const libraryRoot = makeTempDir('bcc-wiki-read-rel-');
    const vaultRoot = resolveVault(libraryRoot);
    initVault(vaultRoot);
    writeConfig(libraryRoot, 'knowledge-vault');

    expect(createVaultFolder(vaultRoot, 'personal-notes').ok).toBe(true);
    expect(createHumanPage(
      libraryRoot,
      vaultRoot,
      'personal-notes/Private.md',
      '---\ntitle: Private Radar\nscope: organization\n---\nPersonal radar notes.\n',
    ).ok).toBe(true);
    expect(createHumanPage(
      libraryRoot,
      vaultRoot,
      'organization/Strategy.md',
      '---\ntitle: Team Radar Strategy\nscope: organization\n---\nTeam radar strategy.\n',
    ).ok).toBe(true);

    expect(setFolderRelevance(libraryRoot, vaultRoot, 'personal-notes', 'ignore').ok).toBe(true);
    expect(setPageRelevance(libraryRoot, vaultRoot, 'organization/Strategy.md', 'high').ok).toBe(true);

    const pages = loadVaultPages(libraryRoot, vaultRoot);
    const priv = pages.find((p) => p.relativePath === 'personal-notes/Private.md')!;
    const strat = pages.find((p) => p.relativePath === 'organization/Strategy.md')!;
    expect(priv.agentRelevance).toBe('ignore');
    expect(strat.agentRelevance).toBe('high');

    // Mark the human-only page as read; leave the high-priority page unread
    setWikiPageRead(libraryRoot, priv, true);
    const readState = readOwnerReadState(libraryRoot);
    expect(isWikiPageRead(priv, readState)).toBe(true);
    expect(isWikiPageRead(strat, readState)).toBe(false);

    // Reload pages: agentRelevance is completely untouched
    const reloaded = loadVaultPages(libraryRoot, vaultRoot);
    expect(reloaded.find((p) => p.relativePath === 'personal-notes/Private.md')?.agentRelevance).toBe('ignore');
    expect(reloaded.find((p) => p.relativePath === 'organization/Strategy.md')?.agentRelevance).toBe('high');

    // Workforce employee search still respects agentRelevance and is unaffected by ownerRead
    const employee = principalFromEmployee('emp-1', { organization: true, projectIds: [], restricted: true }, []);
    const hits = searchPages(reloaded, employee, 'radar').map((h) => h.path);
    expect(hits).toEqual(['organization/Strategy.md']);
  });

  it('preserves read state across renames (frontmatter id and path fallback) and cleans up deleted orphans', () => {
    const libraryRoot = makeTempDir('bcc-wiki-read-move-');
    const vaultRoot = resolveVault(libraryRoot);
    initVault(vaultRoot);
    writeConfig(libraryRoot, 'knowledge-vault');

    expect(createVaultFolder(vaultRoot, 'notes').ok).toBe(true);
    expect(createVaultFolder(vaultRoot, 'archive').ok).toBe(true);
    expect(createHumanPage(
      libraryRoot,
      vaultRoot,
      'notes/WithId.md',
      '---\nid: stable-note-1\ntitle: Stable Note\nscope: organization\n---\nBody.\n',
    ).ok).toBe(true);
    expect(createHumanPage(
      libraryRoot,
      vaultRoot,
      'notes/PathOnly.md',
      '---\ntitle: Path Only Note\nscope: organization\n---\nBody.\n',
    ).ok).toBe(true);

    let pages = loadVaultPages(libraryRoot, vaultRoot);
    setWikiPageRead(libraryRoot, pages.find((p) => p.relativePath === 'notes/WithId.md')!, true, '2026-12-09T03:00:00.000Z');
    setWikiPageRead(libraryRoot, pages.find((p) => p.relativePath === 'notes/PathOnly.md')!, true, '2026-12-09T03:05:00.000Z');

    // Rename single file with id and single file without id
    expect(moveVaultEntry(libraryRoot, vaultRoot, 'notes/WithId.md', 'archive/WithIdRenamed.md').ok).toBe(true);
    expect(moveVaultEntry(libraryRoot, vaultRoot, 'notes/PathOnly.md', 'archive/PathOnlyRenamed.md').ok).toBe(true);

    pages = loadVaultPages(libraryRoot, vaultRoot);
    let readState = readOwnerReadState(libraryRoot);
    expect(isWikiPageRead(pages.find((p) => p.relativePath === 'archive/WithIdRenamed.md')!, readState)).toBe(true);
    expect(isWikiPageRead(pages.find((p) => p.relativePath === 'archive/PathOnlyRenamed.md')!, readState)).toBe(true);
    expect(readState.read['stable-note-1']?.path).toBe('archive/WithIdRenamed.md');
    expect(readState.read['notes/PathOnly.md']).toBeUndefined();
    expect(readState.read['archive/PathOnlyRenamed.md']?.path).toBe('archive/PathOnlyRenamed.md');

    // Delete archive folder: orphaned read entries are cleaned up
    expect(deleteVaultEntry(libraryRoot, vaultRoot, 'archive').ok).toBe(true);
    readState = readOwnerReadState(libraryRoot);
    expect(Object.keys(readState.read)).toEqual([]);
  });

  it('seeds mixed read and unread wiki pages in demo libraries', () => {
    const dir = makeTempDir('bcc-wiki-read-demo-');
    generateDemoLibrary(DEMO_PACKAGES[0]!, dir);
    const pages = loadVaultPages(dir, resolveVault(dir));
    const readState = readOwnerReadState(dir);
    const rows = pages.map((p) => ({ ownerRead: isWikiPageRead(p, readState) }));
    const counts = countWikiReadState(rows);
    expect(counts.read).toBeGreaterThanOrEqual(2);
    expect(counts.unread).toBeGreaterThan(0);
  });
});
