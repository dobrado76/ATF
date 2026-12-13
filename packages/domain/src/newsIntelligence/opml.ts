import type { NewsFeed, NewsFolder } from './types.js';

export type OpmlOutline = {
  text: string;
  title?: string;
  xmlUrl?: string;
  htmlUrl?: string;
  folder?: string;
};

/** Minimal OPML 2.0 import — folders and rss outlines. */
export function parseOpml(xml: string): OpmlOutline[] {
  const outlines: OpmlOutline[] = [];
  walk(xml, '', outlines);
  return outlines;
}

function walk(xml: string, folder: string, out: OpmlOutline[]): void {
  const re = /<outline\b([^>]*)(?:\/>|>([\s\S]*?)<\/outline>)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml))) {
    const attrs = match[1] ?? '';
    const inner = match[2] ?? '';
    const text = attr(attrs, 'text') || attr(attrs, 'title') || 'Untitled';
    const xmlUrl = attr(attrs, 'xmlUrl') || attr(attrs, 'xmlurl');
    const htmlUrl = attr(attrs, 'htmlUrl') || attr(attrs, 'htmlurl');
    const type = (attr(attrs, 'type') || '').toLowerCase();
    if (xmlUrl || type === 'rss') {
      out.push({
        text,
        title: attr(attrs, 'title') || text,
        ...(xmlUrl ? { xmlUrl } : {}),
        ...(htmlUrl ? { htmlUrl } : {}),
        ...(folder ? { folder } : {}),
      });
    } else if (inner.trim()) {
      walk(inner, folder ? `${folder}/${text}` : text, out);
    } else if (!xmlUrl) {
      // empty folder marker
    }
  }
}

function attr(attrs: string, name: string): string {
  const re = new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, 'i');
  return (re.exec(attrs)?.[1] ?? '').trim();
}

export function exportOpml(input: {
  title?: string;
  feeds: NewsFeed[];
  folders: NewsFolder[];
}): string {
  const folderTitle = new Map(input.folders.map((f) => [f.id, f.title]));
  const byFolder = new Map<string, NewsFeed[]>();
  const root: NewsFeed[] = [];
  for (const feed of input.feeds) {
    if (feed.folderId && folderTitle.has(feed.folderId)) {
      const list = byFolder.get(feed.folderId) ?? [];
      list.push(feed);
      byFolder.set(feed.folderId, list);
    } else {
      root.push(feed);
    }
  }
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '<head>',
    `<title>${escapeXml(input.title ?? 'MCC News feeds')}</title>`,
    '</head>',
    '<body>',
  ];
  for (const [folderId, feeds] of byFolder) {
    lines.push(`<outline text="${escapeXml(folderTitle.get(folderId) ?? 'Folder')}">`);
    for (const feed of feeds) lines.push(feedOutline(feed));
    lines.push('</outline>');
  }
  for (const feed of root) lines.push(feedOutline(feed));
  lines.push('</body>', '</opml>', '');
  return lines.join('\n');
}

function feedOutline(feed: NewsFeed): string {
  const title = escapeXml(feed.title);
  const xmlUrl = escapeXml(feed.url);
  const html = feed.siteUrl ? ` htmlUrl="${escapeXml(feed.siteUrl)}"` : '';
  return `<outline type="rss" text="${title}" title="${title}" xmlUrl="${xmlUrl}"${html} />`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function outlinesToFeedDrafts(outlines: OpmlOutline[]): Array<{
  title: string;
  url: string;
  siteUrl?: string;
  folderTitle?: string;
}> {
  return outlines
    .filter((row) => row.xmlUrl)
    .map((row) => ({
      title: row.title || row.text,
      url: row.xmlUrl!,
      ...(row.htmlUrl ? { siteUrl: row.htmlUrl } : {}),
      ...(row.folder ? { folderTitle: row.folder } : {}),
    }));
}
