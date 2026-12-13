import { describe, expect, it } from 'vitest';
import { parseFeedXml, toNewsItems, conditionalHeaders, discoverFeedUrls, fallbackParse } from './rss.js';
import { applyRuleRelevance, selectForAiAnalysis } from './relevance.js';
import { parseOpml, exportOpml, outlinesToFeedDrafts } from './opml.js';
import { applyDeduplication } from './dedupe.js';
import { buildNewsDigest, proposeNewsActions } from './digest.js';
import { assertSafeRemoteUrl } from './ssrf.js';
import { scheduleSummary, defaultNewsConfig } from './types.js';

const SAMPLE = `<?xml version="1.0"?>
<rss version="2.0"><channel>
<title>Demo</title>
<item>
  <title>New community forum for Functional Agency</title>
  <link>https://example.com/1?utm_source=x</link>
  <guid>g1</guid>
  <description>People discuss meaning and agency research on Reddit.</description>
  <pubDate>Fri, 14 Nov 2026 10:00:00 GMT</pubDate>
</item>
<item>
  <title>Unrelated sports score</title>
  <guid>g2</guid>
  <description>Final whistle.</description>
</item>
</channel></rss>`;

const ATOM = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom Demo</title>
  <entry>
    <title>Atom story</title>
    <id>atom-1</id>
    <link href="https://example.com/atom-1"/>
    <summary>Hello atom</summary>
    <updated>2026-11-14T10:00:00Z</updated>
  </entry>
</feed>`;

describe('news RSS/Atom', () => {
  it('parses RSS and Atom with rss-parser', async () => {
    const rss = await parseFeedXml(SAMPLE);
    expect(rss.items).toHaveLength(2);
    expect(rss.items[0]?.title).toContain('Functional Agency');
    const atom = await parseFeedXml(ATOM);
    expect(atom.items[0]?.title).toBe('Atom story');
    const items = toNewsItems('FEED-1', rss.items, '2026-11-14T12:00:00.000Z');
    expect(items[0]?.canonicalUrl).toBe('https://example.com/1');
    expect(conditionalHeaders({ etag: '"abc"' })['If-None-Match']).toBe('"abc"');
  });

  it('falls back for broken markup and discovers feed links', () => {
    expect(fallbackParse('<item><title>X</title><guid>1</guid></item>')[0]?.title).toBe('X');
    const found = discoverFeedUrls(
      '<html><link rel="alternate" type="application/rss+xml" href="/feed.xml"></html>',
      'https://example.com/blog',
    );
    expect(found[0]).toBe('https://example.com/feed.xml');
  });
});

describe('OPML', () => {
  it('imports and exports subscriptions', () => {
    const xml = `<?xml version="1.0"?><opml version="2.0"><body>
      <outline text="AI"><outline type="rss" text="Demo" xmlUrl="https://example.com/rss.xml" htmlUrl="https://example.com"/></outline>
    </body></opml>`;
    const outlines = parseOpml(xml);
    expect(outlinesToFeedDrafts(outlines)[0]?.url).toContain('rss.xml');
    const exported = exportOpml({
      feeds: [{ id: '1', title: 'Demo', url: 'https://example.com/rss.xml', enabled: true }],
      folders: [],
    });
    expect(exported).toContain('xmlUrl="https://example.com/rss.xml"');
  });
});

describe('relevance, dedupe, digest, SSRF', () => {
  it('scores, dedupes, digests, and blocks private URLs', async () => {
    const parsed = await parseFeedXml(SAMPLE);
    const items = applyRuleRelevance(
      toNewsItems('FEED-1', parsed.items, '2026-11-14T12:00:00.000Z'),
      ['Functional Agency', 'community'],
      '2026-11-14T12:00:00.000Z',
    );
    expect((items[0]?.relevance?.score ?? 0) > (items[1]?.relevance?.score ?? 0)).toBe(true);
    expect(selectForAiAnalysis(items, 'filtered', 5).some((row) => row.guid === 'g1')).toBe(true);

    const twin = { ...items[0]!, id: 'NEWS_other', feedId: 'FEED-2', guid: 'other' };
    const deduped = applyDeduplication([items[0]!, twin]);
    expect(deduped.duplicateCount).toBe(1);

    const digest = buildNewsDigest({ items, now: '2026-11-14T12:00:00.000Z', window: '24h' });
    expect(digest.markdown).toContain('News digest');
    expect(proposeNewsActions(items[0]!).length).toBeGreaterThan(0);

    expect(assertSafeRemoteUrl('https://example.com/rss.xml').ok).toBe(true);
    expect(assertSafeRemoteUrl('http://127.0.0.1/rss').ok).toBe(false);
    expect(assertSafeRemoteUrl('http://192.168.0.1/rss').ok).toBe(false);
    expect(scheduleSummary(defaultNewsConfig())).toContain('2 times per day');
  });
});
