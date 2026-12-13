import fs from 'node:fs';
import path from 'node:path';
import { loadPages } from '../packages/domain/src/wiki/index.ts';

/** Actual on-disk casing for the ATF product-map folder (Windows is case-insensitive). */
export function mccMapPrefix(vaultRoot: string): string {
  const rootEntries = fs.existsSync(vaultRoot)
    ? fs.readdirSync(vaultRoot, { withFileTypes: true })
    : [];
  const projects = rootEntries.find((entry) => entry.isDirectory() && entry.name.toLowerCase() === 'projects');
  if (!projects) return 'projects/ATF';
  const projectDir = path.join(vaultRoot, projects.name);
  const atf = fs.readdirSync(projectDir, { withFileTypes: true })
    .find((entry) => entry.isDirectory() && entry.name.toLowerCase() === 'atf');
  return atf ? `${projects.name}/${atf.name}` : `${projects.name}/ATF`;
}

export type VaultPageTarget = { relativePath: string; baseHash: string };

/** Match an existing vault page by case-insensitive path; otherwise treat as new (`missing`). */
export function resolveVaultTargets(
  vaultRoot: string,
  preferredPaths: string[],
): Map<string, VaultPageTarget> {
  const pages = loadPages(vaultRoot);
  const byLower = new Map(pages.map((page) => [page.relativePath.toLowerCase(), page]));
  const out = new Map<string, VaultPageTarget>();
  for (const preferred of preferredPaths) {
    const existing = byLower.get(preferred.toLowerCase());
    out.set(preferred, existing
      ? { relativePath: existing.relativePath, baseHash: existing.hash }
      : { relativePath: preferred, baseHash: 'missing' });
  }
  return out;
}
