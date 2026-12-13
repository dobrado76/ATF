/** Shared Asset Link helpers (canonical array entries on assets / campaign deliverables). */

export type AssetLinkKind =
  | 'lsm_project'
  | 'external_folder'
  | 'url'
  | 'github_repo'
  | 'external_file'
  | 'document'
  | 'wiki_page';

export type AssetLink = {
  id: string;
  kind: AssetLinkKind;
  label?: string;
  value: string;
};

export const ASSET_LINK_KINDS: Array<{ value: AssetLinkKind; label: string }> = [
  { value: 'lsm_project', label: 'LSM project' },
  { value: 'external_folder', label: 'External folder' },
  { value: 'external_file', label: 'External file' },
  { value: 'document', label: 'Document' },
  { value: 'wiki_page', label: 'Wiki page' },
  { value: 'url', label: 'URL' },
  { value: 'github_repo', label: 'GitHub repository' },
];

const DOCUMENT_VALUE_RE = /^mmg:\/\/documents\/([^/]+)\/([^/]+)$/i;

export function newAssetLinkId(): string {
  return `link_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function encodeDocumentLinkValue(categoryId: string, entryId: string): string {
  return `mmg://documents/${encodeURIComponent(categoryId.trim())}/${encodeURIComponent(entryId.trim())}`;
}

export function parseDocumentLinkValue(
  value: string,
): { categoryId: string; entryId: string } | null {
  const match = DOCUMENT_VALUE_RE.exec(value.trim());
  if (!match) return null;
  try {
    return {
      categoryId: decodeURIComponent(match[1]!),
      entryId: decodeURIComponent(match[2]!),
    };
  } catch {
    return null;
  }
}

export function documentLinkKey(categoryId: string, entryId: string): string {
  return `${categoryId.trim()}\0${entryId.trim()}`;
}

export function parseAssetLinks(raw: unknown): AssetLink[] {
  if (!Array.isArray(raw)) return [];
  const out: AssetLink[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const r = row as Record<string, unknown>;
    const kind = r.kind;
    const value = typeof r.value === 'string' ? r.value.trim() : '';
    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : newAssetLinkId();
    if (
      kind !== 'lsm_project' &&
      kind !== 'external_folder' &&
      kind !== 'url' &&
      kind !== 'github_repo' &&
      kind !== 'external_file' &&
      kind !== 'document'
    ) {
      continue;
    }
    if (!value) continue;
    if (kind === 'document' && !parseDocumentLinkValue(value)) continue;
    const label = typeof r.label === 'string' && r.label.trim() ? r.label.trim() : undefined;
    out.push({ id, kind, value, label });
  }
  return out;
}

async function localDropboxPath(value: string): Promise<string> {
  try {
    const mapped = await window.mmg.shell.localisePath(value);
    return mapped?.trim() || value;
  } catch {
    return value;
  }
}

export function linkKindLabel(kind: AssetLinkKind): string {
  return ASSET_LINK_KINDS.find((k) => k.value === kind)?.label ?? kind;
}

export function pathBaseName(filePath: string): string {
  const cleaned = filePath.replace(/[/\\]+$/, '').trim();
  if (!cleaned) return filePath;
  const parts = cleaned.split(/[/\\]/);
  return parts[parts.length - 1] || cleaned;
}

export function linkDisplayTitle(link: AssetLink): string {
  const label = link.label?.trim();
  if (label) return label;
  if (
    link.kind === 'external_file' ||
    link.kind === 'external_folder' ||
    link.kind === 'lsm_project'
  ) {
    return pathBaseName(link.value) || link.value;
  }
  // Document / URL / GitHub: prefer not to show storage ids or full URIs as the "name"
  // when unlabeled — callers that resolve documents should replace this.
  if (link.kind === 'document') return 'Document';
  return link.value;
}

export type AssetLinkPresentation = {
  /** Primary line shown to the user. */
  title: string;
  /** Hover / title attribute — absolute path, folder path, or URL (never mmg://). */
  tooltip: string;
  /** Resolved file/folder path when known (for file-type icons). */
  absolutePath?: string;
  targetKind?: 'file' | 'folder';
};

