import { resolvePersonality, selectPersonalityPanel, resolvePersonalityRegistry } from '../../personalities/index.js';
import { hatAppliesTo, effectiveReadingMode, resolveHats, resolvePresets } from './hats.js';
import { defaultRoleFor, roleById } from './roles.js';
import { rubricFamilyFor } from './rubrics.js';
import { PANEL_SIZE_BY_DEPTH, hatInputDigest } from './runner.js';
import { seatFromPersonality } from './seat.js';
import { selectPanel } from './selection.js';
import { describeSource } from './source.js';
import type {
  AudienceReview,
  HatRun,
  ReadingMode,
  ReviewBoardStore,
  ReviewConfig,
  ReviewContentType,
  ReviewHatSnapshot,
  ReviewRequester,
  ReviewerHat,
  SourceKind,
} from './types.js';

export type ReviewSubmission = {
  title: string;
  text: string;
  contentType: ReviewContentType;
  sourceKind?: SourceKind;
  sourceRef?: string;
  mediaDescription?: string;
  objective?: string;
  intendedAudience?: string;
  mode?: ReviewConfig['mode'];
  depth?: ReviewConfig['depth'];
  language?: string;
  maxBudgetUsd?: number;
  consolidation?: ReviewConfig['consolidation'];
  presetId?: string;
  /** Explicit role-hat panel (legacy). Overrides automatic selection when no personalityIds. */
  hatIds?: string[];
  /** Explicit personality ids. Preferred over hatIds when the personality catalogue is available. */
  personalityIds?: string[];
  /** Exact hat snapshots to reuse (e.g. when rerunning a subset of hats on the same version). */
  hatSnapshots?: ReviewHatSnapshot[];
  /** Role hat to pair with every selected personality (default: content-appropriate). */
  roleHatId?: string;
  /** Kept on an automatic panel regardless of score. */
  requiredHatIds?: string[];
  excludedHatIds?: string[];
  requiredPersonalityIds?: string[];
  excludedPersonalityIds?: string[];
  hats?: number;
  /** Per-hat reading mode request; newcomers still read cold. */
  readingModes?: Record<string, ReadingMode>;
  informedContext?: ReviewConfig['informedContext'];
  baselineReviewId?: string;
  tags?: string[];
  /** Library root for personality registry. Absent → bundled catalogue only. */
  libraryRoot?: string;
  /** Seed for reproducible personality panel selection. */
  selectionSeed?: string;
  /** Prefer the JSON personality catalogue for automatic panels. */
  preferPersonalities?: boolean;
};

export type PlannedReview =
  | { ok: true; review: AudienceReview; text: string }
  | { ok: false; code: 'empty_content' | 'no_hats' | 'unknown_hat' | 'too_many_hats' | 'baseline_missing' | 'revision_limit'; message: string };

