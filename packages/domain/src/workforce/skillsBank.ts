import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  createSkillVersion,
  readSkillAssignments,
  readSkillExclusions,
  readSkillRecord,
  skillInboxRoot,
  skillRoot,
  writeSkillAssignmentsFile,
  type ResolvedSkill,
  type SkillAssignment,
  type SkillExclusion,
  type SkillOrigin,
  type SkillRecord,
} from './skills.js';
import { safeUpsertSkillWikiAfterInstall } from './skillWikiHook.js';

const MAX_IMPORT_FILES = 400;
const MAX_IMPORT_BYTES = 25 * 1024 * 1024;

export type ParsedSkillMarkdown = {
  name: string;
  description: string;
  body: string;
  frontmatter: Record<string, string>;
};

export type SkillPackageCandidate = {
  relativeDir: string;
  absoluteDir: string;
  name: string;
  description: string;
  markdown: string;
  files: Record<string, string>;
  scriptPaths: string[];
  warnings: string[];
};

export type SkillBankEntry = SkillRecord & {
  versions: string[];
  assignmentCount: number;
  hasScripts: boolean;
};

export function parseSkillMarkdown(markdown: string): { ok: true; parsed: ParsedSkillMarkdown } | { ok: false; message: string } {
  const trimmed = markdown.replace(/^\uFEFF/, '');
  if (!trimmed.startsWith('---')) {
    return { ok: false, message: 'SKILL.md must start with YAML frontmatter (---).' };
  }
  const end = trimmed.indexOf('\n---', 3);
  if (end < 0) return { ok: false, message: 'SKILL.md frontmatter is not closed.' };
  const raw = trimmed.slice(3, end).trim();
  const body = trimmed.slice(end + 4).replace(/^\r?\n/, '');
  const frontmatter: Record<string, string> = {};
  let pendingKey = '';
  for (const line of raw.split(/\r?\n/)) {
    if (pendingKey && (/^\s+/.test(line) || line.trim() === '')) {
      frontmatter[pendingKey] = `${frontmatter[pendingKey]} ${line.trim()}`.trim();
      continue;
    }
    pendingKey = '';
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1]!;
    const value = match[2] ?? '';
    frontmatter[key] = value.trim();
    if (!value.trim()) pendingKey = key;
  }
  const name = (frontmatter.name ?? '').trim();
  const description = (frontmatter.description ?? '').trim();
  if (!name) return { ok: false, message: 'SKILL.md frontmatter needs a name.' };
  if (!description) return { ok: false, message: 'SKILL.md frontmatter needs a description.' };
  return { ok: true, parsed: { name, description, body, frontmatter } };
}

function slugifySkillId(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'skill';
}

function readTextFiles(root: string, base = ''): { files: Record<string, string>; bytes: number; count: number; scriptPaths: string[] } {
  const files: Record<string, string> = {};
  const scriptPaths: string[] = [];
  let bytes = 0;
  let count = 0;
  const walk = (dir: string, rel: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.' || entry.name === '..') continue;
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      const absolute = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(absolute, nextRel);
        continue;
      }
      if (!entry.isFile()) continue;
      count += 1;
      if (count > MAX_IMPORT_FILES) throw new Error(`Package exceeds ${MAX_IMPORT_FILES} files.`);
      const data = fs.readFileSync(absolute);
      bytes += data.length;
      if (bytes > MAX_IMPORT_BYTES) throw new Error(`Package exceeds ${MAX_IMPORT_BYTES} bytes.`);
      if (nextRel === 'SKILL.md') continue;
      files[nextRel.replaceAll('\\', '/')] = data.toString('utf8');
      if (nextRel.replaceAll('\\', '/').startsWith('scripts/')) {
        scriptPaths.push(nextRel.replaceAll('\\', '/'));
      }
    }
  };
  walk(root, base);
  return { files, bytes, count, scriptPaths };
}

