import {
  isScientificPaperPlatform,
  PLATFORM_URL_HOSTS,
  type ScientificPaperPlatform,
} from './scientificPlatforms.js';
import { OUTREACH_CHANNEL_HOSTS } from './outreachChannels.js';

export type ArticleMatchState = 'match' | 'mismatch' | 'unknown';

export type LinkVerificationResult = {
  /** Publication or promotion record id. */
  publicationId: string;
  platform: string;
  url: string;
  live: boolean;
  httpStatus: number | null;
  hostMatchesPlatform: boolean;
  articleMatch: ArticleMatchState;
  matchEvidence: string[];
  checkedAt: string;
  error?: string;
};

export type PublicationLike = {
  id: string;
  platform: string;
  url?: string;
  doi?: string;
  title?: string;
  status?: string;
};

export function coverageStateAfterVerification(
  coverageState: string,
  verification?: LinkVerificationResult,
): string {
  if (verification?.live && verification.articleMatch === 'match') return 'satisfied';
  return coverageState;
}

export function urlMatchesPlatform(url: string, platform: string): boolean {
  let allowed: string[] | undefined;
  if (isScientificPaperPlatform(platform)) {
    allowed = PLATFORM_URL_HOSTS[platform as ScientificPaperPlatform];
  } else {
    allowed = OUTREACH_CHANNEL_HOSTS[platform];
  }
  if (!allowed || allowed.length === 0) return true;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return allowed.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

function titleTokens(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3);
}

function normalizeDoi(doi?: string): string | null {
  if (!doi) return null;
  return doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').trim().toLowerCase();
}

export function assessArticleMatch(input: {
  body: string;
  expectedTitle: string;
  expectedDoi?: string;
}): { articleMatch: ArticleMatchState; matchEvidence: string[] } {
  const evidence: string[] = [];
  const haystack = input.body.toLowerCase();
  const tokens = titleTokens(input.expectedTitle);
  if (tokens.length === 0) {
    return { articleMatch: 'unknown', matchEvidence: ['No significant title tokens to compare'] };
  }
  const matched = tokens.filter((t) => haystack.includes(t));
  const ratio = matched.length / tokens.length;
  evidence.push(`Title token overlap ${matched.length}/${tokens.length}`);

  const doi = normalizeDoi(input.expectedDoi);
  if (doi) {
    if (haystack.includes(doi)) {
      evidence.push(`DOI ${doi} found in page`);
      return { articleMatch: 'match', matchEvidence: evidence };
    }
    evidence.push(`DOI ${doi} not found in page`);
  }

  if (ratio >= 0.5) return { articleMatch: 'match', matchEvidence: evidence };
  if (ratio >= 0.25) {
    evidence.push('Partial title overlap only');
    return { articleMatch: 'unknown', matchEvidence: evidence };
  }
  return { articleMatch: 'mismatch', matchEvidence: evidence };
}

export async function verifyPublicationLink(input: {
  publicationId: string;
  url: string;
  platform: string;
  expectedTitle: string;
  expectedDoi?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<LinkVerificationResult> {
  const checkedAt = new Date().toISOString();
  const hostMatchesPlatform = urlMatchesPlatform(input.url, input.platform);
  const fetchFn = input.fetchImpl ?? globalThis.fetch;
  if (!fetchFn) {
    return {
      publicationId: input.publicationId,
      platform: input.platform,
      url: input.url,
      live: false,
      httpStatus: null,
      hostMatchesPlatform,
      articleMatch: 'unknown',
      matchEvidence: [],
      checkedAt,
      error: 'fetch unavailable in this environment',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 15000);
  try {
    const response = await fetchFn(input.url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'MMG-Control-Centre/0.1 link-verifier' },
    });
    const live = response.status >= 200 && response.status < 400;
    const contentType = response.headers.get('content-type') ?? '';
    let body = '';
    if (live && contentType.includes('text')) {
      body = (await response.text()).slice(0, 120_000);
    }
    const { articleMatch, matchEvidence } = body
      ? assessArticleMatch({
          body,
          expectedTitle: input.expectedTitle,
          expectedDoi: input.expectedDoi,
        })
      : { articleMatch: 'unknown' as ArticleMatchState, matchEvidence: ['Non-text or empty response body'] };

    if (!hostMatchesPlatform) {
      matchEvidence.unshift('URL host does not match expected platform');
    }

    return {
      publicationId: input.publicationId,
      platform: input.platform,
      url: input.url,
      live,
      httpStatus: response.status,
      hostMatchesPlatform,
      articleMatch,
      matchEvidence,
      checkedAt,
    };
  } catch (err) {
    return {
      publicationId: input.publicationId,
      platform: input.platform,
      url: input.url,
      live: false,
      httpStatus: null,
      hostMatchesPlatform,
      articleMatch: 'unknown',
      matchEvidence: hostMatchesPlatform ? [] : ['URL host does not match expected platform'],
      checkedAt,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}
