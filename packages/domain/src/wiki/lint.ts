import { parseCitations } from './citations.js';
import { splitFrontmatter } from './frontmatter.js';
import { validateKnowledgeMetadata, type KnowledgeStatus } from './knowledgeTypes.js';
import { indexLinks, parseWikiLinks, resolveIndexed } from './links.js';
import { compileIndex, type SourceEntry, type WikiPage } from './pages.js';

export type LintFinding = {
  severity: 'warning' | 'error';
  path: string;
  code:
    | 'uncited'
    | 'stale-revision'
    | 'unresolved-link'
    | 'contradiction'
    | 'orphan'
    | 'ambiguous-name'
    | 'index-drift'
    | 'hash-drift'
    | 'missing-id'
    | 'missing-required-metadata'
    | 'unknown-type'
    | 'unknown-status'
    | 'unknown-authority'
    | 'invalid-relation'
    | 'broken-relation'
    | 'deprecated-reference'
    | 'invalid-status-transition'
    | 'skill-without-skill-id'
    | 'mandatory-non-standard'
    | 'unverified-ai-as-fact'
    | 'duplicate-id';
  message: string;
};

export function lintVault(
  pages: readonly WikiPage[],
  sources: readonly SourceEntry[],
  options: { indexMarkdown?: string; pageState?: Record<string, { hash: string }> } = {},
): LintFinding[] {
  const findings: LintFinding[] = [];
  const revisions = new Map(sources.map((source) => [source.id, source.revision]));
  const indexed = indexLinks(pages.map((page) => ({ relativePath: page.relativePath, title: page.title, aliases: page.aliases })));
  const linkedFrom = new Set<string>();
  const unresolved = new Map<string, LintFinding[]>();
  const noteUnresolved = (relativePath: string, raw: string) => {
    const finding: LintFinding = {
      severity: 'warning',
      path: relativePath,
      code: 'unresolved-link',
      message: `The link ${raw} does not open a page.`,
    };
    const list = unresolved.get(relativePath);
    if (list) list.push(finding);
    else unresolved.set(relativePath, [finding]);
  };
  const pathsById = new Map<string, string[]>();
  const idStatus = new Map<string, KnowledgeStatus | undefined>();
  for (const page of pages) {
    if (!page.id || page.id === page.relativePath) continue;
    const list = pathsById.get(page.id) ?? [];
    list.push(page.relativePath);
    pathsById.set(page.id, list);
    idStatus.set(page.id, page.knowledgeStatus);
  }
  for (const page of pages) {
    const fm = splitFrontmatter(page.markdown).data;
    const sameId = (pathsById.get(page.id) ?? []).filter((path) => path !== page.relativePath);
    for (const finding of validateKnowledgeMetadata({
      relativePath: page.relativePath,
      id: page.id,
      title: page.title,
      knowledgeType: page.knowledgeType,
      rawType: fm.type,
      status: page.status,
      parsedStatus: page.knowledgeStatus,
      authority: page.authority,
      rawAuthority: fm.authority,
      skillId: page.skillId,
      provenance: page.provenance,
      rawRelations: fm.relations,
      relations: page.relations,
      idStatus,
      duplicatePaths: sameId,
    })) {
      findings.push({
        severity: finding.severity,
        path: page.relativePath,
        code: finding.code,
        message: finding.message,
      });
    }
    for (const link of parseWikiLinks(page.markdown)) {
      const resolved = resolveIndexed(link.target, indexed);
      if (resolved.status === 'resolved' && resolved.kind === 'page') {
        if (resolved.relativePath !== page.relativePath) linkedFrom.add(resolved.relativePath);
        continue;
      }
      noteUnresolved(page.relativePath, link.raw);
    }
  }
  if (options.indexMarkdown) {
    for (const link of parseWikiLinks(options.indexMarkdown)) {
      const resolved = resolveIndexed(link.target, indexed);
      if (resolved.status === 'resolved' && resolved.kind === 'page') linkedFrom.add(resolved.relativePath);
    }
  }
  for (const page of pages) {
    const words = page.body.split(/\s+/).filter(Boolean).length;
    if (words > 80 && parseCitations(page.markdown).length === 0 && !isProductGuide(page)) {
      findings.push({
        severity: 'warning',
        path: page.relativePath,
        code: 'uncited',
        message: 'This page states facts and does not say which source they came from.',
      });
    }
    for (const citation of parseCitations(page.markdown)) {
      const current = revisions.get(citation.sourceId);
      if (current && current !== citation.revision) {
        findings.push({
          severity: 'warning',
          path: page.relativePath,
          code: 'stale-revision',
          message: `A source footnote is out of date. It names revision ${citation.revision.slice(0, 8)}. The source is now ${current.slice(0, 8)}.`,
        });
      }
    }
    for (const link of unresolved.get(page.relativePath) ?? []) findings.push(link);
    if (page.relativePath.startsWith('contradictions/') || page.body.includes('> [!warning] Contradiction')) {
      findings.push({
        severity: 'warning',
        path: page.relativePath,
        code: 'contradiction',
        message: 'This page keeps two accounts that disagree. Review them before treating either as settled.',
      });
    }
    if (options.indexMarkdown && !linkedFrom.has(page.relativePath)) {
      findings.push({
        severity: 'warning',
        path: page.relativePath,
        code: 'orphan',
        message: 'No other page links here, so it is easy to miss.',
      });
    }
    const recorded = options.pageState?.[page.relativePath]?.hash;
    if (recorded && recorded !== page.hash) {
      findings.push({
        severity: 'warning',
        path: page.relativePath,
        code: 'hash-drift',
        message: 'This file changed outside a reviewed save.',
      });
    }
  }
  const names = new Map<string, string[]>();
  for (const page of pages) {
    const key = page.title.trim().toLowerCase();
    names.set(key, [...(names.get(key) ?? []), page.relativePath]);
  }
  for (const [title, paths] of names) {
    if (paths.length < 2) continue;
    for (const relativePath of paths) {
      findings.push({
        severity: 'warning',
        path: relativePath,
        code: 'ambiguous-name',
        message: `Another page is also named ${title}. A short link may open the wrong one.`,
      });
    }
  }
  if (options.indexMarkdown) {
    const compiled = compileIndex(pages);
    if (compiled.trim() !== options.indexMarkdown.trim()) {
      findings.push({
        severity: 'warning',
        path: 'index.md',
        code: 'index-drift',
        message: 'The catalogue does not match the pages in the vault.',
      });
    }
  }
  return findings;
}

/** A guide to the product is not a research note. It is not asked for a source footnote. */
function isProductGuide(page: WikiPage): boolean {
  const type = splitFrontmatter(page.markdown).data.type;
  return type === 'architecture' || page.knowledgeType === 'reference';
}
