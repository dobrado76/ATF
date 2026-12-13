export type TextMatch = { from: number; to: number };

/** Literal matches. An empty query matches nothing. */
export function findMatches(text: string, query: string, matchCase: boolean): TextMatch[] {
  if (!query) return [];
  const haystack = matchCase ? text : text.toLowerCase();
  const needle = matchCase ? query : query.toLowerCase();
  const matches: TextMatch[] = [];
  let index = 0;
  while (index <= haystack.length) {
    const found = haystack.indexOf(needle, index);
    if (found < 0) break;
    matches.push({ from: found, to: found + needle.length });
    index = found + needle.length;
  }
  return matches;
}

/** One replacement. The returned range is the inserted text, so the next search can start after it. */
export function replaceOne(
  text: string,
  query: string,
  replacement: string,
  matchCase: boolean,
  fromIndex = 0,
): { text: string; from: number; to: number } | null {
  const match = findMatches(text, query, matchCase).find((item) => item.from >= fromIndex);
  if (!match) return null;
  return {
    text: text.slice(0, match.from) + replacement + text.slice(match.to),
    from: match.from,
    to: match.from + replacement.length,
  };
}

/** Every match, applied from the end so each index stays valid. This is one new document. */
export function replaceAll(
  text: string,
  query: string,
  replacement: string,
  matchCase: boolean,
): { text: string; count: number } {
  const matches = findMatches(text, query, matchCase);
  if (matches.length === 0) return { text, count: 0 };
  let next = text;
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index];
    if (!match) continue;
    next = next.slice(0, match.from) + replacement + next.slice(match.to);
  }
  return { text: next, count: matches.length };
}

/** The next match at or after `after`, wrapping to the first when the search is past the end. */
export function matchAfter(matches: readonly TextMatch[], after: number): number {
  if (matches.length === 0) return -1;
  const found = matches.findIndex((match) => match.from >= after);
  return found >= 0 ? found : 0;
}
