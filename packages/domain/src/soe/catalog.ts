import type { SoeDatasetDefinition, SoeRecord } from './contract.js';

export const SHARED_R2_ENDPOINT = 'https://3d6e5951ed91a960920cf7e1eb5f8f9d.r2.cloudflarestorage.com';

const record = (file: string, titleField = 'title', identityField = 'id'): SoeDatasetDefinition => ({
  file,
  identityField,
  titleField,
  kind: 'records',
});

const categories = (file: string): SoeDatasetDefinition => ({
  file,
  identityField: 'group',
  titleField: 'group',
  kind: 'categories',
});

const CALDWELL_DATASETS: SoeDatasetDefinition[] = [
  record('!summary.en.json', 'summary'),
  record('characters.en.json', 'name'),
  categories('culture-categories.en.json'),
  record('culture.en.json'),
  categories('document-categories.en.json'),
  record('documents.en.json'),
  record('factions.en.json', 'name'),
  record('glossary.en.json', 'term'),
  record('history.en.json'),
  record('html.en.json'),
  record('legislation.en.json', 'summary'),
  record('mythology.en.json'),
  record('ontology.en.json'),
  record('pdf.en.json'),
  record('philosophy.en.json', 'name'),
  record('religion.en.json'),
  record('saga.en.json', 'title', 'title'),
  record('sociology.en.json'),
  record('stratum.en.json'),
  record('technology.en.json', 'name'),
  record('timeline.en.json'),
];

const CALDWELL_RELATIONSHIPS: Record<string, string> = {
  character: 'characters.en.json',
  characters: 'characters.en.json',
  culture: 'culture.en.json',
  faction: 'factions.en.json',
  factions: 'factions.en.json',
  document: 'documents.en.json',
  documents: 'documents.en.json',
  glossary: 'glossary.en.json',
  history: 'history.en.json',
  timeline: 'timeline.en.json',
  technology: 'technology.en.json',
  philosophy: 'philosophy.en.json',
  ontology: 'ontology.en.json',
  legislation: 'legislation.en.json',
  mythology: 'mythology.en.json',
  religion: 'religion.en.json',
  sociology: 'sociology.en.json',
  stratum: 'stratum.en.json',
  html: 'html.en.json',
  pdf: 'pdf.en.json',
  saga: 'saga.en.json',
};

const CALIA_DATASETS: SoeDatasetDefinition[] = [
  record('characters.en.json', 'name'),
  record('factions.en.json', 'name'),
  record('glossary.en.json', 'term'),
  record('history.en.json'),
  record('saga.en.json', 'title', 'number'),
  record('technology.en.json', 'name'),
  record('timeline.en.json'),
];

const CALIA_RELATIONSHIPS: Record<string, string> = {
  character: 'characters.en.json',
  characters: 'characters.en.json',
  faction: 'factions.en.json',
  factions: 'factions.en.json',
  glossary: 'glossary.en.json',
  history: 'history.en.json',
  timeline: 'timeline.en.json',
  technology: 'technology.en.json',
  saga: 'saga.en.json',
};

const MALLOW_DATASETS: SoeDatasetDefinition[] = [
  record('characters.en.json', 'name'),
  categories('document-categories.en.json'),
  record('documents.en.json'),
  record('factions.en.json', 'name'),
  record('glossary.en.json', 'term'),
  record('history.en.json'),
  record('html.en.json'),
  record('ontology.en.json'),
  record('pdf.en.json'),
  record('philosophy.en.json', 'name'),
  record('saga.en.json'),
  record('technology.en.json', 'name'),
  record('timeline.en.json'),
];

const MALLOW_RELATIONSHIPS: Record<string, string> = {
  character: 'characters.en.json',
  characters: 'characters.en.json',
  faction: 'factions.en.json',
  factions: 'factions.en.json',
  document: 'documents.en.json',
  documents: 'documents.en.json',
  glossary: 'glossary.en.json',
  history: 'history.en.json',
  timeline: 'timeline.en.json',
  technology: 'technology.en.json',
  philosophy: 'philosophy.en.json',
  ontology: 'ontology.en.json',
  html: 'html.en.json',
  pdf: 'pdf.en.json',
  saga: 'saga.en.json',
};

const OCTAVIAN_DATASETS: SoeDatasetDefinition[] = [
  record('characters.en.json', 'name'),
  categories('document-categories.en.json'),
  record('archives.en.json'),
  record('magocracy.en.json', 'name'),
  record('glossary.en.json', 'term'),
  record('history.en.json'),
  record('taxonomy.en.json', 'name'),
  record('metaphysics.en.json', 'term'),
  record('mythology.en.json'),
  record('saga.en.json', 'title', 'number'),
  record('artifacts.en.json', 'name'),
  record('timeline.en.json'),
];