export function discoverSkillPackages(root: string): { ok: true; candidates: SkillPackageCandidate[] } | { ok: false; message: string } {
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    return { ok: false, message: 'That path is not a folder.' };
  }
  const candidates: SkillPackageCandidate[] = [];
  const consider = (dir: string, relativeDir: string): string | undefined => {
    const skillFile = path.join(dir, 'SKILL.md');
    if (!fs.existsSync(skillFile)) return undefined;
    const markdown = fs.readFileSync(skillFile, 'utf8');
    const parsed = parseSkillMarkdown(markdown);
    if (!parsed.ok) {
      candidates.push({
        relativeDir,
        absoluteDir: dir,
        name: path.basename(dir),
        description: '',
        markdown,
        files: {},
        scriptPaths: [],
        warnings: [parsed.message],
      });
      return undefined;
    }
    try {
      const packed = readTextFiles(dir);
      const warnings: string[] = [];
      if (packed.scriptPaths.length) {
        warnings.push(`${packed.scriptPaths.length} script file(s) will be stored but not executed on install.`);
      }
      candidates.push({
        relativeDir,
        absoluteDir: dir,
        name: parsed.parsed.name,
        description: parsed.parsed.description,
        markdown,
        files: packed.files,
        scriptPaths: packed.scriptPaths,
        warnings,
      });
      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : 'Package read failed.';
    }
  };

  const directError = consider(root, '.');
  if (directError) return { ok: false, message: directError };

  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name === 'node_modules') continue;
    const nested = path.join(root, entry.name);
    // Claude / agents style skills/<name>
    if (entry.name === '.claude' || entry.name === '.agents' || entry.name === 'skills') {
      const skillsDir = entry.name === 'skills' ? nested : path.join(nested, 'skills');
      if (fs.existsSync(skillsDir) && fs.statSync(skillsDir).isDirectory()) {
        for (const skill of fs.readdirSync(skillsDir, { withFileTypes: true })) {
          if (!skill.isDirectory()) continue;
          const relative = entry.name === 'skills'
            ? path.join('skills', skill.name)
            : path.join(entry.name, 'skills', skill.name);
          const nestedError = consider(path.join(skillsDir, skill.name), relative);
          if (nestedError) return { ok: false, message: nestedError };
        }
      }
      continue;
    }
    if (entry.name.startsWith('.')) continue;
    const nestedError = consider(nested, entry.name);
    if (nestedError) return { ok: false, message: nestedError };
  }

  if (!candidates.length) return { ok: false, message: 'No SKILL.md packages were found in that folder.' };
  return { ok: true, candidates };
}

export function listSkills(libraryRoot: string): SkillBankEntry[] {
  const root = skillRoot(libraryRoot);
  if (!fs.existsSync(root)) return [];
  const assignments = readSkillAssignments(libraryRoot);
  const entries: SkillBankEntry[] = [];
  for (const name of fs.readdirSync(root, { withFileTypes: true })) {
    if (!name.isDirectory()) continue;
    const record = readSkillRecord(libraryRoot, name.name);
    if (!record) continue;
    const skillDir = path.join(root, name.name);
    const versions = fs.readdirSync(skillDir, { withFileTypes: true })
      .filter((item) => item.isDirectory())
      .map((item) => item.name)
      .sort();
    entries.push({
      ...record,
      versions,
      assignmentCount: assignments.filter((item) => item.skillId === record.id).length,
      hasScripts: Boolean(record.scriptPaths?.length),
    });
  }
  return entries.sort((a, b) => (a.title ?? a.id).localeCompare(b.title ?? b.id, undefined, { sensitivity: 'base' }));
}

export function installSkillCandidate(input: {
  libraryRoot: string;
  candidate: SkillPackageCandidate;
  skillId?: string;
  origin: SkillOrigin;
  replace?: boolean;
}): { ok: true; record: SkillRecord } | { ok: false; message: string } {
  const parsed = parseSkillMarkdown(input.candidate.markdown);
  if (!parsed.ok) return parsed;
  const skillId = (input.skillId ?? slugifySkillId(parsed.parsed.name)).trim();
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(skillId)) {
    return { ok: false, message: 'Skill id must be alphanumeric with hyphens or underscores.' };
  }
  const existing = readSkillRecord(input.libraryRoot, skillId);
  if (existing && !input.replace) {
    return { ok: false, message: `Skill “${skillId}” already exists. Choose replace or a different id.` };
  }
  const version = existing?.currentVersion && input.replace
    ? String((Number.parseInt(existing.currentVersion, 10) || 0) + 1)
    : '1';
  const record = createSkillVersion({
    libraryRoot: input.libraryRoot,
    skillId,
    version,
    markdown: input.candidate.markdown,
    activate: true,
    files: input.candidate.files,
    title: parsed.parsed.name,
    description: parsed.parsed.description,
    origin: {
      ...input.origin,
      installedAt: input.origin.installedAt ?? new Date().toISOString(),
    },
    tags: [],
  });
  safeUpsertSkillWikiAfterInstall(input.libraryRoot, record);
  return { ok: true, record };
}

