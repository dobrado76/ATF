import path from 'node:path';

/** Settings alias for this computer's copy of the shared Dropbox folder. */
export const DROPBOX_ROOT_ALIAS = 'DropboxRoot';

const ALIAS_PATH = /^\$\{DropboxRoot\}(?:[\\/](.*))?$/;

export const DROPBOX_OUTSIDE_FOLDER = "That folder is outside this computer's Documents Dropbox folder.";

export function isDropboxAliasPath(value: string): boolean {
  return /^\$\{DropboxRoot\}(?:[\\/]|$)/.test(value.trim());
}

function segments(value: string): string[] {
  return value.trim().replaceAll('\\', '/').split('/').filter((part) => part.length > 0);
}

function sameSegments(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((part, index) => part.toLowerCase() === right[index]?.toLowerCase());
}

function lastSequence(haystack: string[], needle: string[]): number {
  if (needle.length === 0 || needle.length > haystack.length) return -1;
  for (let index = haystack.length - needle.length; index >= 0; index -= 1) {
    if (sameSegments(haystack.slice(index, index + needle.length), needle)) return index;
  }
  return -1;
}

function isAbsolutePath(value: string): boolean {
  return path.win32.isAbsolute(value) || path.posix.isAbsolute(value);
}

function joinRoot(root: string, rest: string[]): string {
  const windows = /^[A-Za-z]:[\\/]/.test(root) || root.includes('\\');
  const api = windows ? path.win32 : path.posix;
  const base = windows ? root.replaceAll('/', '\\') : root.replaceAll('\\', '/');
  return api.normalize(rest.length === 0 ? base : api.join(base, ...rest));
}

/**
 * Map a stored Documents path onto this computer's Dropbox folder.
 * Alias paths (`${DropboxRoot}/…`) and another computer's absolute path both work
 * when the folder name at the end of `localRoot` appears in the stored path.
 */
export function localiseDropboxPath(stored: string, localRoot: string): string | null {
  const trimmed = stored.trim();
  const root = localRoot.trim();
  if (!trimmed || !root) return null;
  const alias = ALIAS_PATH.exec(trimmed);
  if (alias) {
    const rest = alias[1] ? alias[1].split(/[\\/]/).filter((part) => part.length > 0) : [];
    return joinRoot(root, rest);
  }
  if (!isAbsolutePath(trimmed)) return null;
  const storedSegments = segments(trimmed);
  const rootSegments = segments(root);
  for (let length = rootSegments.length; length >= 1; length -= 1) {
    const suffix = rootSegments.slice(rootSegments.length - length);
    if (suffix.length === 1 && /^[A-Za-z]:$/.test(suffix[0] ?? '')) continue;
    const at = lastSequence(storedSegments, suffix);
    if (at < 0) continue;
    return joinRoot(root, storedSegments.slice(at + suffix.length));
  }
  return null;
}

/** Store a path under this computer's Dropbox folder as `${DropboxRoot}/…`. */
export function portableDropboxPath(absolute: string, localRoot: string): string | null {
  const trimmed = absolute.trim();
  const root = localRoot.trim();
  if (!trimmed || !root || !isAbsolutePath(trimmed)) return null;
  const fileSegments = segments(trimmed);
  const rootSegments = segments(root);
  if (fileSegments.length < rootSegments.length) return null;
  if (!sameSegments(fileSegments.slice(0, rootSegments.length), rootSegments)) return null;
  const rest = fileSegments.slice(rootSegments.length);
  return rest.length === 0 ? '${DropboxRoot}' : `\${DropboxRoot}/${rest.join('/')}`;
}

export function sameDropboxPath(left: string, right: string): boolean {
  return sameSegments(segments(left), segments(right));
}

type CatalogueEntry = { id: string; orphanAbsolutePath?: string };
type CatalogueCategory = { id: string; rootFolder?: string; entries?: CatalogueEntry[] };

function presentPath(stored: string, localRoot: string): string {
  return localiseDropboxPath(stored, localRoot) ?? stored;
}

/** Show catalogue folders as paths on this computer. */
export function presentDropboxCatalogue<T extends { categories: CatalogueCategory[] }>(catalogue: T, localRoot: string): T {
  return {
    ...catalogue,
    categories: catalogue.categories.map((category) => ({
      ...category,
      ...(category.rootFolder ? { rootFolder: presentPath(category.rootFolder, localRoot) } : {}),
      ...(category.entries
        ? {
            entries: category.entries.map((entry) => ({
              ...entry,
              ...(entry.orphanAbsolutePath
                ? { orphanAbsolutePath: presentPath(entry.orphanAbsolutePath, localRoot) }
                : {}),
            })),
          }
        : {}),
    })),
  };
}

/**
 * Turn this computer's folder paths back into the stored form.
 * An unchanged category keeps the original string, so the other computer's path is not overwritten.
 */
export function restoreDropboxCatalogue<T extends { categories: CatalogueCategory[] }>(
  local: T,
  stored: T,
  localRoot: string,
): { ok: true; catalogue: T } | { ok: false; message: string } {
  const previous = new Map(stored.categories.map((category) => [category.id, category]));
  const categories: CatalogueCategory[] = [];
  for (const category of local.categories) {
    const prior = previous.get(category.id);
    let rootFolder = category.rootFolder;
    if (category.rootFolder) {
      const presentedPrior = prior?.rootFolder ? presentPath(prior.rootFolder, localRoot) : null;
      if (prior?.rootFolder && presentedPrior && sameDropboxPath(presentedPrior, category.rootFolder)) {
        rootFolder = prior.rootFolder;
      } else {
        const portable = portableDropboxPath(category.rootFolder, localRoot);
        if (!portable) return { ok: false, message: DROPBOX_OUTSIDE_FOLDER };
        rootFolder = portable;
      }
    }
    const priorEntries = new Map((prior?.entries ?? []).map((entry) => [entry.id, entry]));
    const entries: CatalogueEntry[] = [];
    for (const entry of category.entries ?? []) {
      if (!entry.orphanAbsolutePath) {
        entries.push(entry);
        continue;
      }
      const old = priorEntries.get(entry.id);
      const presentedOld = old?.orphanAbsolutePath ? presentPath(old.orphanAbsolutePath, localRoot) : null;
      if (old?.orphanAbsolutePath && presentedOld && sameDropboxPath(presentedOld, entry.orphanAbsolutePath)) {
        entries.push({ ...entry, orphanAbsolutePath: old.orphanAbsolutePath });
        continue;
      }
      const portable = portableDropboxPath(entry.orphanAbsolutePath, localRoot);
      if (!portable) return { ok: false, message: DROPBOX_OUTSIDE_FOLDER };
      entries.push({ ...entry, orphanAbsolutePath: portable });
    }
    categories.push({
      ...category,
      ...(rootFolder ? { rootFolder } : {}),
      ...(category.entries ? { entries } : {}),
    });
  }
  return { ok: true, catalogue: { ...local, categories } as T };
}
