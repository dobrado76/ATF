import { createHash } from 'node:crypto';
import { mockHatReply } from './mock.js';
import { buildHatPrompt, parseHatReply } from './prompt.js';
import { rubricFor } from './rubrics.js';
import { paragraphsOf, readingPlan, renderParagraphs, tokensOf } from './source.js';
import type { AudienceReview, HatObservation, HatReviewOutput, HatRun, ReviewDepth, ReviewHatSnapshot } from './types.js';

export type HatCompletion = {
  text: string;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  model?: string;
  providerId?: string;
};

/** One bounded model call for one hat. Absent means the offline mock reviewer. */
export type HatCompleter = (prompt: { system: string; user: string }, meta: { hatId: string; pass: number; passes: number }) => Promise<HatCompletion>;

/** Segments a hat reads directly before it must judge from its notes. */
export const SEGMENTS_BY_DEPTH: Record<ReviewDepth, number> = { quick: 2, standard: 6, comprehensive: 24 };
export const PANEL_SIZE_BY_DEPTH: Record<ReviewDepth, number> = { quick: 3, standard: 5, comprehensive: 7 };

const CONTENT_LABEL = (type: string) => type.replaceAll('_', ' ');

export function hatInputDigest(review: AudienceReview, hat: ReviewHatSnapshot, engine: 'model' | 'mock'): string {
  return createHash('sha256').update(JSON.stringify([
    hat.id, hat.version, hat.personalityId, hat.personalityVersion, hat.mode, hat.target, review.source.versionHash, review.rubric, review.config.mode, review.config.depth,
    review.config.language, review.config.objective, review.config.intendedAudience,
    hat.mode === 'informed' ? review.config.informedContext ?? null : null, engine,
  ])).digest('hex').slice(0, 32);
}

/** Planning estimate before anything runs. Actual cost comes from reported usage. */
export function estimateReview(input: { text: string; review: Pick<AudienceReview, 'config'>; hats: number; usdPer1kTokens: number }) {
  const plan = readingPlan(input.text, input.review.config.mode, SEGMENTS_BY_DEPTH[input.review.config.depth]);
  const read = plan.passes.flat().reduce((sum, segment) => sum + tokensOf(segment.paragraphs.map((item) => item.text).join('\n\n')), 0);
  const overhead = 1400 * plan.passes.length + 900 * plan.passes.length;
  const tokensPerHat = read + overhead;
  const costPerHat = (tokensPerHat / 1000) * input.usdPer1kTokens;
  return {
    passesPerHat: plan.passes.length,
    hierarchical: plan.hierarchical,
    skippedSegments: plan.skipped,
    tokensPerHat,
    estimatedCostPerHat: Math.round(costPerHat * 10000) / 10000,
    estimatedTotalUsd: Math.round(costPerHat * input.hats * 10000) / 10000,
  };
}

/**
 * Run one hat. It sees the reviewed text and, when informed, the stated background; it never
 * sees another hat's run. The result says honestly what was read, what came from notes, which
 * anchors failed verification and whether the review is complete, partial or failed.
 */
