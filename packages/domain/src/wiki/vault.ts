import fs from 'node:fs';
import path from 'node:path';
import { validateKnowledgeConfig, validatePageState } from '../validateRecord.js';
import type { AgentRelevance } from './access.js';
import { joinFrontmatter, splitFrontmatter } from './frontmatter.js';
import { rewriteLinksForRename } from './links.js';
import { AGENTS_MD, appendLog, applyFolderRelevance, compileIndex, normalizeFolderKey, parseAgentRelevance, parsePage, type SourceEntry, type WikiPage } from './pages.js';
import { hashBytes, isCuratorWritable, newId, readBytes, resolveInside, sha256, WIKI_CATEGORIES, writeAtomic } from './paths.js';
import { detachLibraryRoot, toLibraryRelative } from '../portablePath.js';
import { pruneOwnerReadState, retargetOwnerReadState } from './readState.js';
import { applyTransaction, pageStatePath, stageTransaction, type PlannedWrite, type TransactionJournal } from './transaction.js';

export type VaultConfig = {
  version: 1;
  vaultPath: string;
  folderRelevance?: Record<string, AgentRelevance>;
};

export type PageState = {
  version: 1;
  pages: Record<string, { hash: string; transactionId: string }>;
};

export type ProposedPage = {
  relativePath: string;
  baseHash: string;
  markdown: string;
  rationale: string;
};

export type WikiProposal = {
  id: string;
  status: 'pending' | 'rejected' | 'applied' | 'conflict';
  summary: string;
  log: { date: string; operation: string; subject: string; body: string };
  pages: ProposedPage[];
  sourceUpdates?: SourceEntry[];
  snapshots?: Array<{ relativePath: string; baseHash: string; bytesBase64: string }>;
  assignmentId?: string;
  transactionId?: string;
  conflicts?: TransactionJournal['conflicts'];
  createdAt: string;
};

const INITIAL_LOG = '# Knowledge log\n';

export function defaultVaultPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'knowledge-vault');
}

function sanitizeFolderRelevance(raw: unknown): Record<string, AgentRelevance> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, AgentRelevance> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = normalizeFolderKey(key);
    const parsed = parseAgentRelevance(value);
    if (cleanKey && parsed) out[cleanKey] = parsed;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function writeFullConfig(libraryRoot: string, config: VaultConfig): void {
  const payload: VaultConfig = {
    version: 1,
    vaultPath: config.vaultPath,
    ...(config.folderRelevance && Object.keys(config.folderRelevance).length > 0
      ? { folderRelevance: config.folderRelevance }
      : {}),
  };
  const validated = validateKnowledgeConfig(payload);
  if (!validated.ok) throw new Error(validated.findings[0]?.message ?? 'Wiki config is invalid.');
  writeAtomic(
    path.join(libraryRoot, 'knowledge', 'config.json'),
    Buffer.from(`${JSON.stringify(payload, null, 2)}\n`, 'utf8'),
  );
}

export function readConfig(libraryRoot: string): VaultConfig {
  const file = path.join(libraryRoot, 'knowledge', 'config.json');
  if (!fs.existsSync(file)) return { version: 1, vaultPath: 'knowledge-vault' };
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<VaultConfig>;
  if (typeof parsed.vaultPath !== 'string') throw new Error('knowledge/config.json is not a vault configuration.');
  const folderRelevance = sanitizeFolderRelevance(parsed.folderRelevance);
  const config: VaultConfig = {
    version: 1 as const,
    vaultPath: parsed.vaultPath,
    ...(folderRelevance ? { folderRelevance } : {}),
  };
  const validated = validateKnowledgeConfig(config, file);
  if (!validated.ok) throw new Error(validated.findings[0]?.message ?? 'knowledge/config.json is not a vault configuration.');
  return config;
}

export function writeConfig(libraryRoot: string, vaultPath: string): void {
  const absolute = path.isAbsolute(vaultPath) ? path.resolve(vaultPath) : path.resolve(libraryRoot, vaultPath);
  const stored = toLibraryRelative(libraryRoot, absolute) ?? absolute;
  let existingFolderRelevance: Record<string, AgentRelevance> | undefined;
  try {
    existingFolderRelevance = readConfig(libraryRoot).folderRelevance;
  } catch {
    existingFolderRelevance = undefined;
  }
  writeFullConfig(libraryRoot, {
    version: 1,
    vaultPath: stored,
    ...(existingFolderRelevance ? { folderRelevance: existingFolderRelevance } : {}),
  });
}

