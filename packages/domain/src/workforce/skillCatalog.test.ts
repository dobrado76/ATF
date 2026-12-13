import { describe, expect, it } from 'vitest';
import {
  createCuratedCatalogProvider,
  createGithubCatalogProvider,
  defaultSkillCatalogProviders,
  fetchTopSkillCatalog,
  isTopCatalogCacheFresh,
  mergeCatalogHits,
  positionSkillSearchQueries,
  TOP_CATALOG_TTL_MS,
  type CatalogSkillHit,
} from './skillCatalog.js';

describe('skill catalog', () => {
  it('does not register Skills.sh (Vercel OIDC only; not usable from MCC)', () => {
    expect(defaultSkillCatalogProviders().some((provider) => provider.id === 'skills_sh' as never)).toBe(false);
  });

  it('treats top-catalog cache as fresh for 24 hours', () => {
    const fetchedAt = new Date('2026-11-13T00:00:00.000Z').toISOString();
    expect(isTopCatalogCacheFresh(fetchedAt, Date.parse('2026-11-13T12:00:00.000Z'))).toBe(true);
    expect(isTopCatalogCacheFresh(fetchedAt, Date.parse('2026-11-13T00:00:00.000Z') + TOP_CATALOG_TTL_MS)).toBe(false);
  });

  it('aggregates a top board from ClawHub list + curated when SkillsMP is unused', async () => {
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('clawhub.ai/api/v1/skills?')) {
        return new Response(JSON.stringify({
          items: [{
            ownerHandle: 'demo',
            slug: 'top-skill',
            displayName: 'Top Skill',
            summary: 'Popular package',
            stats: { downloads: 9000, stars: 100 },
          }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;
    const result = await fetchTopSkillCatalog({
      fetchImpl,
      skillsMpSeeds: [],
      limit: 10,
    });
    expect(result.hits.some((hit) => hit.name === 'Top Skill')).toBe(true);
    expect(result.hits.some((hit) => hit.source === 'curated')).toBe(true);
  });

  it('treats a pasted GitHub URL as an install candidate', async () => {
    const result = await createGithubCatalogProvider().search({
      query: 'https://github.com/anthropics/skills/tree/main/skills/docx',
    });
    expect('hits' in result && result.hits[0]?.installKind).toBe('github');
  });

  it('filters curated Anthropic examples', async () => {
    const result = await createCuratedCatalogProvider().search({ query: 'pdf' });
    expect('hits' in result && result.hits.some((item) => item.name === 'pdf')).toBe(true);
  });

  it('deduplicates identical install refs across sources', () => {
    const a: CatalogSkillHit = {
      catalogId: 'a',
      source: 'skillsmp',
      name: 'docx',
      description: 'A',
      installKind: 'github',
      installRef: 'https://github.com/anthropics/skills/tree/main/skills/docx',
      stars: 10,
    };
    const b: CatalogSkillHit = {
      catalogId: 'b',
      source: 'curated',
      name: 'docx',
      description: 'B',
      installKind: 'github',
      installRef: 'https://github.com/anthropics/skills/tree/main/skills/docx',
    };
    const merged = mergeCatalogHits([[a], [b]]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.source).toBe('curated');
  });

  it('builds position search queries', () => {
    const queries = positionSkillSearchQueries({
      title: 'Advisor',
      responsibilities: ['Frame decisions', 'Recommend without executing'],
      requiredCapabilities: ['review'],
    });
    expect(queries[0]).toBe('advisor');
    expect(queries.some((item) => item.includes('review'))).toBe(true);
  });
});
