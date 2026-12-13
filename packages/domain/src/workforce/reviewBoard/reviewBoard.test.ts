import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { advanceWork } from '../workEngine/lifecycle.js';
import type { WorkSpecification } from '../workEngine/types.js';
import {
  HAT_CATALOGUE,
  PRESET_CATALOGUE,
  SIMULATION_DISCLAIMER,
  aggregateCriteria,
  buildReviewWorkSpec,
  calibrate,
  classifyReviewMode,
  compareReviews,
  consolidateReview,
  duplicateHat,
  effectiveReadingMode,
  emptyReviewBoardStore,
  hatFromDescription,
  parseHatReply,
  paragraphsOf,
  planReview,
  readReviewBoardStore,
  readingPlan,
  renderReviewMarkdown,
  resolveHats,
  rubricFor,
  runHat,
  runReviewServiceStep,
  saveSourceSnapshot,
  selectPanel,
  upsertReview,
  validateHat,
  writeReviewBoardStore,
  type AudienceReview,
  type HatCompleter,
  type HatRun,
  type ReviewBoardStore,
} from './index.js';

const NOW = '2026-11-14T10:00:00.000Z';
let counter = 0;
const newId = (prefix: string) => `${prefix}-${String(++counter).padStart(4, '0')}`;
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
function tempLibrary(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcc-review-board-'));
  roots.push(root);
  return root;
}

const YA_CHAPTER = [
  'Chapter One',
  'Mira climbed the bell tower before dawn because the bells had started ringing on their own.',
  '"Nobody rings them anymore," her brother said, pulling his scarf tight. "Not since the flood."',
  'At the top she found Archivist Thale, the Veymarch Concordat seal, the Ninth Lantern of Oru and a letter addressed to Corvane Ashby, none of which she had any reason to recognise.',
  'The rope was still moving. Somewhere below, a door slammed, and Mira realised she was not alone in the tower.',
].join('\n\n');

const store = (): ReviewBoardStore => emptyReviewBoardStore(NOW);

