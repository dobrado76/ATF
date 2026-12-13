import { asScope, splitFrontmatter, stringList } from './frontmatter.js';
import {
  parseKnowledgeAuthority,
  parseKnowledgeProvenance,
  parseKnowledgeRelations,
  parseKnowledgeStatus,
  parseKnowledgeType,
  type KnowledgeAuthority,
  type KnowledgeEntryType,
  type KnowledgeProvenance,
  type KnowledgeRelation,
  type KnowledgeStatus,
} from './knowledgeTypes.js';
import { headingsIn } from './links.js';
import { sha256 } from './paths.js';
import type { ScopedResource } from './access.js';
import {
  AGENT_RELEVANCE_VALUES,
  normalizeFolderKey,
  parseAgentRelevance,
  resolveFolderRelevance,
  type AgentRelevance,
} from './relevance.js';

export { AGENT_RELEVANCE_VALUES, normalizeFolderKey, parseAgentRelevance, resolveFolderRelevance };

export function applyFolderRelevance(
  pages: readonly WikiPage[],
  folderRelevance: Readonly<Record<string, AgentRelevance>> | undefined,
): WikiPage[] {
  if (!folderRelevance || Object.keys(folderRelevance).length === 0) return [...pages];
  return pages.map((page) => {
    if (page.explicitAgentRelevance) {
      return {
        ...page,
        agentRelevance: page.explicitAgentRelevance,
        inheritedAgentRelevanceFrom: undefined,
      };
    }
    const inherited = resolveFolderRelevance(page.relativePath, folderRelevance);
    if (!inherited) {
      return {
        ...page,
        agentRelevance: 'normal',
        inheritedAgentRelevanceFrom: undefined,
      };
    }
    return {
      ...page,
      agentRelevance: inherited.relevance,
      inheritedAgentRelevanceFrom: inherited.fromFolder,
    };
  });
}

export type WikiPage = ScopedResource & {
  relativePath: string;
  id: string;
  title: string;
  description: string;
  aliases: string[];
  tags: string[];
  headings: string[];
  sources: Array<{ id: string; revision: string }>;
  markdown: string;
  body: string;
  hash: string;
  inventoryId?: string;
  /** Every interface this page documents. One chapter may cover many. */
  inventoryIds: string[];
  verification?: string;
  status?: string;
  revision?: string;
  /** Semantic knowledge type when this page is foundation content. */
  knowledgeType?: KnowledgeEntryType;
  /** Parsed content lifecycle when status matches the foundation vocabulary. */
  knowledgeStatus?: KnowledgeStatus;
  /** Binding strength: approved ≠ mandatory. */
  authority?: KnowledgeAuthority;
  /** Foundation package slug (e.g. engineering-patterns). */
  knowledgePackage?: string;
  /** Package/content version string when distinct from revision. */
  version?: string;
  domain?: string;
  /** Typed links by stable id; plain `related: [id]` becomes related_to. */
  relations: KnowledgeRelation[];
  provenance: KnowledgeProvenance[];
  /** Skills Bank id when knowledgeType is skill — executable text is not this page. */
  skillId?: string;
  /** Stable ids this entry supersedes. */
  supersedes: string[];
  /** Explicit frontmatter agentRelevance on this page, if set. */
  explicitAgentRelevance?: AgentRelevance;
  /** Ancestor folder path from which agentRelevance was inherited, if any. */
  inheritedAgentRelevanceFrom?: string;
};

export type SourceEntry = ScopedResource & {
  id: string;
  kind: 'mcc-document' | 'mcc-entity' | 'file-snapshot' | 'url-snapshot';
  ref: string;
  title: string;
  revision: string;
  byteHash: string;
  mediaType: string;
  snapshotPath?: string;
  extractedPath?: string;
  locators: Array<{ kind: string; label: string; page?: number; start?: number; end?: number }>;
  ingestedAt?: string;
};

export function parsePage(relativePath: string, markdown: string): WikiPage {
  const { data, body } = splitFrontmatter(markdown);
  const title = typeof data.title === 'string' && data.title.trim()
    ? data.title.trim()
    : headingsIn(body)[0] ?? relativePath.split('/').pop()?.replace(/\.md$/, '') ?? relativePath;
  const sources = Array.isArray(data.sources)
    ? data.sources.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const record = item as { id?: unknown; revision?: unknown };
      if (typeof record.id !== 'string' || typeof record.revision !== 'string') return [];
      return [{ id: record.id, revision: record.revision }];
    })
    : [];
  const knowledgeType = parseKnowledgeType(data.type);
  const status = typeof data.status === 'string' ? data.status : undefined;
  const relatedIds = stringList(data.related);
  const relations = [
    ...parseKnowledgeRelations(data.relations),
    ...relatedIds.map((id) => ({ type: 'related_to' as const, id })),
  ];
  const scopeRaw = typeof data.scope === 'string' ? data.scope.trim().toLowerCase() : '';
  // B3 sample used scope: shared — map onto existing organization scope.
  const scope = scopeRaw === 'shared' ? 'organization' as const : asScope(data.scope);
  const explicitAgentRelevance = parseAgentRelevance(data.agentRelevance ?? data.agent_relevance);
  const normalizedPath = relativePath.replaceAll('\\', '/');

  return {
    relativePath: normalizedPath,
    id: typeof data.id === 'string' && data.id.trim() ? data.id.trim() : normalizedPath,
    title,
    description: typeof data.description === 'string' ? data.description : '',
    aliases: stringList(data.aliases),
    tags: stringList(data.tags),
    headings: headingsIn(body),
    scope,
    projectIds: stringList(data.projects),
    agentRelevance: explicitAgentRelevance ?? 'normal',
    explicitAgentRelevance,
    sources,
    markdown,
    body,
    hash: sha256(markdown),
    inventoryId: typeof data.inventoryId === 'string' ? data.inventoryId : undefined,
    inventoryIds: [...new Set([
      ...(typeof data.inventoryId === 'string' ? [data.inventoryId] : []),
      ...stringList(data.inventoryIds),
    ])],
    verification: typeof data.verification === 'string' ? data.verification : undefined,
    status,
    revision: typeof data.revision === 'string' ? data.revision : undefined,
    knowledgeType,
    knowledgeStatus: parseKnowledgeStatus(status),
    authority: parseKnowledgeAuthority(data.authority),
    knowledgePackage: typeof data.package === 'string' && data.package.trim()
      ? data.package.trim()
      : typeof data.knowledgePackage === 'string' && data.knowledgePackage.trim()
        ? data.knowledgePackage.trim()
        : undefined,
    version: typeof data.version === 'string' && data.version.trim() ? data.version.trim() : undefined,
    domain: typeof data.domain === 'string' && data.domain.trim() ? data.domain.trim() : undefined,
    relations,
    provenance: parseKnowledgeProvenance(data.provenance),
    skillId: typeof data.skillId === 'string' && data.skillId.trim() ? data.skillId.trim() : undefined,
    supersedes: stringList(data.supersedes),
  };
}

