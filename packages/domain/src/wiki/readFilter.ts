/**
 * Browser-safe Wiki owner read/unread filter and key helpers.
 * Shared by Desktop WikiPage, Phone PhoneWiki, and domain readState storage.
 */

export type WikiReadFilter = 'all' | 'unread' | 'read';

export const WIKI_READ_FILTERS: readonly WikiReadFilter[] = ['all', 'unread', 'read'];

export function parseWikiReadFilter(value: unknown): WikiReadFilter {
  if (value === 'unread' || value === 'read' || value === 'all') return value;
  return 'all';
}

export function normalizeWikiPagePath(relativePath: string): string {
  return relativePath.replaceAll('\\', '/').replace(/^\/+/, '');
}

/**
 * Stable lookup key for owner read state:
 * prefers page frontmatter `id` when present, falling back to normalized vault-relative path.
 */
export function wikiPageReadKey(page: { id?: string; path?: string; relativePath?: string }): string {
  const rawId = typeof page.id === 'string' ? page.id.trim() : '';
  const rawPath = normalizeWikiPagePath(page.path ?? page.relativePath ?? '');
  if (!rawId) return rawPath;
  // When parsePage falls back to relativePath, normalize slashes consistently.
  return rawId.replaceAll('\\', '/').replace(/^\/+/, '');
}

/**
 * Filter wiki pages by owner read state.
 * Applied before text search so All / Unread / Read combines predictably with search and folder browse.
 */
export function filterWikiPagesByReadState<T extends { ownerRead?: boolean }>(
  pages: readonly T[],
  readFilter: WikiReadFilter,
): T[] {
  if (readFilter === 'all') return [...pages];
  if (readFilter === 'read') return pages.filter((page) => Boolean(page.ownerRead));
  return pages.filter((page) => !page.ownerRead);
}

export function countWikiReadState(
  pages: readonly { ownerRead?: boolean }[],
): { total: number; read: number; unread: number } {
  let read = 0;
  for (const page of pages) {
    if (page.ownerRead) read += 1;
  }
  return { total: pages.length, read, unread: pages.length - read };
}
