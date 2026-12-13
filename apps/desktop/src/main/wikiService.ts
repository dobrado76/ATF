import { execFile } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { shell } from 'electron';
import { isRemoteCaller } from './libraryAccess/context.js';
import { FOLDER_STAYS_MESSAGE } from './libraryAccess/policy.js';
import { installCuratorSkills } from '@mmg/domain/workforce';
import { registerSkillWikiUpsert } from '../../../../packages/domain/src/workforce/skillWikiHook.js';
import { safeUpsertSkillWikiAfterInstall } from '../../../../packages/domain/src/workforce/skillWiki.js';
import { buildContextSeedWikiGrasp, readSeedConfig, readSeedIndex, toLibraryRelative } from '@mmg/domain';
import {
  citationFootnote,
  citingPages,
  classifyWikiProposal,
  commitProposal,
  coverageReport,
  createHumanPage,
  createVaultFolder,
  deleteVaultEntry,
  documentationPages,
  extractDocument,
  fetchPublicHttp,
  backlinksByPage,
  hashBytes,
  initVault,
  isUnreadable,
  isWikiPageRead,
  itemsTouchedBy,
  lintVault,
  listProposals,
  listVaultFolders,
  loadVaultPages,
  mayAutoApply,
  moveVaultEntry,
  newId,
  noteMarkdown,
  parseAgentRelevance,
  readFolderRelevance,
  readManifest,
  readOwnerReadState,
  readPageState,
  resolveVault,
  saveHumanPage,
  saveProposal,
  scanRepository,
  searchPages,
  setFolderRelevance,
  setPageRelevance,
  setWikiPageRead,
  sha256,
  textFile,
  seedAtfSoftwareWiki,
  writeConfig,
  type AgentRelevance,
  type SourceEntry,
  type WikiProposal,
} from '@mmg/domain/wiki';
import { rootPrincipal } from '@mmg/domain/wiki';
import { documentsService } from './documentsService.js';
import { contextSeedService } from './contextSeedService.js';
import { libraryService } from './libraryService.js';
import { wikiVaultWatcher } from './wikiVaultWatcher.js';
import { workforceService } from './workforce/workforceService.js';
import {
  projectWikiStatusForTransport,
  resolveWikiStatusMode,
  type WikiStatusMode,
  type WikiStatusTransport,
} from './wikiStatusTransport.js';

// Wire wiki-on-install without pulling the vault into the Skills Bank domain graph.
registerSkillWikiUpsert(safeUpsertSkillWikiAfterInstall);

const execFileAsync = promisify(execFile);

let catalogueCache: { vaultPath: string; revision: number; status: WikiStatus } | null = null;
let repoInventoryCache: { root: string; at: number; inventory: ReturnType<typeof scanRepository> } | null = null;
const REPO_INVENTORY_TTL_MS = 5 * 60 * 1000;

function cachedRepoInventory(): ReturnType<typeof scanRepository> {
  const root = repositoryRoot();
  const now = Date.now();
  if (repoInventoryCache && repoInventoryCache.root === root && now - repoInventoryCache.at < REPO_INVENTORY_TTL_MS) {
    return repoInventoryCache.inventory;
  }
  const inventory = scanRepository(root);
  repoInventoryCache = { root, at: now, inventory };
  return inventory;
}

function dropCatalogue(): void {
  catalogueCache = null;
}

export type WikiStatus = {
  ok: true;
  vaultPath: string;
  ready: boolean;
  pages: Array<{
    id: string;
    path: string;
    title: string;
    description: string;
    body?: string;
    markdown?: string;
    hash: string;
    aliases?: string[];
    backlinks?: Array<{ fromTitle: string }>;
    agentRelevance: AgentRelevance;
    explicitAgentRelevance?: AgentRelevance;
    inheritedAgentRelevanceFrom?: string;
    ownerRead: boolean;
  }>;
  folderRelevance: Record<string, AgentRelevance>;
  proposals: WikiProposal[];
  folders: string[];
  findings: ReturnType<typeof lintVault>;
  coverage: ReturnType<typeof coverageReport>;
  discoveryComplete: false;
  mode?: WikiStatusMode;
};

export type WikiStatusInput = {
  mode?: WikiStatusMode;
};

function roots(): { libraryRoot: string; vaultRoot: string } | { ok: false; message: string } {
  const libraryRoot = libraryService.getRoot();
  if (!libraryRoot) return { ok: false, message: 'Open a library first.' };
  return { libraryRoot, vaultRoot: resolveVault(libraryRoot) };
}

function curatorId(): string | undefined {
  const snapshot = workforceService.snapshot();
  if (!snapshot.ok) return undefined;
  const desk = snapshot.desk as { snapshot?: { employees?: Array<{ id: string; title: string; allowedCapabilities?: string[] }> } };
  return desk.snapshot?.employees?.find((employee) => employee.allowedCapabilities?.includes('knowledge') || employee.title === 'Knowledge Curator')?.id;
}

