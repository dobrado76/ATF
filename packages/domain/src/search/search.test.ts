import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initLibrary } from '../initLibrary.js';
import { rebuildIndex } from '../indexBuilder.js';
import { initVault, resolveVault } from '../wiki/vault.js';
import { buildContextPackage } from './contextPackage.js';
import { normalizeSearchText, searchLibrary } from './searchLibrary.js';

const ULID = '01J2Z6M5Y7E6K4H0F8N9XQ3R2T';
const IP_ID = `MMG-IP-${ULID}`;
const ASSET_A = `MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2A`;
const ASSET_B = `MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3R2B`;
const BLOG_ID = 'meaningfulness';
const ARTICLE_ID = `MMG-ART-01J2Z6M5Y7E6K4H0F8N9XQ3R2C`;
const TASK_ID = `MMG-TASK-01J2Z6M5Y7E6K4H0F8N9XQ3R2D`;
const PROJECT_ID = `MMG-PROJ-01J2Z6M5Y7E6K4H0F8N9XQ3R2E`;

const tempDirs: string[] = [];
let fixture = '';

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

beforeEach(() => {
  // Self-contained library — do not depend on private BCC-Libraries fixtures.
  fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'mmg-search-'));
  tempDirs.push(fixture);
  initLibrary({ root: fixture, name: 'Search Fixture Library' });

  const ipDir = path.join(fixture, 'ip', 'lsm-studio');
  fs.mkdirSync(ipDir, { recursive: true });
  fs.writeFileSync(
    path.join(ipDir, 'ip.json'),
    `${JSON.stringify({
      $schema: 'mmg://schemas/ip/1.0.0',
      schemaVersion: '1.0.0',
      id: IP_ID,
      entityType: 'ip',
      title: 'LSM Studio IP',
      slug: 'lsm-studio',
      status: 'active',
      description: 'Flagship narrative universe spanning interactive books and creative tooling.',
      tags: ['flagship-ip', 'worldbuilding'],
    }, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(ipDir, 'lore.md'),
    '# World Lore\n\nThe Starlight Cartographers chart forgotten astral corridors.\n',
  );

  const assetADir = path.join(ipDir, 'assets', 'lsm-studio-application');
  fs.mkdirSync(assetADir, { recursive: true });
  fs.writeFileSync(
    path.join(assetADir, 'asset.json'),
    `${JSON.stringify({
      $schema: 'mmg://schemas/asset/1.0.0',
      schemaVersion: '1.0.0',
      id: ASSET_A,
      entityType: 'asset',
      title: 'LSM Studio Application',
      slug: 'lsm-studio-application',
      assetType: 'software',
      status: 'published',
      ipId: IP_ID,
      description: 'Desktop manuscript studio with deterministic export pipelines.',
      tags: ['desktop-suite', 'manuscript'],
    }, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(assetADir, 'summary.md'),
    'LSM Studio ships BookCrafter and related tools for authors.\n',
  );
  fs.mkdirSync(path.join(assetADir, 'docs'), { recursive: true });
  fs.writeFileSync(
    path.join(assetADir, 'docs', 'brief.md'),
    '# Creative Brief\n\nIncludes the Quantum Typesetter engine for dual-column layouts.\n',
  );

  const assetBDir = path.join(ipDir, 'assets', 'other-tool');
  fs.mkdirSync(assetBDir, { recursive: true });
  fs.writeFileSync(
    path.join(assetBDir, 'asset.json'),
    `${JSON.stringify({
      $schema: 'mmg://schemas/asset/1.0.0',
      schemaVersion: '1.0.0',
      id: ASSET_B,
      entityType: 'asset',
      title: 'Other Tool',
      slug: 'other-tool',
      assetType: 'software',
      status: 'published',
      ipId: IP_ID,
    }, null, 2)}\n`,
  );

  // Wiki vault with maintained pages
  const vaultRoot = resolveVault(fixture);
  initVault(vaultRoot);
  fs.mkdirSync(path.join(vaultRoot, 'concepts'), { recursive: true });
  fs.writeFileSync(
    path.join(vaultRoot, 'concepts', 'obsidian-bridge.md'),
    [
      '---',
      'title: Obsidian Bridge Architecture',
      'description: Explains bidirectional markdown sync with local vaults.',
      'tags: [wiki-sync, knowledge-graph]',
      'status: active',
      '---',
      '',
      '# Obsidian Bridge Architecture',
      '',
      'Uses deterministic frontmatter hashing and Zettelkasten backlink resolution.',
      '',
    ].join('\n'),
  );

  // Blog + Journal Article
  const blogsDir = path.join(fixture, 'blogs');
  fs.mkdirSync(blogsDir, { recursive: true });
  fs.writeFileSync(
    path.join(blogsDir, 'meaningfulness.json'),
    `${JSON.stringify({
      $schema: 'mmg://schemas/blog/1.0.0',
      schemaVersion: '1.0.0',
      id: BLOG_ID,
      entityType: 'blog',
      title: 'Meaningfulness Journal',
      slug: 'meaningfulness',
      description: 'Essays on deliberate craft, attention, and creative longevity.',
      status: 'enabled',
      topics: ['attention-ecology', 'craft'],
    }, null, 2)}\n`,
  );

  const articlesDir = path.join(fixture, 'journal', 'articles');
  fs.mkdirSync(articlesDir, { recursive: true });
  fs.writeFileSync(
    path.join(articlesDir, `${ARTICLE_ID}.json`),
    `${JSON.stringify({
      $schema: 'mmg://schemas/journal_article/1.0.0',
      schemaVersion: '1.0.0',
      id: ARTICLE_ID,
      entityType: 'journal_article',
      blogId: BLOG_ID,
      title: 'The Architecture of Deep Focus',
      editorialStatus: 'draft',
      article: {
        slug: 'architecture-of-deep-focus',
        summary: 'Practical rituals for uninterrupted studio blocks.',
        tags: ['deep-work', 'studio-rituals'],
        markdown: '# Deep Focus\n\nProtect your morning cadence with acoustic sanctuary windows.\n',
      },
    }, null, 2)}\n`,
  );

  // Task + Project
  const tasksDir = path.join(fixture, 'tasks');
  fs.mkdirSync(tasksDir, { recursive: true });
  fs.writeFileSync(
    path.join(tasksDir, `${TASK_ID}.json`),
    `${JSON.stringify({
      $schema: 'mmg://schemas/task/1.0.0',
      schemaVersion: '1.0.0',
      id: TASK_ID,
      entityType: 'task',
      title: 'Verify Release Checklist',
      status: 'in_progress',
      priority: 'high',
      description: 'Audit cryptographic signing certificates before packaging.',
      tags: ['release-ops', 'signing'],
    }, null, 2)}\n`,
  );

  const projectsDir = path.join(fixture, 'projects');
  fs.mkdirSync(projectsDir, { recursive: true });
  fs.writeFileSync(
    path.join(projectsDir, `${PROJECT_ID}.json`),
    `${JSON.stringify({
      $schema: 'mmg://schemas/project/1.0.0',
      schemaVersion: '1.0.0',
      id: PROJECT_ID,
      entityType: 'project',
      title: 'Project Aurora',
      status: 'active',
      description: 'Cross-device synchronisation initiative for field researchers.',
      tags: ['mobile-sync', 'field-ops'],
    }, null, 2)}\n`,
  );
});

