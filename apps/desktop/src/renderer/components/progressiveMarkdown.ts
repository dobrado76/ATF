import { parseWikiLinks } from '@mmg/domain/wiki/preview';

/** A page this size builds a nested editor per table cell and locks the window. */
const HEAVY_PIPE_LINES = 30;
const HEAVY_CHARS = 80_000;

export type ReadableBlock =
  | { kind: 'prose'; text: string }
  | { kind: 'table'; text: string };

export type InlineToken =
  | { kind: 'text'; text: string }
  | { kind: 'wiki'; target: string; heading?: string; alias?: string }
  | { kind: 'span'; title: string; text: string }
  | { kind: 'link'; label: string; href: string }
  | { kind: 'bold'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'anchor'; id: string };

export type ProsePiece =
  | { kind: 'anchor'; id: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'paragraph'; text: string };

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const SPAN = /<span title="([^"]*)">([\s\S]*?)<\/span>/g;
const ANCHOR = /<a id="([^"]+)"\s*\/>/g;
const LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;
const BARE_URL = /https?:\/\/[^\s<>()]+/g;
const BOLD = /\*\*([^*]+)\*\*/g;
const CODE = /`([^`\n]+)`/g;

export function isHeavyMarkdown(markdown: string): boolean {
  if (markdown.length >= HEAVY_CHARS) return true;
  let pipes = 0;
  let fence = false;
  for (const line of markdown.split('\n')) {
    if (FENCE.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence || !line.trimStart().startsWith('|')) continue;
    pipes += 1;
    if (pipes > HEAVY_PIPE_LINES) return true;
  }
  return false;
}

/** Front matter stays out of the reader. The source view still has it. */
export function markdownBody(markdown: string): string {
  const match = markdown.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  if (!match || match.index !== 0) return markdown;
  return markdown.slice(match[0].length);
}

export function splitReadableBlocks(markdown: string): ReadableBlock[] {
  const blocks: ReadableBlock[] = [];
  let prose: string[] = [];
  let table: string[] = [];
  let fence = false;
  const flushProse = () => {
    const text = prose.join('\n').trim();
    if (text) blocks.push({ kind: 'prose', text });
    prose = [];
  };
  const flushTable = () => {
    if (table.length > 0) blocks.push({ kind: 'table', text: table.join('\n') });
    table = [];
  };
  for (const line of markdown.split('\n')) {
    if (FENCE.test(line)) {
      fence = !fence;
      flushTable();
      prose.push(line);
      continue;
    }
    if (!fence && line.trimStart().startsWith('|')) {
      flushProse();
      table.push(line);
      continue;
    }
    flushTable();
    prose.push(line);
  }
  flushProse();
  flushTable();
  return blocks;
}

/** Split a table row on `|`, keeping `\|` inside the cell so a wiki alias survives. */
export function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const start = trimmed.startsWith('|') ? 1 : 0;
  const end = trimmed.endsWith('|') ? trimmed.length - 1 : trimmed.length;
  const cells: string[] = [];
  let current = '';
  for (let i = start; i < end; i += 1) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      current += '\\|';
      i += 1;
      continue;
    }
    if (trimmed[i] === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += trimmed[i];
  }
  cells.push(current.trim());
  return cells;
}

export function isSeparatorRow(cells: readonly string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s/g, '')));
}

export function unescapeMarkdown(text: string): string {
  return text.replace(/\\([\\|~[\]])/g, '$1');
}

function nextMatch(source: string, from: number, pattern: RegExp): { index: number; match: RegExpExecArray } | null {
  const local = new RegExp(pattern.source, 'g');
  local.lastIndex = from;
  const match = local.exec(source);
  if (!match || match.index < from) return null;
  return { index: match.index, match };
}

export function tokenizeInline(source: string): InlineToken[] {
  const wiki = parseWikiLinks(source);
  const tokens: InlineToken[] = [];
  let index = 0;
  while (index < source.length) {
    const wikiHit = wiki.find((link) => link.start >= index);
    const span = nextMatch(source, index, SPAN);
    const anchor = nextMatch(source, index, ANCHOR);
    const link = nextMatch(source, index, LINK);
    const bareUrl = nextMatch(source, index, BARE_URL);
    const bold = nextMatch(source, index, BOLD);
    const code = nextMatch(source, index, CODE);
    const candidates: Array<{ at: number; take: () => void }> = [];
    if (wikiHit) {
      candidates.push({
        at: wikiHit.start,
        take: () => {
          tokens.push({
            kind: 'wiki',
            target: wikiHit.target,
            ...(wikiHit.heading ? { heading: wikiHit.heading } : {}),
            ...(wikiHit.alias ? { alias: wikiHit.alias } : {}),
          });
          index = wikiHit.end;
        },
      });
    }
    if (span) {
      candidates.push({
        at: span.index,
        take: () => {
          tokens.push({ kind: 'span', title: span.match[1] ?? '', text: span.match[2] ?? '' });
          index = span.index + span.match[0].length;
        },
      });
    }
    if (anchor) {
      candidates.push({
        at: anchor.index,
        take: () => {
          tokens.push({ kind: 'anchor', id: anchor.match[1] ?? '' });
          index = anchor.index + anchor.match[0].length;
        },
      });
    }
    if (link) {
      candidates.push({
        at: link.index,
        take: () => {
          tokens.push({ kind: 'link', label: link.match[1] ?? '', href: link.match[2] ?? '' });
          index = link.index + link.match[0].length;
        },
      });
    }
    if (bareUrl) {
      candidates.push({
        at: bareUrl.index,
        take: () => {
          const raw = bareUrl.match[0] ?? '';
          const cleaned = raw.replace(/[.,;:!?)\]]+$/, '');
          const href = cleaned || raw;
          tokens.push({ kind: 'link', label: href, href });
          index = bareUrl.index + href.length;
        },
      });
    }
    if (bold) {
      candidates.push({
        at: bold.index,
        take: () => {
          tokens.push({ kind: 'bold', text: bold.match[1] ?? '' });
          index = bold.index + bold.match[0].length;
        },
      });
    }
    if (code) {
      candidates.push({
        at: code.index,
        take: () => {
          tokens.push({ kind: 'code', text: code.match[1] ?? '' });
          index = code.index + code.match[0].length;
        },
      });
    }
    if (candidates.length === 0) {
      tokens.push({ kind: 'text', text: unescapeMarkdown(source.slice(index)) });
      break;
    }
    candidates.sort((a, b) => a.at - b.at);
    const winner = candidates[0]!;
    if (winner.at > index) tokens.push({ kind: 'text', text: unescapeMarkdown(source.slice(index, winner.at)) });
    const before = index;
    winner.take();
    if (index <= before) index = before + 1;
  }
  return tokens;
}

function isStructural(line: string): boolean {
  return /^<a id="[^"]+"\s*\/>\s*$/.test(line.trim()) || /^(#{1,6})\s+/.test(line) || /^[-*]\s+/.test(line);
}

export function prosePieces(text: string): ProsePiece[] {
  const lines = text.split('\n');
  const pieces: ProsePiece[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (!line.trim()) {
      index += 1;
      continue;
    }
    const anchor = /^<a id="([^"]+)"\s*\/>\s*$/.exec(line.trim());
    if (anchor) {
      pieces.push({ kind: 'anchor', id: anchor[1] ?? '' });
      index += 1;
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      pieces.push({ kind: 'heading', level: heading[1]!.length, text: heading[2] ?? '' });
      index += 1;
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^[-*]\s+/.test(lines[index] ?? '')) {
        items.push((lines[index] ?? '').replace(/^[-*]\s+/, ''));
        index += 1;
      }
      pieces.push({ kind: 'list', items });
      continue;
    }
    const paragraph: string[] = [];
    while (index < lines.length && (lines[index] ?? '').trim() && !isStructural(lines[index] ?? '')) {
      paragraph.push(lines[index] ?? '');
      index += 1;
    }
    pieces.push({ kind: 'paragraph', text: paragraph.join(' ') });
  }
  return pieces;
}
