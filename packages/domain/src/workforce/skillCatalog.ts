export type SkillCatalogSourceId = 'skillsmp' | 'clawhub' | 'github' | 'curated';

export type CatalogSkillHit = {
  /** Stable id within the provider, not the Skills Bank id. */
  catalogId: string;
  source: SkillCatalogSourceId;
  name: string;
  description: string;
  author?: string;
  version?: string;
  stars?: number;
  downloads?: number;
  tags?: string[];
  categories?: string[];
  /** Public page for humans. */
  listingUrl?: string;
  /** Best install target: GitHub tree/repo URL or ClawHub download reference. */
  installKind: 'github' | 'clawhub' | 'unavailable';
  installRef?: string;
  warnings?: string[];
};

export type CatalogSearchInput = {
  query: string;
  limit?: number;
  sources?: SkillCatalogSourceId[];
  /** Optional occupation/category hint (SkillsMP). */
  occupation?: string;
  category?: string;
};

export type CatalogSearchResult = {
  hits: CatalogSkillHit[];
  errors: Array<{ source: SkillCatalogSourceId; message: string }>;
};

export type SkillCatalogProvider = {
  id: SkillCatalogSourceId;
  label: string;
  /** When false, search reports a clear limitation instead of calling the network. */
  available: boolean;
  unavailableReason?: string;
  search(input: CatalogSearchInput): Promise<{ hits: CatalogSkillHit[] } | { ok: false; message: string }>;
};

const CURATED: CatalogSkillHit[] = [
  {
    catalogId: 'curated:anthropics/skills/docx',
    source: 'curated',
    name: 'docx',
    description: 'Create and edit Word documents (Anthropic example skills).',
    author: 'anthropics',
    tags: ['documents', 'office'],
    listingUrl: 'https://github.com/anthropics/skills/tree/main/skills/docx',
    installKind: 'github',
    installRef: 'https://github.com/anthropics/skills/tree/main/skills/docx',
  },
  {
    catalogId: 'curated:anthropics/skills/pdf',
    source: 'curated',
    name: 'pdf',
    description: 'Create and edit PDF documents (Anthropic example skills).',
    author: 'anthropics',
    tags: ['documents', 'pdf'],
    listingUrl: 'https://github.com/anthropics/skills/tree/main/skills/pdf',
    installKind: 'github',
    installRef: 'https://github.com/anthropics/skills/tree/main/skills/pdf',
  },
  {
    catalogId: 'curated:anthropics/skills/xlsx',
    source: 'curated',
    name: 'xlsx',
    description: 'Create and edit spreadsheets (Anthropic example skills).',
    author: 'anthropics',
    tags: ['documents', 'spreadsheet'],
    listingUrl: 'https://github.com/anthropics/skills/tree/main/skills/xlsx',
    installKind: 'github',
    installRef: 'https://github.com/anthropics/skills/tree/main/skills/xlsx',
  },
  {
    catalogId: 'curated:anthropics/skills/webapp-testing',
    source: 'curated',
    name: 'webapp-testing',
    description: 'Test local web apps with Playwright (Anthropic example skills).',
    author: 'anthropics',
    tags: ['testing', 'web'],
    listingUrl: 'https://github.com/anthropics/skills/tree/main/skills/webapp-testing',
    installKind: 'github',
    installRef: 'https://github.com/anthropics/skills/tree/main/skills/webapp-testing',
  },
];

export function createCuratedCatalogProvider(): SkillCatalogProvider {
  return {
    id: 'curated',
    label: 'Curated (Anthropic examples)',
    available: true,
    async search(input) {
      const q = input.query.trim().toLowerCase();
      const hits = CURATED.filter((item) => {
        if (!q) return true;
        return `${item.name} ${item.description} ${(item.tags ?? []).join(' ')}`.toLowerCase().includes(q);
      }).slice(0, input.limit ?? 20);
      return { hits };
    },
  };
}

