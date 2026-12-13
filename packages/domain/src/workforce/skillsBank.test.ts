import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assessSkillCompatibility } from './skillRuntime.js';
import {
  importSkillFolder,
  listSkills,
  parseGithubSkillUrl,
  parseSkillMarkdown,
  resolveEffectiveSkills,
  setSkillAssignment,
  setSkillExclusion,
} from './skillsBank.js';

const roots: string[] = [];

function tempLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-skills-'));
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('skills bank', () => {
  it('parses standard Agent Skills frontmatter', () => {
    const parsed = parseSkillMarkdown(`---
name: code-review
description: Review diffs for correctness
  and clarity.
---

# Review
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.parsed.name).toBe('code-review');
    expect(parsed.parsed.description).toContain('correctness');
  });

  it('imports a local skill folder and resolves with exclusions', () => {
    const libraryRoot = tempLibrary();
    const pack = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-skill-pack-'));
    roots.push(pack);
    fs.writeFileSync(path.join(pack, 'SKILL.md'), `---
name: shared-docs
description: Shared documentation skill.
---

Use this for docs.
`, 'utf8');
    const imported = importSkillFolder({ libraryRoot, folder: pack });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(listSkills(libraryRoot).some((item) => item.id === 'shared-docs')).toBe(true);

    setSkillAssignment({
      libraryRoot,
      assignment: { skillId: 'shared-docs', version: '1', target: 'position', targetId: 'pos-1' },
    });
    setSkillAssignment({
      libraryRoot,
      assignment: { skillId: 'shared-docs', version: '1', target: 'employee', targetId: 'emp-extra' },
    });
    setSkillExclusion({
      libraryRoot,
      exclusion: { skillId: 'shared-docs', target: 'employee', targetId: 'emp-1' },
      exclude: true,
    });

    const inherited = resolveEffectiveSkills({
      libraryRoot,
      employeeId: 'emp-1',
      positionId: 'pos-1',
    });
    expect(inherited.map((item) => item.skillId)).toEqual([]);

    const other = resolveEffectiveSkills({
      libraryRoot,
      employeeId: 'emp-2',
      positionId: 'pos-1',
    });
    expect(other.map((item) => item.skillId)).toEqual(['shared-docs']);
    expect(other[0]?.source).toBe('position');
  });

  it('parses GitHub skill URLs', () => {
    const parsed = parseGithubSkillUrl('https://github.com/acme/skills/tree/main/skills/code-review');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.source.owner).toBe('acme');
    expect(parsed.source.repo).toBe('skills');
    expect(parsed.source.ref).toBe('main');
    expect(parsed.source.subpath).toBe('skills/code-review');
  });

  it('reports limited compatibility when scripts need shell on API-only runtimes', () => {
    const result = assessSkillCompatibility(
      { id: 'repo-audit', scriptPaths: ['scripts/scan.py'] },
      'openai',
    );
    expect(result.status).toBe('limited');
    expect(result.findings.some((item) => item.capability === 'shell' && item.status === 'missing')).toBe(true);
  });
});
