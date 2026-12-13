import type { DocumentsTreeNodeDto } from '../../../shared/contracts';

export type DocumentSearchScope =
  | { kind: 'all' }
  | { kind: 'category'; categoryId: string };

export type DocumentSearchHit = {
  /** Unique across categories (absolute path). */
  key: string;
  categoryId: string;
  categoryTitle: string;
  node: DocumentsTreeNodeDto;
};

export function flattenDocumentFiles(nodes: DocumentsTreeNodeDto[]): DocumentsTreeNodeDto[] {
  const out: DocumentsTreeNodeDto[] = [];
  const walk = (list: DocumentsTreeNodeDto[]) => {
    for (const node of list) {
      if (node.kind === 'file') out.push(node);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

/** All folder relative paths in a documents tree (any depth). */
export function collectFolderRelativePaths(nodes: DocumentsTreeNodeDto[]): string[] {
  const out: string[] = [];
  const walk = (list: DocumentsTreeNodeDto[]) => {
    for (const node of list) {
      if (node.kind === 'folder') {
        out.push(node.relativePath);
        if (node.children?.length) walk(node.children);
      }
    }
  };
  walk(nodes);
  return out;
}

export function documentMatchesQuery(
  node: DocumentsTreeNodeDto,
  query: string,
  caseSensitive: boolean,
): boolean {
  const raw = query.trim();
  if (!raw) return false;
  const needle = caseSensitive ? raw : raw.toLowerCase();
  const name = caseSensitive ? node.name : node.name.toLowerCase();
  const title = (node.title?.trim() || '');
  const titleCmp = caseSensitive ? title : title.toLowerCase();
  return name.includes(needle) || (titleCmp.length > 0 && titleCmp.includes(needle));
}

/** Posix, case-insensitive key so Windows rescans do not look like new folders. */
export function folderKey(relativePath: string): string {
  return relativePath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/** Parent folder keys for a file path, nearest root first. The file name is not included. */
export function ancestorFolderKeys(relativePath: string): string[] {
  const parts = folderKey(relativePath).split('/').filter(Boolean);
  if (parts.length <= 1) return [];
  const keys: string[] = [];
  for (let index = 1; index < parts.length; index += 1) keys.push(parts.slice(0, index).join('/'));
  return keys;
}

export function findDocumentNode(
  nodes: DocumentsTreeNodeDto[],
  relativePath: string,
): DocumentsTreeNodeDto | null {
  const wanted = folderKey(relativePath);
  const walk = (list: DocumentsTreeNodeDto[]): DocumentsTreeNodeDto | null => {
    for (const node of list) {
      if ((node.kind === 'file' || node.kind === 'folder') && folderKey(node.relativePath) === wanted) {
        return node;
      }
      if (node.children?.length) {
        const found = walk(node.children);
        if (found) return found;
      }
    }
    return null;
  };
  return walk(nodes);
}

export function findDocumentFile(
  nodes: DocumentsTreeNodeDto[],
  relativePath: string,
): DocumentsTreeNodeDto | null {
  const node = findDocumentNode(nodes, relativePath);
  return node?.kind === 'file' ? node : null;
}

type FolderMemory = {
  folderDiscoveryPrimed: boolean;
  seenFolderPaths?: string[];
  collapsedFolderPaths?: string[];
};

/**
 * Newly discovered folders start collapsed. A rescan of a folder already
 * seen must not add it back to the collapsed set — that is what was closing
 * folders the user had opened.
 */
export function noteFolderDiscovery(
  prev: FolderMemory,
  folderPaths: string[],
): Pick<FolderMemory, 'folderDiscoveryPrimed' | 'seenFolderPaths' | 'collapsedFolderPaths'> | null {
  const incoming = [...new Set(folderPaths.map(folderKey))];
  if (!prev.folderDiscoveryPrimed) {
    if (incoming.length === 0) return null;
    return {
      folderDiscoveryPrimed: true,
      seenFolderPaths: incoming,
      collapsedFolderPaths: (prev.collapsedFolderPaths ?? []).map(folderKey),
    };
  }
  const seen = new Set((prev.seenFolderPaths ?? []).map(folderKey));
  const newcomers = incoming.filter((path) => !seen.has(path));
  if (newcomers.length === 0) return null;
  for (const path of newcomers) seen.add(path);
  const collapsed = new Set((prev.collapsedFolderPaths ?? []).map(folderKey));
  for (const path of newcomers) collapsed.add(path);
  return {
    folderDiscoveryPrimed: true,
    seenFolderPaths: [...seen],
    collapsedFolderPaths: [...collapsed],
  };
}

export function parentRelativePath(relativePath: string): string {
  const normalised = relativePath.replace(/\\/g, '/');
  const slash = normalised.lastIndexOf('/');
  if (slash <= 0) return '';
  return normalised.slice(0, slash);
}

export function searchHitSecondaryLine(hit: DocumentSearchHit, scope: DocumentSearchScope): string {
  const parts: string[] = [];
  const title = hit.node.title?.trim();
  if (title && title !== hit.node.name) parts.push(hit.node.name);
  if (scope.kind === 'all') parts.push(hit.categoryTitle);
  const folder = parentRelativePath(hit.node.relativePath);
  parts.push(folder || '(root)');
  return parts.join(' · ');
}

export function filterDocumentSearchHits(
  index: Array<{
    categoryId: string;
    categoryTitle: string;
    files: DocumentsTreeNodeDto[];
  }>,
  query: string,
  caseSensitive: boolean,
): DocumentSearchHit[] {
  const seen = new Set<string>();
  const hits: DocumentSearchHit[] = [];
  for (const bucket of index) {
    for (const node of bucket.files) {
      if (!documentMatchesQuery(node, query, caseSensitive)) continue;
      const key = node.absolutePath || `${bucket.categoryId}:${node.relativePath}`;
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({
        key,
        categoryId: bucket.categoryId,
        categoryTitle: bucket.categoryTitle,
        node,
      });
    }
  }
  hits.sort((a, b) => {
    const aLabel = a.node.title?.trim() || a.node.name;
    const bLabel = b.node.title?.trim() || b.node.name;
    const byTitle = aLabel.localeCompare(bLabel, undefined, { sensitivity: 'base' });
    if (byTitle !== 0) return byTitle;
    return a.node.relativePath.localeCompare(b.node.relativePath, undefined, {
      sensitivity: 'base',
    });
  });
  return hits;
}