export function createGithubCatalogProvider(): SkillCatalogProvider {
  return {
    id: 'github',
    label: 'GitHub URL',
    available: true,
    async search(input) {
      const raw = input.query.trim();
      if (!/^https?:\/\/(www\.)?github\.com\//i.test(raw) && !/^github\.com\//i.test(raw)) {
        return { hits: [] };
      }
      const url = raw.includes('://') ? raw : `https://${raw}`;
      return {
        hits: [{
          catalogId: `github:${url}`,
          source: 'github',
          name: url.split('/').filter(Boolean).slice(-1)[0] ?? 'github-skill',
          description: 'Install from this GitHub repository or skill folder URL.',
          listingUrl: url,
          installKind: 'github',
          installRef: url,
        }],
      };
    },
  };
}

export function createSkillsMpCatalogProvider(options?: {
  fetchImpl?: typeof fetch;
  apiKey?: string;
}): SkillCatalogProvider {
  const fetchImpl = options?.fetchImpl ?? fetch;
  return {
    id: 'skillsmp',
    label: 'SkillsMP',
    available: true,
    async search(input) {
      const q = input.query.trim();
      if (!q) return { hits: [] };
      const params = new URLSearchParams({
        q,
        limit: String(Math.min(input.limit ?? 20, 50)),
        sortBy: 'stars',
      });
      if (input.occupation) params.set('occupation', input.occupation);
      if (input.category) params.set('category', input.category);
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'User-Agent': 'MMG-Control-Centre-skills-marketplace',
      };
      if (options?.apiKey) headers.Authorization = `Bearer ${options.apiKey}`;
      const response = await fetchImpl(`https://skillsmp.com/api/v1/skills/search?${params}`, { headers });
      if (!response.ok) {
        return { ok: false, message: `SkillsMP HTTP ${response.status}` };
      }
      const body = await response.json() as {
        success?: boolean;
        data?: { skills?: Array<Record<string, unknown>> };
      };
      if (!body.success || !Array.isArray(body.data?.skills)) {
        return { ok: false, message: 'SkillsMP returned an unexpected response.' };
      }
      const hits: CatalogSkillHit[] = body.data.skills.map((item) => {
        const githubUrl = typeof item.githubUrl === 'string' ? item.githubUrl : undefined;
        return {
          catalogId: `skillsmp:${String(item.id ?? item.name ?? '')}`,
          source: 'skillsmp' as const,
          name: String(item.name ?? 'skill'),
          description: String(item.description ?? ''),
          author: typeof item.author === 'string' ? item.author : undefined,
          stars: typeof item.stars === 'number' ? item.stars : undefined,
          listingUrl: typeof item.skillUrl === 'string' ? item.skillUrl : githubUrl,
          installKind: githubUrl ? 'github' : 'unavailable',
          installRef: githubUrl,
          warnings: githubUrl ? undefined : ['No GitHub URL in catalog metadata; cannot install automatically.'],
        };
      });
      return { hits };
    },
  };
}

export function createClawHubCatalogProvider(options?: {
  fetchImpl?: typeof fetch;
}): SkillCatalogProvider {
  const fetchImpl = options?.fetchImpl ?? fetch;
  return {
    id: 'clawhub',
    label: 'ClawHub',
    available: true,
    async search(input) {
      const q = input.query.trim();
      if (!q) return { hits: [] };
      const params = new URLSearchParams({
        q,
        limit: String(Math.min(input.limit ?? 20, 50)),
        nonSuspiciousOnly: 'true',
      });
      const response = await fetchImpl(`https://clawhub.ai/api/v1/search?${params}`, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'MMG-Control-Centre-skills-marketplace',
        },
      });
      if (!response.ok) {
        return { ok: false, message: `ClawHub HTTP ${response.status}` };
      }
      const body = await response.json() as { results?: Array<Record<string, unknown>> };
      if (!Array.isArray(body.results)) return { ok: false, message: 'ClawHub returned an unexpected response.' };
      const hits: CatalogSkillHit[] = body.results.map((item) => {
        const owner = String(item.ownerHandle ?? (item.owner as { handle?: string } | undefined)?.handle ?? '');
        const slug = String(item.slug ?? '');
        const install = item.install as { kind?: string; reference?: string; sourceUrl?: string | null } | undefined;
        const sourceUrl = typeof install?.sourceUrl === 'string' ? install.sourceUrl : undefined;
        const reference = typeof install?.reference === 'string' ? install.reference : (owner && slug ? `${owner}/${slug}` : slug);
        const listingPath = typeof item.canonicalUrl === 'string' ? item.canonicalUrl : `/${owner}/skills/${slug}`;
        return {
          catalogId: `clawhub:${String(item.id ?? reference)}`,
          source: 'clawhub' as const,
          name: String(item.displayName ?? slug),
          description: String(item.summary ?? ''),
          author: owner || undefined,
          downloads: typeof item.downloads === 'number' ? item.downloads : undefined,
          listingUrl: `https://clawhub.ai${listingPath.startsWith('/') ? listingPath : `/${listingPath}`}`,
          installKind: sourceUrl ? 'github' : 'clawhub',
          installRef: sourceUrl ?? reference,
          warnings: sourceUrl
            ? undefined
            : ['ClawHub-hosted package; MCC will download the published ZIP when you install.'],
        };
      });
      return { hits };
    },
  };
}

