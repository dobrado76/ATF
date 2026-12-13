export type MediumPostBody = {
  title: string;
  contentFormat: 'markdown';
  content: string;
  publishStatus: 'draft';
  canonicalUrl?: string;
  tags?: string[];
};

/** Medium ignores a title longer than 100 characters and keeps only the first three tags. */
export function buildMediumDraft(input: {
  title: string;
  markdown: string;
  canonicalUrl?: string;
  tags?: string[];
}): MediumPostBody {
  const title = input.title.trim().slice(0, 100) || 'Untitled';
  const body = input.markdown.trim();
  const heading = `# ${title}`;
  const content = body.startsWith(heading) ? body : `${heading}\n\n${body}`;
  const tags = [...new Set((input.tags ?? []).map((tag) => tag.trim().slice(0, 25).trim()).filter(Boolean))].slice(0, 3);
  const canonicalUrl = /^https?:\/\//i.test(input.canonicalUrl?.trim() ?? '') ? input.canonicalUrl!.trim() : undefined;
  return {
    title,
    contentFormat: 'markdown',
    content,
    publishStatus: 'draft',
    ...(canonicalUrl ? { canonicalUrl } : {}),
    ...(tags.length > 0 ? { tags } : {}),
  };
}

/** A Medium story URL pasted back after a manual import. */
export function mediumStoryFromUrl(value: string): { postId: string; url: string } | null {
  const text = value.trim();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  if (host !== 'medium.com' && !host.endsWith('.medium.com')) return null;
  const segment = url.pathname.split('/').filter(Boolean).pop();
  if (!segment || segment === 'import') return null;
  url.search = '';
  url.hash = '';
  return { postId: decodeURIComponent(segment), url: url.toString() };
}
