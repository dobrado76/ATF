import { parseWikiLinks, type WikiLink } from '@mmg/domain/wiki/preview';

const MARKDOWN_LINK = /!?\[([^\]\n]*)\]\(([^)\s]+)\)/g;

export function headingSlug(text: string): string {
  return text.trim().toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-');
}

export function wikiLinkAt(text: string, pos: number): WikiLink | null {
  return parseWikiLinks(text).find((link) => pos >= link.start && pos < link.end) ?? null;
}

export function markdownLinkAt(text: string, pos: number): { href: string; from: number; to: number } | null {
  const re = new RegExp(MARKDOWN_LINK.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const from = match.index;
    const to = from + match[0].length;
    if (pos >= from && pos < to) return { href: match[2] ?? '', from, to };
    if (match[0].length === 0) re.lastIndex += 1;
  }
  return null;
}

/** Offset of a same-file hash: an id attribute, then a heading with that slug. */
export function sourceOffsetForHash(text: string, id: string): number {
  let decoded = id;
  try {
    decoded = decodeURIComponent(id);
  } catch {
    decoded = id;
  }
  decoded = decoded.replace(/^#/, '');
  const wanted = decoded.toLowerCase();
  for (const pattern of [`id="${decoded}"`, `id='${decoded}'`]) {
    const at = text.indexOf(pattern);
    if (at >= 0) return at;
  }
  const lines = text.split('\n');
  let offset = 0;
  for (const line of lines) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const title = heading[2] ?? '';
      if (headingSlug(title) === wanted || title.trim().toLowerCase() === wanted) return offset;
    }
    offset += line.length + 1;
  }
  return -1;
}

export function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href);
}
