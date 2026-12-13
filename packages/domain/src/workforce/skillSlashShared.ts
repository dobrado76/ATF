export const SKILL_WIKI_PATH_PREFIX = 'skills/';

/** Canonical vault-relative path for a Skills Bank documentation page (pure). */
export function skillWikiRelativePath(skillId: string): string {
  return `${SKILL_WIKI_PATH_PREFIX}${skillId.trim()}.md`;
}

type SkillPickerSource = {
  id: string;
  title?: string;
  description?: string;
  status: string;
  enabled?: boolean;
};

const SLASH_TOKEN = /(?:^|\s)\/([a-z0-9][a-z0-9_-]*)(?=\s|$)/gi;

/** Skill ids referenced as `/skill-id` tokens in a chat message (order preserved, unique). */
export function parseSlashSkillIds(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(SLASH_TOKEN)) {
    const id = (match[1] ?? '').trim();
    if (!id || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    found.push(id);
  }
  return found;
}

/** Active slash fragment at the end of the draft (`/` or `/partial`). */
export function activeSlashSkillQuery(draft: string): { start: number; query: string } | null {
  const match = draft.match(/(?:^|\s)\/([a-z0-9][a-z0-9_-]*)$/i);
  if (!match) {
    if (/(?:^|\s)\/$/.test(draft)) {
      return { start: draft.length - 1, query: '' };
    }
    return null;
  }
  const token = match[0] ?? '';
  const slashAt = draft.length - token.trimStart().length;
  return { start: slashAt, query: match[1] ?? '' };
}

export function replaceActiveSlashSkill(draft: string, skillId: string): string {
  const active = activeSlashSkillQuery(draft);
  if (!active) {
    const prefix = draft && !/\s$/.test(draft) ? `${draft} ` : draft;
    return `${prefix}/${skillId} `;
  }
  return `${draft.slice(0, active.start)}/${skillId} `;
}

export type SkillSlashPickerRow = {
  id: string;
  title: string;
  description?: string;
  assigned: boolean;
  wikiPath: string;
};

export function buildSkillSlashPickerRows(input: {
  skills: readonly SkillPickerSource[];
  assignedSkillIds?: ReadonlySet<string> | readonly string[];
  query?: string;
}): SkillSlashPickerRow[] {
  const assignedIds = input.assignedSkillIds;
  const assigned = assignedIds instanceof Set
    ? assignedIds
    : new Set((Array.isArray(assignedIds) ? assignedIds : []).map((id: string) => id.toLowerCase()));
  const q = (input.query ?? '').trim().toLowerCase();
  return input.skills
    .filter((skill) => skill.status !== 'retired' && skill.enabled !== false)
    .filter((skill) => {
      if (!q) return true;
      const hay = `${skill.id} ${skill.title ?? ''} ${skill.description ?? ''}`.toLowerCase();
      return hay.includes(q);
    })
    .map((skill) => ({
      id: skill.id,
      title: skill.title?.trim() || skill.id,
      description: skill.description,
      assigned: assigned.has(skill.id.toLowerCase()),
      wikiPath: skillWikiRelativePath(skill.id),
    }))
    .sort((a, b) => {
      if (a.assigned !== b.assigned) return a.assigned ? -1 : 1;
      return a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    });
}
