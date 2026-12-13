import fs from 'node:fs';
import path from 'node:path';
import { readWorkforceAsset } from '../jevInstall.js';
import { createSkillVersion, readSkillAssignments, readSkillRecord, skillRoot } from '../skills.js';
import { setSkillAssignment } from '../skillsBank.js';
import { safeUpsertSkillWikiAfterInstall } from '../skillWikiHook.js';

export const WORK_EXECUTION_SKILL_ID = 'work-execution';

/** Positions that carry out or coordinate work. The Advisor keeps its advisory-only role document instead. */
export const WORK_EXECUTION_TEMPLATE_KEYS = [
  'chief_of_staff',
  'cto',
  'software_engineer',
  'qa_engineer',
  'technical_researcher',
  'research_analyst',
  'writing_partner',
  'content_writer',
  'critical_reviewer',
  'independent_reviewer',
  'marketing_coordinator',
  'marketing_manager',
  'audience_channel_researcher',
  'campaign_analyst',
  'operations_assistant',
  'knowledge_curator',
  'test_lead',
  'scripted_tester',
  'computer_use_operator',
] as const;

export function installWorkExecutionSkill(libraryRoot: string): { skillId: string; created: boolean; version: string } {
  const existing = readSkillRecord(libraryRoot, WORK_EXECUTION_SKILL_ID);
  if (existing) return { skillId: WORK_EXECUTION_SKILL_ID, created: false, version: existing.currentVersion ?? '1' };
  const record = createSkillVersion({
    libraryRoot,
    skillId: WORK_EXECUTION_SKILL_ID,
    version: '1',
    markdown: readWorkforceAsset('work-execution.SKILL.md'),
    activate: true,
    title: 'work-execution',
    description: 'Understand → Specify → Execute → Verify → Report, enforced by the MCC Work Engine.',
    origin: { kind: 'mcc', label: 'MCC Work Engine', installedAt: new Date().toISOString() },
    tags: ['work-engine', 'planning', 'verification'],
    files: {
      'references/work-specification.md': [
        '# Work Specification (reference)',
        '',
        'Canonical file: `workforce/work-specifications/<id>.json`; readable copy `<id>.md`; earlier revisions under `history/<id>/`.',
        'Fields: objective, context refs, requirements, constraints, approach, steps (owner, executor, actions, dependencies, skills, tools),',
        'acceptance criteria with verification procedures, deliverables, risks, approvals, limits and usage, result.',
        '',
        'Outcomes: verified, partially verified, inconclusive, blocked, failed. Only evidence from an accepted producer counts.',
        '',
      ].join('\n'),
    },
  });
  safeUpsertSkillWikiAfterInstall(libraryRoot, record);
  return { skillId: WORK_EXECUTION_SKILL_ID, created: true, version: '1' };
}

function markerPath(libraryRoot: string): string {
  return path.join(skillRoot(libraryRoot), WORK_EXECUTION_SKILL_ID, 'default-assignments.json');
}

/**
 * Assign the skill once to each matching position. Positions the owner later
 * unassigned stay unassigned: the marker remembers what was already offered.
 */
export function ensureWorkExecutionSkillDefaults(
  libraryRoot: string,
  positions: ReadonlyArray<{ id: string; templateKey?: string; status?: string }>,
): { assigned: string[] } {
  const installed = installWorkExecutionSkill(libraryRoot);
  const file = markerPath(libraryRoot);
  let offered: string[] = [];
  try {
    offered = (JSON.parse(fs.readFileSync(file, 'utf8')) as { positionIds?: string[] }).positionIds ?? [];
  } catch {
    offered = [];
  }
  const current = readSkillAssignments(libraryRoot);
  const assigned: string[] = [];
  for (const position of positions) {
    if (position.status === 'inactive' || offered.includes(position.id)) continue;
    if (!position.templateKey || !(WORK_EXECUTION_TEMPLATE_KEYS as readonly string[]).includes(position.templateKey)) continue;
    offered.push(position.id);
    if (current.some((item) => item.skillId === WORK_EXECUTION_SKILL_ID && item.target === 'position' && item.targetId === position.id)) continue;
    setSkillAssignment({ libraryRoot, assignment: { skillId: WORK_EXECUTION_SKILL_ID, version: installed.version, target: 'position', targetId: position.id } });
    assigned.push(position.id);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ positionIds: offered }, null, 2)}\n`, 'utf8');
  return { assigned };
}
