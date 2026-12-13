import fs from 'node:fs';
import path from 'node:path';

export type SourceAvailability = 'available' | 'missing' | 'online_only' | 'empty';

/**
 * Portable path aliases decouple stored source locations from a specific machine. A location like
 * `${DropboxRoot}/MMG/assets/x.pdf` resolves against the user's configured alias map so the same
 * library works across machines with different absolute Dropbox roots.
 */
export function resolvePathAlias(aliases: Record<string, string>, aliased: string): string {
  return aliased.replace(/\$\{([^}]+)\}/g, (_m, name: string) => {
    const value = aliases[name];
    return value ?? `\${${name}}`;
  });
}

export function toAliasedPath(aliases: Record<string, string>, absolute: string): string {
  // Longest alias root wins so nested roots alias correctly.
  const entries = Object.entries(aliases).sort((a, b) => b[1].length - a[1].length);
  const normal = absolute.replaceAll('\\', '/');
  for (const [name, root] of entries) {
    const normalRoot = root.replaceAll('\\', '/').replace(/\/$/, '');
    if (normal === normalRoot || normal.startsWith(`${normalRoot}/`)) {
      return `\${${name}}${normal.slice(normalRoot.length)}`;
    }
  }
  return absolute;
}

/**
 * Classify a source's availability without downloading it. Online-only cloud placeholders on
 * Windows are reported as offline via file attributes; where the platform can't tell, a 0-byte
 * file that fails to read is treated as `online_only` rather than `available`.
 */
export function classifyAvailability(absolutePath: string): SourceAvailability {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(absolutePath);
  } catch {
    return 'missing';
  }
  if (stat.isDirectory()) return 'available';

  // Windows FILE_ATTRIBUTE_OFFLINE (0x1000) / RECALL_ON_DATA_ACCESS (0x400000) indicate a
  // cloud placeholder that is not materialised locally.
  const attrs = (stat as unknown as { attributes?: number }).attributes;
  if (typeof attrs === 'number' && (attrs & 0x1000 || attrs & 0x400000)) {
    return 'online_only';
  }

  if (stat.size === 0) {
    // Distinguish a genuinely empty file from an unmaterialised placeholder by attempting a read.
    try {
      const fd = fs.openSync(absolutePath, 'r');
      fs.closeSync(fd);
      return 'empty';
    } catch {
      return 'online_only';
    }
  }
  return 'available';
}

const CONFLICT_PATTERNS = [
  /\(.*conflicted copy.*\)/i, // Dropbox
  /conflicted copy/i,
  /\(case conflict\)/i,
  /\.sync-conflict-/i, // Syncthing
];

export function isConflictCopy(fileName: string): boolean {
  const base = path.basename(fileName);
  return CONFLICT_PATTERNS.some((re) => re.test(base));
}

export function detectConflictCopies(fileNames: string[]): string[] {
  return fileNames.filter(isConflictCopy);
}
