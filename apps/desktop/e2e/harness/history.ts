import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resultsRoot } from './env.js';

export type HistoryEntry = {
  runId: string;
  at: string;
  testId: string;
  title: string;
  file: string;
  tags: string[];
  status: string;
  durationMs: number;
  classification?: string;
  error?: string;
  signature?: string;
};

type SummaryLike = {
  runId: string;
  finishedAt: string;
  tests: Array<{
    id: string;
    title: string;
    file: string;
    tags: string[];
    status: string;
    durationMs: number;
    classification?: string;
    error?: string;
  }>;
};

export const historyFile = (): string => path.join(resultsRoot, 'history.jsonl');

/** Strip values that change between runs so the same failure hashes the same way. */
export function normaliseError(line: string): string {
  return line
    .replace(/[A-Za-z]:\\[^\s'"`]+|\/(?:[\w.-]+\/)+[\w.-]+/g, '<path>')
    .replace(/\b[A-Z]+-[0-9A-HJKMNP-TV-Z]{26}\b/g, '<id>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>')
    .replace(/\d+(\.\d+)?\s?(ms|s)\b/g, '<duration>')
    .replace(/\d+/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function errorSignature(testId: string, classification: string | undefined, error: string | undefined): string {
  return crypto
    .createHash('sha256')
    .update(`${testId}|${classification ?? ''}|${normaliseError(error ?? '')}`)
    .digest('hex')
    .slice(0, 16);
}

export function toHistoryEntries(summary: SummaryLike): HistoryEntry[] {
  return summary.tests.map((test) => ({
    runId: summary.runId,
    at: summary.finishedAt,
    testId: test.id,
    title: test.title,
    file: test.file,
    tags: test.tags,
    status: test.status,
    durationMs: test.durationMs,
    ...(test.classification
      ? { classification: test.classification, error: test.error, signature: errorSignature(test.id, test.classification, test.error) }
      : {}),
  }));
}

export function readHistory(file = historyFile()): HistoryEntry[] {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as HistoryEntry];
      } catch {
        return [];
      }
    });
}

/** Keep the newest `keepRuns` runs (CI6). */
export function pruneHistory(entries: readonly HistoryEntry[], keepRuns: number): HistoryEntry[] {
  const order: string[] = [];
  for (const entry of entries) if (!order.includes(entry.runId)) order.push(entry.runId);
  const kept = new Set(order.slice(-keepRuns));
  return entries.filter((entry) => kept.has(entry.runId));
}

export function appendHistory(summary: SummaryLike, file = historyFile()): void {
  const keep = Number(process.env.MMG_E2E_KEEP_HISTORY_RUNS ?? 200);
  const merged = pruneHistory([...readHistory(file), ...toHistoryEntries(summary)], keep);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, merged.map((entry) => JSON.stringify(entry)).join('\n') + (merged.length ? '\n' : ''), 'utf8');
}
