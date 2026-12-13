/**
 * Fictional sample catalogue for a new library.
 * Nothing here is a real company, person, or project.
 */

export const SAMPLE_TAGLINE =
  'A small independent press in Lisbon that publishes practical guides and one short novel.';

export const SAMPLE_SUMMARY = `Harborlight Press keeps a handful of works in progress: a city guidebook, a desk tool for printers, and a short novel. The records are examples. Replace them with your own.`;

export type CatalogAsset = {
  slug: string;
  title: string;
  assetType:
    | 'book'
    | 'book_series'
    | 'website'
    | 'documentation'
    | 'scientific_paper'
    | 'article'
    | 'software'
    | 'other';
  status:
    | 'idea'
    | 'research'
    | 'drafting'
    | 'active_development'
    | 'review'
    | 'ready'
    | 'published'
    | 'maintained'
    | 'superseded'
    | 'archived';
  priority?: 'critical' | 'high' | 'medium' | 'low' | 'someday';
  tags?: string[];
  catalogCode?: string;
  seriesSlug?: string;
  description: string;
};

export type CatalogIp = {
  slug: string;
  title: string;
  status: 'idea' | 'active' | 'maintained' | 'paused' | 'archived';
  classification?: string;
  tags?: string[];
  summary: string;
  assets: CatalogAsset[];
};

export const SAMPLE_CATALOG: CatalogIp[] = [
  {
    slug: 'harborlight-press',
    title: 'Harborlight Press',
    status: 'active',
    tags: ['sample', 'publishing'],
    summary: `# Harborlight Press

${SAMPLE_TAGLINE}

${SAMPLE_SUMMARY}`,
    assets: [
      {
        slug: 'lisbon-desk-guide',
        title: 'A Desk Guide to Lisbon',
        assetType: 'book',
        status: 'drafting',
        priority: 'high',
        catalogCode: 'GUIDE-1',
        tags: ['sample', 'guidebook'],
        description: 'Sample guidebook. Walking notes for a visitor who has one afternoon and no itinerary.',
      },
      {
        slug: 'press-website',
        title: 'Harborlight website',
        assetType: 'website',
        status: 'idea',
        priority: 'medium',
        tags: ['sample', 'website'],
        description: 'Sample website asset. Point this at your own public site when you have one.',
      },
    ],
  },
  {
    slug: 'northwind-tools',
    title: 'Northwind Tools',
    status: 'active',
    tags: ['sample', 'software'],
    summary: `# Northwind Tools

Sample software collection. A local desktop utility for a print shop. It is not a real product.`,
    assets: [
      {
        slug: 'folio-helper',
        title: 'Folio Helper',
        assetType: 'software',
        status: 'active_development',
        priority: 'medium',
        catalogCode: 'APP-1',
        tags: ['sample', 'desktop'],
        description: 'Sample desktop app. Tracks print jobs on one shop floor.',
      },
      {
        slug: 'folio-helper-notes',
        title: 'Folio Helper notes',
        assetType: 'documentation',
        status: 'drafting',
        priority: 'low',
        tags: ['sample', 'docs'],
        description: 'Sample documentation asset for the desktop app.',
      },
    ],
  },
  {
    slug: 'lantern-novel',
    title: 'The Lantern',
    status: 'active',
    tags: ['sample', 'fiction'],
    summary: `# The Lantern

Sample novel. A lighthouse keeper misplaces one letter and spends the winter answering it.`,
    assets: [
      {
        slug: 'the-lantern',
        title: 'The Lantern',
        assetType: 'book',
        status: 'drafting',
        priority: 'medium',
        catalogCode: 'NOVEL-1',
        tags: ['sample', 'fiction'],
        description: 'Sample manuscript. The text itself stays outside this library.',
      },
    ],
  },
];
