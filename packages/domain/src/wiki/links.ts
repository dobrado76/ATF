export type WikiLink = {
  kind: 'link' | 'embed';
  raw: string;
  target: string;
  heading?: string;
  block?: string;
  alias?: string;
  start: number;
  end: number;
};

export type ResolvedTarget =
  | { status: 'resolved'; relativePath: string; kind: 'page' | 'asset' }
  | { status: 'missing' }
  | { status: 'ambiguous'; paths: string[] };

export type LinkIndexEntry = {
  relativePath: string;
  title: string;
  aliases: string[];
  excerpt?: string;
};

const ASSET_EXT = /\.(png|jpe?g|gif|webp|svg|pdf|md)$/i;

function lineStart(text: string, index: number): boolean {
  return index === 0 || text[index - 1] === '\n';
}

/**
 * Split a wiki-link body on its alias.
 * A raw `|` is the separator. `\|` is the same separator written so a Markdown table does not split the cell.
 */
function splitAlias(inner: string): { body: string; alias?: string } {
  let body = '';
  for (let i = 0; i < inner.length; i += 1) {
    const escaped = inner[i] === '\\' && inner[i + 1] === '|';
    if (escaped || inner[i] === '|') {
      const from = escaped ? i + 2 : i + 1;
      return { body, alias: inner.slice(from).replace(/\\\|/g, '|') };
    }
    body += inner[i];
  }
  return { body };
}

function parseInner(inner: string): Pick<WikiLink, 'target' | 'heading' | 'block' | 'alias'> {
  const { body, alias } = splitAlias(inner);
  const hash = body.indexOf('#');
  const target = (hash >= 0 ? body.slice(0, hash) : body).trim();
  const anchor = hash >= 0 ? body.slice(hash + 1).trim() : '';
  if (anchor.startsWith('^')) return { target, block: anchor.slice(1), alias };
  if (anchor) return { target, heading: anchor, alias };
  return { target, alias };
}

/** Wiki links and embeds outside fenced and inline code. */
export function parseWikiLinks(markdown: string): WikiLink[] {
  const links: WikiLink[] = [];
  let index = 0;
  let fence: string | null = null;
  while (index < markdown.length) {
    if (fence) {
      if (lineStart(markdown, index) && markdown.startsWith(fence, index)) {
        const lineEnd = markdown.indexOf('\n', index);
        index = lineEnd < 0 ? markdown.length : lineEnd + 1;
        fence = null;
        continue;
      }
      index += 1;
      continue;
    }
    if (lineStart(markdown, index) && markdown.startsWith('```', index)) {
      const lineEnd = markdown.indexOf('\n', index);
      const marker = markdown.slice(index, lineEnd < 0 ? markdown.length : lineEnd);
      fence = /^`{3,}/.exec(marker)?.[0] ?? '```';
      index = lineEnd < 0 ? markdown.length : lineEnd + 1;
      continue;
    }
    if (markdown[index] === '`') {
      const close = markdown.indexOf('`', index + 1);
      index = close < 0 ? markdown.length : close + 1;
      continue;
    }
    const embed = markdown.startsWith('![[', index);
    if (embed || markdown.startsWith('[[', index)) {
      const contentStart = index + (embed ? 3 : 2);
      const close = markdown.indexOf(']]', contentStart);
      if (close < 0) {
        index += 1;
        continue;
      }
      const inner = markdown.slice(contentStart, close);
      if (!inner.includes('\n')) {
        links.push({
          kind: embed ? 'embed' : 'link',
          raw: markdown.slice(index, close + 2),
          ...parseInner(inner),
          start: index,
          end: close + 2,
        });
        index = close + 2;
        continue;
      }
    }
    index += 1;
  }
  return links;
}

function pathKey(relativePath: string): string {
  return relativePath.replaceAll('\\', '/').replace(/\.md$/i, '');
}

export function resolveWikiTarget(target: string, pages: readonly LinkIndexEntry[], assets: readonly string[] = []): ResolvedTarget {
  return resolveIndexed(target, indexLinks(pages), assets);
}

type LinkBuckets = Map<string, LinkIndexEntry[]>;

/** Path and name buckets so a whole vault can be resolved without scanning every page per link. */
export type LinkIndex = {
  byPath: LinkBuckets;
  byPathFold: LinkBuckets;
  byName: LinkBuckets;
  byNameFold: LinkBuckets;
};

function addLink(bucket: LinkBuckets, key: string, page: LinkIndexEntry): void {
  const list = bucket.get(key);
  if (!list) {
    bucket.set(key, [page]);
    return;
  }
  if (!list.includes(page)) list.push(page);
}

