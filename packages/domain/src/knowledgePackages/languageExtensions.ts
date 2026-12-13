/**
 * F5 — Programming-language knowledge pack extensions.
 * Language-neutral SE glossary remains independent. Language packs are optional
 * and should only be installed when relevant to actual repositories.
 */

import type { KnowledgePackageManifest } from './types.js';

export type LanguagePackHint = {
  languageId: string;
  packageSlug: string;
  packageId: string;
  /** Signals that suggest the language is in use (path/filename patterns). */
  pathHints: string[];
  /** Manifest fields if a thin extension pack is later bundled. */
  title: string;
};

/** Supported extension slots — content packs may be empty until a repo needs them. */
export const LANGUAGE_PACK_HINTS: LanguagePackHint[] = [
  {
    languageId: 'typescript',
    packageSlug: 'lang-typescript',
    packageId: 'kpkg.lang-typescript',
    pathHints: ['package.json', 'tsconfig.json', '*.ts', '*.tsx'],
    title: 'TypeScript language extensions',
  },
  {
    languageId: 'javascript',
    packageSlug: 'lang-javascript',
    packageId: 'kpkg.lang-javascript',
    pathHints: ['package.json', '*.js', '*.mjs', '*.cjs'],
    title: 'JavaScript language extensions',
  },
  {
    languageId: 'python',
    packageSlug: 'lang-python',
    packageId: 'kpkg.lang-python',
    pathHints: ['pyproject.toml', 'requirements.txt', '*.py'],
    title: 'Python language extensions',
  },
  {
    languageId: 'csharp',
    packageSlug: 'lang-csharp',
    packageId: 'kpkg.lang-csharp',
    pathHints: ['*.csproj', '*.sln', '*.cs'],
    title: 'C# / .NET language extensions',
  },
  {
    languageId: 'cpp',
    packageSlug: 'lang-cpp',
    packageId: 'kpkg.lang-cpp',
    pathHints: ['CMakeLists.txt', '*.cpp', '*.hpp', '*.h'],
    title: 'C++ language extensions',
  },
];

/**
 * Suggest language packs from repository path samples.
 * Does not auto-install and does not generate large unrelated corpora.
 */
export function suggestLanguagePacks(input: {
  relativePaths: readonly string[];
  installedPackageIds?: readonly string[];
}): Array<{ hint: LanguagePackHint; matchedPaths: string[]; alreadyInstalled: boolean }> {
  const installed = new Set((input.installedPackageIds ?? []).map((id) => id.toLowerCase()));
  const results: Array<{ hint: LanguagePackHint; matchedPaths: string[]; alreadyInstalled: boolean }> = [];

  for (const hint of LANGUAGE_PACK_HINTS) {
    const matchedPaths = input.relativePaths.filter((rel) =>
      hint.pathHints.some((pattern) => pathMatchesHint(rel, pattern)),
    );
    if (matchedPaths.length === 0) continue;
    results.push({
      hint,
      matchedPaths: matchedPaths.slice(0, 20),
      alreadyInstalled: installed.has(hint.packageId.toLowerCase()) || installed.has(hint.packageSlug.toLowerCase()),
    });
  }
  return results;
}

function pathMatchesHint(relativePath: string, pattern: string): boolean {
  const norm = relativePath.replaceAll('\\', '/').toLowerCase();
  const base = norm.split('/').pop() ?? norm;
  if (pattern.startsWith('*.')) {
    return base.endsWith(pattern.slice(1).toLowerCase());
  }
  return base === pattern.toLowerCase() || norm.endsWith(`/${pattern.toLowerCase()}`);
}

/** Language extension packs must declare dependency on the language-neutral SE glossary. */
export function languagePackDependsOnNeutralGlossary(manifest: KnowledgePackageManifest): boolean {
  return manifest.dependencies.some(
    (dep) => dep.packageId === 'kpkg.software-engineering-glossary' || dep.packageId === 'software-engineering-glossary',
  );
}