describe('hat registry', () => {
  it('ships a large, valid, varied catalogue', () => {
    expect(HAT_CATALOGUE.length).toBeGreaterThanOrEqual(70);
    expect(new Set(HAT_CATALOGUE.map((hat) => hat.id)).size).toBe(HAT_CATALOGUE.length);
    const categories = new Set(HAT_CATALOGUE.map((hat) => hat.category));
    for (const category of ['young_readers', 'fiction', 'scholarly', 'behaviour', 'marketing', 'editorial']) expect(categories.has(category as never)).toBe(true);
    for (const hat of HAT_CATALOGUE) expect(validateHat(hat), hat.id).toEqual([]);
  });

  it('provides at least 5 panel presets for every UI content category', () => {
    const hatIds = new Set(HAT_CATALOGUE.map((hat) => hat.id));
    for (const preset of PRESET_CATALOGUE) {
      for (const hid of preset.hatIds) expect(hatIds.has(hid), `${preset.id}:${hid}`).toBe(true);
    }
    for (const family of ['fiction', 'scholarly', 'blog', 'marketing', 'social', 'instructional', 'video'] as const) {
      const count = PRESET_CATALOGUE.filter((preset) => preset.families.includes(family)).length;
      expect(count, `preset coverage for ${family}`).toBeGreaterThanOrEqual(5);
    }
  });

  it('describes young readers by reading habits, not assumed incompetence', () => {
    const young = HAT_CATALOGUE.filter((hat) => hat.category === 'young_readers');
    for (const hat of young) {
      expect(`${hat.description} ${hat.perspective}`).not.toMatch(/\b(can'?t understand|too young to|stupid|incapable|dumb)\b/i);
    }
  });

  it('presets point at real hats and their target readers are on the panel', () => {
    const ids = new Set(HAT_CATALOGUE.map((hat) => hat.id));
    expect(PRESET_CATALOGUE.length).toBeGreaterThanOrEqual(11);
    for (const preset of PRESET_CATALOGUE) {
      for (const hatId of preset.hatIds) expect(ids.has(hatId), `${preset.id} → ${hatId}`).toBe(true);
      for (const hatId of preset.targetHatIds) expect(preset.hatIds).toContain(hatId);
    }
  });

  it('library edits override catalogue hats and disabled hats drop out', () => {
    const base = HAT_CATALOGUE[0]!;
    const s = { ...store(), hats: [{ ...base, status: 'disabled' as const }] };
    expect(resolveHats(s).some((hat) => hat.id === base.id)).toBe(false);
    expect(resolveHats(s, { includeInactive: true }).some((hat) => hat.id === base.id)).toBe(true);
  });

  it('creates a custom hat from a description and keeps the words verbatim', () => {
    const description = 'A retired engineer in her 60s who loves hard science fiction and hates hand-waving physics.';
    const hat = hatFromDescription({ description, owner: 'human:me', now: NOW });
    expect(hat.sourceDescription).toBe(description);
    expect(hat.scope).toBe('temporary');
    expect(hat.id).toMatch(/^custom-/);
    expect(validateHat(hat)).toEqual([]);
    const copy = duplicateHat(hat, { owner: 'human:me', now: NOW });
    expect(copy.id).not.toBe(hat.id);
  });

  it('newcomers always read cold, even when context is offered', () => {
    const newcomer = HAT_CATALOGUE.find((hat) => hat.familiarity === 'newcomer')!;
    const fan = HAT_CATALOGUE.find((hat) => hat.readingMode === 'informed')!;
    expect(effectiveReadingMode(newcomer, 'informed', true)).toBe('cold');
    expect(effectiveReadingMode(fan, undefined, true)).toBe('informed');
    expect(effectiveReadingMode(fan, undefined, false)).toBe('cold');
  });
});

describe('personality seats', () => {
  it('composes a JSON personality with a role hat and snapshots it for history', () => {
    const planned = planReview({
      store: store(),
      submission: {
        title: 'Bells',
        text: YA_CHAPTER,
        contentType: 'fiction_chapter',
        intendedAudience: 'Young adult fantasy readers',
        preferPersonalities: true,
        personalityIds: ['reader.mira.001'],
        roleHatId: 'role.casual-reader',
        hats: 1,
      },
      requestedBy: { kind: 'human', id: 'me' },
      newId,
      now: NOW,
    });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    const seat = planned.review.hats[0]!;
    expect(seat.personalityId).toBe('reader.mira.001');
    expect(seat.personalitySnapshot?.id).toBe('reader.mira.001');
    expect(seat.id).toContain('role.casual-reader');
    expect(seat.name).toBeTruthy();
  });

  it('seeded personality panels are reproducible', () => {
    const a = planReview({ store: store(), submission: { title: 'Bells', text: YA_CHAPTER, contentType: 'fiction_chapter', intendedAudience: 'YA fantasy', preferPersonalities: true, hats: 4, selectionSeed: 'demo-seed' }, requestedBy: { kind: 'human', id: 'me' }, newId, now: NOW });
    const b = planReview({ store: store(), submission: { title: 'Bells', text: YA_CHAPTER, contentType: 'fiction_chapter', intendedAudience: 'YA fantasy', preferPersonalities: true, hats: 4, selectionSeed: 'demo-seed' }, requestedBy: { kind: 'human', id: 'me' }, newId, now: NOW });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.review.hats.map((hat) => hat.personalityId)).toEqual(b.review.hats.map((hat) => hat.personalityId));
  });
});

describe('panel selection', () => {
  const input = { hats: HAT_CATALOGUE, contentType: 'fiction_chapter' as const, intendedAudience: 'Young adult fantasy readers aged 13 to 17', objective: 'Is the opening engaging?', count: 5 };

  it('is deterministic and balances target readers with an outside view', () => {
    const a = selectPanel(input);
    const b = selectPanel(input);
    expect(a.hats.map((item) => item.hat.id)).toEqual(b.hats.map((item) => item.hat.id));
    expect(a.hats).toHaveLength(5);
    expect(a.hats.some((item) => item.target)).toBe(true);
    expect(a.hats.some((item) => !item.target)).toBe(true);
    expect(new Set(a.hats.map((item) => item.hat.id)).size).toBe(5);
  });

  it('honours required and excluded hats', () => {
    const required = 'copy-editor';
    const first = selectPanel(input).hats[0]!.hat.id;
    const result = selectPanel({ ...input, required: [required], excluded: [first] });
    expect(result.hats.map((item) => item.hat.id)).toContain(required);
    expect(result.hats.map((item) => item.hat.id)).not.toContain(first);
  });
});

describe('submission and versions', () => {
  it('records the exact version and rejects empty content', () => {
    const planned = planReview({ store: store(), submission: { title: 'Bells', text: YA_CHAPTER, contentType: 'fiction_chapter', intendedAudience: 'YA fantasy readers' }, requestedBy: { kind: 'human', id: 'me' }, newId, now: NOW });
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.review.source.versionHash).toMatch(/^[a-f0-9]{64}$/);
    expect(planned.review.simulated).toBe(true);
    expect(planned.review.runs.every((run) => run.state === 'pending')).toBe(true);
    const empty = planReview({ store: store(), submission: { title: 'x', text: '  ', contentType: 'blog_post' }, requestedBy: { kind: 'human', id: 'me' }, newId, now: NOW });
    expect(empty).toMatchObject({ ok: false, code: 'empty_content' });
  });

  it('rejects unknown hats and enforces the revision limit', () => {
    const unknown = planReview({ store: store(), submission: { title: 'x', text: 'Hello there.', contentType: 'blog_post', hatIds: ['no-such-hat'] }, requestedBy: { kind: 'human', id: 'me' }, newId, now: NOW });
    expect(unknown).toMatchObject({ ok: false, code: 'unknown_hat' });
    const first = planReview({ store: store(), submission: { title: 'x', text: 'Hello there.', contentType: 'blog_post', hats: 3 }, requestedBy: { kind: 'human', id: 'me' }, newId, now: NOW });
    if (!first.ok) throw new Error(first.message);
    const s = upsertReview({ ...store(), settings: { ...store().settings, maxRevisionRounds: 0 } }, first.review, NOW);
    const again = planReview({ store: s, submission: { title: 'x', text: 'Hello again.', contentType: 'blog_post', baselineReviewId: first.review.id }, requestedBy: { kind: 'human', id: 'me' }, newId, now: NOW });
    expect(again).toMatchObject({ ok: false, code: 'revision_limit' });
  });
});

