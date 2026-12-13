export type WikiChangeClass = 'schema' | 'low-risk' | 'review';

/** Schema edits never auto-apply. Citation bookkeeping can, and only with standing authority. */
export function classifyWikiProposal(pages: readonly { relativePath: string; markdown: string }[]): WikiChangeClass {
  const paths = pages.map((page) => page.relativePath.replaceAll('\\', '/'));
  if (paths.some((relativePath) => relativePath === 'AGENTS.md')) return 'schema';
  if (pages.some((page) => page.relativePath.replaceAll('\\', '/').startsWith('contradictions/') || page.markdown.includes('> [!warning] Contradiction'))) {
    return 'review';
  }
  const citationOnly = pages.length > 0 && pages.every((page) => {
    const withoutNotes = page.markdown.replace(/\[\^[^\]]+\]:[^\n]*/g, '').replace(/\[\^[^\]]+\]/g, '').trim();
    return withoutNotes.length < 40;
  });
  return citationOnly ? 'low-risk' : 'review';
}

export function mayAutoApply(input: { classification: WikiChangeClass; standingAuthority: readonly string[] }): boolean {
  return input.classification === 'low-risk' && input.standingAuthority.includes('apply_low_risk_wiki');
}