export const wikiService = {
  stamp(): { ok: true; vaultPath: string; revision: number } | { ok: false; message: string } {
    const found = roots();
    if ('ok' in found) return found;
    wikiVaultWatcher.sync();
    return { ok: true, vaultPath: found.vaultRoot, revision: wikiVaultWatcher.currentRevision() };
  },

  /**
   * Full in-process catalogue (always includes bodies). Prefer `status()` for IPC —
   * that projects list mode for remote Phone callers.
   */
  fullStatus(): WikiStatus | { ok: false; message: string } {
    const found = roots();
    if ('ok' in found) return found;
    const revision = wikiVaultWatcher.currentRevision();
    if (catalogueCache && catalogueCache.vaultPath === found.vaultRoot && catalogueCache.revision === revision) {
      return catalogueCache.status;
    }
    const ready = fs.existsSync(path.join(found.vaultRoot, 'AGENTS.md'));
    if (ready) ensureCuratorSkills(found.libraryRoot);
    const folderRelevance = readFolderRelevance(found.libraryRoot);
    const ownerReadState = readOwnerReadState(found.libraryRoot);
    const pages = ready ? loadVaultPages(found.libraryRoot, found.vaultRoot) : [];
    const incoming = ready ? backlinksByPage(pages, rootPrincipal()) : new Map();
    const repoInventory = cachedRepoInventory();
    const status: WikiStatus = {
      ok: true,
      vaultPath: found.vaultRoot,
      ready,
      pages: pages.map((page) => ({
        id: page.id,
        path: page.relativePath,
        title: page.title,
        description: page.description,
        body: page.body,
        markdown: page.markdown,
        hash: page.hash,
        aliases: page.aliases,
        backlinks: (incoming.get(page.relativePath) ?? []).map((link: { fromTitle: string }) => ({ fromTitle: link.fromTitle })),
        agentRelevance: page.agentRelevance ?? 'normal',
        ...(page.explicitAgentRelevance ? { explicitAgentRelevance: page.explicitAgentRelevance } : {}),
        ...(page.inheritedAgentRelevanceFrom ? { inheritedAgentRelevanceFrom: page.inheritedAgentRelevanceFrom } : {}),
        ownerRead: isWikiPageRead(page, ownerReadState),
      })),
      folderRelevance,
      proposals: listProposals(found.libraryRoot),
      folders: ready ? listVaultFolders(found.vaultRoot) : [],
      findings: ready ? lintVault(pages, readManifest(found.vaultRoot).sources, {
        indexMarkdown: textFile(found.vaultRoot, 'index.md'),
        pageState: readPageState(found.libraryRoot).pages,
      }) : [],
      coverage: coverageReport(repoInventory, pages),
      discoveryComplete: false,
      mode: 'full',
    };
    if (wikiVaultWatcher.currentRevision() === revision) {
      catalogueCache = { vaultPath: found.vaultRoot, revision, status };
    }
    return status;
  },

  status(input?: WikiStatusInput): WikiStatus | { ok: false; message: string } {
    const full = this.fullStatus();
    if (!full.ok) return full;
    const mode = resolveWikiStatusMode(input?.mode, isRemoteCaller());
    return projectWikiStatusForTransport(full as WikiStatusTransport, mode) as WikiStatus;
  },

  async command(input: Record<string, unknown>): Promise<
    | {
        ok: true;
        message: string;
        status?: WikiStatus;
        hits?: unknown[];
        hash?: string;
        page?: WikiStatus['pages'][number];
        remoteOpen?: { scope: string; relative: string; kind: 'file' };
      }
    | { ok: false; message: string }
  > {
    const action = String(input.action ?? '');
    const found = roots();
    if ('ok' in found) return found;
    if (action === 'getPage') {
      const relative = String(input.path ?? '').replaceAll('\\', '/').replace(/^\/+/, '');
      if (!relative || relative.includes('..')) return { ok: false, message: 'Choose a page inside the vault.' };
      if (!fs.existsSync(found.vaultRoot)) return { ok: false, message: 'Initialize the wiki first.' };
      const pages = loadVaultPages(found.libraryRoot, found.vaultRoot);
      const page = pages.find((item) => item.relativePath === relative || item.id === relative);
      if (!page) return { ok: false, message: 'That wiki page was not found.' };
      const ownerReadState = readOwnerReadState(found.libraryRoot);
      return {
        ok: true,
        message: page.title,
        page: {
          id: page.id,
          path: page.relativePath,
          title: page.title,
          description: page.description,
          body: page.body,
          markdown: page.markdown,
          hash: page.hash,
          aliases: page.aliases,
          agentRelevance: page.agentRelevance ?? 'normal',
          ...(page.explicitAgentRelevance ? { explicitAgentRelevance: page.explicitAgentRelevance } : {}),
          ...(page.inheritedAgentRelevanceFrom
            ? { inheritedAgentRelevanceFrom: page.inheritedAgentRelevanceFrom }
            : {}),
          ownerRead: isWikiPageRead(page, ownerReadState),
        },
      };
    }
    dropCatalogue();
    if (action === 'init') {
      initVault(found.vaultRoot);
      writeConfig(found.libraryRoot, path.relative(found.libraryRoot, found.vaultRoot) || 'knowledge-vault');
      seedAtfSoftwareWiki(found.libraryRoot);
      installCuratorSkills(found.libraryRoot);
      wikiVaultWatcher.sync();
      const assignmentFile = path.join(found.libraryRoot, 'workforce', 'skills', 'assignments.json');
      if (!fs.existsSync(assignmentFile)) {
        fs.mkdirSync(path.dirname(assignmentFile), { recursive: true });
        fs.writeFileSync(assignmentFile, `${JSON.stringify({ assignments: [] }, null, 2)}\n`);
      }
      return { ok: true, message: `Wiki ready at ${found.vaultRoot}`, status: this.status() as WikiStatus };
    }
    if (action === 'savePage') {
      if (!fs.existsSync(found.vaultRoot)) return { ok: false, message: 'Initialize the wiki first.' };
      const relativePath = String(input.path ?? '');
      if (typeof input.markdown !== 'string') return { ok: false, message: 'Missing page text.' };
      const expectedHash = typeof input.expectedHash === 'string' ? input.expectedHash : undefined;
      const saved = saveHumanPage(found.libraryRoot, found.vaultRoot, relativePath, input.markdown, expectedHash);
      if (!saved.ok) return saved;
      return { ok: true, message: 'Saved.', hash: saved.hash, status: this.status() as WikiStatus };
    }
    if (action === 'createPage' || action === 'createFolder' || action === 'movePath' || action === 'deletePath') {
      if (!fs.existsSync(found.vaultRoot)) return { ok: false, message: 'Initialize the wiki first.' };
      const relativePath = String(input.path ?? '');
      if (action === 'createFolder') {
        const created = createVaultFolder(found.vaultRoot, relativePath);
        if (!created.ok) return created;
        return { ok: true, message: 'Folder created.', status: this.status() as WikiStatus };
      }
      if (action === 'createPage') {
        const title = relativePath.split('/').pop()?.replace(/\.md$/i, '') || 'Untitled';
        const markdown = typeof input.markdown === 'string' ? input.markdown : noteMarkdown(title);
        const created = createHumanPage(found.libraryRoot, found.vaultRoot, relativePath, markdown);
        if (!created.ok) return created;
        return { ok: true, message: 'Page created.', status: this.status() as WikiStatus };
      }
      if (action === 'movePath') {
        const moved = moveVaultEntry(found.libraryRoot, found.vaultRoot, relativePath, String(input.to ?? ''));
        if (!moved.ok) return moved;
        return { ok: true, message: 'Moved.', status: this.status() as WikiStatus };
      }
      const removed = deleteVaultEntry(found.libraryRoot, found.vaultRoot, relativePath);
      if (!removed.ok) return removed;
      return { ok: true, message: 'Deleted.', status: this.status() as WikiStatus };
    }
    if (action === 'setFolderRelevance' || action === 'setPageRelevance') {
      if (!fs.existsSync(found.vaultRoot)) return { ok: false, message: 'Initialize the wiki first.' };
      const relativePath = String(input.path ?? '');
      const rawRelevance = input.relevance;
      const relevance: AgentRelevance | null = rawRelevance === null || rawRelevance === '' || rawRelevance === undefined
        ? null
        : parseAgentRelevance(rawRelevance) ?? null;
      if (rawRelevance !== null && rawRelevance !== '' && rawRelevance !== undefined && relevance === null) {
        return { ok: false, message: `Unknown workforce relevance "${String(rawRelevance)}".` };
      }
      if (action === 'setFolderRelevance') {
        const updated = setFolderRelevance(found.libraryRoot, found.vaultRoot, relativePath, relevance);
        if (!updated.ok) return updated;
        const label = relevance === 'ignore'
          ? 'Marked folder & subfolders as human-only (ignored by workforce).'
          : relevance === null
            ? 'Cleared folder workforce relevance rule.'
            : `Set folder & subfolders workforce relevance to ${relevance}.`;
        return { ok: true, message: label, status: this.status() as WikiStatus };
      }
      const updated = setPageRelevance(found.libraryRoot, found.vaultRoot, relativePath, relevance);
      if (!updated.ok) return updated;
      const label = relevance === 'ignore'
        ? 'Marked page as human-only (ignored by workforce).'
        : relevance === null
          ? 'Cleared explicit page workforce relevance (inherits folder rule).'
          : `Set page workforce relevance to ${relevance}.`;
      return { ok: true, message: label, hash: updated.hash, status: this.status() as WikiStatus };
    }
    if (action === 'setPageRead') {
      if (!fs.existsSync(found.vaultRoot)) return { ok: false, message: 'Initialize the wiki first.' };
      const relative = String(input.path ?? '').replaceAll('\\', '/').replace(/^\/+/, '');
      const rawId = typeof input.id === 'string' ? input.id.trim() : '';
      if ((!relative && !rawId) || relative.includes('..')) {
        return { ok: false, message: 'Choose a page inside the vault.' };
      }
      const read = Boolean(input.read);
      const pages = loadVaultPages(found.libraryRoot, found.vaultRoot);
      const page = pages.find((item) => (relative && item.relativePath === relative) || (rawId && item.id === rawId));
      if (!page) return { ok: false, message: 'That wiki page was not found.' };
      setWikiPageRead(found.libraryRoot, page, read);
      wikiVaultWatcher.bump('owner-read');
      return {
        ok: true,
        message: read ? 'Marked as read.' : 'Marked as unread.',
        status: this.status() as WikiStatus,
      };
    }
    if (action === 'search') {
      if (!fs.existsSync(found.vaultRoot)) return { ok: false, message: 'Initialize the wiki first.' };
      const hits = searchPages(loadVaultPages(found.libraryRoot, found.vaultRoot), rootPrincipal(), String(input.query ?? ''));
      return {
        ok: true,
        message: hits.length ? `${hits.length} matching page${hits.length === 1 ? '' : 's'}.` : 'No readable pages matched.',
        hits,
        status: this.status() as WikiStatus,
      };
    }
    if (action === 'ingestText') {
      if (!fs.existsSync(found.vaultRoot)) return { ok: false, message: 'Initialize the wiki first.' };
      const title = String(input.title ?? '').trim();
      const text = String(input.text ?? '');
      if (!title || !text.trim()) return { ok: false, message: 'Choose a title and source text.' };
      const relativePath = `research/${title.replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-') || 'Source'}.md`;
      const current = path.join(found.vaultRoot, relativePath);
      const proposal: WikiProposal = {
        id: newId('wprop'),
        status: 'pending',
        summary: `Ingest ${title}`,
        log: { date: new Date().toISOString().slice(0, 10), operation: 'ingest', subject: title, body: 'Source filed for review.' },
        pages: [{
          relativePath,
          baseHash: fs.existsSync(current) ? hashFile(current) : 'missing',
          markdown: `---\ntitle: ${title}\nscope: organization\ntags:\n  - source\n---\n\n${text.trim()}\n`,
          rationale: 'Filed from an explicit selection.',
        }],
        createdAt: new Date().toISOString(),
      };
      saveProposal(found.libraryRoot, proposal);
      return { ok: true, message: 'Ingest is waiting for review. Nothing was written to the vault yet.', status: this.status() as WikiStatus };
    }
    if (action === 'approve' || action === 'reject') {
      const proposal = listProposals(found.libraryRoot).find((item) => item.id === input.proposalId);
      if (!proposal) return { ok: false, message: 'Proposal not found.' };
      if (action === 'reject') {
        saveProposal(found.libraryRoot, { ...proposal, status: 'rejected' });
        return { ok: true, message: 'Proposal rejected. The vault was not changed.', status: this.status() as WikiStatus };
      }
      const applied = commitProposal({ libraryRoot: found.libraryRoot, vaultRoot: found.vaultRoot, proposal });
      if (!applied.ok) {
        saveProposal(found.libraryRoot, { ...proposal, status: 'conflict', conflicts: applied.journal?.conflicts });
        return { ok: false, message: applied.message };
      }
      saveProposal(found.libraryRoot, { ...proposal, status: 'applied', transactionId: applied.journal.id });
      return { ok: true, message: 'The change set was committed.', status: this.status() as WikiStatus };
    }
    if (action === 'lint') {
      const status = this.fullStatus();
      if (!status.ok) return status;
      return {
        ok: true,
        message: status.findings.length ? `${status.findings.length} lint findings.` : 'Lint found nothing to report.',
        status: this.status() as WikiStatus,
      };
    }
    if (action === 'fileAnswer') {
      const title = String(input.title ?? '').trim();
      const body = String(input.body ?? '').trim();
      if (!title || !body) return { ok: false, message: 'An answer needs a title and text.' };
      return queuePage(found, {
        summary: `File answer ${title}`,
        operation: 'query',
        subject: title,
        logBody: typeof input.assignmentId === 'string' ? `Filed on assignment ${input.assignmentId}.` : 'An answer was filed for review.',
        relativePath: `syntheses/${slug(title)}.md`,
        markdown: `---\ntitle: ${title}\nscope: organization\ntype: synthesis\nstatus: draft\n---\n\n${body}\n`,
        rationale: 'Filed from the open assignment.',
        ...(typeof input.assignmentId === 'string' ? { assignmentId: input.assignmentId } : {}),
      });
    }
    if (action === 'revise') {
      const proposal = listProposals(found.libraryRoot).find((item) => item.id === input.proposalId);
      if (!proposal || proposal.status !== 'pending') return { ok: false, message: 'Only a pending change set can be revised.' };
      const note = String(input.note ?? '').trim();
      if (!note) return { ok: false, message: 'Write the revision first.' };
      const pages = proposal.pages.map((page, index) => index === 0 ? { ...page, markdown: `${page.markdown.trim()}\n\n${note}\n` } : page);
      saveProposal(found.libraryRoot, { ...proposal, pages });
      return { ok: true, message: 'The pending change set was revised. It is still waiting for review.', status: this.status() as WikiStatus };
    }
    if (action === 'applyLowRisk') {
      const proposal = listProposals(found.libraryRoot).find((item) => item.id === input.proposalId);
      if (!proposal || proposal.status !== 'pending') return { ok: false, message: 'Proposal not found.' };
      const classification = classifyWikiProposal(proposal.pages);
      const authority = curatorAuthority();
      if (!mayAutoApply({ classification, standingAuthority: authority })) {
        return { ok: false, message: classification === 'schema'
          ? 'A schema edit stays in review.'
          : 'This change is not citation bookkeeping under standing authority. It stays in review.' };
      }
      return finishProposal(found, proposal, this.status.bind(this));
    }
    if (action === 'ingestFile' || action === 'ingestDocument') {
      const resolved = action === 'ingestDocument' ? documentsService.resolveEntryLink(String(input.link ?? '')) : { ok: true as const, absolutePath: String(input.path ?? ''), kind: 'file' as const, title: path.basename(String(input.path ?? '')) };
      if (!resolved.ok) return resolved;
      if (resolved.kind === 'folder') return { ok: false, message: 'Choose a file, not a folder.' };
      if (!fs.existsSync(resolved.absolutePath) || !fs.statSync(resolved.absolutePath).isFile()) {
        return { ok: false, message: 'That file is not available.' };
      }
      const bytes = fs.readFileSync(resolved.absolutePath);
      const extracted = await extractDocument({ filename: resolved.absolutePath, bytes });
      if (isUnreadable(extracted)) return { ok: false, message: extracted.message };
      const duplicate = unchangedSource(found.vaultRoot, resolved.absolutePath, extracted.text);
      if (duplicate) return { ok: true, message: 'That revision is already in the manifest. It was not reprocessed.', status: this.status() as WikiStatus };
      return queueExtractedSource(found, resolved.absolutePath, bytes, extracted, resolved.title || path.basename(resolved.absolutePath));
    }
    if (action === 'ingestUrl') {
      let fetched: { finalUrl: string; body: Buffer; contentType: string };
      try {
        fetched = await fetchPublicHttp(String(input.url ?? ''), {
          resolve: async (hostname) => (await lookup(hostname, { all: true, verbatim: true })).map((record) => record.address),
          request: async (target) => {
            const response = await fetch(target, { redirect: 'manual', signal: AbortSignal.timeout(15_000) });
            const reader = response.body?.getReader();
            const chunks: Uint8Array[] = [];
            let total = 0;
            if (reader) {
              while (true) {
                const step = await reader.read();
                if (step.done) break;
                total += step.value.byteLength;
                if (total > 1_000_000) {
                  await reader.cancel();
                  throw new Error('The response exceeded the size limit.');
                }
                chunks.push(step.value);
              }
            }
            const headers: Record<string, string> = {};
            response.headers.forEach((value, key) => { headers[key] = value; });
            return { status: response.status, headers, body: Buffer.concat(chunks) };
          },
        });
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : 'The URL could not be fetched.' };
      }
      const filename = new URL(fetched.finalUrl).pathname.split('/').pop() || 'page.html';
      const extracted = await extractDocument({
        filename: filename.includes('.') ? filename : `${filename}.html`,
        bytes: fetched.body,
      });
      if (isUnreadable(extracted)) return { ok: false, message: extracted.message };
      const duplicate = unchangedSource(found.vaultRoot, fetched.finalUrl, extracted.text);
      if (duplicate) return { ok: true, message: 'That revision is already in the manifest. It was not reprocessed.', status: this.status() as WikiStatus };
      return queueExtractedSource(found, fetched.finalUrl, fetched.body, extracted, filename);
    }
    if (action === 'documentInventory') {
      const revision = await gitRevision(repositoryRoot());
      const inventory = scanRepository(repositoryRoot(), revision);
      const existing = loadVaultPages(found.libraryRoot, found.vaultRoot).map((page) => page.markdown).join('\n');
      const prepared = documentationPages(inventory, existing);
      if (prepared.pages.length === 0) {
        return { ok: true, message: 'Every discovered inventory id already appears on a page. Discovery itself is still incomplete.', status: this.status() as WikiStatus };
      }
      const proposal: WikiProposal = {
        id: newId('wprop'),
        status: 'pending',
        summary: `Document ${prepared.pages.length} discovered interfaces`,
        log: { date: new Date().toISOString().slice(0, 10), operation: 'document', subject: 'MCC', body: 'Inventory pages are waiting for review.' },
        pages: prepared.pages.map((page) => ({
          relativePath: page.relativePath,
          baseHash: 'missing',
          markdown: page.markdown,
          rationale: 'Prepared from the static inventory. This does not claim the operation works.',
        })),
        createdAt: new Date().toISOString(),
      };
      saveProposal(found.libraryRoot, proposal);
      const remaining = prepared.remaining ? ` ${prepared.remaining} discovered items remain undocumented.` : '';
      return { ok: true, message: `Prepared ${prepared.pages.length} pages for review.${remaining} Discovery is incomplete.`, status: this.status() as WikiStatus };
    }
    if (action === 'registerVault') {
      const vaultPath = String(input.path ?? '');
      if (!vaultPath || !fs.existsSync(vaultPath) || !fs.statSync(vaultPath).isDirectory()) {
        return { ok: false, message: 'Choose an existing vault folder.' };
      }
      writeConfig(found.libraryRoot, vaultPath);
      wikiVaultWatcher.sync();
      return { ok: true, message: `Wiki vault is ${vaultPath}`, status: this.status() as WikiStatus };
    }
    if (action === 'draftMissingPage') {
      const employeeId = curatorId();
      if (!employeeId) return { ok: false, message: 'Staff the Knowledge Curator first. No model was called.' };
      const pagePath = String(input.path ?? '').trim().replaceAll('\\', '/');
      if (!pagePath || pagePath.startsWith('/') || pagePath.includes('..')) return { ok: false, message: 'The page needs a vault path.' };
      const source = String(input.source ?? '').trim();
      const link = String(input.link ?? '').trim();
      const excerpt = String(input.excerpt ?? '').trim();
      const title = pagePath.split('/').pop()?.replace(/\.md$/i, '') || pagePath;
      const created = workforceService.command({
        action: 'createAssignment',
        employeeId,
        title: `Draft wiki page ${title}`,
        acceptanceCriteria: [
          `Propose a vault page at ${pagePath}.`,
          source ? `It is linked from ${source}.` : '',
          link ? `The link is ${link}.` : '',
          excerpt ? `Surrounding text: ${excerpt}` : '',
          'Write the page from that context and file it as a change set for review.',
        ].filter(Boolean).join('\n'),
        inputRefs: source ? [source] : [],
      });
      if (!created.ok) return created;
      return { ok: true, message: 'The curator has the assignment. Nothing is sent until you dispatch it, and the page stays out of the vault until you approve it.', status: this.status() as WikiStatus };
    }
    if (action === 'evaluateWiki' || action === 'findUndocumented') {
      const employeeId = curatorId();
      if (!employeeId) return { ok: false, message: 'Staff the Knowledge Curator first. No model was called.' };
      const status = this.fullStatus();
      if (!status.ok) return status;
      const criteria = action === 'evaluateWiki'
        ? (status.findings.length ? status.findings.map((finding) => `${finding.path}: ${finding.message}`).join('\n') : 'Lint reported nothing. Discovery is still incomplete.')
        : (status.coverage.interface.undocumented.length ? status.coverage.interface.undocumented.join('\n') : 'Every discovered inventory id is on a page. Discovery itself is still incomplete.');
      const created = workforceService.command({
        action: 'createAssignment',
        employeeId,
        title: action === 'evaluateWiki' ? 'Evaluate the wiki' : 'Find undocumented interfaces',
        acceptanceCriteria: criteria,
      });
      if (!created.ok) return created;
      return { ok: true, message: created.message ?? 'Assignment recorded. No provider was called.', status: this.status() as WikiStatus };
    }
    if (action === 'ingestRecord') {
      const relative = String(input.path ?? '').replaceAll('\\', '/');
      if (!relative || relative.startsWith('/') || relative.includes('..')) return { ok: false, message: 'Choose a record inside the open library.' };
      const absolute = path.resolve(found.libraryRoot, relative);
      if (!absolute.startsWith(path.resolve(found.libraryRoot + path.sep))) return { ok: false, message: 'That path is outside the library.' };
      if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) return { ok: false, message: 'That record is not a file.' };
      const bytes = fs.readFileSync(absolute);
      const extracted = await extractDocument({ filename: absolute, bytes });
      if (isUnreadable(extracted)) return { ok: false, message: extracted.message };
      const duplicate = unchangedSource(found.vaultRoot, absolute, extracted.text);
      if (duplicate) return { ok: true, message: 'That revision is already in the manifest. It was not reprocessed.', status: this.status() as WikiStatus };
      return queueExtractedSource(found, absolute, bytes, extracted, path.basename(absolute), 'mcc-entity');
    }
    if (action === 'ingestContextSeeds') {
      if (!fs.existsSync(found.vaultRoot)) return { ok: false, message: 'Initialize the wiki first.' };
      const configs = readSeedConfig(found.libraryRoot).seeds.filter((seed) => seed.enabled);
      if (!configs.length) {
        return { ok: false, message: 'No enabled Context Seeds are configured for this library. Add one in Settings → General → Context Seeds & RAG.' };
      }
      const pages: WikiProposal['pages'] = [];
      for (const cfg of configs) {
        let index = readSeedIndex(found.libraryRoot, cfg.id);
        if (!index) {
          const rebuilt = await contextSeedService.rebuild(cfg.id, false);
          if (!rebuilt.ok) return { ok: false, message: rebuilt.message ?? `Could not index Context Seed ${cfg.id}.` };
          index = readSeedIndex(found.libraryRoot, cfg.id);
        }
        if (!index) continue;
        const grasp = buildContextSeedWikiGrasp({ config: cfg, index });
        const target = path.join(found.vaultRoot, grasp.relativePath);
        pages.push({
          relativePath: grasp.relativePath,
          baseHash: fs.existsSync(target) ? hashFile(target) : 'missing',
          markdown: grasp.markdown,
          rationale: `Compact Context Seed grasp for ${cfg.title} (${index.stats.documentCount} docs, ${index.stats.entityCount} entities).`,
        });
      }
      if (!pages.length) return { ok: false, message: 'No indexed Context Seed could be summarised.' };
      const proposal: WikiProposal = {
        id: newId('wprop'),
        status: 'pending',
        summary: `Summarize ${pages.length} Context Seed(s) into the wiki`,
        log: {
          date: new Date().toISOString().slice(0, 10),
          operation: 'ingest',
          subject: 'Context Seeds',
          body: `Prepared compact Context Seed overview pages for review: ${pages.map((p) => p.relativePath).join(', ')}.`,
        },
        pages,
        createdAt: new Date().toISOString(),
      };
      saveProposal(found.libraryRoot, proposal);
      return {
        ok: true,
        message: `Prepared ${pages.length} Context Seed grasp page(s) for review. Approve to write into the wiki.`,
        status: this.status() as WikiStatus,
      };
    }
    if (action === 'markStale') {
      const changed = Array.isArray(input.paths) ? input.paths.map(String) : [];
      const touched = itemsTouchedBy(scanRepository(repositoryRoot()).items, changed);
      const citing = citingPages(loadVaultPages(found.libraryRoot, found.vaultRoot), touched);
      const curator = curatorId();
      if (curator && citing.length) {
        workforceService.command({
          action: 'createAssignment',
          employeeId: curator,
          title: 'Reconcile stale wiki pages',
          acceptanceCriteria: citing.join('\n'),
        });
      }
      return { ok: true, message: citing.length ? `Stale pages: ${citing.join(', ')}. A maintenance assignment was recorded. No model was called.` : 'No citing page uses those paths.', hits: citing.map((item) => ({ path: item, title: item })) };
    }
    if (action === 'openObsidian') {
      if (isRemoteCaller()) {
        return { ok: false, message: 'Obsidian opens on the computer that stores this library. The vault is still available in MCC.' };
      }
      if (!(await obsidianRegistered())) {
        return { ok: false, message: 'The obsidian:// protocol is not registered. The vault is still available in MCC.' };
      }
      const target = `obsidian://open?path=${encodeURIComponent(found.vaultRoot)}&file=${encodeURIComponent(String(input.file ?? 'index.md'))}`;
      try {
        await shell.openExternal(target);
        return { ok: true, message: 'Asked the operating system to open Obsidian.' };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : 'Obsidian could not be opened. The vault is still available in MCC.' };
      }
    }
    if (action === 'reveal') {
      const relative = String(input.file ?? '').trim();
      const root = path.resolve(found.vaultRoot);
      const resolved = path.resolve(relative ? path.join(found.vaultRoot, relative) : found.vaultRoot);
      const delta = path.relative(root, resolved);
      if (delta.startsWith('..') || path.isAbsolute(delta)) return { ok: false, message: 'That path is outside the vault.' };
      if (isRemoteCaller()) {
        const libraryRelative = path.relative(found.libraryRoot, resolved).split(path.sep).join('/');
        const isFile = Boolean(relative) && fs.existsSync(resolved) && fs.statSync(resolved).isFile();
        return isFile
          ? { ok: true, message: 'Prepared a temporary copy.', remoteOpen: { scope: 'library', relative: libraryRelative, kind: 'file' as const } }
          : { ok: false, message: FOLDER_STAYS_MESSAGE };
      }
      if (relative && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        shell.showItemInFolder(resolved);
        return { ok: true, message: resolved };
      }
      const error = await shell.openPath(fs.existsSync(resolved) ? resolved : found.vaultRoot);
      return error ? { ok: false, message: error } : { ok: true, message: resolved };
    }
    return { ok: false, message: `Unknown wiki action ${action}.` };
  },

  async ask(input: { prompt: string; kind: 'query' | 'document' }): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
    const employeeId = curatorId();
    if (!employeeId) return { ok: false, message: 'Staff the Knowledge Curator in Workforce first. No model was called.' };
    const title = input.kind === 'document' ? 'Document MCC' : input.prompt.trim();
    if (!title) return { ok: false, message: 'Write a question first.' };
    const created = workforceService.command({
      action: 'createAssignment',
      employeeId,
      title,
      acceptanceCriteria: input.prompt,
    });
    if (!created.ok) return created;
    const desk = created.desk as { snapshot?: { tasks?: Array<{ id: string; title: string }> } };
    const task = [...(desk.snapshot?.tasks ?? [])].reverse().find((item) => item.title === title);
    if (!task) return { ok: false, message: 'The assignment was not recorded.' };
    const libraryRoot = libraryService.getRoot();
    if (libraryRoot) ensureSkillAssignment(libraryRoot, employeeId);
    const dispatched = await workforceService.executeDispatch({ action: 'dispatch', taskId: task.id, toolLoop: true, prompt: input.prompt });
    if (!dispatched.ok) return dispatched;
    return { ok: true, message: dispatched.message ?? 'The assignment finished.' };
  },
};

