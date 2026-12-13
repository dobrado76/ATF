import crypto from 'node:crypto';
import type { SkillRecord } from './skills.js';
import { skillWikiRelativePath } from './skillSlashShared.js';

function sha256(bytes: Buffer | string): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

export const SKILL_WIKI_MANAGED_BY = 'mmg-skill-bank';

export { skillWikiRelativePath };

export function skillWikiStableId(skillId: string): string {
  return `skill.${skillId.trim()}`;
}

function originLine(record: SkillRecord): string {
  const origin = record.origin;
  if (!origin) return 'Unknown (no origin recorded).';
  const bits: string[] = [origin.kind];
  if (origin.label) bits.push(origin.label);
  if (origin.repository) bits.push(origin.repository);
  if (origin.sourcePath) bits.push(origin.sourcePath);
  if (origin.revision) bits.push(`rev ${origin.revision}`);
  return bits.join(' · ');
}

/** Body only (no frontmatter) — hashed to detect human edits of managed pages. */
export function renderSkillWikiBody(record: SkillRecord): string {
  const title = record.title?.trim() || record.id;
  const description = record.description?.trim() || 'No description recorded for this skill.';
  const version = record.currentVersion?.trim() || '1';
  return [
    `# ${title}`,
    '',
    '## What it does',
    '',
    description,
    '',
    '## Source',
    '',
    originLine(record),
    '',
    '## Version',
    '',
    `Current Skills Bank version: **${version}**.`,
    '',
    '## How to assign',
    '',
    'Open **Organization → Skills (bank)** (or Workforce employee detail → Skills). Assign by reference to a position, org unit, or employee. Installing a skill does **not** assign it.',
    '',
    '## How to invoke with `/`',
    '',
    `In Workforce chat (Desktop or Phone) or Jarvis, type \`/\` and choose **${record.id}**, or type \`/${record.id}\` then your instruction. The skill text is injected into that turn using the normal Skills Bank load path. Employees still need an assignment before the skill runs for them.`,
    '',
    'Executable package text lives under `workforce/skills/` — this wiki page is documentation only.',
    '',
  ].join('\n');
}

export function renderSkillWikiMarkdown(record: SkillRecord): string {
  const body = renderSkillWikiBody(record);
  const title = (record.title?.trim() || record.id).replace(/[\r\n:]/g, ' ').trim();
  const version = (record.currentVersion?.trim() || '1').replace(/[\r\n:]/g, ' ').trim();
  const frontmatter = [
    '---',
    `id: ${skillWikiStableId(record.id)}`,
    `title: ${title}`,
    'type: skill',
    `skillId: ${record.id}`,
    'status: approved',
    'scope: organization',
    `version: ${version}`,
    `managedBy: ${SKILL_WIKI_MANAGED_BY}`,
    `managedContentHash: ${sha256(body)}`,
    '---',
    '',
  ].join('\n');
  return `${frontmatter}${body}`;
}
