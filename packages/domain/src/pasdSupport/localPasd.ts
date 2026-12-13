import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PasdOfflineHit } from './types.js';

export function sha256File(filePath: string): { hash: string; bytes: number; text: string } {
  const text = fs.readFileSync(filePath, 'utf8');
  const hash = createHash('sha256').update(text, 'utf8').digest('hex');
  return { hash, bytes: Buffer.byteLength(text, 'utf8'), text };
}

export function extractDocumentVersionHint(text: string): string | undefined {
  const m = text.match(/Document version:\s*\*\*([^*]+)\*\*/i)
    || text.match(/Document version:\s*([^\n]+)/i);
  return m?.[1]?.trim();
}

/** Resolve AI-SUPPORT.md from common MCC layouts. */
export function resolvePasdDocumentPath(candidates: string[]): string | null {
  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) return resolved;
  }
  return null;
}

export function defaultPasdCandidates(cwd = process.cwd(), appPath?: string): string[] {
  const roots = [cwd, appPath].filter(Boolean) as string[];
  const out: string[] = [];
  for (const root of roots) {
    out.push(path.join(root, 'AI-SUPPORT.md'));
    out.push(path.join(root, 'ai-support.md'));
    out.push(path.join(root, '..', 'AI-SUPPORT.md'));
    out.push(path.join(root, '..', '..', 'AI-SUPPORT.md'));
  }
  if (process.env.MCC_PASD_PATH) out.unshift(process.env.MCC_PASD_PATH);
  return out;
}

/** CPU-only lexical section search — offline fallback, not a RAG engine. */
export function searchPasdOffline(text: string, query: string, limit = 5): PasdOfflineHit[] {
  const lines = text.split(/\r?\n/);
  const terms = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);
  if (!terms.length) return [];

  const sections: Array<{ heading: string; start: number; end: number }> = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (/^#{1,3}\s+/.test(lines[i]!)) {
      sections.push({ heading: lines[i]!.replace(/^#+\s+/, '').trim(), start: i, end: lines.length });
    }
  }
  for (let i = 0; i < sections.length - 1; i += 1) {
    sections[i]!.end = sections[i + 1]!.start;
  }

  const scored = sections.map((section) => {
    const body = lines.slice(section.start, section.end).join('\n').toLowerCase();
    let score = 0;
    for (const term of terms) {
      if (section.heading.toLowerCase().includes(term)) score += 8;
      if (body.includes(term)) score += 2;
    }
    const excerpt = lines.slice(section.start, Math.min(section.end, section.start + 12)).join('\n').trim();
    return { section, score, excerpt };
  }).filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.section.start - b.section.start)
    .slice(0, limit);

  return scored.map((row) => ({
    heading: row.section.heading,
    excerpt: row.excerpt.slice(0, 900),
    startLine: row.section.start + 1,
  }));
}
