import type {
  DocumentCategory,
  DocumentEntry,
  DocumentsCatalogue,
} from './catalogueTypes.js';
import type {
  DocumentAdsCategoryPolicy,
  DocumentAdsStore,
  EligibleDocumentFile,
} from './types.js';

export type ResolveAbsolutePath = (
  rootFolder: string,
  relativePath: string,
) => string | null;

/**
 * A file is ADS-eligible only when it is a non-missing file entry in an
 * enabled Documents category with a resolvable physical path under the
 * category root. Directory membership alone is not enough.
 */
export function listEligibleDocumentFiles(input: {
  libraryId: string;
  catalogue: DocumentsCatalogue;
  store: DocumentAdsStore;
  resolveAbsolutePath: ResolveAbsolutePath;
}): EligibleDocumentFile[] {
  const byId = new Map<string, EligibleDocumentFile>();

  for (const category of input.catalogue.categories ?? []) {
    if (!isCategoryProjectionEnabled(input.store, category.id)) continue;
    const root = category.rootFolder?.trim();
    if (!root) continue;

    for (const entry of category.entries ?? []) {
      if (entry.kind !== 'file') continue;
      if (entry.missing) continue;
      const absolutePath = input.resolveAbsolutePath(root, entry.relativePath);
      if (!absolutePath) continue;

      const title = resolveEntryTitle(entry);
      const existing = byId.get(entry.id);
      if (existing) {
        if (!existing.categoryIds.includes(category.id)) {
          existing.categoryIds.push(category.id);
          existing.categories.push({ id: category.id, title: category.title });
        }
        continue;
      }

      byId.set(entry.id, {
        documentId: entry.id,
        libraryId: input.libraryId,
        absolutePath,
        relativePath: entry.relativePath.replace(/\\/g, '/'),
        categoryIds: [category.id],
        categories: [{ id: category.id, title: category.title }],
        title,
        ...(entry.hidden ? { hidden: true } : {}),
      });
    }
  }

  return [...byId.values()];
}

export function isCategoryProjectionEnabled(
  store: DocumentAdsStore,
  categoryId: string,
): boolean {
  const policy = store.categoryPolicies.find((p) => p.categoryId === categoryId);
  if (policy) return policy.enabled;
  return store.defaultEnabled;
}

export function resolveCategoryPolicy(
  store: DocumentAdsStore,
  categoryId: string,
): DocumentAdsCategoryPolicy {
  const existing = store.categoryPolicies.find((p) => p.categoryId === categoryId);
  if (existing) return existing;
  return {
    categoryId,
    enabled: store.defaultEnabled,
    writeMfeMeta: store.defaultWriteMfeMeta,
    includeSummary: true,
    includeKeywords: true,
  };
}

export function emptyDocumentAdsStore(libraryId: string): DocumentAdsStore {
  return {
    schema: 'mcc.document-ads-projection',
    schemaVersion: 1,
    libraryId,
    defaultEnabled: true,
    defaultWriteMfeMeta: true,
    categoryPolicies: [],
    projections: [],
    updatedAt: new Date(0).toISOString(),
  };
}

export function findEntryInCatalogue(
  catalogue: DocumentsCatalogue,
  documentId: string,
): { category: DocumentCategory; entry: DocumentEntry } | null {
  for (const category of catalogue.categories ?? []) {
    const entry = (category.entries ?? []).find((e) => e.id === documentId);
    if (entry) return { category, entry };
  }
  return null;
}

function resolveEntryTitle(entry: DocumentEntry): string {
  if (entry.title?.trim()) return entry.title.trim();
  const base = entry.relativePath.replace(/\\/g, '/').split('/').pop() ?? entry.relativePath;
  return base;
}
