import fs from 'node:fs';
import path from 'node:path';
import { readSkillRecord, skillRoot, type ResolvedSkill } from './skills.js';
import { loadEffectiveSkills, resolveEffectiveSkills } from './skillsBank.js';
export {
  activeSlashSkillQuery,
  buildSkillSlashPickerRows,
  parseSlashSkillIds,
  replaceActiveSlashSkill,
  skillWikiRelativePath,
  type SkillSlashPickerRow,
} from './skillSlashShared.js';

function loadResolvedSkill(libraryRoot: string, skillId: string, version?: string): ResolvedSkill | undefined {
  const record = readSkillRecord(libraryRoot, skillId);
  if (!record || record.status === 'retired' || record.enabled === false) return undefined;
  const ver = version ?? record.currentVersion ?? '1';
  const file = path.join(skillRoot(libraryRoot), skillId, ver, 'SKILL.md');
  if (!fs.existsSync(file)) return undefined;
  return {
    skillId,
    version: ver,
    text: fs.readFileSync(file, 'utf8'),
    directory: path.dirname(file),
  };
}

export type ResolveSlashSkillsResult = {
  skills: ResolvedSkill[];
  /** Requested ids that were skipped (missing, retired, or not assigned when required). */
  skipped: Array<{ skillId: string; reason: 'missing' | 'not_assigned' | 'disabled' }>;
};

/**
 * Load slash-invoked skills for a chat turn using the existing bank files.
 * When `requireAssignment` is true (employee chat), only effective assignments inject.
 */
export function resolveSlashSkillsForChat(input: {
  libraryRoot: string;
  skillIds: readonly string[];
  employeeId?: string;
  positionId?: string;
  unitId?: string;
  requireAssignment: boolean;
}): ResolveSlashSkillsResult {
  const skills: ResolvedSkill[] = [];
  const skipped: ResolveSlashSkillsResult['skipped'] = [];
  if (!input.skillIds.length) return { skills, skipped };

  let assignedVersions: Map<string, string> | undefined;
  if (input.requireAssignment && input.employeeId) {
    const effective = resolveEffectiveSkills({
      libraryRoot: input.libraryRoot,
      employeeId: input.employeeId,
      positionId: input.positionId,
      unitId: input.unitId,
    });
    assignedVersions = new Map(effective.map((item) => [item.skillId.toLowerCase(), item.version]));
  }

  for (const rawId of input.skillIds) {
    const skillId = rawId.trim();
    if (!skillId) continue;
    const record = readSkillRecord(input.libraryRoot, skillId);
    if (!record) {
      skipped.push({ skillId, reason: 'missing' });
      continue;
    }
    if (record.status === 'retired' || record.enabled === false) {
      skipped.push({ skillId, reason: 'disabled' });
      continue;
    }
    if (assignedVersions) {
      const version = assignedVersions.get(skillId.toLowerCase());
      if (!version) {
        skipped.push({ skillId, reason: 'not_assigned' });
        continue;
      }
      const resolved = loadResolvedSkill(input.libraryRoot, skillId, version);
      if (resolved) skills.push(resolved);
      else skipped.push({ skillId, reason: 'missing' });
      continue;
    }
    const resolved = loadResolvedSkill(input.libraryRoot, skillId);
    if (resolved) skills.push(resolved);
    else skipped.push({ skillId, reason: 'missing' });
  }
  return { skills, skipped };
}

/** Prompt block matching dispatch-style skill text inclusion. */
export function formatSlashSkillsForPrompt(skills: readonly ResolvedSkill[]): string {
  if (!skills.length) return '';
  return skills
    .map((skill) => `Skill /${skill.skillId} (v${skill.version}):\n${skill.text}`)
    .join('\n\n');
}

/** Assigned skill ids for an employee (effective resolution). */
export function effectiveSkillIdSet(input: {
  libraryRoot: string;
  employeeId: string;
  positionId?: string;
  unitId?: string;
}): Set<string> {
  return new Set(
    loadEffectiveSkills(input).map((skill) => skill.skillId.toLowerCase()),
  );
}
