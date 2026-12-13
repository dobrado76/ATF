import { createHash } from 'node:crypto';
import type { Paragraph } from './source.js';
import type { ReviewerHat, Rubric } from './types.js';

/**
 * Offline mock reviewer. It reads simple text features (paragraph length, unexplained names,
 * dialogue, citations, superlatives) through each hat's habits, so hats differ for stated
 * reasons. It is not a model and its runs are always labelled `mock`.
 */
export const MOCK_REVIEWER_NOTE = 'Offline mock reviewer: text heuristics read through this hat’s habits, not a model’s reading.';

const COMMON = new Set(['The', 'A', 'An', 'I', 'It', 'In', 'On', 'At', 'He', 'She', 'They', 'We', 'You', 'But', 'And', 'If', 'When', 'This', 'That', 'There', 'Then', 'So', 'For', 'Of', 'To', 'As', 'My', 'Our', 'Your', 'His', 'Her', 'Their', 'What', 'Why', 'How', 'Chapter', 'Part', 'Mr', 'Mrs', 'Ms', 'Dr', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'English']);
const SUPERLATIVE = /\b(best|most|revolutionary|guaranteed|world-class|unprecedented|game-changing|ever|always|never before|proven)\b/i;
const CITATION = /\(([A-Z][a-z]+(?: et al\.)?,? \d{4})\)|\[\d+\]|\bet al\b|\bdoi\b/;
const CTA = /\b(sign up|subscribe|learn more|link in bio|buy now|donate|register|book a|get in touch|contact us)\b/i;
const HEDGE = /\b(may|might|suggests|appears|likely|estimate|uncertain|approximately|about)\b/i;

const words = (text: string) => text.split(/\s+/).filter(Boolean);

function jitter(seed: string, spread: number): number {
  const value = Number.parseInt(createHash('sha256').update(seed).digest('hex').slice(0, 6), 16) / 0xffffff;
  return Math.round((value * 2 - 1) * spread);
}