/** Ensure the bank and drag-drop inbox folders exist. */
export function ensureSkillFolders(libraryRoot: string): { bank: string; inbox: string } {
  const bank = skillRoot(libraryRoot);
  const inbox = skillInboxRoot(libraryRoot);
  fs.mkdirSync(bank, { recursive: true });
  fs.mkdirSync(inbox, { recursive: true });
  const readme = path.join(inbox, 'README.txt');
  if (!fs.existsSync(readme)) {
    fs.writeFileSync(
      readme,
      [
        'Drop Agent Skills packages into this folder.',
        '',
        'Each skill should be a subfolder that contains SKILL.md, for example:',
        '  skills-inbox/my-skill/SKILL.md',
        '  skills-inbox/my-skill/scripts/...',
        '',
        'Then use Skills → Installed → “Import from inbox” in MCC.',
        'Packages are copied into workforce/skills/<id>/<version>/ (the canonical bank).',
        'Do not edit this README as the skill itself.',
        '',
      ].join('\n'),
      'utf8',
    );
  }
  return { bank, inbox };
}

/** Import every valid package currently sitting in workforce/skills-inbox/. */
export function importSkillInbox(input: {
  libraryRoot: string;
  replace?: boolean;
}): { ok: true; installed: SkillRecord[]; candidates: SkillPackageCandidate[] } | { ok: false; message: string } {
  const { inbox } = ensureSkillFolders(input.libraryRoot);
  return importSkillFolder({
    libraryRoot: input.libraryRoot,
    folder: inbox,
    replace: input.replace,
    origin: { kind: 'local', label: 'skills-inbox' },
  });
}

export function importSkillFolder(input: {
  libraryRoot: string;
  folder: string;
  selectedRelativeDirs?: string[];
  replace?: boolean;
  origin?: SkillOrigin;
}): { ok: true; installed: SkillRecord[]; candidates: SkillPackageCandidate[] } | { ok: false; message: string } {
  const discovered = discoverSkillPackages(input.folder);
  if (!discovered.ok) return discovered;
  const selected = input.selectedRelativeDirs?.length
    ? discovered.candidates.filter((item) => input.selectedRelativeDirs!.includes(item.relativeDir))
    : discovered.candidates.filter((item) => !item.warnings.some((warning) => warning.includes('frontmatter')));
  if (!selected.length) return { ok: false, message: 'No valid skills were selected to install.' };
  const installed: SkillRecord[] = [];
  for (const candidate of selected) {
    if (candidate.warnings.some((warning) => /frontmatter|must start|not closed|needs a/i.test(warning))) {
      return { ok: false, message: `Cannot install “${candidate.relativeDir}”: ${candidate.warnings[0]}` };
    }
    const result = installSkillCandidate({
      libraryRoot: input.libraryRoot,
      candidate,
      replace: input.replace,
      origin: input.origin ?? { kind: 'local', label: input.folder },
    });
    if (!result.ok) return result;
    installed.push(result.record);
  }
  return { ok: true, installed, candidates: discovered.candidates };
}

export function importSkillZip(input: {
  libraryRoot: string;
  zipPath: string;
  selectedRelativeDirs?: string[];
  replace?: boolean;
}): { ok: true; installed: SkillRecord[]; candidates: SkillPackageCandidate[] } | { ok: false; message: string } {
  if (!fs.existsSync(input.zipPath)) return { ok: false, message: 'ZIP file not found.' };
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-skill-zip-'));
  try {
    execFileSync('tar', ['-xf', input.zipPath, '-C', staging], { stdio: ['ignore', 'ignore', 'pipe'] });
    // Reject escape via absolute / parent links after extract.
    for (const file of walkFiles(staging)) {
      const resolved = path.resolve(file);
      if (!resolved.startsWith(path.resolve(staging) + path.sep) && resolved !== path.resolve(staging)) {
        return { ok: false, message: 'ZIP contains a path that escapes the staging folder.' };
      }
    }
    return importSkillFolder({
      libraryRoot: input.libraryRoot,
      folder: staging,
      selectedRelativeDirs: input.selectedRelativeDirs,
      replace: input.replace,
      origin: { kind: 'zip', label: path.basename(input.zipPath) },
    });
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'ZIP extract failed.' };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

function walkFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const absolute = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(absolute);
      else out.push(absolute);
    }
  };
  walk(root);
  return out;
}