const OCTAVIAN_RELATIONSHIPS: Record<string, string> = {
  character: 'characters.en.json',
  characters: 'characters.en.json',
  faction: 'magocracy.en.json',
  factions: 'magocracy.en.json',
  magocracy: 'magocracy.en.json',
  document: 'archives.en.json',
  documents: 'archives.en.json',
  archives: 'archives.en.json',
  glossary: 'glossary.en.json',
  history: 'history.en.json',
  timeline: 'timeline.en.json',
  technology: 'artifacts.en.json',
  artifacts: 'artifacts.en.json',
  metaphysics: 'metaphysics.en.json',
  ontology: 'taxonomy.en.json',
  taxonomy: 'taxonomy.en.json',
  mythology: 'mythology.en.json',
  saga: 'saga.en.json',
};

export type SoeSeed = {
  id: string;
  title: string;
  slug: string;
  description: string;
  siteOrigin: string;
  bucket: string;
  namespace: string;
  assetRoots: string[];
  datasets: SoeDatasetDefinition[];
  relationships: Record<string, string>;
};

export const SEEDED_SOES: SoeSeed[] = [
  {
    id: 'MMG-SOE-01ARZ3NDEKTSV4RRFFQ69G5FC1',
    title: 'Caldwell Legacy',
    slug: 'caldwell-legacy',
    description: 'Codex published in codex-caldwell-legacy.',
    siteOrigin: 'https://thecaldwelllegacy.com',
    bucket: 'codex-caldwell-legacy',
    namespace: 'caldwell-legacy',
    assetRoots: ['/docs', '/pdfs', '/images', '/covers'],
    datasets: CALDWELL_DATASETS,
    relationships: CALDWELL_RELATIONSHIPS,
  },
  {
    id: 'MMG-SOE-01ARZ3NDEKTSV4RRFFQ69G5FC2',
    title: 'Calia Chronicles',
    slug: 'calia-chronicles',
    description: 'Codex published in codex-calia-chronicles.',
    siteOrigin: 'https://thecaliachronicles.com',
    bucket: 'codex-calia-chronicles',
    namespace: 'calia-chronicles',
    assetRoots: ['/docs', '/pdfs', '/images', '/covers', '/assets'],
    datasets: CALIA_DATASETS,
    relationships: CALIA_RELATIONSHIPS,
  },
  {
    id: 'MMG-SOE-01ARZ3NDEKTSV4RRFFQ69G5FC3',
    title: 'Mallow the Cat',
    slug: 'mallow-the-cat',
    description: 'Codex published in codex-mallow-the-cat.',
    siteOrigin: 'https://mallowthecat.com',
    bucket: 'codex-mallow-the-cat',
    namespace: 'codex-mallow-the-cat',
    assetRoots: ['/docs', '/pdfs', '/images', '/assets'],
    datasets: MALLOW_DATASETS,
    relationships: MALLOW_RELATIONSHIPS,
  },
  {
    id: 'MMG-SOE-01ARZ3NDEKTSV4RRFFQ69G5FC4',
    title: 'Octavian Archives',
    slug: 'octavian-archives',
    description: 'Codex published in codex-octavian-archives.',
    siteOrigin: 'https://theoctavianarchives.com',
    bucket: 'codex-octavian-archives',
    namespace: 'octavian-archives',
    assetRoots: ['/docs', '/pdfs', '/images', '/covers', '/assets'],
    datasets: OCTAVIAN_DATASETS,
    relationships: OCTAVIAN_RELATIONSHIPS,
  },
];

export function seedRecord(seed: SoeSeed, now: string): SoeRecord {
  return {
    $schema: 'mmg://schemas/soe/1.0.0',
    id: seed.id,
    entityType: 'soe',
    schemaVersion: '1.0.0',
    title: seed.title,
    slug: seed.slug,
    description: seed.description,
    status: 'enabled',
    siteOrigin: seed.siteOrigin,
    endpoint: SHARED_R2_ENDPOINT,
    bucket: seed.bucket,
    namespace: seed.namespace,
    localWorkingDirectory: `soes/${seed.slug}/datasets`,
    assetRoots: seed.assetRoots,
    datasets: seed.datasets,
    relationships: seed.relationships,
    createdAt: now,
    updatedAt: now,
  };
}

export function definitionForFile(file: string): SoeDatasetDefinition {
  if (file.includes('categories')) return categories(file);
  if (file === 'saga.en.json') return record(file, 'title', 'number');
  const titleField = file === 'glossary.en.json' || file === 'metaphysics.en.json'
    ? 'term'
    : file === 'characters.en.json' || file === 'factions.en.json' || file === 'magocracy.en.json' || file === 'technology.en.json' || file === 'philosophy.en.json' || file === 'artifacts.en.json' || file === 'taxonomy.en.json'
      ? 'name'
      : file === '!summary.en.json' || file === 'legislation.en.json'
        ? 'summary'
        : 'title';
  return record(file, titleField);
}
