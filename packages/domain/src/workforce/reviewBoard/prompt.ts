import { compilePersonalityPrompt } from '../../personalities/compile.js';
import type { ResolvedPersonality } from '../../personalities/types.js';
import { SCORE_ANCHORS } from './rubrics.js';
import { verifyAnchor, type Paragraph } from './source.js';
import type {
  Confidence,
  HatObservation,
  HatReviewOutput,
  HatScore,
  InformedContext,
  ObservationKind,
  ReadingMode,
  ReviewHatSnapshot,
  ReviewerHat,
  Rubric,
  Sentiment,
  Severity,
  SourceAnchor,
} from './types.js';

export const BOARD_INSTRUCTION = 'Do not try to make the author happy. Try to give the author the most useful approximation of how this reader might actually experience the work.';

export type HatPromptInput = {
  hat: ReviewerHat | ReviewHatSnapshot;
  mode: ReadingMode;
  rubric: Rubric;
  title: string;
  contentLabel: string;
  intendedAudience: string;
  objective: string;
  language: string;
  body: string;
  mediaDescription?: string;
  context?: InformedContext;
  pass?: { index: number; total: number; notes: string[]; final: boolean };
};

function hatBlock(hat: ReviewerHat): string {
  const lines = [
    `Reader: ${hat.name}.`,
    `Perspective: ${hat.perspective}`,
    hat.lifeStage ? `Life stage: ${hat.lifeStage}.` : '',
    hat.expertise ? `Background: ${hat.expertise}.` : '',
    hat.genrePreferences.length ? `Enjoys: ${hat.genrePreferences.join(', ')}.` : '',
    hat.motivations.length ? `Reads for: ${hat.motivations.join(', ')}.` : '',
    hat.expectations.length ? `Expects: ${hat.expectations.join(', ')}.` : '',
    hat.objections.length ? `Put off by: ${hat.objections.join(', ')}.` : '',
    `Familiarity with this material: ${hat.familiarity.replace('_', ' ')}. Reading habit: ${hat.attention}.`,
    hat.kind === 'specialist'
      ? 'You are a specialist. Give a professional critique, and say what you would change and why.'
      : 'You are a reader, not an editor. React in your own voice. You may say something was boring or confusing without naming the craft reason.',
  ];
  return lines.filter(Boolean).join('\n');
}

/**
 * The full prompt for one hat. It contains this hat, the text it is shown and its own notes,
 * and nothing from any other hat.
 */