export function readFolderRelevance(libraryRoot: string): Record<string, AgentRelevance> {
  try {
    return { ...(readConfig(libraryRoot).folderRelevance ?? {}) };
  } catch {
    return {};
  }
}

/**
 * Sets or clears the recursive workforce/agent relevance rule for a vault folder
 * (and all of its subfolders unless overridden deeper).
 */
export function setFolderRelevance(
  libraryRoot: string,
  vaultRoot: string,
  folderPath: string,
  relevance: AgentRelevance | null,
): { ok: true; folderRelevance: Record<string, AgentRelevance> } | { ok: false; message: string } {
  const located = insideVault(vaultRoot, folderPath);
  if (!located.ok) return located;
  if (isProtectedVaultPath(located.relative) || located.relative.endsWith('.md')) {
    return { ok: false, message: 'Choose a wiki folder to set workforce relevance.' };
  }
  const config = readConfig(libraryRoot);
  const next: Record<string, AgentRelevance> = {};
  const targetLower = located.relative.toLowerCase();
  for (const [key, value] of Object.entries(config.folderRelevance ?? {})) {
    if (normalizeFolderKey(key).toLowerCase() === targetLower) continue;
    next[normalizeFolderKey(key)] = value;
  }
  if (relevance !== null) {
    const parsed = parseAgentRelevance(relevance);
    if (!parsed) return { ok: false, message: `Invalid agent relevance: ${String(relevance)}` };
    next[located.relative] = parsed;
  }
  writeFullConfig(libraryRoot, {
    version: 1,
    vaultPath: config.vaultPath,
    ...(Object.keys(next).length > 0 ? { folderRelevance: next } : {}),
  });
  return { ok: true, folderRelevance: next };
}

/**
 * Sets or clears `agentRelevance` in a single wiki page's YAML frontmatter.
 */
export function setPageRelevance(
  libraryRoot: string,
  vaultRoot: string,
  relativePath: string,
  relevance: AgentRelevance | null,
): { ok: true; hash: string } | { ok: false; message: string } {
  const normalised = relativePath.replaceAll('\\', '/');
  if (!isHumanEditable(normalised)) {
    return { ok: false, message: 'Index, log, and the schema are maintained by MCC.' };
  }
  const located = insideVault(vaultRoot, normalised);
  if (!located.ok) return located;
  if (!fs.existsSync(located.absolute) || !fs.statSync(located.absolute).isFile()) {
    return { ok: false, message: 'That page is not in the vault.' };
  }
  const raw = fs.readFileSync(located.absolute, 'utf8');
  const { data, body } = splitFrontmatter(raw);
  const nextData: Record<string, unknown> = { ...data };
  delete nextData.agent_relevance;
  if (relevance === null) {
    delete nextData.agentRelevance;
  } else {
    const parsed = parseAgentRelevance(relevance);
    if (!parsed) return { ok: false, message: `Invalid agent relevance: ${String(relevance)}` };
    nextData.agentRelevance = parsed;
  }
  const nextMarkdown = Object.keys(nextData).length > 0
    ? joinFrontmatter(nextData, body)
    : body;
  return saveHumanPage(libraryRoot, vaultRoot, located.relative, nextMarkdown);
}

export function resolveVault(libraryRoot: string): string {
  const configured = readConfig(libraryRoot).vaultPath;
  return path.isAbsolute(configured) ? configured : path.resolve(libraryRoot, configured);
}

export function initVault(vaultRoot: string): void {
  fs.mkdirSync(vaultRoot, { recursive: true });
  for (const folder of [...WIKI_CATEGORIES, 'assets', 'sources', 'sources/snapshots', 'sources/extracted']) {
    fs.mkdirSync(path.join(vaultRoot, folder), { recursive: true });
  }
  const files: Record<string, string> = {
    'AGENTS.md': AGENTS_MD,
    'index.md': compileIndex([]),
    'log.md': INITIAL_LOG,
    'sources/source-manifest.json': `${JSON.stringify({ version: 1, sources: [] }, null, 2)}\n`,
  };
  for (const [relative, contents] of Object.entries(files)) {
    const absolute = path.join(vaultRoot, relative);
    if (!fs.existsSync(absolute)) writeAtomic(absolute, Buffer.from(contents, 'utf8'));
  }
}