/**
 * Resolve user-facing title + tooltip for an asset link.
 * Document links are resolved to their current absolute path via the Documents overlay.
 */
export async function resolveAssetLinkPresentation(
  link: AssetLink,
): Promise<AssetLinkPresentation> {
  const label = link.label?.trim();

  if (link.kind === 'document') {
    const resolved = await window.mmg.documents.resolveEntryLink(link.value);
    if (!resolved.ok) {
      return {
        title: label || 'Missing document',
        tooltip: resolved.message || 'Could not resolve document link',
      };
    }
    const name =
      label ||
      resolved.title?.trim() ||
      pathBaseName(resolved.absolutePath) ||
      resolved.absolutePath;
    return {
      title: name,
      tooltip: resolved.absolutePath,
      absolutePath: resolved.absolutePath,
      targetKind: resolved.kind,
    };
  }

  if (link.kind === 'external_file') {
    const local = await localDropboxPath(link.value);
    return {
      title: label || pathBaseName(local) || local,
      tooltip: local,
      absolutePath: local,
      targetKind: 'file',
    };
  }

  if (link.kind === 'external_folder' || link.kind === 'lsm_project') {
    const local = await localDropboxPath(link.value);
    return {
      title: label || pathBaseName(local) || local,
      tooltip: local,
      absolutePath: local,
      targetKind: 'folder',
    };
  }

  if (link.kind === 'github_repo') {
    const url = githubWebUrl(link.value);
    return {
      title: label || link.value,
      tooltip: url,
    };
  }

  // url
  return {
    title: label || link.value,
    tooltip: link.value,
  };
}

export function githubWebUrl(ownerRepo: string): string {
  const cleaned = ownerRepo
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '');
  return `https://github.com/${cleaned}`;
}

/** Open / reveal the link target via the desktop shell API. */
export async function openAssetLink(
  link: AssetLink,
  opts?: { assetType?: string },
): Promise<{ ok: boolean; message?: string }> {
  if (link.kind === 'url') {
    return window.mmg.shell.openExternalUrl(link.value);
  }
  if (link.kind === 'github_repo') {
    return window.mmg.shell.openExternalUrl(githubWebUrl(link.value));
  }
  if (link.kind === 'document') {
    const resolved = await window.mmg.documents.resolveEntryLink(link.value);
    if (!resolved.ok) return { ok: false, message: resolved.message };
    if (resolved.kind === 'folder') {
      return window.mmg.shell.revealAbsolute(resolved.absolutePath);
    }
    return window.mmg.shell.openAbsolute(resolved.absolutePath);
  }
  if (link.kind === 'external_folder') {
    return window.mmg.shell.revealAbsolute(await localDropboxPath(link.value));
  }
  if (link.kind === 'external_file') {
    return window.mmg.shell.openAbsolute(await localDropboxPath(link.value));
  }
  if (link.kind === 'wiki_page') {
    window.location.hash = `#/wiki?page=${encodeURIComponent(link.value)}`;
    return { ok: true };
  }
  const projectPath = await localDropboxPath(link.value);
  const assetType = opts?.assetType?.trim();
  if (assetType) {
    const launched = await window.mmg.shell.launchLsmProject({
      assetType,
      projectPath,
    });
    if (launched.ok) return launched;
  }
  return window.mmg.shell.revealAbsolute(projectPath);
}

export async function revealAssetLink(
  link: AssetLink,
): Promise<{ ok: boolean; message?: string }> {
  if (link.kind === 'url' || link.kind === 'github_repo') {
    return openAssetLink(link);
  }
  if (link.kind === 'document') {
    const resolved = await window.mmg.documents.resolveEntryLink(link.value);
    if (!resolved.ok) return { ok: false, message: resolved.message };
    return window.mmg.shell.revealAbsolute(resolved.absolutePath);
  }
  return window.mmg.shell.revealAbsolute(await localDropboxPath(link.value));
}
