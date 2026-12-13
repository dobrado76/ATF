import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { initVault, listProposals, resolveVault } from '../wiki/vault.js';
import { importSkillFolder, setSkillAssignment } from './skillsBank.js';
import {
  activeSlashSkillQuery,
  buildSkillSlashPickerRows,
  parseSlashSkillIds,
  replaceActiveSlashSkill,
  resolveSlashSkillsForChat,
} from './skillSlash.js';
import {
  backfillSkillWikiPages,
  findSkillWikiPath,
  safeUpsertSkillWikiAfterInstall,
  skillWikiRelativePath,
  upsertSkillWikiPage,
} from './skillWiki.js';
import { registerSkillWikiUpsert } from './skillWikiHook.js';
import { readSkillRecord } from './skills.js';

const tempRoots: string[] = [];

beforeAll(() => {
  registerSkillWikiUpsert(safeUpsertSkillWikiAfterInstall);
});

afterAll(() => {
  registerSkillWikiUpsert(undefined);
});

function tempLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-skill-slash-'));
  tempRoots.push(root);
  initVault(path.join(root, 'knowledge-vault'));
  return root;
}

function writeSkillPackage(folder: string, name: string, description: string): void {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'SKILL.md'), `---
name: ${name}
description: ${description}
---

# ${name}

${description}
`, 'utf8');
}

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

describe('skill wiki on install', () => {
  it('creates a wiki page when a skill is installed and backfill is idempotent', () => {
    const libraryRoot = tempLibrary();
    const pack = path.join(libraryRoot, 'incoming', 'shared-docs');
    writeSkillPackage(pack, 'shared-docs', 'Summarises shared documentation.');

    const imported = importSkillFolder({
      libraryRoot,
      folder: path.join(libraryRoot, 'incoming'),
      origin: { kind: 'local', label: 'test-pack' },
    });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const relativePath = skillWikiRelativePath('shared-docs');
    const absolute = path.join(resolveVault(libraryRoot), relativePath);
    expect(fs.existsSync(absolute)).toBe(true);
    const markdown = fs.readFileSync(absolute, 'utf8');
    expect(markdown).toContain('type: skill');
    expect(markdown).toContain('skillId: shared-docs');
    expect(markdown).toContain('/shared-docs');

    const again = backfillSkillWikiPages(libraryRoot);
    expect(again.created).toBe(0);
    expect(again.failed).toEqual([]);
    expect(findSkillWikiPath(libraryRoot, 'shared-docs')).toBe(relativePath);
  });

  it('proposes instead of overwriting when a human edited the skill wiki page', () => {
    const libraryRoot = tempLibrary();
    const pack = path.join(libraryRoot, 'incoming', 'voice-guide');
    writeSkillPackage(pack, 'voice-guide', 'Drafts in brand voice.');
    const imported = importSkillFolder({ libraryRoot, folder: path.join(libraryRoot, 'incoming') });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const relativePath = skillWikiRelativePath('voice-guide');
    const absolute = path.join(resolveVault(libraryRoot), relativePath);
    fs.writeFileSync(absolute, `---
id: skill.voice-guide
title: Voice guide
type: skill
skillId: voice-guide
status: approved
scope: organization
---

# Human notes

Keep this paragraph — owner edited.
`, 'utf8');

    const record = readSkillRecord(libraryRoot, 'voice-guide');
    expect(record).toBeTruthy();
    const result = upsertSkillWikiPage(libraryRoot, record!);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.action).toBe('proposed');
    expect(fs.readFileSync(absolute, 'utf8')).toContain('Keep this paragraph');
    expect(listProposals(libraryRoot).some((item) => item.status === 'pending' && item.id === result.proposalId)).toBe(true);
  });
});

describe('skill slash helpers', () => {
  it('parses slash tokens and builds picker rows with assignment flags', () => {
    expect(parseSlashSkillIds('Please /shared-docs and /voice-guide now')).toEqual(['shared-docs', 'voice-guide']);
    expect(activeSlashSkillQuery('hello /sha')).toEqual({ start: 6, query: 'sha' });
    expect(replaceActiveSlashSkill('hello /sha', 'shared-docs')).toBe('hello /shared-docs ');

    const rows = buildSkillSlashPickerRows({
      skills: [
        { id: 'shared-docs', status: 'active', title: 'Shared docs', description: 'Docs' },
        { id: 'voice-guide', status: 'active', title: 'Voice', description: 'Voice' },
      ],
      assignedSkillIds: ['shared-docs'],
      query: 'doc',
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe('shared-docs');
    expect(rows[0]?.assigned).toBe(true);
  });

  it('requires assignment before injecting a skill for employee chat', () => {
    const libraryRoot = tempLibrary();
    const pack = path.join(libraryRoot, 'incoming', 'shared-docs');
    writeSkillPackage(pack, 'shared-docs', 'Summarises shared documentation.');
    const imported = importSkillFolder({ libraryRoot, folder: path.join(libraryRoot, 'incoming') });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const refused = resolveSlashSkillsForChat({
      libraryRoot,
      skillIds: ['shared-docs'],
      employeeId: 'emp-1',
      requireAssignment: true,
    });
    expect(refused.skills).toHaveLength(0);
    expect(refused.skipped[0]?.reason).toBe('not_assigned');

    setSkillAssignment({
      libraryRoot,
      assignment: { skillId: 'shared-docs', version: '1', target: 'employee', targetId: 'emp-1' },
    });
    const allowed = resolveSlashSkillsForChat({
      libraryRoot,
      skillIds: ['shared-docs'],
      employeeId: 'emp-1',
      requireAssignment: true,
    });
    expect(allowed.skills).toHaveLength(1);
    expect(allowed.skills[0]?.skillId).toBe('shared-docs');

    const owner = resolveSlashSkillsForChat({
      libraryRoot,
      skillIds: ['shared-docs'],
      requireAssignment: false,
    });
    expect(owner.skills).toHaveLength(1);
  });
});
