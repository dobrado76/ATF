import { createHash } from 'node:crypto';
import { HAT_CATALOGUE, PRESET_CATALOGUE } from './catalogue.js';
import { ROLE_HATS } from './roles.js';
import type {
  HatAttention,
  HatFamiliarity,
  HatScope,
  PanelPreset,
  ReadingMode,
  ReviewBoardStore,
  ReviewerHat,
  RubricFamily,
} from './types.js';

/** Role hats + legacy fat hats, with library edits. Prefer ROLE_HATS for new panels. */
export function resolveHats(store: Pick<ReviewBoardStore, 'hats'>, options: { includeInactive?: boolean } = {}): ReviewerHat[] {
  const edits = new Map(store.hats.map((hat) => [hat.id, hat]));
  const catalogue = [...ROLE_HATS, ...HAT_CATALOGUE];
  const merged = [
    ...catalogue.map((hat) => edits.get(hat.id) ?? hat),
    ...store.hats.filter((hat) => !catalogue.some((item) => item.id === hat.id)),
  ];
  return options.includeInactive ? merged : merged.filter((hat) => hat.status === 'active');
}

export function resolvePresets(store: Pick<ReviewBoardStore, 'presets'>): PanelPreset[] {
  const edits = new Map(store.presets.map((preset) => [preset.id, preset]));
  return [
    ...PRESET_CATALOGUE.map((preset) => edits.get(preset.id) ?? preset),
    ...store.presets.filter((preset) => !PRESET_CATALOGUE.some((item) => item.id === preset.id)),
  ].filter((preset) => preset.status === 'active');
}

export function hatAppliesTo(hat: ReviewerHat, family: RubricFamily): boolean {
  return hat.families === 'any' || hat.families.includes(family);
}

/**
 * The reading mode a hat actually gets. A newcomer always reads cold: a first-time reader
 * must not receive background the work itself has not yet given them.
 */
export function effectiveReadingMode(hat: ReviewerHat, requested: ReadingMode | undefined, hasContext: boolean): ReadingMode {
  if (hat.familiarity === 'newcomer') return 'cold';
  if (!hasContext) return 'cold';
  return requested ?? hat.readingMode;
}

export type HatIssue = { field: string; message: string };