describe('searchLibrary', () => {
  it('returns exact ID as primary hit', () => {
    const index = rebuildIndex(fixture);
    const asset = index.entities.find((e) => e.entityType === 'asset');
    expect(asset).toBeTruthy();
    const result = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: asset!.id },
    });
    expect(result.hits[0]?.kind).toBe('exact_id');
    expect(result.hits[0]?.entityId).toBe(asset!.id);
  });

  it('supports structured facets with deterministic ordering', () => {
    const index = rebuildIndex(fixture);
    const result = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { facets: { entityType: 'asset' }, limit: 100 },
    });
    expect(result.hits.length).toBeGreaterThan(0);
    expect(result.hits.every((h) => h.entityType === 'asset')).toBe(true);
    const ids = result.hits.map((h) => h.entityId);
    const sorted = [...ids].sort((a, b) => a.localeCompare(b));
    // score-tied facet hits sort by entityType then id — all assets so ids ascending
    expect(ids).toEqual(sorted);
  });

  it('finds markdown with provenance excerpt', () => {
    const index = rebuildIndex(fixture);
    const result = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'LSM Studio', includeMarkdown: true },
    });
    const md = result.hits.find((h) => h.kind === 'markdown');
    expect(md).toBeTruthy();
    expect(md?.provenance).toMatch(/\.md$/);
    expect(md?.excerpt?.length).toBeGreaterThan(0);
  });

  it('indexes and searches Wiki pages by title, body, tags, and wiki_page facet', () => {
    const index = rebuildIndex(fixture);

    const titleRes = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'Obsidian Bridge' },
    });
    expect(titleRes.hits.some((h) => h.entityType === 'wiki_page' && h.kind === 'title')).toBe(true);

    const bodyRes = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'Zettelkasten backlink', includeMarkdown: true },
    });
    const bodyHit = bodyRes.hits.find((h) => h.entityType === 'wiki_page');
    expect(bodyHit).toBeTruthy();
    expect(bodyHit?.kind).toBe('markdown');
    expect(bodyHit?.path).toBe('concepts/obsidian-bridge.md');
    expect(bodyHit?.excerpt).toContain('Zettelkasten');

    const facetRes = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { facets: { entityType: 'wiki_page' } },
    });
    expect(facetRes.hits.length).toBeGreaterThan(0);
    expect(facetRes.hits.every((h) => h.entityType === 'wiki_page')).toBe(true);
    expect(facetRes.facets.entityTypes.some((f) => f.value === 'wiki_page' && f.count > 0)).toBe(true);
  });

  it('searches IP and Asset custom markdown files and JSON description/tags', () => {
    const index = rebuildIndex(fixture);

    const ipLore = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'Starlight Cartographers', includeMarkdown: true },
    });
    const loreHit = ipLore.hits.find((h) => h.entityId === IP_ID && h.kind === 'markdown');
    expect(loreHit).toBeTruthy();
    expect(loreHit?.provenance).toMatch(/lore\.md$/);
    expect(loreHit?.excerpt).toContain('Starlight Cartographers');

    const assetBrief = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'Quantum Typesetter', includeMarkdown: true },
    });
    const briefHit = assetBrief.hits.find((h) => h.entityId === ASSET_A && h.kind === 'markdown');
    expect(briefHit).toBeTruthy();
    expect(briefHit?.provenance).toMatch(/docs\/brief\.md$/);
    // Child asset markdown should not be double-attributed to parent IP
    expect(assetBrief.hits.some((h) => h.entityId === IP_ID)).toBe(false);

    const ipDesc = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'Flagship narrative universe' },
    });
    expect(ipDesc.hits.some((h) => h.entityId === IP_ID && h.kind === 'metadata')).toBe(true);

    const assetTag = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'desktop-suite' },
    });
    expect(assetTag.hits.some((h) => h.entityId === ASSET_A && h.kind === 'tag')).toBe(true);
  });

  it('searches Blog and journal_article title, tags, summary, and markdown body', () => {
    const index = rebuildIndex(fixture);

    const blogTitle = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'Meaningfulness Journal' },
    });
    expect(blogTitle.hits.some((h) => h.entityType === 'blog' && h.entityId === BLOG_ID)).toBe(true);

    const blogTopic = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'attention-ecology' },
    });
    expect(blogTopic.hits.some((h) => h.entityType === 'blog' && h.kind === 'tag')).toBe(true);

    const articleSummary = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'uninterrupted studio blocks' },
    });
    const summaryHit = articleSummary.hits.find((h) => h.entityType === 'journal_article');
    expect(summaryHit).toBeTruthy();
    expect(summaryHit?.kind).toBe('metadata');
    expect(summaryHit?.blogId).toBe(BLOG_ID);

    const articleTag = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'studio-rituals' },
    });
    expect(articleTag.hits.some((h) => h.entityType === 'journal_article' && h.kind === 'tag')).toBe(true);

    const articleBody = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'acoustic sanctuary windows', includeMarkdown: true },
    });
    const bodyHit = articleBody.hits.find((h) => h.entityType === 'journal_article' && h.kind === 'markdown');
    expect(bodyHit).toBeTruthy();
    expect(bodyHit?.excerpt).toContain('acoustic sanctuary windows');
    expect(bodyHit?.blogId).toBe(BLOG_ID);
  });

  it('searches Task and Project descriptions and tags', () => {
    const index = rebuildIndex(fixture);

    const taskDesc = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'cryptographic signing certificates' },
    });
    expect(taskDesc.hits.some((h) => h.entityId === TASK_ID && h.entityType === 'task' && h.kind === 'metadata')).toBe(true);

    const taskTag = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'release-ops' },
    });
    expect(taskTag.hits.some((h) => h.entityId === TASK_ID && h.kind === 'tag')).toBe(true);

    const projectDesc = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'field researchers' },
    });
    expect(projectDesc.hits.some((h) => h.entityId === PROJECT_ID && h.entityType === 'project' && h.kind === 'metadata')).toBe(true);

    const projectTag = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'mobile-sync' },
    });
    expect(projectTag.hits.some((h) => h.entityId === PROJECT_ID && h.kind === 'tag')).toBe(true);
  });

  it('resolves parent IP and Project context, normalizes slug/path separators, and indexes nested JSON metadata', () => {
    const caldwellIpId = 'MMG-IP-01J2Z6M5Y7E6K4H0F8N9XQ3C01';
    const fracturedAssetId = 'MMG-ASSET-01J2Z6M5Y7E6K4H0F8N9XQ3C02';
    const childTaskId = 'MMG-TASK-01J2Z6M5Y7E6K4H0F8N9XQ3C03';

    const caldwellIpDir = path.join(fixture, 'ip', 'the-caldwell-legacy');
    fs.mkdirSync(caldwellIpDir, { recursive: true });
    fs.writeFileSync(
      path.join(caldwellIpDir, 'ip.json'),
      `${JSON.stringify(
        {
          $schema: 'mmg://schemas/ip/1.0.0',
          schemaVersion: '1.0.0',
          id: caldwellIpId,
          entityType: 'ip',
          title: 'The Caldwell Legacy',
          slug: 'the-caldwell-legacy',
          status: 'active',
          createdAt: '2026-01-15T10:00:00Z',
          series: 'Chronicles of the Shattered Spire',
          metadata: {
            universe: 'Obsidian Horizon',
            tagline: 'Every empire leaves an echo',
          },
        },
        null,
        2,
      )}\n`,
    );

    const fracturedDir = path.join(caldwellIpDir, 'assets', 'a-fractured-utopia');
    fs.mkdirSync(fracturedDir, { recursive: true });
    fs.writeFileSync(
      path.join(fracturedDir, 'asset.json'),
      `${JSON.stringify(
        {
          $schema: 'mmg://schemas/asset/1.0.0',
          schemaVersion: '1.0.0',
          id: fracturedAssetId,
          entityType: 'asset',
          title: 'A Fractured Utopia',
          slug: 'a-fractured-utopia',
          assetType: 'book',
          status: 'draft',
          ipId: caldwellIpId,
          subtitle: 'Book One of the Glass Commonwealth',
          externalAssetFolder: 'D:/Studio/Manuscripts/Glass-Commonwealth-Vol1',
          book: {
            author: 'E. V. Thorne',
          },
          metadata: {
            imprint: 'Northstar Literary',
          },
          url: 'https://example.invalid/ignore-this-noise-url',
        },
        null,
        2,
      )}\n`,
    );

    fs.writeFileSync(
      path.join(fixture, 'tasks', `${childTaskId}.json`),
      `${JSON.stringify(
        {
          $schema: 'mmg://schemas/task/1.0.0',
          schemaVersion: '1.0.0',
          id: childTaskId,
          entityType: 'task',
          title: 'Finalise Copyedit Pass',
          status: 'todo',
          priority: 'medium',
          projectId: PROJECT_ID,
        },
        null,
        2,
      )}\n`,
    );

    const index = rebuildIndex(fixture);

    // 1. Searching parent IP title returns both the IP (ranked higher) and child asset with IP excerpt
    const ipSearch = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'The Caldwell Legacy' },
    });
    const ipHitIdx = ipSearch.hits.findIndex((h) => h.entityId === caldwellIpId);
    const assetHitIdx = ipSearch.hits.findIndex((h) => h.entityId === fracturedAssetId);
    expect(ipHitIdx).toBeGreaterThanOrEqual(0);
    expect(assetHitIdx).toBeGreaterThanOrEqual(0);
    expect(ipHitIdx).toBeLessThan(assetHitIdx);
    expect(ipSearch.hits[ipHitIdx]!.score).toBeGreaterThan(ipSearch.hits[assetHitIdx]!.score);
    expect(ipSearch.hits[assetHitIdx]!.kind).toBe('metadata');
    expect(ipSearch.hits[assetHitIdx]!.excerpt).toBe('IP: The Caldwell Legacy');

    // Partial IP query still ranks IP above its child asset
    const partialSearch = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'Caldwell' },
    });
    const partialIpIdx = partialSearch.hits.findIndex((h) => h.entityId === caldwellIpId);
    const partialAssetIdx = partialSearch.hits.findIndex((h) => h.entityId === fracturedAssetId);
    expect(partialIpIdx).toBeGreaterThanOrEqual(0);
    expect(partialAssetIdx).toBeGreaterThan(partialIpIdx);
    expect(partialSearch.hits[partialAssetIdx]!.excerpt).toBe('IP: The Caldwell Legacy');

    // Parent Project resolution on child task
    const projectSearch = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'Project Aurora' },
    });
    const projIdx = projectSearch.hits.findIndex((h) => h.entityId === PROJECT_ID);
    const childTaskIdx = projectSearch.hits.findIndex((h) => h.entityId === childTaskId);
    expect(projIdx).toBeGreaterThanOrEqual(0);
    expect(childTaskIdx).toBeGreaterThan(projIdx);
    expect(projectSearch.hits[childTaskIdx]!.excerpt).toBe('Project: Project Aurora');

    // 2. Separator-normalized slug and path matching
    expect(normalizeSearchText('ip/the-caldwell-legacy/assets/a-fractured-utopia/asset.json')).toBe(
      'ip the caldwell legacy assets a fractured utopia asset.json',
    );
    const slugSearch = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'the-caldwell-legacy' },
    });
    expect(slugSearch.hits.some((h) => h.entityId === caldwellIpId)).toBe(true);
    expect(slugSearch.hits.some((h) => h.entityId === fracturedAssetId)).toBe(true);

    const pathSearch = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'the caldwell legacy assets a fractured utopia' },
    });
    expect(pathSearch.hits.some((h) => h.entityId === fracturedAssetId)).toBe(true);

    // 3. Comprehensive nested custom JSON metadata fields
    for (const [needle, expectedId] of [
      ['Chronicles of the Shattered Spire', caldwellIpId],
      ['Obsidian Horizon', caldwellIpId],
      ['Every empire leaves an echo', caldwellIpId],
      ['Glass Commonwealth', fracturedAssetId],
      ['E. V. Thorne', fracturedAssetId],
      ['Northstar Literary', fracturedAssetId],
      ['Glass Commonwealth Vol1', fracturedAssetId],
    ] as const) {
      const res = searchLibrary({
        libraryRoot: fixture,
        index,
        query: { q: needle },
      });
      expect(
        res.hits.some((h) => h.entityId === expectedId && h.kind === 'metadata'),
        `expected "${needle}" to match ${expectedId}`,
      ).toBe(true);
    }

    // Noise URL / schema / timestamp keys are skipped
    const noiseUrlRes = searchLibrary({
      libraryRoot: fixture,
      index,
      query: { q: 'ignore-this-noise-url' },
    });
    expect(noiseUrlRes.hits.some((h) => h.entityId === fracturedAssetId)).toBe(false);
  });
});

describe('buildContextPackage', () => {
  it('bounds asset-scoped packages to one asset neighbourhood', () => {
    const index = rebuildIndex(fixture);
    const asset = index.entities.find((e) => e.entityType === 'asset' && e.title?.includes('LSM'));
    expect(asset).toBeTruthy();
    const pkg = buildContextPackage({
      libraryRoot: fixture,
      index,
      scope: 'asset',
      focusId: asset!.id,
    });
    expect(pkg.bounded).toBe(true);
    expect(pkg.summary.includedIds).toContain(asset!.id);
    expect(pkg.summary.entityCount).toBeLessThan(index.entities.length);
    expect(pkg.markdownExcerpts.length).toBeGreaterThanOrEqual(0);
  });

  it('caps global packages', () => {
    const index = rebuildIndex(fixture);
    const pkg = buildContextPackage({
      libraryRoot: fixture,
      index,
      scope: 'global',
    });
    expect(pkg.summary.entityCount).toBeLessThanOrEqual(40);
  });
});
