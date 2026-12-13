import type { KnowledgePackageDependency, KnowledgePackageManifest, KnowledgePackageValidationFinding } from './types.js';

function satisfiesConstraint(constraint: string | undefined, actual: string | undefined): boolean {
  if (!constraint || !constraint.trim()) return true;
  if (!actual) return false;
  const c = constraint.trim();
  const a = actual.trim();
  if (c === a || c === '*') return true;
  if (c.startsWith('>=')) {
    return a.localeCompare(c.slice(2).trim(), undefined, { numeric: true }) >= 0;
  }
  return a.startsWith(c);
}

/**
 * Validate package dependencies against manifests known to the library.
 * Detects missing deps and circular chains without failing the whole graph on optional edges.
 */
export function validateKnowledgePackageDependencies(input: {
  root: KnowledgePackageManifest;
  available: readonly KnowledgePackageManifest[];
}): KnowledgePackageValidationFinding[] {
  const byId = new Map<string, KnowledgePackageManifest>();
  for (const item of input.available) {
    byId.set(item.id, item);
    byId.set(item.slug, item);
  }
  const findings: KnowledgePackageValidationFinding[] = [];
  const visit = (manifest: KnowledgePackageManifest, stack: string[]) => {
    for (const dep of manifest.dependencies) {
      if (stack.includes(dep.packageId)) {
        findings.push({
          severity: 'error',
          code: 'circular-dependency',
          message: `Circular dependency: ${[...stack, dep.packageId].join(' → ')}`,
          path: dep.packageId,
        });
        continue;
      }
      const target = byId.get(dep.packageId);
      if (!target) {
        findings.push({
          severity: dep.optional ? 'warning' : 'error',
          code: 'missing-dependency',
          message: dep.optional
            ? `Optional dependency “${dep.packageId}” is not installed.`
            : `Required dependency “${dep.packageId}” is missing.`,
          path: dep.packageId,
        });
        continue;
      }
      if (!satisfiesConstraint(dep.versionRange, target.version)) {
        findings.push({
          severity: dep.optional ? 'warning' : 'error',
          code: 'missing-dependency',
          message: `Dependency “${dep.packageId}” version ${target.version} does not satisfy ${dep.versionRange}.`,
          path: dep.packageId,
        });
        continue;
      }
      visit(target, [...stack, dep.packageId]);
    }
  };
  visit(input.root, [input.root.id]);
  return findings;
}

export function describeDependency(dep: KnowledgePackageDependency): string {
  const range = dep.versionRange ? `@${dep.versionRange}` : '';
  const optional = dep.optional ? ' (optional)' : '';
  return `${dep.packageId}${range}${optional}`;
}

/**
 * Required dependency install order for a target pack (deps first, then target).
 * Skips optional edges. Used by open-library install so Packages 04–06 pull Package 03
 * (and SDLC pulls standards/patterns) before seed registration.
 */
export function requiredKnowledgePackageInstallOrder(input: {
  target: KnowledgePackageManifest;
  available: readonly KnowledgePackageManifest[];
}): KnowledgePackageManifest[] {
  const byId = new Map<string, KnowledgePackageManifest>();
  for (const item of input.available) {
    byId.set(item.id, item);
    byId.set(item.slug, item);
  }
  const ordered: KnowledgePackageManifest[] = [];
  const seen = new Set<string>();
  const visit = (manifest: KnowledgePackageManifest) => {
    if (seen.has(manifest.id)) return;
    seen.add(manifest.id);
    for (const dep of manifest.dependencies) {
      if (dep.optional) continue;
      const target = byId.get(dep.packageId);
      if (target) visit(target);
    }
    ordered.push(manifest);
  };
  visit(input.target);
  return ordered;
}
