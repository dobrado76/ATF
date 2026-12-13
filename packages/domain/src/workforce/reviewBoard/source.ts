import { createHash } from 'node:crypto';
import type { ReviewContentType, ReviewMode, ReviewSource, SourceAnchor, SourceKind } from './types.js';

export type Paragraph = { index: number; text: string };
export type Segment = { index: number; title: string; paragraphs: Paragraph[] };

export function versionHash(text: string): string {
  return createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
}

/** Paragraphs are numbered from 1 in reading order. Headings count as paragraphs. */
export function paragraphsOf(text: string): Paragraph[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block, i) => ({ index: i + 1, text: block }));
}

const HEADING = /^(#{1,3}\s+\S.*|chapter\s+[\divxlc]+\b.*|part\s+[\divxlc]+\b.*|prologue\b.*|epilogue\b.*)$/i;

/** Chapters or sections, split at headings. Text without headings is one segment. */
export function segmentsOf(text: string): Segment[] {
  const paragraphs = paragraphsOf(text);
  const segments: Segment[] = [];
  for (const paragraph of paragraphs) {
    const heading = paragraph.text.split('\n')[0]!.trim();
    if (HEADING.test(heading) || !segments.length) {
      segments.push({ index: segments.length + 1, title: HEADING.test(heading) ? heading.replace(/^#+\s*/, '') : 'Opening', paragraphs: [] });
    }
    segments.at(-1)!.paragraphs.push(paragraph);
  }
  return segments;
}

export function describeSource(input: {
  kind: SourceKind;
  ref?: string;
  title: string;
  contentType: ReviewContentType;
  text: string;
  mediaDescription?: string;
  now: string;
}): ReviewSource {
  const segments = segmentsOf(input.text);
  return {
    kind: input.kind,
    ...(input.ref ? { ref: input.ref } : {}),
    title: input.title,
    contentType: input.contentType,
    versionHash: versionHash(input.text),
    chars: input.text.length,
    paragraphs: paragraphsOf(input.text).length,
    segments: segments.map((segment) => ({
      index: segment.index,
      title: segment.title,
      firstParagraph: segment.paragraphs[0]?.index ?? 0,
      lastParagraph: segment.paragraphs.at(-1)?.index ?? 0,
    })),
    ...(input.mediaDescription ? { mediaDescription: input.mediaDescription } : {}),
    capturedAt: input.now,
  };
}

/** Rough token estimate. Good enough for planning; budgets use reported usage. */
export const tokensOf = (text: string) => Math.ceil(text.length / 4);

export const MODE_LIMITS: Record<ReviewMode, { directTokens: number }> = {
  excerpt: { directTokens: 6000 },
  chapter: { directTokens: 14000 },
  multi_chapter: { directTokens: 14000 },
  full_manuscript: { directTokens: 14000 },
};

/**
 * How each hat will read. Short content is read in one pass. Longer content is read
 * segment by segment in order, keeping the hat's own notes; the final judgement then
 * comes from those notes, and the report says so.
 */
export function readingPlan(text: string, mode: ReviewMode, maxSegments: number): { passes: Segment[][]; hierarchical: boolean; skipped: number[] } {
  const segments = segmentsOf(text);
  const limit = MODE_LIMITS[mode].directTokens;
  if (tokensOf(text) <= limit || segments.length <= 1) return { passes: [segments], hierarchical: false, skipped: [] };
  const passes: Segment[][] = [];
  let current: Segment[] = [];
  let size = 0;
  for (const segment of segments) {
    const tokens = tokensOf(segment.paragraphs.map((item) => item.text).join('\n\n'));
    if (current.length && size + tokens > limit) {
      passes.push(current);
      current = [];
      size = 0;
    }
    current.push(segment);
    size += tokens;
  }
  if (current.length) passes.push(current);
  const kept = passes.slice(0, Math.max(1, maxSegments));
  const skipped = passes.slice(kept.length).flat().map((segment) => segment.index);
  return { passes: kept, hierarchical: true, skipped };
}

export function renderParagraphs(segments: Segment[]): string {
  return segments
    .flatMap((segment) => segment.paragraphs)
    .map((paragraph) => `[¶${paragraph.index}] ${paragraph.text}`)
    .join('\n\n');
}

const normalise = (text: string) => text
  .toLowerCase()
  .replace(/[\u2018\u2019\u02bc]/g, "'")
  .replace(/[\u201c\u201d]/g, '"')
  .replace(/[\u2013\u2014]/g, '-')
  .replace(/\s+/g, ' ')
  .trim();

/**
 * An anchor is verified when its paragraph exists in what the hat was shown and, if it
 * quotes, the quote appears there (allowing one paragraph either side for drift).
 * Unverified anchors are dropped from findings, never silently trusted.
 */
export function verifyAnchor(anchor: SourceAnchor | undefined, paragraphs: Paragraph[], shown: Set<number>): boolean {
  if (!anchor) return false;
  if (!Number.isInteger(anchor.paragraph) || !shown.has(anchor.paragraph)) return false;
  if (!anchor.excerpt?.trim()) return true;
  const quote = normalise(anchor.excerpt).replace(/^["'…. ]+|["'…. ]+$/g, '');
  if (quote.length < 3) return true;
  return paragraphs
    .filter((item) => Math.abs(item.index - anchor.paragraph) <= 1 && shown.has(item.index))
    .some((item) => normalise(item.text).includes(quote));
}
