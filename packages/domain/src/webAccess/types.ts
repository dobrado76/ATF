export type WebSearchProvider = 'duckduckgo' | 'brave' | 'tavily';

export type WebAccessPreferredProvider = 'auto' | WebSearchProvider;

export type WebSearchFreshness = 'day' | 'week' | 'month' | 'year';

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
}

export interface WebSearchRequest {
  query: string;
  maxResults?: number;
  freshness?: WebSearchFreshness;
}

export type WebSearchResponse =
  | {
      ok: true;
      provider: WebSearchProvider;
      query: string;
      results: WebSearchResultItem[];
      fetchedAt: string;
    }
  | {
      ok: false;
      message: string;
      code?: string;
    };

export interface WebPageLink {
  text: string;
  url: string;
}

export interface WebPageImageCandidate {
  url: string;
  alt?: string;
  width?: number;
  height?: number;
  source?: 'img' | 'srcset' | 'picture' | 'og:image' | 'twitter:image' | 'dom';
}

export interface FetchWebPageRequest {
  url: string;
  maxChars?: number;
  render?: boolean;
}

export type FetchWebPageResponse =
  | {
      ok: true;
      url: string;
      finalUrl: string;
      title: string;
      text: string;
      truncated: boolean;
      rendered: boolean;
      links?: WebPageLink[];
      images?: Array<{ url: string; alt?: string }>;
      fetchedAt: string;
    }
  | {
      ok: false;
      message: string;
      code?: string;
    };

export interface ExtractWebPageImagesRequest {
  url: string;
  maxImages?: number;
  render?: boolean;
}

export type ExtractWebPageImagesResponse =
  | {
      ok: true;
      url: string;
      finalUrl: string;
      title: string;
      rendered: boolean;
      images: WebPageImageCandidate[];
      fetchedAt: string;
    }
  | {
      ok: false;
      message: string;
      code?: string;
    };

export interface DownloadWebImageRequest {
  imageUrl: string;
  pageUrl?: string;
  title?: string;
  alt?: string;
  tags?: string[];
  collectionId?: string;
  requestingEmployeeId?: string;
}

export type DownloadWebImageResponse =
  | {
      ok: true;
      assetId: string;
      relativePath: string;
      title: string;
      mimeType: string;
      sizeBytes: number;
      width?: number;
      height?: number;
      sourceUrl: string;
      pageUrl?: string;
      deduplicated?: boolean;
    }
  | {
      ok: false;
      message: string;
      code?: string;
    };

export interface WebAccessSettings {
  enabled: boolean;
  preferredProvider: WebAccessPreferredProvider;
  braveApiKeyConfigured: boolean;
  tavilyApiKeyConfigured: boolean;
}

export interface WebAccessConfig extends WebAccessSettings {
  effectiveProvider: WebSearchProvider;
}

export const DEFAULT_WEB_ACCESS_SETTINGS: WebAccessSettings = {
  enabled: true,
  preferredProvider: 'auto',
  braveApiKeyConfigured: false,
  tavilyApiKeyConfigured: false,
};

export function normalizeWebAccessPreferredProvider(value: unknown): WebAccessPreferredProvider {
  if (value === 'duckduckgo' || value === 'brave' || value === 'tavily' || value === 'auto') {
    return value;
  }
  return 'auto';
}

export function normalizeWebAccessSettings(value: unknown): WebAccessSettings {
  const raw = value && typeof value === 'object' ? (value as Partial<WebAccessSettings>) : {};
  return {
    enabled: raw.enabled !== false,
    preferredProvider: normalizeWebAccessPreferredProvider(raw.preferredProvider),
    braveApiKeyConfigured: raw.braveApiKeyConfigured === true,
    tavilyApiKeyConfigured: raw.tavilyApiKeyConfigured === true,
  };
}
