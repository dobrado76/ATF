/**
 * Deterministic catalogue generator. Writes JSON under ../catalogue/collections.
 * Run: node packages/domain/src/personalities/scripts/generateCatalogue.mjs
 *
 * Personalities are data files. This script only exists to seed them; editing
 * application code is not required to add more later (import JSON instead).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', 'catalogue');

const NAMES = [
  'Mira', 'Jules', 'Ahlam', 'Kenji', 'Noor', 'Soren', 'Priya', 'Elena', 'Mateo', 'Yara',
  'Owen', 'Lina', 'Tariq', 'Freya', 'Imani', 'Ravi', 'Sofia', 'Hugo', 'Amara', 'Niko',
  'Zara', 'Diego', 'Anika', 'Leo', 'Fatima', 'Jonas', 'Mei', 'Omar', 'Clara', 'Ivan',
  'Aisha', 'Theo', 'Hana', 'Luca', 'Nadia', 'Erik', 'Sana', 'Pavel', 'Rosa', 'Kai',
  'Leila', 'Samir', 'Ines', 'Boris', 'Aya', 'Finn', 'Dalia', 'Ryo', 'Greta', 'Idris',
  'Nora', 'Vikram', 'Elsa', 'Marcos', 'Jin', 'Talia', 'Oskar', 'Bianca', 'Yusuf', 'Ada',
  'Remy', 'Sigrid', 'Kofi', 'Mina', 'Arjun', 'Vera', 'Dante', 'Lila', 'Hassan', 'Petra',
  'Noah', 'Celine', 'Ibrahim', 'Wren', 'Anya', 'Seth', 'Marta', 'Jae', 'Ruth', 'Colin',
  'Farah', 'Tobias', 'Uma', 'Gilles', 'Keiko', 'Anton', 'Sable', 'Rhea', 'Malik', 'Iris',
  'Daria', 'Quinn', 'Selim', 'Joyce', 'Nabil', 'Eva', 'Orion', 'Pia', 'Galen', 'Tessa',
  'Yasmine', 'Bruno', 'Chiara', 'Dinesh', 'Eshe', 'Felix', 'Gita', 'Haruto', 'Isla', 'Juri',
  'Karim', 'Lara', 'Musa', 'Nia', 'Otto', 'Padma', 'Rafa', 'Siri', 'Tomas', 'Ulla',
  'Vera', 'Willem', 'Xena', 'Yulia', 'Zeke', 'Astra', 'Bea', 'Cas', 'Drew', 'Eden',
  'Faye', 'Gabe', 'Hope', 'Ivo', 'Jade', 'Kira', 'Lux', 'Mo', 'Nell', 'Ora',
  'Pax', 'Rei', 'Sky', 'True', 'Uri', 'Vale', 'Wynn', 'Yori', 'Zed', 'Ash',
];

function clamp(n) { return Math.max(0, Math.min(1, Math.round(n * 100) / 100)); }
function hash(s) { return createHash('sha256').update(s).digest('hex'); }
function pick(seed, list) { return list[Number.parseInt(seed.slice(0, 8), 16) % list.length]; }
function trait(seed, key, bias = 0.5) {
  const v = Number.parseInt(hash(`${seed}:${key}`).slice(0, 6), 16) / 0xffffff;
  return clamp(bias * 0.55 + v * 0.45);
}

function person(spec, index) {
  const seed = `${spec.collection}:${spec.slug}:${index}`;
  const name = NAMES[index % NAMES.length];
  const id = `${spec.prefix}.${spec.slug}.${String(index + 1).padStart(3, '0')}`;
  const traits = {
    curiosity: trait(seed, 'curiosity', spec.bias?.curiosity ?? 0.55),
    patience: trait(seed, 'patience', spec.bias?.patience ?? 0.55),
    skepticism: trait(seed, 'skepticism', spec.bias?.skepticism ?? 0.5),
    empathy: trait(seed, 'empathy', spec.bias?.empathy ?? 0.55),
    analyticalDepth: trait(seed, 'analyticalDepth', spec.bias?.analyticalDepth ?? 0.5),
    abstractionTolerance: trait(seed, 'abstractionTolerance', spec.bias?.abstractionTolerance ?? 0.5),
    emotionalEngagement: trait(seed, 'emotionalEngagement', spec.bias?.emotionalEngagement ?? 0.55),
    noveltySeeking: trait(seed, 'noveltySeeking', spec.bias?.noveltySeeking ?? 0.5),
    needForClarity: trait(seed, 'needForClarity', spec.bias?.needForClarity ?? 0.55),
    detailOrientation: trait(seed, 'detailOrientation', spec.bias?.detailOrientation ?? 0.5),
    ...(spec.traitOverrides ?? {}),
  };
  // Surprising combo: every 7th gets a counter-stereotype flip on one axis.
  if (index % 7 === 3 && spec.surprise) Object.assign(traits, spec.surprise);
  return {
    schema: 'mcc.personality',
    schemaVersion: '1.0.0',
    id,
    version: '1.0.0',
    name,
    description: spec.description(name, index),
    tags: spec.tags,
    collectionId: spec.collection,
    author: 'mcc-catalogue',
    status: 'active',
    profile: {
      ...(spec.lifeStage ? { lifeStage: typeof spec.lifeStage === 'function' ? spec.lifeStage(index) : spec.lifeStage } : {}),
      ...(spec.education ? { education: spec.education } : {}),
      readingExperience: pick(seed, spec.experience ?? ['enthusiastic', 'casual', 'avid', 'occasional']),
      preferredGenres: spec.genres,
      dislikedElements: spec.dislikes,
      motivations: spec.motivations,
      expectations: spec.expectations,
      ...(spec.topics ? { favouriteTopics: spec.topics } : {}),
    },
    traits,
    behaviour: {
      readingStyle: pick(seed, spec.styles ?? ['steady', 'fast_immersive', 'deep_reflective', 'skimming']),
      feedbackStyle: pick(seed, spec.feedback ?? ['informal_direct', 'analytical', 'emotional', 'sparse']),
      verbosity: pick(seed, ['brief', 'moderate', 'elaborate']),
      criticismStyle: pick(seed, ['candid', 'gentle', 'precise']),
      formality: pick(seed, ['casual', 'neutral', 'formal']),
      attentionTriggers: spec.triggers,
      disengagementTriggers: spec.disengage,
    },
    knowledge: {
      baseline: spec.baseline ?? 'general',
      subjectFamiliarity: spec.familiarity,
      spoilerPolicy: spec.spoiler ?? 'submitted_content_only',
    },
    applicability: {
      contentTypes: spec.contentTypes,
      audienceTags: spec.tags,
      families: spec.families,
    },
    reviewGuidance: {
      focus: spec.focus,
      instruction: spec.instruction,
    },
  };
}

const COLLECTIONS = [
  {
    id: 'young-readers', name: 'Young readers', count: 22, prefix: 'reader',
    description: 'Children, teens and student readers with varied patience, curiosity and genre taste.',
    make: (i) => person({
      collection: 'young-readers', prefix: 'reader', slug: ['mira', 'jules', 'noor', 'kenji', 'priya', 'soren', 'elena', 'mateo', 'yara', 'owen', 'lina', 'tariq', 'freya', 'imani', 'ravi', 'sofia', 'hugo', 'amara', 'niko', 'zara', 'diego', 'anika'][i],
      tags: i % 3 === 0 ? ['young', 'middle-grade', 'fantasy'] : i % 3 === 1 ? ['young', 'ya', 'adventure'] : ['young', 'teen', 'education'],
      lifeStage: i < 8 ? 'upper_primary' : i < 15 ? 'secondary_student' : 'late_teens',
      education: 'secondary',
      genres: i % 2 ? ['fantasy', 'adventure'] : ['mystery', 'ya'],
      dislikes: ['lengthy exposition', 'unexplained terminology'],
      motivations: ['finding out what happens', 'connecting with characters'],
      expectations: ['something happens soon'],
      triggers: ['mystery', 'character conflict'],
      disengage: ['slow openings', 'too many unfamiliar names'],
      contentTypes: ['fiction_chapter', 'fiction_excerpt', 'short_story', 'educational_material'],
      families: ['fiction', 'instructional'],
      focus: ['hook', 'pacing', 'plot_clarity', 'character_interest'],
      instruction: 'React naturally as a young reader. Do not behave like a professional critic.',
      bias: { curiosity: 0.8, patience: 0.4, needForClarity: 0.75, emotionalEngagement: 0.8 },
      surprise: i % 7 === 3 ? { abstractionTolerance: 0.85, curiosity: 0.95 } : undefined,
      description: (name) => `${name} is a young reader who wants adventure and clear stakes, and who loses interest when the text feels like homework.`,
      familiarity: { fantasy: 0.7, science: 0.4, philosophy: 0.25 },
      baseline: 'age_appropriate',
    }, i),
  },
  {
    id: 'fiction-readers', name: 'Fiction readers', count: 30, prefix: 'reader',
    description: 'Adult fiction readers across genres and reading habits.',
    make: (i) => person({
      collection: 'fiction-readers', prefix: 'reader', slug: `fic${i}`,
      tags: [['fantasy', 'adult'], ['sf', 'speculative'], ['mystery', 'crime'], ['literary', 'adult'], ['romance', 'adult'], ['thriller', 'adult']][i % 6],
      lifeStage: 'adult',
      genres: [['fantasy'], ['sf'], ['mystery'], ['literary'], ['romance'], ['thriller']][i % 6],
      dislikes: i % 2 ? ['thin worlds'] : ['slow middles'],
      motivations: i % 2 ? ['world depth', 'character'] : ['momentum', 'payoff'],
      expectations: ['a reason to keep going'],
      triggers: ['stakes', 'voice'],
      disengage: ['cliché', 'info dumps'],
      contentTypes: ['fiction_chapter', 'fiction_excerpt', 'short_story', 'manuscript'],
      families: ['fiction'],
      focus: ['hook', 'character_interest', 'pacing', 'desire_to_continue'],
      instruction: 'React as a fiction reader in your own voice. Say where you stayed and where you left.',
      bias: { emotionalEngagement: 0.7, noveltySeeking: 0.65 },
      surprise: i % 7 === 3 ? { analyticalDepth: 0.9, emotionalEngagement: 0.3 } : undefined,
      description: (name, idx) => `${name} reads ${['fantasy', 'science fiction', 'mystery', 'literary fiction', 'romance', 'thrillers'][idx % 6]} and notices ${idx % 2 ? 'world and character' : 'pace and payoff'}.`,
      familiarity: { fantasy: 0.6, science: 0.4, philosophy: 0.35 },
    }, i),
  },
  {
    id: 'scholarly', name: 'Scholarly and technical readers', count: 22, prefix: 'scholar',
    description: 'Students, researchers and specialists who read for argument, evidence and clarity.',
    make: (i) => person({
      collection: 'scholarly', prefix: 'scholar', slug: `sch${i}`,
      tags: i % 3 === 0 ? ['philosophy', 'academic'] : i % 3 === 1 ? ['science', 'research'] : ['technical', 'education'],
      lifeStage: i < 6 ? 'university_student' : 'adult',
      education: i < 6 ? 'undergraduate' : 'postgraduate',
      genres: [],
      topics: i % 3 === 0 ? ['philosophy', 'ethics'] : i % 3 === 1 ? ['science', 'methods'] : ['systems', 'engineering'],
      dislikes: ['overclaiming', 'undefined terms'],
      motivations: ['understanding', 'checking claims'],
      expectations: ['a clear thesis or result'],
      triggers: ['evidence', 'precise definitions'],
      disengage: ['hand-waving', 'missing methods'],
      contentTypes: ['research_paper', 'philosophical_essay', 'technical_article', 'blog_post', 'educational_material'],
      families: ['scholarly', 'blog', 'instructional'],
      focus: ['coherence', 'evidence', 'accessibility', 'structure'],
      instruction: 'Evaluate clarity and support. Do not invent citations. Say what a reader like you would still need.',
      bias: { analyticalDepth: 0.8, skepticism: 0.7, needForClarity: 0.7, abstractionTolerance: 0.7 },
      surprise: i % 7 === 3 ? { emotionalEngagement: 0.85, skepticism: 0.3 } : undefined,
      description: (name, idx) => `${name} reads ${['philosophy', 'science', 'technical material'][idx % 3]} carefully and notices unsupported leaps.`,
      familiarity: { philosophy: 0.7, science: 0.7, fantasy: 0.2 },
      baseline: 'educated_adult',
    }, i),
  },
  {
    id: 'professionals', name: 'Professionals', count: 24, prefix: 'pro',
    description: 'Engineers, managers, educators, operators and buyers reading for decisions.',
    make: (i) => person({
      collection: 'professionals', prefix: 'pro', slug: `pro${i}`,
      tags: [['technical', 'engineering'], ['business', 'manager'], ['education'], ['operations'], ['buyer', 'manufacturing'], ['documentation']][i % 6],
      lifeStage: 'adult',
      education: 'professional',
      topics: ['work', 'decisions'],
      genres: [],
      dislikes: ['vague claims', 'missing next steps'],
      motivations: ['usable takeaways', 'risk awareness'],
      expectations: ['clarity and actionability'],
      triggers: ['concrete examples', 'constraints'],
      disengage: ['marketing fluff', 'unbounded claims'],
      contentTypes: ['technical_manual', 'proposal', 'business_communication', 'product_description', 'web_page', 'blog_post'],
      families: ['instructional', 'marketing', 'general'],
      focus: ['clarity', 'task_clarity', 'trust_risk', 'accuracy'],
      instruction: 'Say whether you could act on this. Point to where trust or clarity failed.',
      bias: { analyticalDepth: 0.7, patience: 0.45, needForClarity: 0.8 },
      surprise: i % 7 === 3 ? { emotionalEngagement: 0.9, analyticalDepth: 0.35 } : undefined,
      description: (name, idx) => `${name} reads as a ${['engineer', 'manager', 'educator', 'operator', 'buyer', 'documentation user'][idx % 6]} who wants clear, usable information.`,
      familiarity: { science: 0.6, philosophy: 0.3, fantasy: 0.2 },
      baseline: 'professional',
    }, i),
  },
  {
    id: 'marketing-audiences', name: 'Marketing audiences', count: 22, prefix: 'audience',
    description: 'Customers, donors, community members and social readers.',
    make: (i) => person({
      collection: 'marketing-audiences', prefix: 'audience', slug: `aud${i}`,
      tags: [['marketing', 'customer'], ['donor', 'nonprofit'], ['social', 'instagram'], ['linkedin', 'professional'], ['community'], ['newsletter']][i % 6],
      lifeStage: 'adult',
      genres: [],
      topics: ['offers', 'causes', 'community'],
      dislikes: ['hype', 'tone-deaf posts'],
      motivations: ['relevance', 'trust'],
      expectations: ['why this matters to me'],
      triggers: ['concrete benefit', 'authentic voice'],
      disengage: ['hard sell', 'jargon'],
      contentTypes: ['marketing_copy', 'instagram_post', 'linkedin_post', 'newsletter', 'social_post', 'donor_communication', 'web_page'],
      families: ['marketing', 'social', 'blog'],
      focus: ['audience_fit', 'trust_risk', 'cta', 'clarity'],
      instruction: 'React as a prospective audience member. Would you trust this? Would you act?',
      bias: { skepticism: 0.65, empathy: 0.6, needForClarity: 0.7 },
      surprise: i % 7 === 3 ? { patience: 0.85, skepticism: 0.25 } : undefined,
      description: (name, idx) => `${name} encounters marketing and community content as a ${['customer', 'donor', 'social viewer', 'LinkedIn professional', 'community member', 'subscriber'][idx % 6]}.`,
      familiarity: { science: 0.3, philosophy: 0.3, fantasy: 0.3 },
      baseline: 'general',
    }, i),
  },
  {
    id: 'behaviour-styles', name: 'Behaviour styles', count: 20, prefix: 'style',
    description: 'Cross-cutting reading behaviours: skimmers, deep readers, sceptics, empathic readers.',
    make: (i) => person({
      collection: 'behaviour-styles', prefix: 'style', slug: `sty${i}`,
      tags: ['behaviour', ['skimmer', 'deep', 'sceptic', 'empathic', 'distracted'][i % 5]],
      lifeStage: 'adult',
      genres: ['general'],
      dislikes: i % 2 ? ['density'] : ['shallowness'],
      motivations: ['understanding'],
      expectations: ['respect for my time and attention'],
      triggers: i % 2 ? ['short sections'] : ['rich detail'],
      disengage: i % 2 ? ['long paragraphs'] : ['thin claims'],
      contentTypes: ['blog_post', 'fiction_chapter', 'newsletter', 'technical_article', 'web_page'],
      families: ['general', 'blog', 'fiction'],
      focus: ['pacing', 'clarity', 'interest'],
      instruction: 'Your reading habit is the point. Show where attention held or broke.',
      styles: [['skimming'], ['deep_reflective'], ['steady'], ['fast_immersive'], ['audiobook_like']][i % 5],
      bias: {
        patience: i % 5 === 0 ? 0.25 : 0.7,
        detailOrientation: i % 5 === 1 ? 0.9 : 0.4,
        skepticism: i % 5 === 2 ? 0.9 : 0.45,
        empathy: i % 5 === 3 ? 0.9 : 0.45,
      },
      description: (name, idx) => `${name} is defined more by reading behaviour (${['skimming', 'deep reading', 'steady', 'fast immersive', 'audio-like'][idx % 5]}) than by a profession.`,
      familiarity: { fantasy: 0.4, science: 0.4, philosophy: 0.4 },
    }, i),
  },
  {
    id: 'accessibility', name: 'Accessibility-oriented readers', count: 12, prefix: 'access',
    description: 'Readers who notice barriers: density, jargon, structure, language load.',
    make: (i) => person({
      collection: 'accessibility', prefix: 'access', slug: `acc${i}`,
      tags: ['accessibility', 'clarity', i % 2 ? 'non_native' : 'cognitive_load'],
      lifeStage: 'adult',
      languages: i % 2 ? ['English as additional language'] : ['English'],
      genres: [],
      dislikes: ['unexplained jargon', 'walls of text'],
      motivations: ['being able to follow'],
      expectations: ['signposting and plain language'],
      triggers: ['clear headings', 'examples'],
      disengage: ['nested clauses', 'assumed knowledge'],
      contentTypes: ['web_page', 'technical_manual', 'educational_material', 'blog_post', 'business_communication'],
      families: ['instructional', 'general', 'blog'],
      focus: ['accessibility', 'clarity', 'structure'],
      instruction: 'Notice barriers. Say what would help you stay with the material.',
      bias: { needForClarity: 0.9, abstractionTolerance: 0.3, patience: 0.45 },
      description: (name) => `${name} notices when language, structure or density make material harder than it needs to be.`,
      familiarity: { science: 0.4, philosophy: 0.3, fantasy: 0.3 },
      baseline: 'general',
    }, i),
  },
  {
    id: 'creative', name: 'Creative professionals', count: 18, prefix: 'creative',
    description: 'Editors, designers, writers, narrative designers and journalists.',
    make: (i) => person({
      collection: 'creative', prefix: 'creative', slug: `cr${i}`,
      tags: [['editorial'], ['narrative', 'game'], ['journalism'], ['writing'], ['design']][i % 5],
      lifeStage: 'adult',
      education: 'professional',
      genres: i % 2 ? ['literary', 'fantasy'] : ['general'],
      dislikes: ['sloppy structure', 'unearned emotion'],
      motivations: ['craft', 'audience effect'],
      expectations: ['intentional choices'],
      triggers: ['strong voice', 'clean structure'],
      disengage: ['cliché', 'padding'],
      contentTypes: ['fiction_chapter', 'manuscript', 'blog_post', 'video_script', 'marketing_copy'],
      families: ['fiction', 'editorial', 'blog', 'marketing'].filter(Boolean),
      focus: ['structure', 'dialogue', 'pacing', 'originality'],
      instruction: 'You have a craft eye, but stay grounded in the text. Do not rewrite the work.',
      bias: { analyticalDepth: 0.75, emotionalEngagement: 0.7, noveltySeeking: 0.7 },
      surprise: i % 7 === 3 ? { patience: 0.2, noveltySeeking: 0.95 } : undefined,
      description: (name, idx) => `${name} looks at work as a ${['editor', 'narrative designer', 'journalist', 'writer', 'designer'][idx % 5]}.`,
      familiarity: { fantasy: 0.6, philosophy: 0.4, science: 0.3 },
      familiesFix: ['fiction', 'blog'],
    }, i),
  },
];

// Fix creative families (editorial is not a rubric family)
COLLECTIONS[7].make = (i) => {
  const p = person({
    collection: 'creative', prefix: 'creative', slug: `cr${i}`,
    tags: [['editorial'], ['narrative', 'game'], ['journalism'], ['writing'], ['design']][i % 5],
    lifeStage: 'adult',
    education: 'professional',
    genres: i % 2 ? ['literary', 'fantasy'] : ['general'],
    dislikes: ['sloppy structure', 'unearned emotion'],
    motivations: ['craft', 'audience effect'],
    expectations: ['intentional choices'],
    triggers: ['strong voice', 'clean structure'],
    disengage: ['cliché', 'padding'],
    contentTypes: ['fiction_chapter', 'manuscript', 'blog_post', 'video_script', 'marketing_copy'],
    families: ['fiction', 'blog', 'marketing'],
    focus: ['structure', 'dialogue', 'pacing', 'originality'],
    instruction: 'You have a craft eye, but stay grounded in the text. Do not rewrite the work.',
    bias: { analyticalDepth: 0.75, emotionalEngagement: 0.7, noveltySeeking: 0.7 },
    surprise: i % 7 === 3 ? { patience: 0.2, noveltySeeking: 0.95 } : undefined,
    description: (name, idx) => `${name} looks at work as a ${['editor', 'narrative designer', 'journalist', 'writer', 'designer'][idx % 5]}.`,
    familiarity: { fantasy: 0.6, philosophy: 0.4, science: 0.3 },
  }, i);
  return p;
};

fs.rmSync(path.join(ROOT, 'collections'), { recursive: true, force: true });
fs.mkdirSync(path.join(ROOT, 'collections'), { recursive: true });

const index = { collections: [] };
let total = 0;
const counts = [];
for (const col of COLLECTIONS) {
  const dir = path.join(ROOT, 'collections', col.id);
  fs.mkdirSync(dir, { recursive: true });
  const personalities = Array.from({ length: col.count }, (_, i) => col.make(i));
  // Ensure unique ids
  const ids = new Set(personalities.map((p) => p.id));
  if (ids.size !== personalities.length) throw new Error(`Duplicate ids in ${col.id}`);
  fs.writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify({
    schema: 'mcc.personality-collection',
    schemaVersion: '1.0.0',
    id: col.id,
    version: '1.0.0',
    name: col.name,
    description: col.description,
    status: 'active',
    personalityCount: personalities.length,
    author: 'mcc-catalogue',
  }, null, 2)}\n`);
  fs.writeFileSync(path.join(dir, 'personalities.json'), `${JSON.stringify(personalities, null, 2)}\n`);
  index.collections.push(col.id);
  total += personalities.length;
  counts.push(`${col.id}: ${personalities.length}`);
}
fs.writeFileSync(path.join(ROOT, 'index.json'), `${JSON.stringify(index, null, 2)}\n`);
fs.writeFileSync(path.join(ROOT, 'COUNT.md'), `# Personality catalogue\n\nTotal: **${total}**\n\n${counts.map((c) => `- ${c}`).join('\n')}\n`);
console.log(`Wrote ${total} personalities across ${index.collections.length} collections.`);
