import { sourceTextFromBytes } from '../search/extractText.js';

export type ExtractedDocument = {
  text: string;
  mediaType: string;
  locators: Array<{ kind: string; label: string; page?: number; start?: number; end?: number }>;
};

const TEXT_EXT = new Set(['md', 'markdown', 'txt', 'text', 'html', 'htm']);

function extension(filename: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(filename);
  return match?.[1]?.toLowerCase() ?? '';
}

function htmlToText(html: string): { text: string; locators: ExtractedDocument['locators'] } {
  const locators: ExtractedDocument['locators'] = [];
  const sections = html.split(/<h[1-3][^>]*>/i);
  const headings = [...html.matchAll(/<h[1-3][^>]*>(.*?)<\/h[1-3]>/gi)].map((match) => match[1]!.replace(/<[^>]+>/g, ''));
  const chunks = sections.map((section, index) => {
    const text = section.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const start = locators.reduce((sum, item) => sum + (item.end ?? 0), 0);
    locators.push({ kind: 'section', label: headings[index - 1] ?? 'Document', start, end: start + text.length });
    return text;
  });
  return { text: chunks.filter(Boolean).join('\n\n'), locators };
}

export async function extractDocument(input: {
  filename: string;
  bytes: Buffer;
  extractPdf?: (bytes: Buffer) => Promise<ExtractedDocument>;
  extractDocx?: (bytes: Buffer) => Promise<ExtractedDocument>;
}): Promise<ExtractedDocument | { ok: false; message: string }> {
  const reused = sourceTextFromBytes(input.filename, input.bytes);
  if (reused !== null) {
    const lines = reused.split(/\r?\n/);
    return {
      text: reused,
      mediaType: 'text/plain',
      locators: [{ kind: 'line', label: 'document', start: 1, end: lines.length }],
    };
  }
  const ext = extension(input.filename);
  if (TEXT_EXT.has(ext) || input.filename.endsWith('.md')) {
    const raw = input.bytes.toString('utf8');
    if (ext === 'html' || ext === 'htm') {
      const converted = htmlToText(raw);
      return { text: converted.text, mediaType: 'text/html', locators: converted.locators };
    }
    const lines = raw.split(/\r?\n/);
    return {
      text: raw,
      mediaType: 'text/plain',
      locators: [{ kind: 'line', label: 'document', start: 1, end: lines.length }],
    };
  }
  if (ext === 'pdf') {
    const extractor = input.extractPdf ?? extractPdf;
    try {
      return await extractor(input.bytes);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'PDF text could not be extracted.' };
    }
  }
  if (ext === 'docx') {
    const extractor = input.extractDocx ?? extractDocx;
    try {
      return await extractor(input.bytes);
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'DOCX text could not be extracted.' };
    }
  }
  return { ok: false, message: `${input.filename} is not a supported text, PDF, or DOCX source.` };
}

export async function extractPdf(bytes: Buffer): Promise<ExtractedDocument> {
  const unpdf = await import('unpdf');
  const extracted = await unpdf.extractText(new Uint8Array(bytes), { mergePages: false });
  const pages = extracted.text;
  const locators = pages.map((page, index) => ({ kind: 'page', label: `page ${index + 1}`, page: index + 1 }));
  return { text: pages.join('\n\f\n'), mediaType: 'application/pdf', locators };
}

export async function extractDocx(bytes: Buffer): Promise<ExtractedDocument> {
  const mammoth = await import('mammoth') as {
    extractRawText: (input: { buffer: Buffer }) => Promise<{ value: string }>;
  };
  const result = await mammoth.extractRawText({ buffer: bytes });
  const lines = result.value.split(/\r?\n/);
  return {
    text: result.value,
    mediaType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    locators: [{ kind: 'line', label: 'document', start: 1, end: Math.max(lines.length, 1) }],
  };
}

export function isUnreadable(result: ExtractedDocument | { ok: false; message: string }): result is { ok: false; message: string } {
  return 'ok' in result && result.ok === false;
}