function planned(text = YA_CHAPTER, extra: Partial<Parameters<typeof planReview>[0]['submission']> = {}): { review: AudienceReview; text: string } {
  const result = planReview({
    store: store(),
    submission: { title: 'The Bell Tower', text, contentType: 'fiction_chapter', intendedAudience: 'Young adult fantasy readers', objective: 'Would a first-time reader keep going?', hats: 4, ...extra },
    requestedBy: { kind: 'human', id: 'me' },
    newId,
    now: NOW,
  });
  if (!result.ok) throw new Error(result.message);
  return { review: result.review, text: result.text };
}

describe('reader simulation', () => {
  it('gives each hat only its own prompt, with no other reviewer in it', async () => {
    const { review, text } = planned();
    const prompts = new Map<string, string[]>();
    const complete: HatCompleter = async (prompt, meta) => {
      prompts.set(meta.hatId, [...(prompts.get(meta.hatId) ?? []), `${prompt.system}\n${prompt.user}`]);
      return { text: '{"reaction":"ok","scores":[]}', promptTokens: 10, completionTokens: 5, costUsd: 0.001, model: 'test' };
    };
    for (const run of review.runs) await runHat({ review, run, text, complete, budgetUsd: 1, now: () => NOW });
    for (const hat of review.hats) {
      const own = prompts.get(hat.id) ?? [];
      expect(own.length).toBeGreaterThan(0);
      for (const prompt of own) {
        expect(prompt).toContain(`Reader: ${hat.name}.`);
        for (const other of review.hats.filter((item) => item.id !== hat.id)) expect(prompt).not.toContain(`Reader: ${other.name}.`);
      }
    }
  });

  it('valid JSON is not success: missing criteria and invented quotes are recorded', async () => {
    const { review, text } = planned();
    const reply = JSON.stringify({
      reaction: 'I liked the bells.',
      scores: [{ criterion: 'hook', score: 80, reason: 'Good start', anchor: { paragraph: 2 } }],
      observations: [{ kind: 'reaction', text: 'Great line', sentiment: 'positive', severity: 'minor', anchor: { paragraph: 2, excerpt: 'the dragon spoke in riddles' } }],
    });
    const run = await runHat({ review, run: review.runs[0]!, text, complete: async () => ({ text: reply, promptTokens: 1, completionTokens: 1, costUsd: 0 }), budgetUsd: 1, now: () => NOW });
    expect(run.state).toBe('partial');
    expect(run.integrity.droppedAnchors).toBe(1);
    expect(run.integrity.issues.join(' ')).toMatch(/No score for/);
    expect(run.output?.observations[0]?.anchor).toBeUndefined();
  });

  it('records a failed run honestly when the reply is unusable', async () => {
    const { review, text } = planned();
    const run = await runHat({ review, run: review.runs[0]!, text, complete: async () => ({ text: 'Sure! Here is my review.', promptTokens: 1, completionTokens: 1, costUsd: 0 }), budgetUsd: 1, now: () => NOW });
    expect(run.state).toBe('failed');
    expect(run.output).toBeUndefined();
    expect(run.modelCalls).toBe(2);
  });

  it('flags a reply that mentions another reviewer', () => {
    const rubric = rubricFor('fiction_chapter');
    const paragraphs = paragraphsOf(YA_CHAPTER);
    const parsed = parseHatReply({ text: JSON.stringify({ reaction: 'I agree with the Curious Teen Reader.', scores: rubric.criteria.map((c) => ({ criterion: c.id, score: 60 })) }), rubric, paragraphs, shown: new Set(paragraphs.map((p) => p.index)), partial: false, otherHatNames: ['Curious Teen Reader'] });
    expect(parsed.issues.join(' ')).toMatch(/another reviewer/);
  });

  it('the mock reviewer differs by hat for stated reasons and is labelled', async () => {
    const { review, text } = planned(YA_CHAPTER, { hatIds: ['reluctant-reader-13', 'copy-editor'] });
    const runs = await Promise.all(review.runs.map((run) => runHat({ review, run, text, budgetUsd: 1, now: () => NOW })));
    for (const run of runs) {
      expect(run.engine).toBe('mock');
      expect(run.costUsd).toBe(0);
      expect(run.integrity.droppedAnchors).toBe(0);
    }
    const [teen, editor] = runs;
    expect(teen!.output!.scores).not.toEqual(editor!.output!.scores);
  });
});