/** Build a review record. Nothing runs and nothing is saved here. */
export function planReview(input: {
  store: ReviewBoardStore;
  submission: ReviewSubmission;
  requestedBy: ReviewRequester;
  analystEmployeeId?: string;
  newId: (prefix: string) => string;
  now: string;
}): PlannedReview {
  const { store, submission: sub, now } = input;
  const text = sub.text.replace(/\r\n/g, '\n');
  if (!text.trim() && !sub.mediaDescription?.trim()) return { ok: false, code: 'empty_content', message: 'There is nothing to review. Paste text, choose a file or describe the image.' };
  const family = rubricFamilyFor(sub.contentType);
  const available = resolveHats(store);
  const baseline = sub.baselineReviewId ? store.reviews.find((review) => review.id === sub.baselineReviewId) : undefined;
  if (sub.baselineReviewId && !baseline) return { ok: false, code: 'baseline_missing', message: 'The earlier review to compare with was not found.' };
  const round = baseline ? baseline.revisionRound + 1 : 0;
  if (baseline && round > store.settings.maxRevisionRounds) {
    return { ok: false, code: 'revision_limit', message: `This work has had ${baseline.revisionRound} review round(s). The limit is ${store.settings.maxRevisionRounds}; raise it in Review Board settings if another round is worthwhile.` };
  }
  const depth = sub.depth ?? 'standard';
  const preset = sub.presetId ? resolvePresets(store).find((item) => item.id === sub.presetId) : undefined;
  const count = Math.min(store.settings.maxPanelSize, sub.hats ?? (preset ? preset.hatIds.length : PANEL_SIZE_BY_DEPTH[depth] ?? store.settings.defaultPanelSize));
  const hasContext = Boolean(sub.informedContext?.summary.trim());

  let hats: ReviewHatSnapshot[] = [];

  const personalities = resolvePersonalityRegistry(sub.libraryRoot ?? null);
  const usePersonalities = personalities.length > 0 && (Boolean(sub.personalityIds?.length) || (Boolean(sub.preferPersonalities) && !preset)) && !sub.hatIds?.length && !sub.hatSnapshots?.length;

  if (sub.hatSnapshots?.length) {
    if (sub.hatSnapshots.length > store.settings.maxPanelSize) return { ok: false, code: 'too_many_hats', message: `At most ${store.settings.maxPanelSize} hats per review.` };
    hats = sub.hatSnapshots.map((snap) => ({ ...snap }));
  } else if (baseline && !sub.hatIds?.length && !sub.personalityIds?.length) {
    hats = baseline.hats.map((snap) => ({ ...snap, selectedBecause: 'Same reviewer as the earlier review, so the comparison is fair.' }));
  } else if (usePersonalities) {
    const lookup = (id: string) => personalities.find((item) => item.id === id);
    const wanted = sub.personalityIds?.length
      ? sub.personalityIds
      : selectPersonalityPanel({
        personalities,
        contentType: sub.contentType,
        intendedAudience: sub.intendedAudience ?? '',
        objective: sub.objective ?? '',
        count,
        ...(sub.requiredPersonalityIds ? { required: sub.requiredPersonalityIds } : {}),
        ...(sub.excludedPersonalityIds ? { excluded: sub.excludedPersonalityIds } : {}),
        ...(sub.selectionSeed ? { seed: sub.selectionSeed } : {}),
      }).hats.map((item) => item.personality.id);
    if (sub.personalityIds?.length) {
      const unknown = sub.personalityIds.filter((id) => !lookup(id));
      if (unknown.length) return { ok: false, code: 'unknown_hat', message: `Unknown or disabled personality(ies): ${unknown.join(', ')}.` };
      if (sub.personalityIds.length > store.settings.maxPanelSize) return { ok: false, code: 'too_many_hats', message: `At most ${store.settings.maxPanelSize} personalities per review.` };
    }
    if (!wanted.length) return { ok: false, code: 'no_hats', message: 'No active personality fits this content. Import a collection or enable one.' };
    const role = (sub.roleHatId ? roleById(sub.roleHatId) : undefined)
      ?? defaultRoleFor({ contentType: sub.contentType, objective: sub.objective ?? '' });
    const selection = selectPersonalityPanel({
      personalities,
      contentType: sub.contentType,
      intendedAudience: sub.intendedAudience ?? '',
      objective: sub.objective ?? '',
      count: Math.max(wanted.length, count),
      required: wanted,
      ...(sub.selectionSeed ? { seed: sub.selectionSeed } : {}),
    });
    const byId = new Map(selection.hats.map((item) => [item.personality.id, item]));
    hats = wanted.flatMap((id) => {
      const personality = lookup(id);
      if (!personality) return [];
      const resolved = resolvePersonality(id, lookup, now);
      const picked = byId.get(id);
      return [seatFromPersonality({
        personality: resolved,
        hat: role,
        target: picked?.target ?? false,
        because: picked?.reasons.join('; ') || 'Chosen personality.',
        requestedMode: sub.readingModes?.[id],
        hasContext,
      })];
    });
  } else {
    let chosen: Array<{ hat: ReviewerHat; target: boolean; because: string }>;
    if (sub.hatIds?.length) {
      const unknown = sub.hatIds.filter((hatId) => !available.some((hat) => hat.id === hatId));
      if (unknown.length) return { ok: false, code: 'unknown_hat', message: `Unknown or disabled hat(s): ${unknown.join(', ')}.` };
      if (sub.hatIds.length > store.settings.maxPanelSize) return { ok: false, code: 'too_many_hats', message: `At most ${store.settings.maxPanelSize} hats per review.` };
      const audience = selectPanel({ hats: available, contentType: sub.contentType, intendedAudience: sub.intendedAudience ?? '', objective: sub.objective ?? '', count: available.length });
      chosen = sub.hatIds.map((hatId) => ({
        hat: available.find((hat) => hat.id === hatId)!,
        target: preset?.targetHatIds.includes(hatId) ?? audience.hats.find((item) => item.hat.id === hatId)?.target ?? false,
        because: 'Chosen by the requester.',
      }));
    } else if (preset) {
      chosen = preset.hatIds.flatMap((hatId) => {
        const hat = available.find((item) => item.id === hatId);
        return hat ? [{ hat, target: preset.targetHatIds.includes(hatId), because: `Part of the “${preset.name}” preset.` }] : [];
      }).slice(0, count);
    } else {
      const selection = selectPanel({
        hats: available.filter((hat) => hatAppliesTo(hat, family)),
        contentType: sub.contentType,
        intendedAudience: sub.intendedAudience ?? '',
        objective: sub.objective ?? '',
        count,
        ...(sub.requiredHatIds ? { required: sub.requiredHatIds } : {}),
        ...(sub.excludedHatIds ? { excluded: sub.excludedHatIds } : {}),
      });
      chosen = selection.hats.map((item) => ({ hat: item.hat, target: item.target, because: item.reasons.join('; ') || 'Adds a different reading expectation.' }));
    }
    if (!chosen.length) return { ok: false, code: 'no_hats', message: 'No active hat fits this content. Enable a hat or create one.' };
    hats = chosen.map(({ hat, target, because }) => ({
      ...hat,
      mode: effectiveReadingMode(hat, sub.readingModes?.[hat.id], hasContext),
      target,
      selectedBecause: because,
    }));
  }
  if (!hats.length) return { ok: false, code: 'no_hats', message: 'No active reviewer fits this content.' };
  const config: ReviewConfig = {
    objective: sub.objective?.trim() ?? '',
    intendedAudience: sub.intendedAudience?.trim() ?? '',
    mode: sub.mode ?? (text.length > 60_000 ? 'full_manuscript' : text.length > 20_000 ? 'multi_chapter' : text.length > 8_000 ? 'chapter' : 'excerpt'),
    depth,
    language: sub.language?.trim() || 'English',
    maxBudgetUsd: Math.max(0, sub.maxBudgetUsd ?? (depth === 'quick' ? 0.15 : depth === 'standard' ? 0.4 : 1.2)),
    consolidation: sub.consolidation ?? 'transparent',
    targetWeight: store.settings.targetWeight,
    ...(hasContext && sub.informedContext ? { informedContext: sub.informedContext } : {}),
    ...(baseline ? { baselineReviewId: baseline.id } : {}),
    ...(preset ? { presetId: preset.id } : {}),
  };
  const source = describeSource({
    kind: sub.sourceKind ?? 'text',
    ...(sub.sourceRef ? { ref: sub.sourceRef } : {}),
    title: sub.title.trim() || 'Untitled',
    contentType: sub.contentType,
    text,
    ...(sub.mediaDescription ? { mediaDescription: sub.mediaDescription } : {}),
    now,
  });
  const runs: HatRun[] = hats.map((hat) => ({
    id: input.newId('HRUN'),
    hatId: hat.id,
    state: 'pending',
    readingMode: hat.mode,
    engine: 'model',
    promptTokens: 0,
    completionTokens: 0,
    costUsd: 0,
    modelCalls: 0,
    coverage: { segmentsTotal: source.segments.length || 1, directlyRead: [], fromNotes: false },
    integrity: { issues: [], validAnchors: 0, droppedAnchors: 0 },
  }));
  return {
    ok: true,
    text,
    review: {
      id: input.newId('AREV'),
      title: source.title,
      createdAt: now,
      updatedAt: now,
      requestedBy: input.requestedBy,
      ...(input.analystEmployeeId ? { analystEmployeeId: input.analystEmployeeId } : {}),
      source,
      config,
      rubric: family,
      hats,
      state: 'queued',
      runs,
      ...(baseline ? { parentReviewId: baseline.id } : {}),
      revisionRound: round,
      simulated: true,
      ...(sub.tags?.length ? { tags: sub.tags } : {}),
    },
  };
}

