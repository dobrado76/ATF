import fs from 'node:fs';
import path from 'node:path';
import { createHumanPage, createVaultFolder, initVault, listProposals, loadPages, resolveVault, saveHumanPage, saveProposal } from '../wiki/vault.js';
import { newId, sha256 } from '../wiki/paths.js';
import { readSkillRecord, skillRoot, type SkillRecord } from './skills.js';
import {
  renderSkillWikiMarkdown,
  SKILL_WIKI_MANAGED_BY,
  skillWikiRelativePath,
  skillWikiStableId,
} from './skillWikiContent.js';

export {
  renderSkillWikiBody,
  renderSkillWikiMarkdown,
  SKILL_WIKI_MANAGED_BY,
  skillWikiRelativePath,
  skillWikiStableId,
} from './skillWikiContent.js';

function normalizeManagedBody(body: string): string {
  return body.replace(/^\r?\n/, '');
}

function ensureSkillsVaultFolder(vaultRoot: string): void {
  if (!fs.existsSync(vaultRoot)) {
    initVault(vaultRoot);
  }
  const skillsDir = path.join(vaultRoot, 'skills');
  if (!fs.existsSync(skillsDir)) {
    createVaultFolder(vaultRoot, 'skills');
  }
}

function listInstalledSkillRecords(libraryRoot: string): SkillRecord[] {
  const root = skillRoot(libraryRoot);
  if (!fs.existsSync(root)) return [];
  const out: SkillRecord[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const record = readSkillRecord(libraryRoot, entry.name);
    if (record) out.push(record);
  }
  return out;
}

function readManagedMarkers(markdown: string): { managedBy?: string; managedContentHash?: string; body: string } {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { body: markdown };
  const raw = match[1] ?? '';
  const body = match[2] ?? '';
  let managedBy: string | undefined;
  let managedContentHash: string | undefined;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('managedBy:')) managedBy = trimmed.slice('managedBy:'.length).trim();
    if (trimmed.startsWith('managedContentHash:')) managedContentHash = trimmed.slice('managedContentHash:'.length).trim();
  }
  return { managedBy, managedContentHash, body };
}

export type SkillWikiUpsertResult =
  | { ok: true; action: 'created' | 'updated' | 'unchanged' | 'proposed'; relativePath: string; proposalId?: string }
  | { ok: false; message: string };

/**
 * Create or refresh the documentation wiki page for a skill.
 * Managed pages (unchanged body hash) update in place; human edits yield a pending proposal.
 */
export function upsertSkillWikiPage(libraryRoot: string, record: SkillRecord): SkillWikiUpsertResult {
  try {
    if (!libraryRoot.trim()) return { ok: false, message: 'Library root is required.' };
    if (!record?.id?.trim()) return { ok: false, message: 'Skill id is required.' };
    const vaultRoot = resolveVault(libraryRoot);
    ensureSkillsVaultFolder(vaultRoot);
    const relativePath = skillWikiRelativePath(record.id);
    const markdown = renderSkillWikiMarkdown(record);
    const absolute = path.join(vaultRoot, relativePath.replaceAll('/', path.sep));

    if (!fs.existsSync(absolute)) {
      const created = createHumanPage(libraryRoot, vaultRoot, relativePath, markdown);
      if (!created.ok) return created;
      return { ok: true, action: 'created', relativePath };
    }

    const existing = fs.readFileSync(absolute, 'utf8');
    if (existing === markdown) {
      return { ok: true, action: 'unchanged', relativePath };
    }

    const markers = readManagedMarkers(existing);
    const bodyHash = sha256(normalizeManagedBody(markers.body));
    const managedIntact = markers.managedBy === SKILL_WIKI_MANAGED_BY
      && markers.managedContentHash
      && markers.managedContentHash === bodyHash;

    if (managedIntact) {
      const saved = saveHumanPage(libraryRoot, vaultRoot, relativePath, markdown);
      if (!saved.ok) return saved;
      return { ok: true, action: 'updated', relativePath };
    }

    const pendingSame = listProposals(libraryRoot).find((proposal) => (
      proposal.status === 'pending'
      && proposal.pages.some((page) => page.relativePath === relativePath && page.markdown === markdown)
    ));
    if (pendingSame) {
      return { ok: true, action: 'proposed', relativePath, proposalId: pendingSame.id };
    }

    const proposalId = newId('proposal');
    saveProposal(libraryRoot, {
      id: proposalId,
      status: 'pending',
      summary: `Refresh skill wiki page for “${record.title ?? record.id}” (human edits preserved until review).`,
      log: {
        date: new Date().toISOString().slice(0, 10),
        operation: 'update',
        subject: relativePath,
        body: `Skills Bank asked to refresh documentation for skill ${record.id}.`,
      },
      pages: [{
        relativePath,
        baseHash: sha256(existing),
        markdown,
        rationale: 'Skill install/update documentation. Page has human edits or is not bank-managed — review before apply.',
      }],
      createdAt: new Date().toISOString(),
    });
    return { ok: true, action: 'proposed', relativePath, proposalId };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Could not upsert skill wiki page.' };
  }
}

export function upsertSkillWikiPageById(libraryRoot: string, skillId: string): SkillWikiUpsertResult {
  const record = readSkillRecord(libraryRoot, skillId);
  if (!record) return { ok: false, message: `Skill “${skillId}” not found.` };
  return upsertSkillWikiPage(libraryRoot, record);
}

/** Idempotent: ensure every installed skill has a wiki page (or a pending refresh proposal). */
export function backfillSkillWikiPages(libraryRoot: string): {
  ok: true;
  created: number;
  updated: number;
  proposed: number;
  unchanged: number;
  failed: Array<{ skillId: string; message: string }>;
} {
  const skills = listInstalledSkillRecords(libraryRoot).filter((item) => item.status !== 'retired');
  let created = 0;
  let updated = 0;
  let proposed = 0;
  let unchanged = 0;
  const failed: Array<{ skillId: string; message: string }> = [];
  for (const skill of skills) {
    const result = upsertSkillWikiPage(libraryRoot, skill);
    if (!result.ok) {
      failed.push({ skillId: skill.id, message: result.message });
      continue;
    }
    if (result.action === 'created') created += 1;
    else if (result.action === 'updated') updated += 1;
    else if (result.action === 'proposed') proposed += 1;
    else unchanged += 1;
  }
  return { ok: true, created, updated, proposed, unchanged, failed };
}

/** Find an existing skill wiki page path by skillId (frontmatter or canonical path). */
export function findSkillWikiPath(libraryRoot: string, skillId: string): string | undefined {
  const canonical = skillWikiRelativePath(skillId);
  const vaultRoot = resolveVault(libraryRoot);
  if (fs.existsSync(path.join(vaultRoot, canonical.replaceAll('/', path.sep)))) return canonical;
  try {
    const pages = loadPages(vaultRoot);
    const hit = pages.find((page) => page.skillId === skillId || (page.knowledgeType === 'skill' && page.id === skillWikiStableId(skillId)));
    return hit?.relativePath;
  } catch {
    return undefined;
  }
}

/** Best-effort wiki upsert after a skill write — never throws into the install path. */
export function safeUpsertSkillWikiAfterInstall(libraryRoot: string, record: SkillRecord): void {
  try {
    if (!fs.existsSync(skillRoot(libraryRoot))) return;
    upsertSkillWikiPage(libraryRoot, record);
  } catch {
    // Install must succeed even if the vault is missing or locked.
  }
}