export function readPageState(libraryRoot: string): PageState {
  const absolute = path.join(libraryRoot, pageStatePath());
  if (!fs.existsSync(absolute)) return { version: 1, pages: {} };
  const parsed = JSON.parse(fs.readFileSync(absolute, 'utf8')) as PageState;
  return { version: 1, pages: parsed.pages ?? {} };
}

function isHumanEditable(relativePath: string): boolean {
  const normalised = relativePath.replaceAll('\\', '/').replace(/^\/+/, '');
  if (!normalised.endsWith('.md')) return false;
  const parts = normalised.split('/');
  if (parts.some((part) => part.length === 0 || part === '.' || part === '..' || part.startsWith('.') || part === 'sources')) {
    return false;
  }
  const base = parts[parts.length - 1];
  return base !== 'index.md' && base !== 'log.md' && base !== 'AGENTS.md';
}

function isProtectedVaultPath(relativePath: string): boolean {
  const normalised = relativePath.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '');
  if (!normalised) return true;
  const parts = normalised.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..' || part.startsWith('.') || part === 'sources')) return true;
  const base = parts[parts.length - 1] ?? '';
  return base === 'index.md' || base === 'log.md' || base === 'AGENTS.md';
}

function insideVault(vaultRoot: string, relativePath: string): { ok: true; absolute: string; relative: string } | { ok: false; message: string } {
  const relative = relativePath.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '');
  try {
    return { ok: true, absolute: resolveInside(vaultRoot, relative), relative };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'That path is outside the vault.' };
  }
}

function rememberPages(
  libraryRoot: string,
  updates: Record<string, string>,
  removals: readonly string[] = [],
): { ok: true } | { ok: false; message: string } {
  const state = readPageState(libraryRoot);
  const pages = { ...state.pages };
  for (const relative of removals) delete pages[relative];
  for (const [relative, markdown] of Object.entries(updates)) {
    pages[relative] = {
      hash: sha256(markdown),
      transactionId: state.pages[relative]?.transactionId ?? 'human-edit',
    };
  }
  const nextState: PageState = { version: 1, pages };
  const validation = validatePageState(nextState);
  if (!validation.ok) {
    const message = validation.findings.map((finding) => finding.message).join(' ');
    return { ok: false, message: message || 'Page state is invalid.' };
  }
  writeAtomic(path.join(libraryRoot, pageStatePath()), Buffer.from(`${JSON.stringify(nextState, null, 2)}\n`, 'utf8'));
  return { ok: true };
}

function refreshIndex(vaultRoot: string): void {
  const indexPath = path.join(vaultRoot, 'index.md');
  const compiled = compileIndex(loadPages(vaultRoot));
  const currentIndex = fs.existsSync(indexPath) ? fs.readFileSync(indexPath, 'utf8') : '';
  if (compiled.trim() !== currentIndex.trim()) writeAtomic(indexPath, Buffer.from(compiled, 'utf8'));
}

/** Write many vault pages, then recompile the index once. */
export function writeVaultPages(
  libraryRoot: string,
  vaultRoot: string,
  pages: readonly { relativePath: string; markdown: string }[],
): { ok: true } | { ok: false; message: string } {
  const updates: Record<string, string> = {};
  for (const page of pages) {
    const normalised = page.relativePath.replaceAll('\\', '/');
    if (!isHumanEditable(normalised)) return { ok: false, message: 'That page cannot be written here.' };
    const located = insideVault(vaultRoot, normalised);
    if (!located.ok) return located;
    fs.mkdirSync(path.dirname(located.absolute), { recursive: true });
    writeAtomic(located.absolute, Buffer.from(page.markdown, 'utf8'));
    updates[located.relative] = page.markdown;
  }
  const remembered = rememberPages(libraryRoot, updates);
  if (!remembered.ok) return remembered;
  refreshIndex(vaultRoot);
  return { ok: true };
}

