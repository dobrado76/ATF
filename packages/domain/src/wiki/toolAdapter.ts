import { readAuthorizedSource, getBacklinks, readWikiPage, searchWiki, type ToolResult } from './tools.js';
import type { KnowledgePrincipal } from './access.js';
import type { SourceEntry, WikiPage } from './pages.js';

export type WikiToolName = 'searchWiki' | 'readWikiPage' | 'getBacklinks' | 'readAuthorizedSource';

export type WikiToolRequest = {
  tool: WikiToolName;
  query?: string;
  pageId?: string;
  sourceId?: string;
};

export type WikiVaultView = {
  pages: readonly WikiPage[];
  sources: readonly SourceEntry[];
  extracted: ReadonlyMap<string, string>;
};

export function executeWikiTool(view: WikiVaultView, principal: KnowledgePrincipal, request: WikiToolRequest): ToolResult {
  if (request.tool === 'searchWiki') return searchWiki(view.pages, principal, request.query ?? '');
  if (request.tool === 'readWikiPage') return readWikiPage(view.pages, principal, request.pageId ?? '');
  if (request.tool === 'getBacklinks') return getBacklinks(view.pages, principal, request.pageId ?? '');
  return readAuthorizedSource(view.sources, view.extracted, principal, request.sourceId ?? '');
}

export const WIKI_TOOL_NAMES: readonly WikiToolName[] = ['searchWiki', 'readWikiPage', 'getBacklinks', 'readAuthorizedSource'];
