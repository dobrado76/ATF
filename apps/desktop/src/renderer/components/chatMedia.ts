/**
 * Shared, pure media URL classifiers and parsers for ChatMarkdown and Jarvis/Workforce chat
 * (Desktop + Phone). Enforces strict protocol & format safety (no javascript:, no SVG scripts).
 */

const SAFE_HTTP_PROTOCOL_RE = /^https?:$/i;
const SAFE_EXTERNAL_PROTOCOL_RE = /^(https?:|mailto:)$/i;

/**
 * Validated raster image data URLs only (png, jpeg, jpg, gif, webp, avif).
 * Explicitly excludes SVG (data:image/svg+xml) and any non-base64 payloads.
 */
const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(?:png|jpeg|jpg|gif|webp|avif);base64,[A-Za-z0-9+/=\s]+$/i;

const DIRECT_IMAGE_EXT_RE = /\.(?:png|jpe?g|gif|webp|avif)$/i;
const DIRECT_VIDEO_EXT_RE = /\.(?:mp4|webm|mov|m4v|ogv)$/i;

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
const VIMEO_ID_RE = /^\d{4,15}$/;

const EXPLICIT_IMAGE_LINK_LABEL_RE =
  /^(?:image|img|photo|picture|screenshot|preview|view image|open image|full image)$/i;

export type EmbeddedVideoProvider = 'youtube' | 'vimeo';

export type EmbeddedVideoInfo = {
  provider: EmbeddedVideoProvider;
  id: string;
  embedUrl: string;
  canonicalUrl: string;
  label: string;
};

function tryParseUrl(raw: string | undefined): URL | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed);
  } catch {
    return null;
  }
}

/** True for safe http:// or https:// URLs only. */
export function isSafeHttpUrl(url: string | undefined): url is string {
  const parsed = tryParseUrl(url);
  return Boolean(parsed && SAFE_HTTP_PROTOCOL_RE.test(parsed.protocol));
}

/** True for safe external link protocols (http:, https:, mailto:). */
export function isSafeExternalHref(href: string | undefined): href is string {
  if (!href) return false;
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (/^mailto:/i.test(trimmed)) return true;
  const parsed = tryParseUrl(trimmed);
  return Boolean(parsed && SAFE_EXTERNAL_PROTOCOL_RE.test(parsed.protocol));
}

/**
 * True for safe inline image sources:
 * - http:// or https:// URLs
 * - validated base64 data:image/(png|jpeg|jpg|gif|webp|avif);base64,... URLs
 * Never allows javascript:, vbscript:, file:, or data:image/svg+xml.
 */
export function isSafeImageUrl(url: string | undefined): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (/^data:/i.test(trimmed)) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx < 0) return false;
    const payload = trimmed.slice(commaIdx + 1).trim();
    if (!payload) return false;
    return SAFE_IMAGE_DATA_URL_RE.test(trimmed);
  }
  return isSafeHttpUrl(trimmed);
}

/**
 * Custom URL sanitizer for react-markdown `urlTransform`.
 * Permits safe http(s)/mailto links and validated base64 raster image data URLs;
 * neutralizes javascript:, vbscript:, file:, and unsafe data: URLs.
 */
export function sanitizeChatMarkdownUrl(url: string): string {
  const trimmed = (url ?? '').trim();
  if (!trimmed) return '';
  if (isSafeImageUrl(trimmed)) return trimmed;
  if (isSafeExternalHref(trimmed)) return trimmed;
  return '';
}

/** True when an http(s) URL path ends with a direct raster image extension. */
export function isDirectImageUrl(url: string | undefined): url is string {
  const parsed = tryParseUrl(url);
  if (!parsed || !SAFE_HTTP_PROTOCOL_RE.test(parsed.protocol)) return false;
  return DIRECT_IMAGE_EXT_RE.test(parsed.pathname);
}

/** True when an http(s) URL path ends with a direct HTML5 video extension. */
export function isDirectVideoUrl(url: string | undefined): url is string {
  const parsed = tryParseUrl(url);
  if (!parsed || !SAFE_HTTP_PROTOCOL_RE.test(parsed.protocol)) return false;
  return DIRECT_VIDEO_EXT_RE.test(parsed.pathname);
}

/**
 * Parses YouTube (`youtube.com/watch?v=…`, `youtu.be/…`, `youtube.com/shorts/…`,
 * `youtube.com/embed/…`, `youtube.com/live/…`) and Vimeo (`vimeo.com/<id>`,
 * `player.vimeo.com/video/<id>`) URLs into privacy-enhanced embed descriptors.
 */
export function parseEmbedVideoUrl(url: string | undefined): EmbeddedVideoInfo | null {
  const parsed = tryParseUrl(url);
  if (!parsed || !SAFE_HTTP_PROTOCOL_RE.test(parsed.protocol)) return null;

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const segments = parsed.pathname.split('/').filter(Boolean);

  // YouTube
  if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    let id = '';
    if (segments[0] === 'watch') {
      id = (parsed.searchParams.get('v') ?? '').trim();
    } else if (
      (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live') &&
      segments[1]
    ) {
      id = segments[1].trim();
    }
    if (YOUTUBE_ID_RE.test(id)) {
      return {
        provider: 'youtube',
        id,
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
        canonicalUrl: `https://www.youtube.com/watch?v=${id}`,
        label: 'YouTube video',
      };
    }
    return null;
  }

  if (host === 'youtu.be') {
    const id = (segments[0] ?? '').trim();
    if (YOUTUBE_ID_RE.test(id)) {
      return {
        provider: 'youtube',
        id,
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
        canonicalUrl: `https://www.youtube.com/watch?v=${id}`,
        label: 'YouTube video',
      };
    }
    return null;
  }

  // Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    let id = '';
    if (host === 'player.vimeo.com' && segments[0] === 'video' && segments[1]) {
      id = segments[1].trim();
    } else if (segments.length === 1 && segments[0]) {
      id = segments[0].trim();
    } else if (segments[0] === 'video' && segments[1]) {
      id = segments[1].trim();
    } else if (segments[0] === 'channels' && segments[2]) {
      id = segments[2].trim();
    } else if (segments[0] === 'groups' && segments[2] === 'videos' && segments[3]) {
      id = segments[3].trim();
    }
    if (VIMEO_ID_RE.test(id)) {
      return {
        provider: 'vimeo',
        id,
        embedUrl: `https://player.vimeo.com/video/${id}`,
        canonicalUrl: `https://vimeo.com/${id}`,
        label: 'Vimeo video',
      };
    }
    return null;
  }

  return null;
}

function normalizeUrlForCompare(value: string): string {
  return value.trim().replace(/\/+$/, '').toLowerCase();
}

/**
 * Decides whether a Markdown link pointing to a direct image URL should render
 * as an inline image preview card (rather than a plain text link).
 */
export function shouldRenderLinkAsInlineImage(href: string, linkText: string): boolean {
  if (!isDirectImageUrl(href)) return false;
  const trimmedText = linkText.trim();
  if (!trimmedText) return true;
  if (normalizeUrlForCompare(trimmedText) === normalizeUrlForCompare(href)) return true;
  if (EXPLICIT_IMAGE_LINK_LABEL_RE.test(trimmedText)) return true;
  if (DIRECT_IMAGE_EXT_RE.test(trimmedText)) return true;
  return false;
}