/** Write one vault page from the human editor. Index is recompiled; the log is left untouched. */
export function saveHumanPage(
  libraryRoot: string,
  vaultRoot: string,
  relativePath: string,
  markdown: string,
  expectedHash?: string,
): { ok: true; hash: string } | { ok: false; message: string } {
  const normalised = relativePath.replaceAll('\\', '/');
  if (!isHumanEditable(normalised)) {
    return { ok: false, message: 'Index, log, and the schema are maintained by MCC.' };
  }
  const located = insideVault(vaultRoot, normalised);
  if (!located.ok) return located;
  if (!fs.existsSync(located.absolute) || !fs.statSync(located.absolute).isFile()) {
    return { ok: false, message: 'That page is not in the vault.' };
  }
  if (expectedHash) {
    const current = sha256(fs.readFileSync(located.absolute, 'utf8'));
    if (current !== expectedHash) {
      return {
        ok: false,
        message: 'This page changed on the library since you opened it. Your edits are still here and were not saved.',
      };
    }
  }
  writeAtomic(located.absolute, Buffer.from(markdown, 'utf8'));
  const remembered = rememberPages(libraryRoot, { [located.relative]: markdown });
  if (!remembered.ok) return remembered;
  refreshIndex(vaultRoot);
  return { ok: true, hash: sha256(markdown) };
}

/** Create a page that a link pointed at, or that the tree asked for. */
export function createHumanPage(
  libraryRoot: string,
  vaultRoot: string,
  relativePath: string,
  markdown: string,
): { ok: true } | { ok: false; message: string } {
  const normalised = relativePath.replaceAll('\\', '/');
  if (!isHumanEditable(normalised)) return { ok: false, message: 'That page cannot be created here.' };
  const located = insideVault(vaultRoot, normalised);
  if (!located.ok) return located;
  if (fs.existsSync(located.absolute)) return { ok: false, message: 'That page already exists.' };
  writeAtomic(located.absolute, Buffer.from(markdown, 'utf8'));
  const remembered = rememberPages(libraryRoot, { [located.relative]: markdown });
  if (!remembered.ok) return remembered;
  refreshIndex(vaultRoot);
  return { ok: true };
}

function sameFolderPath(left: string, right: string): boolean {
  return left.replaceAll('\\', '/').replace(/\/+$/g, '').toLowerCase() === right.replaceAll('\\', '/').replace(/\/+$/g, '').toLowerCase();
}

function folderAlreadyThere(vaultRoot: string, relative: string, except?: string): boolean {
  return listVaultFolders(vaultRoot).some((folder) => sameFolderPath(folder, relative) && !(except && sameFolderPath(folder, except)));
}

export function listVaultFolders(vaultRoot: string): string[] {
  const folders: string[] = [];
  const visit = (directory: string) => {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'sources') continue;
      const absolute = path.join(directory, entry.name);
      folders.push(path.relative(vaultRoot, absolute).replaceAll('\\', '/'));
      visit(absolute);
    }
  };
  visit(vaultRoot);
  return folders.sort((a, b) => a.localeCompare(b));
}

export function createVaultFolder(vaultRoot: string, relativePath: string): { ok: true } | { ok: false; message: string } {
  const located = insideVault(vaultRoot, relativePath);
  if (!located.ok) return located;
  if (isProtectedVaultPath(located.relative) || located.relative.endsWith('.md')) {
    return { ok: false, message: 'That folder name cannot be used.' };
  }
  if (folderAlreadyThere(vaultRoot, located.relative) || fs.existsSync(located.absolute)) {
    return { ok: false, message: 'That folder already exists.' };
  }
  fs.mkdirSync(located.absolute, { recursive: true });
  return { ok: true };
}

function relocatedPath(relative: string, from: string, to: string): string {
  if (relative === from) return to;
  if (relative.startsWith(`${from}/`)) return `${to}${relative.slice(from.length)}`;
  return relative;
}