export function validateHat(hat: Partial<ReviewerHat>): HatIssue[] {
  const issues: HatIssue[] = [];
  if (!hat.id || !/^[a-z0-9][a-z0-9.-]{1,80}$/.test(hat.id)) issues.push({ field: 'id', message: 'Use lowercase letters, digits, dots and hyphens.' });
  if (!hat.name?.trim()) issues.push({ field: 'name', message: 'Give the hat a name.' });
  if (!hat.perspective?.trim() || hat.perspective.trim().length < 20) issues.push({ field: 'perspective', message: 'Describe the reader in at least a sentence.' });
  if (hat.kind && !['reader', 'specialist'].includes(hat.kind)) issues.push({ field: 'kind', message: 'Kind is reader or specialist.' });
  return issues;
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

const GENRE_TAGS: Array<[RegExp, string]> = [
  [/\bhard (science fiction|sf|sci-?fi)\b/i, 'sf'],
  [/\b(science fiction|sci-?fi|sf)\b/i, 'sf'],
  [/\bfantasy\b/i, 'fantasy'],
  [/\bmyster(y|ies)\b/i, 'mystery'],
  [/\bthriller/i, 'thriller'],
  [/\bromance\b/i, 'romance'],
  [/\b(ya|young adult)\b/i, 'ya'],
  [/\bliterary\b/i, 'literary'],
  [/\bhistorical\b/i, 'historical'],
  [/\bspeculative\b/i, 'speculative'],
  [/\bphilosoph/i, 'philosophy'],
  [/\bscien(ce|tist)\b/i, 'science'],
  [/\bgam(e|er|ing)\b/i, 'game'],
  [/\b(business|manager|executive)\b/i, 'business'],
  [/\b(software|developer|engineer|technical)/i, 'technical'],
  [/\b(donor|charity|nonprofit)\b/i, 'donor'],
  [/\b(teacher|educator|student)\b/i, 'education'],
];

function phrases(text: string, verbs: string): string[] {
  const pattern = new RegExp(`\\b(?:${verbs})\\s+([^,.;]+?)(?=(?:,|\\.|;|\\band\\s+(?:dislikes|hates|likes|loves|enjoys|has|is|prefers)\\b|$))`, 'gi');
  return [...text.matchAll(pattern)].map((match) => match[1]!.trim()).filter(Boolean);
}

/**
 * Turn a description such as "A 35-year-old software developer who enjoys hard science
 * fiction, dislikes unexplained mystical concepts, and has never encountered the Caldwell
 * universe" into explicit hat settings. The description is kept verbatim.
 */
export function hatFromDescription(input: { description: string; name?: string; scope?: HatScope; owner: string; now: string; kind?: 'reader' | 'specialist' }): ReviewerHat {
  const text = input.description.trim().replace(/\s+/g, ' ');
  const age = /\b(\d{1,2})[- ]year[- ]old\b/i.exec(text)?.[1];
  const role = /\b(?:a|an)\s+(?:\d{1,2}[- ]year[- ]old\s+)?([a-z][a-z -]{2,40}?)\s+(?:who|with|that)\b/i.exec(text)?.[1]?.trim();
  const likes = phrases(text, 'enjoys|loves|likes|prefers|reads');
  const dislikes = phrases(text, 'dislikes|hates|cannot stand|can\'t stand|is put off by|avoids');
  const newcomer = /\b(never (?:encountered|read|heard)|unfamiliar with|new to|first time)\b/i.test(text);
  const fan = /\b(has read (?:every|all)|long-?time fan|devoted|returning)\b/i.test(text);
  const familiarity: HatFamiliarity = newcomer ? 'newcomer' : fan ? 'returning_fan' : /\b(expert|professional|phd|specialist|professor)\b/i.test(text) ? 'expert' : 'some';
  const attention: HatAttention = /\b(skim|impatient|busy|time-poor)\b/i.test(text) ? 'skims' : /\b(distract)/i.test(text) ? 'distractible' : /\b(careful|slow|close|analytical)\b/i.test(text) ? 'deep' : 'steady';
  const tags = [...new Set(GENRE_TAGS.filter(([pattern]) => pattern.test(text)).map(([, tag]) => tag))];
  const ageNumber = age ? Number(age) : undefined;
  const ageFacet = ageNumber === undefined ? undefined : ageNumber < 13 ? 'age:child' : ageNumber < 18 ? 'age:teen' : 'age:adult';
  if (ageNumber !== undefined && ageNumber < 18) tags.push('young');
  if (newcomer) tags.push('newcomer');
  const name = input.name?.trim() || (role ? `${age ? `${age}-year-old ` : ''}${role}` : text.slice(0, 60));
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 6);
  const kind = input.kind ?? 'reader';
  return {
    id: `custom-${slug(name) || 'hat'}-${hash}`,
    version: 1,
    name: name.charAt(0).toUpperCase() + name.slice(1),
    description: text,
    category: 'custom',
    kind,
    perspective: `I am ${text.replace(/^(a|an)\s+/i, 'a ').replace(/\.$/, '')}. I react as that reader would.`,
    ...(age ? { lifeStage: `${age} years old` } : {}),
    ...(role ? { expertise: role } : {}),
    readingPreferences: likes,
    genrePreferences: tags.filter((tag) => !['young', 'newcomer', 'technical', 'business', 'education', 'donor', 'science'].includes(tag)),
    motivations: likes,
    expectations: [],
    objections: dislikes,
    familiarity,
    attention,
    emphasis: [],
    families: 'any',
    audienceTags: tags.length ? tags : ['general'],
    facets: [
      ...(ageFacet ? [ageFacet] : []),
      `familiarity:${familiarity}`,
      `attention:${attention}`,
      ...tags.slice(0, 3).map((tag) => `interest:${tag}`),
      `kind:${kind}`,
    ],
    readingMode: 'cold',
    scope: input.scope ?? 'temporary',
    owner: input.owner,
    status: 'active',
    sourceDescription: input.description,
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/** Copy a hat under a new id so the original stays as it was. */
export function duplicateHat(hat: ReviewerHat, input: { name?: string; owner: string; now: string }): ReviewerHat {
  const name = input.name?.trim() || `${hat.name} (copy)`;
  const hash = createHash('sha256').update(`${hat.id}:${input.now}`).digest('hex').slice(0, 6);
  return {
    ...hat,
    id: `${slug(name)}-${hash}`,
    name,
    version: 1,
    category: hat.category === 'custom' ? 'custom' : 'organisation',
    scope: 'organisation',
    owner: input.owner,
    createdAt: input.now,
    updatedAt: input.now,
  };
}