export function indexLinks(pages: readonly LinkIndexEntry[]): LinkIndex {
  const byPath: LinkBuckets = new Map();
  const byPathFold: LinkBuckets = new Map();
  const byName: LinkBuckets = new Map();
  const byNameFold: LinkBuckets = new Map();
  for (const page of pages) {
    const key = pathKey(page.relativePath);
    addLink(byPath, key, page);
    addLink(byPathFold, key.toLowerCase(), page);
    const base = key.split('/').pop() ?? '';
    addLink(byName, base, page);
    addLink(byNameFold, base.toLowerCase(), page);
    addLink(byName, page.title, page);
    addLink(byNameFold, page.title.toLowerCase(), page);
    for (const alias of page.aliases) {
      addLink(byName, alias, page);
      addLink(byNameFold, alias.toLowerCase(), page);
    }
  }
  return { byPath, byPathFold, byName, byNameFold };
}

function decided(matches: readonly LinkIndexEntry[] | undefined): ResolvedTarget | null {
  if (!matches || matches.length === 0) return null;
  if (matches.length === 1) return { status: 'resolved', relativePath: matches[0]!.relativePath, kind: 'page' };
  return { status: 'ambiguous', paths: matches.map((page) => page.relativePath) };
}

/** Same answers as {@link resolveWikiTarget}, using buckets built once for the vault. */
export function resolveIndexed(target: string, index: LinkIndex, assets: readonly string[] = []): ResolvedTarget {
  const wanted = target.trim().replaceAll('\\', '/').replace(/\.md$/i, '');
  if (!wanted) return { status: 'missing' };
  const exact = decided(index.byPath.get(wanted));
  if (exact) return exact;
  const folded = decided(index.byPathFold.get(wanted.toLowerCase()));
  if (folded) return folded;
  const asset = assets.find((item) => item.replaceAll('\\', '/') === wanted || item.replaceAll('\\', '/').toLowerCase() === wanted.toLowerCase());
  if (asset) return { status: 'resolved', relativePath: asset, kind: 'asset' };
  if (ASSET_EXT.test(wanted)) return { status: 'missing' };
  const named = decided(index.byName.get(wanted));
  if (named) return named;
  const namedFold = decided(index.byNameFold.get(wanted.toLowerCase()));
  if (namedFold) return namedFold;
  return { status: 'missing' };
}

export type WikiLinkCandidate = {
  relativePath: string;
  title: string;
  /** Another page with the same file name, title, or alias. */
  reason: 'name';
};

export type WikiLinkInspection =
  | { status: 'exact'; relativePath: string }
  | { status: 'candidates'; candidates: WikiLinkCandidate[] }
  | { status: 'missing' };

function pageLabel(page: LinkIndexEntry): string {
  return page.title || pathKey(page.relativePath).split('/').pop() || page.relativePath;
}

/**
 * A link is exact when the target is the page path, or a bare name, ignoring letter case as Obsidian does.
 * A page with the same name in another folder stays a candidate, so the editor can offer a fix.
 */
export function inspectWikiLink(target: string, pages: readonly LinkIndexEntry[]): WikiLinkInspection {
  const wanted = target.trim().replaceAll('\\', '/').replace(/\.md$/i, '');
  if (!wanted) return { status: 'missing' };
  const wantedFold = wanted.toLowerCase();
  const candidate = (page: LinkIndexEntry): WikiLinkCandidate => ({
    relativePath: page.relativePath,
    title: pageLabel(page),
    reason: 'name',
  });
  const exact = pages.filter((page) => pathKey(page.relativePath) === wanted);
  const folded = exact.length ? exact : pages.filter((page) => pathKey(page.relativePath).toLowerCase() === wantedFold);
  if (folded.length === 1) return { status: 'exact', relativePath: folded[0]!.relativePath };
  if (folded.length > 1) return { status: 'candidates', candidates: folded.map(candidate) };

  if (!wanted.includes('/')) {
    const strict = pages.filter((page) => {
      const name = (pathKey(page.relativePath).split('/').pop() ?? '').toLowerCase();
      return name === wantedFold
        || page.title.toLowerCase() === wantedFold
        || page.aliases.some((alias) => alias.toLowerCase() === wantedFold);
    });
    if (strict.length === 1) return { status: 'exact', relativePath: strict[0]!.relativePath };
    if (strict.length > 1) return { status: 'candidates', candidates: strict.map(candidate) };
  }

  const seen = new Set<string>();
  const candidates: WikiLinkCandidate[] = [];
  const add = (page: LinkIndexEntry) => {
    const key = pathKey(page.relativePath).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(candidate(page));
  };
  const base = (wanted.split('/').pop() ?? wanted).toLowerCase();
  for (const page of pages) {
    const name = (pathKey(page.relativePath).split('/').pop() ?? '').toLowerCase();
    const names = [name, page.title.toLowerCase(), ...page.aliases.map((alias) => alias.toLowerCase())];
    if (names.includes(wantedFold) || (wanted.includes('/') && names.includes(base))) add(page);
  }
  if (candidates.length) return { status: 'candidates', candidates };
  return { status: 'missing' };
}