/** Move a page or folder and retarget wiki links that pointed at the old path. */
export function moveVaultEntry(
  libraryRoot: string,
  vaultRoot: string,
  fromPath: string,
  toPath: string,
): { ok: true } | { ok: false; message: string } {
  const from = insideVault(vaultRoot, fromPath);
  const to = insideVault(vaultRoot, toPath);
  if (!from.ok) return from;
  if (!to.ok) return to;
  if (from.relative === to.relative) return { ok: false, message: 'Choose a different place.' };
  if (isProtectedVaultPath(from.relative) || isProtectedVaultPath(to.relative) || to.relative.startsWith(`${from.relative}/`)) {
    return { ok: false, message: 'That item cannot be moved there.' };
  }
  if (!fs.existsSync(from.absolute)) return { ok: false, message: 'That item is not in the vault.' };
  const fromIsDir = fs.statSync(from.absolute).isDirectory();
  if (fromIsDir && folderAlreadyThere(vaultRoot, to.relative, from.relative)) {
    return { ok: false, message: 'That folder already exists.' };
  }
  if (fs.existsSync(to.absolute)) return { ok: false, message: 'Something is already at that path.' };
  if (fromIsDir && to.relative.endsWith('.md')) return { ok: false, message: 'A folder cannot take a page name.' };
  if (!fromIsDir && (!from.relative.endsWith('.md') || !to.relative.endsWith('.md') || !isHumanEditable(from.relative) || !isHumanEditable(to.relative))) {
    return { ok: false, message: 'A page stays a Markdown file in the vault.' };
  }
  const pages = loadPages(vaultRoot);
  const index = pages.map((page) => ({ relativePath: page.relativePath, title: page.title, aliases: page.aliases }));
  const rewritten = pages.map((page) => {
    let markdown = page.markdown;
    for (const other of pages) {
      const nextPath = relocatedPath(other.relativePath, from.relative, to.relative);
      if (nextPath !== other.relativePath) markdown = rewriteLinksForRename(markdown, other.relativePath, nextPath, index);
    }
    return { id: page.id, from: page.relativePath, to: relocatedPath(page.relativePath, from.relative, to.relative), markdown, changed: markdown !== page.markdown };
  });
  fs.mkdirSync(path.dirname(to.absolute), { recursive: true });
  fs.renameSync(from.absolute, to.absolute);
  const updates: Record<string, string> = {};
  const removals: string[] = [];
  const movedReadEntries: Array<{ id?: string; fromPath: string; toPath: string }> = [];
  for (const page of rewritten) {
    if (page.changed || page.to !== page.from) {
      writeAtomic(resolveInside(vaultRoot, page.to), Buffer.from(page.markdown, 'utf8'));
      updates[page.to] = page.markdown;
    }
    if (page.to !== page.from) {
      removals.push(page.from);
      movedReadEntries.push({ id: page.id, fromPath: page.from, toPath: page.to });
    }
  }
  const remembered = rememberPages(libraryRoot, updates, removals);
  if (!remembered.ok) return remembered;
  retargetOwnerReadState(libraryRoot, movedReadEntries);
  if (fromIsDir) {
    const config = readConfig(libraryRoot);
    if (config.folderRelevance && Object.keys(config.folderRelevance).length > 0) {
      let rulesChanged = false;
      const nextRules: Record<string, AgentRelevance> = {};
      for (const [key, value] of Object.entries(config.folderRelevance)) {
        const nextKey = relocatedPath(normalizeFolderKey(key), from.relative, to.relative);
        if (nextKey !== key) rulesChanged = true;
        nextRules[nextKey] = value;
      }
      if (rulesChanged) {
        writeFullConfig(libraryRoot, { version: 1, vaultPath: config.vaultPath, folderRelevance: nextRules });
      }
    }
  }
  refreshIndex(vaultRoot);
  return { ok: true };
}

