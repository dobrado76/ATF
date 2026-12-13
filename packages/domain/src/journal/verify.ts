import { applyArticlePathPattern, DEFAULT_ARTICLE_API_PATTERN, DEFAULT_PUBLIC_PATH_PATTERN, publicArticleUrl } from './article.js';
import { sha256 } from './bytes.js';

export type WebsiteVerification = {
  state: 'revision_verified' | 'site_visible' | 'hidden' | 'pending' | 'not_checked';
  message: string;
  checkedAt: string;
};

type FetchLike = (input: string, init?: { redirect?: 'manual' | 'follow' }) => Promise<{
  status: number;
  text(): Promise<string>;
  arrayBuffer?: () => Promise<ArrayBuffer>;
  headers?: { get(name: string): string | null };
}>;

export async function verifyWebsitePublication(input: {
  siteOrigin: string;
  slug: string;
  expect: 'visible' | 'hidden';
  postId: string;
  title: string;
  markdown: string;
  fetchImpl?: FetchLike;
  now?: () => Date;
  budgetMs?: number;
  intervalMs?: number;
  publicPathPattern?: string;
  articleApiPattern?: string;
}): Promise<WebsiteVerification> {
  const fetchImpl = input.fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
  const now = input.now ?? (() => new Date());
  const budgetMs = input.budgetMs ?? 0;
  const intervalMs = input.intervalMs ?? 0;
  let origin: URL;
  try {
    origin = new URL(input.siteOrigin);
  } catch {
    return {
      state: 'pending',
      message: 'Set the website origin in Journal publishing before the public page can be checked.',
      checkedAt: now().toISOString(),
    };
  }
  const articlePath = applyArticlePathPattern(input.articleApiPattern ?? DEFAULT_ARTICLE_API_PATTERN, input.slug);
  const pagePath = applyArticlePathPattern(input.publicPathPattern ?? DEFAULT_PUBLIC_PATH_PATTERN, input.slug);
  const allowedPaths = [articlePath, pagePath];
  const started = now().getTime();
  let last = 'The website has not confirmed this revision yet.';

  while (now().getTime() - started <= budgetMs) {
    try {
      const articleResponse = await fetchImpl(allowedUrl(origin, articlePath, allowedPaths), { redirect: 'follow' });
      const pageResponse = await fetchImpl(allowedUrl(origin, pagePath, allowedPaths), { redirect: 'follow' });
      const articleText = await articleResponse.text();
      const pageText = await pageResponse.text();
      if (input.expect === 'hidden') {
        const hiddenJson = articleResponse.status === 200 && (articleText.trim() === 'null' || articleText.trim() === '');
        const hiddenPage = pageResponse.status === 404;
        if (hiddenJson && hiddenPage) {
          return {
            state: 'hidden',
            message: 'The public website is hiding this article.',
            checkedAt: now().toISOString(),
          };
        }
        last = 'The website can still show this article. That can be normal during the refresh window.';
      } else {
        const body = parseArticle(articleText);
        const pageOk = pageResponse.status === 200 && (pageText.includes(pagePath) || pageText.includes(input.title));
        if (body?.postId === input.postId && body.markdown === input.markdown && pageOk) {
          return {
            state: 'revision_verified',
            message: 'The public website is serving this revision.',
            checkedAt: now().toISOString(),
          };
        }
        if (body?.postId === input.postId && pageOk) {
          return {
            state: 'site_visible',
            message: 'The article URL is public, but the verified Markdown does not match this revision yet.',
            checkedAt: now().toISOString(),
          };
        }
        last = 'The article is not visible at its public URL yet.';
      }
    } catch {
      last = 'The website could not be checked. Publication on R2 is separate from this check.';
    }
    if (intervalMs <= 0 || now().getTime() - started + intervalMs > budgetMs) break;
    await delay(intervalMs);
  }

  return {
    state: 'pending',
    message: last,
    checkedAt: now().toISOString(),
  };
}

export function allowedSiteUrl(siteOrigin: string, pathname: string): string {
  return allowedUrl(new URL(siteOrigin), pathname, [pathname]);
}

function allowedUrl(origin: URL, pathname: string, allowedPaths: string[]): string {
  if (!allowedPaths.includes(pathname)) {
    throw new Error('Refusing to fetch outside this blog’s article routes.');
  }
  return `${origin.origin}${pathname}`;
}

function parseArticle(text: string): { postId?: string; markdown?: string; title?: string } | null {
  if (!text || text.trim() === 'null') return null;
  try {
    const parsed = JSON.parse(text) as { postId?: string; markdown?: string; title?: string } | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function expectedPublicUrl(siteOrigin: string, slug: string, pattern?: string): string {
  return publicArticleUrl(siteOrigin, slug, pattern);
}

export async function verifyPublicImage(input: {
  publicBaseUrl: string;
  key: string;
  expectedSha: string;
  fetchImpl?: FetchLike;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const base = input.publicBaseUrl.replace(/\/$/, '');
  const url = `${base}/${input.key}`;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, message: 'The public media URL is invalid.' };
  }
  const baseUrl = new URL(base);
  if (parsed.origin !== baseUrl.origin || !parsed.pathname.endsWith(`/${input.key}`)) {
    return { ok: false, message: 'Refusing to verify a media URL outside the configured public base.' };
  }
  const fetchImpl = input.fetchImpl ?? (globalThis.fetch as unknown as FetchLike);
  try {
    const response = await fetchImpl(url, { redirect: 'manual' });
    if (response.status !== 200) {
      return { ok: false, message: `Public media returned HTTP ${response.status}.` };
    }
    const type = response.headers?.get('content-type') ?? '';
    if (type && !type.startsWith('image/')) {
      return { ok: false, message: 'Public media did not return an image content type.' };
    }
    const bytes = response.arrayBuffer
      ? new Uint8Array(await response.arrayBuffer())
      : new TextEncoder().encode(await response.text());
    if (sha256(bytes) !== input.expectedSha) {
      return { ok: false, message: 'Public media bytes do not match the uploaded image.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: 'Public media could not be fetched.' };
  }
}
