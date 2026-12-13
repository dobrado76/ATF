export type CitationLocator = {
  page?: number;
  section?: string;
  lines?: { start: number; end: number };
  span?: { start: number; end: number };
};

export type Citation = {
  marker: string;
  sourceId: string;
  revision: string;
  locator?: CitationLocator;
};

const FOOTNOTE = /^\[\^([^\]]+)\]:\s*source:([A-Za-z0-9_-]+)\s+revision:([a-f0-9]{64})(?:\s+locator:(\S.*?))?\s*$/gm;

export function parseLocator(raw: string | undefined): CitationLocator | undefined {
  if (!raw) return undefined;
  const locator: CitationLocator = {};
  for (const part of raw.split(';').map((item) => item.trim()).filter(Boolean)) {
    const page = /^page:(\d+)$/.exec(part);
    if (page) locator.page = Number(page[1]);
    const lines = /^lines:(\d+)-(\d+)$/.exec(part);
    if (lines) locator.lines = { start: Number(lines[1]), end: Number(lines[2]) };
    const span = /^span:(\d+)-(\d+)$/.exec(part);
    if (span) locator.span = { start: Number(span[1]), end: Number(span[2]) };
    const section = /^section:(.+)$/.exec(part);
    if (section) locator.section = section[1]!.replace(/^"|"$/g, '');
  }
  return Object.keys(locator).length ? locator : undefined;
}

export function formatLocator(locator: CitationLocator | undefined): string {
  if (!locator) return '';
  const parts: string[] = [];
  if (locator.page) parts.push(`page:${locator.page}`);
  if (locator.section) parts.push(`section:${locator.section.includes(' ') ? `"${locator.section}"` : locator.section}`);
  if (locator.lines) parts.push(`lines:${locator.lines.start}-${locator.lines.end}`);
  if (locator.span) parts.push(`span:${locator.span.start}-${locator.span.end}`);
  return parts.length ? ` locator:${parts.join(';')}` : '';
}

export function citationFootnote(citation: Citation): string {
  return `[^${citation.marker}]: source:${citation.sourceId} revision:${citation.revision}${formatLocator(citation.locator)}`;
}

export function parseCitations(markdown: string): Citation[] {
  const citations: Citation[] = [];
  for (const match of markdown.matchAll(FOOTNOTE)) {
    citations.push({
      marker: match[1]!,
      sourceId: match[2]!,
      revision: match[3]!,
      locator: parseLocator(match[4]),
    });
  }
  return citations;
}
