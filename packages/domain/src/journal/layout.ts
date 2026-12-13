const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** A filename slug: lowercase letters, numbers, and single hyphens. */
export function libraryFileSlug(value: string, fallback = 'item'): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
    .replace(/-$/g, '');
  if (!slug || WINDOWS_RESERVED.test(slug)) return fallback;
  return slug;
}

/** Prefer `preferred`. When that name is taken, append a stable piece of `id`. */
export function uniqueStableSlug(preferred: string, id: string, used: Set<string>): string {
  const base = libraryFileSlug(preferred, libraryFileSlug(id, 'item'));
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  const suffix = id.replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase() || '2';
  let candidate = `${base}-${suffix}`.replace(/-+/g, '-').slice(0, 80).replace(/-$/g, '');
  let count = 2;
  while (used.has(candidate) || !candidate) {
    candidate = `${base}-${suffix}-${count}`.slice(0, 80).replace(/-$/g, '');
    count += 1;
  }
  used.add(candidate);
  return candidate;
}