export type GithubSkillSource = {
  owner: string;
  repo: string;
  ref: string;
  subpath: string;
  label: string;
};

/** Parse github.com repo / tree / blob URLs into owner, repo, ref, and optional skill subpath. */
export function parseGithubSkillUrl(raw: string): { ok: true; source: GithubSkillSource } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, message: 'Paste a GitHub repository or skill folder URL.' };
  let url: URL;
  try {
    url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
  } catch {
    return { ok: false, message: 'That is not a valid URL.' };
  }
  if (!/^(www\.)?github\.com$/i.test(url.hostname)) {
    return { ok: false, message: 'Only github.com URLs are supported for this import path.' };
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) return { ok: false, message: 'URL must include owner and repository.' };
  const owner = parts[0]!;
  const repo = parts[1]!.replace(/\.git$/i, '');
  let ref = 'HEAD';
  let subpath = '';
  if (parts[2] === 'tree' || parts[2] === 'blob') {
    if (!parts[3]) return { ok: false, message: 'Tree/blob URL is missing a branch, tag, or commit.' };
    ref = parts[3]!;
    subpath = parts.slice(4).join('/');
    if (parts[2] === 'blob' && subpath.toLowerCase().endsWith('skill.md')) {
      subpath = subpath.split('/').slice(0, -1).join('/');
    }
  } else if (parts[2] === 'commit' && parts[3]) {
    ref = parts[3]!;
  }
  return {
    ok: true,
    source: {
      owner,
      repo,
      ref,
      subpath: subpath.replaceAll('\\', '/'),
      label: `github.com/${owner}/${repo}${subpath ? `/${subpath}` : ''}@${ref}`,
    },
  };
}

export async function downloadGithubSkillArchive(source: GithubSkillSource): Promise<
  { ok: true; stagingRoot: string; resolvedRef: string } | { ok: false; message: string }
> {
  const ref = source.ref === 'HEAD' ? 'HEAD' : source.ref;
  const archiveUrl = `https://codeload.github.com/${encodeURIComponent(source.owner)}/${encodeURIComponent(source.repo)}/zip/${encodeURIComponent(ref)}`;
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-skill-gh-'));
  const zipPath = path.join(staging, 'archive.zip');
  try {
    const response = await fetch(archiveUrl, {
      headers: { 'User-Agent': 'MMG-Control-Centre-skills-import', Accept: 'application/zip' },
      redirect: 'follow',
    });
    if (!response.ok) {
      fs.rmSync(staging, { recursive: true, force: true });
      return { ok: false, message: `GitHub archive download failed (${response.status}). Check the URL and that the repository is public.` };
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_IMPORT_BYTES * 4) {
      fs.rmSync(staging, { recursive: true, force: true });
      return { ok: false, message: 'GitHub archive is too large to stage.' };
    }
    fs.writeFileSync(zipPath, buffer);
    const extractRoot = path.join(staging, 'extract');
    fs.mkdirSync(extractRoot, { recursive: true });
    execFileSync('tar', ['-xf', zipPath, '-C', extractRoot], { stdio: ['ignore', 'ignore', 'pipe'] });
    for (const file of walkFiles(extractRoot)) {
      const resolved = path.resolve(file);
      if (!resolved.startsWith(path.resolve(extractRoot) + path.sep) && resolved !== path.resolve(extractRoot)) {
        fs.rmSync(staging, { recursive: true, force: true });
        return { ok: false, message: 'Archive contains a path that escapes the staging folder.' };
      }
    }
    const top = fs.readdirSync(extractRoot, { withFileTypes: true }).filter((item) => item.isDirectory());
    const repoRoot = top.length === 1 ? path.join(extractRoot, top[0]!.name) : extractRoot;
    const target = source.subpath ? path.join(repoRoot, ...source.subpath.split('/').filter(Boolean)) : repoRoot;
    if (!fs.existsSync(target)) {
      fs.rmSync(staging, { recursive: true, force: true });
      return { ok: false, message: `Path “${source.subpath}” was not found in the archive.` };
    }
    return { ok: true, stagingRoot: target, resolvedRef: ref };
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    return { ok: false, message: error instanceof Error ? error.message : 'GitHub download failed.' };
  }
}