/**
 * Reuse an earlier finished run when everything the hat would be given is identical.
 * Unchanged content is not paid for twice; the copy says where it came from.
 */
export function cachedRunFor(store: ReviewBoardStore, review: AudienceReview, run: HatRun, engine: 'model' | 'mock'): HatRun | undefined {
  const hat = review.hats.find((item) => item.id === run.hatId);
  if (!hat) return undefined;
  const digest = hatInputDigest(review, hat, engine);
  for (const earlier of store.reviews) {
    if (earlier.id === review.id || earlier.fixture) continue;
    const match = earlier.runs.find((item) => item.inputDigest === digest && item.state === 'completed' && item.output);
    if (match) {
      return {
        ...match,
        id: run.id,
        engine: 'cache',
        cachedFromRunId: match.id,
        costUsd: 0,
        modelCalls: 0,
        promptTokens: 0,
        completionTokens: 0,
      };
    }
  }
  return undefined;
}

/** Overall review state from its runs. */
export function reviewStateOf(runs: HatRun[]): AudienceReview['state'] {
  if (runs.some((run) => run.state === 'pending' || run.state === 'running')) return 'running';
  if (runs.every((run) => run.state === 'canceled')) return 'canceled';
  if (runs.every((run) => run.state === 'completed')) return 'completed';
  if (runs.some((run) => run.state === 'completed' || run.state === 'partial')) return 'partial';
  return 'failed';
}