describe('long-form coverage', () => {
  const manuscript = Array.from({ length: 30 }, (_, i) => `Chapter ${i + 1}\n\n${'The wind moved through the reeds and nobody spoke for a while. '.repeat(160)}`).join('\n\n');

  it('reads in parts, judges from notes and lists what was not read', async () => {
    const plan = readingPlan(manuscript, 'full_manuscript', 2);
    expect(plan.hierarchical).toBe(true);
    expect(plan.skipped.length).toBeGreaterThan(0);
    const { review, text } = planned(manuscript, { contentType: 'manuscript', mode: 'full_manuscript', depth: 'quick', hats: 1 });
    const run = await runHat({ review, run: review.runs[0]!, text, budgetUsd: 1, now: () => NOW });
    expect(run.coverage.fromNotes).toBe(true);
    expect(run.coverage.directlyRead.length).toBeLessThan(run.coverage.segmentsTotal);
    expect(run.state).toBe('partial');
    expect(run.integrity.issues.join(' ')).toMatch(/were not read/);
  });
});

function syntheticRun(hatId: string, scores: Record<string, number>, extra: Partial<HatRun> = {}): HatRun {
  return {
    id: `run-${hatId}`,
    hatId,
    state: 'completed',
    readingMode: 'cold',
    engine: 'mock',
    promptTokens: 0,
    completionTokens: 0,
    costUsd: 0,
    modelCalls: 0,
    coverage: { segmentsTotal: 1, directlyRead: [1], fromNotes: false },
    integrity: { issues: [], validAnchors: 1, droppedAnchors: 0 },
    output: {
      reaction: 'reaction',
      wouldContinue: (Object.values(scores)[0] ?? 0) >= 60 ? 'yes' : 'no',
      wouldShare: 'maybe',
      scores: Object.entries(scores).map(([criterion, score]) => ({ criterion, score, confidence: 'medium', reason: '' })),
      observations: [],
      confusions: [],
    },
    ...extra,
  };
}

