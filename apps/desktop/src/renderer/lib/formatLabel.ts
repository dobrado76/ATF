/** Display enum-like values with first letter capitalized (underscores → spaces). */
export function formatLabel(value: string | null | undefined): string {
  if (value == null || value === '') return '—';
  const spaced = value.replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Entity type labels: IP stays all-caps; Wiki/Blog types use friendly names; others title-case. */
export function formatEntityType(value: string | null | undefined): string {
  if (value == null || value === '') return '—';
  const lower = value.toLowerCase();
  if (lower === 'ip') return 'IP';
  if (lower === 'wiki_page') return 'Wiki page';
  if (lower === 'journal_article') return 'Blog article';
  return formatLabel(value);
}
