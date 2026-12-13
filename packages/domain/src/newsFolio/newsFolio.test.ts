import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildFolioTopicGenerationMessages, parseGeneratedTopicDraftJson } from './aiTopic.js';
import { parseFolioArticle, serializeFolioArticle } from './document.js';
import {
  extractMediaNodeUrl,
  extractOgImageFromHtml,
  extractReadableArticleFromHtml,
  htmlToCleanMarkdown,
  parseFolioFeedBody,
} from './feed.js';
import { planFolioIngest, recategorizeFolioArticles } from './ingest.js';
import {
  importFolioVaultDir,
  readFolioVault,
  readRawFolioArticleMarkdown,
  seedDefaultFolioVault,
  writeFolioArticle,
} from './io.js';
import { evaluateTopicMatch, normalizeCanonicalUrl, pickWinningTopic } from './match.js';
import type { FolioSource, FolioTopic } from './types.js';

const source: FolioSource = {
  id: 'workshop-notes',
  name: 'Workshop Notes',
  url: 'https://notes.example.org/feed.xml',
  type: 'rss',
  official: true,
  enabled: true,
  priorityBoost: 10,
  fetchIntervalMinutes: 60,
  lastFetchedAt: null,
  lastStatus: 'pending',
  notes: '',
  updatedAt: '2026-11-01T00:00:00.000Z',
};

const broad: FolioTopic = {
  id: 'shop-floor',
  name: 'Shop floor',
  slug: 'shop-floor',
  priority: 70,
  mode: 'broad',
  notification: 'digest',
  dedicatedView: false,
  includeTerms: ['fixture gauge'],
  requiredPhrases: [],
  contextTerms: [],
  excludeTerms: ['rumour'],
  sourceIds: [],
  description: '',
  updatedAt: '2026-11-01T00:00:00.000Z',
};

const tracker: FolioTopic = {
  id: 'hx-gauge',
  name: 'HX gauge',
  slug: 'hx-gauge',
  priority: 90,
  mode: 'product-tracker',
  notification: 'digest',
  dedicatedView: true,
  includeTerms: ['HX gauge'],
  requiredPhrases: ['HX gauge'],
  contextTerms: ['bore'],
  excludeTerms: [],
  sourceIds: [],
  description: '',
  updatedAt: '2026-11-01T00:00:00.000Z',
};