describe('consolidation', () => {
  it('keeps polarisation and minority views instead of averaging them away', () => {
    const { review } = planned(YA_CHAPTER, { hatIds: ['reluctant-reader-13', 'copy-editor', 'epic-fantasy-enthusiast', 'impatient-skimmer'] });
    const [a, b, c, d] = review.hats.map((hat) => hat.id);
    const runs = [
      syntheticRun(a!, { hook: 90, pacing: 40 }, { output: { ...syntheticRun(a!, { hook: 90, pacing: 40 }).output!, observations: [{ kind: 'reaction', text: 'Too many names at once.', sentiment: 'negative', severity: 'major', anchor: { paragraph: 4 } }] } }),
      syntheticRun(b!, { hook: 20, pacing: 42 }),
      syntheticRun(c!, { hook: 85, pacing: 38 }),
      syntheticRun(d!, { hook: 25, pacing: 45 }),
    ];
    const withRuns = { ...review, runs, hats: review.hats.map((hat, i) => ({ ...hat, target: i === 0 })) };
    const report = consolidateReview(withRuns, rubricFor('fiction_chapter'), NOW);
    expect(report.findings.some((item) => item.kind === 'polarising' && item.criterion === 'hook')).toBe(true);
    expect(report.findings.some((item) => item.kind === 'consensus_weakness' && item.criterion === 'pacing')).toBe(true);
    expect(report.findings.some((item) => item.kind === 'minority')).toBe(true);
    expect(report.disclaimer).toBe(SIMULATION_DISCLAIMER);
    const hook = report.criteria.find((item) => item.criterion === 'hook')!;
    expect(hook.agreement).toBe('polarised');
    expect(hook.range).toBe(70);
  });

  it('weights intended readers only as a labelled panel aggregate', () => {
    const rubric = { family: 'blog' as const, label: 'x', criteria: [{ id: 'fit', label: 'Fit', question: '?', audienceFit: true }] };
    const hats = [{ id: 'a', target: true }, { id: 'b', target: false }] as never;
    const runs = [syntheticRun('a', { fit: 90 }), syntheticRun('b', { fit: 30 })];
    const [fit] = aggregateCriteria({ rubric, hats, runs, targetWeight: 3, strategy: 'transparent' });
    expect(fit!.mean).toBe(60);
    expect(fit!.weightedMean).toBe(75);
    expect(fit!.targetMean).toBe(90);
  });

  it('does not present agreement among hats on one model as independent', () => {
    const { review } = planned();
    const sameModel = review.hats.map((hat) => syntheticRun(hat.id, { hook: 30 }, { engine: 'model', model: 'model-a' }));
    const shared = consolidateReview({ ...review, runs: sameModel }, rubricFor('fiction_chapter'), NOW);
    expect(shared.integrity.models).toEqual([{ model: 'model-a', hatIds: review.hats.map((hat) => hat.id) }]);
    expect(shared.integrity.correlationNote).toMatch(/not independent evidence/);
    expect(shared.executiveSummary).toMatch(/not independent evidence/);
    expect(renderReviewMarkdown({ ...review, runs: sameModel, report: shared })).toContain('## Panel agreement');

    const distinct = review.hats.map((hat, i) => syntheticRun(hat.id, { hook: 30 }, { engine: 'model', model: `model-${i}` }));
    expect(consolidateReview({ ...review, runs: distinct }, rubricFor('fiction_chapter'), NOW).integrity.correlationNote).toBeUndefined();
  });

  it('says when no reviewer represents the intended audience', () => {
    const { review } = planned();
    const report = consolidateReview({ ...review, hats: review.hats.map((hat) => ({ ...hat, target: false })), runs: review.hats.map((hat) => syntheticRun(hat.id, { hook: 60 })) }, rubricFor('fiction_chapter'), NOW);
    expect(report.target.verdict).toBe('no_target_hats');
  });
});

describe('comparison and calibration', () => {
  it('compares the same hats across versions without changing the original', () => {
    const { review } = planned();
    const hatId = review.hats[0]!.id;
    const before = { ...review, runs: [syntheticRun(hatId, { hook: 40, pacing: 70 })] };
    const after = { ...review, id: 'later', runs: [syntheticRun(hatId, { hook: 75, pacing: 50 })] };
    const frozen = JSON.stringify(before);
    const comparison = compareReviews(before, after);
    expect(comparison.improvements.map((item) => item.criterion)).toEqual(['hook']);
    expect(comparison.regressions.map((item) => item.criterion)).toEqual(['pacing']);
    expect(JSON.stringify(before)).toBe(frozen);
  });

  it('calibration flags optimism and never touches fixtures', () => {
    const { review } = planned();
    const hatId = review.hats[0]!.id;
    const real = { ...review, runs: [syntheticRun(hatId, { plot_clarity: 85, desire_to_continue: 90 })] };
    const feedback = Array.from({ length: 5 }, (_, i) => ({ id: `f${i}`, source: 'beta_reader' as const, reviewId: real.id, hatId, audienceNote: '', scores: { plot_clarity: 50, desire_to_continue: 55 }, confusions: ['Who is Thale?'], notes: '', recordedBy: 'me', recordedAt: NOW }));
    const [result] = calibrate([real], feedback);
    expect(result!.flags).toEqual(expect.arrayContaining(['overestimates_clarity', 'overestimates_interest', 'misses_confusion', 'overly_agreeable']));
    expect(calibrate([{ ...real, fixture: true }], feedback)).toEqual([]);
  });
});

