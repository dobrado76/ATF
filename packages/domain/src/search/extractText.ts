import fs from 'node:fs';
import path from 'node:path';

const TEXT_EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.text', '.rst', '.json']);

/** Raw text for the same extensions extractText accepts. Structure is kept for wiki locators. */
export function sourceTextFromBytes(filename: string, bytes: Buffer): string | null {
  const ext = path.extname(filename).toLowerCase();
  if (!TEXT_EXTENSIONS.has(ext)) return null;
  return bytes.toString('utf8');
}

/**
 * Source-content extraction pipeline (MVP: Markdown/text). Returns normalised plain text with
 * Markdown structure stripped, or null when the file is missing/binary/unsupported. PDF/DOCX are
 * out of scope for now and return null rather than failing.
 */
export function extractText(absolutePath: string): string | null {
  if (!fs.existsSync(absolutePath)) return null;
  let stat: fs.Stats;
  try {
    stat = fs.statSync(absolutePath);
  } catch {
    return null;
  }
  if (!stat.isFile()) return null;
  const ext = path.extname(absolutePath).toLowerCase();
  if (!TEXT_EXTENSIONS.has(ext)) return null;
  let raw: string;
  try {
    raw = fs.readFileSync(absolutePath, 'utf8');
  } catch {
    return null;
  }
  return normalizeMarkdown(raw);
}

export function normalizeMarkdown(input: string): string {
  return input
    .replace(/```[\s\S]*?```/g, ' ') // fenced code
    .replace(/`[^`]*`/g, ' ') // inline code
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ') // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links → text
    .replace(/^#{1,6}\s+/gm, '') // headings
    .replace(/[*_>#-]+/g, ' ') // markers
    .replace(/\s+/g, ' ')
    .trim();
}