export function compileIndex(pages: readonly WikiPage[]): string {
  const groups = new Map<string, WikiPage[]>();
  for (const page of pages) {
    const folder = page.relativePath.split('/')[0] ?? 'pages';
    const list = groups.get(folder);
    if (list) list.push(page);
    else groups.set(folder, [page]);
  }
  const lines = ['# Wiki index', '', 'Catalogue of maintained pages. Descriptions come from each page frontmatter.', ''];
  for (const folder of [...groups.keys()].sort()) {
    lines.push(`## ${folder}`, '');
    for (const page of [...(groups.get(folder) ?? [])].sort((a, b) => a.title.localeCompare(b.title))) {
      const target = page.relativePath.replace(/\.md$/, '');
      lines.push(`- [[${target}|${page.title}]] — ${page.description || 'No description.'}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function appendLog(current: string, entry: { date: string; operation: string; subject: string; body: string }): string {
  const base = current.trimEnd();
  return `${base}\n\n## [${entry.date}] ${entry.operation} | ${entry.subject}\n\n${entry.body.trim()}\n`;
}

export const AGENTS_MD = `# Wiki operating instructions

This vault has three layers.

1. Raw sources under \`sources/\` are evidence. Do not edit them.
2. Markdown pages in the category folders are the maintained wiki.
3. This file is the schema. Changing it requires review.

## ATF layout

- \`topics/testing/\` — how to test. Start at \`topics/testing/overview.md\`. Unit, integration, regression, end-to-end, UI automation, Computer Use, exploratory, accessibility, performance, and how to report a failure.
- \`topics/quality/\` — code quality, coding style, UI, UX, accessibility, and interface copy.
- \`topics/frameworks/\` — Playwright, Vitest, Testing Library, React, Electron, and desktop automation.
- \`categories/<slug>/\` — extra rules for a kind of software (web, Windows desktop, CAD, video editor).
- \`software/\` — facts about the product open in this library only: name, how to launch it, workflows, and the UI map. Do not copy the practice pages into \`software/\`. Record only what is different about this product.

Workforce may CRUD those pages with \`listWikiPages\`, \`getWikiPage\`, \`searchWikiPages\`, \`prepareWikiPage\`, \`prepareWikiFolder\`, \`prepareWikiMove\`, \`prepareWikiRemoval\`.

## Read tools

Use \`searchWikiPages\` / \`getWikiPage\` / \`listWikiPages\`, plus \`searchWiki\`, \`readWikiPage\`, \`getBacklinks\`, \`readAuthorizedSource\`, and Context Seed tools when enabled.
Do not request a shell. Do not duplicate an entire Context Seed into vault pages; link or summarize only what is needed with citations.

## Writes

Prefer \`prepareWikiPage\` for software and category docs (creates or updates the Markdown file).
A change set of full Markdown pages is still accepted for review: \`{"changeSet":{"summary":"...","pages":[{"relativePath":"...","markdown":"..."}]}}\`.
Do not write \`index.md\`, \`log.md\`, or \`sources/\`. The index is compiled after writes.

## Citations

Substantive claims use a footnote:

\`[^src-id]: source:SOURCE_ID revision:HASH locator:page:1;section:Name;lines:1-4\`

Preserve disagreements. Mark them with a warning callout instead of deleting either claim.

## Access

Pages use \`scope: organization\`, \`project\`, or \`restricted\`.
\`scope: shared\` means organization. An empty project list does not grant every project.

## Foundation knowledge types

When a page is shared foundation knowledge (not an ordinary note), set a stable \`id\` and \`type\`:

- \`glossary\` — what a term means
- \`procedure\` — steps to follow
- \`standard\` — what must be satisfied (\`authority: mandatory\` when binding)
- \`pattern\` — reusable approach (\`authority: advisory\` by default)
- \`decision\` — why an approach was chosen
- \`lesson\` — validated observation from experience
- \`reference\` — supporting material
- \`skill\` — documents a Skills Bank skill; set \`skillId\` (executable text stays under \`workforce/skills\`)

Also use when relevant: \`package\`, \`version\`, \`domain\`, \`status\` (draft / proposed / under_review / approved / deprecated / superseded / archived), \`authority\` (advisory | mandatory), \`related\` or typed \`relations\`, \`provenance\`, \`supersedes\`.

Approved ≠ mandatory. Do not mark AI drafts as verified provenance.
`;
