import fs from 'node:fs';
import path from 'node:path';

/** Resolve a relative path below an existing trusted root without following links. */
export function containedPath(root: string, relative: string, createParents = false): string {
  if (typeof relative !== 'string' || !relative || path.win32.isAbsolute(relative) ||
      path.posix.isAbsolute(relative)) throw new Error('Path must be relative to its designated root.');
  const parts = relative.split(/[\\/]/);
  if (parts.some((part) => !part || part === '.' || part === '..' ||
      /[. ]$|[<>:"|?*]/.test(part) || Array.from(part).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
    throw new Error('Invalid relative path.');
  }
  const rootStat = fs.lstatSync(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('Path root must be a non-link directory.');
  const canonicalRoot = fs.realpathSync(root);
  let current = canonicalRoot;
  for (let index = 0; index < parts.length; index++) {
    current = path.join(current, parts[index]!);
    const parent = index < parts.length - 1;
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(current);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      if (parent && createParents) {
        fs.mkdirSync(current);
        stat = fs.lstatSync(current);
      } else {
        continue;
      }
    }
    if (stat.isSymbolicLink()) throw new Error('Links are not allowed in contained paths.');
    if (parent && !stat.isDirectory()) throw new Error('Path parent is not a directory.');
    if (!parent && !stat.isFile()) throw new Error('Path is not a regular file.');
  }
  const relativeResult = path.relative(canonicalRoot, current);
  if (!relativeResult || relativeResult === '..' || relativeResult.startsWith(`..${path.sep}`) || path.isAbsolute(relativeResult)) {
    throw new Error('Path escapes its designated root.');
  }
  return current;
}

export function containedDirectory(root: string, relative: string): string {
  const marker = containedPath(root, `${relative}/.atf-directory-marker`, true);
  return path.dirname(marker);
}