export type WikiResolution =
  | { kind: 'use'; relativePath: string; title: string; replacement: string }
  | { kind: 'create'; relativePath: string }
  | { kind: 'draft'; relativePath: string }
  | { kind: 'unlink'; text: string };

function sameVaultPath(left: string, right: string): boolean {
  const key = (value: string) => value.trim().replaceAll('\\', '/').replace(/\.md$/i, '').toLowerCase();
  return key(left) === key(right);
}

/**
 * Ways to clear a wiki link that is not an exact page.
 * Creating or drafting is omitted when that path is already a page.
 */
export function wikiResolutions(raw: string, sourcePath: string, pages: readonly LinkIndexEntry[]): WikiResolution[] {
  const link = parseWikiLinks(raw)[0];
  if (!link) return [];
  const inspection = inspectWikiLink(link.target, pages);
  if (inspection.status === 'exact') return [];
  const resolutions: WikiResolution[] = [];
  if (inspection.status === 'candidates') {
    for (const page of inspection.candidates) {
      resolutions.push({
        kind: 'use',
        relativePath: page.relativePath,
        title: page.title,
        replacement: renderWikiLink(page.relativePath.replace(/\.md$/i, ''), link),
      });
    }
  }
  const created = potentialNotePath(sourcePath || link.target, link.target);
  const collides = created != null && pages.some((page) => sameVaultPath(page.relativePath, created));
  if (created && !collides) {
    resolutions.push({ kind: 'create', relativePath: created });
    resolutions.push({ kind: 'draft', relativePath: created });
  }
  const words = (link.alias ?? link.target).trim() || link.target;
  resolutions.push({ kind: 'unlink', text: words });
  return resolutions;
}

export function canonicalTarget(relativePath: string, pages: readonly LinkIndexEntry[]): string {
  const key = pathKey(relativePath);
  const base = key.split('/').pop() ?? key;
  const same = pages.filter((page) => (pathKey(page.relativePath).split('/').pop() ?? '').toLowerCase() === base.toLowerCase());
  return same.length === 1 ? base : key;
}

export function renderWikiLink(target: string, link: Pick<WikiLink, 'heading' | 'block' | 'alias' | 'kind'>): string {
  const anchor = link.block ? `#^${link.block}` : link.heading ? `#${link.heading}` : '';
  const body = `${target}${anchor}`;
  const inner = link.alias ? `${body}|${link.alias}` : body;
  return `${link.kind === 'embed' ? '!' : ''}[[${inner}]]`;
}

export function rewriteLinksForRename(markdown: string, fromPath: string, toPath: string, pages: readonly LinkIndexEntry[]): string {
  const links = parseWikiLinks(markdown);
  let next = markdown;
  for (const link of [...links].reverse()) {
    const resolved = resolveWikiTarget(link.target, pages);
    if (resolved.status !== 'resolved' || resolved.relativePath !== fromPath) continue;
    const updated = pages.map((page) => page.relativePath === fromPath ? { ...page, relativePath: toPath } : page);
    const replacement = renderWikiLink(canonicalTarget(toPath, updated), link);
    next = next.slice(0, link.start) + replacement + next.slice(link.end);
  }
  return next;
}

export function headingsIn(markdown: string): string[] {
  return markdown.split(/\r?\n/).flatMap((line) => {
    const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    return match ? [match[2]!] : [];
  });
}

export function hasBlock(markdown: string, blockId: string): boolean {
  return new RegExp(`(?:^|\\s)\\^${blockId}\\s*$`, 'm').test(markdown);
}

export function unresolvedLinks(markdown: string, pages: readonly LinkIndexEntry[], assets: readonly string[] = []): WikiLink[] {
  return parseWikiLinks(markdown).filter((link) => resolveWikiTarget(link.target, pages, assets).status !== 'resolved');
}

export type ObsidianSpanKind = 'wikilink' | 'embed' | 'tag' | 'highlight' | 'comment' | 'callout' | 'block-id';

export type ObsidianSpan = {
  kind: ObsidianSpanKind;
  start: number;
  end: number;
  /** Set for wiki links and embeds. */
  status?: ResolvedTarget['status'];
};