function githubStagingCleanupRoot(stagingTarget: string): string {
  let cleanupRoot = path.resolve(stagingTarget);
  for (let i = 0; i < 6; i += 1) {
    if (path.basename(cleanupRoot).startsWith('mmg-skill-gh-')) return cleanupRoot;
    cleanupRoot = path.dirname(cleanupRoot);
  }
  return path.resolve(stagingTarget);
}

export async function discoverSkillGithubUrl(url: string): Promise<
  { ok: true; candidates: SkillPackageCandidate[]; source: GithubSkillSource; stagingRoot: string; cleanupRoot: string } | { ok: false; message: string }
> {
  const parsed = parseGithubSkillUrl(url);
  if (!parsed.ok) return parsed;
  const downloaded = await downloadGithubSkillArchive(parsed.source);
  if (!downloaded.ok) return downloaded;
  const discovered = discoverSkillPackages(downloaded.stagingRoot);
  if (!discovered.ok) {
    fs.rmSync(githubStagingCleanupRoot(downloaded.stagingRoot), { recursive: true, force: true });
    return discovered;
  }
  return {
    ok: true,
    candidates: discovered.candidates,
    source: parsed.source,
    stagingRoot: downloaded.stagingRoot,
    cleanupRoot: githubStagingCleanupRoot(downloaded.stagingRoot),
  };
}

export async function importSkillGithubUrl(input: {
  libraryRoot: string;
  url: string;
  selectedRelativeDirs?: string[];
  replace?: boolean;
  /** When set, reuse a previously downloaded staging folder from discoverSkillGithubUrl. */
  stagingRoot?: string;
}): Promise<{ ok: true; installed: SkillRecord[]; candidates: SkillPackageCandidate[]; source: GithubSkillSource } | { ok: false; message: string }> {
  const parsed = parseGithubSkillUrl(input.url);
  if (!parsed.ok) return parsed;
  let stagingRoot = input.stagingRoot;
  let cleanupRoot: string | undefined;
  if (!stagingRoot) {
    const downloaded = await downloadGithubSkillArchive(parsed.source);
    if (!downloaded.ok) return downloaded;
    stagingRoot = downloaded.stagingRoot;
    cleanupRoot = githubStagingCleanupRoot(stagingRoot);
  } else {
    cleanupRoot = githubStagingCleanupRoot(stagingRoot);
  }
  try {
    const result = importSkillFolder({
      libraryRoot: input.libraryRoot,
      folder: stagingRoot,
      selectedRelativeDirs: input.selectedRelativeDirs,
      replace: input.replace,
      origin: {
        kind: 'github',
        label: parsed.source.label,
        repository: `${parsed.source.owner}/${parsed.source.repo}`,
        sourcePath: parsed.source.subpath || undefined,
        revision: parsed.source.ref,
        installedAt: new Date().toISOString(),
      },
    });
    if (!result.ok) return result;
    return { ok: true, installed: result.installed, candidates: result.candidates, source: parsed.source };
  } finally {
    if (cleanupRoot) fs.rmSync(cleanupRoot, { recursive: true, force: true });
  }
}

