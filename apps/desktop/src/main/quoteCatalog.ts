import path from 'node:path';

export type QuoteEntry = {
  quote: string;
  author: string;
  source?: string;
};

/** Library file that replaces the shipped quote catalog when it contains quotes. */
export function libraryQuotesPath(libraryRoot: string): string {
  return path.join(libraryRoot, 'motivation', 'quotes.json');
}

export function parseQuoteCatalog(raw: unknown): QuoteEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row): QuoteEntry | null => {
      if (!row || typeof row !== 'object') return null;
      const quote = (row as { quote?: unknown }).quote;
      const author = (row as { author?: unknown }).author;
      const source = (row as { source?: unknown }).source;
      if (typeof quote !== 'string' || !quote.trim()) return null;
      return {
        quote: quote.trim(),
        author: typeof author === 'string' && author.trim() ? author.trim() : 'Unknown',
        source: typeof source === 'string' && source.trim() ? source.trim() : undefined,
      };
    })
    .filter((entry): entry is QuoteEntry => entry != null);
}

/**
 * A library catalog with at least one quote replaces the shipped catalog.
 * A missing, empty, or unreadable library file leaves the shipped catalog in place.
 */
export function chooseQuoteCatalog(input: {
  libraryQuotes: QuoteEntry[] | null;
  bundledQuotes: QuoteEntry[];
}): { quotes: QuoteEntry[]; origin: 'library' | 'bundled' } {
  if (input.libraryQuotes && input.libraryQuotes.length > 0) {
    return { quotes: input.libraryQuotes, origin: 'library' };
  }
  return { quotes: input.bundledQuotes, origin: 'bundled' };
}
