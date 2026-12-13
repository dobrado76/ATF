import fs from 'node:fs';
import path from 'node:path';
import { principalFromEmployee, rootPrincipal } from '../wiki/access.js';
import { seedAtfSoftwareWiki } from '../wiki/atfSoftwareWiki.js';
import { searchWiki } from '../wiki/tools.js';
import {
  createHumanPage,
  createVaultFolder,
  deleteVaultEntry,
  listVaultFolders,
  loadVaultPages,
  moveVaultEntry,
  resolveVault,
  saveHumanPage,
} from '../wiki/vault.js';

export const WIKI_OPS_READ_TOOLS = [
  'listWikiPages',
  'getWikiPage',
  'searchWikiPages',
] as const;

export const WIKI_OPS_WRITE_TOOLS = [
  'prepareWikiPage',
  'prepareWikiFolder',
  'prepareWikiMove',
  'prepareWikiRemoval',
] as const;

export const WIKI_OPS_TOOL_NAMES = [
  ...WIKI_OPS_READ_TOOLS,
  ...WIKI_OPS_WRITE_TOOLS,
] as const;

export const WIKI_OPS_TOOL_GUIDANCE = [
  'Wiki CRUD tools: listWikiPages, getWikiPage, searchWikiPages, prepareWikiPage, prepareWikiFolder, prepareWikiMove, prepareWikiRemoval.',
  'Product-specific docs (user manual, UI map, this build) go under software/. Genre knowledge (CAD, video editor, web app, desktop app) goes under categories/<slug>/.',
  'prepareWikiPage creates or updates Markdown. prepareWikiRemoval removes a page or folder (not index.md / log.md / AGENTS.md / sources). Read software/overview.md before Computer Use.',
].join(' ');

function ensureVault(libraryRoot: string): string {
  seedAtfSoftwareWiki(libraryRoot);
  return resolveVault(libraryRoot);
}

function relativePathOf(args: Record<string, unknown>): string {
  return String(args.path ?? args.relativePath ?? args.pageId ?? '').replaceAll('\\', '/').replace(/^\/+/, '');
}

export function executeWikiOpsTool(input: {
  tool: string;
  args?: Record<string, unknown>;
  libraryRoot: string;
  employeeId?: string;
}): { ok: boolean; output?: Record<string, unknown>; error?: string } {
  const args = input.args ?? {};
  const libraryRoot = input.libraryRoot.trim();
  if (!libraryRoot) return { ok: false, error: 'Open a library first.' };
  const vaultRoot = ensureVault(libraryRoot);
  const principal = input.employeeId
    ? principalFromEmployee(input.employeeId, { organization: true, projectIds: [], restricted: false }, [])
    : rootPrincipal();

  switch (input.tool) {
    case 'listWikiPages': {
      const prefix = String(args.prefix ?? args.folder ?? '').replaceAll('\\', '/');
      const pages = loadVaultPages(libraryRoot, vaultRoot)
        .filter((page) => !prefix || page.relativePath.startsWith(prefix))
        .map((page) => ({
          path: page.relativePath,
          title: page.title,
          description: page.description,
        }));
      return {
        ok: true,
        output: { pages, folders: listVaultFolders(vaultRoot) },
      };
    }
    case 'getWikiPage': {
      const rel = relativePathOf(args);
      if (!rel) return { ok: false, error: 'path is required.' };
      const page = loadVaultPages(libraryRoot, vaultRoot).find(
        (item) => item.relativePath === rel || item.id === rel,
      );
      if (!page) return { ok: false, error: `No wiki page at ${rel}.` };
      return {
        ok: true,
        output: {
          path: page.relativePath,
          title: page.title,
          markdown: page.markdown,
          hash: page.hash,
        },
      };
    }
    case 'searchWikiPages': {
      const query = String(args.query ?? args.q ?? '').trim();
      const pages = loadVaultPages(libraryRoot, vaultRoot);
      const result = searchWiki(pages, principal, query);
      if (!result.ok) return { ok: false, error: `searchWikiPages failed (${result.code}).` };
      return { ok: true, output: { hits: result.output } };
    }
    case 'prepareWikiPage': {
      const rel = relativePathOf(args);
      if (!rel.endsWith('.md')) return { ok: false, error: 'path must be a .md file under the vault (e.g. software/ui-map.md).' };
      const markdown = typeof args.markdown === 'string' ? args.markdown : '';
      if (!markdown.trim()) return { ok: false, error: 'markdown is required.' };
      const absolute = path.join(vaultRoot, rel);
      if (fs.existsSync(absolute)) {
        const saved = saveHumanPage(libraryRoot, vaultRoot, rel, markdown);
        if (!saved.ok) return { ok: false, error: saved.message };
        return { ok: true, output: { updated: true, path: rel, hash: saved.hash } };
      }
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      const created = createHumanPage(libraryRoot, vaultRoot, rel, markdown);
      if (!created.ok) return { ok: false, error: created.message };
      return { ok: true, output: { created: true, path: rel } };
    }
    case 'prepareWikiFolder': {
      const rel = relativePathOf(args);
      if (!rel) return { ok: false, error: 'path is required (e.g. categories/cad).' };
      const created = createVaultFolder(vaultRoot, rel);
      if (!created.ok) return { ok: false, error: created.message };
      return { ok: true, output: { created: true, path: rel } };
    }
    case 'prepareWikiMove': {
      const from = relativePathOf(args);
      const to = String(args.to ?? args.destination ?? '').replaceAll('\\', '/').replace(/^\/+/, '');
      if (!from || !to) return { ok: false, error: 'path and to are required.' };
      const moved = moveVaultEntry(libraryRoot, vaultRoot, from, to);
      if (!moved.ok) return { ok: false, error: moved.message };
      return { ok: true, output: { moved: true, from, to } };
    }
    case 'prepareWikiRemoval': {
      const rel = relativePathOf(args);
      if (!rel) return { ok: false, error: 'path is required.' };
      const removed = deleteVaultEntry(libraryRoot, vaultRoot, rel);
      if (!removed.ok) return { ok: false, error: removed.message };
      return { ok: true, output: { removed: true, path: rel } };
    }
    default:
      return { ok: false, error: `Unknown wiki tool: ${input.tool}` };
  }
}
