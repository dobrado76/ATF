import fs from 'node:fs';
import path from 'node:path';
import { validateSkillRecord } from '../validateRecord.js';
import { sha256, writeAtomic } from '../wiki/paths.js';

export type SkillOrigin = {
  kind: 'local' | 'zip' | 'github' | 'git' | 'curator' | 'mcc';
  label?: string;
  repository?: string;
  sourcePath?: string;
  revision?: string;
  installedAt?: string;
};

export type SkillRecord = {
  id: string;
  title?: string;
  description?: string;
  tags?: string[];
  currentVersion?: string;
  status: 'active' | 'retired';
  /** When false, resolve skips the skill even if assigned. Default true. */
  enabled?: boolean;
  contentHash?: string;
  proposalId?: string;
  /** Paths inside the version directory. Listing a script does not authorize running it. */
  scriptPaths?: string[];
  origin?: SkillOrigin;
  updatedAt?: string;
};

export type SkillAssignment = {
  skillId: string;
  version: string;
  target: 'employee' | 'position' | 'org_unit';
  targetId: string;
};

export type SkillExclusion = {
  skillId: string;
  target: 'employee';
  targetId: string;
};

export type ResolvedSkill = {
  skillId: string;
  version: string;
  text: string;
  directory: string;
};

export function skillRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'skills');
}

/**
 * Drop standard Agent Skills packages here (a folder containing SKILL.md).
 * Import moves them into the versioned Skills Bank under skillRoot().
 */
export function skillInboxRoot(libraryRoot: string): string {
  return path.join(libraryRoot, 'workforce', 'skills-inbox');
}

function recordPath(libraryRoot: string, skillId: string): string {
  return path.join(skillRoot(libraryRoot), skillId, 'record.json');
}

export function readSkillRecord(libraryRoot: string, skillId: string): SkillRecord | undefined {
  const file = recordPath(libraryRoot, skillId);
  if (!fs.existsSync(file)) return undefined;
  return JSON.parse(fs.readFileSync(file, 'utf8')) as SkillRecord;
}

export function createSkillVersion(input: {
  libraryRoot: string;
  skillId: string;
  version: string;
  markdown: string;
  proposalId?: string;
  activate?: boolean;
  files?: Readonly<Record<string, string>>;
  title?: string;
  description?: string;
  tags?: string[];
  origin?: SkillOrigin;
  enabled?: boolean;
}): SkillRecord {
  const directory = path.join(skillRoot(input.libraryRoot), input.skillId, input.version);
  writeAtomic(path.join(directory, 'SKILL.md'), Buffer.from(input.markdown, 'utf8'));
  for (const [relative, contents] of Object.entries(input.files ?? {})) {
    const normalised = relative.replaceAll('\\', '/');
    if (!normalised || normalised.startsWith('/') || normalised.split('/').some((part) => part === '..' || part === '')) {
      throw new Error('A skill file must stay inside its version directory.');
    }
    writeAtomic(path.join(directory, normalised), Buffer.from(contents, 'utf8'));
  }
  const current = readSkillRecord(input.libraryRoot, input.skillId);
  const currentVersion = input.activate === false ? current?.currentVersion : input.version;
  const record: SkillRecord = {
    id: input.skillId,
    status: 'active',
    contentHash: sha256(input.markdown),
    updatedAt: new Date().toISOString(),
    enabled: input.enabled ?? current?.enabled ?? true,
    ...(currentVersion ? { currentVersion } : {}),
    ...(input.proposalId ? { proposalId: input.proposalId } : {}),
    ...(input.title || current?.title ? { title: input.title ?? current?.title } : {}),
    ...(input.description || current?.description ? { description: input.description ?? current?.description } : {}),
    ...((input.tags ?? current?.tags)?.length ? { tags: input.tags ?? current?.tags } : {}),
    ...(input.origin || current?.origin ? { origin: input.origin ?? current?.origin } : {}),
  };
  const scriptsDir = path.join(directory, 'scripts');
  if (fs.existsSync(scriptsDir)) {
    record.scriptPaths = fs.readdirSync(scriptsDir).map((name) => `scripts/${name}`);
  }
  const validated = validateSkillRecord(record);
  if (!validated.ok) throw new Error(validated.findings[0]?.message ?? 'Skill record is invalid.');
  writeAtomic(recordPath(input.libraryRoot, input.skillId), Buffer.from(`${JSON.stringify(record, null, 2)}\n`, 'utf8'));
  return record;
}

export function retireSkill(libraryRoot: string, skillId: string): SkillRecord {
  const current = readSkillRecord(libraryRoot, skillId) ?? { id: skillId, status: 'retired' as const };
  const next = { ...current, status: 'retired' as const };
  writeAtomic(recordPath(libraryRoot, skillId), Buffer.from(`${JSON.stringify(next, null, 2)}\n`, 'utf8'));
  return next;
}

export function resolveSkills(input: {
  libraryRoot: string;
  assignments: readonly SkillAssignment[];
  employeeId: string;
  positionId?: string;
  unitId?: string;
}): ResolvedSkill[] {
  const matches = input.assignments.filter((assignment) => {
    if (assignment.target === 'employee') return assignment.targetId === input.employeeId;
    if (assignment.target === 'position') return assignment.targetId === input.positionId;
    return assignment.targetId === input.unitId;
  });
  const resolved: ResolvedSkill[] = [];
  for (const assignment of matches) {
    const record = readSkillRecord(input.libraryRoot, assignment.skillId);
    if (record?.status === 'retired' || record?.enabled === false) continue;
    const file = path.join(skillRoot(input.libraryRoot), assignment.skillId, assignment.version, 'SKILL.md');
    if (!fs.existsSync(file)) continue;
    resolved.push({
      skillId: assignment.skillId,
      version: assignment.version,
      text: fs.readFileSync(file, 'utf8'),
      directory: path.dirname(file),
    });
  }
  return resolved;
}

