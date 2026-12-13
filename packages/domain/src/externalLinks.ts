/** External places an asset can point at, outside the library itself. */

export const EXTERNAL_LINK_KINDS = ['external_folder', 'external_file', 'url', 'github_repo'] as const;

export type ExternalLinkKind = (typeof EXTERNAL_LINK_KINDS)[number];

export type ExternalLink = {
  id: string;
  kind: ExternalLinkKind;
  value: string;
  label?: string;
};

const EXTERNAL_KIND_SET = new Set<string>(EXTERNAL_LINK_KINDS);

/** Stable id for a folder that still lives on the legacy `externalAssetFolder` field. */
export const LEGACY_EXTERNAL_FOLDER_ID = 'external-asset-folder';

export function isExternalLinkKind(kind: unknown): kind is ExternalLinkKind {
  return typeof kind === 'string' && EXTERNAL_KIND_SET.has(kind);
}

/** A destination the IP Explorer type label can open. LSM projects stay out of this list. */
export const OPEN_LINK_KINDS = [
  'document',
  'url',
  'github_repo',
  'external_file',
  'external_folder',
  'wiki_page',
] as const;

export type OpenLinkKind = (typeof OPEN_LINK_KINDS)[number];

export type OpenLink = {
  id: string;
  kind: OpenLinkKind;
  value: string;
  label?: string;
};

const OPEN_KIND_SET = new Set<string>(OPEN_LINK_KINDS);

export function isOpenLinkKind(kind: unknown): kind is OpenLinkKind {
  return typeof kind === 'string' && OPEN_KIND_SET.has(kind);
}

function readOpenLink(row: unknown): OpenLink | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const record = row as Record<string, unknown>;
  if (!isOpenLinkKind(record.kind)) return null;
  const value = typeof record.value === 'string' ? record.value.trim() : '';
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  if (!value || !id) return null;
  if (record.kind === 'document' && !/^mmg:\/\/documents\/[^/]+\/[^/]+$/i.test(value)) return null;
  const label = typeof record.label === 'string' && record.label.trim() ? record.label.trim() : undefined;
  return label ? { id, kind: record.kind, value, label } : { id, kind: record.kind, value };
}

/** Document, website, file, folder, GitHub, and wiki links, plus a legacy external folder. */
export function openLinksFromRecord(record: {
  links?: unknown;
  externalAssetFolder?: unknown;
}): OpenLink[] {
  const links: OpenLink[] = [];
  if (Array.isArray(record.links)) {
    for (const row of record.links) {
      const link = readOpenLink(row);
      if (link) links.push(link);
    }
  }
  const folder = typeof record.externalAssetFolder === 'string' ? record.externalAssetFolder.trim() : '';
  if (folder && !links.some((link) => link.kind === 'external_folder' && cleanPath(link.value) === cleanPath(folder))) {
    links.push({ id: LEGACY_EXTERNAL_FOLDER_ID, kind: 'external_folder', value: folder });
  }
  return links;
}

/**
 * The link the asset type should open.
 * A catalogue document wins, then a website, then GitHub, a file, a folder, and a wiki page.
 */
export function primaryOpenLinkFromRecord(record: {
  links?: unknown;
  externalAssetFolder?: unknown;
}): OpenLink | undefined {
  const links = openLinksFromRecord(record);
  for (const kind of OPEN_LINK_KINDS) {
    const found = links.find((link) => link.kind === kind);
    if (found) return found;
  }
  return undefined;
}

export function externalLinkKindLabel(kind: ExternalLinkKind): string {
  switch (kind) {
    case 'external_folder':
      return 'Folder';
    case 'external_file':
      return 'File';
    case 'url':
      return 'URL';
    case 'github_repo':
      return 'GitHub';
  }
}

function cleanPath(value: string): string {
  return value.replace(/[/\\]+$/, '').replaceAll('\\', '/').toLowerCase();
}

function sameTarget(a: ExternalLink, b: ExternalLink): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'external_folder' || a.kind === 'external_file') {
    return cleanPath(a.value) === cleanPath(b.value);
  }
  return a.value.toLowerCase() === b.value.toLowerCase();
}

function readLink(row: unknown): ExternalLink | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const record = row as Record<string, unknown>;
  if (!isExternalLinkKind(record.kind)) return null;
  const value = typeof record.value === 'string' ? record.value.trim() : '';
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  if (!value || !id) return null;
  const label = typeof record.label === 'string' && record.label.trim() ? record.label.trim() : undefined;
  return label ? { id, kind: record.kind, value, label } : { id, kind: record.kind, value };
}

/**
 * Folder, file, URL, and GitHub links on an asset.
 * A legacy `externalAssetFolder` is included when it is not already one of those links.
 */
export function externalLinksFromRecord(record: {
  links?: unknown;
  externalAssetFolder?: unknown;
}): ExternalLink[] {
  const links: ExternalLink[] = [];
  if (Array.isArray(record.links)) {
    for (const row of record.links) {
      const link = readLink(row);
      if (link) links.push(link);
    }
  }
  const folder = typeof record.externalAssetFolder === 'string' ? record.externalAssetFolder.trim() : '';
  if (folder) {
    const legacy: ExternalLink = { id: LEGACY_EXTERNAL_FOLDER_ID, kind: 'external_folder', value: folder };
    if (!links.some((link) => sameTarget(link, legacy))) links.push(legacy);
  }
  return links;
}

/**
 * Write the edited external links back beside any other link kinds (documents, and
 * anything this editor does not show). The first folder also stays on
 * `externalAssetFolder`, so a list that has not been reindexed yet can still open it.
 */
export function applyExternalLinks(
  existingLinks: unknown,
  rows: ExternalLink[],
): { links: unknown[] | null; externalAssetFolder: string | null } {
  const kept: unknown[] = [];
  if (Array.isArray(existingLinks)) {
    for (const row of existingLinks) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      const kind = (row as { kind?: unknown }).kind;
      if (isExternalLinkKind(kind)) continue;
      kept.push(row);
    }
  }
  const external: ExternalLink[] = [];
  for (const row of rows) {
    const link = readLink(row);
    if (link) external.push(link);
  }
  const links = [...kept, ...external];
  const folder = external.find((link) => link.kind === 'external_folder')?.value ?? null;
  return { links: links.length ? links : null, externalAssetFolder: folder };
}
