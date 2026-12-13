import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSkillVersion, readSkillRecord } from './skills.js';
import { setSkillAssignment } from './skillsBank.js';
import { safeUpsertSkillWikiAfterInstall } from './skillWikiHook.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Resolve skill/role markdown next to this module, or from the monorepo / packaged copy. */
export function readWorkforceAsset(name: string): string {
  const candidates: string[] = [
    path.join(HERE, 'assets', name),
    // electron-vite may emit this module under apps/desktop/out/main[/chunks]
    path.join(HERE, 'workforce-assets', name),
    path.join(HERE, '..', 'workforce-assets', name),
  ];
  let dir = HERE;
  for (let i = 0; i < 10; i += 1) {
    candidates.push(path.join(dir, 'packages', 'domain', 'src', 'workforce', 'assets', name));
    candidates.push(path.join(dir, 'src', 'workforce', 'assets', name));
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  if (typeof process.cwd === 'function') {
    const cwd = process.cwd();
    candidates.push(path.join(cwd, 'packages', 'domain', 'src', 'workforce', 'assets', name));
    candidates.push(path.join(cwd, 'apps', 'desktop', 'out', 'main', 'workforce-assets', name));
  }
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return fs.readFileSync(candidate, 'utf8');
    } catch {
      // try next
    }
  }
  throw new Error(`Missing bundled asset ${name}.`);
}

export const JEV_SKILL_ID = 'jev-decision';
export const ADVISOR_TEMPLATE_KEY = 'advisor';

/** Install the canonical JEV Decision skill into the open library Skills Bank. */
export function installJevDecisionSkill(libraryRoot: string): { skillId: string; created: boolean } {
  const markdown = readWorkforceAsset('jev-decision.SKILL.md');
  const existing = readSkillRecord(libraryRoot, JEV_SKILL_ID);
  const record = createSkillVersion({
    libraryRoot,
    skillId: JEV_SKILL_ID,
    version: existing?.currentVersion ?? '1',
    markdown,
    activate: true,
    title: 'jev-decision',
    description: 'Bounded Choice / Score / Noul judgments via MCC JEV Decision Service.',
    origin: {
      kind: 'mcc',
      label: 'MCC JEV Advisor starter',
      repository: 'jev-ai/jev-agent-skill',
      installedAt: new Date().toISOString(),
    },
    tags: ['decision', 'jev', 'advisory'],
    files: {
      'references/api.md': [
        '# JEV API (MCC adapter)',
        '',
        '- Endpoint: `POST https://thejevai.com/v1/systemone`',
        '- Default model: `typesafe/jev-1.14` (docs; `typesafe/jev-1.13` remains supported)',
        '- Auth: Bearer API key from MCC secret storage (`JEV_API_KEY`)',
        '- Official skill reference: https://github.com/jev-ai/jev-agent-skill',
        '- Docs: https://thejevai.com/docs',
        '',
        'Do not put API keys in this file.',
        '',
      ].join('\n'),
    },
  });
  safeUpsertSkillWikiAfterInstall(libraryRoot, record);
  return { skillId: JEV_SKILL_ID, created: !existing };
}

/** Write Advisor ROLE.md under workforce/roles for instruction loading. */
export function installAdvisorRoleDocument(libraryRoot: string): string {
  const relative = path.join('workforce', 'roles', 'advisor', 'ROLE.md');
  const absolute = path.join(libraryRoot, relative);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, readWorkforceAsset('advisor.ROLE.md'), 'utf8');
  return relative.replaceAll('\\', '/');
}

export function ensureAdvisorPositionSkillAssignment(input: {
  libraryRoot: string;
  positionId: string;
}): void {
  installJevDecisionSkill(input.libraryRoot);
  const record = readSkillRecord(input.libraryRoot, JEV_SKILL_ID);
  const version = record?.currentVersion ?? '1';
  setSkillAssignment({
    libraryRoot: input.libraryRoot,
    assignment: {
      skillId: JEV_SKILL_ID,
      version,
      target: 'position',
      targetId: input.positionId,
    },
  });
}

export function ensureJevSkillPresent(libraryRoot: string): void {
  if (!readSkillRecord(libraryRoot, JEV_SKILL_ID)) {
    installJevDecisionSkill(libraryRoot);
  }
}