export function defaultSkillCatalogProviders(options?: {
  fetchImpl?: typeof fetch;
  skillsMpApiKey?: string;
}): SkillCatalogProvider[] {
  return [
    createSkillsMpCatalogProvider({ fetchImpl: options?.fetchImpl, apiKey: options?.skillsMpApiKey }),
    createClawHubCatalogProvider({ fetchImpl: options?.fetchImpl }),
    createGithubCatalogProvider(),
    createCuratedCatalogProvider(),
  ];
}

/** Deduplicate by install ref / name+author across providers. Prefer curated, then higher stars. */
export function mergeCatalogHits(groups: CatalogSkillHit[][]): CatalogSkillHit[] {
  const rank = (hit: CatalogSkillHit) => {
    const sourceRank = hit.source === 'curated' ? 5 : hit.source === 'skillsmp' ? 4 : hit.source === 'clawhub' ? 3 : hit.source === 'github' ? 2 : 1;
    return sourceRank * 1_000_000 + (hit.stars ?? hit.downloads ?? 0);
  };
  const byKey = new Map<string, CatalogSkillHit>();
  for (const hit of groups.flat()) {
    const key = (hit.installRef ?? `${hit.author ?? ''}/${hit.name}`).toLowerCase();
    const existing = byKey.get(key);
    if (!existing || rank(hit) > rank(existing)) byKey.set(key, hit);
  }
  return [...byKey.values()].sort((a, b) => rank(b) - rank(a));
}

export async function searchSkillCatalogs(
  providers: readonly SkillCatalogProvider[],
  input: CatalogSearchInput,
): Promise<CatalogSearchResult> {
  const wanted = input.sources?.length
    ? providers.filter((provider) => input.sources!.includes(provider.id))
    : [...providers];
  const errors: CatalogSearchResult['errors'] = [];
  const groups: CatalogSkillHit[][] = [];
  await Promise.all(wanted.map(async (provider) => {
    if (!provider.available) {
      errors.push({ source: provider.id, message: provider.unavailableReason ?? 'Unavailable.' });
      return;
    }
    try {
      const result = await provider.search(input);
      if ('ok' in result && result.ok === false) {
        errors.push({ source: provider.id, message: result.message });
        return;
      }
      if ('hits' in result) groups.push(result.hits);
    } catch (error) {
      errors.push({
        source: provider.id,
        message: error instanceof Error ? error.message : 'Catalog search failed.',
      });
    }
  }));
  return { hits: mergeCatalogHits(groups), errors };
}

/** Broad seeds used to approximate a SkillsMP “top by stars” board (API requires a keyword). */
export const TOP_CATALOG_SKILLSMP_SEEDS = ['agent', 'code', 'docs', 'test', 'automation', 'review'] as const;

export const TOP_CATALOG_TTL_MS = 24 * 60 * 60 * 1000;

export function isTopCatalogCacheFresh(fetchedAt: string, now = Date.now(), ttlMs = TOP_CATALOG_TTL_MS): boolean {
  const at = Date.parse(fetchedAt);
  if (!Number.isFinite(at)) return false;
  return now - at < ttlMs;
}

