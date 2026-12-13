/**
 * Feed cards often ship CDN URLs locked to a tiny width (e.g. Guardian `?width=140`,
 * imgix `?w=140`, Cloudinary `/w_140/`). List thumbnails can keep those; the reader
 * hero must request a display-sized asset when a safe rewrite exists.
 */

const HERO_MIN_WIDTH = 640;
const HERO_TARGET_WIDTH = 1200;

/** Cloudinary-style path/transform segment: `/w_140/` or `,w_140` (not `w_auto`). */
const PATH_W_SEGMENT = /(^|[,/])w_(\d+)(?=,|\/|$)/i;

/**
 * Filename / path stubs like `hero_140x90.jpg` or `/150x150/` — clearly tiny, but
 * unsafe to rewrite in place (layout varies by CDN). Discovery should replace them.
 */
const PATH_NXN_THUMB = /(?:^|[/_-])(\d{2,3})x(\d{2,3})(?:[/._-]|$)/i;

type DeclaredWidth =
  | { kind: 'query'; param: 'width' | 'w'; value: number }
  | { kind: 'path'; value: number };

function parsePositiveInt(raw: string | null | undefined): number | undefined {
  if (raw == null || raw === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function findDeclaredWidth(imageUrl: string): DeclaredWidth | undefined {
  try {
    const u = new URL(imageUrl);
    const widthParam = parsePositiveInt(u.searchParams.get('width'));
    if (widthParam !== undefined) return { kind: 'query', param: 'width', value: widthParam };

    const wParam = parsePositiveInt(u.searchParams.get('w'));
    if (wParam !== undefined) return { kind: 'query', param: 'w', value: wParam };

    const pathMatch = PATH_W_SEGMENT.exec(u.pathname);
    if (pathMatch?.[2]) {
      const value = parsePositiveInt(pathMatch[2]);
      if (value !== undefined) return { kind: 'path', value };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function hasNonRewriteablePathThumb(imageUrl: string): boolean {
  try {
    const pathname = new URL(imageUrl).pathname;
    const match = PATH_NXN_THUMB.exec(pathname);
    if (!match) return false;
    const w = Number(match[1]);
    const h = Number(match[2]);
    if (!Number.isFinite(w) || !Number.isFinite(h)) return false;
    return w > 0 && h > 0 && w < HERO_MIN_WIDTH && h < HERO_MIN_WIDTH;
  } catch {
    return false;
  }
}

/** True when the URL is a known small card/thumb resize (not a full hero). */
export function isLowResFolioImageUrl(imageUrl: string): boolean {
  const declared = findDeclaredWidth(imageUrl);
  if (declared && declared.value < HERO_MIN_WIDTH) return true;
  return hasNonRewriteablePathThumb(imageUrl);
}

/**
 * True when the stored URL is a tiny card asset that cannot be safely rewritten
 * to a display size — the reader should discover og:image instead of stretching it.
 */
export function needsFolioHeroImageDiscovery(imageUrl: string | undefined): boolean {
  if (!imageUrl?.trim()) return false;
  if (!isLowResFolioImageUrl(imageUrl)) return false;
  return upgradeFolioHeroImageUrl(imageUrl) === imageUrl;
}

/**
 * Rewrite common CDN resize query/path params so the reader can show a sharp hero.
 * Leaves already-large URLs, unknown shapes, and non-HTTP values unchanged.
 */
export function upgradeFolioHeroImageUrl(imageUrl: string): string {
  if (!imageUrl.trim()) return imageUrl;
  try {
    const u = new URL(imageUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return imageUrl;

    const declared = findDeclaredWidth(imageUrl);
    if (!declared || declared.value >= HERO_MIN_WIDTH) return imageUrl;

    if (declared.kind === 'query') {
      u.searchParams.set(declared.param, String(HERO_TARGET_WIDTH));
      // HMAC `s=` values are often bound to the original width; public masters accept s=none.
      if (u.searchParams.has('s') && u.searchParams.get('s') !== 'none') {
        u.searchParams.set('s', 'none');
      }
      if (declared.param === 'width') {
        if (!u.searchParams.has('quality')) u.searchParams.set('quality', '85');
        if (!u.searchParams.has('auto')) u.searchParams.set('auto', 'format');
        if (!u.searchParams.has('fit')) u.searchParams.set('fit', 'max');
      }
      return u.toString();
    }

    u.pathname = u.pathname.replace(PATH_W_SEGMENT, `$1w_${HERO_TARGET_WIDTH}`);
    return u.toString();
  } catch {
    return imageUrl;
  }
}
