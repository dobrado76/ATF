/**
 * Safe sentence/clause chunking for OpenAI TTS synthesis.
 * Browser-safe: no Node imports.
 */

const SENTENCE_END = /[.!?…]["')\]]*\s+/;
const MAX_CHUNK = 220;
const MIN_CHUNK = 28;
const FIRST_CHUNK_MAX = 1800;
const NEXT_CHUNK_MAX = 1800;
const TRAILING_PUNCTUATION = /[.!?…,:;—–-]["')\]]*$/;

/**
 * Strip common Markdown formatting so TTS speaks natural prose instead of
 * reading punctuation, asterisks, backticks, or heading hashes.
 * Collapses newlines into natural sentence spacing so TTS does not insert
 * long paragraph-break silences between lines or bullets.
 */
export function stripMarkdownForSpeech(text: string): string {
  if (!text) return '';
  const stripped = text
    .replace(/\r\n?/g, '\n')
    // Remove fenced code block markers (keep inner text)
    .replace(/```[^\n]*\n?/g, '')
    // Images: ![alt](url) -> alt
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    // Links: [label](url) -> label
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // Inline code: `code` -> code
    .replace(/`([^`]+)`/g, '$1')
    // Horizontal rules
    .replace(/^\s*([-*_]){3,}\s*$/gm, '')
    // Headings: # Heading -> Heading
    .replace(/^\s*#{1,6}\s+/gm, '')
    // Blockquotes: > quote -> quote
    .replace(/^\s*>\s?/gm, '')
    // Bullet list markers: - item, * item, + item, • item -> item
    .replace(/^\s*[-*+•]\s+/gm, '')
    // Bold + italic: ***text*** or ___text___
    .replace(/\*\*\*([^*\n]+)\*\*\*/g, '$1')
    .replace(/(^|[^\w])___([^_\n]+)___(?=[^\w]|$)/g, '$1$2')
    // Bold: **text** or __text__
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/(^|[^\w])__([^_\n]+)__(?=[^\w]|$)/g, '$1$2')
    // Italic: *text* or _text_
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/(^|[^\w])_([^_\n]+)_(?=[^\w]|$)/g, '$1$2')
    // Strikethrough: ~~text~~
    .replace(/~~([^~\n]+)~~/g, '$1')
    // Collapse horizontal whitespace
    .replace(/[ \t]+/g, ' ');

  const lines = stripped
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return '';

  return lines
    .map((line, index) => {
      if (index < lines.length - 1 && !TRAILING_PUNCTUATION.test(line)) {
        return `${line}.`;
      }
      return line;
    })
    .join(' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export type SpeechChunkBuffer = {
  pending: string;
};

export function createSpeechChunkBuffer(): SpeechChunkBuffer {
  return { pending: '' };
}

export function pushSpeechDelta(buffer: SpeechChunkBuffer, delta: string): string[] {
  if (!delta) return [];
  buffer.pending += delta;
  return takeReadyChunks(buffer, false);
}

export function flushSpeechChunks(buffer: SpeechChunkBuffer): string[] {
  return takeReadyChunks(buffer, true);
}

function splitLongSegment(segment: string, maxLen: number): string[] {
  const out: string[] = [];
  let text = segment.trim();
  while (text.length > maxLen) {
    const slice = text.slice(0, maxLen);
    const splitAt = Math.max(
      slice.lastIndexOf(' '),
      slice.lastIndexOf(','),
      slice.lastIndexOf(';'),
    );
    const cut = splitAt >= MIN_CHUNK ? splitAt : maxLen;
    const part = text.slice(0, cut).trim();
    text = text.slice(cut).trim();
    if (part) out.push(part);
  }
  if (text) out.push(text);
  return out;
}

function splitIntoSentences(cleaned: string): string[] {
  const out: string[] = [];
  const lines = cleaned.split('\n');
  for (const rawLine of lines) {
    let text = rawLine.trim();
    while (text.length > 0) {
      const match = SENTENCE_END.exec(text);
      if (match && match.index !== undefined) {
        const end = match.index + match[0].length;
        const sentence = text.slice(0, end).trim();
        text = text.slice(end).trim();
        if (sentence) out.push(sentence);
        continue;
      }
      out.push(text);
      break;
    }
  }
  return out;
}

/**
 * Split a complete reply into natural, bounded chunks suitable for TTS.
 * Strips markdown and collapses newlines, keeping typical conversational
 * replies (up to ~1,800 chars) as one single continuous audio clip with
 * natural prosody. Only splits very long replies at sentence boundaries.
 */
export function splitSpeechChunks(text: string): string[] {
  const cleaned = stripMarkdownForSpeech(text);
  if (!cleaned) return [];
  if (cleaned.length <= FIRST_CHUNK_MAX) return [cleaned];

  const sentences = splitIntoSentences(cleaned);
  const chunks: string[] = [];
  let current = '';

  const pushSentence = (sentence: string) => {
    const limit = chunks.length === 0 ? FIRST_CHUNK_MAX : NEXT_CHUNK_MAX;
    if (!current) {
      if (sentence.length <= limit) {
        current = sentence;
      } else {
        const parts = splitLongSegment(sentence, limit);
        for (let i = 0; i < parts.length - 1; i += 1) {
          chunks.push(parts[i]!);
        }
        current = parts[parts.length - 1] ?? '';
      }
      return;
    }

    const candidate = `${current} ${sentence}`;
    if (candidate.length <= limit) {
      current = candidate;
      return;
    }

    chunks.push(current);
    current = '';
    pushSentence(sentence);
  };

  for (const sentence of sentences) {
    pushSentence(sentence);
  }
  if (current) chunks.push(current);
  return chunks;
}

function takeReadyChunks(buffer: SpeechChunkBuffer, flushAll: boolean): string[] {
  const out: string[] = [];
  let text = buffer.pending;

  while (text.length > 0) {
    const match = SENTENCE_END.exec(text);
    if (match && match.index !== undefined) {
      const end = match.index + match[0].length;
      const chunk = text.slice(0, end).trim();
      text = text.slice(end);
      if (chunk) out.push(chunk);
      continue;
    }

    const newline = text.indexOf('\n');
    if (newline >= 0 && newline + 1 >= MIN_CHUNK) {
      const chunk = text.slice(0, newline).trim();
      text = text.slice(newline + 1);
      if (chunk) out.push(chunk);
      continue;
    }

    if (text.length >= MAX_CHUNK) {
      const slice = text.slice(0, MAX_CHUNK);
      const splitAt = Math.max(
        slice.lastIndexOf(' '),
        slice.lastIndexOf(','),
        slice.lastIndexOf(';'),
      );
      const cut = splitAt >= MIN_CHUNK ? splitAt : MAX_CHUNK;
      const chunk = text.slice(0, cut).trim();
      text = text.slice(cut);
      if (chunk) out.push(chunk);
      continue;
    }

    break;
  }

  if (flushAll) {
    const rest = text.trim();
    if (rest) out.push(rest);
    buffer.pending = '';
    return out;
  }

  buffer.pending = text;
  return out;
}