export function exposeSkill(input: {
  providerId: string;
  skill: ResolvedSkill;
  workspaceRoot: string;
}): { exposure: 'native_link' | 'context'; path?: string; note: string } {
  const native = input.providerId === 'copilot' || input.providerId === 'claude_code' || input.providerId === 'codex';
  if (!native) {
    return { exposure: 'context', note: 'The skill text is included in the assignment context. No native skill directory was loaded.' };
  }
  const folder = input.providerId === 'claude_code'
    ? '.claude/skills'
    : input.providerId === 'codex'
      ? '.codex/skills'
      : '.github/skills';
  const link = path.join(input.workspaceRoot, folder, input.skill.skillId);
  fs.mkdirSync(path.dirname(link), { recursive: true });
  if (!fs.existsSync(link)) {
    try {
      const type = process.platform === 'win32' ? 'junction' : 'dir';
      fs.symlinkSync(input.skill.directory, link, type);
    } catch (error) {
      return {
        exposure: 'context',
        note: `Native discovery could not link the skill directory (${error instanceof Error ? error.message : 'symlink failed'}). The skill text is still included in context.`,
      };
    }
  }
  return { exposure: 'native_link', path: link, note: 'A disposable link points at the canonical skill directory. The skill was not copied.' };
}

/** The event payload dispatch records. It does not invent provider telemetry. */
export function skillExposureRecord(input: {
  skillId: string;
  version: string;
  providerId: string;
  exposure: 'native_link' | 'context';
  note: string;
}): { title: string; description: string; detail: { skillId: string; version: string; providerId: string; exposure: 'native_link' | 'context' } } {
  return {
    title: `Skill ${input.skillId}@${input.version}`,
    description: `${input.exposure} via ${input.providerId}. ${input.note}`,
    detail: {
      skillId: input.skillId,
      version: input.version,
      providerId: input.providerId,
      exposure: input.exposure,
    },
  };
}

function assignmentsPath(libraryRoot: string): string {
  return path.join(skillRoot(libraryRoot), 'assignments.json');
}

export function readSkillAssignments(libraryRoot: string): SkillAssignment[] {
  const file = assignmentsPath(libraryRoot);
  if (!fs.existsSync(file)) return [];
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { assignments?: SkillAssignment[] };
  return Array.isArray(parsed.assignments) ? parsed.assignments : [];
}

export function readSkillExclusions(libraryRoot: string): SkillExclusion[] {
  const file = assignmentsPath(libraryRoot);
  if (!fs.existsSync(file)) return [];
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { exclusions?: SkillExclusion[] };
  return Array.isArray(parsed.exclusions) ? parsed.exclusions : [];
}

export function writeSkillAssignmentsFile(
  libraryRoot: string,
  assignments: readonly SkillAssignment[],
  exclusions: readonly SkillExclusion[] = readSkillExclusions(libraryRoot),
): void {
  fs.mkdirSync(skillRoot(libraryRoot), { recursive: true });
  writeAtomic(
    assignmentsPath(libraryRoot),
    Buffer.from(`${JSON.stringify({ assignments, ...(exclusions.length ? { exclusions } : {}) }, null, 2)}\n`, 'utf8'),
  );
}

/**
 * Write skill files for an already approved proposal.
 * This never reads or changes an employee's standing authority.
 */
export function materializeSkillOperations(
  libraryRoot: string,
  operations: ReadonlyArray<{
    op: string;
    skillId?: string;
    version?: string;
    skillMarkdown?: string;
    target?: SkillAssignment['target'];
    targetId?: string;
    proposalId?: string;
  }>,
): void {
  let assignments = readSkillAssignments(libraryRoot);
  for (const operation of operations) {
    if ((operation.op === 'create_skill' || operation.op === 'revise_skill') && operation.skillId && operation.skillMarkdown) {
      const record = createSkillVersion({
        libraryRoot,
        skillId: operation.skillId,
        version: operation.version ?? '1',
        markdown: operation.skillMarkdown,
        proposalId: operation.proposalId,
        activate: true,
      });
      if (!record.currentVersion) continue;
    } else if (operation.op === 'retire_skill' && operation.skillId) {
      retireSkill(libraryRoot, operation.skillId);
    } else if (operation.op === 'assign_skill' && operation.skillId && operation.target && operation.targetId) {
      const record = readSkillRecord(libraryRoot, operation.skillId);
      const version = operation.version ?? record?.currentVersion;
      if (!version) continue;
      const exists = assignments.some((item) => item.skillId === operation.skillId && item.version === version && item.target === operation.target && item.targetId === operation.targetId);
      if (!exists) assignments.push({ skillId: operation.skillId, version, target: operation.target, targetId: operation.targetId });
    } else if (operation.op === 'unassign_skill' && operation.skillId && operation.targetId) {
      assignments = assignments.filter((item) => !(item.skillId === operation.skillId && item.targetId === operation.targetId && (!operation.target || item.target === operation.target)));
    }
  }
  writeSkillAssignmentsFile(libraryRoot, assignments, readSkillExclusions(libraryRoot));
}
