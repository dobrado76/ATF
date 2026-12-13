const MARKDOWN_IMAGE = /!\[[^\]]*]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
const HTML_IMAGE = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** Turn a site path such as `/stratum-echo/blog/media/hash.webp` into a public URL. Absolute URLs stay unchanged. */
export function resolvePreviewImageUrl(image: string, publicBaseUrl: string): string {
  const trimmed = image.trim();
  if (!trimmed || HAS_SCHEME.test(trimmed)) return trimmed;
  const base = publicBaseUrl.trim().replace(/\/$/, '');
  if (!base) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `${base}${trimmed}`;
  return `${base}/${trimmed.replace(/^\.\//, '')}`;
}

/** True when the article body already shows this picture as an image. */
export function markdownIncludesImage(markdown: string, imageUrl: string): boolean {
  const wanted = imageKey(imageUrl);
  if (!wanted) return false;
  for (const found of imageUrls(markdown)) {
    if (sameImage(wanted, imageKey(found))) return true;
  }
  return false;
}

function imageUrls(markdown: string): string[] {
  const urls: string[] = [];
  for (const match of markdown.matchAll(MARKDOWN_IMAGE)) {
    if (match[1]) urls.push(match[1]);
  }
  for (const match of markdown.matchAll(HTML_IMAGE)) {
    const src = match[1] || match[2] || match[3];
    if (src) urls.push(src);
  }
  return urls;
}

function sameImage(left: string, right: string): boolean {
  if (!left || !right) return false;
  if (left === right) return true;
  const leftName = left.split('/').pop() ?? '';
  const rightName = right.split('/').pop() ?? '';
  return leftName.length > 0 && leftName === rightName;
}

function imageKey(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  const withoutQuery = trimmed.replace(/[?#].*$/, '');
  try {
    return decodeURIComponent(new URL(withoutQuery, 'https://mmg.preview').pathname).replace(/\/+$/, '').toLowerCase();
  } catch {
    return withoutQuery.replace(/\/+$/, '').toLowerCase();
  }
}
