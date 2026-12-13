export type SavedSearch = {
  id: string;
  name: string;
  query: {
    q?: string;
    facets?: {
      entityType?: string;
      status?: string;
      priority?: string;
      ipId?: string;
      assetId?: string;
    };
    includeMarkdown?: boolean;
    includeSources?: boolean;
  };
  createdAt: string;
  updatedAt: string;
};

export function createSavedSearchId(): string {
  return `saved_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