function mapClawHubListItem(item: Record<string, unknown>): CatalogSkillHit {
  const owner = String(item.ownerHandle ?? '');
  const slug = String(item.slug ?? '');
  const stats = (item.stats ?? {}) as Record<string, unknown>;
  const reference = owner && slug ? `${owner}/${slug}` : slug;
  return {
    catalogId: `clawhub:${reference}`,
    source: 'clawhub',
    name: String(item.displayName ?? slug),
    description: String(item.summary ?? item.description ?? ''),
    author: owner || undefined,
    downloads: typeof stats.downloads === 'number' ? stats.downloads : undefined,
    stars: typeof stats.stars === 'number' ? stats.stars : undefined,
    listingUrl: `https://clawhub.ai/${owner}/skills/${slug}`,
    installKind: 'clawhub',
    installRef: reference,
    warnings: ['ClawHub-hosted package; MCC will download the published ZIP when you install.'],
  };
}

/**
 * Aggregate a “top skills” board from SkillsMP (star-sorted seed searches),
 * ClawHub (download-sorted list), and curated Anthropic examples.
 */
export async function fetchTopSkillCatalog(options?: {
  fetchImpl?: typeof fetch;
  skillsMpApiKey?: string;
  limit?: number;
  skillsMpSeeds?: readonly string[];
}): Promise<CatalogSearchResult> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const limit = Math.min(Math.max(options?.limit ?? 40, 8), 80);
  const seeds = options?.skillsMpSeeds ?? TOP_CATALOG_SKILLSMP_SEEDS;
  const providers = defaultSkillCatalogProviders({
    fetchImpl,
    skillsMpApiKey: options?.skillsMpApiKey,
  });
  const errors: CatalogSearchResult['errors'] = [];
  const groups: CatalogSkillHit[][] = [];

  const skillsMp = providers.find((provider) => provider.id === 'skillsmp');
  if (skillsMp?.available) {
    await Promise.all(seeds.map(async (seed) => {
      try {
        const result = await skillsMp.search({ query: seed, limit: 12 });
        if ('ok' in result && result.ok === false) {
          errors.push({ source: 'skillsmp', message: `${seed}: ${result.message}` });
          return;
        }
        if ('hits' in result) groups.push(result.hits);
      } catch (error) {
        errors.push({
          source: 'skillsmp',
          message: error instanceof Error ? `${seed}: ${error.message}` : `${seed}: search failed.`,
        });
      }
    }));
  }

  try {
    const response = await fetchImpl(`https://clawhub.ai/api/v1/skills?limit=${Math.min(limit, 50)}&sort=downloads`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MMG-Control-Centre-skills-marketplace',
      },
    });
    if (!response.ok) {
      errors.push({ source: 'clawhub', message: `ClawHub HTTP ${response.status}` });
    } else {
      const body = await response.json() as { items?: Array<Record<string, unknown>> };
      if (!Array.isArray(body.items)) {
        errors.push({ source: 'clawhub', message: 'ClawHub returned an unexpected top list.' });
      } else {
        groups.push(body.items.map(mapClawHubListItem));
      }
    }
  } catch (error) {
    errors.push({
      source: 'clawhub',
      message: error instanceof Error ? error.message : 'ClawHub top list failed.',
    });
  }

  const curated = providers.find((provider) => provider.id === 'curated');
  if (curated?.available) {
    const result = await curated.search({ query: '', limit });
    if ('hits' in result) groups.push(result.hits);
  }

  return {
    hits: mergeCatalogHits(groups).slice(0, limit),
    errors,
  };
}

/** Build marketplace queries from a workforce position title/responsibilities. */
export function positionSkillSearchQueries(input: {
  title: string;
  responsibilities?: string[];
  requiredCapabilities?: string[];
}): string[] {
  const seeds = [
    input.title,
    ...(input.responsibilities ?? []).slice(0, 3),
    ...(input.requiredCapabilities ?? []).map((item) => `${item} workflow`),
  ]
    .map((item) => item.trim())
    .filter(Boolean);
  const unique = [...new Set(seeds.map((item) => item.toLowerCase()))];
  return unique.slice(0, 4);
}