export function buildHatPrompt(input: HatPromptInput): { system: string; user: string } {
  const criteria = input.rubric.criteria.map((item) => `- ${item.id}: ${item.label}. ${item.question}`).join('\n');
  const anchors = SCORE_ANCHORS.map((item) => `${item.min}–${item.max}: ${item.meaning}`).join('\n');
  const contextBlock = input.mode === 'informed' && input.context
    ? [
      'Background you already have as this reader:',
      input.context.summary,
      input.context.boundary ? `Your knowledge stops at: ${input.context.boundary}. Do not use or guess at anything beyond it.` : '',
    ].filter(Boolean).join('\n')
    : 'Cold reading: you know nothing about this work, its author or its world beyond what the text itself tells you.';
  const pass = input.pass;
  const passBlock = pass
    ? pass.final
      ? `You have finished reading in ${pass.total} parts. Your own notes from each part follow. Give your overall reaction from them. You are judging from your notes, not rereading every page.\n\nYour notes:\n${pass.notes.map((note, i) => `Part ${i + 1}: ${note}`).join('\n')}`
      : `This is part ${pass.index} of ${pass.total}. Read it in order.${pass.notes.length ? `\n\nYour own notes from earlier parts:\n${pass.notes.map((note, i) => `Part ${i + 1}: ${note}`).join('\n')}` : ''}`
    : '';
  const snapshot = 'personalitySnapshot' in input.hat ? input.hat.personalitySnapshot : undefined;
  const who = snapshot
    ? compilePersonalityPrompt(snapshot as unknown as ResolvedPersonality, { hatPerspective: input.hat.perspective, hatKind: input.hat.kind })
    : hatBlock(input.hat);
  const system = [
    'You are simulating one reader for a Virtual Audience Review Board. This is a simulation, not a real person.',
    BOARD_INSTRUCTION,
    who,
    'Rules:',
    '- Separate what is in the text (observed) from your interpretation, your reaction and any suggestion.',
    '- Every material point cites a paragraph number [¶n] you were shown. A quote is at most 20 words copied exactly from that paragraph. Never invent quotes or refer to passages you were not shown.',
    '- Score each criterion 0–100 using these anchors. A score is a structured judgement for this reader, not a probability or a prediction about real readers.',
    anchors,
    `- Write in ${input.language}.`,
    'Criteria:',
    criteria,
    'Reply with JSON only:',
    pass && !pass.final
      ? '{"notes":"what you noticed, felt and wondered in this part, 60–150 words","observations":[{"kind":"observed|interpretation|reaction|suggestion","text":"...","sentiment":"positive|negative|mixed","severity":"minor|moderate|major","criterion":"<id>","anchor":{"paragraph":n,"excerpt":"exact words"}}],"confusions":[{"text":"...","anchor":{"paragraph":n}}],"disengagedAt":{"paragraph":n,"reason":"..."}|null}'
      : '{"reaction":"2–5 sentences, first person, in this reader\'s voice","wouldContinue":"yes|maybe|no","wouldShare":"yes|maybe|no","overall":0-100,"scores":[{"criterion":"<id>","score":0-100,"confidence":"low|medium|high","reason":"...","anchor":{"paragraph":n,"excerpt":"exact words"}}],"observations":[...as above...],"confusions":[...],"disengagedAt":{"paragraph":n,"reason":"..."}|null}',
  ].join('\n');
  const user = [
    `Content: ${input.contentLabel} — “${input.title}”.`,
    input.intendedAudience ? `The author says it is for: ${input.intendedAudience}.` : '',
    input.objective ? `The author wants to know: ${input.objective}.` : '',
    contextBlock,
    input.mediaDescription ? `Visual content, as described: ${input.mediaDescription}` : '',
    passBlock,
    pass?.final ? '' : `Text:\n${input.body}`,
  ].filter(Boolean).join('\n\n');
  return { system, user };
}

