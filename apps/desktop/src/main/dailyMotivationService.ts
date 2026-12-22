import { app } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DailyMotivationQuoteDto } from '../shared/contracts.js';
import { libraryService } from './libraryService.js';
import { chooseQuoteCatalog, libraryQuotesPath, parseQuoteCatalog, type QuoteEntry } from './quoteCatalog.js';
import { renameSyncWithRetry } from '@mmg/domain';

type CacheEntry = { dayKey: string; catalogKey: string; quote: DailyMotivationQuoteDto };
let cache: CacheEntry | null = null;

function quoteId(entry: QuoteEntry): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([entry.quote, entry.author, entry.source ?? '']))
    .digest('hex')
    .slice(0, 24);
}

function deletedQuotesPath(): string {
  return path.join(app.getPath('userData'), 'motivation', 'deleted-quotes.json');
}

function loadDeletedQuoteIds(): Set<string> {
  const file = deletedQuotesPath();
  if (!fs.existsSync(file)) return new Set();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!Array.isArray(raw)) return new Set();
    return new Set(raw.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

function saveDeletedQuoteIds(ids: Set<string>): void {
  const file = deletedQuotesPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify([...ids].sort(), null, 2)}\n`, 'utf8');
  try {
    renameSyncWithRetry(temp, file);
  } catch {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    renameSyncWithRetry(temp, file);
  }
}

function todayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Local calendar days since Unix epoch — advances once per day, wraps via modulo. */
export function calendarDayIndex(date = new Date()): number {
  const localMidnight = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.floor(localMidnight.getTime() / 86_400_000);
}

export function pickQuoteIndex(length: number, date = new Date()): number {
  if (length <= 0) return 0;
  const day = calendarDayIndex(date);
  return ((day % length) + length) % length;
}

function resolveBundledQuotesPath(): string | null {
  const mainDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(mainDir, '../../resources/motivation/quotes.json'),
    path.join(process.cwd(), 'resources/motivation/quotes.json'),
    path.join(process.cwd(), 'apps/desktop/resources/motivation/quotes.json'),
    path.join(app.getAppPath(), 'resources/motivation/quotes.json'),
    path.join(process.resourcesPath, 'motivation/quotes.json'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function loadQuoteFile(file: string): QuoteEntry[] {
  try {
    return parseQuoteCatalog(JSON.parse(fs.readFileSync(file, 'utf8')) as unknown);
  } catch {
    return [];
  }
}

function activeCatalog(): { quotes: QuoteEntry[]; origin: 'library' | 'bundled'; key: string } {
  const root = libraryService.getRoot();
  if (root) {
    const file = libraryQuotesPath(root);
    if (fs.existsSync(file)) {
      const libraryQuotes = loadQuoteFile(file);
      const chosen = chooseQuoteCatalog({ libraryQuotes, bundledQuotes: [] });
      if (chosen.origin === 'library') return { quotes: chosen.quotes, origin: 'library', key: file };
    }
  }
  const bundled = resolveBundledQuotesPath();
  return {
    quotes: bundled ? loadQuoteFile(bundled) : [],
    origin: 'bundled',
    key: bundled ?? 'missing',
  };
}

function fallbackQuote(message?: string): DailyMotivationQuoteDto {
  return {
    id: null,
    ok: true,
    text: 'The secret of getting ahead is getting started.',
    author: 'Mark Twain',
    work: null,
    source: 'fallback',
    dayKey: todayKey(),
    fetchedAt: new Date().toISOString(),
    attributionLabel: 'Fallback',
    attributionUrl: null,
    message,
  };
}

/**
 * Quote of the day. The open library's motivation/quotes.json replaces the
 * shipped catalog when that file contains at least one quote.
 * Index = calendar day since epoch modulo list length (wraps).
 * Pass refresh to re-read the catalog (e.g. when opening Global Tracker).
 */
export async function getDailyMotivationQuote(opts?: {
  refresh?: boolean;
}): Promise<DailyMotivationQuoteDto> {
  const dayKey = todayKey();
  const catalog = activeCatalog();
  if (!opts?.refresh && cache && cache.dayKey === dayKey && cache.catalogKey === catalog.key) {
    return cache.quote;
  }

  const deleted = loadDeletedQuoteIds();
  const quotes = catalog.quotes.filter((entry) => !deleted.has(quoteId(entry)));
  if (quotes.length === 0) {
    const missing = fallbackQuote('Quote catalog missing or empty.');
    cache = { dayKey, catalogKey: catalog.key, quote: missing };
    return missing;
  }

  const index = pickQuoteIndex(quotes.length);
  const entry = quotes[index]!;
  const quote: DailyMotivationQuoteDto = {
    id: quoteId(entry),
    ok: true,
    text: entry.quote,
    author: entry.author,
    work: entry.source ?? null,
    source: 'library',
    dayKey,
    fetchedAt: new Date().toISOString(),
    attributionLabel: catalog.origin === 'library' ? 'Library quotes' : 'Quote catalog',
    attributionUrl: null,
  };
  cache = { dayKey, catalogKey: catalog.key, quote };
  return quote;
}

/** Permanently hide a quote from the active catalog, then return the next quote for today. */
export async function deleteDailyMotivationQuote(id: string): Promise<DailyMotivationQuoteDto> {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new Error('Invalid quote identifier');
  const exists = activeCatalog().quotes.some((entry) => quoteId(entry) === id);
  if (!exists) throw new Error('Quote not found');

  const deleted = loadDeletedQuoteIds();
  deleted.add(id);
  saveDeletedQuoteIds(deleted);
  cache = null;
  return getDailyMotivationQuote({ refresh: true });
}
