/** Required publication platforms for scientific_paper assets. */
export const SCIENTIFIC_PAPER_PLATFORMS = [
  'zenodo',
  'orcid',
  'researchgate',
  'philarchive',
  'google_scholar',
  'ssrn',
] as const;

export type ScientificPaperPlatform = (typeof SCIENTIFIC_PAPER_PLATFORMS)[number];

export const SCIENTIFIC_PLATFORM_LABELS: Record<ScientificPaperPlatform, string> = {
  zenodo: 'Zenodo',
  orcid: 'ORCID',
  researchgate: 'ResearchGate',
  philarchive: 'PhilArchive',
  google_scholar: 'Google Scholar',
  ssrn: 'SSRN',
};

/** Hostnames accepted for each platform (link sanity check). */
export const PLATFORM_URL_HOSTS: Record<ScientificPaperPlatform, string[]> = {
  zenodo: ['zenodo.org', 'doi.org'],
  orcid: ['orcid.org'],
  researchgate: ['researchgate.net'],
  philarchive: ['philarchive.org', 'philpapers.org'],
  google_scholar: ['scholar.google.com'],
  ssrn: ['ssrn.com', 'papers.ssrn.com'],
};

export function isScientificPaperPlatform(value: string): value is ScientificPaperPlatform {
  return (SCIENTIFIC_PAPER_PLATFORMS as readonly string[]).includes(value);
}

export function labelForScientificPlatform(platform: string): string {
  if (isScientificPaperPlatform(platform)) return SCIENTIFIC_PLATFORM_LABELS[platform];
  return platform;
}