function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1] ?? text;
  const start = fenced.indexOf('{');
  const end = fenced.lastIndexOf('}');
  if (start < 0 || end <= start) return undefined;
  try {
    return JSON.parse(fenced.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);
const str = (value: unknown, max = 800) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const anchorOf = (value: unknown): SourceAnchor | undefined => {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  const paragraph = Number(raw.paragraph);
  if (!Number.isInteger(paragraph) || paragraph < 1) return undefined;
  const excerpt = str(raw.excerpt, 240);
  return excerpt ? { paragraph, excerpt } : { paragraph };
};

export type ParsedHatOutput = {
  output?: HatReviewOutput;
  notes?: string;
  issues: string[];
  validAnchors: number;
  droppedAnchors: number;
};

/**
 * Parse and check one hat's reply. Valid JSON is not success: unknown criteria are dropped,
 * unverified anchors are removed from findings, missing criteria and quoted passages that
 * do not exist are reported as integrity issues.
 */
export function parseHatReply(input: {
  text: string;
  rubric: Rubric;
  paragraphs: Paragraph[];
  shown: Set<number>;
  partial: boolean;
  otherHatNames: string[];
}): ParsedHatOutput {
  const issues: string[] = [];
  const raw = extractJson(input.text);
  if (!raw || typeof raw !== 'object') return { issues: ['The reply was not JSON.'], validAnchors: 0, droppedAnchors: 0 };
  const data = raw as Record<string, unknown>;
  let valid = 0;
  let dropped = 0;
  const check = (anchor: SourceAnchor | undefined): SourceAnchor | undefined => {
    if (!anchor) return undefined;
    if (verifyAnchor(anchor, input.paragraphs, input.shown)) {
      valid += 1;
      return anchor;
    }
    dropped += 1;
    return undefined;
  };
  const known = new Set(input.rubric.criteria.map((item) => item.id));
  const observations: HatObservation[] = (Array.isArray(data.observations) ? data.observations : []).slice(0, 30).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    const text = str(row.text, 600);
    if (!text) return [];
    const claimed = anchorOf(row.anchor);
    const anchor = check(claimed);
    const criterion = typeof row.criterion === 'string' && known.has(row.criterion) ? row.criterion : undefined;
    return [{
      kind: pick<ObservationKind>(row.kind, ['observed', 'interpretation', 'reaction', 'suggestion'], 'reaction'),
      text,
      sentiment: pick<Sentiment>(row.sentiment, ['positive', 'negative', 'mixed'], 'mixed'),
      severity: pick<Severity>(row.severity, ['minor', 'moderate', 'major'], 'minor'),
      ...(criterion ? { criterion } : {}),
      ...(anchor ? { anchor } : {}),
      ...(claimed ? { anchorVerified: Boolean(anchor) } : {}),
    }];
  });
  const confusions = (Array.isArray(data.confusions) ? data.confusions : []).slice(0, 15).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    const text = str(row.text, 400);
    const anchor = check(anchorOf(row.anchor));
    return text ? [{ text, ...(anchor ? { anchor } : {}) }] : [];
  });
  const disengagedRaw = data.disengagedAt && typeof data.disengagedAt === 'object' ? data.disengagedAt as Record<string, unknown> : undefined;
  const disengagedParagraph = disengagedRaw ? Number(disengagedRaw.paragraph) : NaN;
  const disengagedAt = disengagedRaw && input.shown.has(disengagedParagraph) ? { paragraph: disengagedParagraph, reason: str(disengagedRaw.reason, 300) } : undefined;

  const everything = JSON.stringify(data).toLowerCase();
  for (const name of input.otherHatNames) {
    if (name.length > 6 && everything.includes(name.toLowerCase())) issues.push(`Mentions another reviewer (“${name}”). Reviews must be independent.`);
  }

  if (input.partial) {
    const notes = str(data.notes, 1500);
    if (!notes) issues.push('No notes were returned for this part.');
    if (dropped) issues.push(`${dropped} quoted passage(s) were not found in the text and were dropped.`);
    return {
      notes,
      output: { reaction: '', wouldContinue: 'maybe', wouldShare: 'maybe', scores: [], observations, confusions, ...(disengagedAt ? { disengagedAt } : {}) },
      issues,
      validAnchors: valid,
      droppedAnchors: dropped,
    };
  }

  const scores: HatScore[] = (Array.isArray(data.scores) ? data.scores : []).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    if (typeof row.criterion !== 'string' || !known.has(row.criterion)) return [];
    const score = Number(row.score);
    if (!Number.isFinite(score)) return [];
    const anchor = check(anchorOf(row.anchor));
    return [{
      criterion: row.criterion,
      score: Math.round(Math.max(0, Math.min(100, score))),
      confidence: pick<Confidence>(row.confidence, ['low', 'medium', 'high'], 'medium'),
      reason: str(row.reason, 500),
      ...(anchor ? { anchor } : {}),
    }];
  });
  const seen = new Set<string>();
  const unique = scores.filter((item) => (seen.has(item.criterion) ? false : (seen.add(item.criterion), true)));
  const missing = input.rubric.criteria.filter((item) => !seen.has(item.id)).map((item) => item.id);
  if (missing.length) issues.push(`No score for: ${missing.join(', ')}.`);
  const reaction = str(data.reaction, 1200);
  if (!reaction) issues.push('No first-person reaction was given.');
  if (dropped) issues.push(`${dropped} quoted passage(s) were not found in the text and were dropped.`);
  const overall = Number(data.overall);
  return {
    output: {
      reaction,
      wouldContinue: pick(data.wouldContinue, ['yes', 'maybe', 'no'] as const, 'maybe'),
      wouldShare: pick(data.wouldShare, ['yes', 'maybe', 'no'] as const, 'maybe'),
      scores: unique,
      observations,
      confusions,
      ...(disengagedAt ? { disengagedAt } : {}),
      ...(Number.isFinite(overall) ? { overall: Math.round(Math.max(0, Math.min(100, overall))) } : {}),
    },
    issues,
    validAnchors: valid,
    droppedAnchors: dropped,
  };
}