describe('Work Engine path', () => {
  async function runThroughEngine(root: string, review: AudienceReview, text: string, complete?: HatCompleter) {
    saveSourceSnapshot(root, review.source.versionHash, text);
    writeReviewBoardStore(root, upsertReview(store(), review, NOW));
    let saved: WorkSpecification | undefined;
    const spec = buildReviewWorkSpec({ review, specId: 'WSPEC-1', organizationId: 'org', analystEmployeeId: 'EMP-analyst', requesterId: 'human:me', estimatedCostPerHat: 0.01, passesPerHat: 1, newId, now: NOW });
    const result = await advanceWork(spec, {
      now: () => NOW,
      newId,
      persist: (next) => { saved = next; },
      execute: (s, step) => runReviewServiceStep({ libraryRoot: root, now: () => NOW, ...(complete ? { complete } : {}) }, s, step),
    }, { holder: 'test' });
    return { spec: result.spec, saved, stored: readReviewBoardStore(root).reviews.find((item) => item.id === review.id)! };
  }

  it('runs every hat as its own step, consolidates and delivers without any external action', async () => {
    const root = tempLibrary();
    const { review, text } = planned();
    const { spec, stored } = await runThroughEngine(root, review, text);
    expect(spec.steps.filter((step) => step.executor === 'service_call')).toHaveLength(review.hats.length + 1);
    for (const step of spec.steps) {
      expect(step.actions.every((action) => action === 'analyse' || action === 'read')).toBe(true);
    }
    expect(spec.state).toBe('delivered');
    expect(stored.report).toBeDefined();
    expect(stored.runs.every((run) => run.engine === 'mock')).toBe(true);
    expect(stored.report!.executiveSummary).toMatch(/offline mock reviewer/);
    expect(renderReviewMarkdown(stored)).toContain(SIMULATION_DISCLAIMER);
  });

  it('a failed hat leaves an unmet criterion but the rest of the panel still reports', async () => {
    const root = tempLibrary();
    const { review, text } = planned();
    const failing = review.hats[0]!.id;
    const complete: HatCompleter = async (prompt, meta) => {
      if (meta.hatId === failing) return { text: 'not json', promptTokens: 1, completionTokens: 1, costUsd: 0 };
      const rubric = rubricFor('fiction_chapter');
      return { text: JSON.stringify({ reaction: 'It held me.', wouldContinue: 'yes', scores: rubric.criteria.map((c) => ({ criterion: c.id, score: 70, reason: 'fine' })) }), promptTokens: 100, completionTokens: 50, costUsd: 0.001, model: 'test-model' };
    };
    const { spec, stored } = await runThroughEngine(root, review, text, complete);
    expect(stored.runs.find((run) => run.hatId === failing)!.state).toBe('failed');
    expect(stored.state).toBe('partial');
    expect(stored.report!.integrity.failed).toEqual([failing]);
    expect(spec.result?.outcome).not.toBe('verified');
    expect(spec.acceptanceCriteria.some((item) => item.status === 'unmet')).toBe(true);
  });

  it('restart recovery does not rerun finished hats, and identical input reuses the cache', async () => {
    const root = tempLibrary();
    const { review, text } = planned();
    let calls = 0;
    const rubric = rubricFor('fiction_chapter');
    const complete: HatCompleter = async () => {
      calls += 1;
      return { text: JSON.stringify({ reaction: 'Fine.', scores: rubric.criteria.map((c) => ({ criterion: c.id, score: 66 })) }), promptTokens: 1, completionTokens: 1, costUsd: 0.001 };
    };
    await runThroughEngine(root, review, text, complete);
    const first = calls;
    const again = planned();
    const s = readReviewBoardStore(root);
    writeReviewBoardStore(root, upsertReview(s, again.review, NOW));
    const spec = buildReviewWorkSpec({ review: again.review, specId: 'WSPEC-2', organizationId: 'org', analystEmployeeId: 'EMP-analyst', requesterId: 'human:me', estimatedCostPerHat: 0.01, passesPerHat: 1, newId, now: NOW });
    await advanceWork(spec, { now: () => NOW, newId, persist: () => undefined, execute: (x, step) => runReviewServiceStep({ libraryRoot: root, now: () => NOW, complete }, x, step) }, { holder: 'test' });
    expect(calls).toBe(first);
    const cached = readReviewBoardStore(root).reviews.find((item) => item.id === again.review.id)!;
    expect(cached.runs.every((run) => run.engine === 'cache' && run.cachedFromRunId)).toBe(true);
  });

  it('a review cannot be used as publication approval', () => {
    const { review } = planned(YA_CHAPTER, { contentType: 'instagram_post' });
    const spec = buildReviewWorkSpec({ review, specId: 'WSPEC-3', organizationId: 'org', requesterId: 'human:me', estimatedCostPerHat: 0.01, passesPerHat: 1, newId, now: NOW });
    expect(spec.limits.permittedActions).toEqual([]);
    expect(JSON.stringify(spec)).not.toMatch(/"(publish_internal|external_send|deploy)"/);
    expect(SIMULATION_DISCLAIMER).toMatch(/never approves publication/);
  });

  it('honours presetId even when preferPersonalities defaults to true', () => {
    const preset = PRESET_CATALOGUE.find((item) => item.id === 'editorial-quality')!;
    const res = planReview({
      store: store(),
      submission: {
        title: 'Preset Check',
        text: YA_CHAPTER,
        contentType: 'fiction_chapter',
        presetId: preset.id,
        preferPersonalities: true,
      },
      requestedBy: { kind: 'human', id: 'me' },
      newId,
      now: NOW,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.review.hats.map((h) => h.id)).toEqual(preset.hatIds);
  });

  it('stops before pass 0 when live model budget is $0', async () => {
    const { review, text } = planned();
    let calls = 0;
    const complete: HatCompleter = async () => {
      calls += 1;
      return { text: '{}', promptTokens: 10, completionTokens: 10, costUsd: 0.01, model: 'stub' };
    };
    const run = await runHat({ review, run: review.runs[0]!, text, complete, budgetUsd: 0, now: () => NOW });
    expect(calls).toBe(0);
    expect(run.state).toBe('failed');
    expect(run.integrity.issues.join(' ')).toMatch(/budget \(\$0\.000\)/);
  });

  it('classifies offline mock vs live model reviews unmistakably and never badges failed/queued model runs as live', () => {
    const { review } = planned();
    const mockRuns = review.hats.map((hat) => syntheticRun(hat.id, { hook: 60 }, { engine: 'mock' }));
    const liveRuns = review.hats.map((hat) => syntheticRun(hat.id, { hook: 70 }, { engine: 'model', model: 'stub-v1' }));
    const failedLiveRuns = review.hats.map((hat) => ({
      ...syntheticRun(hat.id, { hook: 70 }, { engine: 'model', state: 'failed' }),
      output: undefined,
    }));
    const queuedLiveRuns = review.hats.map((hat) => ({
      ...syntheticRun(hat.id, { hook: 70 }, { engine: 'model', state: 'queued' }),
      output: undefined,
    }));
    const mockMd = renderReviewMarkdown({ ...review, runs: mockRuns });
    const liveMd = renderReviewMarkdown({ ...review, runs: liveRuns });
    expect(mockMd).toContain('Simulated reader response (offline mock — not a model review)');
    expect(liveMd).toContain('Simulated reader response (live model)');
    expect(liveMd).not.toContain('offline mock — not a model review');

    const failedMode = classifyReviewMode({ ...review, state: 'failed', runs: failedLiveRuns });
    expect(failedMode.mode).toBe('none');
    expect(failedMode.liveModel).toBe(false);
    expect(failedMode.label).not.toContain('live model)');

    const queuedMode = classifyReviewMode({ ...review, state: 'queued', runs: queuedLiveRuns });
    expect(queuedMode.mode).toBe('none');
    expect(queuedMode.liveModel).toBe(false);
  });
});
