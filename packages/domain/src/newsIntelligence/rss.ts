import { createHash } from 'node:crypto';
import Parser from 'rss-parser';
import type { NewsItem } from './types.js';

export type ParsedRssItem = {
  guid: string;
  title: string;
  author?: string;
  url?: string;
  summary?: string;
  bodyExcerpt?: string;
  publishedAt?: string;
  updatedAt?: string;
  categories?: string[];
  language?: string;
  mediaUrls?: string[];
};

export type ParsedFeedDocument = {
  title?: string;
  link?: string;
  language?: string;
  items: ParsedRssItem[];
};

const parser = new Parser({
  timeout: 20_000,
  maxRedirects: 3,
  headers: {
    Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
  },
});

/** Build request headers for HTTP conditional GET (RFC 9110 §13). */
export function conditionalHeaders(feed: { etag?: string; lastModified?: string }): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
    'User-Agent': 'MMG-Control-Centre-News/1.0',
  };
  if (feed.etag) headers['If-None-Match'] = feed.etag;
  if (feed.lastModified) headers['If-Modified-Since'] = feed.lastModified;
  return headers;
}

export function fingerprintItem(item: Pick<ParsedRssItem, 'guid' | 'title' | 'url' | 'summary'>): string {
  const raw = [item.guid, item.title, item.url ?? '', item.summary ?? ''].join('\n');
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function canonicalUrl(raw?: string): string | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const url = new URL(raw.trim());
    url.hash = '';
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid'].forEach((key) => {
      url.searchParams.delete(key);
    });
    return url.toString();
  } catch {
    return raw.trim();
  }
}

export async function parseFeedXml(xml: string): Promise<ParsedFeedDocument> {
  try {
    const parsed = await parser.parseString(xml);
    const items = (parsed.items ?? []).map((item) => normaliseParserItem(item));
    return {
      title: parsed.title,
      link: parsed.link,
      language: parsed.language,
      items: items.filter((item) => item.title || item.url || item.guid),
    };
  } catch {
    return { items: fallbackParse(xml) };
  }
}

function normaliseParserItem(item: Parser.Item): ParsedRssItem {
  const extra = item as Parser.Item & { id?: string; author?: string };
  const title = (item.title ?? 'Untitled').trim() || 'Untitled';
  const url = item.link?.trim();
  const guid = String(item.guid ?? extra.id ?? url ?? title).trim();
  const summary = (item.contentSnippet ?? item.summary ?? '').trim().slice(0, 4000) || undefined;
  const body = typeof item.content === 'string' ? stripTags(item.content).slice(0, 8000) : undefined;
  const categories = [...new Set((item.categories ?? []).map(String).map((c) => c.trim()).filter(Boolean))].slice(0, 20);
  const mediaUrls = collectMedia(item);
  const author = item.creator || extra.author ? String(item.creator ?? extra.author).trim() : '';
  return {
    guid,
    title,
    ...(author ? { author } : {}),
    ...(url ? { url } : {}),
    ...(summary ? { summary } : {}),
    ...(body && body !== summary ? { bodyExcerpt: body } : {}),
    ...(item.isoDate || item.pubDate ? { publishedAt: String(item.isoDate ?? item.pubDate) } : {}),
    ...(categories.length ? { categories } : {}),
    ...(mediaUrls.length ? { mediaUrls } : {}),
  };
}

function collectMedia(item: Parser.Item): string[] {
  const urls: string[] = [];
  const enclosure = (item as { enclosure?: { url?: string } }).enclosure?.url;
  if (enclosure) urls.push(enclosure);
  return [...new Set(urls)].slice(0, 8);
}

function stripTags(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Last-resort regex parser for severely malformed feeds. */
export function fallbackParse(xml: string): ParsedRssItem[] {
  const items: ParsedRssItem[] = [];
  const blocks = [...matchBlocks(xml, 'item'), ...matchBlocks(xml, 'entry')];
  for (const block of blocks) {
    const title = textOf(block, 'title') || 'Untitled';
    const link = attrOrText(block, 'link') || textOf(block, 'id');
    const guid = textOf(block, 'guid') || textOf(block, 'id') || link || title;
    const summary = textOf(block, 'description') || textOf(block, 'summary') || textOf(block, 'content');
    const publishedAt = textOf(block, 'pubDate') || textOf(block, 'published') || textOf(block, 'updated');
    items.push({
      guid: guid.trim(),
      title: stripTags(title).trim(),
      ...(link ? { url: link.trim() } : {}),
      ...(summary ? { summary: stripTags(summary).slice(0, 4000) } : {}),
      ...(publishedAt ? { publishedAt: publishedAt.trim() } : {}),
    });
  }
  return items;
}

export function toNewsItems(feedId: string, parsed: ParsedRssItem[], fetchedAt: string, language?: string): NewsItem[] {
  return parsed.map((item) => {
    const canon = canonicalUrl(item.url);
    return {
      id: `NEWS_${createHash('sha256').update(`${feedId}:${item.guid}`).digest('hex').slice(0, 16)}`,
      feedId,
      guid: item.guid,
      title: item.title,
      ...(item.author ? { author: item.author } : {}),
      ...(item.url ? { url: item.url } : {}),
      ...(canon ? { canonicalUrl: canon } : {}),
      ...(item.summary ? { summary: item.summary } : {}),
      ...(item.bodyExcerpt ? { bodyExcerpt: item.bodyExcerpt } : {}),
      ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
      ...(item.updatedAt ? { updatedAt: item.updatedAt } : {}),
      fetchedAt,
      contentFingerprint: fingerprintItem(item),
      ...(item.categories ? { categories: item.categories } : {}),
      ...(item.language || language ? { language: item.language ?? language } : {}),
      ...(item.mediaUrls ? { mediaUrls: item.mediaUrls } : {}),
      analysisStatus: 'pending',
    };
  });
}

/** Discover feed URLs from an HTML page (link rel=alternate). */
export function discoverFeedUrls(html: string, pageUrl: string): string[] {
  const found: string[] = [];
  const re = /<link\b[^>]*rel=["'][^"']*alternate[^"']*["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    const tag = match[0];
    const type = /type=["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase() ?? '';
    if (!type.includes('rss') && !type.includes('atom') && !type.includes('xml')) continue;
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href) continue;
    try {
      found.push(new URL(href, pageUrl).toString());
    } catch {
      // ignore
    }
  }
  return [...new Set(found)].slice(0, 10);
}

function matchBlocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  return [...xml.matchAll(re)].map((m) => m[1] ?? '');
}

function textOf(block: string, tag: string): string {
  const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  return re.exec(block)?.[1] ?? '';
}

function attrOrText(block: string, tag: string): string {
  const href = new RegExp(`<${tag}\\b[^>]*href=["']([^"']+)["'][^>]*\\/?>`, 'i').exec(block);
  if (href?.[1]) return href[1];
  return textOf(block, tag);
}