describe('NewsFolio vault', () => {
  it('strips tracking parameters and keeps the article address stable', () => {
    expect(normalizeCanonicalUrl('https://WWW.Example.org/story/?utm_source=news&id=1'))
      .toBe('https://example.org/story?id=1');
  });

  it('files a story under one topic and refuses a rumour', () => {
    const matched = evaluateTopicMatch('HX gauge bore check', '', '', source, tracker);
    const rumour = evaluateTopicMatch('A rumour about the bore', '', '', source, tracker);
    expect(matched.matched).toBe(true);
    expect(rumour.matched).toBe(false);
    expect(pickWinningTopic([
      { topic: broad, matchStrength: 40 },
      { topic: tracker, matchStrength: 80 },
    ])?.topicId).toBe('hx-gauge');
  });

  it('keeps notes, summary metadata, and unfamiliar frontmatter on round-trip', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-'));
    try {
      const now = '2026-11-02T00:00:00.000Z';
      const plan = planFolioIngest({
        source,
        topics: [broad, tracker],
        articles: [],
        now,
        items: [
          { title: 'HX gauge bore is late', url: 'https://notes.example.org/hx?utm_source=x', publishedAt: now, excerpt: 'The fictional gauge slipped.', content: 'The fictional gauge slipped a day.' },
          { title: 'HX gauge bore is late', url: 'https://notes.example.org/hx', publishedAt: now, excerpt: 'again', content: 'again' },
          { title: 'Unrelated weather', url: 'https://notes.example.org/weather', publishedAt: now, excerpt: 'rain', content: 'rain' },
        ],
      });
      expect(plan.created).toHaveLength(1);
      expect(plan.duplicates).toBe(1);
      expect(plan.skipped).toBe(1);
      const article = {
        ...plan.created[0]!,
        userNotes: 'Check cell 4.',
        summary: '**What happened:** Slipped by one day.',
        summaryBasis: 'excerpt-only' as const,
        summaryModel: 'mock:mock-1.0',
        summaryGeneratedAt: now,
        extraFrontmatter: { obsidian_tag: 'workshop' },
      };
      writeFolioArticle(root, article);
      const round = parseFolioArticle(serializeFolioArticle(article));
      expect(round?.userNotes).toBe('Check cell 4.');
      expect(round?.topics).toEqual(['hx-gauge']);
      expect(round?.summaryBasis).toBe('excerpt-only');
      expect(round?.summaryModel).toBe('mock:mock-1.0');
      expect(round?.extraFrontmatter).toEqual({ obsidian_tag: 'workshop' });

      const vault = readFolioVault(root);
      expect(vault.articles).toHaveLength(1);
      expect(vault.articles[0]?.savedContent).toContain('fictional gauge');
      const raw = readRawFolioArticleMarkdown(root, vault.articles[0]!);
      expect(raw.relativePath).toMatch(/^workforce\/news-folio\/articles\/2026-11\//);
      expect(raw.markdown).toContain('obsidian_tag: workshop');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('parses RSS media thumbnails, JSON feeds, and og:image tags', async () => {
    const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Test Feed</title>
    <item>
      <title>Hera Asteroid Flyby</title>
      <link>https://example.org/hera?utm_source=rss</link>
      <pubDate>Sat, 21 Nov 2026 10:19:00 GMT</pubDate>
      <description><![CDATA[<p>First paragraph of the mission.</p><p>Second paragraph.</p>]]></description>
      <media:content url="https://cdn.example.org/hera.jpg" medium="image" />
    </item>
  </channel>
</rss>`;
    const rssItems = await parseFolioFeedBody({ rawBody: rss, sourceType: 'rss' });
    expect(rssItems).toHaveLength(1);
    expect(rssItems[0]?.imageUrl).toBe('https://cdn.example.org/hera.jpg');
    expect(rssItems[0]?.content).toContain('First paragraph of the mission.');

    const jsonFeed = JSON.stringify({
      version: 'https://jsonfeed.org/version/1.1',
      title: 'JSON Example',
      items: [
        {
          url: 'https://example.org/json-story',
          title: 'JSON Story',
          date_published: '2026-11-21T08:00:00Z',
          content_text: 'Plain text content.',
          banner_image: 'https://cdn.example.org/banner.png',
        },
      ],
    });
    const jsonItems = await parseFolioFeedBody({ rawBody: jsonFeed, sourceType: 'json' });
    expect(jsonItems).toHaveLength(1);
    expect(jsonItems[0]?.imageUrl).toBe('https://cdn.example.org/banner.png');

    expect(
      extractOgImageFromHtml(
        '<html><head><meta property="og:image" content="/img/hero.jpg"></head></html>',
        'https://example.org/post',
      ),
    ).toBe('https://example.org/img/hero.jpg');
  });

  it('prefers the largest width media:content variant over the first entry', async () => {
    const media = [
      { $: { url: 'https://cdn.example.org/card-140.jpg', medium: 'image', width: '140' } },
      { $: { url: 'https://cdn.example.org/hero-1200.jpg', medium: 'image', width: '1200' } },
      { $: { url: 'https://cdn.example.org/mid-640.jpg', medium: 'image', width: '640' } },
    ];
    expect(extractMediaNodeUrl(media, 'https://example.org/story')).toBe(
      'https://cdn.example.org/hero-1200.jpg',
    );

    const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Sized Media</title>
    <item>
      <title>Sized Variants</title>
      <link>https://example.org/sized</link>
      <pubDate>Sat, 21 Nov 2026 10:19:00 GMT</pubDate>
      <description>Short</description>
      <media:content url="https://cdn.example.org/thumb.jpg" medium="image" width="72" />
      <media:content url="https://cdn.example.org/full.jpg" medium="image" width="1600" />
    </item>
  </channel>
</rss>`;
    const items = await parseFolioFeedBody({ rawBody: rss, sourceType: 'rss' });
    expect(items[0]?.imageUrl).toBe('https://cdn.example.org/full.jpg');
  });

  it('seeds starter topics & sources, recategorizes articles, and imports an external vault folder', () => {
    const targetLib = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-lib-'));
    const externalVault = fs.mkdtempSync(path.join(os.tmpdir(), 'folio-ext-'));
    try {
      const now = '2026-11-21T00:00:00.000Z';
      const seeded = seedDefaultFolioVault(targetLib, now);
      expect(seeded.addedTopics).toBe(4);
      expect(seeded.addedSources).toBe(12);
      // Idempotent second seed
      expect(seedDefaultFolioVault(targetLib, now)).toEqual({ addedTopics: 0, addedSources: 0 });

      const vault = readFolioVault(targetLib);
      expect(vault.topics.map((t) => t.id)).toContain('github-copilot');
      expect(vault.topics.map((t) => t.id)).toContain('atlassian-rovo');

      // Recategorize keeps read/starred/notes untouched
      const plan = planFolioIngest({
        source,
        topics: [broad],
        articles: [],
        now,
        items: [{ title: 'HX gauge fixture gauge update', url: 'https://notes.example.org/1', publishedAt: now, excerpt: 'bore check', content: 'bore check' }],
      });
      const existing = [{ ...plan.created[0]!, read: true, starred: true, userNotes: 'Keep this' }];
      const updated = recategorizeFolioArticles({ articles: existing, topics: [broad, tracker], sources: [source], now });
      expect(updated).toHaveLength(1);
      expect(updated[0]?.topics).toEqual(['hx-gauge']);
      expect(updated[0]?.read).toBe(true);
      expect(updated[0]?.starred).toBe(true);
      expect(updated[0]?.userNotes).toBe('Keep this');

      // Import external vault folder
      fs.mkdirSync(path.join(externalVault, 'articles', '2026-11'), { recursive: true });
      fs.writeFileSync(
        path.join(externalVault, 'articles', '2026-11', 'imported.md'),
        serializeFolioArticle(updated[0]!),
        'utf8',
      );
      const imported = importFolioVaultDir(targetLib, externalVault);
      expect(imported.importedArticles).toBe(1);
      expect(readFolioVault(targetLib).articles).toHaveLength(1);
    } finally {
      fs.rmSync(targetLib, { recursive: true, force: true });
      fs.rmSync(externalVault, { recursive: true, force: true });
    }
  });

  it('parses AI-generated topic drafts and deduplicates existing sources', () => {
    const messages = buildFolioTopicGenerationMessages('Global news', [broad], [source]);
    expect(messages).toHaveLength(2);
    expect(messages[1]?.content).toContain('Global news');

    const raw = `\`\`\`json
{
  "name": "Global News",
  "description": "World events and geopolitics",
  "priority": 72,
  "mode": "broad",
  "notification": "digest",
  "dedicatedView": false,
  "includeTerms": ["world", "geopolitics", "diplomacy"],
  "requiredPhrases": [],
  "contextTerms": [],
  "excludeTerms": ["celebrity"],
  "existingSourceIds": ["workshop-notes", "non-existent"],
  "suggestedNewSources": [
    { "name": "Duplicate Workshop", "url": "https://notes.example.org/feed.xml?utm_source=ai", "type": "rss", "official": false },
    { "name": "BBC World", "url": "https://feeds.bbci.co.uk/news/world/rss.xml", "type": "rss", "official": false }
  ]
}
\`\`\``;
    const draft = parseGeneratedTopicDraftJson(raw, [source]);
    expect(draft.name).toBe('Global News');
    expect(draft.includeTerms).toEqual(['world', 'geopolitics', 'diplomacy']);
    expect(draft.existingSourceIds).toEqual(['workshop-notes']);
    expect(draft.suggestedNewSources).toHaveLength(1);
    expect(draft.suggestedNewSources[0]?.url).toBe('https://feeds.bbci.co.uk/news/world/rss.xml');
  });

  it('extracts og:image, JSON-LD, and article images without rejecting real hero URLs', () => {
    expect(
      extractOgImageFromHtml(
        '<html><head><meta name="og:image" content="/assets/pixel-10-hero.webp" /></head></html>',
        'https://blog.example.com/posts/pixel-10',
      ),
    ).toBe('https://blog.example.com/assets/pixel-10-hero.webp');

    expect(
      extractOgImageFromHtml(
        '<html><head><script type="application/ld+json">{"@type":"NewsArticle","image":{"url":"https://cdn.example.com/hero.jpg"}}</script></head></html>',
        'https://blog.example.com/post',
      ),
    ).toBe('https://cdn.example.com/hero.jpg');

    expect(
      extractOgImageFromHtml(
        '<html><body><article><img width="16" height="16" src="/tiny.png" /><img src="/images/cover.png" /></article></body></html>',
        'https://blog.example.com/post',
      ),
    ).toBe('https://blog.example.com/images/cover.png');
  });

  it('converts rich article HTML into clean Markdown preserving code blocks, links, lists, and deduped figures', () => {
    const html = `
      <article>
        <h2>Architecture Notes</h2>
        <p>Read the <strong>full</strong> <em>spec</em> on <a href="/docs/spec">our docs</a> using <code>folio</code>.</p>
        <img src="https://cdn.example.com/hero.png" alt="Hero" />
        <img src="https://cdn.example.com/diagram.png" alt="Diagram" />
        <pre><code class="language-ts">const x = 1;\n\nconsole.log(x);</code></pre>
        <ol><li>First step</li><li>Second step</li></ol>
        <p>Listen to article</p>
        <p>The post Architecture Notes appeared first on Example Blog.</p>
      </article>
    `;
    const md = htmlToCleanMarkdown(html, 'https://blog.example.com/post', 'https://cdn.example.com/hero.png');
    expect(md).toContain('### Architecture Notes');
    expect(md).toContain('**full**');
    expect(md).toContain('*spec*');
    expect(md).toContain('[our docs](https://blog.example.com/docs/spec)');
    expect(md).toContain('`folio`');
    expect(md).not.toContain('hero.png');
    expect(md).toContain('![Diagram](https://cdn.example.com/diagram.png)');
    expect(md).toContain('```ts\nconst x = 1;\n\nconsole.log(x);\n```');
    expect(md).toContain('1. First step\n2. Second step');
    expect(md).not.toContain('Listen to article');
    expect(md).not.toContain('appeared first on');

    const extracted = extractReadableArticleFromHtml(
      `<html><head><meta property="og:image" content="https://cdn.example.com/hero.png" /></head><body><nav>Menu</nav>${html}</body></html>`,
      'https://blog.example.com/post',
    );
    expect(extracted?.imageUrl).toBe('https://cdn.example.com/hero.png');
    expect(extracted?.content).toContain('### Architecture Notes');
  });
});
