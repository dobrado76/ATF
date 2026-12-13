/** Canonical asset.type values from asset.schema.json — always available for filters/create forms. */
export const ASSET_TYPES = [
  'software',
  'website',
  'documentation',
  'scientific_paper',
  'article',
  'book',
  'book_series',
  'media_collection',
  'video',
  'diagram',
  'other',
] as const;

export type AssetType = (typeof ASSET_TYPES)[number];