function names(text: string, seen: Set<string>): string[] {
  const found: string[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const tokens = sentence.split(/\s+/).slice(1);
    for (const token of tokens) {
      const word = token.replace(/[^A-Za-z'-]/g, '');
      if (/^[A-Z][a-z]{2,}/.test(word) && !COMMON.has(word) && !seen.has(word)) {
        seen.add(word);
        found.push(word);
      }
    }
  }
  return found;
}

function excerpt(text: string, pattern?: RegExp): string {
  const sentences = text.split(/(?<=[.!?])\s+/);
  const sentence = (pattern ? sentences.find((item) => pattern.test(item)) : undefined) ?? sentences[0] ?? text;
  return words(sentence).slice(0, 12).join(' ');
}

type Features = {
  longest: Paragraph;
  longCount: number;
  avgWords: number;
  nameHeavy?: { paragraph: Paragraph; names: string[] };
  dialogue?: Paragraph;
  superlative?: Paragraph;
  citations: number;
  hedges: number;
  cta?: Paragraph;
  first: Paragraph;
  totalNames: number;
};

function features(paragraphs: Paragraph[]): Features {
  const seen = new Set<string>();
  let nameHeavy: Features['nameHeavy'];
  let totalNames = 0;
  for (const paragraph of paragraphs) {
    const found = names(paragraph.text, seen);
    totalNames += found.length;
    if (found.length >= 2 && (!nameHeavy || found.length > nameHeavy.names.length)) nameHeavy = { paragraph, names: found };
  }
  const longest = paragraphs.reduce((a, b) => (words(b.text).length > words(a.text).length ? b : a), paragraphs[0]!);
  return {
    longest,
    longCount: paragraphs.filter((item) => words(item.text).length > 120).length,
    avgWords: paragraphs.reduce((sum, item) => sum + words(item.text).length, 0) / Math.max(1, paragraphs.length),
    ...(nameHeavy ? { nameHeavy } : {}),
    ...(paragraphs.find((item) => /["“][^"”]{8,}["”]/.test(item.text)) ? { dialogue: paragraphs.find((item) => /["“][^"”]{8,}["”]/.test(item.text))! } : {}),
    ...(paragraphs.find((item) => SUPERLATIVE.test(item.text)) ? { superlative: paragraphs.find((item) => SUPERLATIVE.test(item.text))! } : {}),
    citations: paragraphs.filter((item) => CITATION.test(item.text)).length,
    hedges: paragraphs.filter((item) => HEDGE.test(item.text)).length,
    ...(paragraphs.find((item) => CTA.test(item.text)) ? { cta: paragraphs.find((item) => CTA.test(item.text))! } : {}),
    first: paragraphs[0]!,
    totalNames,
  };
}

export function mockHatReply(input: {
  hat: ReviewerHat;
  rubric: Rubric;
  paragraphs: Paragraph[];
  versionHash: string;
  partial: boolean;
  newcomerContext: boolean;
}): string {
  const { hat, rubric } = input;
  if (!input.paragraphs.length) return JSON.stringify({ reaction: 'There was nothing for me to read.', scores: [], observations: [] });
  const f = features(input.paragraphs);
  const impatient = hat.attention === 'skims' || hat.attention === 'distractible';
  const newcomer = hat.familiarity === 'newcomer' || input.newcomerContext;
  const sceptic = hat.facets.some((facet) => facet === 'behaviour:sceptical') || hat.kind === 'specialist';
  const emotional = hat.facets.some((facet) => facet.includes('emotion') || facet === 'motivation:character');
  const young = hat.facets.some((facet) => facet === 'age:child' || facet === 'age:teen');
  const firstWords = words(f.first.text).length;

  const scoreFor = (criterion: string): number => {
    let score = 64;
    if (impatient && /hook|opening|pacing|readability|brevity|retention|structure/.test(criterion)) score -= Math.min(28, f.longCount * 7 + (firstWords > 90 ? 10 : 0));
    if (young && /pacing|hook|readability|clarity/.test(criterion)) score -= f.avgWords > 90 ? 12 : 0;
    if (newcomer && /clarity|worldbuilding|plot_clarity|accessibility|comprehension|terminology/.test(criterion)) score -= Math.min(30, (f.nameHeavy?.names.length ?? 0) * 4 + Math.max(0, f.totalNames - 6));
    if (hat.familiarity === 'returning_fan' && /worldbuilding|consistency|connection/.test(criterion)) score += 8;
    if (sceptic && /evidence|citations|credibility|qualification|trust_risk|promo_risk|accuracy/.test(criterion)) score += f.citations * 8 + f.hedges * 3 - (f.superlative ? 14 : 0);
    if (emotional && /emotional|character|connection|dialogue/.test(criterion)) score += f.dialogue ? 10 : -6;
    if (/cta/.test(criterion)) score += f.cta ? 8 : -12;
    if (hat.emphasis.includes(criterion)) score += score >= 64 ? 4 : -4;
    return Math.max(5, Math.min(96, score + jitter(`${hat.id}:${criterion}:${input.versionHash.slice(0, 12)}`, 6)));
  };

  const observations: Array<Record<string, unknown>> = [];
  if (impatient && words(f.longest.text).length > 100) {
    observations.push({ kind: 'reaction', text: `This part went on for a long time and I started skimming.`, sentiment: 'negative', severity: 'moderate', criterion: rubric.criteria.find((item) => /pacing|readability|structure|brevity/.test(item.id))?.id, anchor: { paragraph: f.longest.index, excerpt: excerpt(f.longest.text) } });
  }
  if (newcomer && f.nameHeavy) {
    observations.push({ kind: 'reaction', text: `Too many names I did not know at once: ${f.nameHeavy.names.slice(0, 4).join(', ')}.`, sentiment: 'negative', severity: f.nameHeavy.names.length >= 4 ? 'major' : 'moderate', criterion: rubric.criteria.find((item) => /worldbuilding|clarity|accessibility|terminology/.test(item.id))?.id, anchor: { paragraph: f.nameHeavy.paragraph.index, excerpt: excerpt(f.nameHeavy.paragraph.text, new RegExp(f.nameHeavy.names[0]!)) } });
  }
  if (f.dialogue && (emotional || hat.kind === 'reader')) {
    observations.push({ kind: 'reaction', text: 'The voices here felt alive to me.', sentiment: 'positive', severity: 'minor', criterion: rubric.criteria.find((item) => /dialogue|character|connection|authenticity/.test(item.id))?.id, anchor: { paragraph: f.dialogue.index, excerpt: excerpt(f.dialogue.text, /["“]/) } });
  }
  if (sceptic && f.superlative) {
    observations.push({ kind: 'observed', text: 'This makes a strong claim without showing support for it.', sentiment: 'negative', severity: 'major', criterion: rubric.criteria.find((item) => /evidence|credibility|trust_risk|qualification/.test(item.id))?.id, anchor: { paragraph: f.superlative.index, excerpt: excerpt(f.superlative.text, SUPERLATIVE) } });
  }
  if (hat.kind === 'specialist' && f.longCount) {
    observations.push({ kind: 'suggestion', text: 'Consider breaking up or trimming the densest passage so the main line stays visible.', sentiment: 'mixed', severity: 'moderate', anchor: { paragraph: f.longest.index } });
  }
  if (!observations.some((item) => item.sentiment === 'positive')) {
    observations.push({ kind: 'reaction', text: 'The opening gave me a reason to keep going.', sentiment: firstWords <= 90 ? 'positive' : 'mixed', severity: 'minor', criterion: rubric.criteria[0]?.id, anchor: { paragraph: f.first.index, excerpt: excerpt(f.first.text) } });
  }
  const confusions = newcomer && f.nameHeavy ? [{ text: `Who or what is ${f.nameHeavy.names[0]}?`, anchor: { paragraph: f.nameHeavy.paragraph.index } }] : [];

  if (input.partial) {
    return JSON.stringify({
      notes: `Part covering ¶${input.paragraphs[0]!.index}–¶${input.paragraphs.at(-1)!.index}. ${observations.map((item) => item.text).join(' ')}`.slice(0, 900),
      observations,
      confusions,
      disengagedAt: null,
    });
  }
  const scores = rubric.criteria.map((item) => {
    const score = scoreFor(item.id);
    const anchor = score < 55 ? (newcomer && f.nameHeavy ? f.nameHeavy.paragraph : f.longest) : f.first;
    return { criterion: item.id, score, confidence: 'low', reason: score < 55 ? 'This is where it stopped working for me.' : 'This mostly worked for me.', anchor: { paragraph: anchor.index } };
  });
  const overall = Math.round(scores.reduce((sum, item) => sum + item.score, 0) / Math.max(1, scores.length));
  const reaction = hat.kind === 'specialist'
    ? `As a ${hat.name.toLowerCase()}, the main issue I would raise is at ¶${(observations.find((item) => item.sentiment === 'negative')?.anchor as { paragraph?: number } | undefined)?.paragraph ?? f.longest.index}. ${overall >= 65 ? 'Overall it is in decent shape.' : 'It needs another pass before it is ready.'}`
    : overall >= 70
      ? 'I liked this and I would keep going. A couple of bits slowed me down.'
      : overall >= 50
        ? `Parts of this worked for me, but I lost the thread around ¶${(newcomer && f.nameHeavy ? f.nameHeavy.paragraph : f.longest).index}.`
        : `Honestly, I struggled with this. Around ¶${(newcomer && f.nameHeavy ? f.nameHeavy.paragraph : f.longest).index} I wanted to stop.`;
  return JSON.stringify({
    reaction,
    wouldContinue: overall >= 68 ? 'yes' : overall >= 50 ? 'maybe' : 'no',
    wouldShare: overall >= 78 ? 'yes' : overall >= 58 ? 'maybe' : 'no',
    overall,
    scores,
    observations,
    confusions,
    disengagedAt: overall < 45 ? { paragraph: f.longest.index, reason: 'It lost me here.' } : null,
  });
}