export function loadEffectiveSkills(input: {
  libraryRoot: string;
  employeeId: string;
  positionId?: string;
  unitId?: string;
}): ResolvedSkill[] {
  const effective = resolveEffectiveSkills(input);
  const resolved: ResolvedSkill[] = [];
  for (const assignment of effective) {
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

export function resolveEffectiveSkills(input: {
  libraryRoot: string;
  employeeId: string;
  positionId?: string;
  unitId?: string;
}): Array<SkillAssignment & { source: 'position' | 'employee' | 'org_unit' }> {
  const assignments = readSkillAssignments(input.libraryRoot);
  const exclusions = new Set(
    readSkillExclusions(input.libraryRoot)
      .filter((item) => item.target === 'employee' && item.targetId === input.employeeId)
      .map((item) => item.skillId),
  );
  const ordered: Array<SkillAssignment & { source: 'position' | 'employee' | 'org_unit' }> = [];
  const push = (assignment: SkillAssignment, source: 'position' | 'employee' | 'org_unit') => {
    if (exclusions.has(assignment.skillId)) return;
    const record = readSkillRecord(input.libraryRoot, assignment.skillId);
    if (!record || record.status === 'retired' || record.enabled === false) return;
    const existing = ordered.findIndex((item) => item.skillId === assignment.skillId);
    if (existing >= 0) {
      if (source === 'employee') ordered[existing] = { ...assignment, source };
      return;
    }
    ordered.push({ ...assignment, source });
  };
  for (const assignment of assignments) {
    if (assignment.target === 'position' && assignment.targetId === input.positionId) push(assignment, 'position');
  }
  for (const assignment of assignments) {
    if (assignment.target === 'org_unit' && assignment.targetId === input.unitId) push(assignment, 'org_unit');
  }
  for (const assignment of assignments) {
    if (assignment.target === 'employee' && assignment.targetId === input.employeeId) push(assignment, 'employee');
  }
  return ordered;
}

export function setSkillAssignment(input: {
  libraryRoot: string;
  assignment: SkillAssignment;
}): void {
  const assignments = readSkillAssignments(input.libraryRoot);
  const exclusions = readSkillExclusions(input.libraryRoot);
  const next = assignments.filter((item) => !(
    item.skillId === input.assignment.skillId
    && item.target === input.assignment.target
    && item.targetId === input.assignment.targetId
  ));
  next.push(input.assignment);
  writeSkillAssignmentsFile(input.libraryRoot, next, exclusions);
}

export function removeSkillAssignment(input: {
  libraryRoot: string;
  skillId: string;
  target: SkillAssignment['target'];
  targetId: string;
}): void {
  const assignments = readSkillAssignments(input.libraryRoot).filter((item) => !(
    item.skillId === input.skillId && item.target === input.target && item.targetId === input.targetId
  ));
  writeSkillAssignmentsFile(input.libraryRoot, assignments, readSkillExclusions(input.libraryRoot));
}

export function setSkillExclusion(input: {
  libraryRoot: string;
  exclusion: SkillExclusion;
  exclude: boolean;
}): void {
  const assignments = readSkillAssignments(input.libraryRoot);
  let exclusions = readSkillExclusions(input.libraryRoot).filter((item) => !(
    item.skillId === input.exclusion.skillId && item.targetId === input.exclusion.targetId
  ));
  if (input.exclude) exclusions = [...exclusions, input.exclusion];
  writeSkillAssignmentsFile(input.libraryRoot, assignments, exclusions);
}

export function saveSkillMarkdown(input: {
  libraryRoot: string;
  skillId: string;
  markdown: string;
  bumpVersion?: boolean;
}): { ok: true; record: SkillRecord } | { ok: false; message: string } {
  const parsed = parseSkillMarkdown(input.markdown);
  if (!parsed.ok) return parsed;
  const current = readSkillRecord(input.libraryRoot, input.skillId);
  if (!current) return { ok: false, message: 'Skill not found.' };
  const version = input.bumpVersion
    ? String((Number(current.currentVersion) || 0) + 1)
    : (current.currentVersion ?? '1');
  const versionDir = path.join(skillRoot(input.libraryRoot), input.skillId, version);
  const files: Record<string, string> = {};
  if (fs.existsSync(versionDir) && !input.bumpVersion) {
    for (const [rel, contents] of Object.entries(readTextFiles(versionDir).files)) {
      files[rel] = contents;
    }
  } else if (current.currentVersion && input.bumpVersion) {
    const prev = path.join(skillRoot(input.libraryRoot), input.skillId, current.currentVersion);
    if (fs.existsSync(prev)) {
      for (const [rel, contents] of Object.entries(readTextFiles(prev).files)) {
        files[rel] = contents;
      }
    }
  }
  const record = createSkillVersion({
    libraryRoot: input.libraryRoot,
    skillId: input.skillId,
    version,
    markdown: input.markdown,
    activate: true,
    files,
    title: parsed.parsed.name,
    description: parsed.parsed.description,
    origin: current.origin,
    tags: current.tags,
  });
  safeUpsertSkillWikiAfterInstall(input.libraryRoot, record);
  return { ok: true, record };
}