export function deleteVaultEntry(
  libraryRoot: string,
  vaultRoot: string,
  relativePath: string,
): { ok: true } | { ok: false; message: string } {
  const located = insideVault(vaultRoot, relativePath);
  if (!located.ok) return located;
  if (isProtectedVaultPath(located.relative)) return { ok: false, message: 'Index, log, and the schema are maintained by MCC.' };
  if (!fs.existsSync(located.absolute)) return { ok: false, message: 'That item is not in the vault.' };
  const directory = fs.statSync(located.absolute).isDirectory();
  if (!directory && !isHumanEditable(located.relative)) return { ok: false, message: 'That page cannot be deleted.' };
  const removedPages = loadPages(vaultRoot)
    .filter((page) => page.relativePath === located.relative || page.relativePath.startsWith(`${located.relative}/`));
  const removed = removedPages.map((page) => page.relativePath);
  fs.rmSync(located.absolute, { recursive: directory, force: false });
  const remembered = rememberPages(libraryRoot, {}, removed);
  if (!remembered.ok) return remembered;
  pruneOwnerReadState(libraryRoot, removedPages);
  if (directory) {
    const config = readConfig(libraryRoot);
    if (config.folderRelevance && Object.keys(config.folderRelevance).length > 0) {
      let rulesChanged = false;
      const nextRules: Record<string, AgentRelevance> = {};
      for (const [key, value] of Object.entries(config.folderRelevance)) {
        const cleanKey = normalizeFolderKey(key);
        if (cleanKey === located.relative || cleanKey.startsWith(`${located.relative}/`)) {
          rulesChanged = true;
          continue;
        }
        nextRules[cleanKey] = value;
      }
      if (rulesChanged) {
        writeFullConfig(libraryRoot, {
          version: 1,
          vaultPath: config.vaultPath,
          ...(Object.keys(nextRules).length > 0 ? { folderRelevance: nextRules } : {}),
        });
      }
    }
  }
  refreshIndex(vaultRoot);
  return { ok: true };
}

function walkMarkdown(vaultRoot: string): WikiPage[] {
  const pages: WikiPage[] = [];
  const visit = (directory: string) => {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === 'sources') continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.name.endsWith('.md') && entry.name !== 'index.md' && entry.name !== 'log.md' && entry.name !== 'AGENTS.md') {
        const relative = path.relative(vaultRoot, absolute).replaceAll('\\', '/');
        pages.push(parsePage(relative, fs.readFileSync(absolute, 'utf8')));
      }
    }
  };
  visit(vaultRoot);
  return pages;
}

export function loadPages(
  vaultRoot: string,
  options?: { folderRelevance?: Readonly<Record<string, AgentRelevance>> },
): WikiPage[] {
  const pages = walkMarkdown(vaultRoot);
  return options?.folderRelevance ? applyFolderRelevance(pages, options.folderRelevance) : pages;
}

/** Loads all vault pages for a library with folder-level agentRelevance rules applied. */
export function loadVaultPages(libraryRoot: string, vaultRoot?: string): WikiPage[] {
  const resolvedVault = vaultRoot ?? resolveVault(libraryRoot);
  return loadPages(resolvedVault, { folderRelevance: readFolderRelevance(libraryRoot) });
}

export function readManifest(vaultRoot: string): { version: 1; sources: SourceEntry[] } {
  const absolute = path.join(vaultRoot, 'sources', 'source-manifest.json');
  if (!fs.existsSync(absolute)) return { version: 1, sources: [] };
  const parsed = JSON.parse(fs.readFileSync(absolute, 'utf8')) as { version: 1; sources?: SourceEntry[] };
  return { version: 1, sources: parsed.sources ?? [] };
}

export function proposalsDir(libraryRoot: string): string {
  return path.join(libraryRoot, 'knowledge', 'proposals');
}

export function listProposals(libraryRoot: string): WikiProposal[] {
  const directory = proposalsDir(libraryRoot);
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8')) as WikiProposal);
}

export function saveProposal(libraryRoot: string, proposal: WikiProposal): void {
  const stored = detachLibraryRoot(libraryRoot, proposal);
  writeAtomic(
    path.join(proposalsDir(libraryRoot), `${proposal.id}.json`),
    Buffer.from(`${JSON.stringify(stored, null, 2)}\n`, 'utf8'),
  );
}

