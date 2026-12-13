import path from 'node:path';

/** Resolve a library-relative media path; reject traversal outside the library root. */
export function resolveMediaPath(
  libraryRoot: string,
  relativePath: string,
): { ok: true; absolute: string; relative: string } | { ok: false; message: string } {
  const normalised = relativePath.replaceAll('\\', '/').replace(/^\/+/, '');
  if (!normalised || normalised.includes('\0') || normalised.split('/').some((part) => part === '..')) {
    return { ok: false, message: 'Media path is invalid or escapes the library.' };
  }
  const absolute = path.resolve(libraryRoot, normalised);
  const root = path.resolve(libraryRoot);
  const relativeToRoot = path.relative(root, absolute);
  if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) {
    return { ok: false, message: 'Media path escapes the library root.' };
  }
  return { ok: true, absolute, relative: relativeToRoot.replaceAll('\\', '/') };
}

export function projectAssetRelativePath(projectId: string, fileName: string): string {
  const safeProject = projectId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const base = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  return path.posix.join('media', 'projects', safeProject, base);
}