export async function runHat(input: {
  review: AudienceReview;
  run: HatRun;
  text: string;
  complete?: HatCompleter;
  isCanceled?: () => boolean;
  budgetUsd: number;
  now: () => string;
}): Promise<HatRun> {
  const { review } = input;
  const hat = review.hats.find((item) => item.id === input.run.hatId);
  const started = input.now();
  const startedMs = Date.parse(started);
  if (!hat) return { ...input.run, state: 'failed', error: 'The hat is not part of this review.', finishedAt: started };
  const rubric = rubricFor(review.source.contentType);
  const engine = input.complete ? 'model' : 'mock';
  const body = input.text.trim() ? input.text : review.source.mediaDescription ?? '';
  const paragraphs = paragraphsOf(body);
  const plan = readingPlan(body, review.config.mode, SEGMENTS_BY_DEPTH[review.config.depth]);
  const otherHatNames = review.hats.filter((item) => item.id !== hat.id).map((item) => item.name);
  const issues: string[] = [];
  const notes: string[] = [];
  const directlyRead: number[] = [];
  const shownAll = new Set<number>();
  const carried: HatObservation[] = [];
  const confusions: HatReviewOutput['confusions'] = [];
  let output: HatReviewOutput | undefined;
  let costUsd = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  let modelCalls = 0;
  let valid = 0;
  let dropped = 0;
  let model: string | undefined;
  let providerId: string | undefined;
  let stopped: string | undefined;

  for (let index = 0; index < plan.passes.length; index += 1) {
    if (input.isCanceled?.()) {
      stopped = 'canceled';
      break;
    }
    if (engine === 'model' && (input.budgetUsd <= 0 || (costUsd >= input.budgetUsd && index > 0))) {
      stopped = input.budgetUsd <= 0
        ? 'Stopped before reading: this reviewer’s share of the budget ($0.000) does not allow a model call.'
        : `Stopped after ${index} of ${plan.passes.length} part(s): this reviewer’s share of the budget ($${input.budgetUsd.toFixed(3)}) was used.`;
      break;
    }
    const segments = plan.passes[index]!;
    const final = index === plan.passes.length - 1;
    const partial = plan.hierarchical && !final;
    for (const segment of segments) {
      directlyRead.push(segment.index);
      for (const paragraph of segment.paragraphs) shownAll.add(paragraph.index);
    }
    const passShown = new Set(segments.flatMap((segment) => segment.paragraphs.map((item) => item.index)));
    const prompt = buildHatPrompt({
      hat,
      mode: hat.mode,
      rubric,
      title: review.source.title,
      contentLabel: CONTENT_LABEL(review.source.contentType),
      intendedAudience: review.config.intendedAudience,
      objective: review.config.objective,
      language: review.config.language,
      body: renderParagraphs(segments),
      ...(review.source.mediaDescription ? { mediaDescription: review.source.mediaDescription } : {}),
      ...(hat.mode === 'informed' && review.config.informedContext ? { context: review.config.informedContext } : {}),
      ...(plan.hierarchical ? { pass: { index: index + 1, total: plan.passes.length, notes: [...notes], final } } : {}),
    });
    let parsed: ReturnType<typeof parseHatReply> | undefined;
    for (let attempt = 0; attempt < 2 && !parsed?.output; attempt += 1) {
      let text: string;
      if (input.complete) {
        try {
          const reply = await input.complete(prompt, { hatId: hat.id, pass: index + 1, passes: plan.passes.length });
          text = reply.text;
          costUsd += reply.costUsd;
          promptTokens += reply.promptTokens;
          completionTokens += reply.completionTokens;
          modelCalls += 1;
          model = reply.model ?? model;
          providerId = reply.providerId ?? providerId;
        } catch (error) {
          issues.push(`Model call failed: ${error instanceof Error ? error.message : String(error)}`);
          break;
        }
      } else {
        text = mockHatReply({
          hat,
          rubric,
          paragraphs: segments.flatMap((segment) => segment.paragraphs),
          versionHash: review.source.versionHash,
          partial,
          newcomerContext: hat.mode === 'cold' && hat.familiarity === 'some',
        });
      }
      parsed = parseHatReply({ text, rubric, paragraphs, shown: final ? shownAll : passShown, partial, otherHatNames });
      if (!parsed.output && attempt === 0) issues.push('First reply could not be read; asked once more.');
    }
    if (!parsed?.output) {
      issues.push(...(parsed?.issues ?? []));
      stopped = stopped ?? `No usable reply for part ${index + 1}.`;
      break;
    }
    valid += parsed.validAnchors;
    dropped += parsed.droppedAnchors;
    issues.push(...parsed.issues);
    if (partial) {
      if (parsed.notes) notes.push(parsed.notes);
      carried.push(...parsed.output.observations);
      confusions.push(...parsed.output.confusions);
      if (parsed.output.disengagedAt && !output) output = { ...parsed.output };
    } else {
      const disengagedAt = output?.disengagedAt ?? parsed.output.disengagedAt;
      const seen = new Set(parsed.output.observations.map((item) => item.text));
      output = {
        ...parsed.output,
        observations: [...parsed.output.observations, ...carried.filter((item) => !seen.has(item.text))],
        confusions: [...parsed.output.confusions, ...confusions],
        ...(disengagedAt ? { disengagedAt } : {}),
      };
    }
  }

  if (plan.skipped.length) issues.push(`Segment(s) ${plan.skipped.join(', ')} were not read at this depth.`);
  if (stopped && stopped !== 'canceled') issues.push(stopped);
  const finished = input.now();
  const hasScores = Boolean(output?.scores.length);
  const leaked = issues.some((item) => item.startsWith('Mentions another reviewer'));
  const state: HatRun['state'] = stopped === 'canceled'
    ? 'canceled'
    : !hasScores
      ? 'failed'
      : leaked || stopped || plan.skipped.length || issues.some((item) => item.startsWith('No score for') || item.startsWith('No first-person'))
        ? 'partial'
        : 'completed';
  return {
    ...input.run,
    state,
    engine,
    readingMode: hat.mode,
    ...(model ? { model } : {}),
    ...(providerId ? { providerId } : {}),
    startedAt: started,
    finishedAt: finished,
    durationMs: Math.max(0, Date.parse(finished) - startedMs),
    promptTokens,
    completionTokens,
    costUsd: Math.round(costUsd * 1_000_000) / 1_000_000,
    modelCalls,
    inputDigest: hatInputDigest(review, hat, engine),
    coverage: { segmentsTotal: review.source.segments.length || 1, directlyRead, fromNotes: plan.hierarchical && notes.length > 0 },
    ...(hasScores && output ? { output } : {}),
    ...(notes.length ? { notes } : {}),
    integrity: { issues, validAnchors: valid, droppedAnchors: dropped },
    ...(state === 'failed' ? { error: issues.at(-1) ?? 'No usable review.' } : {}),
  };
}