export function commitProposal(input: {
  libraryRoot: string;
  vaultRoot: string;
  proposal: WikiProposal;
  manifest?: { version: 1; sources: SourceEntry[] };
  snapshots?: Array<{ relativePath: string; bytes: Buffer; baseHash: string }>;
}): { ok: true; journal: TransactionJournal } | { ok: false; message: string; journal?: TransactionJournal } {
  for (const page of input.proposal.pages) {
    if (!isCuratorWritable(page.relativePath)) {
      return { ok: false, message: `Refusing to write ${page.relativePath}. Sources and the catalogue are not curator files.` };
    }
  }
  const currentPages = loadPages(input.vaultRoot);
  const byPath = new Map(currentPages.map((page) => [page.relativePath, page]));
  for (const page of input.proposal.pages) {
    const existing = byPath.get(page.relativePath);
    byPath.set(page.relativePath, parsePage(page.relativePath, page.markdown));
    if ((existing?.hash ?? 'missing') !== page.baseHash) {
      return { ok: false, message: `${page.relativePath} changed since the proposal was prepared.` };
    }
  }
  const files: PlannedWrite[] = input.proposal.pages.map((page) => ({
    area: 'vault' as const,
    relativePath: page.relativePath,
    next: Buffer.from(page.markdown, 'utf8'),
    baseHash: page.baseHash,
  }));
  const indexPath = path.join(input.vaultRoot, 'index.md');
  const logPath = path.join(input.vaultRoot, 'log.md');
  const indexBytes = readBytes(indexPath);
  const logBytes = readBytes(logPath);
  files.push({
    area: 'vault',
    relativePath: 'index.md',
    next: Buffer.from(compileIndex([...byPath.values()]), 'utf8'),
    baseHash: hashBytes(indexBytes),
  });
  files.push({
    area: 'vault',
    relativePath: 'log.md',
    next: Buffer.from(appendLog(logBytes?.toString('utf8') ?? '# Knowledge log\n', input.proposal.log), 'utf8'),
    baseHash: hashBytes(logBytes),
  });
  let manifest = input.manifest;
  if (input.proposal.sourceUpdates?.length) {
    const current = manifest ?? readManifest(input.vaultRoot);
    for (const source of input.proposal.sourceUpdates) {
      const duplicate = current.sources.some((item) => item.ref === source.ref && item.revision === source.revision);
      if (!duplicate) current.sources.push(source);
    }
    manifest = current;
  }
  if (manifest) {
    const manifestPath = 'sources/source-manifest.json';
    files.push({
      area: 'vault',
      relativePath: manifestPath,
      next: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'),
      baseHash: hashBytes(readBytes(path.join(input.vaultRoot, manifestPath))),
    });
  }
  const snapshots = [
    ...(input.snapshots ?? []),
    ...(input.proposal.snapshots ?? []).map((snapshot) => ({
      relativePath: snapshot.relativePath,
      baseHash: snapshot.baseHash,
      bytes: Buffer.from(snapshot.bytesBase64, 'base64'),
    })),
  ];
  for (const snapshot of snapshots) {
    if (!snapshot.relativePath.replaceAll('\\', '/').startsWith('sources/snapshots/')) {
      return { ok: false, message: `Refusing to write snapshot ${snapshot.relativePath}.` };
    }
    files.push({
      area: 'vault',
      relativePath: snapshot.relativePath,
      next: snapshot.bytes,
      baseHash: snapshot.baseHash,
    });
  }
  const pageState = readPageState(input.libraryRoot);
  const nextState: PageState = { version: 1, pages: { ...pageState.pages } };
  const transactionId = newId('txn');
  for (const page of input.proposal.pages) nextState.pages[page.relativePath] = { hash: sha256(page.markdown), transactionId };
  const stateValidation = validatePageState(nextState);
  if (!stateValidation.ok) return { ok: false, message: stateValidation.findings[0]?.message ?? 'Page state failed schema validation.' };
  const stateRelative = pageStatePath();
  files.push({
    area: 'library',
    relativePath: stateRelative,
    next: Buffer.from(`${JSON.stringify(nextState, null, 2)}\n`, 'utf8'),
    baseHash: hashBytes(readBytes(path.join(input.libraryRoot, stateRelative))),
  });
  const staged = stageTransaction({
    libraryRoot: input.libraryRoot,
    vaultRoot: input.vaultRoot,
    id: transactionId,
    files,
  });
  if (!staged.ok) return staged;
  const journal = applyTransaction(input.libraryRoot, input.vaultRoot, transactionId);
  if (journal.state === 'conflict') {
    return { ok: false, message: 'The transaction stopped because a file no longer matched. Conflicting edits were left in place.', journal };
  }
  return { ok: true, journal };
}

export function textFile(vaultRoot: string, relativePath: string): string {
  return readBytes(resolveInside(vaultRoot, relativePath))?.toString('utf8') ?? '';
}
