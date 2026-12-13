export type JournalRemixDraft = {
  title: string;
  description: string;
  markdown: string;
};

/** Parent article plus the channel draft to rewrite on this pass. */
export type JournalRemixRewriteContext = {
  targetId: string;
  targetLabel: string;
  permalink: string;
  parent: JournalRemixDraft;
  current: JournalRemixDraft;
  notes?: string;
  /** Extra direction for this pass, such as which paragraph to change. */
  instruction?: string;
  /** Passage to rewrite. When set, the returned markdown replaces only this text. */
  selection?: string;
};

export const MAX_JOURNAL_REMIX_SOURCE_CHARS = 80_000;

export function journalRemixSourceSize(context: JournalRemixRewriteContext): number {
  return (
    context.parent.title.length +
    context.parent.description.length +
    context.parent.markdown.length +
    context.current.title.length +
    context.current.description.length +
    context.current.markdown.length +
    (context.instruction?.length ?? 0) +
    (context.selection?.length ?? 0)
  );
}

export function buildJournalRemixPrompt(context: JournalRemixRewriteContext): string {
  const instruction = context.instruction?.trim() ?? '';
  const selection = context.selection?.trim() ?? '';
  const shared = [
    'task: rewrite_journal_remix',
    `target: ${context.targetLabel}`,
    `targetId: ${context.targetId}`,
    `canonicalUrl: ${context.permalink}`,
    channelShape(context.targetId),
    'The parent article is the only factual source. Do not add events, numbers, quotes, or claims that are not in the parent.',
    instruction ? `Instruction: ${instruction}` : '',
    instruction ? 'The instruction outranks the default channel shape. Follow it.' : '',
    context.notes?.trim() ? `channelNotes: ${context.notes.trim()}` : '',
    `parentTitle: ${context.parent.title}`,
    `parentDescription: ${context.parent.description}`,
    `parentMarkdown:\n${context.parent.markdown}`,
    `currentTitle: ${context.current.title}`,
    `currentDescription: ${context.current.description}`,
    `currentMarkdown:\n${context.current.markdown}`,
  ];
  if (selection) {
    return [
      ...shared,
      'mode: selection',
      'Rewrite only the selected passage. Leave every other sentence in the current draft unchanged.',
      'Return JSON only: {"title": string, "description": string, "markdown": string}.',
      'markdown is only the replacement for the selection. Do not include the rest of the article.',
      'Repeat the current title and description unless the instruction explicitly changes them.',
      `selectedPassage:\n${selection}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }
  return [
    ...shared,
    'The current copy is the draft to improve.',
    instruction
      ? 'Apply the instruction to the current copy. If it names a paragraph or section, change only that part and keep the rest of the current copy.'
      : 'Rework the wording and structure so this pass is a real rewrite for the target channel, not a duplicate of the parent or of the current copy.',
    'Keep the canonical URL available in the piece when a reader should be able to find the website article.',
    'Return JSON only: {"title": string, "description": string, "markdown": string}.',
    'markdown is the full channel piece.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function validateJournalRemixPayload(
  payload: Record<string, unknown>,
  options?: { selectionOnly?: boolean },
):
  | { ok: true; notes: string[]; payload: Record<string, unknown> }
  | { ok: false; message: string } {
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const description = typeof payload.description === 'string' ? payload.description.trim() : '';
  const markdown = typeof payload.markdown === 'string' ? payload.markdown.trim() : '';
  if (options?.selectionOnly) {
    if (!markdown) return { ok: false, message: 'The rewritten selection was empty.' };
    return {
      ok: true,
      notes: [`Rewrote the selection (${markdown.length} characters)`],
      payload: { title, description, markdown },
    };
  }
  if (!title) return { ok: false, message: 'The remix needs a title.' };
  if (markdown.length < 20) return { ok: false, message: 'The remix body is too short to use.' };
  return {
    ok: true,
    notes: [`Rewrote remix "${title}" (${markdown.length} characters)`],
    payload: { title, description, markdown },
  };
}

function channelShape(targetId: string): string {
  switch (targetId) {
    case 'x':
      return 'Shape: a short thread. Open with a hook, then a few short posts separated by blank lines. Keep each post brief.';
    case 'linkedin':
    case 'linkedin_mmg':
    case 'linkedin_personal':
      return 'Shape: a LinkedIn post. Open with one strong line, use short paragraphs, and close by pointing readers to the website article. Someone should be able to read it in about a minute.';
    case 'instagram':
    case 'facebook':
      return 'Shape: a social caption. A hook, a short body, and a line that points to the website article. Keep it much shorter than the parent.';
    case 'newsletter':
      return 'Shape: a newsletter edition. A subject-style title, a short description, and a letter that reworks the parent without copying its paragraphs.';
    case 'medium':
    case 'substack':
      return 'Shape: a full essay for this channel. Change the opening, the section order, and the wording so it reads as its own piece while keeping the parent facts.';
    default:
      return 'Shape: a complete piece for this channel. Change the structure and wording so it is not a copy of the parent, and keep the same facts.';
  }
}