function repositoryRoot(): string {
  let current = process.cwd();
  for (let depth = 0; depth < 5; depth += 1) {
    if (fs.existsSync(path.join(current, 'packages', 'domain', 'src', 'agents', 'gateway.ts'))) return current;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return process.cwd();
}

function ensureSkillAssignment(libraryRoot: string, employeeId: string): void {
  const file = path.join(libraryRoot, 'workforce', 'skills', 'assignments.json');
  const parsed = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8')) as { assignments?: Array<{ skillId: string; version: string; target: string; targetId: string }> }
    : { assignments: [] };
  const assignments = parsed.assignments ?? [];
  if (!assignments.some((item) => item.skillId === 'mcc-self-documentation' && item.targetId === employeeId)) {
    assignments.push({ skillId: 'mcc-self-documentation', version: '1', target: 'employee', targetId: employeeId });
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ assignments }, null, 2)}\n`);
}

function hashFile(absolute: string): string {
  return hashBytes(fs.readFileSync(absolute));
}

function slug(title: string): string {
  return title.replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-') || 'Page';
}

function ensureCuratorSkills(libraryRoot: string): void {
  const skillFile = path.join(libraryRoot, 'workforce', 'skills', 'mcc-self-documentation', '1', 'SKILL.md');
  if (fs.existsSync(skillFile) && fs.readFileSync(skillFile, 'utf8').startsWith('---\n')) return;
  installCuratorSkills(libraryRoot);
}

function queuePage(
  found: { libraryRoot: string; vaultRoot: string },
  input: { summary: string; operation: string; subject: string; logBody: string; relativePath: string; markdown: string; rationale: string; sourceUpdates?: SourceEntry[]; snapshots?: WikiProposal['snapshots']; assignmentId?: string },
): { ok: true; message: string; status: WikiStatus } {
  const current = path.join(found.vaultRoot, input.relativePath);
  const proposal: WikiProposal = {
    id: newId('wprop'),
    status: 'pending',
    summary: input.summary,
    ...(typeof input.assignmentId === 'string' ? { assignmentId: input.assignmentId } : {}),
    log: { date: new Date().toISOString().slice(0, 10), operation: input.operation, subject: input.subject, body: input.logBody },
    pages: [{
      relativePath: input.relativePath,
      baseHash: fs.existsSync(current) ? hashFile(current) : 'missing',
      markdown: input.markdown,
      rationale: input.rationale,
    }],
    sourceUpdates: input.sourceUpdates,
    snapshots: input.snapshots,
    createdAt: new Date().toISOString(),
  };
  saveProposal(found.libraryRoot, proposal);
  return { ok: true, message: 'The change set is waiting for review. Nothing was written to the vault yet.', status: wikiService.status() as WikiStatus };
}

function unchangedSource(vaultRoot: string, ref: string, text: string): boolean {
  const revision = sha256(text);
  return readManifest(vaultRoot).sources.some((source) => source.ref === ref && source.revision === revision);
}

function queueExtractedSource(
  found: { libraryRoot: string; vaultRoot: string },
  ref: string,
  bytes: Buffer,
  extracted: { text: string; mediaType: string; locators: SourceEntry['locators'] },
  title: string,
  kind?: SourceEntry['kind'],
): { ok: true; message: string; status: WikiStatus } {
  const sourceId = newId('src');
  const revision = sha256(extracted.text);
  const insideLibrary = toLibraryRelative(found.libraryRoot, ref) != null;
  const remote = /^https?:\/\//i.test(ref);
  const storedRef = insideLibrary ? toLibraryRelative(found.libraryRoot, ref)! : ref;
  const snapshotPath = !remote && !insideLibrary ? `sources/snapshots/${sourceId}${path.extname(ref) || '.bin'}` : undefined;
  const source: SourceEntry = {
    id: sourceId,
    kind: kind ?? (remote ? 'url-snapshot' : insideLibrary ? 'mcc-document' : 'file-snapshot'),
    ref: storedRef,
    title,
    revision,
    byteHash: hashBytes(bytes),
    mediaType: extracted.mediaType,
    scope: 'organization',
    projectIds: [],
    locators: extracted.locators,
    ...(snapshotPath ? { snapshotPath } : {}),
    ingestedAt: new Date().toISOString(),
  };
  const locator = extracted.locators[0];
  const footnote = citationFootnote({
    marker: sourceId.replace(/_/g, '-'),
    sourceId,
    revision,
    locator: locator?.page ? { page: locator.page } : locator?.start && locator.end ? { lines: { start: locator.start, end: locator.end } } : undefined,
  });
  return queuePage(found, {
    summary: `Ingest ${title}`,
    operation: 'ingest',
    subject: title,
    logBody: 'Source filed for review.',
    relativePath: `research/${slug(title)}.md`,
    markdown: `---\ntitle: ${title}\nscope: organization\ntags:\n  - source\nsources:\n  - ${sourceId}\n---\n\n${extracted.text.trim()}\n\n${footnote}\n`,
    rationale: 'Filed from an explicit selection.',
    sourceUpdates: [source],
    snapshots: snapshotPath ? [{ relativePath: snapshotPath, baseHash: 'missing', bytesBase64: bytes.toString('base64') }] : undefined,
  });
}

function finishProposal(
  found: { libraryRoot: string; vaultRoot: string },
  proposal: WikiProposal,
  status: () => WikiStatus | { ok: false; message: string },
): { ok: true; message: string; status?: WikiStatus } | { ok: false; message: string } {
  const applied = commitProposal({ libraryRoot: found.libraryRoot, vaultRoot: found.vaultRoot, proposal });
  if (!applied.ok) {
    saveProposal(found.libraryRoot, { ...proposal, status: 'conflict', conflicts: applied.journal?.conflicts });
    return { ok: false, message: applied.message };
  }
  saveProposal(found.libraryRoot, { ...proposal, status: 'applied', transactionId: applied.journal.id });
  const next = status();
  return { ok: true, message: 'The change set was committed.', ...(next.ok ? { status: next } : {}) };
}

function curatorAuthority(): string[] {
  const snapshot = workforceService.snapshot();
  if (!snapshot.ok) return [];
  const employees = (snapshot.desk as { snapshot?: { employees?: Array<{ title: string; allowedCapabilities?: string[]; standingAuthority?: string[] }> } }).snapshot?.employees ?? [];
  const curator = employees.find((employee) => employee.allowedCapabilities?.includes('knowledge') || employee.title === 'Knowledge Curator');
  return curator?.standingAuthority ?? [];
}

async function obsidianRegistered(): Promise<boolean> {
  if (process.platform !== 'win32') return true;
  for (const key of ['HKCU\\Software\\Classes\\obsidian', 'HKCR\\obsidian']) {
    try {
      await execFileAsync('reg', ['query', key], { windowsHide: true });
      return true;
    } catch {
      // Try the next registration key.
    }
  }
  return false;
}

async function gitRevision(root: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: root, windowsHide: true });
    return stdout.trim() || 'unrecorded';
  } catch {
    return 'unrecorded';
  }
}