function displayStatus(target: string, index: LinkIndex, assets: readonly string[]): ResolvedTarget['status'] {
  return resolveIndexed(target, index, assets).status === 'resolved' ? 'resolved' : 'missing';
}

/**
 * Obsidian tokens outside fenced and inline code.
 * A wiki link is resolved only when its target is an exact page path. A near match stays unresolved so the editor can offer that page.
 */
export function obsidianSpans(markdown: string, pages: readonly LinkIndexEntry[] = [], assets: readonly string[] = []): ObsidianSpan[] {
  const links = parseWikiLinks(markdown);
  const indexed = indexLinks(pages);
  const spans: ObsidianSpan[] = links.map((link) => ({
    kind: link.kind === 'embed' ? 'embed' as const : 'wikilink' as const,
    start: link.start,
    end: link.end,
    status: displayStatus(link.target, indexed, assets),
  }));

  let index = 0;
  let fence: string | null = null;
  while (index < markdown.length) {
    if (fence) {
      if (lineStart(markdown, index) && markdown.startsWith(fence, index)) {
        const lineEnd = markdown.indexOf('\n', index);
        index = lineEnd < 0 ? markdown.length : lineEnd + 1;
        fence = null;
        continue;
      }
      index += 1;
      continue;
    }
    if (lineStart(markdown, index) && markdown.startsWith('```', index)) {
      const lineEnd = markdown.indexOf('\n', index);
      const marker = markdown.slice(index, lineEnd < 0 ? markdown.length : lineEnd);
      fence = /^`{3,}/.exec(marker)?.[0] ?? '```';
      index = lineEnd < 0 ? markdown.length : lineEnd + 1;
      continue;
    }
    if (markdown[index] === '`') {
      const close = markdown.indexOf('`', index + 1);
      index = close < 0 ? markdown.length : close + 1;
      continue;
    }
    const covering = links.find((link) => index >= link.start && index < link.end);
    if (covering) {
      index = covering.end;
      continue;
    }
    if (markdown.startsWith('%%', index)) {
      const close = markdown.indexOf('%%', index + 2);
      if (close > index + 2 && !links.some((link) => link.start > index && link.start < close + 2)) {
        spans.push({ kind: 'comment', start: index, end: close + 2 });
        index = close + 2;
        continue;
      }
    }
    if (markdown.startsWith('==', index)) {
      const close = markdown.indexOf('==', index + 2);
      const inner = close > index + 2 ? markdown.slice(index + 2, close) : '';
      if (close > index + 2 && !inner.includes('\n') && !links.some((link) => link.start > index && link.start < close + 2)) {
        spans.push({ kind: 'highlight', start: index, end: close + 2 });
        index = close + 2;
        continue;
      }
    }
    if (lineStart(markdown, index)) {
      const rest = markdown.slice(index);
      const quoted = /^> ?(\[![A-Za-z][\w-]*\])/.exec(rest);
      if (quoted?.[1]) {
        const marker = quoted[1];
        const start = index + quoted[0].length - marker.length;
        spans.push({ kind: 'callout', start, end: start + marker.length });
        index = start + marker.length;
        continue;
      }
      const bare = /^(\[![A-Za-z][\w-]*\])/.exec(rest);
      if (bare?.[1]) {
        spans.push({ kind: 'callout', start: index, end: index + bare[1].length });
        index += bare[1].length;
        continue;
      }
    }
    if (markdown[index] === '#' && (index === 0 || /[\s(\[{>"']/.test(markdown[index - 1] ?? ''))) {
      const match = /^#[A-Za-z][A-Za-z0-9_/-]*/.exec(markdown.slice(index));
      if (match) {
        spans.push({ kind: 'tag', start: index, end: index + match[0].length });
        index += match[0].length;
        continue;
      }
    }
    if (markdown[index] === '^' && (index === 0 || /\s/.test(markdown[index - 1] ?? ''))) {
      const match = /^\^[A-Za-z][A-Za-z0-9-]*/.exec(markdown.slice(index));
      const next = markdown[index + (match?.[0].length ?? 0)];
      if (match && (next == null || next === '\n' || next === '\r')) {
        spans.push({ kind: 'block-id', start: index, end: index + match[0].length });
        index += match[0].length;
        continue;
      }
    }
    index += 1;
  }

  spans.sort((a, b) => a.start - b.start || a.end - b.end);
  return spans;
}

const BINARY_EXT = /\.(png|jpe?g|gif|webp|svg|pdf)$/i;

export type PotentialPage = {
  relativePath: string;
  title: string;
  linkedFrom: string[];
};

function safeSegment(segment: string): string | null {
  const name = segment.trim().replace(/\.md$/i, '');
  if (!name || name === '.' || name === '..' || name.startsWith('.') || /[<>:"|?*]/.test(name)) return null;
  return name;
}

/** Where a missing `[[target]]` would be created. A bare name sits beside the note that links it. */
export function potentialNotePath(sourcePath: string, target: string): string | null {
  const cleaned = target.trim().replaceAll('\\', '/');
  if (!cleaned || BINARY_EXT.test(cleaned)) return null;
  const parts = cleaned.replace(/\.md$/i, '').split('/');
  const names: string[] = [];
  for (const part of parts) {
    const name = safeSegment(part);
    if (!name) return null;
    names.push(name);
  }
  const file = `${names[names.length - 1]}.md`;
  if (names.length > 1) return `${names.slice(0, -1).join('/')}/${file}`;
  const folder = sourcePath.replaceAll('\\', '/').split('/').slice(0, -1).join('/');
  return folder ? `${folder}/${file}` : file;
}

/** Missing wiki links, one row per path, so the tree can offer to create them. */
export function potentialPages(pages: readonly { relativePath: string; title: string; markdown: string; aliases?: string[] }[]): PotentialPage[] {
  const index: LinkIndexEntry[] = pages.map((page) => ({
    relativePath: page.relativePath,
    title: page.title,
    aliases: page.aliases ?? [],
  }));
  const indexed = indexLinks(index);
  const found = new Map<string, PotentialPage>();
  for (const page of pages) {
    for (const link of parseWikiLinks(page.markdown)) {
      if (resolveIndexed(link.target, indexed).status !== 'missing') continue;
      const relativePath = potentialNotePath(page.relativePath, link.target);
      if (!relativePath) continue;
      const key = pathKey(relativePath).toLowerCase();
      if (indexed.byPathFold.has(key)) continue;
      const existing = found.get(key);
      if (existing) {
        if (!existing.linkedFrom.includes(page.relativePath)) existing.linkedFrom.push(page.relativePath);
        continue;
      }
      const title = relativePath.split('/').pop()?.replace(/\.md$/i, '') ?? relativePath;
      found.set(key, { relativePath, title, linkedFrom: [page.relativePath] });
    }
  }
  return [...found.values()].sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

export function noteMarkdown(title: string): string {
  const safe = title.replace(/\r?\n/g, ' ').trim() || 'Untitled';
  const yaml = /[:#&*!|>%@`"]/.test(safe) ? JSON.stringify(safe) : safe;
  return `---\ntitle: ${yaml}\nscope: organization\n---\n\n# ${safe}\n`;
}

/** Relative Markdown links stay as links. Remote URLs are left untouched. */
export function relativeMarkdownLinks(markdown: string): string[] {
  const links: string[] = [];
  const pattern = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of markdown.matchAll(pattern)) {
    const href = match[1];
    if (!href || /^(?:[a-z]+:|\/\/)/i.test(href)) continue;
    links.push(href);
  }
  return links;
}

/** Turn vault syntax into Markdown the existing preview can render. Missing targets stay visible. */
export function preprocessWikiMarkdown(markdown: string, pages: readonly LinkIndexEntry[], assets: readonly string[] = []): string {
  let next = markdown;
  for (const link of [...parseWikiLinks(next)].reverse()) {
    const resolved = resolveWikiTarget(link.target, pages, assets);
    const label = link.alias ?? link.target;
    let replacement = label;
    if (link.kind === 'embed') {
      if (resolved.status === 'resolved' && resolved.kind === 'asset') replacement = `![${label}](${resolved.relativePath})`;
      else if (resolved.status === 'resolved') {
        const excerpt = pages.find((page) => page.relativePath === resolved.relativePath)?.excerpt?.trim();
        replacement = excerpt ? `> ${excerpt}` : `> Embedded from ${resolved.relativePath}`;
      }
      else if (resolved.status === 'ambiguous') replacement = `> Ambiguous embed ${label}: ${resolved.paths.join(', ')}`;
      else replacement = `> Missing embed ${label}`;
    } else if (resolved.status === 'resolved') {
      replacement = `[${label}](#/wiki?page=${encodeURIComponent(resolved.relativePath)})`;
    } else if (resolved.status === 'ambiguous') {
      replacement = `${label} (ambiguous: ${resolved.paths.join(', ')})`;
    } else {
      replacement = `${label} (missing)`;
    }
    next = next.slice(0, link.start) + replacement + next.slice(link.end);
  }
  return next.replace(/^> \[!(\w+)\]\s*(.*)$/gm, '> **$1:** $2');
}
