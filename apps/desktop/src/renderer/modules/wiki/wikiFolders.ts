export type FolderBranch = {
  kind: string;
  path: string;
  children?: readonly FolderBranch[];
};

/** Folders above a page. The page itself is not included. */
export function ancestorFolders(filePath: string): string[] {
  const parts = filePath.split('/').filter(Boolean);
  parts.pop();
  const folders: string[] = [];
  let prefix = '';
  for (const part of parts) {
    prefix = prefix ? `${prefix}/${part}` : part;
    folders.push(prefix);
  }
  return folders;
}

/** Adds the folders above a page. Returns the same list when they are already open. */
export function withAncestors(filePath: string, current: readonly string[]): readonly string[] {
  const next = new Set(current);
  let changed = false;
  for (const folder of ancestorFolders(filePath)) {
    if (!next.has(folder)) {
      next.add(folder);
      changed = true;
    }
  }
  return changed ? [...next] : current;
}

export function findFolder(nodes: readonly FolderBranch[], path: string): FolderBranch | null {
  for (const node of nodes) {
    if (node.kind === 'folder' && node.path === path) return node;
    if (node.kind === 'folder' && node.children) {
      const found = findFolder(node.children, path);
      if (found) return found;
    }
  }
  return null;
}

export function directChildFolderPaths(nodes: readonly FolderBranch[], parent: string): string[] {
  const folder = findFolder(nodes, parent);
  if (!folder?.children) return [];
  return folder.children.filter((child) => child.kind === 'folder').map((child) => child.path);
}

/** Opens the folder and its direct child folders. Deeper folders are left as they are. */
export function expandDirect(parent: string, children: readonly string[], current: readonly string[]): string[] {
  const next = new Set(current);
  next.add(parent);
  for (const child of children) next.add(child);
  return [...next];
}

/** Leaves the folder open and closes only its direct child folders. */
export function collapseDirect(parent: string, children: readonly string[], current: readonly string[]): string[] {
  const next = new Set(current);
  next.add(parent);
  for (const child of children) next.delete(child);
  return [...next];
}

/** A renamed folder keeps the open state of itself and everything inside it. */
export function retargetPath(path: string, from: string, to: string): string {
  if (!from || !path) return path;
  if (path === from || path.startsWith(`${from}/`)) return `${to}${path.slice(from.length)}`;
  return path;
}
